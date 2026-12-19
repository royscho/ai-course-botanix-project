import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseDataset } from "../src/emails.ts";
import { cacheKey, loadKnowledge, shortenQuotes, threadPrompt, updateKnowledge } from "../src/extract.ts";
import { shortQuote } from "../src/text.ts";
import { ground } from "../src/grounding.ts";
import { emptyUsage, ProviderError, type ChatProvider } from "../src/provider.ts";
import type { RawExtraction } from "../src/schema.ts";
import { claim, company, corpusOf, courseThreads, event, person, product, project, projectFolder, thread } from "./helpers/corpus.ts";

const threads = () => [
  thread("T1", "Mint", { id: "M-1", from: "pat@orchid.example", body: "The mint came today, two days late. We lost 40 kg of work." }),
  thread("T2", "Rose project", { id: "M-2", from: "kim@acme.example", to: ["bo@acme.example"], body: "Bo, Dana runs the Rose project for Orchid. It is ready on 12 May." }),
];
const read = (raw: Partial<RawExtraction>, index = 0) => {
  const dataset = parseDataset(threads());
  return ground({ claims: [], events: [], ...raw }, dataset.threads[index]!, dataset.owner);
};

test("a made-up quote is refused", () => {
  const { events, rejected } = read({ events: [event("M-1", "late_delivery", "The mint never came", { complaint: "yes" })] });
  assert.equal(events.length, 0);
  assert.match(rejected[0]!.reasons.join(), /quote is not in the message/);
});

test("a name that is not in the thread is refused", () => {
  const { claims, rejected } = read({ claims: [claim("M-2", "leads", person("Quentin"), project("Rose project"), "Dana runs the Rose project for Orchid")] }, 1);
  assert.equal(claims.length, 0);
  assert.match(rejected[0]!.reasons.join(), /Quentin/);
});

test("an amount, a day or a time that is not written is dropped and noted", () => {
  const [late] = read({ events: [event("M-1", "late_delivery", "The mint came today, two days late", { complaint: "yes", products: [product("mint"), product("sage")], quantity: { value: 41, unit: "kg", per_value: null, per_unit: null }, time: { date: "2021-05-09", clock: "11:11", words: "today" } })] }).events;
  assert.equal(late!.quantity, null);
  assert.deepEqual(late!.products.map(({ name }) => name), ["mint"]);
  assert.deepEqual(late!.time, { date: "2021-05-03", clock: null, words: "today" }, "code works out what today means");
  assert.ok(late!.notes.length >= 3);
});

test("a claim of the wrong shape is refused", () => {
  const { rejected } = read({ claims: [claim("M-2", "leads", company("Orchid"), project("Rose project"), "Dana runs the Rose project"), claim("M-2", "ready_on", project("Rose project"), null, "It is ready on 12 May", { time: { date: "2021-05-13", clock: null, words: "12 May" } })] }, 1);
  assert.equal(rejected.length, 2);
});

test("only somebody outside the company can complain to it", () => {
  const { events } = read({ events: [event("M-2", "other", "Dana runs the Rose project", { complaint: "yes" })] }, 1);
  assert.equal(events[0]!.complaint, "no");
});

const answering = (reply: (prompt: string) => string, calls: string[] = []): ChatProvider => ({
  model: "fake", mode: "scripted",
  async complete({ messages }) {
    const prompt = messages[1]!.content as string;
    calls.push(prompt);
    return { message: { role: "assistant", content: reply(prompt) }, usage: emptyUsage(), retries: 0, ms: 1 };
  },
});
const empty = JSON.stringify({ claims: [], events: [] });
const folder = () => mkdtempSync(join(tmpdir(), "retrieval-v2-"));

test("only new and changed threads are read again, and stale readings are not used", async () => {
  const at = folder();
  const calls: string[] = [];
  const before = parseDataset(threads());
  assert.equal((await updateKnowledge(before, at, answering(() => empty, calls))).read, 2);
  assert.equal((await updateKnowledge(before, at, answering(() => empty, calls))).reused, 2);
  assert.equal(calls.length, 4, "each thread is read once and reviewed once");

  const other = await updateKnowledge(before, at, { ...answering(() => empty, calls), model: "another" });
  assert.deepEqual([other.read, calls.length], [0, 4], "a finished reading stays valid when another model answers the questions");

  const changed = threads();
  changed[0]!.messages[0]!.body = "The mint came today, three days late.";
  const after = parseDataset(changed);
  const { coverage } = loadKnowledge(after, at);
  assert.deepEqual(coverage.stale, ["T1"]);
  assert.equal(coverage.threadsRead, 1);
  const result = await updateKnowledge(after, at, answering(() => empty, calls));
  assert.deepEqual([result.read, result.reused], [1, 1]);
  assert.equal(readdirSync(at).length, 2, "no duplicate files");
});

