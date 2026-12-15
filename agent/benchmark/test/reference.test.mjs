import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { loadCatalog } from "../../supplier-site/catalog.mjs";
import { renderPage } from "../../supplier-site/pages.mjs";
import { findCheapest, lineCents } from "../reference.mjs";

const catalog = await loadCatalog();
const questions = JSON.parse(
  await readFile(new URL("../questions.json", import.meta.url), "utf8"),
);
const quoteScript = await readFile(
  new URL("../../supplier-site/public/quote.js", import.meta.url),
  "utf8",
);

const expected = {
  D1: {
    status: "ok",
    totalCents: 2385,
    lines: [
      { supplier: "Juniper & Row", grams: 1500, cents: 1425 },
      { supplier: "Stone Mill Botanicals", grams: 500, cents: 960 },
    ],
  },
  D2: {
    status: "ok",
    totalCents: 588,
    lines: [{ supplier: "Stone Mill Botanicals", grams: 300, cents: 588 }],
  },
  D3: {
    status: "ok",
    totalCents: 2850,
    lines: [{ supplier: "Merewood Herb Supply", grams: 1000, cents: 2850 }],
  },
  D4: { status: "insufficient_stock", availableGrams: 3500 },
  D5: { status: "no_offer" },
  S1: {
    status: "ok",
    totalCents: 776,
    lines: [{ supplier: "Merewood Herb Supply", grams: 400, cents: 776 }],
  },
  S2: {
    status: "ok",
    totalCents: 5415,
    lines: [
      { supplier: "Stone Mill Botanicals", grams: 1500, cents: 2850 },
      { supplier: "Vale Herb Growers", grams: 900, cents: 2565 },
    ],
  },
  S3: {
    status: "ok",
    totalCents: 2280,
    lines: [{ supplier: "Merewood Herb Supply", grams: 800, cents: 2280 }],
  },
  S4: { status: "no_offer" },
  S5: { status: "no_offer" },
  S6: { status: "no_offer" },
};

test("every question has a pinned expected answer", () => {
  assert.deepEqual(questions.map(({ id }) => id), Object.keys(expected));
});

for (const { id, request } of questions) {
  test(`${id} has the expected answer`, () => {
    assert.deepEqual(findCheapest(catalog.offers, request), expected[id]);
  });
}

test("discount grows 1% per extra 100 g and stops at 5%", () => {
  const perKg = offer({ cents: 1000, unit: 1000 });
  const cents = [100, 200, 500, 600, 700].map((g) => lineCents(perKg, g));
  assert.deepEqual(cents, [100, 198, 480, 570, 665]);
});

test("prices quoted per 100 g, 500 g and 1 kg are compared at the same weight", () => {
  const offers = [
    offer({ name: "Small", cents: 300, unit: 100 }),
    offer({ name: "Medium", cents: 1000, unit: 500 }),
    offer({ name: "Large", cents: 2500, unit: 1000 }),
  ];
  const { lines } = findCheapest(offers, { plant: "p", form: "Dry", grams: 300 });
  assert.deepEqual(lines.map(({ supplier }) => supplier), ["Medium"]);
});

test("exactly all the stock is enough; 100 g more is not", () => {
  const offers = [offer({ name: "A", stock: 500 }), offer({ name: "B", cents: 2000, stock: 300 })];
  const request = { plant: "p", form: "Dry" };
  const all = findCheapest(offers, { ...request, grams: 800 });
  assert.deepEqual(all.lines.map(({ grams }) => grams), [500, 300]);
  assert.deepEqual(findCheapest(offers, { ...request, grams: 900 }), {
    status: "insufficient_stock",
    availableGrams: 800,
  });
});

test("a tie between two combinations throws", () => {
  const offers = [offer({ name: "A" }), offer({ name: "B" })];
  assert.throws(
    () => findCheapest(offers, { plant: "p", form: "Dry", grams: 100 }),
    /same price/,
  );
});

test("a quantity that is not a positive multiple of 100 g throws", () => {
  for (const grams of [0, -100, 150, undefined]) {
    assert.throws(
      () => findCheapest([offer({})], { plant: "p", form: "Dry", grams }),
      /100 g/,
    );
  }
});

test("offers match what the site shows", () => {
  for (const plant of catalog.plants) {
    const { html } = renderPage(`/botanicals/${plant.id}`, new URLSearchParams(), catalog);
    const shown = [
      ...html.matchAll(
        /<h3>([^<]+)<\/h3>\s*<p class="muted">(\w+) · ([^<]+)<\/p>[\s\S]*?<p class="price">\$(\d+) \/ ([^<]+)<\/p>\s*<p class="muted">([^<]+) in stock<\/p>/g,
      ),
    ].map(([, name, form, origin, dollars, unit, stock]) => ({
      name: name.replace("&amp;", "&"),
      form,
      origin,
      cents: Number(dollars) * 100,
      unit: unit === "kg" ? 1000 : parseWeight(unit),
      stock: parseWeight(stock),
    }));
    const used = catalog.offers
      .filter((item) => item.plant.id === plant.id)
      .map((item) => ({
        name: item.supplier.name,
        form: item.form,
        origin: item.origin,
        cents: item.cents,
        unit: item.supplier.quoteGrams,
        stock: item.stockGrams,
      }));
    assert.deepEqual(shown, used);
  }
});

test("line prices match the site's own quote script for every offer and weight", () => {
  for (const item of catalog.offers) {
    const site = siteQuote(item);
    for (let grams = 100; grams <= item.stockGrams; grams += 100) {
      assert.equal(lineCents(item, grams), site.add(), `${item.id} at ${grams} g`);
    }
  }
});

function offer({ name = "A", cents = 1000, unit = 1000, stock = 1000 }) {
  return {
    plant: { id: "p" },
    supplier: { name, quoteGrams: unit },
    form: "Dry",
    origin: "France",
    cents,
    stockGrams: stock,
  };
}

function parseWeight(text) {
  const [amount, unit] = text.split(" ");
  return Number(amount) * (unit === "kg" ? 1000 : 1);
}

// Runs the unmodified browser script against a minimal fake page with one offer.
function siteQuote(item) {
  const button = () => ({
    addEventListener(_, handler) {
      this.click = handler;
    },
  });
  const parts = { "[data-add]": button(), "[data-remove]": button(), output: {} };
  const row = {
    dataset: {
      stock: String(item.stockGrams),
      price: String(item.cents),
      unit: String(item.supplier.quoteGrams),
    },
    querySelector: (selector) => parts[selector],
  };
  const total = {};
  vm.runInNewContext(quoteScript, {
    document: { querySelector: () => total, querySelectorAll: () => [row] },
    Intl,
  });
  return {
    add() {
      parts["[data-add]"].click();
      return Math.round(Number(total.value.split("$")[1].replace(",", "")) * 100);
    },
  };
}
