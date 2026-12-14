import { defineTool } from "eve/tools";
import { z } from "zod";

// Reads the Field & Petal catalog over HTTP, the same pages a person sees,
// and returns only the offers as short JSON. The browser remains the fallback.
const SITE = process.env.CATALOG_URL ?? "http://127.0.0.1:4173";

type Offer = {
  supplier: string;
  form: string;
  origin: string;
  price_usd: number;
  per_grams: number;
  usd_per_kg: number;
  stock_grams: number;
  page: string;
};

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();

const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, " ").trim();

async function page(path: string) {
  const response = await fetch(new URL(path, SITE), { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}`);
  return response.text();
}

async function findPlant(query: string) {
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

function parseOffers(html: string): Offer[] {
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

export default defineTool({
  description:
    "Get every Field & Petal catalog offer for one plant, optionally filtered by form and origin, as short JSON: supplier, form, origin, price per quote unit, price per kg, stock in grams, and the offer page. Also returns the catalog's quote rules (volume discounts) word for word.",
  inputSchema: z.object({
    plant: z.string().describe("Plant name as the user wrote it, e.g. 'centella', 'gotu kola', 'holy basil'."),
    form: z.string().optional().describe("Raw or Dry. Omit for any form."),
    origin: z.string().optional().describe("Country of origin, e.g. 'France'. Omit for any origin."),
  }),
  async execute({ plant, form, origin }) {
    try {
      const { plant: found, plants } = await findPlant(plant);
      if (!found) {
        return {
          error: "unknown_plant",
          hint: "Use one of these catalog plants, or open the catalog with the browser.",
          plants: plants.map((p) => `${p.name} (${p.botanical})`),
        };
      }
      const html = await page(`/botanicals/${found.id}`);
      const all = parseOffers(html);
      const offers = all.filter(
        (o) =>
          (!form || norm(o.form) === norm(form)) && (!origin || norm(o.origin) === norm(origin)),
      );
      const quoteRules = decode(html.match(/<p class="quote-terms">([\s\S]*?)<\/p>/)?.[1] ?? "");
      const params = new URLSearchParams();
      if (form && offers[0]) params.set("form", offers[0].form);
      if (origin && offers[0]) params.set("origin", offers[0].origin);
      const query = params.size ? `?${params}` : "";
      return {
        plant: found.name,
        page: `${SITE}/botanicals/${found.id}${query}`,
        quote_rules: quoteRules,
        offers: offers.map((o) => ({ ...o, page: `${SITE}${o.page}` })),
        total_stock_grams: offers.reduce((sum, o) => sum + o.stock_grams, 0),
        ...(offers.length
          ? {}
          : {
              status: "no_match",
              available_forms: [...new Set(all.map((o) => o.form))],
              available_origins: [...new Set(all.map((o) => o.origin))],
            }),
      };
    } catch (error) {
      return {
        error: "catalog_unreachable",
        hint: "Open the catalog with the browser tools instead.",
        detail: String(error instanceof Error ? error.message : error),
      };
    }
  },
});
