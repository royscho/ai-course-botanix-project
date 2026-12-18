import { createIndex, loadThreads, type Message, type Thread } from "./emails.js";

let cache: { threads: Thread[]; messages: Map<string, Message>; index: ReturnType<typeof createIndex> } | undefined;

/** Emails, messages by id and their search index, loaded once per server. */
export function store() {
  if (!cache) {
    const threads = loadThreads();
    const messages = new Map(threads.flatMap((t) => t.messages.map((m) => [m.message_id, m] as const)));
    cache = { threads, messages, index: createIndex(threads) };
  }
  return cache;
}
