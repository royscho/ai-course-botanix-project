import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { convertArrayToReadableStream, MockLanguageModelV4 } from "ai/test";
import type { Row } from "../src/ask-row.ts";
import { askWithAllEmails } from "../src/all-emails.ts";
import { evaluate } from "../src/evaluate.ts";
import { loadInput } from "../src/large.ts";
import { loadQuestions } from "../src/questions.ts";

const input = await loadInput();
const questions = (await loadQuestions()).slice(0, 2);
const rows: Row[] = JSON.parse(await readFile(new URL("../evaluation/results/round-1.json", import.meta.url), "utf8"));

const fakeModel = (output: unknown) =>
  new MockLanguageModelV4({
    doStream: async () => ({
      stream: convertArrayToReadableStream([
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "1" },
        { type: "text-delta", id: "1", delta: JSON.stringify(output) },
        { type: "text-end", id: "1" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: undefined },
          usage: { inputTokens: { total: 100, noCache: 60, cacheRead: 40, cacheWrite: undefined }, outputTokens: { total: 20, text: 20, reasoning: undefined } },
        },
      ]),
    }),
  });

test("the simple way sends every email in one call and gives the same kind of row", async () => {
  const model = fakeModel(rows[0].answer);
  const row = await askWithAllEmails(questions[0].question, input.dataset, model);
  assert.deepEqual(row.answer, rows[0].answer);
  assert.deepEqual([row.inputTokens, row.cachedTokens, row.outputTokens, row.error], [100, 40, 20, null]);
  const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
  for (const { id } of input.dataset.emails) assert.ok(prompt.includes(id), id);
  assert.equal(model.doStreamCalls[0].reasoning, "high");
});

test("the simple way is held to the same checks on its sources", async () => {
  const made = { ...rows[0].answer!, steps: [{ finding: "Steph.", emails: ["MSG-999"] }] };
  const row = await askWithAllEmails(questions[0].question, input.dataset, fakeModel(made));
  assert.equal(row.answer, null);
  assert.match(row.error!, /MSG-999/);
});

test("every graded answer is saved as it comes, and existing results are never overwritten", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "evaluate-"));
  t.after(() => rm(folder, { recursive: true }));
  const file = join(folder, "results.jsonl");
  const run = { questions, repeat: 2, file, method: "graph", size: 56, commit: "abc", askAll: async () => rows.slice(0, 2) } as const;
  const results = await evaluate(run);
  assert.deepEqual(results.map(({ id, passed }) => `${id} ${passed}`), ["Q1 true", "Q2 false", "Q1 true", "Q2 false"]);
  assert.equal((await readFile(file, "utf8")).trim().split("\n").length, 4);
  await assert.rejects(evaluate(run), /already exists/);
});
