import { readFile, writeFile } from "node:fs/promises";
import type { Dataset, Email } from "./emails.ts";
import type { Extraction } from "./extract.ts";
import { findPerson, organizationKey, plantName } from "./names.ts";

export type Node = {
  id: string;
  kind: "email" | "person" | "organization" | "product" | "project" | "event" | "reference";
  name: string;
  /** Organizations only. */
  role?: string;
  /** People whose name fits several addresses. */
  unsure?: true;
  /** Events only. */
  type?: string;
  complaint?: boolean;
  date?: string | null;
  sentAt?: string;
  cause?: string | null;
};
export type Relation = {
  type: string;
  from: string;
  to: string;
  /** The proof: the email, when it was sent, and the words in it. */
  email: string;
  sentAt: string;
  quote: string | null;
  source: "code" | "model";
  amount?: { value: number; unit: string } | null;
  period?: string | null;
  date?: string | null;
  certainty?: string;
};
export type Graph = { nodes: Node[]; relations: Relation[] };

/** Joins what all emails say into one graph. Needs no model, so the same input always gives the same graph. */
export function buildGraph(dataset: Dataset, extractions: Map<string, Extraction>): Graph {
  const nodes = new Map<string, Node>();
  const relations: Relation[] = [];
  const spellings = new Map<string, string[]>();
  const roles = new Map<string, string[]>();

  const add = (node: Node) => {
    if (!nodes.has(node.id)) nodes.set(node.id, node);
    return node.id;
  };
  const organization = (name: string) => {
    const key = organizationKey(name);
    spellings.set(key, [...(spellings.get(key) ?? []), name]);
    return add({ id: `organization:${key}`, kind: "organization", name: key });
  };
  const person = (name: string, email: Email) => {
    const address = findPerson(name, email, dataset);
    if (address) return `person:${address}`;
    return add({ id: `person:${name.trim().toLowerCase()}?${email.id}`, kind: "person", name, unsure: true });
  };

  for (const { address, organization: domain } of dataset.people) {
    const first = address.split("@")[0];
    add({ id: `person:${address}`, kind: "person", name: first[0].toUpperCase() + first.slice(1) });
    organization(domain);
  }
  const known = new Set<string>();
  const references = referencesByThread(dataset.emails);
  const projectName = projectNames(dataset.emails, extractions);

  for (const email of dataset.emails) {
    const extraction = extractions.get(email.id);
    if (!extraction) throw new Error(`${email.id} has not been read yet. Run npm run extract -- --all.`);
    const link = (type: string, from: string, to: string, quote: string | null, extra: Partial<Relation> = {}) =>
      relations.push({ type, from, to, email: email.id, sentAt: email.sentAt, quote, source: "model", ...extra });
    const byCode = { source: "code" } as const;
    const product = ({ name, form }: { name: string; form: string | null }) => {
      const plant = plantName(name);
      const base = add({ id: `product:${plant}`, kind: "product", name: plant });
      if (!form) return base;
      const id = `${base} ${form}`;
      if (!nodes.has(id)) link("form_of", add({ id, kind: "product", name: `${plant} ${form}` }), base, null, byCode);
      return id;
    };
    const thing = (item: Extraction["facts"][number]["subject"]) => {
      if (item.kind === "product") return product(item);
      if (item.kind === "organization") return organization(item.name);
      if (item.kind === "person") return person(item.name, email);
      const name = projectName(item.name, email.threadId);
      return add({ id: `project:${name.toLowerCase()}`, kind: "project", name });
    };

    const emailNode = add({ id: `email:${email.id}`, kind: "email", name: email.subject, sentAt: email.sentAt });
    if (email.inReplyTo) link("answers", emailNode, `email:${email.inReplyTo}`, null, byCode);
    for (const address of [email.from, ...email.to]) {
      if (known.has(address)) continue;
      known.add(address);
      link("works_for", `person:${address}`, organization(address), address, byCode);
    }
    for (const to of email.to) link("emailed", `person:${email.from}`, `person:${to}`, null, byCode);
    for (const { name, role, quote } of extraction.organizations) {
      const id = organization(name);
      roles.set(id, [...(roles.get(id) ?? []), role]);
      if (id !== "organization:botanix") link("mentions", emailNode, id, quote);
    }
    for (const { reference, from } of references.get(email.threadId) ?? []) {
      const id = add({ id: `reference:${reference}`, kind: "reference", name: reference });
      if (from.id === email.id || email.body.includes(reference)) link("mentions", emailNode, id, reference, byCode);
    }

    for (const { type, subject, object, quote, amount, period, date, certainty } of extraction.facts) {
      link(type, thing(subject), thing(object), quote, { amount, period, date, certainty });
    }

    extraction.events.forEach(({ type, complaint, summary, date, organizations, products, people, cause, quote }, index) => {
      const id = `event:${email.id}-${index + 1}`;
      add({ id, kind: "event", name: summary, type, complaint, date, sentAt: email.sentAt, cause });
      const about = [...organizations.map(organization).filter((to) => to !== "organization:botanix"), ...products.map(product)];
      for (const to of new Set(about)) link("about", id, to, quote);
      for (const to of new Set(people.map((name) => person(name, email)))) link("involves", id, to, quote);
      if (complaint) link("reported_by", id, organization(email.from), quote);
      for (const { reference, from } of references.get(email.threadId) ?? []) {
        // The proof is the email that writes the number, not always this one.
        link("has_reference", id, `reference:${reference}`, reference, { ...byCode, email: from.id, sentAt: from.sentAt });
      }
    });
  }

  for (const node of nodes.values()) {
    if (node.kind !== "organization") continue;
    node.name = bestSpelling(spellings.get(node.id.replace("organization:", "")) ?? [node.name]);
    node.role = mostCommon((roles.get(node.id) ?? []).filter((role) => role !== "unknown")) ?? "unknown";
  }
  return { nodes: [...nodes.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), relations };
}

