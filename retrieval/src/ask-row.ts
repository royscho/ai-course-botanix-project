import type { EveEvalResult } from "eve/evals";
import type { Answer } from "./answer.ts";

export type Row = {
  question: string;
  /** Null when the agent did not submit an answer that passed the checks. */
  answer: Answer | null;
  /** Every tool call in order: the path the agent really took. */
  calls: { name: string; input: unknown; failed: boolean; output?: unknown }[];
  /** Includes the cached tokens. */
  inputTokens: number;
  cachedTokens: number;
  outputTokens: number;
  seconds: number;
  error: string | null;
};

/** Turns one finished eve run into one row. */
export function buildRow(question: string, { result, error, startedAt, completedAt }: EveEvalResult): Row {
  const { toolCalls } = result.derived;
  const submitted = toolCalls.find(({ name, status }) => name === "submit_answer" && status === "completed");
  const usage = (result.sessions?.[0]?.events ?? []).flatMap((event) => (event.type === "usage.recorded" ? [event.data.usage] : []));
  const sum = (name: "inputTokens" | "cacheReadTokens" | "outputTokens") => usage.reduce((total, item) => total + (item[name] ?? 0), 0);
  const failure = error ?? (result.status === "failed" ? (result.error?.message ?? "The run failed.") : null);
  return {
    question,
    answer: (submitted?.output as Answer | undefined) ?? null,
    calls: toolCalls.map(({ name, input, status, output }) => ({ name, input, failed: status !== "completed", output })),
    inputTokens: sum("inputTokens"),
    cachedTokens: sum("cacheReadTokens"),
    outputTokens: sum("outputTokens"),
    seconds: (Date.parse(completedAt) - Date.parse(startedAt)) / 1000,
    error: failure ?? (submitted ? null : "The agent stopped with no checked answer."),
  };
}
