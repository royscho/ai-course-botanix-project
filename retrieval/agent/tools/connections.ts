import { defineTool } from "eve/tools";
import { z } from "zod";
import { connectionsText } from "../../src/format.ts";
import { remember, tools } from "../lib/graph.ts";

const types = [
  "runs", "project_for", "project_delivers", "supplies", "only_supplier_of", "buys", "grows_into", "form_of",
  "works_for", "emailed", "mentions", "answers", "about", "involves", "reported_by", "has_reference",
] as const;

export default defineTool({
  description:
    "Lists everything connected to these things, in both directions, one per line: who runs, supplies or buys what, amounts, dates, how certain it is, and the emails that prove it. Also lists facts that contradict each other.",
  inputSchema: z.object({
    ids: z.array(z.string()).min(1).max(5).describe("IDs from find or from another result."),
    type: z.enum(types).optional().describe("Only for things with more than 30 connections: show this kind. Smaller lists always come whole, so leave it out at first."),
  }),
  execute: (input) => remember(connectionsText(tools, input)),
});
