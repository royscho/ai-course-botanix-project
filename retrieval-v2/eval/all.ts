import { spawnSync } from "node:child_process";
import { globSync, mkdirSync, writeFileSync } from "node:fs";
import { loadEnv } from "../src/cli.ts";
import { liveAuthorized, readModelConfig } from "../src/provider.ts";
import { folder } from "./data.ts";
import { readRuns } from "./run.ts";

// npm run all    everything in order. It asks a model only when RETRIEVAL_LIVE=1 and a key are set.

loadEnv();
const root = folder(".");
const run = (title: string, args: string[], quiet = false) => {
  console.log(`\n== ${title}`);
  const started = Date.now();
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: root, encoding: "utf8", stdio: quiet ? "pipe" : "inherit", maxBuffer: 100_000_000 });
  if (status !== 0 && quiet) console.log(`${stdout}${stderr}`.slice(-6000));
  console.log(`${status === 0 ? "ok" : "FAILED"}, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  return { title, ok: status === 0, stdout: stdout ?? "" };
};
const tsc = "node_modules/typescript/bin/tsc";

const steps = [
  run("Emails, saved readings and graph", ["src/cli.ts", "ingest"]),
  run("Type check", [tsc, "--noEmit"], true),
  run("Build", [tsc, "-p", "tsconfig.build.json"], true),
];

const tests = run("Tests", ["--test", "--test-reporter=tap", ...globSync("tests/*.test.ts", { cwd: root }).sort()], true);
const results = [...tests.stdout.matchAll(/^\s*(not )?ok \d+ - (.+)$/gm)].map(([, failed, name]) => ({ name: name!.replace(/ # .*$/, "").replaceAll("\\", ""), ok: !failed })).filter(({ name }) => !/\.test\.ts$/.test(name));
console.log(`${results.filter(({ ok }) => ok).length} of ${results.length} tests pass.`);
mkdirSync(folder("reports/offline"), { recursive: true });
writeFileSync(folder("reports/offline/tests.json"), `${JSON.stringify({ tests: results }, null, 1)}\n`);
steps.push({ ...tests, ok: tests.ok && results.length > 0 });

steps.push(run("Offline demo", ["eval/demo.ts"]));
const config = (() => { try { return readModelConfig(); } catch { return null; } })();
const live = liveAuthorized() && config !== null;
if (live) steps.push(run(`Live questions with ${config.model}`, ["eval/run.ts", "--mode", "live", "--suite", "all", "--repeats", "1", "--note", "Run by npm run all."]));
steps.push(run("Offline evaluation", ["eval/run.ts", "--mode", "offline"]));
steps.push(run("Reports", ["eval/reports.ts"]));
steps.push(run("Checks of everything that is published", ["eval/verify.ts"]));

console.log("\n== Summary");
for (const { title, ok } of steps) console.log(`${ok ? "ok    " : "FAILED"} ${title}`);
if (!live) {
  const last = readRuns().at(-1);
  console.log(`skipped Live questions: ${config ? "a model is configured, but RETRIEVAL_LIVE=1 is not set" : "no model is configured"}. ${last ? `The reports show the recorded run ${last.run.id}.` : "The reports have no live answers."}`);
}
console.log(`\nOpen this file in a browser: ${folder("reports/index.html")}`);
process.exitCode = steps.every(({ ok }) => ok) ? 0 : 1;
