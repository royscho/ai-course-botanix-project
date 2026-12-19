// Benchmark launcher for v3 only.
// node agents/botanix-v3/benchmark/bench.mjs --tag D1 --repeat 3 [--reasoning high] [--max-steps 10]
// --tag fallback (or F1) points the catalog tools at a closed port.
// Starts the supplier site like `npm run dev`, then runs
// `eve eval task1` sequentially. Results: results/final.jsonl
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { agentRoot, eveCli, checkDependencies, checkRuntime, reportFailure } from "../../../scripts/runtime.mjs";
import { loadLocalEnvironment } from "../../../local-settings.mjs";
import { readModelConfig } from "../../../model-config.mjs";

const siteUrl = "http://127.0.0.1:4173";
const { values } = parseArgs({
  options: {
    tag: { type: "string", multiple: true, default: ["dev"] },
    repeat: { type: "string", default: "1" },
    reasoning: { type: "string" },
    "max-steps": { type: "string" },
  },
});

const isFallback = (tag) => tag === "fallback" || /^F\d+$/.test(tag);
const catalogDown = values.tag.some(isFallback);

let site;
await reportFailure(async () => {
  if (catalogDown && !values.tag.every(isFallback)) {
    throw new Error("Run fallback questions separately from the others.");
  }
  await checkRuntime();
  await checkDependencies();
  await loadLocalEnvironment();
  process.env.PROJECT_PROVIDER = readModelConfig().provider;

  if (!(await siteIsReady())) {
    site = spawn(process.execPath, [resolve(agentRoot, "supplier-site/server.mjs")], {
      cwd: agentRoot,
      stdio: ["ignore", "ignore", "inherit"],
    });
    const deadline = Date.now() + 5000;
    while (!(await siteIsReady())) {
      if (Date.now() > deadline) throw new Error(`Supplier site did not start at ${siteUrl}.`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  let commit = null;
  try {
    commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: agentRoot, encoding: "utf8" }).trim();
  } catch {}

  const env = {
    ...process.env,
    BENCH_COMMIT: commit ?? "",
    ...(catalogDown ? { BENCH_CATALOG_DOWN: "1", CATALOG_URL: "http://127.0.0.1:9" } : {}),
    ...(values.reasoning ? { BENCH_REASONING: values.reasoning, AGENT_REASONING: values.reasoning } : {}),
    ...(values["max-steps"] ? { BENCH_MAX_STEPS: values["max-steps"], AGENT_MAX_STEPS: values["max-steps"] } : {}),
  };
  const child = spawn(
    process.execPath,
    [
      eveCli, "eval",
      "--agent", "botanix-v3",
      "--tag", ...values.tag,
      "--repeat", values.repeat,
      "--max-concurrency", "1",
      "--verbose",
    ],
    { cwd: agentRoot, stdio: "inherit", env },
  );
  const [code] = await once(child, "exit");
  process.exitCode = code ?? 1;
}).finally(() => site?.kill());

async function siteIsReady() {
  try {
    const response = await fetch(siteUrl, { signal: AbortSignal.timeout(500) });
    return response.ok;
  } catch {
    return false;
  }
}
