import assert from "node:assert/strict";
import { test } from "node:test";
import { loadEmails, parseEmails } from "../src/emails.ts";

const message = (fields = {}) => ({
  message_id: "MSG-1",
  in_reply_to: null,
  sent_at: "2020-01-03T16:13:00+01:00",
  sender: "ines@brindleworks.example",
  to: ["anna@botanix.example"],
  body: "Hello",
  ...fields,
});
const thread = (messages: object[], fields = {}) => ({ thread_id: "THR-1", subject: "Hi", messages, ...fields });

test("loads the whole dataset", async () => {
  const { emails, people, organizations } = await loadEmails();
  assert.equal(new Set(emails.map(({ threadId }) => threadId)).size, 42);
  assert.deepEqual([emails.length, people.length, organizations.length], [56, 41, 35]);
});

test("an email keeps its thread, subject, people, date and the email it answers", async () => {
  const { emails } = await loadEmails();
  const { body, ...email } = emails.find(({ id }) => id === "MSG-065")!;
  assert.match(body, /20 April/);
  assert.deepEqual(email, {
    id: "MSG-065",
    threadId: "THR-043",
    subject: "Shannel trial quantity",
    inReplyTo: "MSG-061",
    sentAt: "2020-04-02T10:12:00+02:00",
    from: "adam@botanix.example",
    to: ["ginna@botanix.example"],
  });
});

test("each person belongs to the organization of their address", async () => {
  const { people } = await loadEmails();
  assert.deepEqual(people.find(({ address }) => address === "liv@selssen.example"), {
    address: "liv@selssen.example",
    organization: "selssen.example",
  });
});

test("the same address in another letter case is one person", () => {
  const { people } = parseEmails([
    thread([message(), message({ message_id: "MSG-2", in_reply_to: "MSG-1", sender: "Anna@Botanix.example", to: ["ines@brindleworks.example"] })]),
  ]);
  assert.deepEqual(people.map(({ address }) => address), ["anna@botanix.example", "ines@brindleworks.example"]);
});

const broken: [string, unknown, RegExp][] = [
  ["a missing body", [thread([message({ body: undefined })])], /body/],
  ["an invalid address", [thread([message({ sender: "ines" })])], /sender/],
  ["an invalid date", [thread([message({ sent_at: "yesterday" })])], /sent_at/],
  ["no recipient", [thread([message({ to: [] })])], /to/],
  ["a repeated message ID", [thread([message(), message()])], /MSG-1 appears twice/],
  ["a repeated thread ID", [thread([message()]), thread([message({ message_id: "MSG-2" })])], /THR-1 appears twice/],
  ["a reply to an unknown email", [thread([message({ in_reply_to: "MSG-9" })])], /MSG-1 answers MSG-9/],
  [
    "a reply to an email in another thread",
    [thread([message()]), thread([message({ message_id: "MSG-2", in_reply_to: "MSG-1" })], { thread_id: "THR-2" })],
    /MSG-2 answers MSG-1/,
  ],
];
for (const [name, data, error] of broken) {
  test(`refuses ${name}`, () => assert.throws(() => parseEmails(data), error));
}
