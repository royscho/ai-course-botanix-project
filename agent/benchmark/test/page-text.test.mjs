import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToText } from "../../agents/botanix-lean/lib/page-text.ts";

const offerHtml = `<!doctype html><html><head><title>Gotu kola | Field &amp; Petal</title><style>.x{}</style></head>
<body><nav><a href="/">Field &amp; Petal</a></nav>
<h2>Supplier offers</h2>
<ul class="offer-list"><li>
  <a href="/offers/centella--juniper-row" class="offer-row">
    <div><h3>Juniper &amp; Row</h3><p class="muted">Dry · France</p></div>
    <div><p class="price">$10 / kg</p><p class="muted">1.5 kg in stock</p></div>
    <span class="arrow" aria-hidden="true">↗</span>
  </a>
  <div class="quote-line"><div class="quote-buttons">
    <button type="button">−100 g</button><button type="button">+100 g</button></div>
    <output>0 g · $0.00</output></div>
</li></ul>
<script>console.log("x")</script></body></html>`;

test("keeps offer facts and link targets on compact lines", () => {
  const text = htmlToText(offerHtml);
  assert.match(text, /Juniper & Row/);
  assert.match(text, /Dry · France/);
  assert.match(text, /\$10 \/ kg/);
  assert.match(text, /1\.5 kg in stock/);
  assert.match(text, /\(\/offers\/centella--juniper-row\)/);
});

test("drops scripts, styles, quote buttons and outputs", () => {
  const text = htmlToText(offerHtml);
  assert.doesNotMatch(text, /console\.log|\.x\{|\+100 g|0 g · \$0\.00|↗/);
  assert.doesNotMatch(text, /\n\s*\n/);
});
