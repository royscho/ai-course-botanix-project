import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadEmails, parseEmails } from "../src/emails.ts";
import type { Extraction } from "../src/extract.ts";
import { loadExtractions } from "../src/extract.ts";
import { buildGraph, loadGraph, saveGraph, type Graph } from "../src/graph.ts";

const dataset = await loadEmails();
const extractions = await loadExtractions();
const graph = buildGraph(dataset, extractions);
const links = ({ relations }: Graph, type: string) =>
  relations.filter((relation) => relation.type === type).map(({ from, to }) => `${from} > ${to}`);
const node = ({ nodes }: Graph, id: string) => nodes.find((candidate) => candidate.id === id);

// A small conversation for the cases the real emails don't have.
type Mail = { id: string; from: string; to: string[]; body?: string; thread?: string; answers?: string };
const small = (mails: Mail[], found: Record<string, Partial<Extraction>> = {}) => {
  const threads = new Map<string, object[]>();
  mails.forEach(({ id, from, to, body = "Hello", thread = "T1", answers = null }, index) => {
    const message = { message_id: id, in_reply_to: answers, sent_at: `2020-01-0${index + 1}T10:00:00+01:00`, sender: from, to, body };
    threads.set(thread, [...(threads.get(thread) ?? []), message]);
  });
  const data = [...threads].map(([thread_id, messages]) => ({ thread_id, subject: "Hi", messages }));
  const full = mails.map(({ id }): [string, Extraction] => [id, { organizations: [], facts: [], events: [], ...found[id] }]);
  return buildGraph(parseEmails(data), new Map(full));
};
const event = (fields: Partial<Extraction["events"][number]> = {}): Extraction["events"][number] => ({
  type: "other", complaint: false, summary: "Something happened.", date: null,
  organizations: [], products: [], people: [], cause: null, quote: "Hello", ...fields,
});

test("the organization in an address, a name and another spelling is one node", () => {
  const ids = graph.nodes.filter(({ kind, name }) => kind === "organization" && /buyfon|alder/i.test(name)).map(({ id, name }) => `${id} ${name}`);
  assert.deepEqual(ids, ["organization:alderhouse Alder House", "organization:buyfon Buyfon"]);
});

test("an organization known only by name gets its own node", () => {
  assert.equal(node(graph, "organization:shannel")?.name, "Shannel");
});

test("an organization gets the role most emails give it", () => {
  const role = (id: string) => node(graph, `organization:${id}`)?.role;
  assert.deepEqual(["selssen", "buyfon", "courier", "botanix"].map(role), ["supplier", "customer", "courier", "botanix"]);
});

test("every organization of the dataset is there once, plus Shannel", () => {
  assert.equal(graph.nodes.filter(({ kind }) => kind === "organization").length, 36);
  assert.equal(graph.nodes.filter(({ kind }) => kind === "person").length, 41);
});

test("a first name is matched to the person in that email before anyone else", () => {
  const result = small(
    [
      { id: "M1", from: "anna@botanix.example", to: ["sam@one.example"] },
      { id: "M2", from: "sam@two.example", to: ["anna@botanix.example"], thread: "T2" },
    ],
    { M1: { events: [event({ people: ["Sam"] })] }, M2: { events: [event({ people: ["Sam"] })] } },
  );
  assert.deepEqual(links(result, "involves"), ["event:M1-1 > person:sam@one.example", "event:M2-1 > person:sam@two.example"]);
});

test("a name that fits two absent people stays a separate, unsure person", () => {
  const result = small(
    [
      { id: "M1", from: "sam@one.example", to: ["anna@botanix.example"] },
      { id: "M2", from: "sam@two.example", to: ["anna@botanix.example"], thread: "T2" },
      { id: "M3", from: "anna@botanix.example", to: ["kim@three.example"], thread: "T3" },
    ],
    { M3: { events: [event({ people: ["Sam"] })] } },
  );
  assert.deepEqual(links(result, "involves"), ["event:M3-1 > person:sam?M3"]);
  assert.equal(node(result, "person:sam?M3")?.unsure, true);
});

test("the real emails leave no unsure names", () => {
  assert.deepEqual(graph.nodes.filter(({ unsure }) => unsure), []);
});

