import assert from "node:assert/strict";
import test from "node:test";
import { borderlineQuestions, median, renderReport, savings, summarizeVariant } from "../summary.mjs";

const row = (questionId, run, correct, totalTokens, timeMs) => ({ questionId, run, correct, totalTokens, timeMs });
const original = [
  row("D1", 1, true, 500_000, 100_000), row("D1", 2, true, 600_000, 200_000), row("D1", 3, true, 560_000, 150_000),
  row("D4", 1, false, 400_000, 90_000),
];
const trimmed = [
  row("D1", 1, true, 100_000, 50_000), row("D1", 2, false, 140_000, 70_000), row("D1", 3, true, 120_000, 60_000),
  row("D4", 1, true, 80_000, 40_000),
];

test("median handles odd and even counts", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(median([]), undefined);
});

test("summary has pass rate, median and min–max per question and overall", () => {
  const summary = summarizeVariant(original);
  assert.deepEqual(summary.get("D1"), {
    passed: 3, runs: 3,
    tokens: { median: 560_000, min: 500_000, max: 600_000 },
    timeMs: { median: 150_000, min: 100_000, max: 200_000 },
  });
  assert.equal(summary.get("overall").passed, 3);
  assert.equal(summary.get("overall").runs, 4);
  assert.equal(summary.get("overall").tokens.median, 530_000);
});

test("savings are absolute and relative to the reference", () => {
  assert.deepEqual(savings(560_000, 120_000), { absolute: 440_000, percent: (440_000 / 560_000) * 100 });
  assert.equal(savings(undefined, 1), undefined);
});

test("lower pass rate than the original on any question is borderline", () => {
  assert.deepEqual(borderlineQuestions(summarizeVariant(original), summarizeVariant(trimmed)), ["D1"]);
  const report = renderReport({
    variants: [{ name: "botanix", rows: original }, { name: "botanix-trim-tools", rows: trimmed }],
    reference: { name: "botanix", rows: original },
  });
  assert.match(report, /\| D1 \| 2\/3 \| 120\.0K \| 100\.0K–140\.0K \| 60\.0s \| 50\.0s–70\.0s \| 440\.0K \(78\.6%\) \| 90\.0s \(60\.0%\) \|/);
  assert.match(report, /Borderline: needs an extra 15–20 runs before deciding.*D1\./);
});
