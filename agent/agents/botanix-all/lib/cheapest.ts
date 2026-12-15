export type Offer = {
  supplier: string;
  priceUsd: number;
  perGrams: number;
  stockGrams: number;
};

/** Catalog quote rule: 100 g steps; each extra 100 g takes 1% off the whole line, up to 5%. */
export function lineCents(offer: Pick<Offer, "priceUsd" | "perGrams">, grams: number): number {
  const discount = Math.min(5, Math.max(0, grams / 100 - 1));
  return Math.round((offer.priceUsd * 100 * grams * (100 - discount)) / (offer.perGrams * 100));
}

/** Cheapest exact split of requestedGrams across offers, in 100 g steps. */
export function cheapestCombination({ requestedGrams, offers }: { requestedGrams: number; offers: Offer[] }) {
  if (requestedGrams <= 0 || requestedGrams % 100 !== 0) {
    throw new Error("requestedGrams must be a positive multiple of 100 g.");
  }
  const steps = requestedGrams / 100;
  const available = offers.reduce((sum, o) => sum + Math.floor(o.stockGrams / 100) * 100, 0);
  if (available < requestedGrams) {
    return {
      possible: false as const,
      reason: `Only ${available} g in stock across these offers; ${requestedGrams} g requested.`,
    };
  }

  // best[i][s]: cheapest cents using the first i offers for s steps; choice[i][s]: steps taken from offer i-1.
  const best: number[][] = [Array.from({ length: steps + 1 }, (_, s) => (s === 0 ? 0 : Infinity))];
  const choice: number[][] = [];
  offers.forEach((offer, i) => {
    const maxSteps = Math.floor(offer.stockGrams / 100);
    const row = Array<number>(steps + 1).fill(Infinity);
    const picks = Array<number>(steps + 1).fill(0);
    for (let s = 0; s <= steps; s += 1) {
      for (let k = 0; k <= Math.min(maxSteps, s); k += 1) {
        const previous = best[i][s - k];
        if (previous === Infinity) continue;
        const cost = previous + (k ? lineCents(offer, k * 100) : 0);
        if (cost < row[s]) {
          row[s] = cost;
          picks[s] = k;
        }
      }
    }
    best.push(row);
    choice.push(picks);
  });

  const lines: { supplier: string; grams: number; usd: number }[] = [];
  let s = steps;
  for (let i = offers.length - 1; i >= 0; i -= 1) {
    const k = choice[i][s];
    if (k) lines.unshift({ supplier: offers[i].supplier, grams: k * 100, usd: lineCents(offers[i], k * 100) / 100 });
    s -= k;
  }
  return { possible: true as const, totalUsd: best[offers.length][steps] / 100, lines };
}
