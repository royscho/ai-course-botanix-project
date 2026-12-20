import { localDate, weekday, weekdays } from "./emails.ts";
import { plain } from "./text.ts";

const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const month = `(${months.map((name) => `${name.slice(0, 3)}(?:${name.slice(3)})?`).join("|")})`;
const hebrewMonths = ["ינואר", "פברואר", "מרץ|מרס", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const hebrewDay = new RegExp(`(?<![\\d.])(\\d{1,2}) (?:ב|ל)?(${hebrewMonths.join("|")})(?!\\p{L})(?:,? (\\d{4}))?`, "gu");
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const monthIndex = (word: string) => months.findIndex((name) => name.startsWith(word.slice(0, 3)));

/** Calendar days written out in a text, as "month-day" pairs, e.g. "20 April" -> "04-20". */
export function writtenDays(text: string): { monthDay: string; year: number | null }[] {
  const found: { monthDay: string; year: number | null }[] = [];
  const add = (day: string, name: string, year?: string) =>
    found.push({ monthDay: `${String(monthIndex(name) + 1).padStart(2, "0")}-${day.padStart(2, "0")}`, year: year ? Number(year) : null });
  const source = plain(text);
  for (const m of source.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${month}\\b(?:,? (\\d{4}))?`, "g"))) add(m[1]!, m[2]!, m[3]);
  for (const m of source.matchAll(new RegExp(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?:,? (\\d{4}))?`, "g"))) add(m[2]!, m[1]!, m[3]);
  for (const m of source.matchAll(hebrewDay)) found.push({ monthDay: `${String(hebrewMonths.findIndex((names) => names.split("|").includes(m[2]!)) + 1).padStart(2, "0")}-${m[1]!.padStart(2, "0")}`, year: m[3] ? Number(m[3]) : null });
  for (const m of source.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) found.push({ monthDay: `${m[2]}-${m[3]}`, year: Number(m[1]) });
  return found;
}

/** The text without its written days, so that "20 April" is not taken for the number 20. A year stays. */
export function withoutDays(text: string): string {
  const name = months.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join("|");
  return text.replace(hebrewDay, (_, _day, _month, year?: string) => ` ${year ?? ""} `)
    .replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${name})\\b|\\b(?:${name}) \\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi"), " ");
}

/** The days that "Wednesday", "yesterday" or "tomorrow" can mean in a message: the nearest before and after it was sent. */
export function relativeDays(text: string, sentAt: string): string[] {
  const sent = localDate(sentAt);
  const source = plain(text);
  const near = Array.from({ length: 15 }, (_, i) => addDays(sent, i - 7));
  return near.filter((date) => new RegExp(`\\b${weekday(date).toLowerCase()}\\b`).test(source) || (date === addDays(sent, -1) && /\byesterday\b/.test(source)) || (date === addDays(sent, 1) && /\btomorrow\b/.test(source)));
}

/**
 * Works out the day that words such as "tomorrow" or "20 April" mean in a message. "wrong" means the words
 * name a day but not this one. null means that the words alone do not settle it.
 */
export function checkDay(words: string, date: string, sentAt: string): { date: string } | "wrong" | null {
  const sent = localDate(sentAt);
  const text = plain(words);
  const written = writtenDays(text)[0];
  if (written) {
    if (date.slice(5) !== written.monthDay || (written.year && Number(date.slice(0, 4)) !== written.year)) return "wrong";
    return Math.abs(Date.parse(date) - Date.parse(sent)) < 300 * 86_400_000 ? { date } : "wrong";
  }
  if (/\btomorrow\b/.test(text)) return { date: addDays(sent, 1) };
  if (/\byesterday\b/.test(text)) return { date: addDays(sent, -1) };
  if (/\b(today|this (morning|afternoon|evening)|tonight|just (arrived|now))\b/.test(text)) return { date: sent };
  const named = weekdays.find((day) => new RegExp(`\\b${day.toLowerCase()}\\b`).test(text));
  if (named) return weekday(date) === named && Math.abs(Date.parse(date) - Date.parse(sent)) <= 8 * 86_400_000 ? { date } : "wrong";
  return null;
}

const hourWords = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** Every clock time a text can mean. "at 3" may be 03:00 or 15:00, so both are listed. */
export function clockTimes(text: string): Set<string> {
  const found = new Set<string>();
  const add = (hour: number, minute: number, half?: string) => {
    if (hour > 24 || minute > 59) return;
    const put = (h: number) => found.add(`${String(h % 24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
    if (half?.startsWith("p")) put(hour < 12 ? hour + 12 : hour);
    else if (half?.startsWith("a")) put(hour === 12 ? 0 : hour);
    else {
      put(hour);
      if (hour < 12) put(hour + 12);
    }
  };
  const source = plain(text);
  if (/\b(noon|midday)\b/.test(source)) found.add("12:00");
  if (/\bmidnight\b/.test(source)) found.add("00:00");
  for (const m of source.matchAll(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\b)?/g)) add(Number(m[1]), Number(m[2]), m[3]);
  for (const m of source.matchAll(/\b(\d{1,2})\s*([ap]\.?m)\b/g)) add(Number(m[1]), 0, m[2]);
  for (const m of source.matchAll(/\b(?:at|by|until|to|from|before|after|around|about)\s+(\d{1,2})\b(?![:\d]|\s*(?:[ap]\.?m|%|[a-z]*(?:kg|seed|gram|g\b)))/g)) add(Number(m[1]), 0);
  hourWords.forEach((word, index) => {
    if (new RegExp(`\\b(?:at|by|until|before|after)\\s+${word}\\b`).test(source)) add(index + 1, 0);
    if (new RegExp(`\\bhalf past ${word}\\b`).test(source)) add(index + 1, 30);
    if (new RegExp(`\\bquarter past ${word}\\b`).test(source)) add(index + 1, 15);
  });
  return found;
}

/** How many months a text speaks of without saying the number: "January–March" and "the first quarter" are 3. */
export function monthsSpanned(text: string): Set<number> {
  const found = new Set<number>();
  const source = hebrewMonths.reduce((all, names, i) => all.replace(new RegExp(names, "g"), ` ${months[i]} `), text.toLowerCase());
  const range = new RegExp(`\\b${month}\\b(?:\\s+\\d{4})?\\s*(?:-|–|—|to|through|until|till|עד)\\s*(?:the end of\\s+)?${month}\\b`, "g");
  for (const [, from, to] of source.matchAll(range)) found.add(((monthIndex(to!) - monthIndex(from!) + 12) % 12) + 1);
  const named = new Set([...source.matchAll(new RegExp(`\\b${month}\\b`, "g"))].map(([, name]) => monthIndex(name!)));
  if (named.size > 1) found.add(named.size);
  if (/\bquarter(ly)?\b|רבעון/.test(source)) found.add(3);
  return found;
}
