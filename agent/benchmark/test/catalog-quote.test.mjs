import { test } from "node:test";
import assert from "node:assert/strict";
import { findBotanical, parseFilterOptions, parseIndex, parseOffers } from "../../agents/botanix-quote/lib/catalog.ts";

const index = `<a class="plant-card" href="/botanicals/lemon-balm"><img alt=""><div><h3>Lemon balm</h3>
<i>Melissa officinalis</i><span>5 supplier offers</span></div></a>
<a class="plant-card" href="/botanicals/centella"><div><h3>Gotu kola</h3><i>Centella asiatica</i></div></a>`;

const plantPage = `<select name="form"><option value="">Any</option><option selected>Dry</option><option>Raw</option></select>
<select name="origin"><option value="">Any</option><option>France</option><option>T&#252;rkiye</option></select>
<ul class="offer-list"><li>
<a href="/offers/sage--juniper-row" class="offer-row"><div><h3>Juniper &amp; Row</h3><p class="muted">Dry · France</p></div>
<div><p class="price">$30 / kg</p><p class="muted">1.5 kg in stock</p></div></a>
<div class="quote-line" data-stock="1500" data-price="3000" data-unit="1000"></div></li></ul>`;

test("matches plants by slug, name, Latin name and small typos", () => {
  const list = parseIndex(index);
  assert.deepEqual(list.map((b) => b.slug), ["lemon-balm", "centella"]);
  assert.equal(findBotanical(list, "lemmon balm")?.slug, "lemon-balm");
  assert.equal(findBotanical(list, "Centella")?.slug, "centella");
  assert.equal(findBotanical(list, "gotu kola")?.slug, "centella");
  assert.equal(findBotanical(list, "rosemary"), undefined);
});

test("reads filter options and offers with price per unit and stock", () => {
  assert.deepEqual(parseFilterOptions(plantPage, "form"), ["Dry", "Raw"]);
  assert.deepEqual(parseOffers(plantPage, "http://x"), [
    { supplier: "Juniper & Row", formOrigin: "Dry · France", priceUsd: 30, perGrams: 1000, stockGrams: 1500, url: "http://x/offers/sage--juniper-row" },
  ]);
});
