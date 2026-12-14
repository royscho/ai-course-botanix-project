import assert from "node:assert/strict";
import test from "node:test";
import { createRunCollector, modelFromInfo, readStream } from "../eve-runner.mjs";
import { cannedAnswer, executeRun, fakeRunner, isModelConnectionFailure, parseCli } from "../run.mjs";
import { loadOffersFromSite, solve, withLocalSite } from "../solver.mjs";

const ndjson = (records) =>
  (async function* () {
    for (const record of records) yield new TextEncoder().encode(`${JSON.stringify(record)}\n`);
  })();

test("stream folding collects reply, usage and tool calls until the turn settles", async () => {
  const scope = { turnId: "turn_0", runId: "run_0" };
  const collector = createRunCollector();
  const { next } = await readStream(
    ndjson([
      { $eve: "position", next: 0 },
      { at: "t", facts: [{ type: "model.started", scope, data: { runId: "run_0", modelId: "gpt-x", attempt: 0 } }] },
      { $eve: "heartbeat" },
      { progress: { type: "content.delta", data: { partId: "p0", delta: "Tot" } } },
      { at: "t", facts: [
        { type: "call.requested", scope, data: { callId: "c1", capability: { kind: "tool", name: "browser" }, input: { url: "http://127.0.0.1:4173/" } } },
        { type: "call.settled", scope, data: { callId: "c1", outcome: "completed", output: "ok" } },
        { type: "usage.recorded", scope, data: { kind: "model", owner: { runId: "run_0" }, usage: { inputTokens: 1000, outputTokens: 50, cacheReadTokens: 200, cacheWriteTokens: 0 } } },
        { type: "usage.recorded", scope, data: { kind: "model", owner: { runId: "run_1" }, usage: { inputTokens: 2000, outputTokens: 70, cacheReadTokens: 0, cacheWriteTokens: 0 } } },
      ] },
      { at: "t", facts: [
        { type: "content.completed", scope, data: { runId: "run_1", partId: "p0", kind: "text", phase: "reply", value: "Total: $23.85" } },
        { type: "turn.settled", scope, data: { turnId: "turn_0", outcome: "completed", reply: ["p0"] } },
      ] },
      { at: "t", facts: [{ type: "never.read", data: {} }] },
    ]),
    collector,
    0,
  );
  assert.equal(next, 4);
  const result = collector.result();
  assert.equal(result.answer, "Total: $23.85");
  assert.equal(result.outcome, "completed");
  assert.deepEqual([result.inputTokens, result.outputTokens, result.totalTokens, result.cacheReadTokens], [3000, 120, 3120, 200]);
  assert.deepEqual(result.modelIds, ["gpt-x"]);
  assert.equal(result.toolCalls[0].name, "browser");
  assert.match(result.toolCalls[0].input, /127\.0\.0\.1:4173/);
});

test("a paused turn ends the run as a failure", async () => {
  const collector = createRunCollector();
  await readStream(ndjson([{ at: "t", facts: [{ type: "turn.paused", data: { turnId: "turn_0", awaiting: [{ interactionId: "i" }] } }] }]), collector, 0);
  assert.equal(collector.result().outcome, "paused");
});

test("model and reasoning are read from the agent info response", () => {
  const info = { agent: { config: { model: { id: "gpt-6-luna-fast", reasoning: "high", routing: { kind: "external" }, endpoint: { kind: "chatgpt", state: "ready" } } } } };
  assert.deepEqual(modelFromInfo(info), { model: "gpt-6-luna-fast", reasoning: "high", endpointKind: "chatgpt", endpointState: "ready" });
});

test("cli options validate variants and runs", () => {
  assert.deepEqual(parseCli(["--variants", "botanix", "--runs", "2", "--questions", "D1,D3"]).questionIds, ["D1", "D3"]);
  assert.throws(() => parseCli(["--variants", "botanix-missing"]), /Unknown variant/);
  assert.throws(() => parseCli(["--runs", "0"]), /positive integer/);
});

test("dry-run rows are checked like real ones", async () => {
  const offers = await withLocalSite(loadOffersFromSite);
  const request = { plant: "centella", grams: 2000, form: "Dry", origin: "France" };
  const question = { id: "D1", question: "q", request, expected: solve(offers, request) };
  assert.match(cannedAnswer(question.expected), /Total: \$23\.85/);
  const runner = { ...fakeRunner("botanix-all"), ask: async () => ({ ...(await fakeRunner("x").ask(question, 1)), answer: cannedAnswer(question.expected) }) };
  const row = await executeRun({ runner, question, run: 1, offers, environment: { variant: "botanix-all" } });
  assert.equal(row.correct, true);
  assert.equal(row.environment.variant, "botanix-all");
  const failing = await executeRun({ runner: { ask: async () => { throw new Error("boom"); } }, question, run: 2, offers, environment: {} });
  assert.deepEqual([failing.correct, failing.failureStage], [false, "run_failed"]);
});

test("a model-connection failure is recognized so the benchmark can stop", async () => {
  const offers = await withLocalSite(loadOffersFromSite);
  const request = { plant: "centella", grams: 2000, form: "Dry", origin: "France" };
  const question = { id: "D1", question: "q", request, expected: solve(offers, request) };
  const disconnected = await executeRun({
    runner: { ask: async () => ({ outcome: "failed", error: "The model connection is unavailable. Run /login to reconnect.", answer: "", toolCalls: [] }) },
    question, run: 1, offers, environment: {},
  });
  assert.equal(isModelConnectionFailure(disconnected), true);
  const otherFailure = await executeRun({ runner: { ask: async () => { throw new Error("boom"); } }, question, run: 2, offers, environment: {} });
  assert.equal(isModelConnectionFailure(otherFailure), false);
  const wrongAnswer = await executeRun({ runner: { ask: async () => ({ outcome: "completed", answer: "Total: $99.00", toolCalls: [] }) }, question, run: 3, offers, environment: {} });
  assert.equal(isModelConnectionFailure(wrongAnswer), false);
});
