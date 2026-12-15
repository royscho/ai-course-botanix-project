import assert from "node:assert/strict";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { ask, copyAgent } from "../src/ask.ts";
import { loadInput, type Input } from "../src/large.ts";

type Call = { name: string; input: object };

/** Runs a copy of the real agent on a fake model that makes these calls, so no tokens are used. */
async function askFake(t: TestContext, calls: Call[], question = "Who runs it?", input?: Input) {
  const copy = await copyAgent(input ?? (await loadInput()));
  t.after(() => rm(copy, { recursive: true, force: true }));
  const seen = join(copy, "request.json");
  await writeFile(
    join(copy, "agent/agent.ts"),
    `import { writeFileSync } from "node:fs";
import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
const calls = ${JSON.stringify(calls)};
export default defineAgent({
  defaultTools: false,
  model: mockModel((request) => {
    writeFileSync(${JSON.stringify(seen)}, JSON.stringify(request));
    const next = calls[request.toolResults.length];
    return next ? { toolCalls: [next] } : "I give up.";
  }),
});
`,
  );
  const [row] = await ask([question], { root: copy });
  return { row, request: JSON.parse(await readFile(seen, "utf8")) };
}

const steph = {
  status: "answered",
  conclusion: "Steph.",
  steps: [{ finding: "Steph runs the Centella project.", emails: ["MSG-061"] }],
  conflicts: [],
  missing: [],
};

test("the agent looks things up, and its checked answer, calls and tokens are recorded", async (t) => {
  const { row, request } = await askFake(t, [
    { name: "find", input: { names: ["Shannel"] } },
    { name: "connections", input: { ids: ["project:centella project for shannel"] } },
    { name: "submit_answer", input: steph },
  ]);
  assert.equal(row.error, null);
  assert.deepEqual(row.answer, steph);
  assert.deepEqual(row.calls.map(({ name }) => name), ["find", "connections", "submit_answer"]);
  assert.ok(row.inputTokens > 0 && row.outputTokens > 0);
  assert.deepEqual(
    request.tools.map((tool: string | { name: string }) => (typeof tool === "string" ? tool : tool.name)).sort(),
    ["connections", "count_events", "events", "find", "read_emails", "submit_answer"],
  );
});

test("an answer that cites an email no tool returned is sent back", async (t) => {
  const { row } = await askFake(t, [{ name: "submit_answer", input: steph }, { name: "find", input: { names: ["Steph"] } }]);
  assert.equal(row.answer, null);
  assert.match(row.error!, /no checked answer/i);
  assert.deepEqual(row.calls.map(({ failed }) => failed), [true, false]);
});

test("the agent searches the graph it was given, not only the real emails", async (t) => {
  const { row } = await askFake(t, [{ name: "events", input: { limit: 1 } }], "How many?", await loadInput(5600));
  const total = Number(/^1 of (\d+) events/.exec(String(row.calls[0].output))?.[1]);
  assert.ok(total > 1000, String(total));
});

test("emails at the start of a result line count as seen", async (t) => {
  const answer = { ...steph, conclusion: "Rivermillblends.", steps: [{ finding: "No chamomile was left.", emails: ["MSG-006"] }] };
  const { row } = await askFake(t, [{ name: "events", input: { type: "no_stock" } }, { name: "submit_answer", input: answer }]);
  assert.equal(row.error, null);
  assert.deepEqual(row.answer, answer);
});

test("an answer with something missing comes back once, and is accepted when the agent keeps it", async (t) => {
  const kept = { ...steph, missing: ["When Steph started."] };
  const { row } = await askFake(t, [
    { name: "connections", input: { ids: ["project:centella project for shannel"] } },
    { name: "submit_answer", input: kept },
    { name: "submit_answer", input: kept },
  ]);
  assert.deepEqual(row.calls.map(({ name, failed }) => [name, failed]), [["connections", false], ["submit_answer", true], ["submit_answer", false]]);
  assert.deepEqual(row.answer, kept);
});

test("what is missing stays in the answer when the agent drops it after being questioned", async (t) => {
  const { row } = await askFake(t, [
    { name: "connections", input: { ids: ["project:centella project for shannel"] } },
    { name: "submit_answer", input: { ...steph, missing: ["When Steph started."] } },
    { name: "submit_answer", input: steph },
  ]);
  assert.deepEqual(row.answer, { ...steph, missing: ["When Steph started."] });
});
