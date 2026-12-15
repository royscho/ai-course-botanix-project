import { readFile, writeFile } from "node:fs/promises";
import { grade, summarize, type Result } from "./grade.ts";
import { loadInput } from "./large.ts";
import { questionsFor } from "./large-questions.ts";
import { loadQuestions } from "./questions.ts";

// npm run regrade -- final-graph final-all-emails   grades saved answers again, without a model
const questions = await loadQuestions();
for (const name of process.argv.slice(2)) {
  const file = new URL(`../evaluation/results/${name}.jsonl`, import.meta.url);
  const results = (await readFile(file, "utf8")).trim().split("\n").map((line): Result => JSON.parse(line));
  const expected = questionsFor(await loadInput(results[0].size), questions);
  const graded = results.map((result) => {
    const question = expected.find(({ id }) => id === result.id);
    if (!question) throw new Error(`${name}: there is no question ${result.id}.`);
    const problems = grade(question, result.answer);
    return { ...result, passed: problems.length === 0, problems };
  });
  await writeFile(file, graded.map((result) => `${JSON.stringify(result)}\n`).join(""));
  console.log(name, summarize(graded));
}
