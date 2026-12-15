import { defineAgent } from "eve";
import { chatgpt } from "eve/models/openai";

export default defineAgent({
  // Only the files in tools/: no shell, no files, no web.
  defaultTools: false,
  model: chatgpt("gpt-6-luna-fast"),
  reasoning: "high",
  // Counts cached tokens too, and stops an agent that keeps searching.
  limits: { sessionUsage: ({ window }) => window.inputTokens >= 100_000 },
});
