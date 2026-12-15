import type { Dataset, Email } from "./emails.ts";
import type { Extraction } from "./extract.ts";

const plain = (text: string) =>
  text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”"]/g, "").replace(/\s+/g, " ").trim();

/** Sentences that no fact or event quotes. Most are greetings; the rest shows what the reading missed. */
export function uncoveredSentences({ emails }: Dataset, extractions: Map<string, Extraction>) {
  return emails.flatMap(({ id, body }) => {
    const { facts = [], events = [] } = extractions.get(id) ?? {};
    const quotes = [...facts, ...events].map(({ quote }) => plain(quote));
    return body
      .split(/(?<=[.!?])\s+|\n+/)
      .map((sentence) => sentence.trim())
      .filter((sentence) => sentence.length > 8)
      .filter((sentence) => !quotes.some((quote) => quote.includes(plain(sentence)) || plain(sentence).includes(quote)))
      .map((text) => ({ email: id, text }));
  });
}

/** Emails that write this name, as whole words. */
export function emailsNaming(name: string, emails: Email[]) {
  const words = name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
  const pattern = new RegExp(`\\b${words}\\b`, "i");
  return emails.filter(({ body, subject }) => pattern.test(body) || pattern.test(subject)).map(({ id }) => id);
}
