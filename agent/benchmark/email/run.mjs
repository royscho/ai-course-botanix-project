// Runs benchmark/email/questions.json against an email-QA Eve agent and checks
// each answer with check.mjs. Usage: npm run benchmark:email -- [--variant email-qa] [--runs 3] [--questions E1,E2]
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { checkNodeVersion } from "../../scripts/runtime.mjs";
import { createRunCollector, readStream, startEveServer, readAgentInfo } from "../eve-runner.mjs";
import { checkEmailAnswer, parseAnswer } from "./check.mjs";
import { checkQuote } from "../../agents/email-qa/lib/emails.ts";

const here = dirname(fileURLToPath(import.meta.url));
const corpusFile = resolve(here, "../../../retrieval/data/emails.json");

/** Runs one turn of a session (a new session when sessionId is empty) and keeps every tool output in full to see which emails were retrieved. */
export async function turn(url, message, sessionId, startIndex, signal) {
  const target = sessionId ? `${url}/eve/v1/session/${sessionId}` : `${url}/eve/v1/session`;
  const posted = await fetch(target, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }), signal });
  if (!posted.ok) throw new Error(`POST ${target} returned ${posted.status}: ${await posted.text()}`);
  sessionId ||= (await posted.json()).sessionId;
  const collector = createRunCollector();
  const rawOutputs = [];
  const addFact = collector.addFact.bind(collector);
  collector.addFact = (fact) => {
    if (fact.type === "call.settled") rawOutputs.push(JSON.stringify(fact.data?.output ?? ""));
    addFact(fact);
  };
  while (!collector.done) {
    const response = await fetch(`${url}/eve/v1/session/${sessionId}/stream?startIndex=${startIndex}`, { signal });
    ({ next: startIndex } = await readStream(response.body, collector, startIndex));
  }
  return { ...collector.result(), sessionId, startIndex, seenIds: rawOutputs.join("\n").match(/MSG-\d+/g) ?? [] };
}

/** The follow-up sent only when EVIDENCE quotes are not word for word in their message. */
export function repairMessage(failed) {
  return [
    "Some EVIDENCE quotes are not word for word in the message they cite. Write your whole answer again, with each of these quotes replaced by words copied exactly from the message text given:",
    ...failed.map((f) => (f.text ? `${f.id}: you quoted "${f.quote}". Message text: ${f.text}` : `${f.id}: no message has this id; cite a message you read instead.`)),
  ].join("\n");
}

/**
 * Asks the question, then checks the EVIDENCE quotes in code. Only when a quote fails does the agent get
 * a second turn in the same session to fix it; tokens, time and tool calls count both turns.
 */
async function ask(url, message, messages, timeoutMs = 600_000) {
  const started = performance.now();
  const signal = AbortSignal.timeout(timeoutMs);
  const first = await turn(url, message, "", 0, signal);
  const failed = parseAnswer(first.answer).evidence
    .map(({ id, quote }) => ({ ...checkQuote(messages, id, quote), quote }))
    .filter((r) => !r.ok);
  let final = first;
  if (failed.length) {
    const second = await turn(url, repairMessage(failed), first.sessionId, first.startIndex, signal);
    final = {
      ...second,
      totalTokens: first.totalTokens + second.totalTokens,
      inputTokens: first.inputTokens + second.inputTokens,
      toolCalls: [...first.toolCalls, ...second.toolCalls],
      seenIds: [...first.seenIds, ...second.seenIds],
    };
  }
  fetch(`${url}/eve/v1/session/${first.sessionId}/end`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {});
  return { ...final, firstAnswer: first.answer, repaired: failed.map((f) => f.id), timeMs: performance.now() - started, seenIds: new Set(final.seenIds) };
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
        const r = await ask(server.url, q.question, messages);
        const check = checkEmailAnswer(r.answer, q, messages, r.seenIds);
        const row = {
          questionId: q.id, run, question: q.question, expected: q.expected, correct: check.correct, problems: check.problems,
          cited: check.cited, repaired: r.repaired, totalTokens: r.totalTokens, inputTokens: r.inputTokens, timeMs: Math.round(r.timeMs),
          answer: r.answer, firstAnswer: r.repaired.length ? r.firstAnswer : undefined, steps: r.toolCalls.map((c) => `${c.name} ${c.input}`), model: info.model, reasoning: info.reasoning,
        };
        rows.push(row);
        await appendFile(file, `${JSON.stringify(row)}\n`);
        console.log(`${check.correct ? "pass" : `FAIL (${check.problems.join("; ")})`}${r.repaired.length ? ` · repaired ${r.repaired.join(",")}` : ""} · ${r.totalTokens} tokens · ${(r.timeMs / 1000).toFixed(1)}s`);
      }
    }
  } finally {
    await server.stop();
  }

  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
  const lines = [
    `# Email QA ${stamp}`, "", `Variant ${values.variant} · model ${info.model} · reasoning ${info.reasoning}`, "",
    "| Question | Pass | Tokens median | Time median | Quote repairs | Problems |", "|---|---|---|---|---|---|",
    ...questions.map((q) => {
      const rs = rows.filter((r) => r.questionId === q.id);
      return `| ${q.id} | ${rs.filter((r) => r.correct).length}/${rs.length} | ${(median(rs.map((r) => r.totalTokens)) / 1000).toFixed(1)}K | ${(median(rs.map((r) => r.timeMs)) / 1000).toFixed(1)}s | ${rs.filter((r) => r.repaired.length).length} | ${[...new Set(rs.flatMap((r) => r.problems))].join("; ") || "–"} |`;
    }),
    `| **overall** | ${rows.filter((r) => r.correct).length}/${rows.length} | ${(median(rows.map((r) => r.totalTokens)) / 1000).toFixed(1)}K | ${(median(rows.map((r) => r.timeMs)) / 1000).toFixed(1)}s | ${rows.filter((r) => r.repaired.length).length} | |`,
    "", "## Answers and investigation steps", "",
    ...rows.flatMap((r) => [`### ${r.questionId} run ${r.run}: ${r.question}`, "", `Steps: ${r.steps.map((s) => `\`${s}\``).join(" → ")}`, "", ...(r.repaired.length ? [`Quote repair for ${r.repaired.join(", ")}. First answer:`, "", r.firstAnswer, "", "Repaired answer:", ""] : []), r.answer, "", `Expected: ${r.expected}`, ""]),
  ];
  const report = resolve(dir, `${stamp}-report.md`);
  await writeFile(report, lines.join("\n"));
  console.log(`\nReport: ${report}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
