import { defineState } from "eve/context";
import emails from "../../data/emails.json" with { type: "json" };
import graph from "../../graph.json" with { type: "json" };
import { parseEmails } from "../../src/emails.ts";
import type { Graph } from "../../src/graph.ts";
import { graphTools } from "../../src/tools.ts";

export const tools = graphTools(graph as unknown as Graph, parseEmails(emails));

/** The emails the tools returned in this conversation. An answer may cite only these. */
export const seen = defineState<string[]>("botanix.seen-emails", () => []);

/** Whether the agent was already asked if the missing part of its answer is the question itself. */
export const questioned = defineState<boolean>("botanix.questioned", () => false);

export function remember<T>(result: T): T {
  // Not JSON for text: it writes a line break as "\\n", which hides an ID at the start of a line.
  const ids = (typeof result === "string" ? result : JSON.stringify(result)).match(/\bMSG-\d+\b/g) ?? [];
  seen.update((known) => [...new Set([...known, ...ids])]);
  return result;
}
