import assert from "node:assert/strict";
import test from "node:test";
import { loadCatalog } from "../../supplier-site/catalog.mjs";
import { loadQuestions } from "../questions.mjs";
import { formatExpected, lineCents, loadOffersFromSite, solve, withLocalSite } from "../solver.mjs";

const offers = await withLocalSite(loadOffersFromSite);

test("offers read from the site match the catalog", async () => {
  const catalog = await loadCatalog();
  assert.equal(offers.length, catalog.offers.length);
  for (const offer of catalog.offers) {
    const seen = offers.find((o) => o.id === offer.id);
    assert.deepEqual(
      [seen.supplierName, seen.form, seen.origin, seen.stockGrams, seen.priceCents, seen.unitGrams],
      [offer.supplier.name, offer.form, offer.origin, offer.stockGrams, offer.cents, offer.supplier.quoteGrams],
    );
  }
});

test("line prices follow the site's 100 g step discount", () => {
  const juniper = offers.find((o) => o.id === "centella--juniper-row");
  assert.equal(lineCents(juniper, 100), 100); // first 100 g full price
  assert.equal(lineCents(juniper, 1500), 1425); // 5% cap
  const stoneMill = offers.find((o) => o.id === "centella--stone-mill");
  assert.equal(lineCents(stoneMill, 500), 960); // 4% off
});

test("D1 is $23.85 from Juniper & Row 1.5 kg and Stone Mill Botanicals 500 g", () => {
  const result = solve(offers, { plant: "centella", grams: 2000, form: "Dry", origin: "France" });
  assert.equal(result.possible, true);
  assert.equal(result.totalCents, 2385);
  assert.deepEqual(
    result.lines.map(({ supplierName, grams, cents }) => [supplierName, grams, cents]),
    [["Juniper & Row", 1500, 1425], ["Stone Mill Botanicals", 500, 960]],
  );
  assert.deepEqual(result.tiedOptima, []);
});

test("requests beyond stock or without matching offers are not possible", () => {
  assert.deepEqual(solve(offers, { plant: "sage", grams: 20000, form: "Dry" }).possible, false);
  assert.match(solve(offers, { plant: "sage", grams: 20000 }).reason, /stock is 6000 g/);
  assert.equal(solve(offers, { plant: "holy-basil", grams: 1000, origin: "France" }).reason, "no matching offers");
  assert.equal(solve(offers, { plant: "peppermint", grams: 2600, form: "Dry", origin: "Germany" }).possible, false);
  assert.throws(() => solve(offers, { plant: "sage", grams: 250 }), /multiple of 100/);
});

test("expected answers for every question are pinned", async () => {
  const questions = await loadQuestions({ includeHeldOut: true });
  const expected = Object.fromEntries(questions.map((q) => [q.id, formatExpected(solve(offers, q.request))]));
  assert.deepEqual(expected, {
    D1: "$23.85 = Juniper & Row 1.5 kg $14.25 + Stone Mill Botanicals 500 g $9.60",
    D2: "$5.88 = Stone Mill Botanicals 300 g $5.88",
    D3: "$47.65 = Juniper & Row 1.5 kg $14.25 + Kaveri Herb Co. 500 g $14.40 + Stone Mill Botanicals 1 kg $19.00",
    D4: "not possible (matching stock is 5000 g, below the requested 20000 g)",
    D5: "not possible (no matching offers)",
    H1: "$47.50 = Alder Creek Botanicals 2 kg $38.00 + Vale Herb Growers 1 kg $9.50",
    H2: "$57.20 = Merewood Herb Supply 500 g $19.20 + Vale Herb Growers 2 kg $38.00",
    H3: "$76.00 = Merewood Herb Supply 1 kg $47.50 + Stone Mill Botanicals 1.5 kg $28.50",
  });
});

test("held-out questions need an explicit flag", async () => {
  assert.deepEqual((await loadQuestions()).map((q) => q.id), ["D1", "D2", "D3", "D4", "D5"]);
  await assert.rejects(loadQuestions({ ids: ["H1"] }), /held-out/);
  assert.equal((await loadQuestions({ ids: ["H1"], includeHeldOut: true })).length, 1);
});
