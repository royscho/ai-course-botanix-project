import { defineTool } from "eve/tools";
import { z } from "zod";
import { SITE, decode, findPlant, norm, page, parseOffers } from "../lib/catalog.js";

export default defineTool({
  description:
    "Get every Field & Petal catalog offer for one plant, optionally filtered by form and origin, as short JSON: supplier, form, origin, price per quote unit, price per kg, stock in grams, and the offer page. Also returns the catalog's quote rules (volume discounts) word for word.",
  inputSchema: z.object({
    plant: z.string().describe("Plant name as the user wrote it, e.g. 'centella', 'gotu kola', 'holy basil'."),
    form: z.string().optional().describe("Raw or Dry. Omit for any form."),
    origin: z.string().optional().describe("Country of origin, e.g. 'France'. Omit for any origin."),
  }),
  async execute({ plant, form, origin }) {
    try {
      const { plant: found, plants } = await findPlant(plant);
      if (!found) {
        return {
          error: "unknown_plant",
          hint: "Use one of these catalog plants, or tell the user the plant is not in the catalog.",
          plants: plants.map((p) => `${p.name} (${p.botanical})`),
        };
      }
      const html = await page(`/botanicals/${found.id}`);
      const all = parseOffers(html);
      const offers = all.filter(
        (o) =>
          (!form || norm(o.form) === norm(form)) && (!origin || norm(o.origin) === norm(origin)),
      );
      const quoteRules = decode(html.match(/<p class="quote-terms">([\s\S]*?)<\/p>/)?.[1] ?? "");
      const params = new URLSearchParams();
      if (form && offers[0]) params.set("form", offers[0].form);
      if (origin && offers[0]) params.set("origin", offers[0].origin);
      const query = params.size ? `?${params}` : "";
      return {
        plant: found.name,
        page: `${SITE}/botanicals/${found.id}${query}`,
        quote_rules: quoteRules,
        offers: offers.map((o) => ({ ...o, page: `${SITE}${o.page}` })),
        total_stock_grams: offers.reduce((sum, o) => sum + o.stock_grams, 0),
        ...(offers.length
          ? {}
          : {
              status: "no_match",
              // Form and origin pairs that do exist, so the answer never mixes them up.
              available: [...new Set(all.map((o) => `${o.form} from ${o.origin}`))],
            }),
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
