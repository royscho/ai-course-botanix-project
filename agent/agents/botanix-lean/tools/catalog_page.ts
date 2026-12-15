import { defineTool } from "eve/tools";
import { z } from "zod";
import { htmlToText } from "../lib/page-text.js";

const CATALOG = "http://127.0.0.1:4173";

export default defineTool({
  description:
    "Read one page of the Field & Petal catalog as plain text. Pass a path such as / or /botanicals/<slug>, optionally with the page's filter query (e.g. ?form=Dry&origin=France).",
  inputSchema: z.object({
    path: z.string().startsWith("/").describe("Catalog path, e.g. /botanicals/sage?form=Dry"),
  }),
  async execute({ path }) {
    const url = new URL(path, CATALOG);
    if (url.origin !== CATALOG) return { url: url.href, error: "Only catalog pages can be read." };
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { url: url.href, status: response.status, text: htmlToText(await response.text()) };
  },
});
