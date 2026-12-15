import type { Answer } from "./answer.ts";
import type { Row } from "./ask-row.ts";
import type { Question } from "./questions.ts";

export type Method = "graph" | "all-emails";
export type Result = Row & { id: string; method: Method; size: number; commit: string; passed: boolean; problems: string[] };

/** What is missing or wrong in an answer. Code checks the facts and the sources; read failed answers by hand. */
export function grade({ status, mustSay, mustCite }: Question, answer: Answer | null) {
  if (!answer) return ["No answer was submitted."];
  const problems: string[] = [];
  if (answer.status !== status) problems.push(`Expected ${status}, got ${answer.status}.`);
  const text = [answer.conclusion, ...answer.steps.map(({ finding }) => finding)].join("\n");
  for (const pattern of mustSay) if (!new RegExp(pattern, "i").test(text)) problems.push(`Does not say ${pattern}.`);
  const cited = new Set([...answer.steps, ...answer.conflicts].flatMap(({ emails }) => emails));
  for (const either of mustCite) if (!either.split("|").some((id) => cited.has(id))) problems.push(`Does not cite ${either}.`);
  return problems;
}

export function summarize(results: Result[]) {
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
  const perQuestion: Record<string, string> = {};
  for (const [id, group] of Map.groupBy(results, (result) => result.id)) {
    perQuestion[id] = `${group.filter(({ passed }) => passed).length}/${group.length}`;
  }
  return {
    right: results.filter(({ passed }) => passed).length,
    total: results.length,
    medianInputTokens: median(results.map(({ inputTokens }) => inputTokens)),
    medianNewTokens: median(results.map(({ inputTokens, cachedTokens }) => inputTokens - cachedTokens)),
    medianSeconds: median(results.map(({ seconds }) => seconds)),
    perQuestion,
  };
}
