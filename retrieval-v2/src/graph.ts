import { writtenDays } from "./dates.ts";
import { localDate, type Dataset, type Email } from "./emails.ts";
import type { Claim, Event, Quantity, Ref, Span, ThreadExtraction, Time } from "./schema.ts";
import { plain, titleCase } from "./text.ts";

export type NodeKind = "message" | "thread" | "person" | "organization" | "product" | "project" | "reference" | "claim" | "event";
export type Node = {
  id: string;
  kind: NodeKind;
  name: string;
  /** People whose name fits several addresses, or none. */
  alternatives?: string[];
  claim?: Claim;
  event?: Event;
  date?: string;
};
export type EdgeSource = "metadata" | "claim" | "event" | "inferred";
export type Edge = {
  id: string;
  type: string;
  from: string;
  to: string;
  source: EdgeSource;
  /** The messages that prove the edge. */
  messages: string[];
  date: string;
  item?: string;
  quantity?: Quantity | null;
  time?: Time | null;
  certainty?: string;
  detail?: string | null;
  /** Inferred edges only: why code made the link. */
  basis?: string;
};
export type Incident = { id: string; event: string; alsoIn: string[]; customer: string | null; type: string; products: string[]; date: string; messages: string[]; unclear: boolean; possibleDuplicateOf: string[] };
export type Conflict = {
  id: string;
  about: string;
  kind: string;
  sides: { item: string; says: string; messages: string[]; sentAt: string }[];
  status: "corrected" | "first_hand" | "unresolved";
  prefer: string | null;
  why: string;
};

const key = (name: string) => plain(name).replace(/[^\p{L}\p{N}]/gu, "");
const forms = ["seeds", "seed", "fresh", "dried"];

/** The graph in memory, with an index in both directions. Same emails and readings, same graph. */
export class Graph {
  nodes = new Map<string, Node>();
  edges: Edge[] = [];
  claims = new Map<string, Claim>();
  events = new Map<string, Event>();
  incidents: Incident[] = [];
  conflicts: Conflict[] = [];
  readonly dataset: Dataset;
  #out = new Map<string, Edge[]>();
  #in = new Map<string, Edge[]>();

  constructor(dataset: Dataset, extractions: Map<string, ThreadExtraction>) {
    this.dataset = dataset;
    const names = new Names(dataset, extractions);
    this.#addMessages(names);
    for (const { claims, events } of extractions.values()) {
      for (const claim of claims) this.#addClaim(claim, names);
      for (const event of events) this.#addEvent(event, names);
    }
    this.#linkVariants();
    this.#linkThreads();
    this.incidents = this.#findIncidents();
    this.conflicts = findConflicts(this);
  }

  out = (id: string): Edge[] => this.#out.get(id) ?? [];
  in = (id: string): Edge[] => this.#in.get(id) ?? [];
  targets = (id: string, type: string) => this.out(id).filter((edge) => edge.type === type).map(({ to }) => to);
  name = (id: string) => this.nodes.get(id)?.name ?? id;

