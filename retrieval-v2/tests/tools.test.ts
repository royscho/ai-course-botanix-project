import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDraft } from "../src/answer.ts";
import { Tools } from "../src/tools.ts";
import { claim, company, corpusOf, event, mintCorpus, person, product, project, thread } from "./helpers/corpus.ts";
import { monthsSpanned } from "../src/dates.ts";

const look = (tools: Tools) => tools.run("neighbors", { ids: ["mint", "Orchid", "basil"] });
const work = (tools: Tools, steps: unknown) => tools.run("calculate", { steps }) as any;
const left = (corpus = mintCorpus()) => {
  const tools = new Tools(corpus.graph, "How much mint is left each month?");
  look(tools);
  return work(tools, [{ id: "harvest", op: "multiply", args: ["M-1#c2", "M-2#c1"] }, { id: "left", op: "subtract", args: ["harvest", "M-3#c1"] }]);
};

test("a remainder is worked out from claims and follows the order quantity and its unit", () => {
  const { result, operands, notes } = left();
  assert.deepEqual([result.value, result.unit, result.certainty], [1, "kg/month", "estimate"]);
  assert.deepEqual(operands.flatMap((o: any) => o.messages), ["M-1", "M-2", "M-3"]);
  assert.match(notes[0], /M-2#c1 is a estimate|estimate/);
  assert.equal(left(mintCorpus({ order: 4 })).result.value, 2);
  assert.equal(left(mintCorpus({ order: 4500, unit: "g" })).result.value, 1.5);
  assert.equal(left(mintCorpus({ seeds: 500 })).result.value, 5);
});

test("units, products and sources are checked", () => {
  const tools = new Tools(mintCorpus().graph, "What if Seedco sent 150 seeds a month?");
  assert.throws(() => work(tools, [{ id: "a", op: "multiply", args: ["M-1#c2", "M-2#c1"] }]), /No tool has returned M-1#c2/);
  look(tools);
  assert.throws(() => work(tools, [{ id: "a", op: "subtract", args: ["M-1#c2", "M-3#c1"] }]), /Units do not match/);
  assert.throws(() => work(tools, [{ id: "a", op: "subtract", args: ["M-3#c1", "M-4#c1"] }]), /different products/);
  assert.throws(() => work(tools, [{ id: "a", op: "add", args: ["77 kg/month", "M-3#c1"] }]), /77 is not in the question/);
  assert.throws(() => work(tools, [{ id: "a", op: "divide", args: ["300", "100"] }]), /bare number has no source.*M-1#c2/);
  const { result, notes } = work(tools, [{ id: "a", op: "multiply", args: ["given:150 seeds/month", "M-2#c1"] }]);
  assert.deepEqual([result.value, result.certainty], [3, "assumption"]);
  assert.match(notes[0], /no email states/);
});

test("an amount copied from a message keeps its source, also when a rate is split in two", () => {
  const tools = new Tools(mintCorpus().graph, "How much mint do we grow?");
  look(tools);
  const { result, messages } = work(tools, [{ id: "packs", op: "divide", args: ["300 seeds/month", "100 seeds"] }, { id: "harvest", op: "multiply", args: ["packs", "2 kg"] }]);
  assert.equal(result.value, 6);
  assert.deepEqual(messages.sort(), ["M-1", "M-2"]);
  assert.equal(work(tools, [{ id: "a", op: "subtract", args: ["calc-1", "M-3#c1"] }]).result.value, 1);
});

test("the months of the question can be used as a number, and calc-1 is the first step before there is any result", () => {
  for (const [text, spans] of Object.entries({ "from January to March": [3], "January–March 2021": [3], "November through February": [4], "in January and March": [2], "the first quarter": [3], "בין ינואר עד מרץ": [3], "in May": [], "every month": [] })) assert.ok(spans.length ? monthsSpanned(text).has(spans[0]!) : monthsSpanned(text).size === 0, text);
  const tools = new Tools(mintCorpus().graph, "How much mint is left from January to March?");
  look(tools);
  const steps = [{ id: "seeds", op: "multiply", args: ["M-1#c2", "given:3 months"] }, { id: "harvest", op: "multiply", args: ["calc-1", "M-2#c1"] }, { id: "orders", op: "multiply", args: ["M-3#c1", "given:3 months"] }, { id: "left", op: "subtract", args: ["calc-2", "calc-3"] }];
  const { result, messages } = work(tools, steps);
  assert.deepEqual([result.value, result.unit, result.certainty, messages.sort()], [3, "kg", "estimate", ["M-1", "M-2", "M-3"]]);
  assert.throws(() => work(tools, [{ id: "a", op: "multiply", args: ["M-3#c1", "given:4 months"] }]), /4 is not in the question/);
  assert.equal(work(tools, [{ id: "harvest", op: "multiply", args: ["300 seeds", "3", "M-2#c1"] }, { id: "orders", op: "multiply", args: ["5 kg", "3"] }, { id: "left", op: "subtract", args: ["harvest", "orders"] }]).result.text, "3 kg");
  assert.throws(() => work(tools, [{ id: "a", op: "multiply", args: ["5 kg", "given:3 months"] }, { id: "b", op: "subtract", args: ["a", "5 kg"] }]), /Only an amount per month can be multiplied by months/);
  assert.throws(() => work(tools, [{ id: "a", op: "multiply", args: ["M-3#c1", "given:3 months"] }, { id: "b", op: "subtract", args: ["calc-9", "a"] }]), /There is no calc-9 yet/);
});

test("a step of an earlier calculation can be used by its name or its amount, and keeps its sources", () => {
  for (const ref of ["harvest", "calc-1.harvest", "calc-1", "6 kg/month"]) {
    const tools = new Tools(mintCorpus().graph, "How much mint is left?");
    look(tools);
    work(tools, [{ id: "harvest", op: "multiply", args: ["M-1#c2", "M-2#c1"] }]);
    const { result, messages } = work(tools, [{ id: "left", op: "subtract", args: [ref, "M-3#c1"] }]);
    assert.deepEqual([result.value, result.unit, result.certainty, messages.sort()], [1, "kg/month", "estimate", ["M-1", "M-2", "M-3"]], ref);
    assert.throws(() => work(tools, [{ id: "a", op: "subtract", args: ["6", "M-3#c1"] }]), /For 6 use "calc-1/);
  }
});

/** Four late deliveries of three customers, one repeated in a reply, one only asked about, one out of stock. */
const complaints = () => corpusOf(
  [
    thread("T1", "Late", { id: "M-1", from: "pat@orchid.example", body: "The mint came late. I'm annoyed." }, { id: "M-2", from: "kim@acme.example", to: ["pat@orchid.example"], body: "Sorry.", reply: "M-1" }, { id: "M-3", from: "pat@orchid.example", body: "The mint was late and that cost us a day.", reply: "M-2" }),
    thread("T2", "Late", { id: "M-4", from: "lou@fern.example", body: "The holy mint came late again. Unacceptable.", at: "2021-06-01T10:00:00+02:00" }),
    thread("T3", "Late", { id: "M-5", from: "max@moss.example", body: "The delivery was late. We are unhappy.", at: "2021-06-02T10:00:00+02:00" }),
    thread("T4", "Question", { id: "M-6", from: "ana@reed.example", body: "The mint arrived a day after you said. What happened?", at: "2021-06-03T10:00:00+02:00" }),
    thread("T5", "None", { id: "M-7", from: "lou@fern.example", body: "You had no mint left. Very annoying.", at: "2021-06-04T10:00:00+02:00" }),
    thread("T6", "Unread", { id: "M-8", from: "ivy@reed.example", body: "The thyme never reached us.", at: "2021-06-05T10:00:00+02:00" }),
  ],
  {
    T1: { events: [event("M-1", "late_delivery", "The mint came late", { complaint: "yes", products: [product("mint")] }), event("M-3", "late_delivery", "The mint was late", { complaint: "yes", products: [product("mint")] })] },
    T2: { events: [event("M-4", "late_delivery", "The holy mint came late again", { complaint: "yes", products: [product("holy mint")] })] },
    T3: { events: [event("M-5", "late_delivery", "The delivery was late", { complaint: "yes" })] },
    T4: { events: [event("M-6", "late_delivery", "arrived a day after you said", { complaint: "unclear", products: [product("mint")] })] },
    T5: { events: [event("M-7", "out_of_stock", "You had no mint left", { complaint: "yes", products: [product("mint")] })] },
  },
);

test("a problem counts once, and unclear, unnamed and similar cases are shown", () => {
  const tools = new Tools(complaints().graph, "");
  const byType = tools.run("aggregate", { metric: "count_incidents", group_by: "type", complaints: "only" }) as any;
  assert.deepEqual(byType.groups.map((g: any) => [g.name, g.value]), [["late_delivery", 3], ["out_of_stock", 1]]);
  assert.equal(byType.groups[0].details.length, 3);
  assert.deepEqual(byType.left_out_by_filter.complaints, { late_delivery: 1 });
  assert.equal(byType.threads_without_claims_or_events, 1);
  assert.throws(() => tools.run("events", { product: ["mint"] }), /events has no "product"\. It takes: .*products/);
  const byProduct = tools.run("aggregate", { metric: "count_incidents", group_by: "product", types: ["late_delivery"], complaints: "only" }) as any;
  assert.equal(byProduct.not_in_a_group.events.length, 1);
  const mint = tools.run("events", { products: ["mint"], types: ["late_delivery"] }) as any;
  assert.equal(mint.total, 3, "holy mint is not mint");
  assert.equal(mint.other_products_with_a_similar_name[0].id, "product:holy mint");
});

test("a count shows when each case was, and what similar names come to together", () => {
  const tools = new Tools(complaints().graph, "");
  const { groups, perhaps_the_same_plant: same } = tools.run("aggregate", { metric: "count_incidents", group_by: "product", complaints: "only" }) as any;
  const members = (name: string) => groups.find((group: any) => group.name === name).details as string[];
  for (const line of [...members("mint"), ...members("holy mint")]) assert.match(line, /^M-\d#e1 \| sent 2021-\d\d-\d\d \| /);
  assert.equal(same.groups.length, 1);
  assert.deepEqual([...same.groups[0].names].sort(), ["holy mint", "mint"]);
  assert.equal(same.groups[0].together, members("mint").length + members("holy mint").length);
  assert.equal(same.groups[0].sent.length, same.groups[0].together);
});

test("long lists are cut openly and can be continued", () => {
  const tools = new Tools(complaints().graph, "");
  const first = tools.run("events", { limit: 2 }) as any;
  assert.deepEqual([first.total, first.shown, first.truncated, first.next_offset], [6, 2, true, 2]);
  assert.equal(tools.ledger.cut.size, 1);
  const rest = tools.run("events", { limit: 10, offset: 2 }) as any;
  assert.equal(rest.shown, 4);
  assert.equal(tools.ledger.cut.size, 0);
});

test("a search in a wrong year says when the messages were sent", () => {
  const tools = new Tools(complaints().graph, "");
  for (const [tool, input] of [["events", {}], ["searchEmails", { query: "mint" }], ["aggregate", { metric: "count_incidents", group_by: "none" }]] as const) {
    assert.match((tools.run(tool, { ...input, sent_from: "2024-01-01", sent_to: "2024-01-31" }) as any).outside, /All messages are from 2021-/);
    assert.equal((tools.run(tool, { ...input, sent_to: "2024-01-31" }) as any).outside, undefined);
  }
});

test("text search finds what the graph missed and says which words nobody used", () => {
  const tools = new Tools(complaints().graph, "");
  const { results, words_in_no_message } = tools.run("searchEmails", { query: "thyme dragonfruit" }) as any;
  assert.deepEqual([results[0].id, results[0].not_in_graph, words_in_no_message], ["M-8", true, ["dragonfruit"]]);
  assert.match((tools.run("searchEmails", { query: "thyme" }) as any).results[0].note, /already have the text/);
  assert.deepEqual((tools.run("resolve", { names: ["thyme"] }) as any).results[0].only_in_text, ["M-8"]);
});

test("a name with several meanings is refused with the choices", () => {
  const { graph } = corpusOf([thread("T1", "a", { id: "M-1", from: "jo@fern.example", body: "Hello" }), thread("T2", "b", { id: "M-2", from: "jo@moss.example", body: "Hello" })]);
  const tools = new Tools(graph, "");
  assert.equal((tools.run("resolve", { names: ["Jo"] }) as any).results[0].ambiguous, true);
  assert.throws(() => tools.run("events", { participants: ["Jo"] }), /can mean .*jo\/fern.*jo\/moss/);
  assert.throws(() => tools.run("events", { products: ["tulip"] }), /Nothing called "tulip"/);
  assert.throws(() => tools.run("shell", {}), /no tool/);
  assert.throws(() => tools.run("events", { sent_from: "May" }), /Wrong input/);
});

test("sums refuse to mix event types or units", () => {
  const amount = (value: number, unit: string) => ({ value, unit, per_value: null, per_unit: null });
  const { graph } = corpusOf([thread("T1", "Mint", { id: "M-1", from: "kim@acme.example", to: ["pat@orchid.example"], body: "We sent 3 kg of mint." }, { id: "M-2", from: "pat@orchid.example", body: "We got 3 kg of mint.", reply: "M-1" }), thread("T2", "Mint", { id: "M-3", from: "pat@orchid.example", body: "We got 500 g of mint." })], {
    T1: { events: [event("M-1", "goods_sent", "We sent 3 kg of mint", { products: [product("mint")], quantity: { value: 3, unit: "kg", per_value: null, per_unit: null } }), event("M-2", "goods_received", "We got 3 kg of mint", { products: [product("mint")], quantity: { value: 3, unit: "kg", per_value: null, per_unit: null } })] },
    T2: { events: [event("M-3", "goods_received", "We got 500 g of mint", { products: [product("mint")], quantity: amount(500, "g") })] },
  });
  const tools = new Tools(graph, "");
  assert.throws(() => tools.run("aggregate", { metric: "sum_quantity", group_by: "none" }), /same goods twice/);
  const sum = tools.run("aggregate", { metric: "sum_quantity", group_by: "none", types: ["goods_received"] }) as any;
  assert.deepEqual([sum.total, sum.unit], [3.5, "kg"]);
});

test("conflicts keep both sides, and a newer date alone decides nothing", () => {
  const lead = (id: string, name: string) => claim(id, "leads", person(name), project("Rose project"), `${name} leads the Rose project`);
  const dates = (id: string, day: string, words: string) => claim(id, "ready_on", project("Rose project"), null, words, { time: { date: day, clock: null, words } });
  const { graph } = corpusOf([
    thread("T1", "Rose project", { id: "M-1", from: "kim@acme.example", to: ["bo@acme.example"], body: "Dana leads the Rose project. Ready on 12 May." }),
    thread("T2", "Rose project", { id: "M-2", from: "bo@acme.example", to: ["kim@acme.example"], at: "2021-05-04T09:00:00+02:00", body: "Evan leads the Rose project." }),
    thread("T3", "Rose project", { id: "M-3", from: "bo@acme.example", to: ["kim@acme.example"], at: "2021-05-05T09:00:00+02:00", body: "Ready on 19 May." }),
  ], {
    T1: { claims: [lead("M-1", "Dana"), dates("M-1", "2021-05-12", "Ready on 12 May")] },
    T2: { claims: [lead("M-2", "Evan")] },
    T3: { claims: [dates("M-3", "2021-05-19", "Ready on 19 May")] },
  });
  assert.deepEqual(graph.conflicts.map(({ kind, status, prefer }) => [kind, status, prefer]), [["who leads it", "unresolved", null], ["ready date", "unresolved", null]]);
  const tools = new Tools(graph, "");
  tools.run("readEmails", { ids: ["M-1"] });
  assert.deepEqual([...tools.ledger.messages].sort(), ["M-1", "M-2", "M-3"], "the other side is shown as well");
});

test("a correction in the same thread wins and a goal never conflicts with a fact", () => {
  const q = (value: number) => ({ value, unit: "kg", per_value: null, per_unit: null });
  const target = (id: string, value: number, certainty: "goal" | "stated", quote: string) => claim(id, "target_quantity", project("Rose project"), product("rose"), quote, { quantity: q(value), certainty });
  const { graph } = corpusOf([thread("T1", "Rose project", { id: "M-1", from: "kim@acme.example", to: ["bo@acme.example"], body: "We hope for 9 kg of rose. The Rose project gives 5 kg." }, { id: "M-2", from: "kim@acme.example", to: ["bo@acme.example"], at: "2021-05-04T09:00:00+02:00", reply: "M-1", body: "A correction: it is 6 kg of rose." })], {
    T1: { claims: [target("M-1", 9, "goal", "We hope for 9 kg of rose"), target("M-1", 5, "stated", "The Rose project gives 5 kg"), target("M-2", 6, "stated", "it is 6 kg of rose")] },
  });
  assert.deepEqual(graph.conflicts.map(({ status, prefer }) => [status, prefer]), [["corrected", "M-2#c1"]]);
});

test("a date of a plant and a date of its project are compared, and a correction that names the old date wins", () => {
  const q = { value: 5, unit: "kg", per_value: null, per_unit: null };
  const ready = (id: string, about: ReturnType<typeof product>, day: string, words: string) => claim(id, "ready_on", about, null, words, { time: { date: day, clock: null, words } });
  const build = (body: string, quote: string, projects = ["Rose project"]) => corpusOf([
    thread("T1", "Roses", { id: "M-1", from: "kim@acme.example", to: ["bo@acme.example"], body: `${projects.join(" and ")}: 5 kg of rose. The Rose project is ready on 12 May.` }),
    thread("T2", "Roses, again", { id: "M-2", from: "bo@acme.example", to: ["kim@acme.example"], at: "2021-05-06T09:00:00+02:00", body }),
  ], {
    T1: { claims: [...projects.map((name) => claim("M-1", "target_quantity", project(name), product("rose"), "5 kg of rose", { quantity: q, certainty: "goal" })), ready("M-1", project("Rose project"), "2021-05-12", "The Rose project is ready on 12 May")] },
    T2: { claims: [ready("M-2", product("rose"), "2021-05-19", quote)] },
  }).graph.conflicts.map(({ kind, status }) => [kind, status]);
  assert.deepEqual(build("A correction: the roses are ready on 19 May, not 12 May.", "the roses are ready on 19 May"), [["ready date", "corrected"]]);
  assert.deepEqual(build("The roses are ready on 19 May.", "The roses are ready on 19 May"), [["ready date", "unresolved"]]);
  assert.deepEqual(build("The roses are ready on 19 May.", "The roses are ready on 19 May", ["Rose project", "Garden project"]), [], "with two projects nobody knows which one is meant");
});

test("threads are joined by a booking number,and only suggested by customer, product and day", () => {
  const at = (id: string, code: string, day = "2021-05-04") => event(id, "pickup_scheduled", "The mint goes out tomorrow", { products: [product("mint")], participants: [company("Orchid")], references: [code].filter(Boolean), time: { date: day, clock: null, words: "tomorrow" } });
  const body = (code: string) => `The mint goes out tomorrow for Orchid. ${code}`;
  const { graph } = corpusOf([
    thread("T1", "a", { id: "M-1", from: "kim@acme.example", to: ["bo@acme.example"], body: body("AB-12") }),
    thread("T2", "b", { id: "M-2", from: "bo@acme.example", to: ["kim@acme.example"], body: body("AB-12") }),
    thread("T3", "c", { id: "M-3", from: "bo@acme.example", to: ["kim@acme.example"], body: body("") }),
  ], { T1: { events: [at("M-1", "AB-12")] }, T2: { events: [at("M-2", "AB-12")] }, T3: { events: [at("M-3", "")] } });
  const links = graph.edges.filter(({ basis, type }) => basis && type !== "has_reference").map(({ type, from, to, source }) => [type, from, to, source]);
  assert.deepEqual(links, [["same_reference", "thread:T1", "thread:T2", "event"], ["probably_same_matter", "thread:T1", "thread:T3", "inferred"], ["probably_same_matter", "thread:T2", "thread:T3", "inferred"]]);
});

test("a count over several types says which groups have all of them", () => {
  const corpus = corpusOf([
    thread("T1", "Late mint", { id: "M-1", from: "pat@orchid.example", body: "The mint came late." }),
    thread("T2", "No mint", { id: "M-2", from: "rae@lily.example", body: "You had no mint left." }),
    thread("T3", "Late basil", { id: "M-3", from: "rae@lily.example", body: "The basil came late." }),
  ], {
    T1: { events: [event("M-1", "late_delivery", "The mint came late", { complaint: "yes", products: [product("mint")] })] },
    T2: { events: [event("M-2", "out_of_stock", "You had no mint left", { complaint: "yes", products: [product("mint")] })] },
    T3: { events: [event("M-3", "late_delivery", "The basil came late", { complaint: "yes", products: [product("basil")] })] },
  });
  const count = (group_by: string) => new Tools(corpus.graph, "x").run("aggregate", { metric: "count_incidents", group_by, types: ["late_delivery", "out_of_stock"] }) as any;
  assert.deepEqual(count("product").groups_with_every_type, ["mint"]);
  assert.deepEqual(count("product").groups.map(({ name, types }: any) => [name, types]), [["mint", { late_delivery: 1, out_of_stock: 1 }], ["basil", { late_delivery: 1 }]]);
  assert.deepEqual(count("customer").groups_with_every_type, ["Lily"]);
  assert.deepEqual(count("month").total_by_type, { late_delivery: 2, out_of_stock: 1 });
  const tools = new Tools(corpus.graph, "x");
  tools.run("aggregate", { metric: "count_incidents", group_by: "month", types: ["late_delivery", "out_of_stock"] });
  const says = (statement: string) => checkDraft({ status: "answered", conclusion: statement, findings: [{ statement, kind: "computed", evidence: [], result_ids: ["agg-1"] }], conflicts: [], missing: [] }, { graph: corpus.graph, ledger: tools.ledger, question: "x" }).problems;
  assert.deepEqual(says("There were 2 late deliveries and 1 time without stock, 3 in all."), [], "the counts of each type can be used without counting again");
  assert.match(says("There were 4 late deliveries.")[0]!, /number 4/);
});

test("a filter by the form of a product keeps the events that do not say which form they mean, and marks them", () => {
  const corpus = corpusOf([
    thread("T1", "Received", { id: "M-1", from: "pat@orchid.example", body: "We got 4 kg of fresh mint." }),
    thread("T2", "Received", { id: "M-2", from: "pat@orchid.example", body: "The 3 kg of mint is here." }),
    thread("T3", "Received", { id: "M-3", from: "pat@orchid.example", body: "We got 5 kg of mint seeds." }),
  ], {
    T1: { events: [event("M-1", "goods_received", "We got 4 kg of fresh mint", { products: [product("mint", "fresh")], quantity: { value: 4, unit: "kg", per_value: null, per_unit: null } })] },
    T2: { events: [event("M-2", "goods_received", "The 3 kg of mint is here", { products: [product("mint")], quantity: { value: 3, unit: "kg", per_value: null, per_unit: null } })] },
    T3: { events: [event("M-3", "goods_received", "We got 5 kg of mint seeds", { products: [product("mint", "seeds")], quantity: { value: 5, unit: "kg", per_value: null, per_unit: null } })] },
  });
  const tools = new Tools(corpus.graph, "How much fresh mint did Pat get?");
  const sum = tools.run("aggregate", { metric: "sum_quantity", group_by: "none", types: ["goods_received"], products: ["product:mint [fresh]"] }) as any;
  assert.equal(sum.total, 7, "4 kg of fresh mint and 3 kg of mint, not the seeds");
  assert.deepEqual(sum.form_not_stated.events, ["M-2#e1"]);
  assert.equal(tools.ledger.messages.has("M-2"), true);
  assert.equal((tools.run("events", { types: ["goods_received"], products: ["product:mint"] }) as any).form_not_stated, undefined);
});

test("a yield works in both directions, and the time a message was sent can be subtracted", () => {
  const corpus = mintCorpus();
  const tools = new Tools(corpus.graph, "How many seeds does a monthly order of 7 kg of fresh mint need?");
  tools.run("readEmails", { ids: ["M-1", "M-2", "M-3"] });
  const work = (...steps: [string, string, string[]][]) => (tools.run("calculate", { steps: steps.map(([id, op, args]) => ({ id, op, args })) }) as any).result;
  assert.throws(() => work(["need", "multiply", ["given:7 kg per month", "M-2#c1"]]), /turns product:mint \[seeds\] into product:mint \[fresh\].*divide by it/);
  assert.throws(() => work(["need", "multiply", ["M-3#c1", "M-2#c1"]]), /divide by it/);
  assert.deepEqual([work(["need", "divide", ["given:7 kg per month", "M-2#c1"]]).value, work(["need", "multiply", ["given:7 kg per month", "given:50 seeds per kg"]]).value], [350, 350]);
  assert.equal(work(["harvest", "multiply", ["M-1#c2", "M-2#c1"]]).value, 6);

  const two = corpusOf([thread("T1", "Pickup", { id: "M-1", from: "lou@vans.example", at: "2021-05-03T14:10:00+02:00", body: "Can we make it noon?" }, { id: "M-2", from: "kim@acme.example", to: ["lou@vans.example"], at: "2021-05-03T14:35:00+02:00", body: "Noon is fine.", reply: "M-1" })]);
  const later = new Tools(two.graph, "How long did the answer take?");
  later.run("readEmails", { ids: ["M-1", "M-2"] });
  assert.equal((later.run("calculate", { steps: [{ id: "wait", op: "subtract", args: ["M-2.sent", "M-1.sent"] }] }) as any).result.text, "25 minute");
  const checked = checkDraft({ status: "answered", conclusion: "Kim answered 25 minutes later.", findings: [{ statement: "Kim answered 25 minutes later.", kind: "computed", evidence: [], result_ids: ["calc-1"] }], conflicts: [], missing: [] }, { graph: two.graph, ledger: later.ledger, question: later.question });
  assert.deepEqual([checked.problems, checked.findings[0]!.evidence.map(({ message_id, field }) => `${message_id} ${field}`)], [[], ["M-2 sent_at", "M-1 sent_at"]]);
});

test("days and durations are worked out, shown in every form and accepted in an answer", () => {
  const { graph } = corpusOf([
    thread("T1", "Seeds", { id: "M-1", from: "sol@seedco.example", at: "2021-05-03T09:05:00+02:00", body: "The seeds came today." }),
    thread("T2", "Seeds", { id: "M-2", from: "sol@seedco.example", at: "2021-05-31T10:12:00+02:00", body: "More seeds came today." }),
  ], { T1: { events: [event("M-1", "goods_received", "The seeds came today")] }, T2: { events: [event("M-2", "goods_received", "More seeds came today", { time: { date: "2021-05-31", clock: null, words: "today" } })] } });
  const tools = new Tools(graph, "How long was it between the two deliveries?");
  const subtract = (...args: string[]) => (tools.run("calculate", { steps: [{ id: "gap", op: "subtract", args }] }) as any).result;
  assert.throws(() => subtract("2021-05-31", "2021-05-03"), /No message that you have seen/);
  tools.run("readEmails", { ids: ["M-1", "M-2"] });
  assert.match(subtract("M-2.sent", "M-1.sent").text, /= 28 days 1 hour 7 minutes$/);
  assert.deepEqual([subtract("2021-05-31", "given:2021-05-03"), subtract("M-2#e1.time", "M-1.sent")].map(({ value, unit }) => [value, unit]), [[28, "day"], [28, "day"]]);
  assert.throws(() => subtract("2021-06-30", "2021-05-03"), /2021-06-30/);
  assert.equal(subtract("2021-05-31 10:12", "2021-05-03 09:05").text, "40387 minutes = 673.1166667 hours = 28 days 1 hour 7 minutes");
  assert.throws(() => subtract("2021-05-31 11:00", "2021-05-03"), /together with 11:00/);
  const says = (statement: string) => checkDraft({ status: "answered", conclusion: statement, findings: [{ statement, kind: "computed", evidence: ["M-1", "M-2"].map((message_id) => ({ message_id, quote: "seeds came today" })), result_ids: [] }], conflicts: [], missing: [] }, { graph, ledger: { ...tools.ledger, calculations: new Map() }, question: tools.question });
  assert.deepEqual(says("The second delivery came 28 days after the first.").problems, []);
  assert.match(says("The second delivery came 27 days after the first.").problems[0]!, /number 27/);
  assert.equal(says("The second delivery came 28 days after the first.").findings[0]!.kind, "inference", "nothing was calculated for it");
  const sent = checkDraft({ status: "answered", conclusion: "Sol wrote on 3 May.", findings: [{ statement: "Sol wrote on 3 May.", kind: "fact", evidence: [{ message_id: "M-1", quote: "Monday 2021-05-03 09:05" }, { message_id: "M-2", quote: '"sent":"Monday 2021-05-31"' }], result_ids: [] }], conflicts: [], missing: [] }, { graph, ledger: tools.ledger, question: tools.question });
  assert.deepEqual([sent.problems, sent.findings[0]!.evidence[0]!.field], [[], "sent_at"], "the time as the tools show it");
});

test("an event about goods says when the message does not name them", () => {
  const { graph } = corpusOf([thread("T1", "Van", { id: "M-1", from: "lou@vans.example", body: "Our van left at noon." }, { id: "M-2", from: "lou@vans.example", body: "Our van took the mint." })], {
    T1: { events: [event("M-1", "pickup_completed", "Our van left at noon"), event("M-2", "pickup_completed", "Our van took the mint", { products: [product("mint")] })] },
  });
  const { events } = new Tools(graph, "x").run("events", { types: ["pickup_completed"] }) as any;
  assert.deepEqual(events.map(({ goods }: any) => goods?.startsWith("not named") ?? false), [true, false]);
});

test("the supplier of the seeds and the buyer of the plant are joined by what the seeds yield", () => {
  const tools = new Tools(mintCorpus().graph, "x");
  const both = tools.run("neighbors", { ids: ["Seedco", "Orchid"] }) as any;
  assert.match(both.what_turns_one_of_these_products_into_another.join(), /M-2#c1.*2 kg per 100 seeds/);
  assert.ok(tools.ledger.items.has("M-2#c1") && tools.ledger.messages.has("M-2"));
  assert.equal((new Tools(mintCorpus().graph, "x").run("neighbors", { ids: ["Seedco"] }) as any).what_turns_one_of_these_products_into_another, undefined);
});
