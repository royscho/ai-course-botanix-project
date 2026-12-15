import { defineTool } from "eve/tools";
import { z } from "zod";
import { eventTypes } from "../../src/event-types.ts";
import { remember, tools } from "../lib/graph.ts";

export default defineTool({
  description: "Lists what happened, oldest first: complaints, deliveries, pickups and changes, with the cause if an email gives one.",
  inputSchema: z.object({
    type: z.enum(eventTypes).optional(),
    complaint: z.boolean().optional().describe("true: only customer complaints."),
    about: z.string().optional().describe("ID of an organization, product, person or reference. A plant includes its seeds and fresh form."),
    limit: z.number().int().positive().max(100).optional().describe("Default 30. Compare total with shown to see if some are missing."),
  }),
  execute: (input) => remember(tools.events(input)),
});