  #node(node: Node) {
    if (!this.nodes.has(node.id)) this.nodes.set(node.id, node);
    return node.id;
  }
  #edge(edge: Omit<Edge, "id">) {
    const full = { ...edge, id: `edge-${this.edges.length + 1}` };
    this.edges.push(full);
    for (const [index, id] of [[this.#out, edge.from], [this.#in, edge.to]] as const) {
      const list = index.get(id);
      if (list) list.push(full);
      else index.set(id, [full]);
    }
  }

  #addMessages(names: Names) {
    for (const { id, subject, emails } of this.dataset.threads) this.#node({ id: `thread:${id}`, kind: "thread", name: subject, date: localDate(emails[0]!.sentAt) });
    for (const email of this.dataset.emails) {
      const id = this.#node({ id: email.id, kind: "message", name: email.subject, date: localDate(email.sentAt) });
      const link = (type: string, from: string, to: string) => this.#edge({ type, from, to, source: "metadata", messages: [email.id], date: localDate(email.sentAt) });
      link("in_thread", id, `thread:${email.threadId}`);
      if (email.inReplyTo) link("answers", id, email.inReplyTo);
      for (const person of [email.sender, ...email.to]) {
        if (this.nodes.has(person.id)) continue;
        this.#node({ id: person.id, kind: "person", name: person.name });
        link("works_for", person.id, this.#node({ id: `organization:${key(person.organization)}`, kind: "organization", name: names.organization(person.organization) }));
      }
      link("sent", email.sender.id, id);
      for (const person of email.to) link("received_by", id, person.id);
    }
  }

  /** Turns a name in a reading into a node. A first name is only tied to an address when the thread allows one choice. */
  #entity(ref: Ref, email: Email, names: Names): string {
    if (ref.kind === "organization") return this.#node({ id: `organization:${key(ref.name)}`, kind: "organization", name: names.organization(ref.name) });
    if (ref.kind === "person") {
      const matches = names.people(ref.name, email);
      if (matches.length === 1) return matches[0]!;
      return this.#node({ id: `person:${key(ref.name)}?${email.threadId}`, kind: "person", name: ref.name, alternatives: matches });
    }
    if (ref.kind === "project") return this.#node({ id: `project:${key(names.project(ref.name, email.threadId))}`, kind: "project", name: names.project(ref.name, email.threadId) });
    const words = plain(ref.name).split(" ").filter((word) => !forms.includes(word));
    const base = this.#node({ id: `product:${words.join(" ") || plain(ref.name)}`, kind: "product", name: words.join(" ") || plain(ref.name) });
    const form = ref.form ?? (/\bseeds?\b/i.test(ref.name) ? "seeds" : null);
    if (!form) return base;
    const id = `${base} [${form}]`;
    if (!this.nodes.has(id)) {
      this.#node({ id, kind: "product", name: `${this.name(base)} (${form})` });
      this.#edge({ type: "form_of", from: id, to: base, source: "metadata", messages: [email.id], date: localDate(email.sentAt) });
    }
    return id;
  }

  #addClaim(claim: Claim, names: Names) {
    const email = this.dataset.byId.get(claim.message_id)!;
    this.claims.set(claim.id, claim);
    const date = localDate(email.sentAt);
    const messages = [...new Set(claim.evidence.map(({ message_id }) => message_id))];
    const subject = this.#entity(claim.subject, email, names);
    const object = claim.object ? this.#entity(claim.object, email, names) : null;
    const node = this.#node({ id: claim.id, kind: "claim", name: `${this.name(subject)} ${claim.predicate.replaceAll("_", " ")} ${object ? this.name(object) : (claim.detail ?? claim.time?.date ?? "")}`.trim(), claim, date });
    const shared = { source: "claim" as const, messages, date, item: claim.id, quantity: claim.quantity, time: claim.time, certainty: claim.certainty, detail: claim.detail };
    if (object) this.#edge({ type: claim.predicate, from: subject, to: object, ...shared });
    this.#edge({ type: "claim_about", from: node, to: subject, ...shared });
    if (object) this.#edge({ type: "claim_about", from: node, to: object, ...shared });
    this.#prove(node, claim.evidence, date);
  }

  #addEvent(event: Event, names: Names) {
    const email = this.dataset.byId.get(event.message_id)!;
    this.events.set(event.id, event);
    const date = localDate(email.sentAt);
    const messages = [...new Set(event.evidence.map(({ message_id }) => message_id))];
    const node = this.#node({ id: event.id, kind: "event", name: event.summary, event, date: event.time?.date ?? date });
    const link = (type: string, to: string, proof = messages) => this.#edge({ type, from: node, to, source: "event", messages: proof, date, item: event.id });
    for (const id of new Set(event.participants.map((ref) => this.#entity(ref, email, names)))) link("involves", id);
    for (const id of new Set(event.products.map((ref) => this.#entity(ref, email, names)))) link("about", id);
    link("reported_by", email.sender.id);
    if (event.complaint !== "no") link("complaint_from", `organization:${key(email.sender.organization)}`);
    const thread = this.dataset.threads.find(({ id }) => id === email.threadId)!;
    const codes = new Set(thread.emails.flatMap(({ body }) => body.match(/\b[A-Z]{1,4}-\d{2,}\b/g) ?? []));
    // A reply rarely repeats the booking number. When its thread has only one, the reply is about that one.
    const references = event.references.length === 0 && codes.size === 1 && event.complaint === "no" ? [...codes] : event.references;
    for (const reference of references) {
      const source = thread.emails.find(({ body }) => body.includes(reference));
      const to = this.#node({ id: `reference:${reference}`, kind: "reference", name: reference });
      this.#edge({ type: "has_reference", from: node, to, source: "event", messages: source ? [source.id] : messages, date, item: event.id, ...(event.references.length === 0 && { basis: `The only number in its thread, written in ${source?.id}.` }) });
    }
    this.#prove(node, event.evidence, date);
  }

  #prove(node: string, evidence: Span[], date: string) {
    for (const { message_id, role } of evidence) this.#edge({ type: role === "states" ? "stated_in" : "needs_context", from: node, to: message_id, source: "metadata", messages: [message_id], date });
  }

  /** "german chamomile" may be what others call "chamomile", but "holy basil" is not basil. Only a link, never a merge. */
  #linkVariants() {
    const products = [...this.nodes.values()].filter(({ id, kind }) => kind === "product" && !id.endsWith("]"));
    for (const longer of products) {
      for (const shorter of products) {
        if (longer === shorter || !longer.name.endsWith(` ${shorter.name}`)) continue;
        this.#edge({ type: "may_be_kind_of", from: longer.id, to: shorter.id, source: "inferred", messages: [], date: "", basis: "The names end in the same word. The emails do not say whether it is the same product." });
      }
    }
  }

  /** Threads about one matter: a shared booking number proves it, the same customer, product and days only suggest it. */
  #linkThreads() {
    type Trace = { thread: string; references: Map<string, string>; customers: Set<string>; products: Set<string>; days: string[]; messages: string[] };
    const traces = new Map<string, Trace>();
    for (const event of this.events.values()) {
      const thread = this.dataset.byId.get(event.message_id)!.threadId;
      const trace: Trace = traces.get(thread) ?? { thread, references: new Map(), customers: new Set(), products: new Set(), days: [], messages: [] };
      traces.set(thread, trace);
      for (const edge of this.out(event.id)) {
        if (edge.type === "has_reference") trace.references.set(edge.to, edge.messages[0]!);
        const organizations = edge.type === "involves" || edge.type === "reported_by" ? [edge.to, ...this.targets(edge.to, "works_for")] : [];
        for (const id of organizations) if (id.startsWith("organization:") && id !== `organization:${key(this.dataset.owner)}`) trace.customers.add(id);
        if (edge.type === "about") trace.products.add(edge.to.replace(/ \[.*\]$/, ""));
      }
      if (event.time?.date) trace.days.push(event.time.date);
      trace.messages.push(event.message_id);
    }
    const list = [...traces.values()];
    list.forEach((a, index) => {
      for (const b of list.slice(index + 1)) {
        const reference = [...a.references.keys()].find((id) => b.references.has(id));
        const customer = [...a.customers].find((id) => b.customers.has(id));
        const product = [...a.products].find((id) => b.products.has(id));
        const near = a.days.some((x) => b.days.some((y) => Math.abs(Date.parse(x) - Date.parse(y)) <= 2 * 86_400_000));
        const link = (type: string, source: EdgeSource, basis: string, messages: string[]) => this.#edge({ type, from: `thread:${a.thread}`, to: `thread:${b.thread}`, source, messages: [...new Set(messages)], date: "", basis });
        if (reference) link("same_reference", "event", `Both write ${this.name(reference)}.`, [a.references.get(reference)!, b.references.get(reference)!]);
        else if (customer && product && near) link("probably_same_matter", "inferred", `Both are about ${this.name(product)} for ${this.name(customer)} within two days. No message says that they belong together.`, [...a.messages, ...b.messages]);
      }
    });
  }

  /** One problem of one customer counts once, however many messages of the thread talk about it. */
  #findIncidents(): Incident[] {
    const incidents = new Map<string, Incident>();
    const events = [...this.events.values()].filter(({ complaint }) => complaint !== "no").sort((a, b) => Date.parse(this.sentAt(a.id)) - Date.parse(this.sentAt(b.id)));
    for (const event of events) {
      const email = this.dataset.byId.get(event.message_id)!;
      const customer = this.targets(event.id, "complaint_from")[0] ?? null;
      const id = `${email.threadId}/${customer ?? "?"}/${event.type}`;
      const known = incidents.get(id);
      if (known) {
        known.alsoIn.push(event.id);
        known.messages = [...new Set([...known.messages, event.message_id])];
        known.unclear &&= event.complaint === "unclear";
        continue;
      }
      const products = this.targets(event.id, "about");
      const similar = [...incidents.values()].filter((other) => other.customer === customer && other.type === event.type && Date.parse(localDate(email.sentAt)) - Date.parse(other.date) <= 14 * 86_400_000 && (products.length === 0 || other.products.length === 0 || products.some((p) => other.products.includes(p))));
      incidents.set(id, { id, event: event.id, alsoIn: [], customer, type: event.type, products, date: localDate(email.sentAt), messages: [event.message_id], unclear: event.complaint === "unclear", possibleDuplicateOf: similar.map((other) => other.id) });
    }
    return [...incidents.values()];
  }

  sentAt = (item: string) => this.dataset.byId.get((this.claims.get(item) ?? this.events.get(item))!.message_id)!.sentAt;
}

