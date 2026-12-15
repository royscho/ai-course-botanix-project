// Data for the task 2 dashboard. Run from retrieval/: node ../docs/dashboard/task-2/export.mjs <output file>
import { readFileSync, writeFileSync } from "node:fs";
const questions = Object.fromEntries(JSON.parse(readFileSync("evaluation/questions.json", "utf8")).map((q) => [q.id, q]));
const runs = {
  "final-all-emails": "All emails in one call",
  "final-graph": "First version",
  "improve-3-short-results": "Shorter tool results",
  "final-graph-2": "Finds IDs, says what a filter hid",
  "final-graph-3": "Says what the graph may have missed",
  "final-graph-4": "Whole lists in one result",
  "final-graph-5": "Asks once if the missing part is the question",
  "cross-all-120": "All emails, 120",
  "cross-all-240": "All emails, 240",
  "cross-graph-120": "Graph, 120",
  "cross-graph-240": "Graph, 240",
  "large-5600-first": "Graph, 5,600",
};
const rows = Object.entries(runs).flatMap(([run, change]) =>
  readFileSync(`evaluation/results/${run}.jsonl`, "utf8").trim().split("\n").map((line) => {
    const r = JSON.parse(line);
    return { run, change, method: r.method, emails: r.size, question: r.id, asked: r.question, answer: questions[r.id].answer,
      correct: r.passed, problems: r.problems.join(" "), inputTokens: r.inputTokens, seconds: r.seconds, commit: r.commit };
  }),
);
writeFileSync(process.argv[2], JSON.stringify({ rows, meta: [
  { label: "export.mjs", value: readFileSync(process.argv[1], "utf8"), type: "code", lang: "javascript" },
  { label: "Input", value: "retrieval/evaluation/results/*.jsonl" },
] }));
console.log(rows.length);
