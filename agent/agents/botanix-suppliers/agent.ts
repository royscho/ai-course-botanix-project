import { defineAgent } from "eve";
import { readModelConfig } from "../../model-config.mjs";
import { createModelSelection } from "../../model.mjs";
import { overTokenLimit } from "./lib/token-limit.ts";

export default defineAgent({
  build: { externalDependencies: ["agent-browser"] },
  limits: { sessionUsage: overTokenLimit },
  ...createModelSelection(readModelConfig()),
});
