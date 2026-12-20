import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDay, clockTimes, relativeDays, withoutDays, writtenDays } from "../src/dates.ts";
import { DatasetError, parseDataset } from "../src/emails.ts";
import { escapeHtml, findSpan, isEnglish, plain, tokens } from "../src/text.ts";
import { courseThreads, thread } from "./helpers/corpus.ts";

test("the supplied emails load with their text, offset and place in the file", () => {
  const raw = courseThreads();
  const dataset = parseDataset(raw);
  assert.equal(dataset.emails.length, raw.reduce((n, { messages }) => n + messages.length, 0));
  assert.equal(dataset.owner, "botanix");
  const email = dataset.byId.get("MSG-061")!;
  assert.match(email.sentAt, /\+02:00$/);
  const [, t, , m] = email.source.split("/");
  assert.equal(raw[Number(t)].messages[Number(m)].body, email.body);
});

test("addresses never reach ids or names", () => {
  const dataset = parseDataset(courseThreads());
  for (const { id, name, organization } of dataset.people.values()) assert.doesNotMatch(`${id}${name}${organization}`, /@|\.example/);
});

test("two companies with the same first part of a domain stay apart", () => {
  const { people } = parseDataset([thread("T", "x", { id: "M-1", from: "jo@fern.example", to: ["jo@fern.hill.example"], body: "Hi" })]);
  assert.equal(people.size, 2);
});

test("broken input is refused with all its problems", () => {
  const bad = (threads: unknown) => {
    try {
      parseDataset(threads);
    } catch (error) {
      assert.ok(error instanceof DatasetError);
      return error.problems.join("\n");
    }
    assert.fail("accepted");
  };
  const from = "a@b.example";
  assert.match(bad([thread("T", "x", { id: "M-1", from, body: "a" }, { id: "M-1", from, body: "b" })]), /M-1 appears twice/);
  assert.match(bad([thread("T", "x", { id: "M-1", from, body: "a", reply: "M-9" })]), /does not exist/);
  assert.match(bad([thread("T", "x", { id: "M-1", from, body: "a", reply: "M-2" }, { id: "M-2", from, body: "b", reply: "M-1" })]), /reply cycle/);
  assert.match(bad([thread("T", "x", { id: "M-1", from, body: "a", at: "2021-05-03 09:00" })]), /sent_at/);
  assert.match(bad([thread("T", "x", { id: "M-1", from: "nobody", body: "a" })]), /Not an email address/);
  assert.match(bad({}), /expected array/i);
});

test("a quote is found across line breaks and curly quotes, and the exact original words come back", () => {
  const body = "I’m  sure.\nThe van “left” at noon.";
  assert.equal(findSpan(body, "i'm sure. the van \"left\"")?.text, "I’m  sure.\nThe van “left”");
  assert.equal(findSpan(body, "the van stayed"), null);
  assert.equal(findSpan(body, " "), null);
  const { start, end } = findSpan(body, "noon.")!;
  assert.equal(body.slice(start, end), "noon.");
});

test("days and times are worked out from the words", () => {
  const sent = "2020-03-30T09:05:00+02:00"; // a Monday
  assert.deepEqual(checkDay("tomorrow, Tuesday", "2020-04-07", sent), { date: "2020-03-31" });
  assert.equal(checkDay("Tuesday", "2020-04-01", sent), "wrong");
  assert.equal(checkDay("20 April", "2020-04-21", sent), "wrong");
  assert.equal(checkDay("soon", "2020-04-21", sent), null);
  assert.deepEqual([...clockTimes("from 3 pm to noon")].sort(), ["12:00", "15:00"]);
  assert.ok(clockTimes("packed by 1:30 this afternoon").has("13:30"));
  assert.ok(!clockTimes("we need 4 kg").has("04:00"));
  assert.deepEqual(writtenDays("on April 20th, 2020"), [{ monthDay: "04-20", year: 2020 }]);
  assert.deepEqual(writtenDays("ב-20 באפריל 2020 ושוב ב-3 בפברואר"), [{ monthDay: "04-20", year: 2020 }, { monthDay: "02-03", year: null }]);
  assert.deepEqual([withoutDays("20 April, 4 kg"), withoutDays("ב-26 בפברואר הגיעו 4 ק״ג")].map((text) => text.match(/\d+/g)), [["4"], ["4"]]);
  assert.deepEqual(relativeDays("It was booked for Wednesday and came today.", "2020-01-31T09:00:00+02:00"), ["2020-01-29", "2020-02-05"]);
});

test("search words match other forms of a word and html is escaped", () => {
  assert.deepEqual(tokens("Deliveries were packed"), tokens("delivery packing"));
  assert.equal(plain("  A\n B "), "a b");
  assert.equal(escapeHtml(`<img src=x onerror="a('b')">`), "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;");
});

test("only the small words of another language make a text not English", () => {
  for (const text of ["Willowarch: 1 day late; Flintlane: 2 days late, Friday instead of Wednesday.", "Larkspur Lab, Ochreleaf, Indigo Fold, Thistledown Works, Kestrel House, Maple Quill, La Perla", "It was late."]) assert.equal(isEnglish(text), true, text);
  for (const text of ["Perder a Selssen pondría en riesgo la continuidad de las ventas.", "Die Lieferung war nicht pünktlich und der Kunde war verärgert."]) assert.equal(isEnglish(text), false, text);
});
