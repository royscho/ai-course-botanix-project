import type { graphTools } from "./tools.ts";

type Tools = ReturnType<typeof graphTools>;
const line = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" | ");

// The agent reads every result again at each step, so results are short lines instead of JSON.

export function findText(tools: Tools, { names }: { names: string[] }) {
  return names
    .map((name) => {
      const { total, shown, matches } = tools.find({ name });
      if (total === 0) return `"${name}": nothing found`;
      const cut = shown < total ? `, the first ${shown} of ${total}` : "";
      return [`"${name}"${cut}:`, ...matches.map(({ id, name, role }) => line(id, name, role))].join("\n");
    })
    .join("\n\n");
}

export function connectionsText(tools: Tools, { ids, type }: { ids: string[]; type?: string }) {
  const listed = new Set<string>();
  return ids
    .map((id) => {
      const result = tools.connections({ id, type });
      if (result.status !== "ok") return result.message;
      const { total, shown, byType, connections, conflicts, totalConflicts } = result;
      const lines = connections
        .map(({ type, from, to, amount, period, date, certainty, quote, emails }) =>
          line(
            from.id, type, to.id,
            amount && `${amount.value} ${amount.unit}${period ? ` (for: ${period})` : ""}`,
            !amount && period,
            date,
            certainty !== "stated" && certainty,
            quote && JSON.stringify(quote),
            emails.join(", "),
          ),
        )
        .filter((text) => !listed.has(text) && listed.add(text));
      const cut = shown < total ? `, ${shown} of ${total} shown (${Object.entries(byType).map(([name, count]) => `${name} ${count}`).join(", ")})` : "";
      const against = conflicts.map(({ rule, sides }) =>
        `CONFLICT, ${rule}: ${sides
          .map(({ from, type, to, amount, date, quote, email, preferred }) =>
            `${line(from, type, to, amount && `${amount.value} ${amount.unit}`, date, quote && JSON.stringify(quote), email)}${preferred ? " (preferred)" : ""}`)
          .join(" <> ")}`,
      );
      if (totalConflicts > conflicts.length) against.push(`${totalConflicts} conflicts in all`);
      return [`${id}${cut}:`, ...lines, ...against].join("\n");
    })
    .join("\n\n");
}

export function eventsText(tools: Tools, filter: Parameters<Tools["events"]>[0]) {
  const result = tools.events(filter);
  if (result.status !== "ok") return result.message;
  const lines = result.events.map(({ type, summary, date, sentAt, cause, complaint, about, people, references, emails }) =>
    line(
      emails.join(", "),
      `sent ${sentAt.slice(0, 16).replace("T", " ")}`,
      complaint ? `complaint: ${type}` : type,
      date && `happened ${date}`,
      summary,
      about.length > 0 && `about ${about.join(", ")}`,
      people.length > 0 && `people ${people.join(", ")}`,
      references.join(", "),
      cause ? `cause: ${cause}` : complaint && "no cause given",
    ),
  );
  const others = Object.entries(result.others).map(([type, count]) => `${type} ${count}`).join(", ");
  return [`${result.shown} of ${result.total} events, oldest first.${others && ` Other events about it: ${others}.`}`, ...lines].join("\n");
}

export function countText(tools: Tools, filter: Parameters<Tools["countEvents"]>[0]) {
  const result = tools.countEvents(filter);
  if (result.status !== "ok") return result.message;
  const { total, totalGroups, groups } = result;
  const cut = groups.length < totalGroups ? `, the first ${groups.length} of ${totalGroups} groups` : "";
  const overlap = groups.reduce((sum, { count }) => sum + count, 0) > total ? " One email can be in more than one group." : "";
  return [
    `${total} emails${cut}.${overlap}`,
    ...groups.map(({ name, count, emails }) => `${name}: ${count} | ${emails.join(", ")}${emails.length < count ? ", ..." : ""}`),
  ].join("\n");
}
