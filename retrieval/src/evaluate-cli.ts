import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chatgpt } from "eve/models/openai";
import { askWithAllEmails } from "./all-emails.ts";
import { ask, copyAgent } from "./ask.ts";
import type { Row } from "./ask-row.ts";
import { evaluate } from "./evaluate.ts";
import { summarize, type Method } from "./grade.ts";
import { loadInput } from "./large.ts";
import { questionsFor } from "./large-questions.ts";
import { loadQuestions } from "./questions.ts";

// npm run evaluate -- --name final-graph                         all questions once, with the graph
// npm run evaluate -- --name final-all --method all-emails       the same with every email in the prompt
// npm run evaluate -- --name large --size 5600 --repeat 3        among made-up emails
// Also: --only Q1,Q2   --questions path/to/questions.json
const { values } = parseArgs({
  options: {
    name: { type: "string" },
    method: { type: "string", default: "graph" },
    size: { type: "string" },
    repeat: { type: "string", default: "1" },
    only: { type: "string" },
    questions: { type: "string" },
  },
});
if (!values.name) throw new Error("Give the results a --name.");
if (values.method !== "graph" && values.method !== "all-emails") throw new Error("--method is graph or all-emails.");
const method: Method = values.method;
const input = await loadInput(values.size ? Number(values.size) : undefined);
const size = input.dataset.emails.length;
if (method === "all-emails" && size > 1000) throw new Error("That many emails in one call would use too many tokens. Estimate it instead.");

const wanted = values.only?.split(",");
const questions = questionsFor(input, await loadQuestions(values.questions)).filter(({ id }) => !wanted || wanted.includes(id));
if (questions.length === 0) throw new Error("No such question.");

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const commit = git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "--", "src", "agent") ? " with changes" : "");

const root = method === "graph" ? await copyAgent(input) : null;
const askAll = async (texts: string[]): Promise<Row[]> => {
  if (root) return ask(texts, { root });
  const rows: Row[] = [];
  for (const text of texts) rows.push(await askWithAllEmails(text, input.dataset, chatgpt("gpt-6-luna-fast")));
  return rows;
};
try {
  const results = await evaluate({
    questions,
    repeat: Number(values.repeat),
    file: fileURLToPath(new URL(`../evaluation/results/${values.name}.jsonl`, import.meta.url)),
    method,
    size,
    commit,
    askAll,
    onResult: ({ id, passed, problems, inputTokens, seconds, error }) =>
      console.log(`${id}: ${passed ? "right" : `wrong, ${error ?? problems.join(" ")}`} (${inputTokens} tokens in, ${Math.round(seconds)} s)`),
  });
  console.log(summarize(results));
} finally {
  if (root) await rm(root, { recursive: true, force: true });
}
