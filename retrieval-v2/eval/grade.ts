import { cite, type Answer } from "../src/answer.ts";
import type { Dataset } from "../src/emails.ts";
import { isHebrew } from "../src/text.ts";

export type RoyQuestion = { id: string; question: string; status: "answered" | "no_answer"; answer: string; mustSay: string[]; mustCite: string[]; evidence: string[] };
export type Rubric = { id: string; question: string; data: string; status: string[]; facts: string[][]; forbidden: string[]; evidence: string[][]; allowed: string[]; language?: string; conflict?: boolean; tags?: string[]; gold?: string; duplicateOf?: string };

/** What both scores need. Answers of the earlier solutions are brought into this form, so every system is scored by the same code. */
export type Gradable = Pick<Answer, "status" | "conclusion" | "findings" | "conflicts" | "missing">;
const textOf = (answer: Gradable) => [answer.conclusion, ...answer.findings.map(({ statement }) => statement), ...answer.conflicts.map(({ description }) => description)].join("\n");
export const citedBy = (answer: Pick<Answer, "findings" | "conflicts">) => [...new Set([...answer.findings, ...answer.conflicts].flatMap(({ evidence }) => evidence.map(({ message_id }) => message_id)))].sort();

/**
 * The rules of src/grade.ts on solution-roy, unchanged: expected status, every pattern in conclusion and steps, every source cited.
 * His answers have two statuses. "partial" is an answer with something missing, which his format also calls answered.
 */
export function royGrade({ status, mustSay, mustCite }: RoyQuestion, answer: Gradable): string[] {
  if (answer.status === "error") return ["No answer was submitted."];
  const problems: string[] = [];
  const given = answer.status === "partial" ? "answered" : answer.status;
  if (given !== status) problems.push(`Expected ${status}, got ${given}.`);
  const text = [answer.conclusion, ...answer.findings.map(({ statement }) => statement)].join("\n");
  for (const pattern of mustSay) if (!new RegExp(pattern, "i").test(text)) problems.push(`Does not say ${pattern}.`);
  const cited = new Set(citedBy(answer));
  for (const either of mustCite) if (!either.split("|").some((id) => cited.has(id))) problems.push(`Does not cite ${either}.`);
  return problems;
}

/** The second score: equivalent wordings count, unsupported additions and a wrong language do not. Sources are scored apart. */
export function rubricGrade(rubric: Rubric, answer: Gradable) {
  const text = textOf(answer);
  const matches = (pattern: string, target = text) => new RegExp(pattern, "i").test(target);
  const problems: string[] = [];
  if (!rubric.status.includes(answer.status)) problems.push(`status ${answer.status}, expected ${rubric.status.join(" or ")}`);
  for (const either of rubric.facts) if (!either.some((pattern) => matches(pattern, `${text}\n${answer.missing.join("\n")}`))) problems.push(`missing: ${either[0]}`);
  for (const pattern of rubric.forbidden) if (matches(pattern, answer.conclusion)) problems.push(`must not say: ${pattern}`);
  if (rubric.language && isHebrew(answer.conclusion) !== (rubric.language === "he")) problems.push("wrong language");
  if (rubric.conflict && answer.conflicts.length === 0) problems.push("does not show the conflict");
  const cited = citedBy(answer);
  const missing = rubric.evidence.filter((either) => !either.some((id) => cited.includes(id))).map((either) => either.join(" or "));
  const allowed = new Set([...rubric.evidence.flat(), ...rubric.allowed]);
  const extra = allowed.has("*") ? [] : cited.filter((id) => !allowed.has(id));
  return { correct: problems.length === 0, problems, evidence: { required: rubric.evidence.length, found: rubric.evidence.length - missing.length, missing, extra, cited } };
}

/** Checks the final citations again, with nothing from the run but its trace. */
export function checkCitations(answer: Answer, dataset: Dataset) {
  const seen = new Set(answer.trace.flatMap(({ messages }) => messages));
  const all = [...answer.findings, ...answer.conflicts].flatMap(({ evidence }) => evidence);
  const invalid = all.filter(({ message_id, quote }) => {
    const email = dataset.byId.get(message_id);
    return !email || !seen.has(message_id) || !cite(email, quote);
  });
  return { total: all.length, invalid: invalid.map(({ message_id, quote }) => `${message_id}: ${quote.slice(0, 60)}`) };
}

export const median = (values: number[]) => quantile(values, 0.5);
export const p95 = (values: number[]) => quantile(values, 0.95);
function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  if (q === 0.5 && sorted.length % 2 === 0) return (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2;
  // The nearest rank, so p95 is always a value that was measured.
  return sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
}
