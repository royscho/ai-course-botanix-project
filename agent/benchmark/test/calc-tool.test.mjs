import assert from "node:assert/strict";
import test from "node:test";
import { cheapestCombination, lineCents } from "../../agents/botanix-all/lib/cheapest.ts";

const centellaFranceDry = [
  { supplier: "Juniper & Row", priceUsd: 10, perGrams: 1000, stockGrams: 1500 },
  { supplier: "Stone Mill Botanicals", priceUsd: 10, perGrams: 500, stockGrams: 1000 },
  { supplier: "Alder Creek Botanicals", priceUsd: 4, perGrams: 100, stockGrams: 1000 },
];

test("line price follows the catalog quote rule: 1% off per extra 100 g, up to 5%", () => {
  assert.equal(lineCents({ priceUsd: 10, perGrams: 1000 }, 1500), 1425);
  assert.equal(lineCents({ priceUsd: 10, perGrams: 500 }, 500), 960);
  assert.equal(lineCents({ priceUsd: 4, perGrams: 100 }, 100), 400);
  assert.equal(lineCents({ priceUsd: 10, perGrams: 500 }, 300), 588);
});

test("the brief's example: 2 kg dry French centella costs $23.85", () => {
  const result = cheapestCombination({ requestedGrams: 2000, offers: centellaFranceDry });
  assert.equal(result.possible, true);
  assert.equal(result.totalUsd, 23.85);
  assert.deepEqual(
    result.lines.map((l) => [l.supplier, l.grams, l.usd]),
    [["Juniper & Row", 1500, 14.25], ["Stone Mill Botanicals", 500, 9.6]],
  );
});

test("reports not possible when stock is too small", () => {
  const result = cheapestCombination({ requestedGrams: 5000, offers: centellaFranceDry });
  assert.equal(result.possible, false);
  assert.match(result.reason, /3500 g/);
});

test("rejects quantities that are not in 100 g steps", () => {
  assert.throws(() => cheapestCombination({ requestedGrams: 250, offers: centellaFranceDry }), /100 g/);
});

test("D3: 3 kg dry centella from any origin costs $47.65, matching the reference solver", () => {
  const offers = [
    ...centellaFranceDry,
    { supplier: "Kaveri Herb Co.", priceUsd: 30, perGrams: 1000, stockGrams: 500 },
  ];
  const result = cheapestCombination({ requestedGrams: 3000, offers });
  assert.equal(result.totalUsd, 47.65);
});
