// Surprise questions, run on v2 and v3 by run.mjs. One JSON row per run in results.jsonl.
import { appendFile, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { defineEval } from "eve/evals";
import { equals } from "eve/evals/expect";
import { grade } from "./grade.mjs";

type Question = { id: string; turns: string[]; catalogDown?: boolean };
type Event = { type: string; data?: Record<string, any> };

const dir = new URL("agents/botanix-v3/benchmark/surprise/", pathToFileURL(process.cwd() + "/"));
const questions: Question[] = JSON.parse(await readFile(new URL("questions.json", dir), "utf8"));

export default questions.map((q) =>
  defineEval({
    description: `${q.id}: ${q.turns.join(" / ")}`,
    tags: [q.catalogDown ? "surprise-down" : "surprise", q.id],
    async test(t) {
      const row = { agent: process.env.BENCH_AGENT, question: q.id, correct: false, inputTokens: 0, cacheReadTokens: 0, modelCalls: 0, durationMs: 0, cancelled: false, tools: [] as string[], replies: [] as string[] };
      // Follow-ups go to the same session; t.send alone starts a new one.
      let previous: Awaited<ReturnType<typeof t.send>> | undefined;
      for (const prompt of q.turns) {
        const started = Date.now();
        const turn = previous ? await previous.session.send(prompt) : await t.send(prompt);
        previous = turn;
        row.durationMs += Date.now() - started;
        row.replies.push(turn.reply ?? "");
        row.cancelled = false;
        for (const e of [...(turn.events ?? [])] as Event[]) {
          const d = e.data ?? {};
          if (e.type === "usage.recorded") {
            row.inputTokens += d.usage?.inputTokens ?? 0;
            row.cacheReadTokens += d.usage?.cacheReadTokens ?? 0;
          } else if (e.type === "model.started") row.modelCalls += 1;
          else if (e.type === "call.requested") row.tools.push(`${d.capability?.name ?? d.name ?? "?"} ${JSON.stringify(d.input ?? {}).slice(0, 160)}`);
          else if (e.type === "turn.settled" && d.outcome === "cancelled") row.cancelled = true;
        }
      }
      row.correct = !row.cancelled && grade(q.id, row.replies.at(-1));
      await appendFile(new URL("results.jsonl", dir), JSON.stringify(row) + "\n");
      t.check(row.correct, equals(true)).label("first-pass grade").soft();
    },
  }),
);
