import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, loadLabels } from "../src/labels.ts";
import { loadEmails } from "../src/emails.ts";
import type { Extraction } from "../src/extract.ts";

const fact: Extraction["facts"][number] = {
  type: "buys",
  subject: { kind: "organization", name: "Buyfon", form: null },
  object: { kind: "product", name: "Lemon balm", form: "fresh" },
  amount: { value: 4, unit: "kg" },
  period: "month",
  date: null,
  certainty: "stated",
  quote: "4 kg",
};
const label = { type: "buys", subject: "buyfon", object: "lemon balm", objectForm: "fresh", amount: 4, period: "month" };
const extraction = (facts = [fact]): Extraction => ({ organizations: [], facts, events: [] });

test("a matching fact is found and nothing is extra", () => {
  assert.deepEqual(compare({ facts: [label] }, extraction()), { missing: [], extra: [] });
});

test("one fact may cover two labels", () => {
  const { missing } = compare({ facts: [label, { type: "buys", amount: 4 }] }, extraction());
  assert.deepEqual(missing, []);
});

for (const [name, wrong] of [
  ["amount", { amount: 5 }],
  ["form", { objectForm: "seeds" }],
  ["period", { period: "week" }],
  ["name", { subject: "Selssen" }],
] as const) {
  test(`a wrong ${name} is missing, and the fact is extra`, () => {
    const expected = { ...label, ...wrong };
    assert.deepEqual(compare({ facts: [expected] }, extraction()), { missing: [expected], extra: [fact] });
  });
}

test("a wrong role is missing, and an expected empty date must be empty", () => {
  const found: Extraction = {
    organizations: [{ name: "Buyfon", role: "customer", quote: "Buyfon" }],
    facts: [],
    events: [{ type: "delivery", complaint: false, summary: "", date: "2020-01-31", organizations: [], products: [], people: [], cause: null, quote: "" }],
  };
  assert.deepEqual(compare({ organizations: [{ name: "buyfon", role: "customer" }] }, found).missing, []);
  const wanted = { organizations: [{ name: "Buyfon", role: "supplier" }], events: [{ type: "delivery", date: null }] };
  assert.deepEqual(compare(wanted, found).missing, [...wanted.organizations, ...wanted.events]);
});

test("labels are only written for emails that exist", async () => {
  const { emails } = await loadEmails();
  const ids = Object.keys(await loadLabels());
  assert.deepEqual(ids.filter((id) => !emails.some((email) => email.id === id)), []);
});
