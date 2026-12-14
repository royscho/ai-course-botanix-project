import assert from "node:assert/strict";
import test from "node:test";
import { cheapestSplit } from "../../agents/botanix-suppliers/lib/cheapest.ts";
import { loadCatalog } from "../../supplier-site/catalog.mjs";
import { findCheapest } from "../reference.mjs";

const discount = { stepGrams: 100, percentPerStep: 1, maxPercent: 5 };
const offer = (supplier, priceUsd, perGrams, stockGrams, extra = {}) => ({
  supplier, form: "Dry", origin: "France", priceUsd, perGrams, stockGrams, ...extra,
});
// The centella page as a reader would copy it.
const centella = [
  offer("Alder Creek Botanicals", 4, 100, 1000),
  offer("Merewood Herb Supply", 25, 500, 2500, { form: "Raw", origin: "India" }),
  offer("Juniper & Row", 10, 1000, 1500),
  offer("Stone Mill Botanicals", 10, 500, 1000),
  offer("Kaveri Herb Co.", 30, 1000, 500, { origin: "Sri Lanka" }),
];
const order = (overrides) => ({ form: "Dry", origin: "France", grams: 2000, ...overrides });

test("compares prices by weight, not by the printed number", () => {
  assert.deepEqual(cheapestSplit(centella, order(), discount), {
    status: "ok",
    totalUsd: 23.85,
    lines: [
      { supplier: "Juniper & Row", grams: 1500, usd: 14.25 },
      { supplier: "Stone Mill Botanicals", grams: 500, usd: 9.6 },
    ],
  });
});

test("says how much is available when stock is short", () => {
  assert.deepEqual(cheapestSplit(centella, order({ grams: 20000 }), discount), {
    status: "insufficient_stock", availableGrams: 3500,
  });
});

test("says when nothing matches", () => {
  assert.deepEqual(cheapestSplit(centella, order({ origin: "Peru" }), discount), { status: "no_offer" });
});

test("form and origin ignore case and spaces; a missing one matches everything", () => {
  assert.equal(cheapestSplit(centella, order({ form: " dry", origin: "FRANCE " }), discount).totalUsd, 23.85);
  assert.deepEqual(cheapestSplit(centella, { form: null, origin: null, grams: 500000 }, discount), {
    status: "insufficient_stock", availableGrams: 6500,
  });
});

test("follows a changed discount rule", () => {
  const one = [offer("A", 10, 100, 1000)];
  const price = (rule) => cheapestSplit(one, order({ grams: 1000 }), rule).totalUsd;
  assert.equal(price(discount), 95);
  assert.equal(price({ stepGrams: 100, percentPerStep: 2, maxPercent: 10 }), 90);
  assert.equal(price({ stepGrams: 100, percentPerStep: 0, maxPercent: 0 }), 100);
  assert.equal(price({ stepGrams: 500, percentPerStep: 3, maxPercent: 50 }), 97);
});

test("refuses an amount the site cannot sell", () => {
  assert.throws(() => cheapestSplit(centella, order({ grams: 250 }), discount), /steps of 100 g/);
});

test("agrees with the reference for every plant, form, origin and amount", async () => {
  const { offers } = await loadCatalog();
  const unique = (key, list = offers) => [...new Set(list.map((item) => item[key]))];
  let checked = 0;
  for (const plant of new Set(offers.map((item) => item.plant.id))) {
    const copied = offers
      .filter((item) => item.plant.id === plant)
      .map(({ supplier, form, origin, cents, stockGrams }) =>
        offer(supplier.name, cents / 100, supplier.quoteGrams, stockGrams, { form, origin }),
      );
    for (const form of unique("form")) {
      for (const origin of [undefined, ...unique("origin")]) {
        for (let grams = 100; grams <= 3000; grams += 100) {
          const expected = findCheapest(offers, { plant, form, origin, grams });
          const actual = cheapestSplit(copied, { form, origin: origin ?? null, grams }, discount);
          const same = {
            ...expected,
            ...(expected.status === "ok" && {
              totalCents: undefined, totalUsd: expected.totalCents / 100,
              lines: expected.lines.map(({ supplier, grams, cents }) => ({ supplier, grams, usd: cents / 100 })),
            }),
          };
          if (same.lines) same.lines.sort(bySupplier);
          if (actual.lines) actual.lines.sort(bySupplier);
          delete same.totalCents;
          assert.deepEqual(actual, same, `${plant} ${form} ${origin} ${grams} g`);
          checked += 1;
        }
      }
    }
  }
  assert.ok(checked > 1000);
});

const bySupplier = (left, right) => (left.supplier < right.supplier ? -1 : 1);
