// npm run benchmark -- --variants botanix,botanix-trim-tools --runs 3
//   [--questions D1,D3] [--include-held-out] [--dry-run] [--timeout-minutes 15]
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { agentRoot, checkNodeVersion } from "../scripts/runtime.mjs";
import { checkAnswer } from "./answer.mjs";
import { loadQuestions } from "./questions.mjs";
import { formatExpected, loadOffersFromSite, solve, withLocalSite } from "./solver.mjs";
import { REFERENCE_VARIANT, renderReport } from "./summary.mjs";

const SITE_URL = "http://127.0.0.1:4173";
const benchmarkRoot = resolve(agentRoot, "benchmark");

export function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      variants: { type: "string", default: REFERENCE_VARIANT },
      runs: { type: "string", default: "3" },
      questions: { type: "string" },
      "include-held-out": { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      "timeout-minutes": { type: "string", default: "15" },
    },
  });
  const runs = Number(values.runs);
  if (!Number.isInteger(runs) || runs < 1) throw new Error("--runs must be a positive integer.");
  const variants = [...new Set(values.variants.split(",").map((v) => v.trim()).filter(Boolean))];
  for (const variant of variants) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(variant) || !existsSync(resolve(agentRoot, "agents", variant, "agent.ts"))) {
      throw new Error(`Unknown variant ${variant}: expected agents/${variant}/agent.ts`);
    }
  }
  return {
    variants,
    runs,
    questionIds: values.questions?.split(",").map((q) => q.trim()).filter(Boolean),
    includeHeldOut: values["include-held-out"],
    dryRun: values["dry-run"],
    timeoutMs: Number(values["timeout-minutes"]) * 60_000,
  };
}

async function main() {
  const options = parseCli(process.argv.slice(2));
  const questions = await loadQuestions({ includeHeldOut: options.includeHeldOut, ids: options.questionIds });
  const resultsRoot = resolve(benchmarkRoot, options.dryRun ? "results-dry-run" : "results");
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const site = options.dryRun ? undefined : await prepareRealRun();

  try {
    const offers = options.dryRun
      ? await withLocalSite(loadOffersFromSite)
      : await loadOffersFromSite(SITE_URL);
    for (const question of questions) {
      question.expected = solve(offers, question.request);
      console.log(`${question.id} expected: ${formatExpected(question.expected)}`);
    }

    const baseEnvironment = {
      ...gitState(),
      eveVersion: JSON.parse(await readFile(resolve(agentRoot, "node_modules/eve/package.json"), "utf8").catch(() => '{"version":null}')).version,
      nodeVersion: process.versions.node,
      dryRun: options.dryRun,
    };
    const results = [];
    for (const variant of options.variants) {
      const directory = resolve(resultsRoot, variant);
      await mkdir(directory, { recursive: true });
      const file = resolve(directory, `${timestamp}.jsonl`);
      const runner = options.dryRun
        ? fakeRunner(variant)
        : await realRunner(variant, resolve(directory, `${timestamp}.eve.log`), site.environment, options.timeoutMs);
      const environment = { ...baseEnvironment, variant, ...runner.environment };
      const rows = [];
      try {
        for (const question of questions) {
          for (let run = 1; run <= options.runs; run += 1) {
            process.stdout.write(`${variant} ${question.id} run ${run}/${options.runs} … `);
            const row = await executeRun({ runner, question, run, offers, environment });
            if (isModelConnectionFailure(row)) {
              console.log("FAIL (no model connection)");
              throw new Error(
                `${variant} cannot reach the model (${row.failureReason.replace(/^run \w+: /, "")}). Stopped before recording results. Log in (npm run dev, then /login) or set the provider's API key in this shell, then rerun.`,
              );
            }
            rows.push(row);
            await appendFile(file, `${JSON.stringify(row)}\n`);
            console.log(`${row.correct ? "pass" : `FAIL (${row.failureStage})`} · ${row.totalTokens} tokens · ${(row.timeMs / 1000).toFixed(1)}s`);
          }
        }
      } finally {
        await runner.stop?.();
      }
      results.push({ name: variant, rows, environment, source: file });
    }

    const reference =
      results.find((r) => r.name === REFERENCE_VARIANT) ??
      (await latestResults(resultsRoot, REFERENCE_VARIANT, questions.map((q) => q.id)));
    const report = renderReport({
      variants: results,
      reference,
      title: `Benchmark ${timestamp}${options.dryRun ? " (dry run)" : ""}`,
    });
    const reportFile = resolve(resultsRoot, `${timestamp}-report.md`);
    await writeFile(reportFile, report);
    console.log(`\n${report}\nReport: ${reportFile}`);
  } finally {
    site?.stop();
  }
}

/** True when a run failed because the model could not be reached at all (no login or API key). */
export function isModelConnectionFailure(row) {
  return row.failureStage === "run_failed" && /model connection is unavailable|run \/login/i.test(row.failureReason ?? "");
}

export async function executeRun({ runner, question, run, offers, environment }) {
  let result;
  try {
    result = await runner.ask(question, run);
  } catch (error) {
    result = { outcome: "error", error: error.message, answer: "", toolCalls: [] };
  }
  const check =
    result.outcome === "completed"
      ? checkAnswer({ answer: result.answer, expected: question.expected, request: question.request, offers, toolCalls: result.toolCalls })
      : { correct: false, reason: `run ${result.outcome}: ${result.error ?? ""}`, stage: "run_failed" };
  return {
    questionId: question.id,
    run,
    correct: check.correct,
    failureReason: check.correct ? null : check.reason,
    failureStage: check.correct ? null : check.stage,
    inputTokens: result.inputTokens ?? null,
    outputTokens: result.outputTokens ?? null,
    cacheReadTokens: result.cacheReadTokens ?? null,
    totalTokens: result.totalTokens ?? null,
    timeMs: result.timeMs === undefined ? null : Math.round(result.timeMs),
    answer: result.answer,
    parsed: check.parsed ?? null,
    expected: formatExpected(question.expected),
    question: question.question,
    toolCalls: result.toolCalls,
    modelIds: result.modelIds ?? [],
    environment: { ...environment, at: new Date().toISOString() },
  };
}

