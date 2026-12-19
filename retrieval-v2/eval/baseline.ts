import type { Dataset } from "../src/emails.ts";
import { TextIndex } from "../src/search.ts";

const stop = new Set("a an as at be by do for from how in is of our the to was what who why would".split(" "));
const words = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !stop.has(word)));

/** The word overlap of retrieval/benchmark.py, written again in TypeScript: shared words, rare ones count more. */
export function keywordRank(dataset: Dataset, question: string): string[] {
  const docs = dataset.emails.map((email) => ({ id: email.id, words: words([email.subject, email.body, email.sender.name, email.sender.organization, ...email.to.flatMap(({ name, organization }) => [name, organization])].join(" ")) }));
  const count = (word: string) => docs.filter((doc) => doc.words.has(word)).length;
  const asked = [...words(question)].map((word) => [word, Math.log(1 + docs.length / Math.max(1, count(word)))] as const);
  return docs.map(({ id, words: own }) => ({ id, score: asked.reduce((sum, [word, weight]) => sum + (own.has(word) ? weight : 0), 0) })).filter(({ score }) => score > 0).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).map(({ id }) => id);
}
export const bm25Rank = (dataset: Dataset, question: string) => new TextIndex(dataset).search(question).hits.map(({ email }) => email.id);

export function retrievalScore(found: string[], gold: string[], context: string[]) {
  const set = new Set(found);
  const hit = gold.filter((id) => set.has(id));
  return { sources: set.size, gold: gold.length, found: hit.length, recall: gold.length ? hit.length / gold.length : null, missing: gold.filter((id) => !set.has(id)), extra: [...set].filter((id) => !gold.includes(id) && !context.includes(id)).sort(), ids: [...set].sort() };
}
