import assert from "node:assert/strict";
import { test } from "node:test";
import { buildGraph } from "../src/graph.ts";
import { loadInput } from "../src/large.ts";
import { makeUpEmails } from "../src/made-up.ts";
import { graphTools } from "../src/tools.ts";

const input = await loadInput(5600);
const graph = buildGraph(input.dataset, input.extractions);
const tools = graphTools(graph, input.dataset);
const small = await loadInput();
const smallTools = graphTools(buildGraph(small.dataset, small.extractions), small.dataset);

test("makes exactly the wanted number of emails, the same ones every time", () => {
  assert.equal(input.dataset.emails.length, 5600);
  assert.deepEqual(makeUpEmails(300), makeUpEmails(300));
});

test("every made-up quote is in its email", () => {
  const { threads, extractions } = makeUpEmails(1000);
  for (const { message_id, body } of threads.flatMap(({ messages }) => messages)) {
    const { organizations, facts, events } = extractions.get(message_id)!;
    for (const { quote } of [...organizations, ...facts, ...events]) assert.ok(body.includes(quote), `${message_id}: ${quote}`);
  }
});

test("made-up emails never name what the real questions ask about", () => {
  const text = JSON.stringify(makeUpEmails(5544).threads).toLowerCase();
  for (const name of ["shannel", "selssen", "buyfon", "alder house", "alderhouse", "brindleworks", "pu-317\""]) assert.ok(!text.includes(name), name);
});

test("projects with the same name for different customers stay apart", () => {
  const { matches } = tools.find({ name: "Centella project Shannel" });
  assert.equal(matches[0].id, "project:centella project for shannel");
  const result = tools.connections({ id: matches[0].id });
  assert.ok(result.status === "ok");
  assert.deepEqual(result.connections.filter(({ type }) => type === "runs").map(({ from }) => from.name), ["Steph (Botanix)"]);
  assert.deepEqual(result.conflicts, []);
});

test("the real things look the same among 5,600 emails as among 56", () => {
  for (const id of ["organization:selssen", "organization:buyfon", "organization:alderhouse", "organization:shannel", "project:centella project for shannel", "reference:PU-317"]) {
    assert.deepEqual(tools.connections({ id }), smallTools.connections({ id }), id);
  }
});

test("no tool gives the agent more than about 4,000 tokens by default", () => {
  const results = [
    ...["Steph", "Centella", "project", "a"].map((name) => tools.find({ name })),
    ...graph.nodes.filter(({ kind }) => !["email", "event"].includes(kind)).map(({ id }) => tools.connections({ id })),
    tools.events({}),
    ...(["type", "product", "organization"] as const).map((by) => tools.countEvents({ by, complaint: true })),
  ];
  const longest = Math.max(...results.map((result) => JSON.stringify(result).length));
  assert.ok(longest <= 16_000, `${longest} characters`);
});

test("a cut list says how many there are, and shows facts before messages", () => {
  const result = tools.connections({ id: "product:lemon balm seeds" });
  assert.ok(result.status === "ok");
  assert.equal(result.connections[0].type, "only_supplier_of");
  const michael = tools.connections({ id: "person:michael@botanix.example" });
  assert.ok(michael.status === "ok");
  assert.ok(michael.total > michael.shown);
  assert.equal(michael.connections.length, michael.shown);
  assert.ok(michael.byType.emailed > 100);
});

test("counts stay exact when the emails behind them are cut", () => {
  const result = tools.countEvents({ by: "type", complaint: true });
  assert.ok(result.status === "ok");
  const expected = [...input.extractions.values()].flatMap(({ events }) => events).filter(({ type, complaint }) => complaint && type === "late_delivery").length;
  const late = result.groups.find(({ name }) => name === "late_delivery")!;
  assert.equal(late.count, expected);
  assert.ok(late.emails.length < late.count);
});

test("every lookup takes less than a second", () => {
  for (const id of ["person:michael@botanix.example", "product:sage", "organization:botanix"]) {
    const start = performance.now();
    tools.connections({ id });
    assert.ok(performance.now() - start < 1000, id);
  }
});
