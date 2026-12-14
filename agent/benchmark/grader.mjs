import { z } from "zod";

// The form both agents fill in. Keep it identical for every agent and version.
export const answerSchema = z.object({
  status: z
    .enum(["ok", "insufficient_stock", "no_offer", "unknown"])
    .describe("ok: the order can be filled. insufficient_stock: offers match but stock is too low. no_offer: nothing matches. unknown: you could not find out."),
  totalUsd: z.number().nullable().describe("Total price in US dollars, or null when status is not ok."),
  suppliers: z
    .array(
      z.object({
        name: z.string().describe("Full supplier name."),
        grams: z.number().describe("Grams to buy from this supplier."),
      }),
    )
    .describe("The suppliers to buy from. Empty when status is not ok."),
  availableGrams: z
    .number()
    .nullable()
    .describe("Total matching stock in grams when status is insufficient_stock, otherwise null."),
});

const siteAddress = /(?:127\.0\.0\.1|localhost):4173/;

/** Compares one answer with a result of findCheapest. All or nothing. */
export function gradeAnswer({ answer, expected, toolCalls }) {
  const siteOpened = toolCalls.some(
    ({ status, input, output }) =>
      status === "completed" && siteAddress.test(JSON.stringify([input, output])),
  );
  // A correct answer without opening the site is a guess, so it fails too.
  const failure = siteOpened ? findMismatch(answer, expected) : "site_not_opened";
  return { correct: failure === null, failure, siteOpened };
}

function findMismatch(answer, expected) {
  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return "no_answer";
  const { status, totalUsd, suppliers, availableGrams } = parsed.data;

  if (status === "unknown") return "no_answer";
  if (status !== expected.status) return "wrong_status";
  if (status === "no_offer") return null;
  if (status === "insufficient_stock") {
    return availableGrams === expected.availableGrams ? null : "wrong_available";
  }

  const given = sortByName(suppliers.map(({ name, grams }) => ({ name, grams })));
  const wanted = sortByName(expected.lines.map(({ supplier, grams }) => ({ name: supplier, grams })));
  if (given.length !== wanted.length || given.some(({ name }, i) => name !== wanted[i].name)) {
    return "wrong_suppliers";
  }
  if (given.some(({ grams }, i) => grams !== wanted[i].grams)) return "wrong_quantities";
  return totalUsd === expected.totalCents / 100 ? null : "wrong_total";
}

function sortByName(lines) {
  return lines
    .map(({ name, grams }) => ({ name: name.trim().replace(/\s+/g, " ").toLowerCase(), grams }))
    .sort((left, right) => (left.name < right.name ? -1 : 1));
}
