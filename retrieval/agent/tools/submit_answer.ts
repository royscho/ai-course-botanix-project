import { defineTool } from "eve/tools";
import { answerSchema, checkAnswer } from "../../src/answer.ts";
import { questioned, seen } from "../lib/graph.ts";

export default defineTool({
  description: "Submits your final answer with its proof. It is checked first; if something is wrong you get the problems and can fix them.",
  inputSchema: answerSchema,
  endsTurn: true,
  execute(answer) {
    const problems = checkAnswer(answer, seen.get(), questioned.get().length > 0);
    if (answer.missing.length > 0 && checkAnswer(answer, seen.get(), true).length === 0) questioned.update((before) => (before.length > 0 ? before : answer.missing));
    if (problems.length > 0) throw new Error(problems.join("\n"));
    // Once questioned, the agent tends to drop what is missing. The reader should still see it.
    return answer.missing.length > 0 ? answer : { ...answer, missing: questioned.get() };
  },
});
