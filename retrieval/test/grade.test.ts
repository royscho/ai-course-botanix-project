import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import type { Answer } from "../src/answer.ts";
import type { Row } from "../src/ask-row.ts";
import { grade, summarize, type Result } from "../src/grade.ts";
import { loadInput } from "../src/large.ts";
import { loadQuestions } from "../src/questions.ts";
import { questionsFor } from "../src/large-questions.ts";

const questions = await loadQuestions();
// Real answers from 2026-12-15, read by hand: all right except Q2, which leaves out the 3 pm on Diego's board.
const rows: Row[] = JSON.parse(await readFile(new URL("../evaluation/results/round-1.json", import.meta.url), "utf8"));

for (const [index, question] of questions.entries()) {
  test(`grades the real first answer to ${question.id} as it was graded by hand`, () => {
    const problems = grade(question, rows[index].answer);
    assert.equal(problems.length === 0, question.id !== "Q2", problems.join("; "));
  });
}

const answer = (fields: Partial<Answer>): Answer => ({ ...rows[0].answer!, ...fields });

test("a wrong name, a missing source, a made-up answer and no answer at all all fail", () => {
  assert.equal(grade(questions[0], answer({ conclusion: "Adam.", steps: [{ finding: "Adam runs it.", emails: ["MSG-061"] }] })).length, 1);
  assert.equal(grade(questions[0], answer({ steps: [{ finding: "Steph runs it.", emails: ["MSG-060"] }] })).length, 1);
  assert.notEqual(grade(questions[9], answer({ status: "answered", conclusion: "The van broke down." })).length, 0);
  assert.equal(grade(questions[0], null).length, 1);
});

const result = (id: string, passed: boolean, inputTokens: number): Result => ({ ...rows[0], id, passed, problems: [], method: "graph", size: 56, commit: "x", inputTokens });

test("the summary counts right answers per question and gives the median tokens", () => {
  const { right, total, medianInputTokens, perQuestion } = summarize([result("Q1", true, 10), result("Q1", false, 30), result("Q2", true, 20)]);
  assert.deepEqual([right, total, medianInputTokens, perQuestion], [2, 3, 20, { Q1: "1/2", Q2: "1/1" }]);
});

test("among many emails the questions that count get a new right answer", async () => {
  const large = questionsFor(await loadInput(5600), questions);
  assert.deepEqual(large.map(({ id }) => id), ["Q1", "Q2", "Q3", "Q4", "Q10"]);
  const count = /\d{3,}/.exec(large[2].mustSay.join(" "));
  assert.ok(Number(count?.[0]) > 100);
  assert.match(large[1].question, /Alder House/);
  assert.deepEqual(questionsFor(await loadInput(), questions), questions);
});

const saved = async (name: string): Promise<Result[]> =>
  (await readFile(new URL(`../evaluation/results/${name}.jsonl`, import.meta.url), "utf8")).trim().split("\n").map((line) => JSON.parse(line));

// Read by hand on 2026-12-15. "Roan Wren", "do not guarantee" and "a day after the agreed date" are right too.
test("grades the 60 final answers as they were graded by hand", async () => {
  const wrong = async (name: string) => {
    const round = new Map<string, number>();
    return (await saved(name)).flatMap(({ id, answer }) => {
      round.set(id, (round.get(id) ?? 0) + 1);
      return grade(questions.find((question) => question.id === id)!, answer).length > 0 ? [`${id} #${round.get(id)}`] : [];
    });
  };
  // Leaves out which customers had the problems.
  assert.deepEqual(await wrong("final-graph"), ["Q8 #3"]);
  // Q3: no count or a wrong one. Q5: Rivermill missing. Q7: a step without an email. Q9: contacts missing.
  assert.deepEqual(await wrong("final-all-emails"), ["Q3 #1", "Q9 #1", "Q3 #2", "Q5 #2", "Q9 #2", "Q3 #3", "Q7 #3", "Q9 #3"]);
});
