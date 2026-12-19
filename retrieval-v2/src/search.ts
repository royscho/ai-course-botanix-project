import { displayPerson, type Dataset, type Email } from "./emails.ts";
import { tokens } from "./text.ts";

export type Hit = { email: Email; score: number; matched: string[] };

/** BM25 over the original messages. It finds what the readings missed, because it never looks at them. */
export class TextIndex {
  #docs: { email: Email; counts: Map<string, number>; length: number }[];
  #documentCount = new Map<string, number>();
  #average: number;

  constructor(dataset: Dataset) {
    this.#docs = dataset.emails.map((email) => {
      const words = tokens([email.subject, email.body, displayPerson(email.sender), ...email.to.map(displayPerson)].join(" "));
      const counts = new Map<string, number>();
      for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
      return { email, counts, length: words.length };
    });
    for (const { counts } of this.#docs) for (const word of counts.keys()) this.#documentCount.set(word, (this.#documentCount.get(word) ?? 0) + 1);
    this.#average = this.#docs.reduce((sum, { length }) => sum + length, 0) / Math.max(1, this.#docs.length);
  }

  search(query: string, keep: (email: Email) => boolean = () => true): { hits: Hit[]; unknownWords: string[] } {
    const words = [...new Set(tokens(query))];
    const hits = this.#docs.filter(({ email }) => keep(email)).map(({ email, counts, length }) => {
      let score = 0;
      const matched: string[] = [];
      for (const word of words) {
        const count = counts.get(word);
        if (!count) continue;
        const having = this.#documentCount.get(word)!;
        matched.push(word);
        score += Math.log(1 + (this.#docs.length - having + 0.5) / (having + 0.5)) * ((count * 2.2) / (count + 1.2 * (0.25 + (0.75 * length) / this.#average)));
      }
      return { email, score, matched };
    });
    return {
      hits: hits.filter(({ score }) => score > 0).sort((a, b) => b.score - a.score || (a.email.id < b.email.id ? -1 : 1)),
      unknownWords: words.filter((word) => !this.#documentCount.has(word)),
    };
  }
}
