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

const used = (inputTokens, cacheReadTokens, outputTokens) => ({
  type: "usage.recorded",
  data: { usage: { inputTokens, cacheReadTokens, cacheWriteTokens: 0, outputTokens } },
});
// The question, answered in two model steps, then the form.
const events = [
  { type: "turn.started" },
  { type: "model.settled" },
  used(37_000, 0, 60),
  { type: "model.settled" },
  used(38_000, 37_000, 140),
  { type: "content.completed", data: { kind: "text", phase: "reply", value: "Nobody sells it." } },
  { type: "turn.settled" },
  { type: "turn.started" },
  { type: "model.settled" },
  used(39_000, 38_000, 50),
  { type: "turn.settled" },
];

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
      sessions: [{ events, clock: { sends: [{ startedAt: 1_000 }], receivedAt: events.map((_, i) => 6_500 + i * 10_000) } }],
      derived: { toolCalls: [{ ...openedSite, turnIndex: 0 }], models: ["gpt-6-luna-fast"] },
      ...overrides.result,
    },
  };
}

const row = (overrides) =>
  buildRow({ evalResult: evalResult(overrides), question: "D5", expected: { status: "no_offer" }, run });

test("a row holds the grade and setup, with tokens, steps and time of the question only", () => {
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
    inputTokens: 75_000,
    cachedTokens: 37_000,
    outputTokens: 200,
    steps: 2,
    toolCalls: 1,
    seconds: 65.5,
    reply: "Nobody sells it.",
    answer: noOffer,
    formInputTokens: 39_000,
    formOutputTokens: 50,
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
  const { inputTokens, cachedTokens, outputTokens } = row({ result: { sessions: [] } });
  assert.deepEqual({ inputTokens, cachedTokens, outputTokens }, { inputTokens: null, cachedTokens: null, outputTokens: null });
});

test("a run that timed out counts the full waiting time, not only until its last event", () => {
  assert.equal(row({ error: "timeout" }).seconds, 100);
});

test("time falls back to the eval's own clock when the session never answered", () => {
  assert.equal(row({ error: "connection refused", result: { sessions: [] } }).seconds, 100);
});

test("opening the site only while filling in the form does not count", () => {
  const { failure } = row({
    result: { derived: { toolCalls: [{ ...openedSite, turnIndex: 1 }], models: [] } },
  });
  assert.equal(failure, "site_not_opened");
});

test("a run paused by the token limit says so", () => {
  const { correct, failure } = row({
    result: {
      data: undefined,
      status: "awaiting-input",
      derived: { toolCalls: [openedSite], models: [], interactions: [{ request: { kind: "budget" } }] },
    },
  });
  assert.deepEqual({ correct, failure }, { correct: false, failure: "stopped_by_limit" });
});
