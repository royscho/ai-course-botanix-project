import { defineTool } from "eve/tools";
import { z } from "zod";
import { snippet } from "../lib/emails.js";
import { store } from "../lib/store.js";

export default defineTool({
  description:
    "Keyword search over every email message. Returns the best-matching messages: id, thread, date, sender and a short snippet. Read the thread for full text. Search again with other words (names, products, booking numbers) to follow a lead.",
  inputSchema: z.object({
    query: z.string().describe("Keywords, e.g. sage Alder House delivery"),
    limit: z.number().int().min(1).max(20).optional().describe("Default 8"),
  }),
  async execute({ query, limit }) {
    const hits = store().index.search(query, limit ?? 8);
    if (!hits.length) return "No matching emails.";
    return hits
      .map((h) => `[${h.message_id}] ${h.thread_id} "${h.subject}" ${h.sent_at.slice(0, 10)} ${h.sender}: ${snippet(h.body, query)}`)
      .join("\n");
  },
});
