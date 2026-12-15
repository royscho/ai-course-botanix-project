import { findConflicts } from "./conflicts.ts";
import type { Dataset } from "./emails.ts";
import type { Graph, Node, Relation } from "./graph.ts";
import { organizationKey, plantName } from "./names.ts";

type EventFilter = { type?: string; complaint?: boolean; about?: string; limit?: number };

/** The read-only tools of the answering agent. Everything they return names the emails that prove it. */
export function graphTools(graph: Graph, dataset: Dataset) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const emails = new Map(dataset.emails.map((email) => [email.id, email]));
  const touching = new Map<string, Relation[]>();
  for (const relation of graph.relations) {
    for (const id of new Set([relation.from, relation.to])) touching.set(id, [...(touching.get(id) ?? []), relation]);
  }
  const of = (id: string) => touching.get(id) ?? [];
  const employer = (id: string) => of(id).find(({ type, from }) => type === "works_for" && from === id)?.to;
  const label = (id: string) => {
    const node = nodes.get(id)!;
    const works = node.kind === "person" ? employer(id) : undefined;
    return { id, name: works ? `${node.name} (${nodes.get(works)!.name})` : node.name };
  };
  const unknownId = (id: string) => ({ status: "unknown_id" as const, message: `There is no ${id}. Use find to get an ID.` });

  function find({ name }: { name: string }) {
    const key = organizationKey(name);
    const plant = plantName(name);
    const matches = graph.nodes
      .filter(({ kind }) => kind !== "email" && kind !== "event")
      .filter((node) => key !== "" && (organizationKey(node.name).includes(key) || (node.kind === "product" && node.name.startsWith(plant))))
      .map(({ id, kind, role }) => ({ ...label(id), kind, ...(role && { role }) }));
    return { matches };
  }

  function connections({ id, type }: { id: string; type?: string }) {
    if (!nodes.has(id)) return unknownId(id);
    const related = of(id).filter((relation) => !type || relation.type === type);
    const lines = new Map<string, ReturnType<typeof line>>();
    for (const relation of related) {
      const { from, to, amount, period, date, certainty } = relation;
      const key = JSON.stringify([relation.type, from, to, amount, period, date, certainty]);
      const known = lines.get(key);
      if (!known) lines.set(key, line(relation));
      else if (!known.emails.includes(relation.email)) known.emails.push(relation.email);
    }
    return { status: "ok" as const, connections: [...lines.values()], conflicts: findConflicts(related, emails) };
  }

  const line = ({ type, from, to, email, quote, amount, period, date, certainty }: Relation) => ({
    type,
    from: label(from),
    to: label(to),
    ...(amount && { amount }),
    ...(period && { period }),
    ...(date && { date }),
    ...(certainty && { certainty }),
    ...(quote && { quote }),
    emails: [email],
  });

  /** The events that fit, oldest first. A plant also covers its seeds and its fresh or dried form. */
  function select({ type, complaint, about }: EventFilter) {
    const wanted = about && new Set([about, ...of(about).filter((r) => r.type === "form_of" && r.to === about).map(({ from }) => from)]);
    return graph.nodes
      .filter((node) => node.kind === "event" && (!type || node.type === type) && (complaint === undefined || node.complaint === complaint))
      .filter(({ id }) => !wanted || of(id).some(({ from, to }) => from === id && wanted.has(to)))
      .sort((a, b) => Date.parse(a.sentAt!) - Date.parse(b.sentAt!) || (a.id < b.id ? -1 : 1));
  }
  const targets = (event: Node, type: string) => of(event.id).filter((r) => r.type === type && r.from === event.id).map(({ to }) => to);
  const emailOf = (event: Node) => event.id.replace(/^event:|-\d+$/g, "");

  function events({ limit = 30, ...filter }: EventFilter) {
    if (filter.about && !nodes.has(filter.about)) return unknownId(filter.about);
    const found = select(filter);
    const shown = found.slice(0, limit).map((event) => ({
      type: event.type!,
      summary: event.name,
      date: event.date ?? null,
      sentAt: event.sentAt!,
      cause: event.cause ?? null,
      complaint: event.complaint!,
      about: targets(event, "about").map((id) => nodes.get(id)!.name).sort(),
      people: targets(event, "involves").map((id) => label(id).name),
      reportedBy: targets(event, "reported_by").map((id) => nodes.get(id)!.name)[0] ?? null,
      references: targets(event, "has_reference").map((id) => nodes.get(id)!.name),
      emails: [emailOf(event)],
    }));
    return { status: "ok" as const, total: found.length, shown: shown.length, events: shown };
  }

  function countEvents({ by, ...filter }: EventFilter & { by: "type" | "product" | "organization" }) {
    if (filter.about && !nodes.has(filter.about)) return unknownId(filter.about);
    const groups = new Map<string, string[]>();
    const found = select(filter);
    for (const event of found) {
      const names =
        by === "type" ? [event.type!] : targets(event, "about").map((id) => nodes.get(id)!).filter(({ kind }) => kind === by).map(({ name }) => name);
      for (const name of names) groups.set(name, [...(groups.get(name) ?? []), emailOf(event)]);
    }
    return {
      status: "ok" as const,
      total: found.length,
      groups: [...groups]
        .map(([name, ids]) => ({ name, count: ids.length, emails: ids }))
        .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)),
    };
  }

  function readEmails({ ids }: { ids: string[] }) {
    return {
      emails: ids.flatMap((id) => emails.get(id) ?? []),
      unknown: ids.filter((id) => !emails.has(id)),
    };
  }

  return { find, connections, events, countEvents, readEmails };
}
