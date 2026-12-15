import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
import { overTokenLimit } from "../../../../../agents/botanix-suppliers/lib/token-limit.ts";

// Opens the same page forever; only the supplier agent's token limit can stop it.
export default defineAgent({
  limits: { sessionUsage: overTokenLimit },
  model: mockModel(() => ({
    toolCalls: [{ name: "open_page", input: { url: "http://127.0.0.1:4173/" } }],
    usage: { inputTokens: 6_000, outputTokens: 10 },
  })),
});