test("names of the same plant are one plant, and its forms belong to it", () => {
  const plants = graph.nodes.filter(({ kind, id }) => kind === "product" && !/ (seeds|fresh|dried)$/.test(id)).map(({ name }) => name);
  assert.deepEqual(plants, ["basil", "calendula", "centella", "chamomile", "herbs", "holy basil", "lemon balm", "peppermint", "sage"]);
  assert.deepEqual(links(graph, "form_of").sort(), [
    "product:lemon balm fresh > product:lemon balm",
    "product:lemon balm seeds > product:lemon balm",
  ]);
});

test("a complaint is linked to the customer who sent it", () => {
  const complaints = graph.nodes.filter(({ kind, complaint }) => kind === "event" && complaint).map(({ id }) => id);
  const reported = graph.relations.filter(({ type }) => type === "reported_by").map(({ from }) => from);
  assert.deepEqual([...new Set(reported)].sort(), complaints.sort());
  assert.ok(links(graph, "reported_by").includes("event:MSG-034-1 > organization:flintlane"));
});

test("Botanix itself is not listed as what an event is about", () => {
  assert.ok(!links(graph, "about").some((link) => link.endsWith("organization:botanix")));
});

test("a reference connects separate conversations, also for emails that don't repeat it", () => {
  const events = links(graph, "has_reference").filter((link) => link.endsWith("PU-317")).map((link) => link.split(" ")[0]);
  const emails = new Set(events.map((id) => id.replace(/^event:|-\d+$/g, "")));
  assert.deepEqual([...emails].sort(), ["MSG-067", "MSG-068", "MSG-069", "MSG-070", "MSG-071"]);
  const inherited = graph.relations.find(({ type, from }) => type === "has_reference" && from.startsWith("event:MSG-070"));
  assert.equal(inherited?.email, "MSG-068");
});

test("an email is linked to the organizations and references it mentions, even without an event", () => {
  const mentions = links(graph, "mentions");
  assert.ok(mentions.includes("email:MSG-066 > organization:alderhouse"));
  assert.ok(mentions.includes("email:MSG-036 > reference:S-127"));
  assert.ok(!mentions.some((link) => link.endsWith("organization:botanix")));
});

test("every relation has an email, its date and existing ends; those from the model have a quote", () => {
  const ids = new Set(graph.nodes.map(({ id }) => id));
  const sentAt = new Map(dataset.emails.map((email) => [email.id, email.sentAt]));
  for (const relation of graph.relations) {
    assert.ok(ids.has(relation.from) && ids.has(relation.to), JSON.stringify(relation));
    assert.equal(relation.sentAt, sentAt.get(relation.email));
    assert.ok(relation.source === "code" || relation.quote, JSON.stringify(relation));
  }
});

test("the facts behind Q1, Q4, Q6 and Q7 are connected", () => {
  assert.deepEqual(links(graph, "runs"), ["person:steph@botanix.example > project:centella project for shannel"]);
  assert.deepEqual(links(graph, "project_for"), ["project:centella project for shannel > organization:shannel"]);
  assert.deepEqual(links(graph, "only_supplier_of"), ["organization:selssen > product:lemon balm seeds"]);
  assert.deepEqual(links(graph, "grows_into"), ["product:lemon balm seeds > product:lemon balm fresh"]);
  const standing = graph.relations.find(({ type, email }) => type === "buys" && email === "MSG-031");
  assert.deepEqual(
    [standing?.from, standing?.to, standing?.amount, standing?.period],
    ["organization:buyfon", "product:lemon balm fresh", { value: 4, unit: "kg" }, "month"],
  );
  const goals = graph.relations.filter(({ type }) => type === "project_delivers").map(({ date, amount, certainty }) => [date, amount?.value, certainty]);
  assert.deepEqual(goals, [["2020-04-20", undefined, "stated"], [null, 5, "goal"]]);
});

test("an email without an extraction is refused, not skipped", () => {
  const { emails } = dataset;
  assert.throws(() => buildGraph(dataset, new Map([...extractions].filter(([id]) => id !== emails[3].id))), new RegExp(emails[3].id));
});

test("the same input gives the same graph, in any order", () => {
  assert.deepEqual(buildGraph(dataset, new Map([...extractions].reverse())), graph);
});

test("a saved graph loads back unchanged", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "graph-"));
  t.after(() => rm(folder, { recursive: true }));
  await saveGraph(graph, join(folder, "graph.json"));
  assert.deepEqual(await loadGraph(join(folder, "graph.json")), graph);
});
