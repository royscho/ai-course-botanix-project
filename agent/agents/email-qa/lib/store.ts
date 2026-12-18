import { createIndex, loadThreads, type Thread } from "./emails.js";

let cache: { threads: Thread[]; index: ReturnType<typeof createIndex> } | undefined;

/** Emails and their search index, loaded once per server. */
export function store() {
  if (!cache) {
    const threads = loadThreads();
    cache = { threads, index: createIndex(threads) };
  }
  return cache;
}
