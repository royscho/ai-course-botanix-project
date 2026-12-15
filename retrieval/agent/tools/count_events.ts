import { defineTool } from "eve/tools";
import { z } from "zod";
import { eventTypes } from "../../src/event-types.ts";
import { countText } from "../../src/format.ts";
import { remember, tools } from "../lib/graph.ts";

export default defineTool({
  description: "Counts the emails that report events, per type, product or organization, most first, with some of those emails. Use it instead of counting yourself.",
  inputSchema: z.object({
    by: z.enum(["type", "product", "organization"]),
    type: z.enum(eventTypes).optional(),
    complaint: z.boolean().optional().describe("true: only customer complaints."),
    about: z.string().optional().describe("ID of an organization, product, person or reference."),
  }),
  execute: (input) => remember(countText(tools, input)),
});
