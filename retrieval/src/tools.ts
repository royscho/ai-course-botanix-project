import { findConflicts } from "./conflicts.ts";
import type { Dataset } from "./emails.ts";
import { emailsNaming } from "./gaps.ts";
import type { Graph, Node, Relation } from "./graph.ts";
import { organizationKey, plantName } from "./names.ts";

// What a thing is or does comes before who wrote about it, so a cut list keeps the facts.
const order = [
  "runs", "project_for", "project_delivers", "only_supplier_of", "supplies", "buys", "grows_into", "form_of", "works_for",
  "has_reference", "reported_by", "about", "involves", "emailed", "mentions", "answers",
];

/** How many emails are named behind one line. The counts always cover all of them. */
const shownEmails = 12;
const countTypes = (items: { type?: string }[]) => {
  const counts: Record<string, number> = {};
  for (const { type = "other" } of items) counts[type] = (counts[type] ?? 0) + 1;
  return counts;
};
/** What a filter or a limit left out, per type. */
const difference = (all: Record<string, number>, shown: Record<string, number>) =>
  Object.fromEntries(Object.entries(all).map(([type, count]) => [type, count - (shown[type] ?? 0)] as const).filter(([, count]) => count > 0));
const isBotanix = (name: string) => name.endsWith("(Botanix)");

type EventFilter = { type?: string; complaint?: boolean; about?: string; limit?: number };

/** The read-only tools of the answering agent. Everything they return names the emails that prove it. */
export function graphTools(graph: Graph, dataset: Dataset) {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const emails = new Map(dataset.emails.map((email) => [email.id, email]));
  const touching = new Map<string, Relation[]>();
  for (const relation of graph.relations) {
    for (const id of new Set([relation.from, relation.to])) {
      const known = touching.get(id);
      if (known) known.push(relation);
      else touching.set(id, [relation]);
    }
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
    const words = name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const plant = plantName(name);
    const found = graph.nodes
      .filter(({ kind }) => kind !== "email" && kind !== "event")
      .map((node) => ({ node, written: label(node.id).name }))
      .filter(({ node, written }) => {
        if (key === "") return false;
        const text = written.toLowerCase();
        return organizationKey(node.name).includes(key) || words.every((word) => text.includes(word)) || (node.kind === "product" && node.name.startsWith(plant));
      })
      // Its own name before its employer's, then the closest name, then the people of Botanix.
      .sort((a, b) => Number(organizationKey(b.node.name).includes(key)) - Number(organizationKey(a.node.name).includes(key)) || a.node.name.length - b.node.name.length || Number(isBotanix(b.written)) - Number(isBotanix(a.written)));
    const matches = found.slice(0, 20).map(({ node: { id, kind, role } }) => ({ ...label(id), kind, ...(role && { role }) }));
    return { total: found.length, shown: matches.length, matches };
  }

  /** The agent often writes "PU-317" or "MSG-071", as the emails do, without the kind in front. */
  const fullId = (id: string) =>
    [id, `reference:${id.toUpperCase()}`, `email:${id.toUpperCase()}`].find((candidate) => nodes.has(candidate)) ?? id;

  /** Emails that write the name of a thing while the graph has nothing about it from them: the reading may have missed it. */
  const notInGraph = (id: string) => {
    const node = nodes.get(id)!;
    if ((node.kind !== "product" && node.kind !== "organization") || id === "organization:botanix") return [];
    const plant = node.kind === "product" ? (of(id).find(({ type, from }) => type === "form_of" && from === id)?.to ?? id) : id;
    const forms = of(plant).filter(({ type, to }) => type === "form_of" && to === plant).map(({ from }) => from);
    // "Sage project for Foxfield Studio" names sage too, and the graph has that email on the project.
    const name = nodes.get(plant)!.name.toLowerCase();
    const longer = [...nodes.values()].filter((other) => ["project", "product"].includes(other.kind) && ` ${other.name.toLowerCase()} `.includes(` ${name} `)).map(({ id }) => id);
    const known = new Set([plant, ...forms, ...longer].flatMap(of).map(({ email }) => email));
    return emailsNaming(nodes.get(plant)!.name, dataset.emails).filter(({ id }) => !known.has(id));
  };

  /** Every event about the same thing, or every event, whatever type was asked for. */
  const around = ({ about, complaint }: EventFilter) => (about ? countTypes(select({ about, complaint: undefined })) : countTypes(select({ complaint })));

  function connections({ id: written, type, limit = 30 }: { id: string; type?: string; limit?: number }) {
    const id = fullId(written);
    if (!nodes.has(id)) return unknownId(id);
    const related = of(id);
    const lines = new Map<string, ReturnType<typeof line>>();
    for (const relation of related) {
      const { from, to, amount, period, date, certainty } = relation;
      const key = JSON.stringify([relation.type, from, to, amount, period, date, certainty]);
      const known = lines.get(key);
      if (!known) lines.set(key, line(relation));
      else if (!known.emails.includes(relation.email)) known.emails.push(relation.email);
    }
    const everything = [...lines.values()].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
    const sorted = everything.filter((line) => !type || line.type === type);
    const byType = countTypes(everything);
    const conflicts = findConflicts(related, emails);
    const missed = notInGraph(id);
    const shown = sorted.slice(0, limit).map((line) => ({ ...line, emails: line.emails.slice(0, shownEmails) }));
    return {
      status: "ok" as const,
      total: sorted.length,
      shown: shown.length,
      byType,
      connections: shown,
      notShown: difference(byType, countTypes(shown)),
      notInGraph: { total: missed.length, ids: missed.slice(0, 10).map(({ id }) => id), texts: missed.slice(0, 3).map(({ id, body }) => ({ id, body })) },
      totalConflicts: conflicts.length,
      conflicts: conflicts.slice(0, 5),
    };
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

  function events({ limit = 30, about: written, ...rest }: EventFilter) {
    const filter = { ...rest, about: written && fullId(written) };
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
      references: targets(event, "has_reference"),
      emails: [emailOf(event)],
    }));
    return { status: "ok" as const, total: found.length, shown: shown.length, events: shown, notShown: difference(around(filter), countTypes(shown)) };
  }

  function countEvents({ by, about: written, ...rest }: EventFilter & { by: "type" | "product" | "organization" }) {
    const filter = { ...rest, about: written && fullId(written) };
    if (filter.about && !nodes.has(filter.about)) return unknownId(filter.about);
    const groups = new Map<string, Set<string>>();
    const found = select(filter);
    for (const event of found) {
      const names =
        by === "type" ? [event.type!] : targets(event, "about").map((id) => nodes.get(id)!).filter(({ kind }) => kind === by).map(({ name }) => name);
      for (const name of names) groups.set(name, (groups.get(name) ?? new Set()).add(emailOf(event)));
    }
    const sorted = [...groups].sort(([a, x], [b, y]) => y.size - x.size || (a < b ? -1 : 1));
    return {
      status: "ok" as const,
      // Counted in emails: one email can report two events, and then it is in two groups.
      total: new Set(found.map(emailOf)).size,
      totalGroups: sorted.length,
      notShown: difference(around(filter), countTypes(found)),
      groups: sorted.slice(0, 20).map(([name, ids]) => ({ name, count: ids.size, emails: [...ids].slice(0, shownEmails) })),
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
