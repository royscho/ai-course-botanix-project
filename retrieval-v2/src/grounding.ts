import { checkDay, clockTimes } from "./dates.ts";
import { localDate, type Email, type Thread } from "./emails.ts";
import type { Claim, Event, Quantity, RawClaim, RawEvent, RawExtraction, Ref, Rejected, Span, ThreadExtraction, Time } from "./schema.ts";
import { findSpan, numberWords, plain, stem } from "./text.ts";
import { unitOf } from "./units.ts";

const squeeze = (text: string) => plain(text).replace(/[^\p{L}\p{N}]/gu, "");

/** Every number a text states, in digits or in words. */
export function numbersIn(text: string): Set<number> {
  const found = new Set<number>();
  for (const [digits] of plain(text).matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) found.add(Number(digits.replaceAll(",", "")));
  for (const word of plain(text).split(/[^a-z]+/)) if (word in numberWords) found.add(numberWords[word]!);
  return found;
}

const mentionsUnit = (text: string, unit: string) => {
  const wanted = unitOf(unit).base;
  return plain(text).split(/[^\p{L}]+/u).some((word) => word && unitOf(word).base === wanted) || (wanted === "month" && /\bmonth/.test(plain(text)));
};

/** What the model read is only kept when the words, numbers, days and names are really in the thread. */
export function ground(raw: RawExtraction, thread: Thread, owner: string): ThreadExtraction {
  const emails = new Map(thread.emails.map((email) => [email.id, email]));
  const names = squeeze([thread.subject, ...thread.emails.flatMap((email) => [email.body, email.sender.name, email.sender.organization, ...email.to.flatMap((p) => [p.name, p.organization])])].join(" "));
  const result: ThreadExtraction = { claims: [], events: [], rejected: [] };
  const counters = new Map<string, number>();
  const nextId = (message: string, letter: "c" | "e") => {
    const key = `${message}#${letter}`;
    counters.set(key, (counters.get(key) ?? 0) + 1);
    return `${key}${counters.get(key)}`;
  };
  const known = ({ name }: Ref) => {
    const whole = squeeze(name);
    // "Rose project for Hill" is a composed name: each of its words must be there.
    return whole !== "" && (names.includes(whole) || plain(name).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2).every((word) => names.includes(word) || names.includes(stem(word)) || ["project", "for", "the"].includes(word)));
  };

  function spans(item: RawClaim | RawEvent, email: Email, reasons: string[], notes: string[]): Span[] {
    const own = findSpan(email.body, item.quote);
    if (!own) reasons.push("the quote is not in the message");
    const evidence: Span[] = own ? [{ message_id: email.id, quote: own.text, start: own.start, end: own.end, role: "states" }] : [];
    for (const { message_id, quote } of item.context) {
      const other = emails.get(message_id);
      const found = other && findSpan(other.body, quote);
      if (!found) notes.push(`dropped a context quote that is not in ${message_id}`);
      else if (message_id !== email.id) evidence.push({ message_id, quote: found.text, start: found.start, end: found.end, role: "context" });
    }
    return evidence;
  }

  function checkQuantity(quantity: Quantity | null, text: string, notes: string[]): Quantity | null {
    if (!quantity) return null;
    const numbers = numbersIn(text);
    const isRate = quantity.per_unit !== null;
    const fits = Number.isFinite(quantity.value) && quantity.value >= 0 && numbers.has(quantity.value) && mentionsUnit(text, quantity.unit);
    if (!fits) {
      notes.push(`dropped the quantity ${quantity.value} ${quantity.unit}: it is not in the quoted words`);
      return null;
    }
    const perValue = isRate ? (quantity.per_value ?? 1) : null;
    if (isRate && (!mentionsUnit(text, quantity.per_unit!) || !(perValue! > 0) || (perValue !== 1 && !numbers.has(perValue!)))) {
      notes.push(`dropped "per ${quantity.per_unit}": it is not in the quoted words`);
      return { value: quantity.value, unit: quantity.unit, per_value: null, per_unit: null };
    }
    return { ...quantity, per_value: perValue };
  }

  function checkTime(time: Time | null, email: Email, context: string, notes: string[]): Time | null {
    if (!time) return null;
    const words = findSpan(email.body, time.words)?.text ?? (findSpan(context, time.words) ? time.words : null);
    if (words === null) {
      notes.push(`dropped the time: "${time.words}" is not in the thread`);
      return null;
    }
    let { date, clock } = time;
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) date = null;
    // The model works out the day, code has the last word whenever the words allow it.
    const checked = checkDay(words, date ?? localDate(email.sentAt), email.sentAt);
    if (checked === "wrong") {
      notes.push(date ? `dropped the day ${date}: "${words}" does not mean it` : `"${words}" names a day that could not be worked out`);
      date = null;
    } else if (checked) date = checked.date;
    if (clock && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock) || !clockTimes(`${words} ${email.body} ${context}`).has(clock))) {
      notes.push(`dropped the clock time ${clock}: no such time is written`);
      clock = null;
    }
    return date || clock ? { date, clock, words } : null;
  }

  const reject = (kind: "claim" | "event", item: RawClaim | RawEvent, label: string, reasons: string[]) =>
    result.rejected.push({ message_id: item.message_id, kind, label, reasons } satisfies Rejected);

  const seen = new Set<string>();
  for (const item of raw.claims) {
    const label = `${item.predicate}: ${item.subject.name} -> ${item.object?.name ?? item.detail ?? ""}`;
    const email = emails.get(item.message_id);
    if (!email) { reject("claim", item, label, ["the message is not in this thread"]); continue; }
    const reasons: string[] = [];
    const notes: string[] = [];
    const evidence = spans(item, email, reasons, notes);
    const words = evidence.map(({ quote }) => quote).join(" \n ");
    for (const thing of [item.subject, item.object]) if (thing && !known(thing)) reasons.push(`"${thing.name}" is not named in the thread`);
    const shape = shapes[item.predicate];
    if (![shape.subject].flat().includes(item.subject.kind) || (shape.object && item.object?.kind !== shape.object)) reasons.push(`${item.predicate} needs ${[shape.subject].flat().join(" or ")} -> ${shape.object ?? "a value"}`);
    const quantity = checkQuantity(item.quantity, words, notes);
    const time = checkTime(item.time, email, words, notes);
    if (shape.needs === "quantity" && !quantity) reasons.push("it needs an amount that is in the quoted words");
    if (shape.needs === "rate" && !quantity?.per_unit) reasons.push("it needs a rate that is in the quoted words");
    if (shape.needs === "date" && !time?.date) reasons.push("it needs a day that is in the message");
    if (shape.needs === "detail" && !(item.detail && findSpan(email.body, item.detail))) reasons.push("the detail is not in the message");
    if (reasons.length > 0) { reject("claim", item, label, reasons); continue; }
    const key = JSON.stringify([item.message_id, item.predicate, squeeze(item.subject.name), squeeze(item.object?.name ?? ""), quantity, time?.date]);
    if (seen.has(key)) continue;
    seen.add(key);
    const { quote: _quote, context: _context, ...rest } = item;
    result.claims.push({ ...rest, id: nextId(email.id, "c"), quantity, time, evidence, notes } satisfies Claim);
  }
  for (const item of raw.events) {
    const label = `${item.type}: ${item.summary}`;
    const email = emails.get(item.message_id);
    if (!email) { reject("event", item, label, ["the message is not in this thread"]); continue; }
    const reasons: string[] = [];
    const notes: string[] = [];
    const evidence = spans(item, email, reasons, notes);
    if (reasons.length > 0) { reject("event", item, label, reasons); continue; }
    const words = `${evidence.map(({ quote }) => quote).join(" \n ")}`;
    const keep = (things: Ref[]) => things.filter((thing) => known(thing) || (notes.push(`dropped "${thing.name}": it is not named in the thread`), false));
    const fromOutside = email.sender.organization !== owner;
    const { quote: _quote, context: _context, ...rest } = item;
    const key = JSON.stringify([item.message_id, item.type, evidence[0]!.start]);
    if (seen.has(key)) continue;
    seen.add(key);
    const codes = thread.emails.map(({ body }) => body).join("\n");
    result.events.push({
      ...rest,
      id: nextId(email.id, "e"),
      // The mailbox owner receives complaints, it does not make them.
      complaint: fromOutside ? item.complaint : "no",
      participants: keep(item.participants),
      products: keep(item.products.filter(({ kind }) => kind === "product")),
      references: [...new Set(item.references)].filter((code) => /\d/.test(code) && codes.includes(code)),
      quantity: checkQuantity(item.quantity, `${words} ${email.body}`, notes),
      time: checkTime(item.time, email, words, notes),
      evidence,
      notes,
    } satisfies Event);
  }
  return result;
}

const shapes: Record<RawClaim["predicate"], { subject: Ref["kind"] | Ref["kind"][]; object?: Ref["kind"]; needs?: "quantity" | "rate" | "date" | "detail" }> = {
  leads: { subject: "person", object: "project" },
  offers_help: { subject: "person", object: "project" },
  job_title: { subject: "person", needs: "detail" },
  project_for: { subject: "project", object: "organization" },
  project_product: { subject: "project", object: "product" },
  // People also write that the plants will be ready.
  ready_on: { subject: ["project", "product"], needs: "date" },
  target_quantity: { subject: "project", object: "product", needs: "quantity" },
  supplies: { subject: "organization", object: "product" },
  sole_supplier_of: { subject: "organization", object: "product" },
  standing_order: { subject: "organization", object: "product", needs: "rate" },
  yields: { subject: "product", object: "product", needs: "rate" },
};
