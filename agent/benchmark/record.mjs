import { gradeAnswer } from "./grader.mjs";

/** Turns one finished eval run into one results row. */
export function buildRow({ evalResult, question, expected, run }) {
  const { result } = evalResult;
  const { toolCalls, models, usage } = result.derived;
  const grade = gradeAnswer({ answer: result.data, expected, toolCalls });
  const error = evalResult.error ?? (result.status === "failed" ? (result.error?.message ?? "turn failed") : null);

  return {
    ...run,
    model: models.join(", ") || null,
    question,
    attempt: evalResult.attempt ?? 1,
    startedAt: evalResult.startedAt,
    correct: error === null && grade.correct,
    failure: error === null ? grade.failure : "run_error",
    siteOpened: grade.siteOpened,
    // inputTokens already includes cachedTokens.
    inputTokens: usage?.inputTokens ?? null,
    cachedTokens: usage?.cacheReadTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
    steps: result.events.filter(({ type }) => type === "model.settled").length,
    toolCalls: toolCalls.length,
    seconds: secondsTaken(evalResult),
    answer: result.data ?? null,
    error,
  };
}

// From sending the question to the last event of the answer, or the whole run when it broke off.
function secondsTaken({ error, startedAt, completedAt, result }) {
  const clock = result.sessions?.[0]?.clock;
  const start = clock?.sends[0]?.startedAt;
  const end = clock?.receivedAt.at(-1);
  const answered = !error && start !== undefined && end !== undefined;
  return (answered ? end - start : Date.parse(completedAt) - Date.parse(startedAt)) / 1000;
}
