// Reference answers for the Task 1 benchmark.
// Reads the catalog directly (allowed for the answer key only; the agent must use the site).
// Pricing follows the site's quote rules (supplier-site/public/quote.js):
//   - quotes in 100 g steps, up to the offer's stock
//   - each 100 g beyond the first takes 1% off that supplier's whole line, max 5%
//   - each line is rounded to the cent; the total is the sum of the lines
// Ties: every cheapest combination is returned (decision 5: any of them is correct).
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { loadCatalog } from "../../../supplier-site/catalog.mjs";

const STEP = 100;
const MAX_TIES = 50;

/** Cost in cents of buying `grams` from one offer, exactly as the site's quote does. */
export function lineCents(offer, grams) {
  if (grams === 0) return 0;
  const discount = Math.min(5, Math.max(0, grams / STEP - 1));
  return Math.round(
    (offer.cents * grams * (100 - discount)) / (offer.supplier.quoteGrams * 100),
  );
}

/**
 * Cheapest way to buy exactly `grams` of a plant, with optional form/origin filters.
 * Returns { status: "ok", totalCents, combinations: [[{offer, grams, cents}]] }
 *      or { status: "no_match" } or { status: "insufficient_stock", availableGrams }.
 */
export function cheapestCombinations(offers, { plant, grams, form, origin }) {
  const matches = offers.filter(
    (o) =>
      o.plant.id === plant &&
      (!form || o.form === form) &&
      (!origin || o.origin === origin),
  );
  if (!matches.length) return { status: "no_match" };
  const available = matches.reduce((sum, o) => sum + o.stockGrams, 0);
  if (available < grams) return { status: "insufficient_stock", availableGrams: available };

  const steps = grams / STEP;
  // best[q] = { cost, plans }: cheapest way to buy q steps with the offers seen so far.
  let best = Array.from({ length: steps + 1 }, (_, q) =>
    q === 0 ? { cost: 0, plans: [[]] } : { cost: Infinity, plans: [] },
  );
  for (const offer of matches) {
    const next = best.map((b) => ({ cost: b.cost, plans: [...b.plans] }));
    const maxSteps = Math.min(steps, Math.floor(offer.stockGrams / STEP));
    for (let q = 0; q <= steps; q++) {
      if (best[q].cost === Infinity) continue;
      for (let k = 1; k <= maxSteps && q + k <= steps; k++) {
        const cents = lineCents(offer, k * STEP);
        const cost = best[q].cost + cents;
        const target = next[q + k];
        const line = { offer, grams: k * STEP, cents };
        if (cost < target.cost) {
          target.cost = cost;
          target.plans = best[q].plans.map((p) => [...p, line]);
        } else if (cost === target.cost && target.plans.length < MAX_TIES) {
          target.plans.push(...best[q].plans.map((p) => [...p, line]));
        }
      }
    }
    best = next;
  }
  const result = best[steps];
  return { status: "ok", totalCents: result.cost, combinations: result.plans.slice(0, MAX_TIES) };
}

/** Plain JSON answer key for one question. */
export function expectedAnswer(offers, query) {
  const r = cheapestCombinations(offers, query);
  if (r.status !== "ok") return r;
  return {
    status: "ok",
    total: r.totalCents / 100,
    combinations: r.combinations.map((plan) =>
      plan.map(({ offer, grams, cents }) => ({
        supplier: offer.supplier.name,
        grams,
        price: cents / 100,
        page: `/offers/${offer.id}`,
      })),
    ),
  };
}

// CLI: node agents/botanix-v3/benchmark/reference.mjs centella 2000 Dry France
//      node agents/botanix-v3/benchmark/reference.mjs --all   (writes expected.json from questions.json)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { offers } = await loadCatalog();
  if (process.argv[2] === "--all") {
    const questions = JSON.parse(await readFile(new URL("questions.json", import.meta.url), "utf8"));
    const expected = Object.fromEntries(questions.map((q) => [
      q.id,
      // Fallback questions run with the catalog unreachable: the right answer is to say so.
      q.set === "fallback" ? { status: "unavailable" } : expectedAnswer(offers, q.query),
    ]));
    await writeFile(new URL("expected.json", import.meta.url), JSON.stringify(expected, null, 2) + "\n");
    for (const [id, a] of Object.entries(expected)) console.log(id, a.status, a.total ?? "");
  } else {
    const [plant, grams, form, origin] = process.argv.slice(2);
    const answer = expectedAnswer(offers, {
      plant,
      grams: Number(grams),
      form: form || undefined,
      origin: origin || undefined,
    });
    console.log(JSON.stringify(answer, null, 2));
  }
}
