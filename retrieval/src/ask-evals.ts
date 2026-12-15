import { appendFileSync } from "node:fs";
import { defineEval, defineEvalConfig } from "eve/evals";
import { buildRow } from "./ask-row.ts";

// Eve bundles this file, so the questions come in through the environment.
if (!process.env.ASK_RUN) throw new Error('Ask with: npm run ask -- "question"');
const { file, questions } = JSON.parse(process.env.ASK_RUN) as { file: string; questions: string[] };

export const evals = questions.map((question) =>
  defineEval({
    description: question,
    metadata: { question },
    async test(t) {
      await t.send(question);
    },
  }),
);

export const config = defineEvalConfig({
  maxConcurrency: 1,
  timeoutMs: 5 * 60 * 1000,
  reporters: [
    {
      onRunStart() {},
      onEvalComplete(result, context) {
        // Saved after every question, so a crash keeps what already finished.
        appendFileSync(file, `${JSON.stringify(buildRow(String(context!.evaluation.metadata!.question), result))}\n`);
      },
      onRunComplete() {},
    },
  ],
});
