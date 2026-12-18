import { defineTool } from "eve/tools";
import { z } from "zod";
import { threadSummary } from "../lib/emails.js";
import { store } from "../lib/store.js";

export default defineTool({
  description:
    "List email threads, one line each: id, date, subject, who started it and whether Botanix replied. Use it for questions about all emails (counting, most common, who is waiting); optionally only threads whose text contains a word.",
  inputSchema: z.object({ contains: z.string().optional().describe("Only threads mentioning this word, e.g. buyfon") }),
  async execute({ contains }) {
    const word = contains?.toLowerCase();
    const threads = store().threads.filter(
      (t) => !word || JSON.stringify(t).toLowerCase().includes(word),
    );
    return threads.length ? threads.map((t) => threadSummary(t)).join("\n") : "No matching threads.";
  },
});
