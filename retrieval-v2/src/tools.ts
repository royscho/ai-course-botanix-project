import { z } from "zod";
import { calculate, CalculationError, fromQuestion, operations, parseAmount, type Calculation, type Operand } from "./calc.ts";
import { displayPerson, localDate, period, sentText, type Dataset, type Email } from "./emails.ts";
import { clockTimes, monthsSpanned, relativeDays, writtenDays } from "./dates.ts";
import type { Conflict, Edge, Graph, Incident, Node } from "./graph.ts";
import { numbersIn } from "./grounding.ts";
import { eventTypes, type Event, type Quantity } from "./schema.ts";
import { TextIndex } from "./search.ts";
import { plain, tokens } from "./text.ts";
import { combine, measure, round, sameUnits, type Measure } from "./units.ts";

export type AggregateGroup = { name: string; value: number; unit: string | null; members: string[]; messages: string[]; customers: string[]; /** How many of each type, when several were counted together. */ types?: Record<string, number> };
export type Aggregate = { id: string; metric: string; group_by: string; total: number; groups: AggregateGroup[]; members: string[]; messages: string[]; types?: Record<string, number> };

/** What this run has seen. An answer can only cite from here. */
export class Ledger {
  messages = new Set<string>();
  items = new Set<string>();
  conflicts = new Map<string, Conflict>();
  calculations = new Map<string, Calculation>();
  aggregates = new Map<string, Aggregate>();
  textSearches: { query: string; total: number }[] = [];
  /** Messages whose words the model already has. They are not sent twice. */
  shown = new Set<string>();
  /** Results that were cut and not looked at further. */
  cut = new Map<string, string>();
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const page = { limit: z.number().int().min(1).transform((n) => Math.min(n, 50)).optional(), offset: z.number().int().min(0).optional().describe("Where to go on when a result was cut.") };
const filter = {
  types: z.array(z.enum(eventTypes)).optional(),
  complaints: z.enum(["only", "only_and_unclear", "all"]).optional().describe("only: clear customer complaints. Default all."),
  products: z.array(z.string()).optional().describe("Product ids or names. A plant covers its seeds and fresh form."),
  participants: z.array(z.string()).optional().describe("Person or organization ids or names that took part, reported it or received the report."),
  references: z.array(z.string()).optional().describe("Booking or slip numbers."),
  sent_from: day.describe("First day the message was sent, YYYY-MM-DD."),
  sent_to: day.describe("Last day, included."),
};

export const toolInputs = {
  resolve: z.object({ names: z.array(z.string().min(1)).min(1).max(12) }),
  neighbors: z.object({
    ids: z.array(z.string()).min(1).max(10),
    types: z.array(z.string()).optional().describe("Only these edge types. Leave out to see all."),
    direction: z.enum(["in", "out", "both"]).optional(),
    from: day, to: day, ...page,
  }),
  events: z.object({ ...filter, ...page }),
  aggregate: z.object({
    metric: z.enum(["count_incidents", "count_events", "sum_quantity"]).describe("count_incidents counts each customer problem once, also when replies repeat it."),
    group_by: z.enum(["type", "product", "customer", "recipient", "month", "none"]),
    ...filter,
  }),
  searchEmails: z.object({ query: z.string().min(1).describe("English words as an email would write them."), sender: z.string().optional(), sent_from: day, sent_to: day, ...page }),
  readEmails: z.object({ ids: z.array(z.string()).min(1).max(12), with_thread: z.boolean().optional().describe("Also the other messages of the same threads.") }),
  calculate: z.object({
    steps: z.array(z.object({
      id: z.string().regex(/^[a-z][a-z0-9_]*$/).describe("A name for later steps, e.g. harvest."),
      op: z.enum(operations),
      args: z.array(z.string()).min(2).describe('Ids of claims or events that have an amount, e.g. ["MSG-900#c1", "MSG-901#c2"]. A rate such as "2 g per 50 plants" is one amount: multiply by it. Also an event id plus ".time" for the moment that it is about, a message id plus ".sent" for when it was written ("MSG-900.sent"), a day as "2019-05-01" (subtract two days to get the number of days between them), "agg-1.total", "agg-1.<group>", "calc-1", the name of an earlier step in this call, or a value that the question gives, as "given:450 plants/month".'),
    })).min(1).max(12),
  }),
};
export type ToolName = keyof typeof toolInputs;

const descriptions: Record<ToolName, string> = {
  resolve: "Turn names, booking numbers or message ids into graph ids, several at once. Shows other things the name can mean.",
  neighbors: "What the graph knows about ids: who leads, supplies, orders or grows what, with amounts, rates, dates and certainty, linked threads, who wrote to whom, and events. Every line has its message and quote. The best next step after resolve.",
  events: "List what happened: problems, promises, pickups, deliveries. Filter by type, product, participant, reference and date.",
  aggregate: "Count, sum, group and rank events. Returns every member and says what was left out. With two or more types, grouped by product or customer, it also says which groups have every type. The filters are the same as those of events.",
  searchEmails: "Search the words of the original messages. It also finds what the graph missed. Use it before saying that something is not in the emails.",
  readEmails: "Read whole messages by id.",
  calculate: "Do arithmetic with amounts and moments from tool results. Checks units and products and keeps the sources. Grams and kilos, or minutes and hours, are converted for you. Use it for every number you work out.",
};
const dropped = new Set(["pattern", "minItems", "maxItems", "minLength", "minimum", "maximum"]);
export const toolSpecs = (Object.keys(toolInputs) as ToolName[]).map((name) => {
  const { $schema: _, ...parameters } = z.toJSONSchema(toolInputs[name], { target: "draft-7", io: "input" }) as Record<string, unknown>;
  const short = brief(parameters) as { type: string; properties: Record<string, object> };
  // Its filters are those of events and are described there.
  if (name === "aggregate") for (const key of Object.keys(filter)) short.properties[key] = key === "complaints" ? { type: "string" } : key.startsWith("sent_") ? { type: "string" } : { type: "array", items: { type: "string" } };
  return { name, description: descriptions[name], parameters: short };
});
/** The specs are sent with every step. Limits and patterns are checked in `run` anyway, and a refusal names them. */
export function brief(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(brief);
  if (!schema || typeof schema !== "object") return schema;
  return Object.fromEntries(Object.entries(schema).flatMap(([key, value]) => (dropped.has(key) && typeof value !== "object" || key === "additionalProperties" ? [] : [[key, brief(value)]])));
}

export class ToolError extends Error {}
/** Characters of whole messages that one result may carry along. */
const textBudget = 4000;
const mail = new Set(["sent", "received_by", "in_thread", "answers", "stated_in", "needs_context", "claim_about"]);
const showQuantity = (q: Quantity) => `${q.value} ${q.unit}${q.per_unit ? ` per ${q.per_value === 1 ? "" : `${q.per_value} `}${q.per_unit}` : ""}`;

/** The only things the agent can do. All of them read. Nothing here opens files, runs code or uses a network. */
export class Tools {
  readonly ledger = new Ledger();
  readonly graph: Graph;
  readonly dataset: Dataset;
  readonly question: string;
  #index: TextIndex;
  #incidentOf = new Map<string, Incident>();
  #results = new Map<string, Operand>();
  #linksShown = new Set<string>();

