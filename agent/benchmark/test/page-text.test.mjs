import assert from "node:assert/strict";
import test from "node:test";
import { pageText } from "../../agents/botanix-suppliers/lib/page-text.ts";
import { loadCatalog } from "../../supplier-site/catalog.mjs";
import { renderPage } from "../../supplier-site/pages.mjs";

const site = "http://127.0.0.1:4173";
const catalog = await loadCatalog();
const read = (path) => pageText(renderPage(path, new URLSearchParams(), catalog).html, `${site}${path}`);
const page = (body) => `<!doctype html><html><head><title>T</title><style>p{}</style></head><body>${body}</body></html>`;

test("the home page links to every plant", () => {
  const text = read("/");
  for (const { plant } of catalog.offers) {
    const line = text.split("\n").find((item) => item.includes(`](/botanicals/${plant.id})`));
    assert.ok(line?.includes(plant.name) && line.includes(plant.botanical), plant.id);
  }
});

test("every plant page shows each offer complete on one line, and the discount rule", () => {
  const usd = (cents) => `$${cents / 100}`;
  for (const plant of new Set(catalog.offers.map((offer) => offer.plant.id))) {
    const text = read(`/botanicals/${plant}`);
    assert.match(text, /Each extra 100 g takes another 1% off .* up to 5%/);
    for (const offer of catalog.offers.filter((item) => item.plant.id === plant)) {
      const line = text.split("\n").find((item) => item.includes(offer.supplier.name));
      for (const part of [offer.form, offer.origin, `${usd(offer.cents)} / `, "in stock"]) {
        assert.ok(line.includes(part), `${offer.id}: ${part} missing in ${line}`);
      }
    }
  }
});

test("another layout still reads as one line per offer", () => {
  const text = pageText(
    page("<table><tr><th>Supplier</th><th>Price</th></tr><tr><td>A &amp; B</td><td>$4&nbsp;/ 100 g</td></tr></table>"),
    site,
  );
  assert.equal(text, "Supplier · Price\nA & B · $4 / 100 g");
});

test("keeps buttons, because 'Show more' means something is missing", () => {
  assert.match(pageText(page("<p>Offer list for this plant, page one</p><button>Show more</button>"), site), /Show more/);
});

test("leaves out code, styles and links inside the same page, and keeps other sites' addresses", () => {
  const text = pageText(
    page('<a href="#x">Skip</a><script>let a = "<p>no</p>"</script><p>Enough text to read here</p><a href="https://a.example/b?c=1&amp;d=2">Out</a>'),
    site,
  );
  assert.equal(text, "Skip\nEnough text to read here\n[Out](https://a.example/b?c=1&d=2)");
});

test("a page that only works with JavaScript is an error, never an empty result", () => {
  assert.throws(() => pageText(page('<div id="app"></div><script src="/app.js"></script>'), site), /no readable text/);
  assert.throws(() => pageText("", site), /no readable text/);
});
