import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEmails, parseEmails } from "../src/emails.ts";
import { loadExtractions, type Extraction } from "../src/extract.ts";
import { buildGraph } from "../src/graph.ts";
import { loadQuestions } from "../src/questions.ts";
import { graphTools } from "../src/tools.ts";

const dataset = await loadEmails();
const real = graphTools(buildGraph(dataset, await loadExtractions()), dataset);

type Fact = Extraction["facts"][number];
const thing = (text: string): Fact["subject"] => {
  const [kind, name, form = null] = text.split(":") as [Fact["subject"]["kind"], string, Fact["subject"]["form"]];
  return { kind, name, form };
};
const fact = (type: Fact["type"], subject: string, object: string, fields: Partial<Fact> = {}): Fact => ({
  type, subject: thing(subject), object: thing(object), amount: null, period: null, date: null, certainty: "stated", quote: "Hello", ...fields,
});
// Made-up emails, only for disagreements: the real ones have none.
const madeUp = (mails: { from: string; to?: string; thread: string; answers?: string; facts: Fact[] }[]) => {
  const threads = new Map<string, object[]>();
  mails.forEach(({ from, to = "anna@botanix.example", thread, answers = null }, index) => {
    const message = { message_id: `M${index + 1}`, in_reply_to: answers, sent_at: `2020-01-0${index + 1}T10:00:00+01:00`, sender: from, to: [to], body: "Hello" };
    threads.set(thread, [...(threads.get(thread) ?? []), message]);
  });
  const data = parseEmails([...threads].map(([thread_id, messages]) => ({ thread_id, subject: "Hi", messages })));
  const found = mails.map(({ facts }, index): [string, Extraction] => [`M${index + 1}`, { organizations: [], facts, events: [] }]);
  return graphTools(buildGraph(data, new Map(found)), data);
};
const conflicts = (tools: ReturnType<typeof graphTools>, id: string) => {
  const result = tools.connections({ id });
  assert.ok(result.status === "ok");
  return result.conflicts.map(({ rule, sides }) => ({ rule, sides: sides.map(({ email, preferred }) => `${email}${preferred ? " preferred" : ""}`) }));
};

test("find: matches part of a name in any spelling, with its kind and role", () => {
  assert.deepEqual(real.find({ name: "alder house" }).matches, [
    { id: "organization:alderhouse", kind: "organization", name: "Alder House", role: "customer" },
    { id: "person:jo@alderhouse.example", kind: "person", name: "Jo (Alder House)" },
  ]);
  assert.deepEqual(real.find({ name: "Steph" }).matches.map(({ id, name }) => [id, name]), [["person:steph@botanix.example", "Steph (Botanix)"]]);
  assert.deepEqual(real.find({ name: "pu-317" }).matches.map(({ id }) => id), ["reference:PU-317"]);
  assert.deepEqual(real.find({ name: "common sage" }).matches.map(({ id }) => id), ["product:sage"]);
});

test("find: an unknown name gives no matches", () => {
  assert.deepEqual(real.find({ name: "Nike" }).matches, []);
  assert.deepEqual(real.find({ name: " " }).matches, []);
});

test("connections: shows both directions with amounts and proof", () => {
  const result = real.connections({ id: "product:lemon balm seeds" });
  assert.ok(result.status === "ok");
  const only = result.connections.find(({ type }) => type === "only_supplier_of");
  assert.deepEqual([only?.from.name, only?.emails], ["Selssen", ["MSG-002"]]);
  const grows = result.connections.find(({ type }) => type === "grows_into");
  assert.deepEqual([grows?.to.id, grows?.amount, grows?.certainty], ["product:lemon balm fresh", { value: 1, unit: "kg" }, "estimate"]);
});

test("connections: the same thing said in several emails is one line with all its emails", () => {
  const result = real.connections({ id: "person:michael@botanix.example", type: "emailed" });
  assert.ok(result.status === "ok");
  const toLiv = result.connections.filter(({ to }) => to.id === "person:liv@selssen.example");
  assert.deepEqual(toLiv.map(({ emails }) => emails), [["MSG-002", "MSG-035", "MSG-051"]]);
});

