import { defineEvalConfig } from "eve/evals";

// Runs are sequential (bench.mjs passes --max-concurrency 1) so token usage and
// timing are not affected by parallel runs sharing the ChatGPT subscription.
export default defineEvalConfig({
  timeoutMs: 15 * 60 * 1000,
});
