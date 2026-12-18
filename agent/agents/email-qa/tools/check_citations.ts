import { defineTool } from "eve/tools";
import { z } from "zod";
import { checkQuote } from "../lib/emails.js";
import { store } from "../lib/store.js";

export default defineTool({
  description:
    "Check EVIDENCE lines before answering: each message id must exist and each quote must be word for word in that message. Failed lines come back with the message text to copy from.",
  inputSchema: z.object({
    evidence: z.array(z.object({ id: z.string().describe("e.g. MSG-041"), quote: z.string() })).min(1),
  }),
  async execute({ evidence }) {
    const { messages } = store();
    const results = evidence.map(({ id, quote }) => checkQuote(messages, id, quote));
    const failed = results.filter((r) => !r.ok);
    return failed.length ? { allOk: false, failed } : { allOk: true };
  },
});
