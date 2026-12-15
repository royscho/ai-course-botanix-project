// Data for the dashboard. Run from agent/: node ../docs/dashboard/export.mjs <output file>
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const load = (path) => import(pathToFileURL(resolve(path)).href);
const { loadCatalog } = await load("supplier-site/catalog.mjs");
const { findCheapest } = await load("benchmark/reference.mjs");
const { offers } = await loadCatalog();
const questions = JSON.parse(readFileSync("benchmark/questions.json", "utf8"));
const answerText = (a) =>
  a.status === "no_offer" ? "Nobody sells it"
  : a.status === "insufficient_stock" ? `Not enough stock, only ${a.availableGrams / 1000} kg`
  : `$${(a.totalCents / 100).toFixed(2)}`;
const about = Object.fromEntries(questions.map((q) => [q.id, { asked: q.text, answer: answerText(findCheapest(offers, q.request)) }]));
const versions = {
  original: "Original agent",
  "b-instructions": "Tools on demand and clear instructions",
  "c-calculation": "Calculation in code",
  "d-reading": "Short page reading",
  "e-checks": "Copied prices checked against the page",
  "f-limit": "Token limit",
  final: "Final runs",
  "held-out": "Secret questions",
  "unlisted-plant": "After the turmeric fix",
};
const rows = Object.entries(versions).flatMap(([version, change]) =>
  readFileSync(`benchmark/results/${version}.jsonl`, "utf8").trim().split("\n").map((line) => {
    const r = JSON.parse(line);
    return { version, change, question: r.question, attempt: r.attempt, correct: r.correct, failure: r.failure, siteOpened: r.siteOpened,
      inputTokens: r.inputTokens, steps: r.steps, seconds: r.seconds, commit: r.commit, ...about[r.question] };
  }),
);
const code = readFileSync(process.argv[1], "utf8");
writeFileSync(process.argv[2], JSON.stringify({ rows, meta: [
  { label: "export.mjs", value: code, type: "code", lang: "javascript" },
  { label: "Input", value: "agent/benchmark/results/*.jsonl" },
] }));
console.log(rows.length, about);
