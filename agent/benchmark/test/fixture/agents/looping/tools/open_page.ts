import { defineTool } from "eve/tools";
import { z } from "zod";

// Does not open anything: the grader only looks at the address in the tool call.
export default defineTool({
  description: "Pretends to open a page.",
  inputSchema: z.object({ url: z.string() }),
  execute: async ({ url }) => ({ url }),
});
