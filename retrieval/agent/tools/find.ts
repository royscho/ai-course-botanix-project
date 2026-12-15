import { defineTool } from "eve/tools";
import { z } from "zod";
import { tools } from "../lib/graph.ts";

export default defineTool({
  description: "Finds people, organizations, products, projects and booking references by part of their name. Returns the IDs the other tools need, at most 20, closest name first. Add a second word, such as the customer, when too many match.",
  inputSchema: z.object({ name: z.string().min(1) }),
  execute: (input) => tools.find(input),
});
