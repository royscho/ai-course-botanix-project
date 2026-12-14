import { read } from "@agent-browser/eve/tools";
import { defineTool } from "eve/tools";
import { z } from "zod";
import { pageText } from "../../../lib/page-text.js";

type Page = { content?: string; status?: number; finalUrl?: string; truncated?: boolean };

// Same browser command as the original tool, but the model gets only the text, with its links.
export default defineTool({
  description:
    "Read a page fresh from the site, as short text with links: [text](path). Omit url to read the tab that browser__open opened, for pages that need JavaScript.",
  inputSchema: z.object({ url: z.string().optional().describe("Full address of the page.") }),
  async execute({ url }, ctx) {
    const page = (await read.execute!(url ? { url, raw: true } : {}, ctx)) as Page;
    if (page.status !== undefined && page.status >= 400) throw new Error(`${url} answered with status ${page.status}.`);
    if (page.truncated) throw new Error(`${url} is too long to read completely.`);
    if (!page.content?.trim()) throw new Error("The page is empty.");
    return url ? pageText(page.content, page.finalUrl ?? url) : page.content;
  },
});
