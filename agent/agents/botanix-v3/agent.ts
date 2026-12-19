import { defineAgent } from "eve";
import { readModelConfig } from "../../model-config.mjs";
import { createModelSelection } from "../../model.mjs";

// Default effort is low: in the effort x step-limit test (benchmark/DECISIONS.md) low was
// as accurate as medium and high. AGENT_REASONING overrides it for benchmarking.
const reasoning = process.env.AGENT_REASONING ?? "low";

export default defineAgent({
  // Catalog only: bash and web_fetch could reach other sites.
  defaultTools: false,
  ...createModelSelection(readModelConfig()),
  reasoning: reasoning as "low",
});
