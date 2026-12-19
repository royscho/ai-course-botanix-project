import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { defaultLimits, investigate, type Corpus } from "../src/agent.ts";
import type { Answer } from "../src/answer.ts";
import { liveProvider, loadEnv } from "../src/cli.ts";
import { paths } from "../src/corpus.ts";
import { extractionVersion, updateKnowledge } from "../src/extract.ts";
import { liveAuthorized, ProviderError, readModelConfig } from "../src/provider.ts";
import { shortQuote } from "../src/text.ts";
import { codeHash, commit, corpusFor, datasetOf, fileHash, folder, suites } from "./data.ts";
import { checkManifest, suiteFiles } from "./freeze.ts";
import { rubricGrade } from "./grade.ts";
import { replay, runOffline } from "./offline.ts";

/** One question asked once. Every attempt gets a line, also when it failed. Scores are worked out later from these lines. */
export type Attempt = { suite: string; id: string; repeat: number; data: string; question: string; started: string; code: string; answer: Answer };
export type Run = {
  id: string; kind: "live"; note: string; started: string; finished: string | null; commit: string | null; code: string; node: string;
  model: { provider: string; name: string; reasoning: string | null; api?: string; temperature: 0 | null; requests_per_minute: number; parallel: number; timeout_ms: number };
  limits: typeof defaultLimits; extraction: string; suites: Record<string, { cases: string[]; repeats: number }>; suite_hashes: Record<string, string>; datasets: Record<string, string>;
  planned: number; skipped: { key: string; reason: string }[];
};
export const runsFolder = folder("reports/runs");
const keyOf = ({ suite, id, repeat }: Pick<Attempt, "suite" | "id" | "repeat">) => `${suite} ${id} #${repeat}`;

/** The model could not be used at all. That says nothing about the answer, so it is counted apart and may be asked again. */
export const isOutage = (answer: Answer) => answer.error !== null && ["quota", "daily_quota", "timeout", "unavailable", "auth", "budget", "not_configured"].includes(answer.error.kind);

export function readRuns(): { run: Run; attempts: Attempt[] }[] {
  if (!existsSync(runsFolder)) return [];
  return readdirSync(runsFolder).sort().filter((name) => existsSync(`${runsFolder}/${name}/run.json`)).map((name) => ({
    run: JSON.parse(readFileSync(`${runsFolder}/${name}/run.json`, "utf8")) as Run,
    attempts: readFileSync(`${runsFolder}/${name}/attempts.jsonl`, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as Attempt),
  }));
}

/**
 * What is saved of an answer. Models sometimes quote a whole message, and the files should not repeat the mailbox,
 * so long quotes are cut to their first sentences. A quote stays as it is when the answer would not pass its checks without the rest.
 */
export function publishable(answer: Answer, corpus: Corpus): Answer {
  const result = structuredClone(answer);
  const before = answer.checks.passed ? replay(answer, corpus).length : 0;
  for (const item of [...result.findings, ...result.conflicts].flatMap(({ evidence }) => evidence)) {
    const whole = item.quote;
    item.quote = shortQuote(whole);
    if (item.quote !== whole && answer.checks.passed && replay(result, corpus).length > before) item.quote = whole;
  }
  for (const step of result.trace) if (step.tool === "submitAnswer") step.input = JSON.parse(JSON.stringify(step.input), (key, value) => (key === "quote" && typeof value === "string" ? shortQuote(value) : value));
  return result;
}

