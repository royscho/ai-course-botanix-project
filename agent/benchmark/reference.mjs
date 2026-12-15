// Expected answers for the benchmark. Only the benchmark and its tests may import
// this file or the catalog; agents must get their data from the site.

const stepGrams = 100;

export function lineCents(offer, grams) {
  const discount = Math.min(5, Math.max(0, grams / stepGrams - 1));
  return Math.round(
    (offer.cents * grams * (100 - discount)) / (offer.supplier.quoteGrams * 100),
  );
}

// Tries every split in 100 g steps, so the result does not depend on a shortcut.
export function findCheapest(offers, { plant, form, origin, grams }) {
  const matches = offers.filter(
    (offer) =>
      offer.plant.id === plant &&
      (!form || offer.form === form) &&
      (!origin || offer.origin === origin),
  );
  if (!matches.length) return { status: "no_offer" };
  if (!(grams > 0) || grams % stepGrams !== 0) {
    throw new Error(`Quantity must be a positive multiple of 100 g; got ${grams}.`);
  }

  const availableGrams = matches.reduce((sum, offer) => sum + offer.stockGrams, 0);
  if (availableGrams < grams) return { status: "insufficient_stock", availableGrams };

  let best = { totalCents: Infinity };
  let tied = false;
  const search = (index, remaining, totalCents, lines) => {
    if (remaining === 0) {
      if (totalCents === best.totalCents) tied = true;
      if (totalCents < best.totalCents) {
        best = { status: "ok", totalCents, lines };
        tied = false;
      }
      return;
    }
    if (index === matches.length) return;
    const offer = matches[index];
    search(index + 1, remaining, totalCents, lines);
    const most = Math.min(remaining, offer.stockGrams);
    for (let taken = stepGrams; taken <= most; taken += stepGrams) {
      const cents = lineCents(offer, taken);
      search(index + 1, remaining - taken, totalCents + cents, [
        ...lines,
        { supplier: offer.supplier.name, grams: taken, cents },
      ]);
    }
  };
  search(0, grams, 0, []);
  if (tied) throw new Error("Two combinations have the same price; choose another question.");
  return best;
}
