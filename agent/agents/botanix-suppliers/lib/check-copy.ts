import type { Discount, Offer } from "./cheapest.js";

const price = /\$\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)?\s*(kg|g)\b/i;
const weight = /(\d+(?:\.\d+)?)\s*(kg|g)\b/gi;

/** Compares the offers the model copied with the page text. Returns the problems, empty when the copy is right. */
export function checkCopy(page: string, offers: Offer[], discount: Discount): string[] {
  const lines = page.split("\n");
  const offerLines = lines.filter((line) => price.test(line));
  const problems: string[] = [];

  for (const offer of offers) {
    const line = offerLines.find((candidate) => has(candidate, offer.supplier));
    if (!line) {
      problems.push(`${offer.supplier} is not on the page.`);
      continue;
    }
    const [, amount, per, unit] = line.match(price)!;
    if (Number(amount) !== offer.priceUsd || grams(per ?? "1", unit) !== offer.perGrams) {
      problems.push(`${offer.supplier}: the price is "${line.match(price)![0]}", not $${offer.priceUsd} / ${offer.perGrams} g.`);
    }
    const weights = [...line.matchAll(weight)].map(([, value, unit]) => grams(value, unit));
    if (!weights.includes(offer.stockGrams)) problems.push(`${offer.supplier}: stock ${offer.stockGrams} g is not on the page.`);
    if (!has(line, offer.form)) problems.push(`${offer.supplier}: form "${offer.form}" is not on the page.`);
    if (!has(line, offer.origin)) problems.push(`${offer.supplier}: origin "${offer.origin}" is not on the page.`);
  }
  for (const line of offerLines) {
    if (!offers.some((offer) => has(line, offer.supplier))) problems.push(`${line} was not copied.`);
  }

  const { stepGrams, percentPerStep, maxPercent } = discount;
  if (!lines.some((line) => [`${stepGrams} g`, `${percentPerStep}%`, `${maxPercent}%`].every((part) => line.includes(part)))) {
    problems.push(`The discount rule (${stepGrams} g steps, ${percentPerStep}% each, up to ${maxPercent}%) is not on the page.`);
  }
  return problems;
}

function grams(value: string, unit: string) {
  return Math.round(Number(value) * (unit.toLowerCase() === "kg" ? 1000 : 1));
}

function has(line: string, value: string) {
  return line.toLowerCase().includes(value.trim().toLowerCase());
}
