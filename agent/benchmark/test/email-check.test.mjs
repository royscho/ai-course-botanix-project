import { test } from "node:test";
import assert from "node:assert/strict";
import { checkEmailAnswer, parseAnswer } from "../email/check.mjs";
import { createIndex, threadSummary, tokenize } from "../../agents/email-qa/lib/emails.ts";

const messages = new Map([
  ["MSG-061", { body: "I'll check with Steph. He's running the Centella project for Shannel." }],
  ["MSG-065", { body: "The Centella will be ready on 20 April." }],
]);
const q = { id: "E1", cite: [["MSG-061", "MSG-065"]], mention: [["Steph"]] };
const good = 'Steph runs it [MSG-061].\n\nEVIDENCE\nMSG-061: "He’s running the Centella project for Shannel."';

test("accepts verbatim, retrieved, expected evidence", () => {
  const r = checkEmailAnswer(good, q, messages, new Set(["MSG-061"]));
  assert.deepEqual(r.problems, []);
  assert.equal(r.correct, true);
});

test("rejects invented quotes, unseen and non-existent citations", () => {
  const bad = 'Steph [MSG-099].\nEVIDENCE\nMSG-061: "Steph owns the project"\nMSG-065: "The Centella will be ready on 20 April."';
  const r = checkEmailAnswer(bad, q, messages, new Set(["MSG-061"]));
  assert.deepEqual(r.problems, ["MSG-061 quote is not in the message", "MSG-065 was cited but never retrieved", "MSG-099 does not exist"]);
});

test("requires the expected evidence and NOT FOUND handling", () => {
  assert.deepEqual(checkEmailAnswer(good, { cite: [["MSG-065"]] }, messages, new Set(["MSG-061"])).problems, ["missing evidence: one of MSG-065"]);
  assert.equal(checkEmailAnswer("NOT FOUND: searched price", { notFound: true }, messages, new Set()).correct, true);
  assert.equal(checkEmailAnswer(good, { notFound: true }, messages, new Set(["MSG-061"])).correct, false);
  assert.equal(parseAnswer("NOT FOUND: x").notFound, true);
});

const threads = [
  { thread_id: "THR-1", subject: "Sage late", messages: [{ message_id: "MSG-1", in_reply_to: null, sent_at: "2020-01-01T10:00", sender: "jo@alderhouse.example", to: ["anna@botanix.example"], body: "The sage arrived late." }] },
  { thread_id: "THR-2", subject: "Seeds", messages: [
    { message_id: "MSG-2", in_reply_to: null, sent_at: "2020-01-02T10:00", sender: "michael@botanix.example", to: ["liv@selssen.example"], body: "Lemon balm seeds please." },
    { message_id: "MSG-3", in_reply_to: "MSG-2", sent_at: "2020-01-02T11:00", sender: "liv@selssen.example", to: ["michael@botanix.example"], body: "Delivered on slip S-101." } ] },
];

test("search ranks the message that matches, by words and organisation", () => {
  assert.deepEqual(tokenize("The bags were LATE"), ["bag", "late"]);
  const index = createIndex(threads);
  assert.equal(index.search("sage delivery late")[0].message_id, "MSG-1");
  assert.equal(index.search("selssen S-101")[0].message_id, "MSG-3");
  assert.deepEqual(index.search("rosemary"), []);
});

test("thread index shows whether Botanix replied", () => {
  assert.match(threadSummary(threads[0]), /THR-1 2020-01-01 "Sage late" from jo@alderhouse.example .*\(no reply\)/);
  assert.match(threadSummary(threads[1]), /\(2 messages\)/);
});
