import assert from "node:assert/strict";
import test from "node:test";
import { checkAnswer, parseAnswer, parseMoneyCents, parseQuantitiesGrams, supplierAliases } from "../answer.mjs";
import { loadOffersFromSite, solve, withLocalSite } from "../solver.mjs";

const offers = await withLocalSite(loadOffersFromSite);
const aliases = supplierAliases(offers);
const d1 = { plant: "centella", grams: 2000, form: "Dry", origin: "France" };
const d4 = { plant: "sage", grams: 20000, form: "Dry" };
const siteCall = [{ name: "browser", input: '{"url":"http://127.0.0.1:4173/botanicals/centella"}' }];
const check = (answer, request = d1, toolCalls = siteCall) =>
  checkAnswer({ answer, request, expected: solve(offers, request), offers, toolCalls });

test("money and quantities ignore unit prices and stock levels", () => {
  assert.deepEqual(parseMoneyCents("Total $23.85 at $10 / kg, or 1,234.5 USD"), [2385, 123450]);
  assert.deepEqual(parseQuantitiesGrams("1.5 kg at $10/kg, 500g, 1 kg in stock, 1,5kg"), [1500, 500, 1500]);
});

test("free-text and table answers parse to total, suppliers and quantities", () => {
  const prose = `The cheapest deal for 2kg:
- **Juniper & Row**: 1.5 kg for $14.25
- Stone Mill Botanicals: 500 g for $9.60
Total: **$23.85**`;
  assert.deepEqual(parseAnswer(prose, aliases), {
    negative: false,
    totalCents: 2385,
    lines: [{ supplierId: "juniper-row", grams: 1500 }, { supplierId: "stone-mill", grams: 500 }],
  });
  const table = `| Supplier | Qty | Price |
|---|---|---|
| Juniper and Row | 1500 g | $14.25 |
| Stone Mill | 0.5 kg | $9.60 |

Alder Creek is more expensive at $40/kg, so it is not used.
You pay $23.85 in total.`;
  assert.equal(check(table).correct, true);
  assert.equal(check(prose).correct, true);
});

test("ambiguous extraction fails with a reason", () => {
  const twoTotals = "Juniper & Row: 1.5 kg\nStone Mill: 500 g\nTotal: $23.85\nGrand total: $24.00";
  assert.match(parseAnswer(twoTotals, aliases).error, /ambiguous total/);
  const twoQuantities = "Juniper & Row: 1.5 kg\nJuniper & Row: 1 kg\nTotal $20";
  const result = check(twoQuantities);
  assert.equal(result.correct, false);
  assert.equal(result.stage, "unparseable");
  assert.match(result.reason, /ambiguous quantity for juniper-row/);
});

test("full success only: total, suppliers and quantities must all match", () => {
  const wrongTotal = check("Juniper & Row: 1.5 kg\nStone Mill Botanicals: 500 g\nTotal: $24.00");
  assert.equal(wrongTotal.correct, false);
  assert.equal(wrongTotal.stage, "wrong_calculation");
  const wrongSupplier = check("Juniper & Row: 1.5 kg\nAlder Creek Botanicals: 500 g\nTotal: $23.85");
  assert.equal(wrongSupplier.correct, false);
  const overStock = check("Juniper & Row: 2 kg\nTotal: $19.00");
  assert.equal(overStock.stage, "wrong_offers");
  const invented = check("Buy from François Nature, about €106 total.", d1, []);
  assert.equal(invented.stage, "site_not_opened");
});

test("single-supplier answers may give the price only on the supplier line", () => {
  const d2 = { plant: "peppermint", grams: 300, form: "Dry" };
  assert.equal(check("Stone Mill Botanicals sells 300 g for $5.88.", d2).correct, true);
});

test("not-possible questions need a clear negative answer", () => {
  assert.equal(check("This is not possible: dry sage stock across all suppliers is only 5 kg.", d4).correct, true);
  const invented = check("Juniper & Row: 20 kg\nTotal: $570.00", d4);
  assert.equal(invented.correct, false);
  assert.equal(invented.stage, "wrong_offers");
  assert.equal(check("Holy basil from France is not available from any supplier.", { plant: "holy-basil", grams: 1000, form: "Dry", origin: "France" }).correct, true);
});

test("a clear 'not possible' may offer a catalog alternative and still be correct", () => {
  const d5 = { plant: "holy-basil", grams: 1000, form: "Dry", origin: "France" };
  const withAlternative = "The catalog has no holy basil from France. If origin is flexible:\n- Kaveri Herb Co.: $10/kg, with 1 kg in stock. That covers your 1 kg exactly.";
  assert.equal(check(withAlternative, d5).correct, true);
  const plainNo = "The catalog has no dry holy basil from France. Holy basil is only listed with origins in India and Nepal.";
  assert.equal(check(plainNo, d5).correct, true);
});

test("an answer is never correct when the trace shows the catalog was not opened", () => {
  const webOnly = [{ name: "web_search", input: '{"query":"dried sage 20kg price"}' }];
  const lucky = check("This is not possible: I can't find 20 kg of dry sage.", d4, webOnly);
  assert.deepEqual([lucky.correct, lucky.stage], [false, "site_not_opened"]);
  const rightNumbers = check("Juniper & Row: 1.5 kg $14.25\nStone Mill Botanicals: 500 g $9.60\nTotal: $23.85", d1, webOnly);
  assert.deepEqual([rightNumbers.correct, rightNumbers.stage], [false, "site_not_opened"]);
});

test("a FINAL ANSWER block is the only part that is scored", () => {
  const answer = [
    "| Supplier | Price | Stock |",
    "|---|---|---|",
    "| Juniper & Row | $10 / kg | 1.5 kg |",
    "| Stone Mill Botanicals | $10 / 500 g | 1 kg |",
    "",
    "FINAL ANSWER",
    "Juniper & Row: 1500 g = $14.25",
    "Stone Mill Botanicals: 500 g = $9.60",
    "Total: $23.85",
  ].join("\n");
  assert.equal(check(answer).correct, true);
  const notPossible = "Sage stock is 5 kg.\n\nFINAL ANSWER\nNot possible: only 5000 g of dry sage in stock.";
  assert.equal(check(notPossible, d4).correct, true);
});
