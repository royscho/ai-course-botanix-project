import type { Email } from "./emails.ts";
import type { Relation } from "./graph.ts";
import { organizationKey } from "./names.ts";

export type Conflict = {
  rule: "reply" | "first_hand" | "more_recent";
  sides: (Relation & { preferred: boolean })[];
};

/** Finds pairs of facts that cannot both be true, and marks the side to prefer. Both sides always stay visible. */
export function findConflicts(relations: Relation[], emails: Map<string, Email>): Conflict[] {
  const conflicts: Conflict[] = [];
  // Facts can only contradict each other when they are about the same thing.
  for (const group of Map.groupBy(relations.filter(({ certainty }) => certainty), ({ to }) => to).values()) {
    group.forEach((first, index) => {
      for (const second of group.slice(index + 1)) {
        if (!disagree(first, second) && !disagree(second, first)) continue;
        const [older, newer] = Date.parse(first.sentAt) <= Date.parse(second.sentAt) ? [first, second] : [second, first];
        const { rule, preferred } = choose(older, newer, emails);
        conflicts.push({ rule, sides: [older, newer].map((side) => ({ ...side, preferred: side === preferred })) });
      }
    });
  }
  return conflicts;
}

function disagree(a: Relation, b: Relation) {
  if (a.email === b.email) return false;
  if (a.type === "only_supplier_of") {
    return a.to === b.to && a.from !== b.from && ["supplies", "only_supplier_of"].includes(b.type) && b.from !== "organization:botanix";
  }
  if (a.type !== b.type || a.to !== b.to) return false;
  if (a.type === "runs") return a.from !== b.from;
  // A goal and a stated fact can both be true.
  if (a.from !== b.from || a.certainty !== b.certainty) return false;
  if (a.type === "project_delivers" && a.date && b.date && a.date !== b.date) return true;
  return (
    ["project_delivers", "supplies", "buys", "grows_into"].includes(a.type) &&
    !!a.amount && !!b.amount && a.amount.unit === b.amount.unit && a.period === b.period && a.date === b.date &&
    a.amount.value !== b.amount.value
  );
}

function choose(older: Relation, newer: Relation, emails: Map<string, Email>): { rule: Conflict["rule"]; preferred: Relation } {
  for (let email = emails.get(newer.email); email?.inReplyTo; email = emails.get(email.inReplyTo)) {
    if (email.inReplyTo === older.email) return { rule: "reply", preferred: newer };
  }
  const own = [older, newer].filter((relation) => isFirstHand(relation, emails));
  if (own.length === 1) return { rule: "first_hand", preferred: own[0] };
  return { rule: "more_recent", preferred: newer };
}

/** The sender speaks about themselves or their own organization. */
function isFirstHand({ from, email }: Relation, emails: Map<string, Email>) {
  const sender = emails.get(email)!.from;
  return from === `person:${sender}` || from === `organization:${organizationKey(sender)}`;
}
