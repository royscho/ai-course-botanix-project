import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { eveCli, packageJson } from "../scripts/runtime.mjs";
import { loadCatalog } from "../supplier-site/catalog.mjs";
import { findCheapest } from "./reference.mjs";

const allQuestions = JSON.parse(await readFile(new URL("./questions.json", import.meta.url), "utf8"));

/**
 * Asks one agent the questions, one run at a time, and adds a row per run to `file`.
 * Returns the new rows. Broken runs are saved as failures, never retried.
 */
export async function runBenchmark({
  workspace,
  agent,
  version,
  commit,
  file,
  questions: ids = allQuestions.filter(({ heldOut }) => !heldOut).map(({ id }) => id),
  repeat,
  append = false,
  env = process.env,
  stderr = "inherit",
}) {
  const { offers } = await loadCatalog();
  const questions = ids.map((id) => {
    const question = allQuestions.find((candidate) => candidate.id === id);
    if (!question) throw new Error(`Unknown question: ${id}`);
    return { id, text: question.text, expected: findCheapest(offers, question.request) };
  });
  const earlier = await readRows(file);
  if (earlier.length > 0 && !append) {
    throw new Error(`${file} already exists. Choose another --version, or add to it with --append.`);
  }
  const { default: definition } = await import(
    pathToFileURL(resolve(workspace, "agents", agent, "agent.ts")).href
  );
  await mkdir(dirname(file), { recursive: true });

  const run = {
    version,
    agent,
    commit,
    reasoning: definition.reasoning ?? null,
    eveVersion: packageJson.dependencies.eve,
  };
  const child = spawn(
    process.execPath,
    [eveCli, "eval", "--agent", agent, "--json", "--repeat", String(repeat)],
    { cwd: workspace, stdio: ["ignore", "ignore", stderr], env: { ...env, BENCH_RUN: JSON.stringify({ file, questions, run }) } },
  );
  const [exitCode] = await once(child, "exit");

  // Eve's exit code also covers failed runs, so count the rows instead.
  const rows = (await readRows(file)).slice(earlier.length);
  const wanted = questions.length * repeat;
  if (rows.length !== wanted) {
    throw new Error(`Expected ${wanted} rows but got ${rows.length} (eve exit code ${exitCode}). See ${file}.`);
  }
  return rows;
}

export async function readRows(file) {
  try {
    const text = await readFile(file, "utf8");
    return text.split("\n").filter(Boolean).map((line) => JSON.parse(line));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
