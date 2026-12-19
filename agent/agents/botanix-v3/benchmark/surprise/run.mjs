// Runs the surprise questions on v2 and v3: node agents/botanix-v3/benchmark/surprise/run.mjs --repeat 3 [--question S9]
// v2 runs from a temporary copy (agents/botanix-v2-surprise), removed afterwards; its own folder is only read.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { parseArgs } from "node:util";
import { agentRoot, eveCli, checkDependencies, checkRuntime, reportFailure } from "../../../../scripts/runtime.mjs";
import { checkBrowser } from "../../../../scripts/browser-check.mjs";
import { loadLocalEnvironment } from "../../../../local-settings.mjs";
import { readModelConfig } from "../../../../model-config.mjs";

const { values } = parseArgs({ options: { repeat: { type: "string", default: "1" }, question: { type: "string" } } });
const siteUrl = "http://127.0.0.1:4173";
const copy = resolve(agentRoot, "agents/botanix-v2-surprise");
const siteIsReady = () => fetch(siteUrl, { signal: AbortSignal.timeout(500) }).then((r) => r.ok, () => false);

let site;
await reportFailure(async () => {
  await checkRuntime();
  await checkDependencies();
  await loadLocalEnvironment();
  process.env.PROJECT_PROVIDER = readModelConfig().provider;
  const browserEnvironment = await checkBrowser();
  if (!(await siteIsReady())) {
    site = spawn(process.execPath, [resolve(agentRoot, "supplier-site/server.mjs")], { cwd: agentRoot, stdio: "ignore" });
    for (let i = 0; !(await siteIsReady()); i++) {
      if (i > 50) throw new Error(`Supplier site did not start at ${siteUrl}.`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  await cp(resolve(agentRoot, "agents/botanix-v2"), copy, {
    recursive: true,
    errorOnExist: true,
    force: false,
    filter: (path) => ![".eve", "evals", ".DS_Store"].includes(basename(path)),
  });
  await mkdir(resolve(copy, "evals"));
  await writeFile(resolve(copy, "evals/evals.config.ts"), 'export { default } from "../../botanix-v3/benchmark/evals-config.ts";\n');
  await writeFile(resolve(copy, "evals/surprise.eval.ts"), 'export { default } from "../../botanix-v3/benchmark/surprise/surprise-evals.ts";\n');
  for (const [label, agent] of [["v2", "botanix-v2-surprise"], ["v3", "botanix-v3"]]) {
    for (const tag of values.question ? [values.question] : ["surprise", "surprise-down"]) {
      const env = { ...browserEnvironment, BENCH_AGENT: label, ...(["surprise-down", "S10"].includes(tag) ? { CATALOG_URL: "http://127.0.0.1:9" } : {}) };
      const child = spawn(process.execPath, [eveCli, "eval", "--agent", agent, "--tag", tag, "--repeat", values.repeat, "--max-concurrency", "1", "--verbose"], { cwd: agentRoot, stdio: "inherit", env });
      await once(child, "exit");
    }
  }
}).finally(async () => {
  site?.kill();
  await rm(copy, { recursive: true, force: true });
});
