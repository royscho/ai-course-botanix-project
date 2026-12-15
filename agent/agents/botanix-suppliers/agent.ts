import { defineAgent, type AgentReasoningDefinition } from "eve";
import { readModelConfig } from "../../model-config.mjs";
import { createModelSelection } from "../../model.mjs";
import { overTokenLimit } from "./lib/token-limit.ts";

// AGENT_REASONING=low npm run bench ... tries another thinking level without changing the default.
const reasoning = process.env.AGENT_REASONING as AgentReasoningDefinition | undefined;

export default defineAgent({
  build: { externalDependencies: ["agent-browser"] },
  limits: { sessionUsage: overTokenLimit },
  ...createModelSelection(readModelConfig()),
  ...(reasoning && { reasoning }),
});