test("connections: several steps lead from Selssen to Buyfon", () => {
  const next = (id: string, type: string) => {
    const result = real.connections({ id, type });
    assert.ok(result.status === "ok");
    return result.connections;
  };
  const seeds = next("organization:selssen", "only_supplier_of")[0].to.id;
  const fresh = next(seeds, "grows_into")[0].to.id;
  assert.ok(next(fresh, "buys").every(({ from }) => from.id === "organization:buyfon"));
});

test("an unknown ID is an error, not an empty result", () => {
  assert.equal(real.connections({ id: "organization:nike" }).status, "unknown_id");
  assert.equal(real.events({ about: "organization:nike" }).status, "unknown_id");
  assert.equal(real.countEvents({ by: "type", about: "organization:nike" }).status, "unknown_id");
});

const events = (filter: Parameters<typeof real.events>[0]) => {
  const result = real.events(filter);
  assert.ok(result.status === "ok");
  return result;
};

test("events: filters by type and complaint, oldest first", () => {
  const { total, events: found } = events({ type: "no_stock", complaint: true });
  assert.equal(total, 8);
  assert.deepEqual(found.map(({ emails }) => emails[0]), ["MSG-006", "MSG-016", "MSG-022", "MSG-030", "MSG-038", "MSG-041", "MSG-044", "MSG-056"]);
  assert.deepEqual([found[0].reportedBy, found[0].about], ["Rivermillblends", ["Rivermillblends", "chamomile"]]);
});

test("events: a plant includes its forms, and not plants with a similar name", () => {
  assert.deepEqual(events({ about: "product:lemon balm", complaint: true }).events.map(({ emails }) => emails[0]), ["MSG-020", "MSG-038", "MSG-050"]);
  assert.ok(events({ about: "product:lemon balm" }).events.some(({ emails }) => emails[0] === "MSG-031"));
  assert.deepEqual(events({ about: "product:basil", complaint: true }).events.map(({ emails }) => emails[0]), ["MSG-013", "MSG-029"]);
});

test("events: a reference brings the whole story of the sage, in order", () => {
  const { events: found } = events({ about: "reference:PU-317" });
  assert.deepEqual([...new Set(found.map(({ emails }) => emails[0]))], ["MSG-067", "MSG-068", "MSG-069", "MSG-070", "MSG-071"]);
});

test("events: no cause is said openly", () => {
  const [late] = events({ about: "organization:brindleworks" }).events;
  assert.deepEqual([late.type, late.cause], ["late_delivery", null]);
});

test("events: a long list is cut and says so", () => {
  const { total, shown, events: found } = events({ limit: 5 });
  assert.ok(total > 5);
  assert.deepEqual([shown, found.length], [5, 5]);
});

test("countEvents: counts complaints by type, most first, with their emails", () => {
  const result = real.countEvents({ by: "type", complaint: true });
  assert.ok(result.status === "ok");
  assert.deepEqual(result.groups.slice(0, 3).map(({ name, count }) => [name, count]), [["late_delivery", 11], ["no_stock", 8], ["packaging", 4]]);
  assert.equal(result.groups[0].emails.length, 11);
});

test("countEvents: counts by product and by customer", () => {
  const products = real.countEvents({ by: "product", type: "no_stock" });
  assert.ok(products.status === "ok");
  assert.deepEqual(products.groups.slice(0, 2).map(({ name, count }) => [name, count]), [["chamomile", 2], ["peppermint", 2]]);
  const customers = real.countEvents({ by: "organization", type: "billing" });
  assert.ok(customers.status === "ok");
  assert.ok(customers.groups.some(({ name }) => name === "Kestrelhouse"));
});

test("readEmails: returns the original text and names what does not exist", () => {
  const { emails, unknown } = real.readEmails({ ids: ["MSG-065", "MSG-999"] });
  assert.deepEqual(unknown, ["MSG-999"]);
  assert.match(emails[0].body, /20 April/);
  assert.equal(emails[0].subject, "Shannel trial quantity");
});

const ready = (date: string) => fact("project_delivers", "project:Centella project", "product:centella", { date });

test("conflict rule 1: a reply in the same conversation wins, and both sides are shown", () => {
  const tools = madeUp([
    { from: "steph@botanix.example", thread: "T1", facts: [ready("2020-04-20")] },
    { from: "anna@botanix.example", to: "steph@botanix.example", thread: "T1", answers: "M1", facts: [ready("2020-04-27")] },
  ]);
  assert.deepEqual(conflicts(tools, "project:centella project"), [{ rule: "reply", sides: ["M1", "M2 preferred"] }]);
});