export async function saveGraph(graph: Graph, file: string | URL) {
  await writeFile(file, `${JSON.stringify(graph, null, 2)}\n`);
}

export async function loadGraph(file: string | URL): Promise<Graph> {
  return JSON.parse(await readFile(file, "utf8"));
}

/** Booking and slip numbers such as PU-317. Emails of one conversation share them. */
function referencesByThread(emails: Email[]) {
  const found = new Map<string, { reference: string; from: Email }[]>();
  for (const email of emails) {
    const inThread = found.get(email.threadId) ?? [];
    for (const [reference] of email.body.matchAll(/\b[A-Z]{1,4}-\d{2,}\b/g)) {
      if (!inThread.some((known) => known.reference === reference)) inThread.push({ reference, from: email });
    }
    found.set(email.threadId, inThread);
  }
  return found;
}

/** Two customers can both have a "Centella project", so the customer named in the conversation is part of the name. */
function projectNames(emails: Email[], extractions: Map<string, Extraction>) {
  const customers = new Map<string, string>();
  const everywhere = new Map<string, Set<string>>();
  for (const { id, threadId } of emails) {
    for (const { type, subject, object } of extractions.get(id)?.facts ?? []) {
      if (type !== "project_for") continue;
      const name = subject.name.trim().toLowerCase();
      customers.set(`${threadId} ${name}`, object.name);
      everywhere.set(name, (everywhere.get(name) ?? new Set()).add(object.name));
    }
  }
  return (written: string, threadId: string) => {
    const name = written.trim();
    const all = [...(everywhere.get(name.toLowerCase()) ?? [])];
    const customer = customers.get(`${threadId} ${name.toLowerCase()}`) ?? (all.length === 1 ? all[0] : undefined);
    return customer ? `${name} for ${customer}` : name;
  };
}

function bestSpelling(names: string[]) {
  const written = names.filter((name) => !/[@.]/.test(name));
  const score = (name: string) => (/\s/.test(name) ? 2 : 0) + (/^[A-Z]/.test(name) ? 1 : 0);
  const best = written.sort((a, b) => score(b) - score(a) || (a < b ? -1 : 1))[0] ?? organizationKey(names[0]);
  return best[0].toUpperCase() + best.slice(1);
}

function mostCommon(values: string[]) {
  const count = (value: string) => values.filter((other) => other === value).length;
  return [...new Set(values)].sort((a, b) => count(b) - count(a) || (a < b ? -1 : 1))[0];
}
