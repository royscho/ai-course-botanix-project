import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runBenchmark } from "../runner.mjs";

const workspace = fileURLToPath(new URL("./fixture/", import.meta.url));

async function resultsFile(t) {
  const directory = await mkdtemp(join(tmpdir(), "bench-"));
  t.after(() => rm(directory, { recursive: true }));
  return join(directory, "results", "mock.jsonl");
}

const options = { workspace, agent: "mock", version: "mock", commit: "abc1234", stderr: "ignore" };

test("runs a fake agent end to end and saves one row per run", { timeout: 120_000 }, async (t) => {
  const file = await resultsFile(t);
  const rows = await runBenchmark({ ...options, file, questions: ["D1", "D3", "D5"], repeat: 2 });

  assert.deepEqual(
    rows.map(({ question, attempt, correct, failure }) => [question, attempt, correct, failure]),
    [
      ["D1", 1, true, null],
      ["D1", 2, true, null],
      ["D3", 1, false, "run_error"],
      ["D3", 2, false, "run_error"],
      ["D5", 1, false, "site_not_opened"],
      ["D5", 2, false, "site_not_opened"],
    ],
  );
  const [first] = rows;
  assert.deepEqual(
    [first.inputTokens, first.cachedTokens, first.outputTokens, first.steps, first.toolCalls],
    [200, 0, 20, 2, 1],
  );
  assert.deepEqual([first.formInputTokens, first.formOutputTokens], [100, 10]);
  assert.match(first.reply, /Juniper & Row/);
  assert.ok(first.seconds > 0);
  assert.deepEqual(
    [first.version, first.agent, first.commit, first.model, first.reasoning, first.eveVersion],
    ["mock", "mock", "abc1234", "eve-mock/model", null, "0.88.0"],
  );
  assert.match(rows[2].error, /mock model is down/);

  const saved = (await readFile(file, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  assert.deepEqual(saved, rows);
});

test("refuses to mix a new run into existing results unless asked", async (t) => {
  const file = join(await mkdtemp(join(tmpdir(), "bench-")), "mock.jsonl");
  t.after(() => rm(join(file, ".."), { recursive: true }));
  await writeFile(file, "{}\n");
  await assert.rejects(runBenchmark({ ...options, file, questions: ["D1"], repeat: 1 }), /already exists/);
});

test("rejects an unknown question before starting", async (t) => {
  const file = await resultsFile(t);
  await assert.rejects(runBenchmark({ ...options, file, questions: ["D9"], repeat: 1 }), /Unknown question: D9/);
});

test("says so when the evals did not run", { timeout: 60_000 }, async (t) => {
  const file = await resultsFile(t);
  await assert.rejects(
    runBenchmark({ ...options, agent: "missing", file, questions: ["D1"], repeat: 1 }),
    /missing/,
  );
});

test("an agent that never finishes is stopped by the token limit and fails", { timeout: 60_000 }, async (t) => {
  const file = await resultsFile(t);
  const [row] = await runBenchmark({ ...options, agent: "looping", file, questions: ["D1"], repeat: 1 });
  assert.deepEqual([row.correct, row.failure, row.steps], [false, "stopped_by_limit", 7]);
  assert.ok(row.inputTokens < 50_000, `used ${row.inputTokens}`);
});
