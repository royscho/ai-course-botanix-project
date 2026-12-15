import { defineTool } from "eve/tools";
import { z } from "zod";
import { remember, tools } from "../lib/graph.ts";

export default defineTool({
  description: "Returns the original text of emails, to check the exact words.",
  inputSchema: z.object({ ids: z.array(z.string()).min(1).max(10).describe("Email IDs, e.g. MSG-001.") }),
  execute({ ids }) {
    const result = tools.readEmails({ ids });
    // An ID that does not exist must not count as seen.
    remember(result.emails);
    return result;
  },
});
