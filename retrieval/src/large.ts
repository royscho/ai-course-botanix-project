import { readFile } from "node:fs/promises";
import { parseEmails, type Dataset } from "./emails.ts";
import { loadExtractions, type Extraction } from "./extract.ts";
import { makeUpEmails, type RawThread } from "./made-up.ts";

export type Input = { threads: RawThread[]; dataset: Dataset; extractions: Map<string, Extraction> };

/** The real emails, filled up with made-up ones to the wanted size. Without a size: only the real ones. */
export async function loadInput(size?: number): Promise<Input> {
  const real: RawThread[] = JSON.parse(await readFile(new URL("../data/emails.json", import.meta.url), "utf8"));
  const extractions = await loadExtractions();
  const extra = (size ?? extractions.size) - extractions.size;
  if (extra < 0) throw new Error(`The size must be at least ${extractions.size}, the number of real emails.`);
  const madeUp = extra > 0 ? makeUpEmails(extra) : { threads: [], extractions: new Map<string, Extraction>() };
  const threads = [...real, ...madeUp.threads];
  return { threads, dataset: parseEmails(threads), extractions: new Map([...extractions, ...madeUp.extractions]) };
}
