import { execFileSync } from "node:child_process";
import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { loadLocalEnvironment } from "../local-settings.mjs";
import { readModelConfig } from "../model-config.mjs";
import { checkBrowser } from "../scripts/browser-check.mjs";
import { keepAwake } from "../scripts/keep-awake.mjs";
import {
  agentRoot,
  checkDependencies,
  checkLoginPrerequisites,
  checkRuntime,
  reportFailure,
} from "../scripts/runtime.mjs";
import { startSite } from "../scripts/supplier-site.mjs";
import { readRows, runBenchmark } from "./runner.mjs";
import { formatSummary, summarize } from "./summary.mjs";

const usage = `npm run bench -- --agent <name> [--version <name>] [--question D1 ...] [--repeat 3] [--append]
npm run bench -- --version <name> --summary`;

await reportFailure(async () => {
  const { values } = parseArgs({
    options: {
      agent: { type: "string" },
      version: { type: "string" },
      question: { type: "string", multiple: true },
      repeat: { type: "string", default: "3" },
      append: { type: "boolean", default: false },
      summary: { type: "boolean", default: false },
    },
  });
  const version = values.version ?? values.agent;
  if (!version || (!values.agent && !values.summary)) throw new Error(`Usage:\n${usage}`);
  if (!/^[\w.-]+$/.test(version)) throw new Error("--version may only use letters, digits, '.', '_' and '-'.");
  const repeat = Number(values.repeat);
  if (!Number.isInteger(repeat) || repeat < 1) throw new Error("--repeat must be a whole number above 0.");
  const file = resolve(agentRoot, "benchmark/results", `${version}.jsonl`);

  if (!values.summary) {
    await checkRuntime();
    await checkDependencies();
    await loadLocalEnvironment();
    const { provider } = readModelConfig();
    process.env.PROJECT_PROVIDER = provider;
    await checkLoginPrerequisites(provider);
    const env = await checkBrowser();
    const stopSite = await startSite();
    const letSleep = await keepAwake();
    try {
      await runBenchmark({
        workspace: agentRoot,
        agent: values.agent,
        version,
        commit: currentCommit(),
        file,
        questions: values.question,
        repeat,
        append: values.append,
        env,
      });
    } finally {
      await letSleep();
      await stopSite();
    }
  }

  console.log(`\n${version} (${relative(agentRoot, file)})`);
  console.log(formatSummary(summarize(await readRows(file))));
});

// Marks uncommitted code, but not results files that earlier runs left behind.
function currentCommit() {
  const git = (...args) => execFileSync("git", args, { cwd: agentRoot, encoding: "utf8" }).trim();
  const changed = git("status", "--porcelain", "--", ".", ":!benchmark/results");
  return git("rev-parse", "--short", "HEAD") + (changed ? "-dirty" : "");
}
