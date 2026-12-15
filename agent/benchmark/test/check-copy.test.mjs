import assert from "node:assert/strict";
import test from "node:test";
import { checkCopy } from "../../agents/botanix-suppliers/lib/check-copy.ts";
import { pageText } from "../../agents/botanix-suppliers/lib/page-text.ts";
import { loadCatalog } from "../../supplier-site/catalog.mjs";
import { renderPage } from "../../supplier-site/pages.mjs";

const catalog = await loadCatalog();
const page = (plant) =>
  pageText(renderPage(`/botanicals/${plant}`, new URLSearchParams(), catalog).html, "http://127.0.0.1:4173/");
const copied = (plant) =>
  catalog.offers
    .filter((offer) => offer.plant.id === plant)
    .map(({ supplier, form, origin, cents, stockGrams }) => ({
      supplier: supplier.name, form, origin, priceUsd: cents / 100, perGrams: supplier.quoteGrams, stockGrams,
    }));
const discount = { stepGrams: 100, percentPerStep: 1, maxPercent: 5 };
const centella = copied("centella");
const change = (index, fields) => centella.map((offer, i) => (i === index ? { ...offer, ...fields } : offer));

test("a correct copy of every plant page passes", () => {
  for (const plant of new Set(catalog.offers.map((offer) => offer.plant.id))) {
    assert.deepEqual(checkCopy(page(plant), copied(plant), discount), [], plant);
  }
});

const mistakes = [
  ["a wrong price", change(3, { priceUsd: 1 }), /Stone Mill Botanicals: the price/],
  ["a wrong unit", change(3, { perGrams: 100 }), /Stone Mill Botanicals: the price/],
  ["a wrong stock", change(2, { stockGrams: 15000 }), /Juniper & Row: stock/],
  ["a wrong origin", change(0, { origin: "Spain" }), /Alder Creek Botanicals: origin/],
  ["a wrong form", change(0, { form: "Raw" }), /Alder Creek Botanicals: form/],
  ["an invented supplier", [...centella, { ...centella[0], supplier: "Cheap Herbs Ltd" }], /Cheap Herbs Ltd is not on the page/],
  ["a missing offer", centella.slice(1), /Alder Creek Botanicals .* was not copied/],
];
for (const [name, offers, message] of mistakes) {
  test(`finds ${name}`, () => {
    assert.match(checkCopy(page("centella"), offers, discount).join("\n"), message);
  });
}

test("finds a discount rule that is not the one on the page", () => {
  assert.match(checkCopy(page("centella"), centella, { ...discount, maxPercent: 10 }).join("\n"), /discount/);
});
