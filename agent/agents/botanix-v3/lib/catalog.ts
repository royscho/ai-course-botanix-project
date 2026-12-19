// Shared catalog reader for get_offers and cheapest_quote.
// Reads the Field & Petal catalog over HTTP, the same pages a person sees,
// and returns only the offers as short JSON. A failed request is retried once.
export const SITE = process.env.CATALOG_URL ?? "http://127.0.0.1:4173";

export type Offer = {
  supplier: string;
  form: string;
  origin: string;
  price_usd: number;
  per_grams: number;
  usd_per_kg: number;
  stock_grams: number;
  page: string;
};

export const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

export const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ").trim();

async function request(path: string) {
  const response = await fetch(new URL(path, SITE), { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}`);
  return response.text();
}

export async function page(path: string) {
  try {
    return await request(path);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 500));
    return request(path);
  }
}

export async function findPlant(query: string) {
  const html = await page("/");
  const plants = [
    ...html.matchAll(
      /<a class="plant-card" href="\/botanicals\/([^"]+)">[\s\S]*?<h3>([\s\S]*?)<\/h3>\s*<i>([\s\S]*?)<\/i>/g,
    ),
  ].map(([, id, name, botanical]) => ({ id, name: decode(name), botanical: decode(botanical) }));
  const q = norm(query);
  const plant = plants.find((p) =>
    [p.id, p.name, p.botanical].some((field) => norm(field).includes(q) || q.includes(norm(field))),
  );
  return { plant, plants };
}

export function parseOffers(html: string): Offer[] {
  const rows = html.split('<li>\n      <a href="/offers/').slice(1);
  return rows.map((row) => {
    const id = row.slice(0, row.indexOf('"'));
    const supplier = decode(row.match(/<h3>([\s\S]*?)<\/h3>/)?.[1] ?? "");
    const [form = "", origin = ""] = decode(row.match(/<p class="muted">([\s\S]*?)<\/p>/)?.[1] ?? "")
      .split("·")
      .map((s) => s.trim());
    const data = row.match(/data-stock="(\d+)" data-price="(\d+)" data-unit="(\d+)"/);
    if (!data) throw new Error(`Could not read the quote data for offer ${id}`);
    const [stock, cents, unit] = data.slice(1).map(Number);
    return {
      supplier,
      form,
      origin,
      price_usd: cents / 100,
      per_grams: unit,
      usd_per_kg: Math.round((cents / 100) * (1000 / unit) * 100) / 100,
      stock_grams: stock,
      page: `/offers/${id}`,
    };
  });
}
