import assert from "node:assert/strict";
import test from "node:test";
import { formatSummary, summarize } from "../summary.mjs";

const row = (question, correct, inputTokens, seconds, extra = {}) => ({
  question, correct, failure: correct ? null : "wrong_total",
  inputTokens, cachedTokens: 10, outputTokens: 5, steps: 4, seconds, ...extra,
});

const rows = [
  row("D1", true, 100, 10),
  row("D1", false, 300, 30),
  row("D1", true, 200, 20),
  row("D2", false, 1000, 90, { failure: "site_not_opened" }),
];

test("counts correct runs and takes the middle value and range", () => {
  const { all } = summarize(rows);
  assert.equal(all.runs, 4);
  assert.equal(all.correct, 2);
  assert.deepEqual(all.inputTokens, { median: 250, min: 100, max: 1000, missing: 0 });
  assert.deepEqual(all.seconds, { median: 25, min: 10, max: 90, missing: 0 });
});

test("gives the same numbers for each question", () => {
  const { questions } = summarize(rows);
  assert.deepEqual(Object.keys(questions), ["D1", "D2"]);
  assert.equal(questions.D1.correct, 2);
  assert.equal(questions.D1.inputTokens.median, 200);
  assert.equal(questions.D2.correct, 0);
});

test("counts each kind of failure", () => {
  assert.deepEqual(summarize(rows).all.failures, { wrong_total: 1, site_not_opened: 1 });
});

test("failed runs stay in the token and time numbers; missing usage is reported, not counted as zero", () => {
  const { all } = summarize([row("D1", true, 100, 10), row("D1", false, null, 30)]);
  assert.deepEqual(all.inputTokens, { median: 100, min: 100, max: 100, missing: 1 });
  assert.equal(all.seconds.median, 20);
});

test("no rows is an error", () => {
  assert.throws(() => summarize([]), /no rows/i);
});

test("prints one line per question and a total", () => {
  const text = formatSummary(summarize(rows));
  assert.match(text, /D1 .*2\/3/);
  assert.match(text, /D2 .*0\/1/);
  assert.match(text, /All .*2\/4/);
  assert.match(text, /site_not_opened 1/);
});