/** How names in emails relate to each other. Everything is worked out from the emails at hand. */
class Names {
  #organizations = new Map<string, string>();
  #projects = new Map<string, string>();
  #dataset: Dataset;

  constructor(dataset: Dataset, extractions: Map<string, ThreadExtraction>) {
    this.#dataset = dataset;
    const everywhere = new Map<string, Set<string>>();
    for (const [thread, { claims, events }] of extractions) {
      const refs = [...claims.flatMap(({ subject, object }) => [subject, object]), ...events.flatMap(({ participants }) => participants)];
      for (const ref of refs) if (ref?.kind === "organization") this.#spell(ref.name);
      for (const { predicate, subject, object } of claims) {
        if (predicate !== "project_for" || !object) continue;
        const name = this.#short(subject.name);
        this.#projects.set(`${thread} ${name}`, object.name);
        everywhere.set(name, (everywhere.get(name) ?? new Set()).add(key(object.name)));
        if (everywhere.get(name)!.size === 1) this.#projects.set(`* ${name}`, object.name);
        else this.#projects.delete(`* ${name}`);
      }
    }
  }

  #spell(written: string) {
    const score = (name: string) => (/\s/.test(name) ? 2 : 0) + (/^\p{Lu}/u.test(name) ? 1 : 0);
    const known = this.#organizations.get(key(written));
    if (!known || score(written) > score(known)) this.#organizations.set(key(written), written);
  }
  #short = (name: string) => plain(name).replace(/\b(the|project|trial)\b/g, "").replace(/\bfor .*$/, "").replace(/\s+/g, " ").trim();

  organization = (name: string) => {
    const best = this.#organizations.get(key(name)) ?? name;
    return /^\p{Ll}/u.test(best) ? titleCase(best) : best;
  };
  /** Two customers can both have a "Mint project", so the customer is part of the name. */
  project(name: string, thread: string) {
    const short = this.#short(name) || plain(name);
    const customer = this.#projects.get(`${thread} ${short}`) ?? this.#projects.get(`* ${short}`);
    return `${titleCase(short)} project${customer ? ` for ${this.organization(customer)}` : ""}`;
  }
  /** Who a name can mean: the people on the thread first, then the sender's colleagues, then anybody. */
  people(name: string, email: Email): string[] {
    const wanted = key(name);
    const fits = (candidates: Iterable<{ id: string; name: string }>) => [...new Set([...candidates].filter((person) => key(person.name) === wanted || key(person.name.split(" ")[0]!) === wanted).map(({ id }) => id))];
    const thread = this.#dataset.threads.find(({ id }) => id === email.threadId)!;
    const all = [...this.#dataset.people.values()];
    for (const group of [thread.emails.flatMap(({ sender, to }) => [sender, ...to]), all.filter(({ organization }) => organization === email.sender.organization), all]) {
      const found = fits(group);
      if (found.length > 0) return found;
    }
    return [];
  }
}

