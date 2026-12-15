// Builds the graph page. Run from retrieval/: node ../docs/dashboard/graph/build.ts <output file>
import { readFileSync, writeFileSync } from "node:fs";
import { buildGraph } from "../../../retrieval/src/graph.ts";
import { loadInput } from "../../../retrieval/src/large.ts";

const { dataset, extractions } = await loadInput();
const graph = buildGraph(dataset, extractions);
const nodes = graph.nodes.filter(({ kind }) => kind !== "email");
const ids = new Set(nodes.map(({ id }) => id));
const lines = new Map<string, { from: string; type: string; to: string; proof: object[] }>();
for (const { from, type, to, email, quote, sentAt, source, ...rest } of graph.relations) {
  if (!ids.has(from) || !ids.has(to)) continue;
  const key = `${from}|${type}|${to}`;
  if (!lines.has(key)) lines.set(key, { from, type, to, proof: [] });
  const { amount, period, date, certainty } = rest as Record<string, unknown>;
  lines.get(key)!.proof.push({ email, quote, sentAt, source, amount, period, date, certainty });
}
const questions = JSON.parse(readFileSync("evaluation/questions.json", "utf8")).map(({ id, question, answer }: Record<string, string>) => ({ id, question, answer }));
const emails = dataset.emails.map(({ id, threadId, subject, sentAt, body, from, to }) => ({ id, threadId, subject, sentAt, body, from, to }));
// What the agent really answered: its first run of each question in the last full check.
const answers: Record<string, object> = {};
for (const line of readFileSync("evaluation/results/final-graph-5.jsonl", "utf8").trim().split("\n")) {
  const { id, answer } = JSON.parse(line);
  answers[id] ??= { conclusion: answer.conclusion, emails: [...new Set(answer.steps.flatMap((step: { emails: string[] }) => step.emails))] };
}
// "<" is escaped so that no email can close the script element.
const data = JSON.stringify({ nodes, lines: [...lines.values()], emails, questions, answers }).replaceAll("<", "\\u003c");
const page = readFileSync(new URL("template.html", import.meta.url), "utf8").replace("/*DATA*/null", () => data);
writeFileSync(process.argv[2], page);
console.log(nodes.length, "things,", lines.size, "lines,", page.length, "characters", JSON.stringify(emails[0]).slice(0, 300));
