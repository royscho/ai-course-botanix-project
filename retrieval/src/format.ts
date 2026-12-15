import type { graphTools } from "./tools.ts";

type Tools = ReturnType<typeof graphTools>;
const line = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" | ");

// The agent reads every result again at each step, so results are short lines instead of JSON.

/** So the agent knows what a filter or a limit kept from it. */
const left = (notShown: Record<string, number>) => {
  const parts = Object.entries(notShown).map(([type, count]) => `${type} ${count}`);
  return parts.length > 0 ? ` Not shown: ${parts.join(", ")}.` : "";
};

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
  const once = (text: string) => !listed.has(text) && !!listed.add(text);
  return ids
    .map((id) => {
      // When everything fits, a filter would only make the agent ask again for the rest.
      const whole = tools.connections({ id });
      if (whole.status !== "ok") return whole.message;
      const result = whole.shown === whole.total ? whole : tools.connections({ id, type });
      if (result.status !== "ok") return result.message;
      const { connections, notShown, notInGraph, conflicts, totalConflicts } = result;
      // "ellis@buyfon.example" proves the mention but tells nothing, so those emails share one line.
      const byAddress = connections.filter(({ type, quote }) => type === "mentions" && quote?.includes("@") && !/\s/.test(quote));
      const lines = connections
        .filter((connection) => !byAddress.includes(connection))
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
        .filter(once);
      if (byAddress.length > 0) lines.push(`written to or by ${id} | ${byAddress.flatMap(({ emails }) => emails).join(", ")}`);
      // The words themselves save the agent a call to read_emails.
      const missed = notInGraph.texts.map(({ id, body }) => `${id}: ${JSON.stringify(body)}`).filter(once);
      const more = notInGraph.total - notInGraph.texts.length;
      if (more > 0) missed.push(`and ${more} more: ${notInGraph.ids.slice(notInGraph.texts.length).join(", ")}${notInGraph.total > notInGraph.ids.length ? ", ..." : ""}`);
      const unread = missed.length > 0 ? ["Named in emails but not in the graph:", ...missed] : [];
      const against = conflicts.map(({ rule, sides }) =>
        `CONFLICT, ${rule}: ${sides
          .map(({ from, type, to, amount, date, quote, email, preferred }) =>
            `${line(from, type, to, amount && `${amount.value} ${amount.unit}`, date, quote && JSON.stringify(quote), email)}${preferred ? " (preferred)" : ""}`)
          .join(" <> ")}`,
      );
      if (totalConflicts > conflicts.length) against.push(`${totalConflicts} conflicts in all`);
      return [`${id}:${left(notShown)}`, ...lines, ...against, ...unread].join("\n");
    })
    .join("\n\n");
}

export function eventsText(tools: Tools, filter: Parameters<Tools["events"]>[0]) {
  const whole = tools.events({ ...filter, type: undefined });
  const fits = filter.about && whole.status === "ok" && whole.shown === whole.total;
  const result = fits ? whole : tools.events(filter);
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
  return [`${result.shown} of ${result.total} events, oldest first.${left(result.notShown)}`, ...lines].join("\n");
}

export function countText(tools: Tools, filter: Parameters<Tools["countEvents"]>[0]) {
  const result = tools.countEvents(filter);
  if (result.status !== "ok") return result.message;
  const { total, totalGroups, groups, notShown } = result;
  const cut = groups.length < totalGroups ? `, the first ${groups.length} of ${totalGroups} groups` : "";
  const overlap = groups.reduce((sum, { count }) => sum + count, 0) > total ? " One email can be in more than one group." : "";
  return [
    `${total} emails${cut}.${overlap}${left(notShown)}`,
    ...groups.map(({ name, count, emails }) => `${name}: ${count} | ${emails.join(", ")}${emails.length < count ? ", ..." : ""}`),
  ].join("\n");
}
