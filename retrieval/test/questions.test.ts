import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEmails } from "../src/emails.ts";
import { loadQuestions } from "../src/questions.ts";

const questions = await loadQuestions();
const { emails } = await loadEmails();
const email = (id: string) => emails.find((candidate) => candidate.id === id)!;

test("there are ten questions with their own IDs", () => {
  assert.deepEqual(questions.map(({ id }) => id), ["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8", "Q9", "Q10"]);
});

test("at least one question has no answer in the emails", () => {
  assert.ok(questions.some(({ status }) => status === "no_answer"));
});

for (const { id, evidence, path } of questions) {
  test(`${id} has steps, and proof that exists in the emails`, () => {
    assert.ok(path.length > 0);
    assert.ok(evidence.length > 0);
    assert.equal(new Set(evidence).size, evidence.length);
    for (const messageId of evidence) assert.ok(email(messageId), `${messageId} does not exist`);
  });
}

test("Q3 and Q9 list every complaint that fits", () => {
  // In this dataset every thread that a customer starts is a complaint.
  const complaints = emails.filter(
    ({ inReplyTo, from }) => inReplyTo === null && !/@(botanix|selssen|courier)\.example$/.test(from),
  );
  const evidence = (id: string) => questions.find((question) => question.id === id)!.evidence;
  assert.deepEqual([...evidence("Q3")].sort(), complaints.map(({ id }) => id).sort());
  const toMichael = complaints.filter(({ to }) => to.includes("michael@botanix.example")).map(({ id }) => id);
  assert.deepEqual(toMichael.filter((id) => !evidence("Q9").includes(id)), []);
});
