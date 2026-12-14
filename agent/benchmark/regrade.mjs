// Re-grade every stored run with the current grader (after a grader fix).
// node benchmark/regrade.mjs
import { readFile, readdir, writeFile } from "node:fs/promises";
import { grade } from "./grade.mjs";

const dir = new URL("results/", import.meta.url);
const expected = JSON.parse(await readFile(new URL("expected.json", import.meta.url), "utf8"));
for (const file of (await readdir(dir)).filter((f) => f.endsWith(".jsonl"))) {
  const rows = (await readFile(new URL(file, dir), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
  let changed = 0;
  for (const row of rows) {
    const g = grade(expected[row.question], row.reply, row.reachedSite);
    const stage = !g.correct && row.cancelled ? "stopped by step limit" : g.stage;
    if (g.correct !== row.correct || stage !== row.failureStage) changed += 1;
    row.correct = g.correct;
    row.failureStage = stage;
  }
  await writeFile(new URL(file, dir), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  console.log(file, `${rows.length} rows, ${changed} changed`);
}
