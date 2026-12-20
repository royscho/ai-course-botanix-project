import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { investigate } from "../src/agent.ts";
import type { Answer } from "../src/answer.ts";
import { liveProvider, loadEnv } from "../src/cli.ts";
import { plainRoy, plainV2, type BlindQuestion, type PlainAnswer } from "./blind.ts";
import { codeHash, corpusFor, royQuestions } from "./data.ts";
import { royGrade } from "./grade.ts";

// node eval/side-by-side.ts --roy <copy of solution-roy>/retrieval --out <folder> [--questions new.json] [--repeats 3] [--parallel 3] [--only v2,roy]
// Asks both solutions the same questions, mixed, each in a new conversation. Nothing in the copy of solution-roy is changed.

export type SideRow = {
  key: string; solution: "v2" | "roy"; set: "shared" | "new"; id: string; repeat: number;
  /** For shared questions: what the rules of solution-roy find wrong. */
  problems: string[] | null;
  answer: PlainAnswer["answer"]; seconds: number; input: number; cached: number; output: number; steps: number; error: string | null;
};
/** The service failed, not the solution. Such a question is asked again. */
const outage = (error: string | null) => error !== null && /quota|rate.?limit|usage limit|\b429\b|\b50[0-4]\b|unavailable|overloaded|timeout|timed out|fetch failed|ECONN|ENOTFOUND|\bauth\b/i.test(error);

async function royAsker(folder: string) {
  const load = (name: string) => import(pathToFileURL(resolve(folder, "src", name)).href);
  const { ask, copyAgent } = await load("ask.ts");
  const { loadInput } = await load("large.ts");
  return async (question: string) => {
    const root: string = await copyAgent(await loadInput());
    try {
      const [row] = await ask([question], { root });
      return { answer: plainRoy(row.answer), seconds: row.seconds, input: row.inputTokens, cached: row.cachedTokens, output: row.outputTokens, steps: row.calls.length, error: row.error as string | null };
    } catch (error) {
      return { answer: null, seconds: 0, input: 0, cached: 0, output: 0, steps: 0, error: (error as Error).message.slice(0, 600) };
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  };
}

if (import.meta.main) await main();

async function main() {
  loadEnv();
  const { values } = parseArgs({ options: { roy: { type: "string" }, out: { type: "string" }, questions: { type: "string" }, repeats: { type: "string", default: "3" }, parallel: { type: "string", default: "3" }, only: { type: "string", default: "v2,roy" } } });
  const provider = liveProvider();
  const corpus = corpusFor("original");
  const asks: Record<SideRow["solution"], (question: string) => Promise<Omit<SideRow, "key" | "solution" | "set" | "id" | "repeat" | "problems"> & { raw?: Answer }>> = {
    roy: await royAsker(values.roy!),
    v2: async (question) => {
      const raw = await investigate(question, corpus, provider);
      const { run: { usage, seconds, steps }, error } = raw;
      return { raw, answer: plainV2(raw), seconds, input: usage.input, cached: usage.cached, output: usage.output, steps, error: error && `${error.kind}: ${error.message}` };
    },
  };
  const questions = values.questions
    ? (JSON.parse(readFileSync(values.questions, "utf8")) as { questions: BlindQuestion[] }).questions.map(({ id, question }) => ({ set: "new" as const, id, question }))
    : royQuestions.map(({ id, question }) => ({ set: "shared" as const, id, question }));
  const solutions = values.only.split(",") as SideRow["solution"][];
  mkdirSync(values.out!, { recursive: true });
  const file = `${values.out}/answers.jsonl`;
  const done = new Set(existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as SideRow).key) : []);
  const about = `${values.out}/run.json`;
  const run = { started: new Date().toISOString(), v2_code: codeHash(), v2_model: provider.model, v2_reasoning: process.env.RETRIEVAL_REASONING ?? null, repeats: Number(values.repeats), parallel: Number(values.parallel) };
  if (!existsSync(about)) writeFileSync(about, `${JSON.stringify(run, null, 1)}\n`);
  else if ((JSON.parse(readFileSync(about, "utf8")) as typeof run).v2_code !== run.v2_code) throw new Error("The code of V2 changed since this comparison began. Use a new folder.");
  const queue = Array.from({ length: Number(values.repeats) }, (_, r) => questions.flatMap((q) => solutions.map((solution) => ({ ...q, solution, repeat: r + 1, key: `${solution}-${q.set}-${q.id}-${r + 1}`, tries: 0 })))).flat().filter(({ key }) => !done.has(key));
  let asked = 0;
  const total = queue.length;
  await Promise.all(Array.from({ length: Number(values.parallel) }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const { solution, set, id, repeat, key, question } = item;
      const { raw, ...row } = await asks[solution](question);
      if (outage(row.error)) {
        console.log(`${key}: the service failed (${row.error!.slice(0, 160)}).`);
        appendFileSync(`${values.out}/outages.jsonl`, `${JSON.stringify({ key, at: new Date().toISOString(), error: row.error!.slice(0, 300) })}\n`);
        if (++item.tries < 4) queue.push(item);
        continue;
      }
      const gold = royQuestions.find((q) => q.id === id);
      const gradable = row.answer && { status: row.answer.status, conclusion: row.answer.conclusion, findings: row.answer.findings.map(({ text, emails }) => ({ statement: text, evidence: emails.map((message_id) => ({ message_id })) })), conflicts: row.answer.conflicts.map(({ text, emails }) => ({ description: text, evidence: emails.map((message_id) => ({ message_id })) })), missing: row.answer.missing };
      const problems = set === "new" ? null : gradable ? royGrade(gold!, gradable as never) : ["No answer was submitted."];
      appendFileSync(file, `${JSON.stringify({ key, solution, set, id, repeat, problems, ...row } satisfies SideRow)}\n`);
      if (raw) appendFileSync(`${values.out}/v2-full.jsonl`, `${JSON.stringify({ key, answer: raw })}\n`);
      console.log(`${++asked}/${total} ${key} ${problems ? (problems.length ? `WRONG ${problems.join(" ")}` : "right") : row.answer ? row.answer.status : `NO ANSWER ${row.error?.slice(0, 200)}`} ${row.seconds.toFixed(1)} s`);
    }
  }));
}
