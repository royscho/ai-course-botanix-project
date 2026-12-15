import { Output, streamText, type LanguageModel } from "ai";
import { answerSchema, checkAnswer, type Answer } from "./answer.ts";
import type { Row } from "./ask-row.ts";
import type { Dataset } from "./emails.ts";

// The rules of agent/instructions.md that do not depend on the tools, so the comparison is fair.
const instructions = `You answer questions about Botanix, a company that grows and sells plants, using its emails.

- Answer only from the emails. Never guess a fact, a cause or a number.
- You may draw a conclusion from several facts, such as a calculation or the order of events. Give each fact its own step, with the emails that prove it.
- When you explain why something went wrong, give the whole chain in the conclusion: what changed, who agreed to it, and who was still acting on old information. Include only links the emails show.
- Keep goals and estimates apart from stated facts, and say which one it is.
- If nothing in the emails answers the question, the status is no_answer.
- Answer in the language of the question.`;

/** The simple way to compare with: no graph and no tools, every email goes into one call. */
export async function askWithAllEmails(question: string, { emails }: Dataset, model: LanguageModel): Promise<Row> {
  const start = performance.now();
  const row = { question, calls: [], answer: null, inputTokens: 0, cachedTokens: 0, outputTokens: 0 };
  const seconds = () => (performance.now() - start) / 1000;
  let failure: unknown;
  try {
    const result = streamText({
      model,
      instructions,
      prompt: `${JSON.stringify(emails)}\n\nQuestion: ${question}`,
      reasoning: "high",
      output: Output.object({ schema: answerSchema }),
      onError: ({ error }) => void (failure = error),
    });
    const answer: Answer = await result.output;
    const { inputTokens = 0, outputTokens = 0, inputTokenDetails } = await result.usage;
    // One call cannot be questioned and answer again.
    const problems = checkAnswer(answer, emails.map(({ id }) => id), true);
    return {
      ...row,
      answer: problems.length === 0 ? answer : null,
      inputTokens,
      cachedTokens: inputTokenDetails?.cacheReadTokens ?? 0,
      outputTokens,
      seconds: seconds(),
      error: problems.length === 0 ? null : problems.join("\n"),
    };
  } catch (error) {
    return { ...row, seconds: seconds(), error: ((failure ?? error) as Error).message };
  }
}
