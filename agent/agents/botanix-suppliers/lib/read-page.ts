import { read } from "@agent-browser/eve/tools";
import { pageText } from "./page-text.js";

type Page = { content?: string; status?: number; finalUrl?: string; truncated?: boolean };
type Context = Parameters<NonNullable<typeof read.execute>>[1];

/** Reads a page fresh through the browser's read command. Without url, reads the open tab as it is. */
export async function readPage(url: string | undefined, ctx: Context): Promise<string> {
  const page = (await read.execute!(url ? { url, raw: true } : {}, ctx)) as Page;
  if (page.status !== undefined && page.status >= 400) throw new Error(`${url} answered with status ${page.status}.`);
  if (page.truncated) throw new Error(`${url} is too long to read completely.`);
  if (!page.content?.trim()) throw new Error("The page is empty.");
  return url ? pageText(page.content, page.finalUrl ?? url) : page.content;
}
