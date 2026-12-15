import { rm } from "node:fs/promises";
import { ask, copyAgent } from "./ask.ts";
import { loadInput } from "./large.ts";

// npm run ask -- "Who runs the Centella project?"   asks the agent, using the real model
const questions = process.argv.slice(2);
if (questions.length === 0) throw new Error('Ask with: npm run ask -- "question"');

const root = await copyAgent(await loadInput());
const rows = await ask(questions, { root }).finally(() => rm(root, { recursive: true, force: true }));
for (const { question, answer, calls, inputTokens, cachedTokens, outputTokens, seconds, error } of rows) {
  console.log(`\n${question}`);
  if (error) {
    process.exitCode = 1;
    console.log(`Failed: ${error}`);
  }
  if (answer) {
    console.log(`${answer.status === "no_answer" ? "No answer in the emails. " : ""}${answer.conclusion}\n\nProof:`);
    answer.steps.forEach(({ finding, emails }, index) => console.log(`${index + 1}. ${finding} [${emails.join(", ")}]`));
    for (const { description, emails } of answer.conflicts) console.log(`Conflict: ${description} [${emails.join(", ")}]`);
    for (const item of answer.missing) console.log(`Missing: ${item}`);
  }
  console.log("\nPath:");
  for (const { name, input, failed } of calls) {
    if (name !== "submit_answer" || failed) console.log(`- ${name} ${JSON.stringify(input)}${failed ? " (failed)" : ""}`);
  }
  console.log(`\n${inputTokens} tokens in (${cachedTokens} cached), ${outputTokens} out, ${Math.round(seconds)} s`);
}