const sells = (value: number) => fact("supplies", "organization:Selssen", "product:lemon balm:seeds", { amount: { value, unit: "seeds" }, period: "month" });

test("conflict rule 2: someone speaking about their own organization wins over a later guess", () => {
  const tools = madeUp([
    { from: "liv@selssen.example", thread: "T1", facts: [sells(600)] },
    { from: "kim@other.example", thread: "T2", facts: [sells(400)] },
  ]);
  assert.deepEqual(conflicts(tools, "organization:selssen"), [{ rule: "first_hand", sides: ["M1 preferred", "M2"] }]);
});

test("conflict rule 3: otherwise the later email is marked as more recent", () => {
  const tools = madeUp([
    { from: "kim@other.example", thread: "T1", facts: [sells(600)] },
    { from: "lou@third.example", thread: "T2", facts: [sells(400)] },
  ]);
  assert.deepEqual(conflicts(tools, "organization:selssen"), [{ rule: "more_recent", sides: ["M1", "M2 preferred"] }]);
});

test("two people running one project, or a second supplier next to an only one, is a conflict", () => {
  const runs = (name: string) => fact("runs", `person:${name}`, "project:Centella project");
  const people = madeUp([
    { from: "steph@botanix.example", thread: "T1", facts: [runs("Steph")] },
    { from: "adam@botanix.example", thread: "T2", facts: [runs("Adam")] },
  ]);
  assert.equal(conflicts(people, "project:centella project").length, 1);
  const suppliers = madeUp([
    { from: "michael@botanix.example", thread: "T1", facts: [fact("only_supplier_of", "organization:Selssen", "product:lemon balm:seeds")] },
    { from: "kim@other.example", thread: "T2", facts: [fact("supplies", "organization:Other", "product:lemon balm:seeds")] },
  ]);
  assert.equal(conflicts(suppliers, "product:lemon balm seeds").length, 1);
});

test("a goal next to a stated amount, or another unit, is not a conflict", () => {
  const kilos = (value: number, fields: Partial<Fact> = {}) =>
    fact("project_delivers", "project:Centella project", "product:centella", { amount: { value, unit: "kg" }, ...fields });
  const tools = madeUp([
    { from: "steph@botanix.example", thread: "T1", facts: [kilos(5, { certainty: "goal" }), ready("2020-04-20")] },
    { from: "steph@botanix.example", thread: "T2", facts: [kilos(4), { ...kilos(40), amount: { value: 40, unit: "plants" } }] },
  ]);
  assert.deepEqual(conflicts(tools, "project:centella project"), []);
});

test("the real emails have no conflicts", () => {
  for (const id of ["organization:selssen", "organization:buyfon", "project:centella project for shannel", "product:lemon balm fresh", "product:lemon balm seeds"]) {
    assert.deepEqual(conflicts(real, id), [], id);
  }
});

// The walks from docs/graph.md: if the tools can't reach the proof, no agent can.
const at = (id: string, type?: string) => real.connections({ id, type });
const about = (id: string, complaint?: boolean) => real.events({ about: id, complaint });
const supplyChain = () => [at("organization:selssen"), at("product:lemon balm seeds"), at("product:lemon balm fresh")];
const walks: Record<string, () => unknown[]> = {
  Q1: () => [at("organization:shannel"), at("project:centella project for shannel")],
  Q2: () => [at("organization:alderhouse"), about("organization:alderhouse"), about("reference:PU-317")],
  Q3: () => [real.countEvents({ by: "type", complaint: true })],
  Q4: supplyChain,
  Q5: () => [real.events({ type: "no_stock" })],
  Q6: () => [at("organization:shannel"), at("project:centella project for shannel")],
  Q7: supplyChain,
  Q8: () => [about("product:lemon balm", true)],
  Q9: () => [at("person:michael@botanix.example", "emailed")],
  Q10: () => [about("organization:brindleworks")],
};
for (const { id, evidence } of await loadQuestions()) {
  test(`the tools reach all the proof for ${id}`, () => {
    const reached = JSON.stringify(walks[id]());
    assert.deepEqual(evidence.filter((email) => !reached.includes(`"${email}"`)), []);
  });
}
