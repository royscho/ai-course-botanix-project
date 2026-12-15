import { defineTool } from "eve/tools";
import { z } from "zod";
import { cheapestCombination } from "../lib/cheapest.js";

export default defineTool({
  description:
    "Compute the cheapest way to buy an exact quantity from catalog offers, using the catalog's quote rule (100 g steps; each extra 100 g takes 1% off that supplier's whole line, up to 5%). Pass only offers that match the request (plant, form, origin). Always use this instead of calculating prices yourself.",
  inputSchema: z.object({
    requestedGrams: z.number().int().positive().describe("Total quantity requested, in grams (multiple of 100)."),
    offers: z.array(z.object({
      supplier: z.string(),
      priceUsd: z.number().positive().describe("Listed price in USD for perGrams."),
      perGrams: z.number().int().positive().describe("Grams the listed price covers, e.g. 100, 500 or 1000."),
      stockGrams: z.number().int().nonnegative(),
    })).min(1),
  }),
  async execute(input) {
    return cheapestCombination(input);
  },
});
