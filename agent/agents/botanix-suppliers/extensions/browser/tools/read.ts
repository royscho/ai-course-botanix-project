import { defineTool } from "eve/tools";
import { z } from "zod";
import { readPage } from "../../../lib/read-page.js";

// Same browser command as the original tool, but the model gets only the text, with its links.
export default defineTool({
  description:
    "Read a page fresh from the site, as short text with links: [text](path). Omit url to read the tab that browser__open opened, for pages that need JavaScript.",
  inputSchema: z.object({ url: z.string().optional().describe("Full address of the page.") }),
  execute: ({ url }, ctx) => readPage(url, ctx),
});