const correcting = /\b(correct(ion|ed|ing)|instead of|rather than|not \d|no longer|mistake|wrong|changed? (from|to)|moved? (from|to)|should (say|read|be))\b/i;

/** Claims that cannot both be true. Both sides stay. A later date alone never decides. */
export function findConflicts(graph: Graph): Conflict[] {
  const conflicts: Conflict[] = [];
  const says = (item: string) => {
    const claim = graph.claims.get(item);
    const event = graph.events.get(item);
    if (event) return `${event.type.replaceAll("_", " ")}${event.time?.clock ? ` at ${event.time.clock}` : ""}${event.time?.date ? ` on ${event.time.date}` : ""}: ${event.summary}`;
    const { quantity, time } = claim!;
    return [graph.nodes.get(item)!.name, quantity && `${quantity.value} ${quantity.unit}${quantity.per_unit ? ` per ${quantity.per_value === 1 ? "" : `${quantity.per_value} `}${quantity.per_unit}` : ""}`, time?.date].filter(Boolean).join(", ");
  };
  const messages = (item: string) => [...new Set((graph.claims.get(item) ?? graph.events.get(item))!.evidence.map(({ message_id }) => message_id))];
  const add = (about: string, kind: string, a: string, b: string, firstHand: (item: string) => boolean, reason = "comes from the person or company it is about. The other message reports it second hand.", namesTheOther = false) => {
    const [older, newer] = Date.parse(graph.sentAt(a)) <= Date.parse(graph.sentAt(b)) ? [a, b] : [b, a];
    const emailOf = (item: string) => graph.dataset.byId.get((graph.claims.get(item) ?? graph.events.get(item))!.message_id)!;
    const [first, second] = [emailOf(older), emailOf(newer)];
    let status: Conflict["status"] = "unresolved";
    let prefer = null as string | null;
    let why = "No message settles it. The newer message is not proof that the older one is wrong.";
    if (correcting.test(second.body) && (second.threadId === first.threadId || firstHand(newer) || namesTheOther)) {
      [status, prefer, why] = ["corrected", newer, `${second.id} says itself that it corrects or changes the earlier statement.`];
    } else if (firstHand(older) !== firstHand(newer)) {
      [status, prefer] = ["first_hand", firstHand(older) ? older : newer];
      why = `${emailOf(prefer).id} ${reason}`;
    }
    conflicts.push({ id: `conflict-${conflicts.length + 1}`, about, kind, status, prefer, why, sides: [older, newer].map((item) => ({ item, says: says(item), messages: messages(item), sentAt: graph.sentAt(item) })) });
  };
  const pairs = <T,>(list: T[], visit: (a: T, b: T) => void) => list.forEach((a, i) => list.slice(i + 1).forEach((b) => visit(a, b)));
  const of = (type: string) => graph.edges.filter((edge) => edge.type === type && edge.source === "claim");
  const speaks = (node: string) => (item: string) => {
    const sender = graph.dataset.byId.get(graph.claims.get(item)!.message_id)!.sender;
    return sender.id === node || graph.targets(sender.id, "works_for").includes(node);
  };
  const perMessage = (a: Edge, b: Edge) => graph.claims.get(a.item!)!.message_id !== graph.claims.get(b.item!)!.message_id;

  for (const [project, group] of Map.groupBy(of("leads"), ({ to }) => to)) {
    pairs(group, (a, b) => a.from !== b.from && perMessage(a, b) && add(project, "who leads it", a.item!, b.item!, (item) => speaks(group.find((edge) => edge.item === item)!.from)(item)));
  }
  for (const sole of of("sole_supplier_of")) {
    for (const other of [...of("supplies"), ...of("sole_supplier_of")]) {
      if (other.to === sole.to && other.from !== sole.from && (other.type === "supplies" || sole.item! < other.item!)) add(sole.to, "only supplier", sole.item!, other.item!, () => false);
    }
  }
  const ready = [...graph.claims.values()].filter(({ predicate, time }) => predicate === "ready_on" && time?.date);
  // "The roses will be ready" and "the Rose project will be ready" are one matter when the plant has only one project.
  const projectOf = (about: string) => {
    const projects = new Set(["project_product", "target_quantity"].flatMap(of).filter(({ from, to }) => from.startsWith("project:") && to.replace(/ \[.*\]$/, "") === about.replace(/ \[.*\]$/, "")).map(({ from }) => from));
    return about.startsWith("product:") && projects.size === 1 ? [...projects][0]! : about;
  };
  const namesDate = (later: string, date: string) => writtenDays(graph.dataset.byId.get(graph.claims.get(later)!.message_id)!.body).some(({ monthDay }) => monthDay === date.slice(5));
  for (const [project, group] of Map.groupBy(ready, ({ id }) => projectOf(graph.targets(id, "claim_about")[0]!))) {
    pairs(group, (a, b) => {
      if (a.time!.date === b.time!.date || (a.certainty === "goal") !== (b.certainty === "goal")) return;
      const [older, newer] = Date.parse(graph.sentAt(a.id)) <= Date.parse(graph.sentAt(b.id)) ? [a, b] : [b, a];
      // A correction from another thread counts when it writes the date that it replaces.
      add(project, "ready date", a.id, b.id, () => false, undefined, namesDate(newer.id, older.time!.date!));
    });
  }
  for (const type of ["standing_order", "supplies", "yields", "target_quantity"]) {
    for (const [pair, group] of Map.groupBy(of(type).filter(({ quantity }) => quantity), ({ from, to }) => `${from} -> ${to}`)) {
      const amount = ({ quantity: q }: Edge) => `${q!.value} ${q!.unit}/${q!.per_value} ${q!.per_unit}`;
      pairs(group, (a, b) => amount(a) !== amount(b) && a.quantity!.unit === b.quantity!.unit && a.quantity!.per_unit === b.quantity!.per_unit && (a.certainty === "goal") === (b.certainty === "goal") && perMessage(a, b) && add(pair, `${type.replaceAll("_", " ")} amount`, a.item!, b.item!, speaks(a.from)));
    }
  }
  // What a board or list showed against what was agreed or happened for the same booking and day.
  const timed = [...graph.events.values()].filter(({ time }) => time?.clock && time.date);
  for (const shown of timed.filter(({ type }) => type === "schedule_shown")) {
    for (const actual of timed.filter(({ type }) => ["pickup_change_accepted", "pickup_completed"].includes(type))) {
      const shared = graph.targets(shown.id, "has_reference").find((id) => graph.targets(actual.id, "has_reference").includes(id));
      if (shared && shown.time!.date === actual.time!.date && shown.time!.clock !== actual.time!.clock) add(shared, "time that was shown against time that was agreed or happened", shown.id, actual.id, (item) => item === actual.id, "is the agreement or the report itself. The other message only repeats what a board or list showed.");
    }
  }
  return conflicts;
}
