import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionsText, countText, eventsText, findText } from "../src/format.ts";
import { buildGraph } from "../src/graph.ts";
import { loadInput } from "../src/large.ts";
import { graphTools } from "../src/tools.ts";

const { dataset, extractions } = await loadInput();
const graph = buildGraph(dataset, extractions);
const tools = graphTools(graph, dataset);
const things = graph.nodes.filter(({ kind }) => !["email", "event"].includes(kind)).map(({ id }) => id);

test("a connection is one line with everything that was said", () => {
  const text = connectionsText(tools, { ids: ["product:lemon balm seeds"] });
  assert.match(text, /^organization:selssen \| only_supplier_of \| product:lemon balm seeds \| ".+" \| MSG-002$/m);
  assert.match(text, /^product:lemon balm seeds \| grows_into \| product:lemon balm fresh \| 1 kg \(for: .*100 seeds.*\) \| estimate \| ".+" \| MSG-018$/m);
});

test("no connection, amount, date, quote or email gets lost for any thing", () => {
  for (const id of things) {
    const result = tools.connections({ id });
    assert.ok(result.status === "ok");
    const lines = connectionsText(tools, { ids: [id] }).split("\n");
    for (const { type, from, to, quote, amount, date, emails } of result.connections) {
      const wanted = [type, from.id, to.id, quote, amount && `${amount.value} ${amount.unit}`, date, ...emails].filter((part): part is string => !!part);
      assert.ok(lines.some((line) => wanted.every((part) => line.includes(part))), `${id}: ${wanted.join(", ")}`);
    }
  }
});

test("the text is at least 40% shorter than the data", () => {
  const data = things.map((id) => JSON.stringify(tools.connections({ id })).length).reduce((a, b) => a + b);
  const text = things.map((id) => connectionsText(tools, { ids: [id] }).length).reduce((a, b) => a + b);
  assert.ok(text < data * 0.6, `${text} of ${data}`);
});

test("several things are answered at once, and an unknown one is named", () => {
  const text = connectionsText(tools, { ids: ["organization:selssen", "organization:nike"] });
  assert.match(text, /only_supplier_of/);
  assert.match(text, /There is no organization:nike/);
  const found = findText(tools, { names: ["Selssen", "Buyfon", "Nike"] });
  assert.match(found, /organization:selssen \| Selssen \| supplier/);
  assert.match(found, /organization:buyfon/);
  assert.match(found, /"Nike": nothing found/);
});

test("a connection between two things asked for together is listed once", () => {
  const text = connectionsText(tools, { ids: ["organization:selssen", "product:lemon balm seeds"] });
  assert.equal(text.match(/only_supplier_of \|/g)?.length, 1);
});

test("people are shown with their name and organization", () => {
  assert.match(connectionsText(tools, { ids: ["person:michael@botanix.example"] }), /person:liv@selssen\.example/);
});

test("events show their cause, or that none is given, and a cut list says so", () => {
  const text = eventsText(tools, { about: "organization:brindleworks" });
  assert.match(text, /MSG-001 \| .*late_delivery.* \| no cause given/);
  assert.match(eventsText(tools, { limit: 2 }), /^2 of \d+ events/);
});

test("complaints are counted in emails, so one email with two problems is one complaint", () => {
  const text = countText(tools, { by: "type", complaint: true });
  assert.match(text, /^30 emails/);
  assert.match(text, /^late_delivery: 11 \|/m);
});

test("a booking or email number works as an ID, and events show the full ID of the booking", () => {
  const body = (text: string) => text.split("\n").slice(1);
  assert.deepEqual(body(connectionsText(tools, { ids: ["PU-317"] })), body(connectionsText(tools, { ids: ["reference:PU-317"] })));
  assert.deepEqual(body(connectionsText(tools, { ids: ["MSG-071"] })), body(connectionsText(tools, { ids: ["email:MSG-071"] })));
  assert.equal(eventsText(tools, { about: "pu-317" }), eventsText(tools, { about: "reference:PU-317" }));
  assert.match(eventsText(tools, { about: "organization:alderhouse" }), /reference:PU-317/);
  assert.match(connectionsText(tools, { ids: ["PU-999"] }), /There is no PU-999/);
});

test("a filter by type tells which other events there are about the same thing", () => {
  assert.match(eventsText(tools, { about: "PU-317", type: "pickup_change" }), /^2 of 2 events, oldest first\. Other events about it: pickup 4\./);
  assert.match(eventsText(tools, { about: "product:sage", type: "late_delivery" }), /^0 of 0 events.*Other events about it: .*pickup 2/);
  assert.ok(!eventsText(tools, { about: "PU-317" }).includes("Other events"));
});
