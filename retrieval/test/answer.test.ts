import assert from "node:assert/strict";
import { test } from "node:test";
import { checkAnswer, type Answer } from "../src/answer.ts";

const answer = (fields: Partial<Answer> = {}): Answer => ({
  status: "answered",
  conclusion: "Steph runs it.",
  steps: [{ finding: "Anna names Steph.", emails: ["MSG-061"] }],
  conflicts: [],
  missing: [],
  ...fields,
});

test("an answer whose emails were all seen is accepted", () => {
  assert.deepEqual(checkAnswer(answer(), ["MSG-061"]), []);
});

test("an email no tool returned is refused, also inside a conflict", () => {
  assert.match(checkAnswer(answer(), ["MSG-001"])[0], /MSG-061/);
  const conflicts = [{ description: "Two dates.", emails: ["MSG-061", "MSG-999"] }];
  assert.match(checkAnswer(answer({ conflicts }), ["MSG-061"])[0], /MSG-999/);
});

test("an answer without any step is refused", () => {
  assert.equal(checkAnswer(answer({ steps: [] }), ["MSG-061"]).length, 1);
});

test("a step without an email is refused", () => {
  assert.equal(checkAnswer(answer({ steps: [{ finding: "Probably Steph.", emails: [] }] }), []).length, 1);
});

test("no_answer needs no emails, but must say what is missing", () => {
  assert.deepEqual(checkAnswer(answer({ status: "no_answer", steps: [], missing: ["The cause of the delay"] }), []), []);
  assert.equal(checkAnswer(answer({ status: "no_answer", steps: [] }), []).length, 1);
});

test("an answer that also lists something missing is questioned once", () => {
  const partly = answer({ missing: ["The cause of the delay"] });
  assert.match(checkAnswer(partly, ["MSG-061"])[0], /no_answer/);
  assert.deepEqual(checkAnswer(partly, ["MSG-061"], true), []);
});