async function runLive({ suite, repeats, only, resume, note, parallel }: { suite: string; repeats: number; only: string[] | null; resume: string | null; note: string; parallel: number }) {
  const config = readModelConfig();
  const provider = liveProvider();
  const changed = checkManifest();
  if (changed.length) throw new Error(`${changed.join("\n")}\nRecord the change first: node eval/freeze.ts --write "reason"`);

  const wanted = (suite === "all" ? ["shared", "challenge"] : [suite]).map((name) => ({ name, cases: suites[name]?.filter(({ id }) => !only || only.includes(id)) ?? [], repeats: suite === "all" && name === "challenge" ? 1 : repeats }));
  if (wanted.every(({ cases }) => cases.length === 0)) throw new Error(`Nothing to ask. Suites: ${Object.keys(suites).join(", ")}, all.`);
  // Round after round, so a run that is cut short still has every question once before any question twice.
  const plan = Array.from({ length: Math.max(...wanted.map((w) => w.repeats)) }, (_, round) => wanted.filter((w) => round < w.repeats).flatMap(({ name, cases }) => cases.map((rubric) => ({ suite: name, rubric, repeat: round + 1 })))).flat();

  for (const name of new Set(plan.map(({ rubric }) => rubric.data))) {
    const dataset = datasetOf(name);
    const target = name === "original" ? paths.extractions : folder(`eval/variants/${name}`);
    const { read, failures } = await updateKnowledge(dataset, target, provider, { log: console.log, alsoRead: [paths.extractions] });
    if (read) console.log(`${name}: read ${read} new threads`);
    if (failures[0]) throw failures[0].error;
  }

  const id = resume ?? `${new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}-${provider.model.replace(/[^\w.-]/g, "-")}-${suite}`;
  const directory = `${runsFolder}/${id}`;
  const before = resume ? readRuns().find(({ run }) => run.id === id) : undefined;
  if (resume && !before) throw new Error(`There is no run ${resume}.`);
  mkdirSync(directory, { recursive: true });
  const run: Run = before?.run ?? {
    id, kind: "live", note, started: new Date().toISOString(), finished: null, commit: commit(), code: codeHash(), node: process.version,
    model: { provider: config!.provider, name: provider.model, reasoning: config!.reasoning, api: config!.api, temperature: config!.api === "chat" ? 0 : null, requests_per_minute: config!.requestsPerMinute, parallel, timeout_ms: config!.timeoutMs },
    limits: defaultLimits, extraction: extractionVersion, suites: Object.fromEntries(wanted.map(({ name, cases, repeats: n }) => [name, { cases: cases.map((c) => c.id), repeats: n }])),
    suite_hashes: Object.fromEntries(suiteFiles.map((file) => [file, fileHash(file)])), datasets: Object.fromEntries([...new Set(plan.map(({ rubric }) => rubric.data))].map((name) => [name, datasetOf(name).hash.slice(0, 16)])),
    planned: plan.length, skipped: [],
  };
  if (before && before.run.model.name !== provider.model) throw new Error(`Run ${id} used ${before.run.model.name}, not ${provider.model}.`);
  const save = () => writeFileSync(`${directory}/run.json`, `${JSON.stringify(run, null, 1)}\n`);
  // Going on can also add repeats.
  Object.assign(run, { planned: plan.length, skipped: [], suites: { ...run.suites, ...Object.fromEntries(wanted.map(({ name, cases, repeats: n }) => [name, { cases: cases.map((c) => c.id), repeats: n }])) } });
  save();
  if (!existsSync(`${directory}/attempts.jsonl`)) writeFileSync(`${directory}/attempts.jsonl`, "");

  const code = codeHash();
  const done = new Set(before?.attempts.filter(({ answer }) => !isOutage(answer)).map(keyOf));
  const queue = plan.filter((item) => !done.has(keyOf({ suite: item.suite, id: item.rubric.id, repeat: item.repeat })));
  console.log(`Run ${id}: ${queue.length} of ${plan.length} questions to ask, ${parallel} at a time.`);
  let stop: string | null = null;
  let asked = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      const { suite: name, rubric, repeat } = item;
      const key = keyOf({ suite: name, id: rubric.id, repeat });
      if (stop) { run.skipped.push({ key, reason: stop }); continue; }
      const started = new Date().toISOString();
      const answer = await investigate(rubric.question, corpusFor(rubric.data), provider);
      appendFileSync(`${directory}/attempts.jsonl`, `${JSON.stringify({ suite: name, id: rubric.id, repeat, data: rubric.data, question: rubric.question, started, code, answer: publishable(answer, corpusFor(rubric.data)) } satisfies Attempt)}\n`);
      const { correct, problems } = rubricGrade(rubric, answer);
      console.log(`${String(++asked).padStart(3)} ${key}: ${answer.error ? `${answer.error.kind}: ${answer.error.message.slice(0, 120)}` : correct ? "ok" : problems.join("; ")} (${answer.run.tool_calls} calls, ${answer.run.usage.input} tokens, ${answer.run.seconds} s)`);
      // A key or a daily quota does not come back by asking the next question.
      if (answer.error && ["auth", "budget", "not_configured", "daily_quota"].includes(answer.error.kind)) stop = answer.error.message;
    }
  }));
  run.finished = new Date().toISOString();
  save();
  if (run.skipped.length) {
    console.log(`Not asked: ${run.skipped.length}. ${stop}\nGo on later with: node eval/run.ts --mode live --suite ${suite} --resume ${id}`);
    process.exitCode = 1;
  }
}

if (import.meta.main) {
  loadEnv();
  const { values } = parseArgs({ options: { mode: { type: "string", default: "offline" }, suite: { type: "string", default: "all" }, repeats: { type: "string", default: "3" }, only: { type: "string" }, resume: { type: "string" }, note: { type: "string", default: "" }, parallel: { type: "string", default: "3" } } });
  try {
    if (values.mode === "offline") await runOffline();
    else if (values.mode === "live") {
      if (!liveAuthorized() && process.env.npm_lifecycle_event !== "eval:live") throw new ProviderError("not_configured", "Live runs use your model quota. Switch them on with RETRIEVAL_LIVE=1 or use npm run eval:live.");
      await runLive({ suite: values.suite, repeats: Number(values.repeats), only: values.only?.split(",") ?? null, resume: values.resume ?? null, note: values.note, parallel: Number(values.parallel) });
    } else throw new Error("--mode is offline or live.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
