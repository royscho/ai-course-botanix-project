import { gradeAnswer } from "./grader.mjs";

/** Turns one finished eval run into one results row. */
export function buildRow({ evalResult, question, expected, run }) {
  const { result } = evalResult;
  const { models } = result.derived;
  // Only the question counts. The form is for grading, so its cost is kept apart.
  const toolCalls = result.derived.toolCalls.filter(({ turnIndex }) => turnIndex === 0);
  const { events = [], clock } = result.sessions?.[0] ?? {};
  const turns = events.flatMap(({ type }, index) => (type === "turn.started" ? [index] : []));
  const formStart = turns[1] ?? events.length;
  const questionEvents = events.slice(0, formStart);
  const usage = sumUsage(questionEvents);
  const formUsage = sumUsage(events.slice(formStart));
  const grade = gradeAnswer({ answer: result.data, expected, toolCalls });
  const error = evalResult.error ?? (result.status === "failed" ? (result.error?.message ?? "turn failed") : null);

  const overLimit = result.derived.interactions?.some(({ request }) => request?.kind === "budget");
  const failure = error !== null ? "run_error" : overLimit ? "stopped_by_limit" : grade.failure;

  return {
    ...run,
    model: models.join(", ") || null,
    question,
    attempt: evalResult.attempt ?? 1,
    startedAt: evalResult.startedAt,
    correct: failure === null,
    failure,
    siteOpened: grade.siteOpened,
    // inputTokens already includes cachedTokens.
    inputTokens: usage?.inputTokens ?? null,
    cachedTokens: usage?.cachedTokens ?? null,
    outputTokens: usage?.outputTokens ?? null,
    steps: questionEvents.filter(({ type }) => type === "model.settled").length,
    toolCalls: toolCalls.length,
    seconds: secondsTaken(evalResult, clock, questionEvents.length),
    reply: replyText(questionEvents),
    answer: result.data ?? null,
    formInputTokens: formUsage?.inputTokens ?? null,
    formOutputTokens: formUsage?.outputTokens ?? null,
    error,
  };
}

function sumUsage(events) {
  const facts = events.filter(({ type }) => type === "usage.recorded").map(({ data }) => data.usage);
  if (facts.length === 0) return null;
  const sum = (name) => facts.reduce((total, usage) => total + usage[name], 0);
  return {
    inputTokens: sum("inputTokens"),
    cachedTokens: sum("cacheReadTokens"),
    outputTokens: sum("outputTokens"),
  };
}

function replyText(events) {
  const parts = events.filter(
    ({ type, data }) => type === "content.completed" && data.kind === "text" && data.phase === "reply",
  );
  return parts.map(({ data }) => data.value).join("\n") || null;
}

// From sending the question to the end of its answer, or the whole run when it broke off.
function secondsTaken({ error, startedAt, completedAt }, clock, eventCount) {
  const start = clock?.sends[0]?.startedAt;
  const end = clock?.receivedAt[eventCount - 1];
  const answered = !error && start !== undefined && end !== undefined;
  return (answered ? end - start : Date.parse(completedAt) - Date.parse(startedAt)) / 1000;
}
