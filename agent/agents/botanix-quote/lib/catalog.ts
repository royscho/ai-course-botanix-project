import type { Offer } from "./cheapest.js";

export type Botanical = { slug: string; name: string; latin: string };
export type CatalogOffer = Offer & { formOrigin: string; url: string };

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");

/** Botanicals linked from the catalog index: /botanicals/<slug> links with their name and Latin name. */
export function parseIndex(html: string): Botanical[] {
  const out: Botanical[] = [];
  for (const m of html.matchAll(/<a[^>]+href="\/botanicals\/([a-z-]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const texts = [...m[2].matchAll(/>([^<>]+)</g)].map((t) => decode(t[1])).filter(Boolean);
    out.push({ slug: m[1], name: texts[0] ?? m[1], latin: texts[1] ?? "" });
  }
  return out;
}

/** Edit distance, used to tolerate typos such as "lemmon balm". */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return d[b.length];
}

/** Match a requested plant to one catalog botanical by slug, common name or Latin name. */
export function findBotanical(list: Botanical[], query: string): Botanical | undefined {
  const q = norm(query);
  let best: { b: Botanical; score: number } | undefined;
  for (const b of list) {
    for (const key of [b.slug, b.name, b.latin].map(norm).filter(Boolean)) {
      const score = key === q ? 0 : key.includes(q) || q.includes(key) ? 1 : distance(q, key);
      if (!best || score < best.score) best = { b, score };
    }
  }
  return best && best.score <= 2 ? best.b : undefined;
}

/** Options of a filter <select name="form|origin"> on a botanical page. */
export function parseFilterOptions(html: string, name: "form" | "origin"): string[] {
  const select = html.match(new RegExp(`<select name="${name}">([\\s\\S]*?)</select>`))?.[1] ?? "";
  return [...select.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((m) => decode(m[1])).filter((v) => v && v !== "Any");
}

/** Offers listed on a botanical page; price and stock come from the quote-line data attributes (cents and grams). */
export function parseOffers(html: string, origin: string): CatalogOffer[] {
  const out: CatalogOffer[] = [];
  for (const li of html.split("<li>").slice(1)) {
    const href = li.match(/href="(\/offers\/[^"]+)"/)?.[1];
    const supplier = li.match(/<h3>([^<]+)<\/h3>/)?.[1];
    const data = li.match(/data-stock="(\d+)" data-price="(\d+)" data-unit="(\d+)"/);
    if (!href || !supplier || !data) continue;
    out.push({
      supplier: decode(supplier),
      formOrigin: decode(li.match(/<p class="muted">([^<]+)<\/p>/)?.[1] ?? ""),
      priceUsd: Number(data[2]) / 100,
      perGrams: Number(data[3]),
      stockGrams: Number(data[1]),
      url: origin + href,
    });
  }
  return out;
}
