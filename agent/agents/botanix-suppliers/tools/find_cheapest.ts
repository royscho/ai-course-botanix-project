import { defineTool } from "eve/tools";
import { z } from "zod";
import { cheapestSplit } from "../lib/cheapest.js";
import { checkCopy } from "../lib/check-copy.js";
import { readPage } from "../lib/read-page.js";

export default defineTool({
  description:
    "Calculates the cheapest way to buy an amount of one plant, split between suppliers where that is cheaper. Use it for every price. Copy all offers for the plant from its page exactly as printed, including ones that do not match the order; the tool filters, converts units and applies the discount.",
  inputSchema: z.object({
    pageUrl: z.string().describe("Full address of the plant page the offers were copied from. The tool reads it again to check the copy."),
    offers: z.array(
      z.object({
        supplier: z.string(),
        form: z.string(),
        origin: z.string(),
        priceUsd: z.number().positive().describe("Printed price, e.g. 10 for $10 / 500 g."),
        perGrams: z.number().positive().describe("Weight that price is for, in grams, e.g. 500 for $10 / 500 g."),
        stockGrams: z.number().nonnegative(),
      }),
    ),
    order: z.object({
      form: z.string().nullable().describe("null if the user did not ask for one."),
      origin: z.string().nullable().describe("null if the user did not ask for one."),
      grams: z.number().positive(),
    }),
    discount: z
      .object({
        stepGrams: z.number().positive(),
        percentPerStep: z.number().nonnegative(),
        maxPercent: z.number().min(0).max(100),
      })
      .describe(
        "The rule printed on the page: the first step is full price, each further step takes percentPerStep off the supplier's whole line, up to maxPercent. If the page describes another kind of rule, do not use this tool; tell the user.",
      ),
  }),
  async execute({ pageUrl, offers, order, discount }, ctx) {
    // The model copies the page; code checks the copy against the page before trusting it.
    const problems = checkCopy(await readPage(pageUrl, ctx), offers, discount);
    if (problems.length > 0) {
      throw new Error(`The offers do not match ${pageUrl}. Read the page again and fix:\n${problems.join("\n")}`);
    }
    return { ...cheapestSplit(offers, order, discount), checkedAgainst: pageUrl };
  },
});