  constructor(graph: Graph, question: string, index = new TextIndex(graph.dataset)) {
    this.graph = graph;
    this.dataset = graph.dataset;
    this.question = question;
    this.#index = index;
    for (const incident of graph.incidents) for (const id of [incident.event, ...incident.alsoIn]) this.#incidentOf.set(id, incident);
  }

  run(name: string, input: unknown): unknown {
    if (!(name in toolInputs)) throw new ToolError(`There is no tool "${name}".`);
    const tool = name as ToolName;
    const parsed = toolInputs[tool].safeParse(input);
    if (!parsed.success) throw new ToolError(`Wrong input: ${parsed.error.issues.slice(0, 4).map(({ path, message }) => `${path.join(".") || "input"}: ${message}`).join("; ")}`);
    // A filter with a wrong name would otherwise be dropped, and the full list would look like the filtered one.
    const fields = Object.keys(toolInputs[tool].shape);
    const unknown = Object.keys(input as object).filter((key) => !fields.includes(key));
    if (unknown.length) throw new ToolError(`Wrong input: ${tool} has no ${unknown.map((key) => `"${key}"`).join(", ")}. It takes: ${fields.join(", ")}.`);
    const before = new Set(this.ledger.messages);
    const answer = (this[tool] as (input: unknown) => unknown).call(this, parsed.data) as object;
    const unread = this.unreadLinks([...this.ledger.messages].filter((id) => !before.has(id))).filter(({ messages }) => !this.#linksShown.has(messages.join()));
    const result = { ...(this.#withTexts(answer) as object), ...this.#linked(unread.slice(0, 6), tool !== "resolve") };
    // Nothing found in a wrong year looks the same as nothing found.
    const { sent_from, sent_to } = parsed.data as { sent_from?: string; sent_to?: string };
    const { first, last } = period(this.dataset);
    if ((sent_from && sent_from > last) || (sent_to && sent_to < first)) return { ...result, outside: `No message was sent in this time. All messages are from ${first} to ${last}. Check the year.` };
    return result;
  }

  /** Messages are short. Their whole text instead of a quote saves the step in which the agent would read them. */
  #withTexts(answer: object): object {
    const cited = new Set<string>();
    const messageOf = (part: Record<string, unknown>) => {
      const id = part.message ?? part.id;
      return typeof id === "string" && typeof part.quote === "string" ? id.split("#")[0]! : null;
    };
    const walk = (part: unknown, visit: (part: Record<string, unknown>) => unknown): unknown => {
      if (Array.isArray(part)) return part.map((inner) => walk(inner, visit));
      if (!part || typeof part !== "object") return part;
      return visit(Object.fromEntries(Object.entries(part).map(([key, value]) => [key, walk(value, visit)])));
    };
    walk(answer, (part) => {
      const id = messageOf(part);
      if (id && this.dataset.byId.has(id)) cited.add(id);
      return part;
    });
    const fresh = [...cited].filter((id) => !this.ledger.shown.has(id)).map((id) => this.dataset.byId.get(id)!);
    if (fresh.reduce((sum, { body }) => sum + body.length + 120, 0) > textBudget) return answer;
    for (const { id } of fresh) this.ledger.shown.add(id);
    this.#see(fresh.map(({ id }) => id));
    const short = walk(answer, (part) => {
      const id = messageOf(part);
      if (!id || !this.ledger.shown.has(id)) return part;
      const { quote: _, from, to, subject, ...rest } = part;
      return rest;
    }) as object;
    return { ...short, ...(fresh.length > 0 && { messages: fresh.map((email) => this.#messageLine(email, JSON.stringify(answer))) }) };
  }
  #messageLine(email: Email, result: string) {
    // The result is about one thing that the message says. Its other claims and amounts would otherwise never get an id.
    const others = [...this.graph.claims.values(), ...this.graph.events.values()].filter(({ id, message_id }) => message_id === email.id && !result.includes(`"${id}"`)).map(({ id }) => id);
    this.#see([], others);
    return { id: email.id, sent: sentText(email), from: displayPerson(email.sender), to: email.to.map(displayPerson).join(", "), subject: email.subject, text: email.body, ...(others.length > 0 && { also_in_graph: others.map((id) => this.#itemLine(id)) }) };
  }
  #linked(links: { messages: string[]; why: string }[], withText: boolean): object {
    if (links.length === 0) return {};
    const emails = links.flatMap(({ messages }) => messages).map((id) => this.dataset.byId.get(id)!);
    if (!withText || emails.reduce((sum, { body }) => sum + body.length + 120, 0) > textBudget) {
      for (const { messages } of links) this.#linksShown.add(messages.join());
      return { linked_messages_you_have_not_read: links };
    }
    this.#see(emails.map(({ id }) => id));
    return { linked_messages: links.map(({ messages, why }) => ({ why, messages: messages.map((id) => this.#emailLine(this.dataset.byId.get(id)!)) })) };
  }
  /** Names of the graph that the question writes, so that they need no step of their own. */
  namesIn(question: string): string[] {
    const written = ` ${tokens(question).join(" ")} `;
    const names = new Set<string>();
    for (const { kind, name } of this.graph.nodes.values()) {
      if (kind === "claim" || kind === "event" || kind === "message" || kind === "thread") continue;
      const own = tokens(name).join(" ");
      if (own.length > 1 && written.includes(` ${own} `)) names.add(name);
    }
    const lists = [...names].map((name) => ({ name, own: ` ${tokens(name).join(" ")} ` }));
    return lists.filter(({ own }, index) => !lists.some((other, i) => i !== index && (other.own.length > own.length ? other.own.includes(own) : i < index && other.own === own))).map(({ name }) => name).slice(0, 12);
  }

  #see(messages: Iterable<string>, items: Iterable<string> = []) {
    for (const id of messages) this.ledger.messages.add(id);
    for (const id of items) {
      this.ledger.items.add(id);
      for (const { message_id } of this.#otherEvidence(id)) this.ledger.messages.add(message_id);
    }
  }
  /** A short reply can only be understood with the message it answers. The result has to show both, because both are cited. */
  #otherEvidence(id: string) {
    const item = this.graph.claims.get(id) ?? this.graph.events.get(id);
    return item?.evidence.filter(({ message_id }) => message_id !== item.message_id) ?? [];
  }
  #together(id: string) {
    const other = this.#otherEvidence(id).map(({ message_id, quote }) => ({ message: message_id, quote }));
    return other.length > 0 ? { understood_with: other } : {};
  }
  /** Messages of other threads about the same matter that no tool has returned yet. */
  unreadLinks(messages: Iterable<string>): { messages: string[]; why: string }[] {
    const links = new Map<string, { messages: string[]; why: string }>();
    for (const thread of new Set([...messages].map((id) => `thread:${this.dataset.byId.get(id)!.threadId}`))) {
      for (const edge of [...this.graph.out(thread), ...this.graph.in(thread)]) {
        if (edge.type !== "same_reference" && edge.type !== "probably_same_matter") continue;
        const other = edge.from === thread ? edge.to : edge.from;
        const ids = this.dataset.threads.find(({ id }) => `thread:${id}` === other)!.emails.map(({ id }) => id).filter((id) => !this.ledger.messages.has(id));
        if (ids.length > 0) links.set(other, { messages: ids, why: edge.basis ?? "" });
      }
    }
    return [...links.values()];
  }
  #conflictsOf(items: Set<string>) {
    const found = this.graph.conflicts.filter(({ sides }) => sides.some(({ item }) => items.has(item)));
    for (const conflict of found) {
      this.ledger.conflicts.set(conflict.id, conflict);
      this.#see(conflict.sides.flatMap(({ messages }) => messages), conflict.sides.map(({ item }) => item));
    }
    return found.length === 0 ? {} : { conflicts: found.map(({ id, kind, status, prefer, why, sides }) => ({ id, kind, status, prefer, why, sides: sides.map(({ item, says }) => ({ item, says, ...this.#together(item) })) })) };
  }
  #page<T>(tool: string, all: T[], { limit = 20, offset = 0 }: { limit?: number | undefined; offset?: number | undefined }) {
    const shown = all.slice(offset, offset + limit);
    const next = offset + shown.length < all.length ? offset + shown.length : null;
    if (next === null) this.ledger.cut.delete(tool);
    else this.ledger.cut.set(tool, `${tool}: ${all.length - next} of ${all.length} results were not looked at`);
    return { shown, info: { total: all.length, shown: shown.length, ...(next !== null && { truncated: true, next_offset: next }) } };
  }

  #candidates(name: string) {
    const wanted = plain(name).replace(/^(person|organization|product|project|reference|thread):/, "");
    const squeezed = wanted.replace(/[^\p{L}\p{N}]/gu, "");
    const words = tokens(name);
    const found: { node: Node; score: number }[] = [];
    for (const node of this.graph.nodes.values()) {
      if (node.id === name) return [{ node, score: 1 }];
      if (node.kind === "claim" || node.kind === "event") continue;
      if (node.kind === "message" || node.kind === "thread") {
        if (node.id.replace("thread:", "").toLowerCase() === wanted) found.push({ node, score: 1 });
        continue;
      }
      const written = plain(node.name).replace(/[^\p{L}\p{N}]/gu, "");
      const own = new Set(tokens(node.name));
      const shared = words.filter((word) => own.has(word)).length;
      const score = !squeezed ? 0
        : written === squeezed ? 1
        : shared > 0 && shared === own.size ? 0.8
        : shared > 0 ? 0.5 + 0.2 * (shared / words.length)
        : squeezed.length > 3 && (written.includes(squeezed) || (written.length > 3 && squeezed.includes(written))) ? 0.7
        : near(written, squeezed) ? 0.4 : 0;
      if (score > 0) found.push({ node, score });
    }
    return found.sort((a, b) => b.score - a.score || (a.node.id < b.node.id ? -1 : 1));
  }
  #describe = (id: string) => {
    const node = this.graph.nodes.get(id)!;
    const works = node.kind === "person" ? this.graph.targets(id, "works_for")[0] : undefined;
    return works ? `${node.name} (${this.graph.name(works)})` : node.name;
  };

  resolve({ names }: z.infer<typeof toolInputs.resolve>) {
    return {
      results: names.map((name) => {
        const found = this.#candidates(name);
        const best = found.filter(({ score }) => score === found[0]?.score);
        const inText = this.#index.search(name).hits.filter(({ matched }) => matched.length === new Set(tokens(name)).size);
        const unread = inText.filter(({ email }) => !this.#known(email.id));
        this.#see(unread.slice(0, 5).map(({ email }) => email.id));
        return {
          name,
          ...(best.length > 1 && new Set(best.map(({ node }) => node.kind)).size < best.length && { ambiguous: true }),
          candidates: found.slice(0, 8).map(({ node, score }) => ({ id: node.id, name: this.#describe(node.id), match: score === 1 ? "exact" : score >= 0.7 ? "close" : "weak", ...(node.alternatives?.length && { may_be: node.alternatives }) })),
          ...(found.length > 8 && { more: found.length - 8 }),
          messages_with_these_words: inText.length,
          ...(unread.length > 0 && { only_in_text: unread.slice(0, 5).map(({ email }) => email.id) }),
        };
      }),
    };
  }
  #known = (message: string) => this.graph.in(message).some(({ type }) => type === "stated_in" || type === "needs_context");

  /** Accepts an id or a name that fits exactly one thing of the wanted kinds. */
  #ids(names: string[], kinds: Node["kind"][]): Set<string> {
    const ids = new Set<string>();
    for (const name of names) {
      const found = this.#candidates(name).filter(({ node }) => kinds.includes(node.kind));
      const exact = found.filter(({ score }) => score === 1);
      const use = exact.length > 0 ? exact : found.filter(({ score }) => score >= 0.7);
      if (use.length === 0) throw new ToolError(`Nothing called "${name}" (${kinds.join(" or ")}). ${found.length ? `Similar: ${found.slice(0, 4).map(({ node }) => node.id).join(", ")}. ` : ""}Try resolve or searchEmails.`);
      if (use.length > 1) throw new ToolError(`"${name}" can mean ${use.slice(0, 6).map(({ node }) => `${node.id} = ${this.#describe(node.id)}`).join(", ")}. Use ids.`);
      ids.add(use[0]!.node.id);
    }
    return ids;
  }
  #quoteOf(item: string | undefined, messages: string[]) {
    const evidence = item ? (this.graph.claims.get(item) ?? this.graph.events.get(item))?.evidence : undefined;
    return evidence?.map(({ message_id, quote }) => ({ message: message_id, quote })) ?? messages.map((message) => ({ message, quote: null }));
  }

  neighbors({ ids, types, direction = "both", from, to, ...paging }: z.infer<typeof toolInputs.neighbors>) {
    const nodes = ids.map((id) => {
      const [best, second] = this.#candidates(id);
      if (!best || (best.score < 0.8 && best.node.id !== id)) throw new ToolError(`There is no "${id}". Use resolve to get an id.`);
      if (second && second.score === best.score && best.node.id !== id) throw new ToolError(`"${id}" can mean ${best.node.id} or ${second.node.id}. Use the id.`);
      return best.node.id;
    });
    const edges = new Set<Edge>();
    const contacts = new Map<string, { with: string; person: string; wrote: string[]; received: string[] }>();
    // A plant is also its seeds and its fresh form. A company is also its people when it comes to mail.
    const all = [...new Set(nodes.flatMap((id) => [id, ...this.graph.in(id).filter(({ type }) => type === "form_of").map(({ from: form }) => form)]))];
    for (const id of all) {
      for (const edge of [...(direction === "in" ? [] : this.graph.out(id)), ...(direction === "out" ? [] : this.graph.in(id))]) {
        if (edge.date && ((from && edge.date < from) || (to && edge.date > to))) continue;
        if (!mail.has(edge.type) || edge.type === "claim_about") edges.add(edge);
      }
      const isPerson = this.graph.nodes.get(id)!.kind === "person";
      for (const person of isPerson ? [id] : this.graph.in(id).filter(({ type }) => type === "works_for").map(({ from: p }) => p)) {
        for (const email of this.dataset.emails) {
          const sent = localDate(email.sentAt);
          if ((from && sent < from) || (to && sent > to)) continue;
          const others = email.sender.id === person ? email.to : email.to.some((p) => p.id === person) ? [email.sender] : [];
          for (const other of others) {
            if (!isPerson && other.organization === this.dataset.people.get(person)!.organization) continue;
            const entry = contacts.get(other.id) ?? { with: displayPerson(other), person: other.id, wrote: [], received: [] };
            (email.sender.id === person ? entry.wrote : entry.received).push(email.id);
            contacts.set(other.id, entry);
          }
        }
      }
    }
    // A claim shows up as one direct edge. Claims without an object only have the link to their subject.
    const lines = new Map<string, { line: Record<string, unknown>; messages: string[]; item: string | undefined; type: string }>();
    const claimed = new Set([...edges].filter(({ type }) => type !== "claim_about").map(({ item }) => item));
    for (const edge of edges) {
      if (edge.type === "claim_about" && claimed.has(edge.item)) continue;
      const claim = edge.item ? this.graph.claims.get(edge.item) : undefined;
      const event = edge.item ? this.graph.events.get(edge.item) : undefined;
      const type = edge.type === "claim_about" ? claim!.predicate : edge.type;
      if (types && !types.includes(type) && !(event && types.includes(event.type))) continue;
      const key = event ? event.id : edge.item ?? edge.id;
      if (lines.has(key)) continue;
      lines.set(key, {
        type: event ? "event" : type, messages: edge.messages, item: edge.item,
        line: event
          ? this.#shortEvent(event)
          : {
              type, ...(edge.item && { id: edge.item }), from: { id: edge.from === edge.item ? edge.to : edge.from, name: this.#describe(edge.from === edge.item ? edge.to : edge.from) },
              ...(edge.from !== edge.item && { to: { id: edge.to, name: this.#describe(edge.to) } }),
              ...(edge.quantity && { amount: showQuantity(edge.quantity) }), ...(edge.time && { when: [edge.time.date, edge.time.clock].filter(Boolean).join(" ") }),
              ...(edge.certainty && { certainty: edge.certainty }), ...(edge.detail && { detail: edge.detail }), ...(edge.basis && { inferred: edge.source === "inferred", basis: edge.basis }),
              evidence: this.#quoteOf(edge.item, edge.messages),
            },
      });
    }
    // One company sells the seeds and another buys the fresh plant. What turns one into the other belongs to neither of them.
    const products = new Set([...edges].flatMap(({ from: a, to: b }) => [a, b]).filter((id) => this.graph.nodes.get(id)?.kind === "product"));
    const between = [...products].flatMap((id) => this.graph.out(id)).filter(({ type, to: other, item }) => type === "yields" && products.has(other) && item && !lines.has(item)).slice(0, 6);
    const rank = (type: string) => (type === "event" ? 1 : ["form_of", "works_for", "may_be_kind_of"].includes(type) ? 2 : 0);
    const sorted = [...lines.values()].sort((a, b) => rank(a.type) - rank(b.type));
    const { shown, info } = this.#page("neighbors", sorted, paging);
    const wantContacts = !types || types.includes("wrote_to");
    const people = wantContacts ? [...contacts.values()] : [];
    this.#see(between.flatMap(({ messages }) => messages), between.map(({ item }) => item!));
    this.#see([...shown.flatMap(({ messages }) => messages), ...people.flatMap(({ wrote, received }) => [...wrote, ...received])], shown.flatMap(({ item }) => item ?? []));
    const counts: Record<string, number> = {};
    for (const { type } of sorted) counts[type] = (counts[type] ?? 0) + 1;
    return {
      of: nodes.map((id) => ({ id, name: this.#describe(id) })), ...info, by_type: counts, connections: shown.map(({ line }) => line),
      ...(between.length > 0 && { what_turns_one_of_these_products_into_another: between.map(({ item }) => `${this.#amountLine(item!)} | ${this.graph.claims.get(item!)!.evidence.map(({ message_id, quote }) => `${message_id}: "${quote}"`).join(" | ")}`) }),
      ...(people.length > 0 && { correspondence: { id: this.#mailResult(people), contacts: people.length, note: "Who exchanged messages. That alone does not show who is responsible for whom. Put this id in result_ids, and every message is cited for you.", list: people.map(({ with: name, wrote, received }) => ({ with: name, ...(wrote.length && { sent_to_them: wrote }), ...(received.length && { got_from_them: received }) })) } }),
      ...this.#conflictsOf(new Set(shown.flatMap(({ item }) => item ?? []))),
    };
  }

  /** A long list of contacts is a result of its own, so that an answer can name it instead of quoting every message. */
  #mailResult(people: { with: string; person: string; wrote: string[]; received: string[] }[]): string {
    const id = `mail-${[...this.ledger.aggregates.keys()].filter((key) => key.startsWith("mail-")).length + 1}`;
    const groups = people.map(({ with: name, person, wrote, received }) => {
      const messages = [...wrote, ...received].sort();
      const { name: short, organization } = this.dataset.people.get(person)!;
      return { name, value: messages.length, unit: null, members: [], messages, customers: [short, this.graph.name(`organization:${organization.replace(/[^\p{L}\p{N}]/gu, "")}`)] };
    });
    this.ledger.aggregates.set(id, { id, metric: "messages", group_by: "contact", total: people.length, groups, members: [], messages: [...new Set(groups.flatMap(({ messages }) => messages))].sort() });
    return id;
  }

  /** A van that left did not have to take what somebody asks about. */
  #goodsOf({ type, products }: Event): Record<string, unknown> {
    return products.length === 0 && /^(?:goods_|pickup_completed)/.test(type) ? { goods: "not named: the words do not say what was taken or delivered" } : {};
  }

  /** The booking numbers an event writes, or the only one that its thread writes. */
  #referencesOf(event: Event): Record<string, unknown> {
    if (event.references.length > 0) return { references: event.references };
    const inThread = this.graph.targets(event.id, "has_reference").map((id) => this.graph.name(id));
    return inThread.length > 0 ? { reference_in_its_thread: inThread } : {};
  }

  #shortEvent(event: Event): Record<string, unknown> {
    const customer = this.graph.targets(event.id, "complaint_from")[0];
    return {
      id: event.id, type: event.type, sent: localDate(this.graph.sentAt(event.id)), ...(event.time && { when: [event.time.date, event.time.clock].filter(Boolean).join(" ") }),
      ...(customer && { complaint: event.complaint, customer: this.graph.name(customer) }), ...this.#referencesOf(event), ...this.#goodsOf(event),
      ...(event.quantity && { amount: showQuantity(event.quantity) }), quote: event.evidence[0]!.quote, ...this.#together(event.id),
    };
  }
  #eventLine(event: Event): Record<string, unknown> {
    const email = this.dataset.byId.get(event.message_id)!;
    const customer = this.graph.targets(event.id, "complaint_from")[0];
    const products = this.graph.targets(event.id, "about").map((id) => this.graph.name(id));
    return {
      id: event.id, type: event.type, summary: event.summary, sent: localDate(email.sentAt),
      ...(event.time && { when: [event.time.date, event.time.clock].filter(Boolean).join(" ") }),
      ...(customer && { complaint: event.complaint, customer: this.graph.name(customer) }),
      from: displayPerson(email.sender), to: email.to.map(displayPerson).join(", "), subject: email.subject,
      products: products.length ? products : event.complaint === "no" ? undefined : "not named",
      ...this.#referencesOf(event), ...this.#goodsOf(event), ...(event.quantity && { amount: showQuantity(event.quantity) }),
      ...(event.cause && { cause_given: event.cause }), ...(event.uncertainty && { uncertain: event.uncertainty }),
      evidence: event.evidence.map(({ message_id, quote }) => ({ message: message_id, quote })),
    };
  }

  #select(input: { types?: string[] | undefined; complaints?: string | undefined; products?: string[] | undefined; participants?: string[] | undefined; references?: string[] | undefined; sent_from?: string | undefined; sent_to?: string | undefined }) {
    const products = input.products?.length ? this.#ids(input.products, ["product"]) : null;
    if (products) for (const id of [...products]) for (const { type, from } of this.graph.in(id)) if (type === "form_of") products.add(from);
    const people = input.participants?.length ? this.#ids(input.participants, ["person", "organization"]) : null;
    const references = input.references?.length ? new Set(input.references.map((code) => `reference:${code.replace(/^reference:/, "").toUpperCase()}`)) : null;
    const tests: [string, (event: Event) => boolean][] = [
      ["types", (event) => !input.types?.length || input.types.includes(event.type)],
      ["complaints", (event) => !input.complaints || input.complaints === "all" || event.complaint === "yes" || (input.complaints === "only_and_unclear" && event.complaint === "unclear")],
      ["products", (event) => !products || this.graph.targets(event.id, "about").some((id) => products.has(id))],
      ["participants", (event) => {
        if (!people) return true;
        const email = this.dataset.byId.get(event.message_id)!;
        const around = [...this.graph.targets(event.id, "involves"), email.sender.id, ...email.to.map(({ id }) => id)];
        return around.some((id) => people.has(id) || this.graph.targets(id, "works_for").some((org) => people.has(org)));
      }],
      ["references", (event) => !references || this.graph.targets(event.id, "has_reference").some((id) => references.has(id))],
      ["dates", (event) => {
        const sent = localDate(this.dataset.byId.get(event.message_id)!.sentAt);
        return (!input.sent_from || sent >= input.sent_from) && (!input.sent_to || sent <= input.sent_to);
      }],
    ];
    const events = [...this.graph.events.values()].sort((a, b) => Date.parse(this.graph.sentAt(a.id)) - Date.parse(this.graph.sentAt(b.id)) || (a.id < b.id ? -1 : 1));
    // "Your 4 kg arrived" can be about the fresh form without saying so. Without it a total looks complete and is not, so it stays in and is marked.
    const formOpen = products ? new Set([...products].flatMap((id) => this.graph.out(id).filter(({ type }) => type === "form_of").map(({ to }) => to)).filter((id) => !products.has(id))) : new Set<string>();
    const open = formOpen.size > 0 ? events.filter((event) => tests.every(([name, test]) => name === "products" || test(event)) && !tests[2]![1](event) && this.graph.targets(event.id, "about").some((id) => formOpen.has(id))) : [];
    const found = events.filter((event) => open.includes(event) || tests.every(([, test]) => test(event)));
    // What only one filter kept out is what somebody may wonder about.
    const leftOut: Record<string, Record<string, number>> = {};
    for (const event of events) {
      const failed = tests.filter(([, test]) => !test(event)).map(([name]) => name);
      if (failed.length !== 1 || failed[0] === "dates" || open.includes(event)) continue;
      const by = (leftOut[failed[0]!] ??= {});
      by[event.type] = (by[event.type] ?? 0) + 1;
    }
    const variants = products ? [...products].flatMap((id) => [...this.graph.in(id), ...this.graph.out(id)].filter(({ type }) => type === "may_be_kind_of").map(({ from, to }) => (products.has(from) ? to : from))).filter((id) => !products.has(id)) : [];
    const emptyThreads = this.dataset.threads.filter(({ emails }) => !emails.some(({ id }) => this.#known(id))).length;
    return {
      found,
      notes: {
        ...(open.length && { form_not_stated: { note: `Included, but these messages name only ${[...formOpen].map((id) => this.graph.name(id)).join(", ")}. Check that they mean the form you asked for.`, events: open.map(({ id }) => id) } }),
        ...(Object.keys(leftOut).length && { left_out_by_filter: leftOut }),
        ...(variants.length && { other_products_with_a_similar_name: [...new Set(variants)].map((id) => ({ id, events: this.graph.in(id).filter(({ type }) => type === "about").length })) }),
        ...(emptyThreads && { threads_without_claims_or_events: emptyThreads }),
      },
    };
  }

  events({ limit, offset, ...input }: z.infer<typeof toolInputs.events>) {
    const { found, notes } = this.#select(input);
    const { shown, info } = this.#page("events", found, { limit, offset });
    const ids = new Set(shown.map(({ id }) => id));
    this.#see(shown.flatMap(({ evidence }) => evidence.map(({ message_id }) => message_id)), ids);
    const customers = [...new Set(found.flatMap(({ id }) => this.graph.targets(id, "complaint_from").map((customer) => this.graph.name(customer))))];
    return { ...info, ...(customers.length > 1 && { customers: { count: customers.length, names: customers } }), events: shown.map((event) => this.#eventLine(event)), ...notes, ...this.#conflictsOf(ids) };
  }

  aggregate({ metric, group_by, ...input }: z.infer<typeof toolInputs.aggregate>) {
    const { found, notes } = this.#select(input);
    const incidents = metric === "count_incidents";
    const unclearOnly = incidents ? found.filter(({ id }) => !this.#incidentOf.has(id)) : [];
    const units = [...new Map(found.filter(({ id }) => !incidents || this.#incidentOf.has(id)).map((event) => [incidents ? this.#incidentOf.get(event.id)!.id : event.id, event])).values()];
    if (metric === "sum_quantity" && new Set(units.filter(({ quantity }) => quantity).map(({ type }) => type)).size > 1) {
      throw new ToolError(`These events have different types (${[...new Set(units.map(({ type }) => type))].join(", ")}) and can describe the same goods twice. Choose one type.`);
    }
    const namesOf = (event: Event): string[] => {
      const email = this.dataset.byId.get(event.message_id)!;
      if (group_by === "type") return [event.type];
      if (group_by === "product") return this.graph.targets(event.id, "about").map((id) => this.graph.name(id));
      if (group_by === "customer") return email.sender.organization === this.dataset.owner ? email.to.map(({ organization }) => this.graph.name(`organization:${organization.replace(/[^\p{L}\p{N}]/gu, "")}`)) : [this.graph.name(this.graph.targets(email.sender.id, "works_for")[0]!)];
      if (group_by === "recipient") return email.to.map(displayPerson);
      if (group_by === "month") return [localDate(email.sentAt).slice(0, 7)];
      return ["all"];
    };
    const noAmount: string[] = [];
    const groups = new Map<string, { events: Event[]; value: number; unit: string | null }>();
    const ungrouped: string[] = [];
    let unit: string | null = null;
    let total = 0;
    for (const event of units) {
      let amount = 1;
      if (metric === "sum_quantity") {
        if (!event.quantity) { noAmount.push(event.id); continue; }
        const { value, units: u } = measure(event.quantity.value, event.quantity.unit, event.quantity.per_value, event.quantity.per_unit);
        const written = Object.keys(u).join("/");
        if (unit && unit !== written) throw new ToolError(`The amounts have different units (${unit} and ${written}). Filter by product.`);
        unit = written;
        amount = value;
      }
      total += amount;
      const names = new Set(namesOf(event));
      if (names.size === 0) ungrouped.push(event.id);
      for (const name of names) {
        const group = groups.get(name) ?? { events: [], value: 0, unit };
        group.events.push(event);
        group.value += amount;
        group.unit = unit;
        groups.set(name, group);
      }
    }
    const customers = (events: Event[]) => [...new Set(events.flatMap(({ id }) => this.graph.targets(id, "complaint_from").map((c) => this.graph.name(c))))];
    const list: AggregateGroup[] = [...groups].map(([name, group]) => ({ name, value: group.value, unit: group.unit, members: group.events.map(({ id }) => id), messages: [...new Set(group.events.map(({ message_id }) => message_id))], customers: customers(group.events) }))
      .sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1));
    const result: Aggregate = { id: `agg-${this.ledger.aggregates.size + 1}`, metric, group_by, total, groups: list, members: units.map(({ id }) => id), messages: [...new Set(units.map(({ message_id }) => message_id))] };
    this.ledger.aggregates.set(result.id, result);
    this.#see(result.messages, result.members);
    const typesOf = ({ members }: { members: string[] }) => Object.fromEntries([...Map.groupBy(members, (id) => this.graph.events.get(id)!.type)].map(([type, ids]) => [type, ids.length]));
    const asked = input.types ?? [];
    const byType = metric !== "sum_quantity" && group_by !== "type" && asked.length !== 1;
    if (byType) {
      result.types = typesOf(result);
      for (const group of list) group.types = typesOf(group);
    }
    const here = new Map(group_by === "product" ? list.map(({ name, members }) => [this.graph.targets(members[0]!, "about").find((id) => this.graph.name(id) === name) ?? "", name]) : []);
    const related = [...here].flatMap(([id, name]) => this.graph.out(id).filter(({ type, to }) => type === "may_be_kind_of" && here.has(to)).map(({ to }) => [here.get(to)!, name]));
    const every = list.filter((group) => asked.every((type) => type in typesOf(group))).map(({ name }) => name);
    const unclear = units.filter(({ id, complaint }) => incidents && complaint === "unclear" && this.#incidentOf.get(id)!.unclear).map(({ id }) => id);
    const duplicates = units.flatMap(({ id }) => (incidents ? this.#incidentOf.get(id)!.possibleDuplicateOf.map((other) => ({ event: id, may_repeat: other })) : []));
    return {
      id: result.id, metric, total, ...(unit && { unit }), ...(result.types && { total_by_type: result.types }), groups: list.map((group) => ({ ...group, details: group.members.map((id) => this.#memberLine(id)), members: undefined, messages: undefined, unit: group.unit ?? undefined, customers: undefined })),
      ...(asked.length > 1 && group_by !== "type" && group_by !== "none" && { groups_with_every_type: every }),
      ...(group_by === "product" && { note: "An event about two products is in both groups." }),
      ...(related.length > 0 && { perhaps_the_same_plant: { groups: related.map((names) => {
        const both = list.filter(({ name }) => names.includes(name));
        const ids = [...new Set(both.flatMap(({ members }) => members))];
        return { names, ...(metric !== "sum_quantity" && { together: ids.length }), sent: ids.map((id) => localDate(this.dataset.byId.get(this.graph.events.get(id)!.message_id)!.sentAt)).sort() };
      }), note: "Counted apart, because no message says that they are the same. If the question groups varieties or is about the plant in general, put them together and say so." } }),
      ...(ungrouped.length && { not_in_a_group: { reason: `no ${group_by} is named`, events: ungrouped.map((id) => this.#memberLine(id)) } }),
      ...(noAmount.length && { without_an_amount: noAmount.map((id) => this.#memberLine(id)) }), ...(unclear.length && { unclear_complaints: unclear }),
      ...(unclearOnly.length && { not_complaints: { count: unclearOnly.length, types: [...new Set(unclearOnly.map(({ type }) => type))] } }),
      ...(duplicates.length && { possible_duplicates: duplicates }), ...notes,
    };
  }
  #memberLine = (id: string) => {
    const event = this.graph.events.get(id)!;
    const customer = this.graph.targets(id, "complaint_from")[0];
    return [id, `sent ${localDate(this.dataset.byId.get(event.message_id)!.sentAt)}`, customer && this.graph.name(customer), event.type, this.graph.targets(id, "about").map((p) => this.graph.name(p)).join(" + ") || "product not named", event.quantity && showQuantity(event.quantity), event.references.join(", "), ...this.#otherEvidence(id).map(({ message_id }) => `with ${message_id}`)].filter(Boolean).join(" | ");
  };

  searchEmails({ query, sender, sent_from, sent_to, ...paging }: z.infer<typeof toolInputs.searchEmails>) {
    const senders = sender ? this.#ids([sender], ["person", "organization"]) : null;
    const { hits, unknownWords } = this.#index.search(query, (email) => {
      const sent = localDate(email.sentAt);
      return (!sent_from || sent >= sent_from) && (!sent_to || sent <= sent_to) && (!senders || senders.has(email.sender.id) || this.graph.targets(email.sender.id, "works_for").some((org) => senders.has(org)));
    });
    const { shown, info } = this.#page("searchEmails", hits, { limit: paging.limit ?? 8, offset: paging.offset });
    this.ledger.textSearches.push({ query, total: hits.length });
    this.#see(shown.map(({ email }) => email.id));
    return { ...info, searched_messages: this.dataset.emails.length, ...(unknownWords.length && { words_in_no_message: unknownWords }), results: shown.map(({ email, matched }) => ({ ...this.#emailLine(email), matched, ...(!this.#known(email.id) && { not_in_graph: true }) })) };
  }
  #emailLine = (email: Email) => {
    if (this.ledger.shown.has(email.id)) return { id: email.id, note: "You already have the text of this message from an earlier result." };
    this.ledger.shown.add(email.id);
    return this.#fullEmail(email);
  };
  #fullEmail = (email: Email) => ({ id: email.id, thread: email.threadId, subject: email.subject, sent: sentText(email), from: displayPerson(email.sender), to: email.to.map(displayPerson).join(", "), ...(email.inReplyTo && { answers: email.inReplyTo }), text: email.body, ...this.#itemsOf(email.id) });

  /** What the graph read from a message, so that words, claims and amounts can be used together. */
  #itemsOf(message: string) {
    const claims = [...this.graph.claims.values()].filter(({ message_id }) => message_id === message);
    const events = [...this.graph.events.values()].filter(({ message_id }) => message_id === message);
    this.#see([], [...claims, ...events].map(({ id }) => id));
    if (claims.length + events.length === 0) return { in_graph: "nothing" };
    return { in_graph: [...claims, ...events].map(({ id }) => this.#itemLine(id)) };
  }
  #itemLine = (id: string) => [this.#amountLine(id), ...this.#otherEvidence(id).map(({ message_id, quote }) => `with ${message_id}: "${quote}"`)].join(" | ");
  #amountLine(id: string) {
    const item = (this.graph.claims.get(id) ?? this.graph.events.get(id))!;
    const label = "predicate" in item ? `${this.graph.nodes.get(id)!.name} (${item.certainty})` : `${item.type}: ${item.products.map(({ name }) => name).join(" + ") || ("goods" in this.#goodsOf(item) ? "goods not named" : "")}`;
    return [id, label, item.quantity && showQuantity(item.quantity), item.time && [item.time.date, item.time.clock].filter(Boolean).join(" ")].filter(Boolean).join(" | ");
  }

  readEmails({ ids, with_thread }: z.infer<typeof toolInputs.readEmails>) {
    const wanted = ids.map((id) => id.trim().toUpperCase());
    const unknown = wanted.filter((id) => !this.dataset.byId.has(id));
    const threads = new Set(wanted.flatMap((id) => this.dataset.byId.get(id)?.threadId ?? []));
    const emails = this.dataset.emails.filter(({ id, threadId }) => wanted.includes(id) || (with_thread && threads.has(threadId)));
    this.#see(emails.map(({ id }) => id));
    const items = new Set([...this.graph.claims.values(), ...this.graph.events.values()].filter(({ message_id }) => emails.some(({ id }) => id === message_id)).map(({ id }) => id));
    return { emails: emails.slice(0, 20).map(this.#emailLine), ...(emails.length > 20 && { truncated: true, not_shown: emails.slice(20).map(({ id }) => id) }), ...(unknown.length && { unknown }), ...this.#conflictsOf(items) };
  }

  /** The amounts the agent has come across. What somebody stated comes before what happened once. */
  amountsFound(): string[] {
    const has = (id: string) => (this.graph.claims.get(id) ?? this.graph.events.get(id))?.quantity;
    return [...this.ledger.items].filter(has).sort((a, b) => Number(this.graph.events.has(a)) - Number(this.graph.events.has(b))).slice(0, 14).map((id) => this.#amountLine(id));
  }

  /** Which of these amounts lead to another one: a rate, and an amount of what the rate starts from. */
  amountsThatFit(): string[] {
    const claims = [...this.ledger.items].flatMap((id) => this.graph.claims.get(id) ?? []).filter(({ quantity }) => quantity);
    return claims.filter(({ predicate }) => predicate === "yields").flatMap(({ id }) => {
      const rate = this.#operand(id);
      const start = claims.find((claim) => claim.id !== id && rate.per !== null && this.#operand(claim.id).of === rate.per);
      return start && rate.of ? [`${start.id} multiplied by ${id} gives the planned amount of ${this.graph.name(rate.of)}`] : [];
    });
  }

  calculate({ steps }: z.infer<typeof toolInputs.calculate>) {
    try {
      // Before the first result, "calc-1" can only mean the first step of this call.
      const own = this.ledger.calculations.size > 0 ? steps : steps.map((step, i) => ({ ...step, args: step.args.map((ref) => steps.slice(0, i)[Number(/^calc-(\d+)$/.exec(ref)?.[1]) - 1]?.id ?? ref) }));
      const { calculation, operand, parts } = calculate(`calc-${this.ledger.calculations.size + 1}`, own, (ref) => this.#operand(ref));
      this.ledger.calculations.set(calculation.id, calculation);
      // Under its own name a step means the latest calculation that has such a step.
      for (const [name, part] of parts) this.#results.set(name, part).set(`${calculation.id}.${name}`, part);
      this.#results.set(calculation.id, operand);
      return calculation;
    } catch (error) {
      if (error instanceof CalculationError) {
        const usable = this.amountsFound();
        throw new ToolError(`${error.message}${usable.length ? ` Amounts you have found: ${usable.join("; ")}.` : " You have not found any amounts yet. Try neighbors for the product or the organization."}`);
      }
      throw error;
    }
  }
  /** A written day has to come from a message of this run, or from the question. */
  #dayOperand(ref: string, date: string, clock?: string): Operand {
    const base = { ref, label: ref, value: Date.parse(`${date}T${clock ?? "00:00"}:00Z`) / 60_000, units: {}, moment: true, day: !clock, of: null, per: null, quote: null };
    const about = [...this.ledger.items].filter((id) => (this.graph.claims.get(id) ?? this.graph.events.get(id))?.time?.date === date);
    const messages = [...this.ledger.messages].filter((id) => {
      const email = this.dataset.byId.get(id)!;
      if (clock && !clockTimes(email.body).has(clock) && email.sentAt.slice(11, 16) !== clock) return false;
      return localDate(email.sentAt) === date || about.some((item) => item.startsWith(`${id}#`)) || relativeDays(email.body, email.sentAt).includes(date) || writtenDays(email.body).some(({ monthDay, year }) => monthDay === date.slice(5) && (year === null || String(year) === date.slice(0, 4)));
    });
    if (messages.length > 0) return { ...base, certainty: "stated", messages: [] };
    if (writtenDays(this.question).some(({ monthDay }) => monthDay === date.slice(5))) return { ...base, certainty: "assumption", messages: [] };
    throw new CalculationError(`No message that you have seen is from ${date} or names it${clock ? ` together with ${clock}` : ""}.`);
  }
  #operand(ref: string): Operand {
    const name = ref.replace(/\.(total|result)$/, "");
    const earlier = this.#results.get(name) ?? this.#results.get(name.replace(/^calc-/, ""));
    if (earlier) return earlier;
    const [, date, clock] = /^(?:given:)?\s*(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?$/.exec(ref) ?? [];
    if (date) return this.#dayOperand(ref, date, clock);
    const amount = parseAmount(ref);
    if (amount) {
      const question = numbersIn(this.question);
      if (question.has(amount.number)) return fromQuestion(ref, amount, question);
      // "From January to March" gives three months, although the question does not say the number.
      if ((sameUnits(amount.units, { month: 1 }) || Object.keys(amount.units).length === 0) && monthsSpanned(this.question).has(amount.value)) return { ...fromQuestion(ref, amount, new Set([amount.number])), certainty: "stated" };
      // An amount copied from a message stands for the claim it was copied from, so it keeps its source.
      const items = [...this.ledger.items].sort((a, b) => Number(this.graph.claims.has(b)) - Number(this.graph.claims.has(a)));
      const isSame = (m: Measure) => m.value === amount.value && sameUnits(m.units, amount.units);
      for (const id of items) {
        const q = (this.graph.claims.get(id) ?? this.graph.events.get(id))?.quantity;
        if (q && isSame(measure(q.value, q.unit, q.per_value, q.per_unit))) return this.#operand(id);
      }
      // "100 seeds" and "1 kg" are the two halves of "1 kg per 100 seeds".
      for (const id of items) {
        const q = this.graph.claims.get(id)?.quantity;
        if (!q?.per_unit) continue;
        const rate = this.#operand(id);
        if (isSame(measure(q.value, q.unit))) return { ...rate, ...amount, ref: `${id} (${ref})`, per: null };
        // "100 seeds per kg" is the same rate the other way round.
        if (rate.per && sameUnits(combine({ value: 1, units: {} }, rate, -1).units, amount.units) && Math.abs(amount.value * rate.value - 1) < 1e-9) return { ...rate, ...amount, ref: `${id} (${ref})`, of: rate.per, per: rate.of };
        if (rate.per && isSame(measure(q.per_value!, q.per_unit))) return { ...rate, ...amount, ref: `${id} (${ref})`, of: rate.per, per: null };
      }
      // So does an amount copied from an earlier result.
      const result = [...this.#results.values()].findLast((operand) => !operand.moment && (isSame(operand) || (Object.keys(amount.units).length === 0 && round(operand.value) === amount.number)));
      if (result && isSame(result)) return result;
      if (Object.keys(amount.units).length === 0) {
        if (result) throw new CalculationError(`A bare number has no source. For ${amount.number} use "${result.ref}".`);
        for (const id of items) {
          const q = (this.graph.claims.get(id) ?? this.graph.events.get(id))?.quantity;
          if (q?.value === amount.number) throw new CalculationError(`A bare number has no source. For ${amount.number} use "${id}", which is ${showQuantity(q)}.`);
          if (q?.per_unit && q.per_value === amount.number) throw new CalculationError(`${amount.number} belongs to the rate "${id}", which is ${showQuantity(q)}. Do not divide: multiply the amount by "${id}".`);
        }
        throw new CalculationError(`Write ${amount.number} with its unit, or use the id of the claim or event it comes from. Units are converted for you, so grams can be subtracted from kilos.`);
      }
      return fromQuestion(ref, amount, question);
    }
    const letter = this.dataset.byId.get(/^([^#]+)(?:(?:#[ce]\d+)?\.sent|\.(?:time|when|date|day))$/.exec(ref)?.[1] ?? "");
    if (letter) {
      if (!this.ledger.messages.has(letter.id)) throw new CalculationError(`No tool has returned ${letter.id} yet. Look it up first.`);
      return { ref, label: `when ${letter.id} was sent`, messages: [letter.id], quote: null, certainty: "stated", value: Date.parse(`${letter.sentAt.slice(0, 16)}:00Z`) / 60_000, units: {}, moment: true, of: null, per: null };
    }
    const [, aggregateId, part] = /^(agg-\d+)\.(.+)$/.exec(ref) ?? [];
    const aggregate = aggregateId && this.ledger.aggregates.get(aggregateId);
    if (aggregate) {
      const group = part === "total" ? { name: "total", value: aggregate.total, unit: aggregate.groups[0]?.unit ?? null, messages: aggregate.messages } : aggregate.groups.find(({ name }) => plain(name) === plain(part!));
      if (!group) throw new CalculationError(`${aggregateId} has no group "${part}". It has ${aggregate.groups.map(({ name }) => name).join(", ")}.`);
      return { ...measure(group.value, group.unit), ref, label: `${aggregate.metric} ${group.name}`, of: null, per: null, certainty: "stated", messages: group.messages, quote: null };
    }
    const [, item, field] = /^(.+#[ce]\d+)(\.time|\.when|\.date|\.quantity|\.amount)?$/.exec(ref) ?? [];
    const claim = item ? this.graph.claims.get(item) : undefined;
    const event = item ? this.graph.events.get(item) : undefined;
    const found = claim ?? event;
    if (!found && /^calc-\d+$/.test(ref)) throw new CalculationError(`There is no ${ref} yet. Inside one call, use the name of the earlier step.`);
    if (!found) throw new CalculationError(`"${ref}" is not a claim, an event, a count, an earlier step or a value from the question.`);
    if (!this.ledger.items.has(item!)) throw new CalculationError(`No tool has returned ${item} yet. Look it up first.`);
    const messages = [...new Set(found.evidence.map(({ message_id }) => message_id))];
    const base = { ref, label: this.graph.nodes.get(item!)!.name, messages, quote: found.evidence[0]!.quote, certainty: claim?.certainty ?? "stated" };
    if (field === ".time" || field === ".when" || field === ".date") {
      if (found.time?.date && (!found.time.clock || field === ".date")) return { ...base, value: Date.parse(`${found.time.date}T00:00:00Z`) / 60_000, units: {}, moment: true, day: true, of: null, per: null };
      if (!found.time?.date || !found.time.clock) throw new CalculationError(`${item} has no day and clock time. For when the message was written use "${item!.split("#")[0]}.sent".`);
      return { ...base, value: Date.parse(`${found.time.date}T${found.time.clock}:00Z`) / 60_000, units: {}, moment: true, of: null, per: null };
    }
    if (!found.quantity) throw new CalculationError(`${item} has no amount.`);
    const { value, unit, per_value, per_unit } = found.quantity;
    const about = claim ? this.graph.edges.find((edge) => edge.item === claim.id && edge.type === claim.predicate) : undefined;
    const of = about?.to.startsWith("product:") ? about.to : (event ? (this.graph.targets(event.id, "about")[0] ?? null) : null);
    return { ...base, ...measure(value, unit, per_value, per_unit), of, per: claim?.predicate === "yields" ? (about?.from ?? null) : null };
  }
}

/** One typing mistake, for names of five letters or more. */
function near(a: string, b: string): boolean {
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}
