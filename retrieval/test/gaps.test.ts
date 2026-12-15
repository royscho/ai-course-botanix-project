import assert from "node:assert/strict";
import { test } from "node:test";
import { connectionsText, countText, eventsText } from "../src/format.ts";
import { uncoveredSentences } from "../src/gaps.ts";
import { buildGraph } from "../src/graph.ts";
import { loadInput } from "../src/large.ts";
import { graphTools } from "../src/tools.ts";

const { dataset, extractions } = await loadInput();
const graph = buildGraph(dataset, extractions);
const tools = graphTools(graph, dataset);
const things = graph.nodes.filter(({ kind }) => !["email", "event"].includes(kind)).map(({ id }) => id);

test("for any thing and any type, shown and not shown together are everything", () => {
  for (const id of things) {
    const all = tools.connections({ id, limit: 10_000 });
    assert.ok(all.status === "ok");
    assert.deepEqual(all.notShown, {});
    for (const type of Object.keys(all.byType)) {
      const some = tools.connections({ id, type, limit: 2 });
      assert.ok(some.status === "ok");
      const hidden = Object.values(some.notShown).reduce((a, b) => a + b, 0);
      assert.equal(some.shown + hidden, all.total, `${id} ${type}`);
    }
  }
});

test("a result that leaves something out says what, and a full one does not", () => {
  const some = connectionsText(tools, { ids: ["product:lemon balm seeds"], type: "grows_into" });
  assert.match(some, /Not shown: .*supplies 5/);
  assert.ok(!connectionsText(tools, { ids: ["product:lemon balm seeds"] }).includes("Not shown"));
  assert.match(eventsText(tools, { about: "PU-317", type: "pickup_change" }), /Not shown: pickup 4\./);
  assert.match(eventsText(tools, { about: "PU-317", limit: 1 }), /Not shown: /);
  assert.match(countText(tools, { by: "type", about: "product:sage", type: "late_delivery" }), /Not shown: /);
});

test("an email that names a thing the graph did not connect to it is pointed out", () => {
  const without = new Map(extractions).set("MSG-018", { organizations: [], facts: [], events: [] });
  const poor = graphTools(buildGraph(dataset, without), dataset);
  assert.match(connectionsText(poor, { ids: ["product:lemon balm"] }), /Named in emails but not in the graph: .*MSG-018/);
  assert.match(connectionsText(poor, { ids: ["product:lemon balm fresh"] }), /MSG-018/);
  // With MSG-018 in the graph, only MSG-035 is left: it asks for a slip number.
  assert.match(connectionsText(tools, { ids: ["product:lemon balm"] }), /not in the graph: MSG-035$/m);
  assert.ok(!connectionsText(tools, { ids: ["organization:botanix"] }).includes("not in the graph"));
});

test("sentences without any fact or event are listed, so a person can check what is missing", () => {
  const sentences = uncoveredSentences(dataset, extractions);
  assert.ok(sentences.some(({ email }) => email === "MSG-035"));
  assert.ok(!sentences.some(({ text }) => text.includes("only supplier")));
  const without = new Map(extractions).set("MSG-018", { organizations: [], facts: [], events: [] });
  assert.ok(uncoveredSentences(dataset, without).some(({ text }) => text.includes("1 kg of saleable")));
});
