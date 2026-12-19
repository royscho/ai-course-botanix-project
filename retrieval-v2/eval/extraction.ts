import { readFileSync } from "node:fs";
import type { ThreadExtraction } from "../src/schema.ts";
import { plain } from "../src/text.ts";
import { unitOf } from "../src/units.ts";

type GoldClaim = { message: string; predicate: string; subject: string; object?: string; value?: number; per_unit?: string; date?: string; certainty?: string[] };
type GoldEvent = { message: string; type: string | string[]; complaint?: string; products?: string[]; value?: number; reference?: string; date?: string; clock?: string };

/** Compares a reading of the original emails with labels made by hand. */
export function scoreExtraction(extractions: Map<string, ThreadExtraction>) {
  const gold = JSON.parse(readFileSync(new URL("./suites/extraction-gold.json", import.meta.url), "utf8")) as { claims: GoldClaim[]; events: GoldEvent[] };
  const claims = [...extractions.values()].flatMap((x) => x.claims);
  const events = [...extractions.values()].flatMap((x) => x.events);
  const has = (name: string | undefined, wanted: string | undefined) => !wanted || plain(name ?? "").includes(wanted);
  const missing: string[] = [];
  const wrongFields: string[] = [];
  const used = new Set<string>();

  for (const g of gold.claims) {
    const found = claims.find((c) => c.message_id === g.message && c.predicate === g.predicate && has(c.subject.name, g.subject) && has(c.object?.name, g.object) && (!g.value || c.quantity?.value === g.value));
    if (!found) { missing.push(`${g.message} ${g.predicate}`); continue; }
    used.add(found.id);
    if (g.per_unit && (!found.quantity?.per_unit || unitOf(found.quantity.per_unit).base !== unitOf(g.per_unit).base)) wrongFields.push(`${found.id} rate`);
    if (g.date && found.time?.date !== g.date) wrongFields.push(`${found.id} date ${found.time?.date}`);
    if (g.certainty && !g.certainty.includes(found.certainty)) wrongFields.push(`${found.id} certainty ${found.certainty}`);
  }
  for (const g of gold.events) {
    const types = [g.type].flat();
    const found = events.find((e) => e.message_id === g.message && types.includes(e.type));
    if (!found) { missing.push(`${g.message} ${types.join(" or ")}`); continue; }
    used.add(found.id);
    if (g.complaint && !g.complaint.split("|").includes(found.complaint)) wrongFields.push(`${found.id} complaint ${found.complaint}`);
    const products = found.products.map(({ name }) => plain(name));
    if (g.products && (products.length !== g.products.length || !g.products.every((names) => products.some((p) => names.split("|").includes(p))))) wrongFields.push(`${found.id} products ${products.join("+") || "none"}`);
    if (g.value && found.quantity?.value !== g.value) wrongFields.push(`${found.id} amount ${found.quantity?.value}`);
    if (g.reference && !found.references.includes(g.reference)) wrongFields.push(`${found.id} reference`);
    if (g.date && found.time?.date !== g.date) wrongFields.push(`${found.id} date ${found.time?.date}`);
    if (g.clock && found.time?.clock !== g.clock) wrongFields.push(`${found.id} clock ${found.time?.clock}`);
  }
  const total = gold.claims.length + gold.events.length;
  return {
    labels: total, found: total - missing.length, missing, wrongFields,
    extra: [...claims.map((c) => [c.id, `${c.predicate}: ${c.subject.name} -> ${c.object?.name ?? c.detail ?? c.time?.date}`] as const), ...events.map((e) => [e.id, `${e.type}: ${e.summary}`] as const)].filter(([id]) => !used.has(id)).map(([id, label]) => `${id} ${label}`),
  };
}
