import { defineTool } from "eve/tools";
import { z } from "zod";
import { remember, tools } from "../lib/graph.ts";

const types = [
  "runs", "project_for", "project_delivers", "supplies", "only_supplier_of", "buys", "grows_into", "form_of",
  "works_for", "emailed", "mentions", "answers", "about", "involves", "reported_by", "has_reference",
] as const;

export default defineTool({
  description:
    "Lists everything connected to one thing, in both directions: who runs, supplies or buys what, amounts, dates, how certain it is, and the emails that prove it. Also lists facts that contradict each other.",
  inputSchema: z.object({
    id: z.string().describe("An ID from find or from another result."),
    type: z.enum(types).optional().describe("Only this kind of connection."),
    limit: z.number().int().positive().max(100).optional().describe("Default 30. total and byType always cover everything; if shown is smaller, ask for one type."),
  }),
  execute: (input) => remember(tools.connections(input)),
});
