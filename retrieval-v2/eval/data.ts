import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Corpus } from "../src/agent.ts";
import { buildCorpus, paths } from "../src/corpus.ts";
import { parseDataset, type Dataset } from "../src/emails.ts";
import type { Rubric, RoyQuestion } from "./grade.ts";
import { variant, type RawThread } from "./mutate.ts";

export const folder = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
export const readJson = <T>(path: string) => JSON.parse(readFileSync(folder(path), "utf8")) as T;

export const royQuestions = [...readJson<RoyQuestion[]>("eval/suites/roy-main.json"), ...readJson<RoyQuestion[]>("eval/suites/roy-new.json")];
export const assignment = readJson<{ id: string; duplicateOf: string; question: string; gold: string[]; context: string[] }[]>("eval/suites/assignment.json");
const shared = readJson<Omit<Rubric, "question" | "data">[]>("eval/suites/shared-rubric.json").map((rubric): Rubric => ({ ...rubric, data: "original", language: "en", question: royQuestions.find(({ id }) => id === rubric.id)!.question, gold: (royQuestions.find(({ id }) => id === rubric.id) as any).answer }));
export const suites: Record<string, Rubric[]> = { shared, challenge: readJson<Rubric[]>("eval/suites/challenge.json") };

export const datasetOf = (name: string): Dataset => parseDataset(variant(name, JSON.parse(readFileSync(paths.emails, "utf8")) as RawThread[]));
export const variantFolders = (name: string) => (name === "original" ? [paths.extractions] : [folder(`eval/variants/${name}`), paths.extractions]);
const corpora = new Map<string, Corpus>();
export function corpusFor(name: string): Corpus {
  const known = corpora.get(name) ?? buildCorpus(datasetOf(name), ...variantFolders(name));
  corpora.set(name, known);
  return known;
}

/** One hash over everything in src/, so a result can be tied to the code that made it. */
export function codeHash(): string {
  const hash = createHash("sha256");
  for (const file of readdirSync(folder("src")).sort()) hash.update(file).update(readFileSync(folder(`src/${file}`)));
  return hash.digest("hex").slice(0, 16);
}
export const fileHash = (path: string) => createHash("sha256").update(readFileSync(folder(path))).digest("hex").slice(0, 16);
export function commit(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], { cwd: folder("."), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}
