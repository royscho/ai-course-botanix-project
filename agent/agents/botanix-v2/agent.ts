import { defineAgent } from "eve";
import { readModelConfig } from "../../model-config.mjs";
import { createModelSelection } from "../../model.mjs";

// AGENT_REASONING (none | minimal | low | medium | high | xhigh) overrides the
// default effort, so the benchmark can compare levels without code changes.
const reasoning = process.env.AGENT_REASONING;

export default defineAgent({
  build: { externalDependencies: ["agent-browser"] },
  ...createModelSelection(readModelConfig()),
  ...(reasoning ? { reasoning: reasoning as "low" } : {}),
});
