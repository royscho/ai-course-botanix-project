import type { TokenUsage } from "eve";

// Counts cached tokens too. A normal question uses about 8K; the step that crosses the limit still finishes.
export const tokenLimit = 40_000;

/** Pauses the agent and asks the user whether to continue. */
export const overTokenLimit = ({ window }: { window: TokenUsage }) => window.inputTokens >= tokenLimit;
