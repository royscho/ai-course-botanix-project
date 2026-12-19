import { investigate } from "../src/agent.ts";
import { describeCoverage } from "../src/cli.ts";
import { render } from "../src/render.ts";
import { corpusFor } from "./data.ts";
import { scripted, scripts } from "./scripted.ts";

console.log("OFFLINE DEMO. No model is used. The order of the tool calls is scripted. The graph, the tools, the arithmetic,");
console.log("the citations and the answer checks are real. To ask your own question, see npm run ask.\n");
console.log(describeCoverage(corpusFor("original").knowledge.coverage));
for (const id of ["lead", "late-sage", "complaints", "supplier", "left-lemon-balm-original"]) {
  const script = scripts.find((s) => s.id === id)!;
  const answer = await investigate(script.question, corpusFor("original"), scripted(script));
  console.log(`\n${"=".repeat(100)}\n${script.question}\n\n${render(answer)}`);
  if (answer.status === "error") process.exitCode = 1;
}
