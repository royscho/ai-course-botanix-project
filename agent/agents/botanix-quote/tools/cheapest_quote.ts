import { defineTool } from "eve/tools";
import { z } from "zod";
import { findBotanical, parseFilterOptions, parseIndex, parseOffers } from "../lib/catalog.js";
import { cheapestCombination } from "../lib/cheapest.js";

const CATALOG = "http://127.0.0.1:4173";

async function page(path: string) {
  const response = await fetch(new URL(path, CATALOG), { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Catalog returned ${response.status} for ${path}`);
  return response.text();
}

export default defineTool({
  description:
    "Read the Field & Petal catalog and return the cheapest way to buy an exact quantity of one botanical, with the catalog offers it used as sources.",
  inputSchema: z.object({
    botanical: z.string().describe("Plant as the user wrote it, e.g. centella or lemon balm"),
    grams: z.number().int().positive().describe("Total grams, multiple of 100"),
    form: z.string().optional().describe("Only if the user asked, e.g. Dry"),
    origin: z.string().optional().describe("Only if the user asked, e.g. France"),
  }),
  async execute({ botanical, grams, form, origin }) {
    const list = parseIndex(await page("/"));
    const match = findBotanical(list, botanical);
    if (!match) return { found: false, catalogBotanicals: list.map((b) => b.name) };

    const all = await page(`/botanicals/${match.slug}`);
    const query = new URLSearchParams();
    for (const [name, value] of [["form", form], ["origin", origin]] as const) {
      if (!value) continue;
      const options = parseFilterOptions(all, name);
      const option = options.find((o) => o.toLowerCase() === value.toLowerCase());
      if (!option) {
        return { botanical: match.name, source: `${CATALOG}/botanicals/${match.slug}`, possible: false, reason: `No ${match.name} offers with ${name} ${value}. Catalog ${name}s: ${options.join(", ")}.` };
      }
      query.set(name, option);
    }
    const path = `/botanicals/${match.slug}${query.size ? `?${query}` : ""}`;
    const offers = parseOffers(query.size ? await page(path) : all, CATALOG);
    const source = CATALOG + path;
    if (!offers.length) return { botanical: match.name, source, possible: false, reason: "No matching offers." };

    return {
      botanical: match.name,
      source,
      offers: offers.map((o) => `${o.supplier} (${o.formOrigin}): $${o.priceUsd} / ${o.perGrams} g, ${o.stockGrams} g in stock`),
      result: cheapestCombination({ requestedGrams: grams, offers }),
    };
  },
});