async function prepareRealRun() {
  checkNodeVersion();
  const { checkDependencies, checkLoginPrerequisites } = await import("../scripts/runtime.mjs");
  const { checkBrowser } = await import("../scripts/browser-check.mjs");
  const { loadLocalEnvironment } = await import("../local-settings.mjs");
  const { readModelConfig } = await import("../model-config.mjs");
  await checkDependencies();
  await loadLocalEnvironment();
  const modelConfig = readModelConfig();
  process.env.PROJECT_PROVIDER = modelConfig.provider;
  await checkLoginPrerequisites(modelConfig.provider);
  const environment = await checkBrowser();
  const site = await startSite();
  return { environment, stop: site.stop };
}

/** Same readiness rule as scripts/dev.mjs; reuse a site that is already running. */
export async function startSite(url = SITE_URL) {
  if (await siteIsReady(url)) return { stop() {} };
  const child = spawn(process.execPath, [resolve(agentRoot, "supplier-site/server.mjs")], {
    cwd: agentRoot,
    stdio: ["ignore", "ignore", "inherit"],
  });
  const deadline = Date.now() + 5_000;
  while (Date.now() < deadline) {
    if (await siteIsReady(url)) return { stop: () => child.kill() };
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  child.kill();
  throw new Error(`Supplier site could not start at ${url}; check that port 4173 is free.`);
}

async function siteIsReady(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(500) });
    return response.ok && (await response.text()).includes('name="application-name" content="Botanical Supplier Hub"');
  } catch {
    return false;
  }
}

async function realRunner(variant, logFile, env, timeoutMs) {
  const { startEveServer, readAgentInfo, runQuestion } = await import("./eve-runner.mjs");
  console.log(`Starting eve dev --agent ${variant} --no-ui (log: ${logFile})`);
  const server = await startEveServer({ variant, env, logFile });
  const info = await readAgentInfo(server.url).catch(() => ({}));
  if (info.endpointKind === "chatgpt" && info.endpointState !== "ready") {
    await server.stop();
    throw new Error(`Model connection for ${variant} is "${info.endpointState}". Run npm run dev, enter /login, then retry.`);
  }
  return {
    environment: { model: info.model ?? null, reasoning: info.reasoning ?? null },
    ask: (question) => runQuestion({ url: server.url, message: question.question, timeoutMs }),
    stop: server.stop,
  };
}

/** Canned answers and numbers for --dry-run; never calls a model. */
export function fakeRunner(variant) {
  return {
    environment: { model: "dry-run-model", reasoning: "dry-run" },
    async ask(question, run) {
      const roll = createHash("sha256").update(`${variant}:${question.id}:${run}`).digest().readUInt32BE(0);
      const original = variant === REFERENCE_VARIANT;
      const correct = original ? roll % 3 !== 0 : roll % 7 !== 0;
      const inputTokens = Math.round((original ? 540_000 : 140_000) * (0.85 + (roll % 30) / 100));
      const outputTokens = Math.round(inputTokens / 40);
      return {
        outcome: "completed",
        answer: correct ? cannedAnswer(question.expected) : "The cheapest option is François Nature at about $106.",
        inputTokens,
        outputTokens,
        cacheReadTokens: 0,
        totalTokens: inputTokens + outputTokens,
        timeMs: (original ? 180_000 : 60_000) * (0.8 + (roll % 40) / 100),
        modelIds: ["dry-run-model"],
        toolCalls: original && !correct ? [] : [{ name: "browser", kind: "tool", input: `{"url":"${SITE_URL}/botanicals/x"}` }],
      };
    },
  };
}

export function cannedAnswer(expected) {
  if (!expected.possible) return "This request is not possible: the matching suppliers do not have enough stock.";
  const lines = expected.lines.map(
    (l) => `| ${l.supplierName} | ${l.grams < 1000 ? `${l.grams} g` : `${l.grams / 1000} kg`} | $${(l.cents / 100).toFixed(2)} |`,
  );
  return ["| Supplier | Quantity | Price |", "|---|---|---|", ...lines, "", `Total: $${(expected.totalCents / 100).toFixed(2)}`].join("\n");
}

async function latestResults(resultsRoot, variant, questionIds) {
  const directory = resolve(resultsRoot, variant);
  const files = existsSync(directory)
    ? (await readdir(directory)).filter((f) => f.endsWith(".jsonl")).sort()
    : [];
  for (const file of files.reverse()) {
    const rows = (await readFile(resolve(directory, file), "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
      .filter((row) => questionIds.includes(row.questionId));
    if (rows.length) return { name: variant, rows, source: `benchmark/${resultsRoot.split("/").at(-1)}/${variant}/${file}` };
  }
  return undefined;
}

function gitState() {
  const git = (...args) => execFileSync("git", args, { cwd: agentRoot, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { gitCommit: git("rev-parse", "HEAD"), gitDirty: git("status", "--porcelain").length > 0 };
  } catch {
    return { gitCommit: null, gitDirty: null };
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  main().catch((error) => {
    console.error(`\nBenchmark: ${error.message}`);
    process.exitCode = 1;
  });
}
