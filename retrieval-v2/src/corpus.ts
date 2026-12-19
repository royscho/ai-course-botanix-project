import { fileURLToPath } from "node:url";
import type { Corpus } from "./agent.ts";
import { loadDataset, type Dataset } from "./emails.ts";
import { loadKnowledge } from "./extract.ts";
import { Graph } from "./graph.ts";
import { TextIndex } from "./search.ts";

const inProject = (path: string) => fileURLToPath(new URL(path, import.meta.url));
/** The same two levels up from src/ and from dist/src/. */
const root = import.meta.url.includes("/dist/src/") ? "../../" : "../";
export const paths = {
  emails: process.env.RETRIEVAL_EMAILS || inProject(`${root}../retrieval/data/emails.json`),
  extractions: process.env.RETRIEVAL_CACHE || inProject(`${root}data/extractions`),
};

export function buildCorpus(dataset: Dataset, ...folders: string[]): Corpus {
  const knowledge = loadKnowledge(dataset, ...folders);
  return { knowledge, graph: new Graph(dataset, knowledge.extractions), index: new TextIndex(dataset) };
}
export const loadCorpus = () => buildCorpus(loadDataset(paths.emails), paths.extractions);
