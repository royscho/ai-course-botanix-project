// Reference solver: computes the expected answer for a benchmark question from
// what the supplier site shows a buyer (plant pages and their quote builder).
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { createSupplierServer } from "../supplier-site/server.mjs";

const STEP_GRAMS = 100;
const MAX_TIED_OPTIMA = 20;

/** Line price exactly as the site's quote builder (public/quote.js) computes it. */
export function lineCents(offer, grams) {
  const discount = Math.min(5, Math.max(0, grams / 100 - 1));
  return Math.round(
    (offer.priceCents * grams * (100 - discount)) / (offer.unitGrams * 100),
  );
}

/** Read every offer from the site's plant pages. */
export async function loadOffersFromSite(baseUrl) {
  const home = await getText(new URL("/", baseUrl));
  const plantIds = [
    ...new Set(
      [...home.matchAll(/href="\/botanicals\/([a-z-]+)"/g)].map((m) => m[1]),
    ),
  ];
  if (!plantIds.length) throw new Error(`No botanicals found at ${baseUrl}`);
  const offers = [];
  for (const plantId of plantIds) {
    const html = await getText(new URL(`/botanicals/${plantId}`, baseUrl));
    offers.push(...parsePlantPage(plantId, html));
  }
  return offers;
}

export function parsePlantPage(plantId, html) {
  const plantName = unescapeHtml(
    html.match(/<h1>([^<]+)<\/h1>/)?.[1] ?? plantId,
  );
  const list = html.match(/<ul class="offer-list">([\s\S]*?)<\/ul>/)?.[1];
  if (!list) return [];
  return list
    .split("<li>")
    .slice(1)
    .map((item) => {
      const supplierName = item.match(/<h3>([^<]+)<\/h3>/)?.[1];
      const formOrigin = item.match(/<p class="muted">([^<]+) · ([^<]+)<\/p>/);
      const href = item.match(/href="\/offers\/([^"]+)"/)?.[1];
      const quote = item.match(
        /data-stock="(\d+)" data-price="(\d+)" data-unit="(\d+)"/,
      );
      if (!supplierName || !formOrigin || !href || !quote) {
        throw new Error(`Could not read an offer on /botanicals/${plantId}`);
      }
      return {
        id: href,
        plantId,
        plantName,
        supplierId: href.slice(plantId.length + 2),
        supplierName: unescapeHtml(supplierName),
        form: unescapeHtml(formOrigin[1]),
        origin: unescapeHtml(formOrigin[2]),
        stockGrams: Number(quote[1]),
        priceCents: Number(quote[2]),
        unitGrams: Number(quote[3]),
      };
    });
}

/** Start the supplier site on a free local port, run fn(baseUrl), then stop it. */
export async function withLocalSite(fn) {
  const server = await createSupplierServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

export function matchingOffers(offers, request) {
  return offers.filter(
    (offer) =>
      offer.plantId === request.plant &&
      (!request.form || offer.form === request.form) &&
      (!request.origin || offer.origin === request.origin),
  );
}

/**
 * Cheapest way to buy exactly request.grams (in 100 g steps) from the matching
 * offers. Returns { possible: false, reason } when stock or filters cannot
 * cover the request; otherwise the cheapest allocation plus any tied optima.
 */
export function solve(offers, request) {
  const { grams } = request;
  if (!Number.isInteger(grams) || grams <= 0 || grams % STEP_GRAMS) {
    throw new Error(`Request grams must be a positive multiple of 100: ${grams}`);
  }
  const candidates = matchingOffers(offers, request);
  if (!candidates.length) {
    return { possible: false, reason: "no matching offers" };
  }
  const stock = candidates.reduce((sum, offer) => sum + offer.stockGrams, 0);
  if (stock < grams) {
    return {
      possible: false,
      reason: `matching stock is ${stock} g, below the requested ${grams} g`,
    };
  }

  // best[g] = cheapest ways to buy g grams from the offers considered so far.
  const units = grams / STEP_GRAMS;
  let best = new Array(units + 1).fill(null);
  best[0] = { cents: 0, ways: [[]] };
  for (const offer of candidates) {
    const next = new Array(units + 1).fill(null);
    for (let have = 0; have <= units; have += 1) {
      if (!best[have]) continue;
      const maxTake = Math.min(offer.stockGrams / STEP_GRAMS, units - have);
      for (let take = 0; take <= maxTake; take += 1) {
        const taken = take * STEP_GRAMS;
        const cents = best[have].cents + (take ? lineCents(offer, taken) : 0);
        const ways = best[have].ways.map((way) =>
          take ? [...way, { offer, grams: taken }] : way,
        );
        const slot = next[have + take];
        if (!slot || cents < slot.cents) next[have + take] = { cents, ways };
        else if (cents === slot.cents)
          slot.ways = [...slot.ways, ...ways].slice(0, MAX_TIED_OPTIMA);
      }
    }
    best = next;
  }

  const optima = best[units].ways.map((way) => toAllocation(way));
  return {
    possible: true,
    totalCents: best[units].cents,
    lines: optima[0],
    tiedOptima: optima.slice(1),
  };
}

function toAllocation(way) {
  return way
    .map(({ offer, grams }) => ({
      supplierId: offer.supplierId,
      supplierName: offer.supplierName,
      grams,
      cents: lineCents(offer, grams),
      offerId: offer.id,
    }))
    .sort((a, b) => a.supplierName.localeCompare(b.supplierName));
}

export function formatExpected(expected) {
  if (!expected.possible) return `not possible (${expected.reason})`;
  const lines = expected.lines
    .map((line) => `${line.supplierName} ${formatGrams(line.grams)} ${formatUsd(line.cents)}`)
    .join(" + ");
  const ties = expected.tiedOptima.length
    ? ` [${expected.tiedOptima.length} tied optimum(s)]`
    : "";
  return `${formatUsd(expected.totalCents)} = ${lines}${ties}`;
}

export function formatUsd(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function formatGrams(grams) {
  return grams < 1000 ? `${grams} g` : `${grams / 1000} kg`;
}

async function getText(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`GET ${url} returned ${response.status}`);
  return response.text();
}

function unescapeHtml(value) {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&amp;", "&");
}

// `node benchmark/solver.mjs [baseUrl]` prints the expected answer per question.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { loadQuestions } = await import("./questions.mjs");
  const questions = await loadQuestions({ includeHeldOut: true });
  const print = (offers) => {
    for (const question of questions) {
      console.log(
        `${question.id}${question.heldOut ? " (held-out)" : ""}: ${formatExpected(solve(offers, question.request))}`,
      );
    }
  };
  const baseUrl = process.argv[2];
  if (baseUrl) print(await loadOffersFromSite(baseUrl));
  else await withLocalSite(async (url) => print(await loadOffersFromSite(url)));
}
