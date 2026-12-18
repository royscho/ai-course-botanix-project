// Runs benchmark/email/questions.json against an email-QA Eve agent and checks
// each answer with check.mjs. Usage: npm run benchmark:email -- [--variant email-qa] [--runs 3] [--questions E1,E2]
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { checkNodeVersion } from "../../scripts/runtime.mjs";
import { createRunCollector, readStream, startEveServer, readAgentInfo } from "../eve-runner.mjs";
import { checkEmailAnswer } from "./check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const corpusFile = resolve(here, "../../../retrieval/data/emails.json");

/** Like eve-runner's runQuestion, but keeps every tool output in full to see which emails were retrieved. */
async function ask(url, message, timeoutMs = 600_000) {
  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  const created = await fetch(`${url}/eve/v1/session`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }), signal,
  });
  if (!created.ok) throw new Error(`POST /eve/v1/session returned ${created.status}`);
  const { sessionId } = await created.json();
  const collector = createRunCollector();
  const rawOutputs = [];
  const addFact = collector.addFact.bind(collector);
  const callNames = new Map();
  collector.addFact = (fact) => {
    if (fact.type === "call.requested") callNames.set(fact.data?.callId, fact.data?.capability?.name);
    // check_citations returns message text too, but checking is not retrieving: its outputs don't count as seen.
    if (fact.type === "call.settled" && callNames.get(fact.data?.callId) !== "check_citations") rawOutputs.push(JSON.stringify(fact.data?.output ?? ""));
    addFact(fact);
  };
  let startIndex = 0;
  while (!collector.done) {
    const response = await fetch(`${url}/eve/v1/session/${sessionId}/stream?startIndex=${startIndex}`, { signal });
    const { next } = await readStream(response.body, collector, startIndex);
    startIndex = next;
  }
  fetch(`${url}/eve/v1/session/${sessionId}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {});
  const seenIds = new Set(rawOutputs.join("\n").match(/MSG-\d+/g) ?? []);
  return { ...collector.result(), timeMs: performance.now() - started, seenIds };
}

async function main() {
  const { values } = parseArgs({
    options: { variant: { type: "string", default: "email-qa" }, runs: { type: "string", default: "1" }, questions: { type: "string" } },
  });
  checkNodeVersion();
  const { loadLocalEnvironment } = await import("../../local-settings.mjs");
  const { readModelConfig } = await import("../../model-config.mjs");
  await loadLocalEnvironment();
  process.env.PROJECT_PROVIDER = readModelConfig().provider;

  const threads = JSON.parse(await readFile(corpusFile, "utf8"));
  const messages = new Map(threads.flatMap((t) => t.messages.map((m) => [m.message_id, m])));
  const wanted = values.questions?.split(",");
  const questions = JSON.parse(await readFile(resolve(here, "questions.json"), "utf8")).questions.filter((q) => !wanted || wanted.includes(q.id));

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = resolve(here, "../results", values.variant);
  await mkdir(dir, { recursive: true });
  const file = resolve(dir, `${stamp}.jsonl`);
  const server = await startEveServer({ variant: values.variant, env: { ...process.env, EMAILS_PATH: corpusFile }, logFile: resolve(dir, `${stamp}.eve.log`) });
  const info = await readAgentInfo(server.url).catch(() => ({}));
  const rows = [];
  try {
    for (const q of questions) {
      for (let run = 1; run <= Number(values.runs); run += 1) {
        process.stdout.write(`${q.id} run ${run} … `);
        const r = await ask(server.url, q.question);
        const check = checkEmailAnswer(r.answer, q, messages, r.seenIds);
        const row = {
          questionId: q.id, run, question: q.question, expected: q.expected, correct: check.correct, problems: check.problems,
          cited: check.cited, totalTokens: r.totalTokens, inputTokens: r.inputTokens, timeMs: Math.round(r.timeMs),
          answer: r.answer, steps: r.toolCalls.map((c) => `${c.name} ${c.input}`), model: info.model, reasoning: info.reasoning,
        };
        rows.push(row);
        await appendFile(file, `${JSON.stringify(row)}\n`);
        console.log(`${check.correct ? "pass" : `FAIL (${check.problems.join("; ")})`} · ${r.totalTokens} tokens · ${(r.timeMs / 1000).toFixed(1)}s`);
      }
    }
  } finally {
    await server.stop();
  }

  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  const lines = [
    `# Email QA ${stamp}`, "", `Variant ${values.variant} · model ${info.model} · reasoning ${info.reasoning}`, "",
    "| Question | Pass | Tokens median | Time median | Problems |", "|---|---|---|---|---|",
    ...questions.map((q) => {
      const rs = rows.filter((r) => r.questionId === q.id);
      return `| ${q.id} | ${rs.filter((r) => r.correct).length}/${rs.length} | ${(median(rs.map((r) => r.totalTokens)) / 1000).toFixed(1)}K | ${(median(rs.map((r) => r.timeMs)) / 1000).toFixed(1)}s | ${[...new Set(rs.flatMap((r) => r.problems))].join("; ") || "–"} |`;
    }),
    `| **overall** | ${rows.filter((r) => r.correct).length}/${rows.length} | ${(median(rows.map((r) => r.totalTokens)) / 1000).toFixed(1)}K | ${(median(rows.map((r) => r.timeMs)) / 1000).toFixed(1)}s | |`,
    "", "## Answers and investigation steps", "",
    ...rows.flatMap((r) => [`### ${r.questionId} run ${r.run}: ${r.question}`, "", `Steps: ${r.steps.map((s) => `\`${s}\``).join(" → ")}`, "", r.answer, "", `Expected: ${r.expected}`, ""]),
  ];
  const report = resolve(dir, `${stamp}-report.md`);
  await writeFile(report, lines.join("\n"));
  console.log(`\nReport: ${report}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
