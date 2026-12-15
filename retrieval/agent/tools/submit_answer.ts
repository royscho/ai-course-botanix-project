import { defineTool } from "eve/tools";
import { answerSchema, checkAnswer } from "../../src/answer.ts";
import { seen } from "../lib/graph.ts";

export default defineTool({
  description: "Submits your final answer with its proof. It is checked first; if something is wrong you get the problems and can fix them.",
  inputSchema: answerSchema,
  endsTurn: true,
  execute(answer) {
    const problems = checkAnswer(answer, seen.get());
    if (problems.length > 0) throw new Error(problems.join("\n"));
    return answer;
  },
});
