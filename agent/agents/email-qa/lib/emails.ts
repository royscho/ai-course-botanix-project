import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export type Message = {
  message_id: string;
  in_reply_to: string | null;
  sent_at: string;
  sender: string;
  to: string[];
  body: string;
};
export type Thread = { thread_id: string; subject: string; messages: Message[] };
export type Hit = Message & { thread_id: string; subject: string; score: number };

const STOPWORDS = new Set(
  "a an and are as at be but by can did do does for from had has have how i in is it its me my of on or our so than that the their them then there they this to us was we were what when which who why will with would you your".split(" "),
);

/** Lowercased word tokens without stopwords; a trailing plural "s" is dropped so "deliveries"/"delivery" still differ but "bags"/"bag" match. */
export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [])
    .filter((t) => !STOPWORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t));
}

export function loadThreads(path = process.env.EMAILS_PATH ?? resolve(process.cwd(), "../retrieval/data/emails.json")): Thread[] {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** Organisation part of an address, e.g. ellis@buyfon.example -> buyfon. */
export const org = (address: string) => address.split("@")[1]?.split(".")[0] ?? address;

/** Text a message is searched by: subject, people, organisations and body. */
const searchText = (t: Thread, m: Message) =>
  [t.subject, m.sender, org(m.sender), ...m.to, ...m.to.map(org), m.body].join(" ");

/** BM25 ranking over single messages (each message is one retrievable unit, so every hit is citable by its id). */
export function createIndex(threads: Thread[]) {
  const docs = threads.flatMap((t) => t.messages.map((m) => ({ t, m, tokens: tokenize(searchText(t, m)) })));
  const df = new Map<string, number>();
  for (const d of docs) for (const tok of new Set(d.tokens)) df.set(tok, (df.get(tok) ?? 0) + 1);
  const avgLen = docs.reduce((s, d) => s + d.tokens.length, 0) / docs.length;
  const k1 = 1.2;
  const b = 0.75;

  return {
    search(query: string, limit = 8): Hit[] {
      const terms = [...new Set(tokenize(query))];
      return docs
        .map((d) => {
          let score = 0;
          for (const term of terms) {
            const tf = d.tokens.filter((x) => x === term).length;
            if (!tf) continue;
            const n = df.get(term) ?? 0;
            const idf = Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
            score += (idf * tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * d.tokens.length) / avgLen));
          }
          return { ...d.m, thread_id: d.t.thread_id, subject: d.t.subject, score: Math.round(score * 100) / 100 };
        })
        .filter((h) => h.score > 0)
        .sort((x, y) => y.score - x.score)
        .slice(0, limit);
    },
  };
}

/** One line per message, the compact form the tools return. */
export const formatMessage = (m: Message) =>
  `[${m.message_id}] ${m.sent_at.slice(0, 16).replace("T", " ")} ${m.sender} -> ${m.to.join(", ")}${m.in_reply_to ? ` (reply to ${m.in_reply_to})` : ""}: ${m.body.replace(/\s+/g, " ")}`;

/** Thread index line: id, first date, subject, who started it, and whether anyone at Botanix has replied. */
export function threadSummary(t: Thread, home = "botanix") {
  const first = t.messages[0];
  const outsideStarter = org(first.sender) !== home;
  const homeReplied = t.messages.slice(1).some((m) => org(m.sender) === home);
  const status = t.messages.length === 1 ? "no reply" : outsideStarter && !homeReplied ? "no reply from us" : `${t.messages.length} messages`;
  return `${t.thread_id} ${first.sent_at.slice(0, 10)} "${t.subject}" from ${first.sender} to ${first.to.join(", ")} (${status})`;
}

/** The sentences of a body that contain the most query words (up to maxChars), joined by " … "; the full text stays in read_thread. */
export function snippet(body: string, query: string, maxChars = 120): string {
  const terms = new Set(tokenize(query));
  const sentences = body.replace(/\s+/g, " ").match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [body];
  const ranked = sentences
    .map((s, i) => ({ s, i, hits: tokenize(s).filter((t) => terms.has(t)).length }))
    .sort((a, b) => b.hits - a.hits || a.i - b.i);
  const picked: typeof ranked = [];
  let length = 0;
  for (const r of ranked) {
    if (picked.length && (r.hits === 0 || length + r.s.length > maxChars)) break;
    picked.push(r);
    length += r.s.length;
  }
  picked.sort((a, b) => a.i - b.i);
  const text = picked.map((p, n) => (n && p.i !== picked[n - 1].i + 1 ? `… ${p.s}` : p.s)).join(" ");
  return `${picked[0].i > 0 ? "… " : ""}${text}${picked.at(-1)!.i < sentences.length - 1 ? " …" : ""}`;
}

const squash = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

/** Same rule as the benchmark checker: the message exists and the quote is word for word in its body. */
export function checkQuote(messages: Map<string, Message>, id: string, quote: string) {
  const message = messages.get(id.trim().toUpperCase());
  if (!message) return { id, ok: false, problem: "no message with this id" };
  const wanted = squash(quote).replace(/^(\.\.\.|…)|(\.\.\.|…)$/g, "").trim();
  if (wanted && squash(message.body).includes(wanted)) return { id, ok: true };
  return { id, ok: false, problem: "quote is not word for word in the message; copy it from this text", text: message.body };
}
