export type Offer = {
  supplier: string;
  form: string;
  origin: string;
  priceUsd: number;
  perGrams: number;
  stockGrams: number;
};
export type Order = { form: string | null; origin: string | null; grams: number };
export type Discount = { stepGrams: number; percentPerStep: number; maxPercent: number };
type Line = { supplier: string; grams: number; usd: number };
export type Result =
  | { status: "ok"; totalUsd: number; lines: Line[] }
  | { status: "insufficient_stock"; availableGrams: number }
  | { status: "no_offer" };

/** Finds the cheapest way to split an order between the offers copied from the site. */
export function cheapestSplit(offers: Offer[], order: Order, discount: Discount): Result {
  const { stepGrams } = discount;
  const steps = order.grams / stepGrams;
  if (!Number.isInteger(steps) || steps < 1) {
    throw new Error(`The site sells in steps of ${stepGrams} g; ${order.grams} g is not possible.`);
  }
  const matches = offers.filter(
    ({ form, origin }) => isSame(form, order.form) && isSame(origin, order.origin),
  );
  if (matches.length === 0) return { status: "no_offer" };
  const availableGrams = matches.reduce((sum, { stockGrams }) => sum + stockGrams, 0);

  // best[n] is the cheapest way to buy n steps from the offers handled so far.
  let best: ({ cents: number; lines: Line[] } | undefined)[] = [{ cents: 0, lines: [] }];
  for (const offer of matches) {
    const next = [...best];
    const most = Math.floor(offer.stockGrams / stepGrams);
    for (let bought = 0; bought < steps; bought += 1) {
      const before = best[bought];
      if (!before) continue;
      for (let taken = 1; taken <= Math.min(most, steps - bought); taken += 1) {
        const line = lineCents(offer, taken, discount);
        const cents = before.cents + line;
        if (cents >= (next[bought + taken]?.cents ?? Infinity)) continue;
        next[bought + taken] = {
          cents,
          lines: [...before.lines, { supplier: offer.supplier, grams: taken * stepGrams, usd: line / 100 }],
        };
      }
    }
    best = next;
  }
  const cheapest = best[steps];
  if (!cheapest) return { status: "insufficient_stock", availableGrams };
  return { status: "ok", totalUsd: cheapest.cents / 100, lines: cheapest.lines };
}

// The first step is full price; every further step takes another percentage off the whole line.
function lineCents({ priceUsd, perGrams }: Offer, steps: number, discount: Discount) {
  const percent = Math.min(discount.maxPercent, (steps - 1) * discount.percentPerStep);
  const grams = steps * discount.stepGrams;
  return Math.round((Math.round(priceUsd * 100) * grams * (100 - percent)) / (perGrams * 100));
}

function isSame(value: string, wanted: string | null) {
  return wanted === null || value.trim().toLowerCase() === wanted.trim().toLowerCase();
}
