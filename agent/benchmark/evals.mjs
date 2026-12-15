import { appendFileSync } from "node:fs";
import { defineEval, defineEvalConfig } from "eve/evals";
import { answerSchema } from "./grader.mjs";
import { buildRow } from "./record.mjs";

// Shared by every agent: its evals/ folder only re-exports `evals` and `config`.
// Eve bundles this file, so everything read from disk comes in through BENCH_RUN.
if (!process.env.BENCH_RUN) throw new Error("Run these evals with: npm run bench");
const { file, questions, run } = JSON.parse(process.env.BENCH_RUN);

// Sent second, so the form cannot influence how the agent answers the question.
const formMessage =
  "Fill in this form using only your previous answer. Do not look anything up and do not change your answer.";

export const evals = questions.map(({ id, text }) =>
  defineEval({
    description: text,
    metadata: { question: id },
    async test(t) {
      const turn = await t.send(text);
      // A paused agent waits for an answer and would never get to the form.
      if (turn.status !== "completed") return;
      await turn.session.send(formMessage, { outputSchema: answerSchema });
    },
  }),
);

export const config = defineEvalConfig({
  maxConcurrency: 1,
  timeoutMs: 10 * 60 * 1000,
  reporters: [
    {
      onRunStart() {},
      onEvalComplete(evalResult, { evaluation }) {
        const { id, expected } = questions.find(({ id }) => id === evaluation.metadata.question);
        const row = buildRow({ evalResult, question: id, expected, run });
        // Saved after every run, so a crash keeps what already finished.
        appendFileSync(file, `${JSON.stringify(row)}\n`);
        console.error(`${id} #${row.attempt}: ${row.correct ? "correct" : row.failure}, ${row.seconds} s`);
      },
      onRunComplete() {},
    },
  ],
});
