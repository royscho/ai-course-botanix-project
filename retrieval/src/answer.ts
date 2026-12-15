import { z } from "zod";

const emails = z.array(z.string()).describe("IDs of the emails that prove it, e.g. MSG-001.");

export const answerSchema = z.object({
  status: z.enum(["answered", "no_answer"]).describe("no_answer when the emails do not say."),
  conclusion: z.string().min(1).describe("The answer in one to three sentences."),
  steps: z
    .array(z.object({ finding: z.string().min(1), emails }))
    .describe("How the emails lead to the conclusion, one finding per step, in order."),
  conflicts: z
    .array(z.object({ description: z.string().min(1), emails }))
    .describe("Emails that disagree: both sides, and which one you followed and why. Empty if none."),
  missing: z.array(z.string()).describe("What the emails do not say but the question needs. Empty if nothing."),
});
export type Answer = z.infer<typeof answerSchema>;

/**
 * What is wrong with an answer, given the emails the tools returned. An empty list means it may be sent.
 * `questioned`: the agent was already asked whether the missing part is the question itself.
 */
export function checkAnswer({ status, steps, conflicts, missing }: Answer, seen: string[], questioned = false) {
  const problems: string[] = [];
  const cited = new Set([...steps, ...conflicts].flatMap(({ emails }) => emails));
  const unseen = [...cited].filter((id) => !seen.includes(id));
  if (unseen.length > 0) problems.push(`No tool returned ${unseen.join(", ")}. Look it up or remove it.`);
  if (steps.some(({ emails }) => emails.length === 0)) problems.push("Every step needs at least one email that proves it.");
  if (status === "answered" && steps.length === 0) problems.push("An answer needs at least one step with its emails.");
  if (status === "no_answer" && missing.length === 0) problems.push("Say in missing what the emails do not tell.");
  if (status === "answered" && missing.length > 0 && !questioned && problems.length === 0) {
    problems.push("You say something is missing. If that is the very thing the question asks for, submit no_answer. If the question is answered and only a detail is missing, submit the same answer again. Do not search again.");
  }
  return problems;
}
