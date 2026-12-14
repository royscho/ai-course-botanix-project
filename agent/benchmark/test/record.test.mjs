import assert from "node:assert/strict";
import test from "node:test";
import { buildRow } from "../record.mjs";

const run = { version: "original", agent: "botanix", commit: "abc1234", reasoning: "high", eveVersion: "0.88.0" };
const noOffer = { status: "no_offer", totalUsd: null, suppliers: [], availableGrams: null };
const openedSite = {
  name: "browser__open",
  status: "completed",
  input: { url: "http://127.0.0.1:4173/" },
  output: null,
};

function evalResult(overrides = {}) {
  return {
    attempt: 2,
    startedAt: "2026-12-14T10:00:00.000Z",
    completedAt: "2026-12-14T10:01:40.000Z",
    ...overrides,
    result: {
      data: noOffer,
      status: "completed",
      reply: undefined,
      events: [{ type: "model.settled" }, { type: "usage.recorded" }, { type: "model.settled" }],
      sessions: [{ clock: { sends: [{ startedAt: 1_000 }], receivedAt: [2_000, 96_500] } }],
      derived: {
        toolCalls: [openedSite],
        models: ["gpt-6-luna-fast"],
        usage: { inputTokens: 558_300, cacheReadTokens: 400_000, cacheWriteTokens: 0, outputTokens: 2_500 },
      },
      ...overrides.result,
    },
  };
}

const row = (overrides) =>
  buildRow({ evalResult: evalResult(overrides), question: "D5", expected: { status: "no_offer" }, run });

test("a row holds the grade, tokens, steps, time and setup of one run", () => {
  assert.deepEqual(row(), {
    version: "original",
    agent: "botanix",
    commit: "abc1234",
    reasoning: "high",
    eveVersion: "0.88.0",
    model: "gpt-6-luna-fast",
    question: "D5",
    attempt: 2,
    startedAt: "2026-12-14T10:00:00.000Z",
    correct: true,
    failure: null,
    siteOpened: true,
    inputTokens: 558_300,
    cachedTokens: 400_000,
    outputTokens: 2_500,
    steps: 2,
    toolCalls: 1,
    seconds: 95.5,
    answer: noOffer,
    error: null,
  });
});

test("a wrong answer keeps the grader's failure", () => {
  const { correct, failure } = row({ result: { data: { ...noOffer, status: "ok" } } });
  assert.deepEqual({ correct, failure }, { correct: false, failure: "wrong_status" });
});

test("a run that timed out is a failure, even with a correct answer", () => {
  const { correct, failure, error } = row({ error: "The operation was aborted due to timeout" });
  assert.deepEqual(
    { correct, failure, error },
    { correct: false, failure: "run_error", error: "The operation was aborted due to timeout" },
  );
});

test("a turn that failed is a run error and keeps its message", () => {
  const { correct, failure, error } = row({
    result: { data: undefined, status: "failed", error: { code: "MODEL_CALL_FAILED", message: "rate limit" } },
  });
  assert.deepEqual({ correct, failure, error }, { correct: false, failure: "run_error", error: "rate limit" });
});

test("missing usage is null, never zero", () => {
  const { inputTokens, cachedTokens, outputTokens } = row({ result: { derived: { toolCalls: [], models: [] } } });
  assert.deepEqual({ inputTokens, cachedTokens, outputTokens }, { inputTokens: null, cachedTokens: null, outputTokens: null });
});

test("a run that timed out counts the full waiting time, not only until its last event", () => {
  assert.equal(row({ error: "timeout" }).seconds, 100);
});

test("time falls back to the eval's own clock when the session never answered", () => {
  assert.equal(row({ error: "connection refused", result: { sessions: [] } }).seconds, 100);
});
