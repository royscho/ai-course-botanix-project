import assert from "node:assert/strict";
import test from "node:test";
import { answerSchema, gradeAnswer } from "../grader.mjs";

const d1 = {
  status: "ok",
  totalCents: 2385,
  lines: [
    { supplier: "Juniper & Row", grams: 1500, cents: 1425 },
    { supplier: "Stone Mill Botanicals", grams: 500, cents: 960 },
  ],
};
const d4 = { status: "insufficient_stock", availableGrams: 3500 };
const d5 = { status: "no_offer" };

const openedSite = [call("browser__open", { url: "http://127.0.0.1:4173/" })];

const right = answer({
  totalUsd: 23.85,
  suppliers: [
    { name: "Juniper & Row", grams: 1500 },
    { name: "Stone Mill Botanicals", grams: 500 },
  ],
});
const notEnough = answer({ status: "insufficient_stock", availableGrams: 3500 });
const noOffer = answer({ status: "no_offer" });

const cases = [
  ["the exact answer passes", right, d1, null],
  ["supplier order does not matter", { ...right, suppliers: right.suppliers.toReversed() }, d1, null],
  [
    "letter case and extra spaces in a name do not matter",
    { ...right, suppliers: [{ name: " juniper  & row ", grams: 1500 }, right.suppliers[1]] },
    d1,
    null,
  ],
  ["one cent off fails", { ...right, totalUsd: 23.86 }, d1, "wrong_total"],
  ["an unrounded total fails", { ...right, totalUsd: 23.854 }, d1, "wrong_total"],
  ["a missing total fails", { ...right, totalUsd: null }, d1, "wrong_total"],
  [
    "the right total with a wrong supplier fails",
    { ...right, suppliers: [right.suppliers[0], { name: "Alder Creek Botanicals", grams: 500 }] },
    d1,
    "wrong_suppliers",
  ],
  ["a missing supplier fails", { ...right, suppliers: [right.suppliers[0]] }, d1, "wrong_suppliers"],
  [
    "an extra supplier fails",
    { ...right, suppliers: [...right.suppliers, { name: "Vale Herb Growers", grams: 100 }] },
    d1,
    "wrong_suppliers",
  ],
  [
    "the right suppliers with wrong quantities fail",
    { ...right, suppliers: [{ name: "Juniper & Row", grams: 1400 }, { name: "Stone Mill Botanicals", grams: 600 }] },
    d1,
    "wrong_quantities",
  ],
  ["giving up on a solvable question fails", noOffer, d1, "wrong_status"],
  ["not enough stock, with the available amount, passes", notEnough, d4, null],
  ["a wrong available amount fails", { ...notEnough, availableGrams: 2500 }, d4, "wrong_available"],
  ["a missing available amount fails", { ...notEnough, availableGrams: null }, d4, "wrong_available"],
  ["an invented deal fails when stock is short", right, d4, "wrong_status"],
  ["no offer passes when nobody sells it", noOffer, d5, null],
  ["an invented deal fails when nobody sells it", right, d5, "wrong_status"],
  ["an agent that could not find out gave no answer", answer({ status: "unknown" }), d5, "no_answer"],
  ["no answer fails", undefined, d1, "no_answer"],
  ["a malformed answer fails", { status: "ok", totalUsd: "23.85" }, d1, "no_answer"],
];

for (const [name, given, expected, failure] of cases) {
  test(name, () => {
    assert.deepEqual(gradeAnswer({ answer: given, expected, toolCalls: openedSite }), {
      correct: failure === null,
      failure,
      siteOpened: true,
    });
  });
}

test("a wrong answer without opening the site is blamed on that", () => {
  const wrong = { ...right, totalUsd: 106 };
  for (const toolCalls of [
    [],
    [call("browser__open", { url: "https://www.google.com/search?q=centella" })],
    [call("browser__open", { url: "http://127.0.0.1:4173/" }, "failed")],
  ]) {
    assert.deepEqual(gradeAnswer({ answer: wrong, expected: d1, toolCalls }), {
      correct: false,
      failure: "site_not_opened",
      siteOpened: false,
    });
  }
});

test("a lucky correct answer without opening the site fails", () => {
  assert.deepEqual(gradeAnswer({ answer: noOffer, expected: d5, toolCalls: [] }), {
    correct: false,
    failure: "site_not_opened",
    siteOpened: false,
  });
});

test("a tool that reads the site itself counts when its output names the page", () => {
  const toolCalls = [
    { ...call("read_offers", { plant: "centella" }), output: { source: "http://127.0.0.1:4173/botanicals/centella" } },
  ];
  assert.equal(gradeAnswer({ answer: right, expected: d1, toolCalls }).siteOpened, true);
});

test("the form accepts every status and requires all fields", () => {
  for (const valid of [right, notEnough, noOffer]) assert.ok(answerSchema.safeParse(valid).success);
  const { suppliers, ...incomplete } = right;
  assert.equal(answerSchema.safeParse(incomplete).success, false);
});

function answer(fields) {
  return { status: "ok", totalUsd: null, suppliers: [], availableGrams: null, ...fields };
}

function call(name, input, status = "completed") {
  return { name, input, status, output: undefined };
}

test("the form accepts an agent that says it could not find out", () => {
  assert.equal(answerSchema.safeParse(answer({ status: "unknown" })).success, true);
});