test("the cache key follows the text, the context and the model", () => {
  const [one] = parseDataset(threads()).threads;
  const more = threads();
  more[0]!.messages.push({ ...more[0]!.messages[0]!, message_id: "M-9", body: "Sorry." });
  assert.notEqual(cacheKey(one!, "a"), cacheKey(one!, "b"));
  assert.notEqual(cacheKey(one!, "a"), cacheKey(parseDataset(more).threads[0]!, "a"));
  assert.doesNotMatch(threadPrompt(one!), /@/, "addresses are not sent to the model");
});

test("a damaged file is reported and does not stop the rest", async () => {
  const at = folder();
  const dataset = parseDataset(threads());
  await updateKnowledge(dataset, at, answering(() => empty));
  writeFileSync(join(at, "T1.json"), "{ broken");
  const { coverage } = loadKnowledge(dataset, at);
  assert.deepEqual([coverage.damaged, coverage.missing, coverage.threadsRead], [["T1.json"], ["T1"], 1]);
});

test("a malformed reading is repaired once or reported, and finished threads stay saved", async () => {
  const at = folder();
  const dataset = parseDataset(threads());
  let first = true;
  const repaired = await updateKnowledge(dataset, at, answering((prompt) => (prompt.includes("Rose") && first ? ((first = false), "not json") : empty)));
  assert.equal(repaired.failures.length, 0);
  const broken = folder();
  const { failures } = await updateKnowledge(dataset, broken, answering((prompt) => (prompt.includes("Rose") ? '{"claims": 1}' : empty)));
  assert.equal(failures[0]!.thread, "T2");
  assert.ok(failures[0]!.error instanceof ProviderError);
  assert.deepEqual(readdirSync(broken), ["T1.json"]);
});

test("the bundled readings cover the supplied emails and every quote is exact", () => {
  const dataset = parseDataset(courseThreads());
  const { coverage, extractions } = loadKnowledge(dataset, join(projectFolder, "data/extractions"));
  assert.deepEqual([coverage.missing, coverage.stale, coverage.damaged], [[], [], []]);
  for (const { claims, events } of extractions.values()) {
    for (const { evidence } of [...claims, ...events]) for (const { message_id, quote, start, end } of evidence) assert.equal(dataset.byId.get(message_id)!.body.slice(start, end), quote);
  }
  for (const file of readdirSync(join(projectFolder, "data/extractions"))) assert.doesNotMatch(readFileSync(join(projectFolder, "data/extractions", file), "utf8"), /@\w+\.example/);
});

test("people with the same first name are not merged", () => {
  const { graph } = corpusOf([
    thread("T1", "a", { id: "M-1", from: "jo@fern.example", body: "Hello" }),
    thread("T2", "b", { id: "M-2", from: "jo@moss.example", body: "Hello" }),
    thread("T3", "Rose project", { id: "M-3", from: "kim@acme.example", to: ["bo@acme.example"], body: "Jo leads the Rose project." }),
  ], { T3: { claims: [claim("M-3", "leads", person("Jo"), project("Rose project"), "Jo leads the Rose project")] } });
  const lead = graph.edges.find(({ type }) => type === "leads")!;
  assert.equal(graph.nodes.get(lead.from)!.alternatives!.length, 2);
});

test("a quote of a whole message is saved shorter, unless the rest is needed as proof", () => {
  const filler = "We had asked for it twice before and nobody on the team could tell us what had happened to the box or who was going to look for it. ";
  const early = `The mint came today, two days late. ${filler}Please call us.`;
  const late = `${filler}What is missing is the sage.`;
  assert.equal(shortQuote("Two words."), "Two words.");
  assert.equal(shortQuote(early), "The mint came today, two days late.");
  assert.ok(shortQuote("word ".repeat(60)).length <= 160);
  const dataset = parseDataset([
    thread("T1", "a", { id: "M-1", from: "jo@fern.example", to: ["bo@acme.example"], body: early }),
    thread("T2", "b", { id: "M-2", from: "jo@fern.example", to: ["bo@acme.example"], body: late }),
  ]);
  const raw = (id: string, name: string, quote: string) => ({ claims: [], events: [event(id, "late_delivery", quote, { products: [product(name)] })] });
  const [first, second] = dataset.threads;
  assert.equal(shortenQuotes(raw("M-1", "mint", early), first!, dataset.owner).events[0]!.quote, "The mint came today, two days late.");
  assert.equal(shortenQuotes(raw("M-2", "sage", late), second!, dataset.owner).events[0]!.quote, late, "the product is only named at the end");
});
