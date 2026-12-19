import { defineTool } from "eve/tools";
import { z } from "zod";
import { SITE, decode, findPlant, norm, page, parseOffers, type Offer } from "../lib/catalog.js";

// Pricing follows the catalog's quote rules: 100 g steps up to each offer's stock;
// each 100 g beyond the first takes 1% off that supplier's whole line, up to 5%;
// each line is rounded to the cent.
const STEP = 100;

function lineCents(offer: Offer, grams: number) {
  const discount = Math.min(5, Math.max(0, grams / STEP - 1));
  return Math.round((offer.price_usd * 100 * grams * (100 - discount)) / (offer.per_grams * 100));
}

function cheapest(offers: Offer[], grams: number) {
  const steps = grams / STEP;
  type Plan = { cost: number; lines: { offer: Offer; grams: number; cents: number }[] };
  let best: Plan[] = Array.from({ length: steps + 1 }, (_, q) => ({
    cost: q === 0 ? 0 : Infinity,
    lines: [],
  }));
  for (const offer of offers) {
    const next = best.map((p) => ({ ...p }));
    const maxSteps = Math.min(steps, Math.floor(offer.stock_grams / STEP));
    for (let q = 0; q <= steps; q++) {
      if (best[q].cost === Infinity) continue;
      for (let k = 1; k <= maxSteps && q + k <= steps; k++) {
        const cents = lineCents(offer, k * STEP);
        if (best[q].cost + cents < next[q + k].cost) {
          next[q + k] = {
            cost: best[q].cost + cents,
            lines: [...best[q].lines, { offer, grams: k * STEP, cents }],
          };
        }
      }
    }
    best = next;
  }
  return best[steps];
}

export default defineTool({
  description:
    "Find the cheapest way to buy an exact quantity of one plant from the Field & Petal catalog, applying the catalog's quote rules (100 g steps, stock limits, per-supplier volume discounts). Reads the offers from the catalog and returns the total, each supplier line with its quantity, price, and offer page, or why the request cannot be filled.",
  inputSchema: z.object({
    plant: z.string().describe("Plant name as the user wrote it, e.g. 'centella', 'holy basil'."),
    grams: z.number().int().positive().describe("Quantity in grams (2 kg = 2000)."),
    form: z.string().optional().describe("Raw or Dry. Omit for any form."),
    origin: z.string().optional().describe("Country of origin, e.g. 'France'. Omit for any origin."),
  }),
  async execute({ plant, grams, form, origin }) {
    if (grams % STEP !== 0) {
      return { error: "invalid_quantity", hint: `The catalog quotes in ${STEP} g steps; ask the user or round to a multiple of ${STEP} g.` };
    }
    try {
      const { plant: found, plants } = await findPlant(plant);
      if (!found) {
        return {
          error: "unknown_plant",
          hint: "Use one of these catalog plants.",
          plants: plants.map((p) => `${p.name} (${p.botanical})`),
        };
      }
      const html = await page(`/botanicals/${found.id}`);
      const all = parseOffers(html);
      const offers = all.filter(
        (o) => (!form || norm(o.form) === norm(form)) && (!origin || norm(o.origin) === norm(origin)),
      );
      const source = `${SITE}/botanicals/${found.id}`;
      if (!offers.length) {
        return {
          status: "no_match",
          plant: found.name,
          // Form and origin pairs that do exist, so the answer never mixes them up.
          available: [...new Set(all.map((o) => `${o.form} from ${o.origin}`))],
          page: source,
        };
      }
      const stock = offers.reduce((sum, o) => sum + o.stock_grams, 0);
      if (stock < grams) {
        return { status: "insufficient_stock", plant: found.name, requested_grams: grams, available_grams: stock, page: source };
      }
      const plan = cheapest(offers, grams);
      return {
        status: "ok",
        plant: found.name,
        total_usd: plan.cost / 100,
        lines: plan.lines.map(({ offer, grams: g, cents }) => ({
          supplier: offer.supplier,
          grams: g,
          price_usd: cents / 100,
          discount_pct: Math.min(5, Math.max(0, g / STEP - 1)),
          page: `${SITE}${offer.page}`,
        })),
        quote_rules: decode(html.match(/<p class="quote-terms">([\s\S]*?)<\/p>/)?.[1] ?? ""),
      };
    } catch (error) {
      return {
        error: "catalog_unreachable",
        hint: "Already retried. Tell the user the catalog cannot be reached right now and to try again later. Give no price or supplier.",
        detail: String(error instanceof Error ? error.message : error),
      };
    }
  },
});
