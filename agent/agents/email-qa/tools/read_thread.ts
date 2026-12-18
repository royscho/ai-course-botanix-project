import { defineTool } from "eve/tools";
import { z } from "zod";
import { formatMessage } from "../lib/emails.js";
import { store } from "../lib/store.js";

export default defineTool({
  description: "Read every message of one email thread in order, to see replies and how a conversation ended.",
  inputSchema: z.object({ threadId: z.string().describe("e.g. THR-045") }),
  async execute({ threadId }) {
    const thread = store().threads.find((t) => t.thread_id === threadId.trim().toUpperCase());
    if (!thread) return `No thread ${threadId}.`;
    return [`${thread.thread_id} "${thread.subject}"`, ...thread.messages.map(formatMessage)].join("\n");
  },
});
