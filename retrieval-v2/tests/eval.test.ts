import assert from "node:assert/strict";
import { test } from "node:test";
import { investigate } from "../src/agent.ts";
import type { Answer } from "../src/answer.ts";
import { keywordRank, retrievalScore } from "../eval/baseline.ts";
import { corpusFor, royQuestions, suites } from "../eval/data.ts";
import { checkManifest } from "../eval/freeze.ts";
import { checkCitations, citedBy, median, p95, royGrade, rubricGrade, type Rubric } from "../eval/grade.ts";
import { layout } from "../eval/layout.ts";
import { replay } from "../eval/offline.ts";
import { Page } from "../eval/page.ts";
import { scripted, scripts } from "../eval/scripted.ts";

const run = (id: string) => {
  const script = scripts.find((s) => s.id === id)!;
  return investigate(script.question, corpusFor(script.data ?? "original"), scripted(script));
};
const change = (answer: Answer, part: Partial<Answer>): Answer => ({ ...structuredClone(answer), ...part });

test("the question sets have not changed since they were frozen", () => {
  assert.deepEqual(checkManifest(), []);
  assert.equal(suites.challenge!.length >= 12, true);
});

test("the same tools give other amounts when the emails have other amounts", async () => {
  const [before, after] = [await run("left-lemon-balm-original"), await run("left-lemon-balm-quantities")];
  assert.equal(before.calculations[0]!.result.value, 2);
  assert.equal(after.calculations[0]!.result.value, 7.5);
});

test("the chain of a late delivery is found with other names, ids and times", async () => {
  const answer = await run("late-thyme");
  assert.match(answer.conclusion, /PU-842.*10:00.*16:00.*14:15/);
  assert.doesNotMatch(answer.conclusion, /PU-317|sage|12:00/);
});

test("scoring notices a wrong status, a missing fact, a forbidden claim and a missing source", async () => {
  const rubric: Rubric = { id: "T", question: "", data: "original", status: ["answered"], facts: [["Steph"], ["20 April", "April 20"]], forbidden: ["Diego leads"], evidence: [["MSG-061"], ["MSG-065", "MSG-060"], ["MSG-001"]], allowed: [] };
  const answer = await run("lead");
  const good = change(answer, { conclusion: "Steph leads it. Ready on April 20." });
  assert.equal(rubricGrade(rubric, good).correct, true);
  assert.deepEqual(rubricGrade(rubric, good).evidence.missing, ["MSG-001"]);
  assert.equal(rubricGrade(rubric, answer).correct, false);
  assert.equal(rubricGrade(rubric, change(good, { status: "no_answer" })).correct, false);
  assert.equal(rubricGrade(rubric, change(good, { conclusion: `${good.conclusion} Diego leads it.` })).correct, false);
  assert.equal(rubricGrade({ ...rubric, language: "he" }, good).correct, false);
});

test("Roy's score needs the status, the words and the sources", async () => {
  const question = royQuestions.find(({ id }) => id === "Q1")!;
  const answer = await run("lead");
  assert.deepEqual(royGrade(question, answer), []);
  assert.equal(royGrade(question, change(answer, { findings: [] })).length > 0, true);
  assert.deepEqual(royGrade(question, change(answer, { status: "error" })), ["No answer was submitted."]);
});

test("a changed quote or a message that was never looked at counts as invalid", async () => {
  const answer = await run("lead");
  const { dataset } = corpusFor("original").graph;
  assert.equal(checkCitations(answer, dataset).invalid.length, 0);
  const wrong = structuredClone(answer);
  wrong.findings[0]!.evidence[0]!.quote = "He is not running it";
  wrong.findings[0]!.evidence.push({ message_id: "MSG-001", quote: "peppermint", field: "body", start: 0 });
  assert.equal(checkCitations(wrong, dataset).invalid.length, 2);
});

test("a recorded answer can be checked again, and a changed one is noticed", async () => {
  const answer = await run("late-sage");
  assert.deepEqual(replay(answer, corpusFor("original")), []);
  assert.equal(replay(change(answer, { conclusion: answer.conclusion.replace("13:30", "13:45") }), corpusFor("original")).length > 0, true);
});

test("keyword search finds words, and recall counts only the required messages", () => {
  const found = keywordRank(corpusFor("original").graph.dataset, "Who is in charge of the Centella project for Shannel?");
  assert.equal(found.includes("MSG-061"), true);
  const score = retrievalScore(["MSG-001", "MSG-061"], ["MSG-061", "MSG-065"], []);
  assert.deepEqual([score.found, score.recall, score.missing, score.extra], [1, 0.5, ["MSG-065"], ["MSG-001"]]);
});

test("the median and the 95% value come from what was measured", () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(p95([1, 2, 3]), 3);
  assert.equal(median([]), null);
});

test("the picture of the graph is the same every time", () => {
  const links: [string, string][] = [["a", "b"], ["b", "c"]];
  assert.deepEqual([...layout(["a", "b", "c"], links, 40)], [...layout(["a", "b", "c"], links, 40)]);
});

test("the check of the pages reports a script that fails", () => {
  const page = new Page("<p id=a></p><p id=\"b\"></p><script>document.getElementById('b').textContent = 'hello'; missing();</script>", "x.html");
  assert.throws(() => page.run(page.inline), /missing is not defined/);
  assert.equal(page.text("b"), "hello");
  assert.deepEqual(citedBy({ findings: [], conflicts: [] }), []);
  assert.throws(() => new Page("", "x.html").run("const top = 1;"), /already been declared/, "a browser refuses this name too");
});
