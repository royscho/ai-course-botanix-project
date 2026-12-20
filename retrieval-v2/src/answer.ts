import { z } from "zod";
import type { Calculation } from "./calc.ts";
import { clockTimes, relativeDays, withoutDays, writtenDays } from "./dates.ts";
import { displayPerson, localDate, sentText, type Dataset, type Email } from "./emails.ts";
import type { Conflict, Graph } from "./graph.ts";
import { numbersIn } from "./grounding.ts";
import type { Usage } from "./provider.ts";
import { findSpan, isEnglish, isHebrew, numberWords, plain } from "./text.ts";
import type { Aggregate, Ledger } from "./tools.ts";
import { round } from "./units.ts";

const evidence = z.array(z.object({ message_id: z.string(), quote: z.string().describe("Exact words from that message. Keep the original language.") }));
export const draftSchema = z.object({
  status: z.enum(["answered", "partial", "no_answer", "needs_clarification"]).describe("partial: a part of the question itself stays open. no_answer: the emails do not say what is asked. needs_clarification: a name fits several people or things and the answer depends on which."),
  conclusion: z.string().min(1).describe("The answer in one to four sentences, in the language of the question. Only what the findings show."),
  findings: z.array(z.object({
    statement: z.string().min(1).describe("One step towards the answer."),
    kind: z.enum(["fact", "computed", "inference"]).describe("fact: a message says it. computed: from calculate or aggregate. inference: follows from several facts, but no message says it."),
    evidence,
    result_ids: z.array(z.string()).describe('Results this rests on: "calc-1", "agg-1", one group of a count such as "agg-1.late_delivery", the contacts "mail-1", or the id of a claim or event such as "MSG-900#e1". Their messages are cited and quoted for you, so a long list needs no quotes of its own. Empty if none.'),
  })),
  conflicts: z.array(z.object({ description: z.string().min(1).describe("Both sides, which one you follow and why, or that it stays open."), evidence })).describe("Messages that disagree. Empty if none."),
  missing: z.array(z.string()).describe("What the emails do not say and the reader should know. Empty if nothing."),
});
export type Draft = z.infer<typeof draftSchema>;

export type Citation = { message_id: string; quote: string; field: "body" | "subject" | "sender" | "recipients" | "sent_at"; start: number | null };
export type Finding = { statement: string; kind: Draft["findings"][number]["kind"]; evidence: Citation[]; results: string[] };
export type Status = Draft["status"] | "error";
export type TraceStep = { step: number; tool: string; input: unknown; ok: boolean; repeated: boolean; note: string; total: number | null; truncated: boolean; messages: string[]; preview: string; ms: number };
export type Answer = {
  question: string;
  status: Status;
  conclusion: string;
  findings: Finding[];
  conflicts: { description: string; status: Conflict["status"] | "reported"; evidence: Citation[] }[];
  missing: string[];
  calculations: Calculation[];
  counts: { id: string; metric: string; group_by: string; total: number; groups: { name: string; value: number; messages: string[] }[] }[];
  coverage: { messages: number; messages_read_by_graph: number; messages_seen: number; text_searches: number; cut_results: string[]; threads_not_in_graph: string[] };
  checks: { passed: boolean; repairs: number; problems: string[]; review: string[] };
  trace: TraceStep[];
  error: { kind: string; message: string } | null;
  run: { model: string; mode: string; steps: number; tool_calls: number; usage: Usage; seconds: number };
};

type Checked = { problems: string[]; review: string[]; findings: Finding[]; conflicts: Answer["conflicts"]; badFindings: Set<number> };

/** Finds a quote in the body, or in the subject, sender, recipients or time of the message. */
export function cite(email: Email, quote: string): Citation | null {
  const inBody = findSpan(email.body, quote);
  if (inBody) return { message_id: email.id, quote: inBody.text, field: "body", start: inBody.start };
  for (const [field, text] of [["subject", email.subject], ["sender", displayPerson(email.sender)], ["recipients", email.to.map(displayPerson).join(", ")], ["sent_at", email.sentAt]] as const) {
    const found = findSpan(text, quote);
    if (found) return { message_id: email.id, quote: found.text, field, start: null };
  }
  // The tools show the time as "Monday 2020-03-30 09:05". A part of it that has the date is enough.
  const shown = plain(quote).replace(/^[^\p{L}\d]*sent\b[^\p{L}\d]*|[^\p{L}\d]+$/gu, "");
  if (/\d{4}-\d{2}-\d{2}/.test(shown) && plain(sentText(email)).includes(shown)) return { message_id: email.id, quote: email.sentAt, field: "sent_at", start: null };
  return null;
}

const tooStrong = /" is too strong, because/;
const keepTime = 'Keep the time and write it as the message does, with "by".';

type Support = { text: string; numbers: Set<number>; days: Set<string>; /** Whole days between any two dates of the cited messages. */ gaps: Set<number>; clocks: Set<string>; messages: Set<string> };

/**
 * Checks a draft against what the tools returned. Code can prove that a source was seen, that a quote is exact and that
 * numbers, days, times and names occur in the cited messages. Whether the words really mean what is claimed needs a reader:
 * those cases are listed in `review`.
 */
export function checkDraft(draft: Draft, { graph, ledger, question }: { graph: Graph; ledger: Ledger; question: string }): Checked {
  const problems: string[] = [];
  const review: string[] = [];
  const badFindings = new Set<number>();
  const { dataset } = graph;

  const citations = (list: Draft["findings"][number]["evidence"], where: string): { found: Citation[]; failed: boolean } => {
    const found: Citation[] = [];
    let failed = false;
    for (const { message_id: written, quote } of list) {
      // "MSG-005#e1" names an event of MSG-005. The quote is still checked against the message.
      const message_id = written.split("#")[0]!;
      const email = dataset.byId.get(message_id);
      let problem = "";
      if (!email) problem = `${message_id} does not exist.`;
      else if (!ledger.messages.has(message_id)) problem = `No tool returned ${message_id} in this run. Look it up or remove it.`;
      else {
        const citation = cite(email, quote);
        if (citation) found.push(citation);
        else {
          const known = [...ledger.items].filter((item) => item.startsWith(`${message_id}#`)).flatMap((item) => stated(graph, item)).filter((c) => c.message_id === message_id);
          problem = `These words are not in ${message_id}: "${quote.slice(0, 80)}". Copy them exactly${known.length ? `, for example: ${[...new Set(known.map((c) => `"${c.quote}"`))].slice(0, 2).join(" or ")}, or put ${[...ledger.items].find((item) => item.startsWith(`${message_id}#`))} in result_ids` : ""}.`;
        }
      }
      if (problem) {
        problems.push(`${where}: ${problem}`);
        failed = true;
      }
    }
    return { found, failed };
  };

  const supportOf = (ids: Iterable<string>, results: string[]): Support => {
    const support: Support = { text: question, numbers: numbersIn(question), days: new Set(writtenDays(question).map(({ monthDay }) => monthDay)), gaps: new Set(), clocks: clockTimes(question), messages: new Set(ids) };
    for (const id of support.messages) {
      const email = dataset.byId.get(id)!;
      support.text += `\n${email.subject}\n${email.body}\n${[email.sender, ...email.to].map((p) => `${p.name} ${graph.name(`organization:${p.organization}`)} ${p.organization}`).join(" ")}`;
      for (const n of numbersIn(email.body)) support.numbers.add(n);
      for (const { monthDay } of writtenDays(email.body)) support.days.add(monthDay);
      for (const clock of clockTimes(email.body)) support.clocks.add(clock);
      support.days.add(localDate(email.sentAt).slice(5));
      for (const date of relativeDays(email.body, email.sentAt)) support.days.add(date.slice(5));
      support.numbers.add(Number(email.sentAt.slice(0, 4)));
      support.clocks.add(email.sentAt.slice(11, 16));
      for (const item of [...graph.claims.values(), ...graph.events.values()]) {
        if (item.message_id !== id) continue;
        if (item.time?.date) support.days.add(item.time.date.slice(5));
        if (item.time?.clock) support.clocks.add(item.time.clock);
      }
    }
    for (const result of results) {
      const [id, group] = splitResult(result);
      const calculation = ledger.calculations.get(id);
      for (const step of calculation?.steps ?? []) for (const n of numbersIn(step.expression)) support.numbers.add(n);
      if (calculation) for (const n of numbersIn(calculation.result.text)) support.numbers.add(n);
      for (const operand of calculation?.operands ?? []) support.numbers.add(operand.value);
      const aggregate = ledger.aggregates.get(id);
      if (aggregate) {
        support.numbers.add(aggregate.total).add(aggregate.groups.length);
        for (const g of aggregate.groups) if (!group || plain(g.name) === plain(group)) for (const n of [g.value, ...Object.values(g.types ?? {})]) support.numbers.add(n);
        for (const n of Object.values(aggregate.types ?? {})) support.numbers.add(n);
        support.text += `\n${aggregate.groups.map(({ name, customers }) => [name, ...customers].join(" ")).join("\n")}`;
      }
    }
    support.numbers.add(support.messages.size);
    const dates = [...new Set([...support.messages].flatMap((id) => [localDate(dataset.byId.get(id)!.sentAt), ...relativeDays(dataset.byId.get(id)!.body, dataset.byId.get(id)!.sentAt), ...[...graph.claims.values(), ...graph.events.values()].filter(({ message_id }) => message_id === id).flatMap(({ time }) => time?.date ?? [])]))].map((date) => Date.parse(date) / 86_400_000);
    for (const a of dates) for (const b of dates) if (a > b) support.gaps.add(a - b);
    return support;
  };

  /** Where a value stands among the messages of this run, so that a repair needs no new search. */
  const seenIn = (has: (email: Email) => boolean) => {
    const ids = [...ledger.messages].filter((id) => has(dataset.byId.get(id)!)).sort();
    return ids.length > 0 && ids.length <= 4 ? ` (it is in ${ids.join(", ")})` : "";
  };
  const unsupported = (statement: string, support: Support): string[] => {
    const wrong: string[] = [];
    // Ids and codes must appear as a whole, so PU-318 cannot pass as PU-317.
    const codes = statement.match(/\b[A-Za-z]{1,5}-\d+(?:#[ce]\d+)?\b/g) ?? [];
    for (const code of codes) {
      const known = /#/.test(code) ? ledger.items.has(code) : ledger.messages.has(code) || ledger.calculations.has(code) || ledger.aggregates.has(code) || plain(support.text).includes(plain(code));
      if (!known) wrong.push(`"${code}" is not in the cited messages`);
    }
    let rest = codes.reduce((text, code) => text.replace(code, " "), statement);
    for (const { monthDay } of writtenDays(rest)) if (!support.days.has(monthDay)) wrong.push(`the day ${monthDay} (month-day) is not in the cited messages${seenIn((email) => localDate(email.sentAt).slice(5) === monthDay || writtenDays(email.body).some((day) => day.monthDay === monthDay))}`);
    rest = withoutDays(rest);
    const clocks = rest.match(/\b\d{1,2}:\d{2}(?:\s*[ap]\.?m\b)?|\b\d{1,2}\s*[ap]\.?m\b|\b(?:noon|midday|midnight)\b/gi) ?? [];
    for (const clock of clocks) {
      if (![...clockTimes(clock)].some((time) => support.clocks.has(time))) wrong.push(`the time "${clock}" is not in the cited messages${seenIn((email) => [...clockTimes(clock)].some((time) => clockTimes(email.body).has(time)))}`);
      rest = rest.replace(clock, " ");
    }
    // The days between two cited messages can be checked without a calculation.
    for (const [words, n] of rest.matchAll(/\b(\d+)(?= calendar)?[- ](?:calendar )?days?\b/gi)) if (support.gaps.has(Number(n))) rest = rest.replace(words, " ");
    for (const [words, clock] of statement.matchAll(/\b(?:until|only(?: \w+){0,2} (?:at|by)) (\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\b)?|noon|midday)/gi)) {
      const said = [...support.text.matchAll(/\b(by|until|till|at|from|after|before|since|around|about) (\d{1,2}(?::\d{2})?(?:\s*[ap]\.?m\b)?|noon|midday)/gi)].filter(([, , other]) => [...clockTimes(other!)].some((time) => clockTimes(clock!).has(time)));
      if (said.length > 0 && said.every(([, word]) => word!.toLowerCase() === "by")) wrong.push(`"${words}" is too strong, because the message says "by ${said[0]![2]}", and it can have been earlier`);
    }
    for (const [digits] of rest.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?/g)) {
      const value = Number(digits.replaceAll(",", ""));
      const decimals = digits.split(".")[1]?.length ?? 0;
      const close = [...support.numbers].some((n) => n === value || Number(n.toFixed(decimals)) === value || round(n * 1000) === value || round(n / 1000) === value);
      if (!close) wrong.push(`the number ${digits} is not in the cited messages or results${seenIn((email) => numbersIn(email.body).has(value)) || " (if you worked it out, call calculate first and put its id in result_ids)"}`);
    }
    for (const word of plain(rest).split(/[^a-z]+/)) {
      const value = numberWords[word];
      if (value !== undefined && value > 1 && !support.numbers.has(value)) review.push(`"${word}" in "${statement.slice(0, 70)}" is not counted or quoted anywhere`);
    }
    for (const node of graph.nodes.values()) {
      if ((node.kind !== "person" && node.kind !== "organization") || node.alternatives) continue;
      if (node.id === `organization:${dataset.owner}`) continue;
      const mentioned = new RegExp(`(?<![\\p{L}\\p{N}])${node.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u");
      const squeeze = (text: string) => plain(text).replace(/[^\p{L}\p{N}]/gu, "");
      if (mentioned.test(statement) && !squeeze(support.text).includes(squeeze(node.name))) wrong.push(`${node.name} is not in the cited messages${seenIn((email) => squeeze(`${email.body} ${email.sender.name} ${email.sender.organization}`).includes(squeeze(node.name)))}`);
    }
    return [...new Set(wrong)];
  };

  const findings: Finding[] = [];
  const allMessages = new Set<string>();
  const allResults = new Set<string>();
  draft.findings.forEach((finding, index) => {
    const where = `Finding ${index + 1}`;
    const before = problems.length;
    // The id of a count or a calculation among the messages is in the wrong place, but it is clear what it means.
    const isResult = ({ message_id }: { message_id: string }) => ledger.aggregates.has(splitResult(message_id)[0]) || ledger.calculations.has(splitResult(message_id)[0]);
    const { found } = citations(finding.evidence.filter((item) => !isResult(item)), where);
    const named = [...finding.result_ids, ...finding.evidence.filter(isResult).map(({ message_id }) => message_id)];
    const results: string[] = [];
    for (const result of new Set([...named, ...calculatedHere(finding.statement, named, ledger)])) {
      const [id, group] = splitResult(result);
      const aggregate = ledger.aggregates.get(id);
      const calculation = ledger.calculations.get(id);
      if (ledger.items.has(result)) {
        found.push(...stated(graph, result));
        continue;
      }
      // The id of a message belongs in evidence. When its quote is there too, nothing is wrong.
      if (dataset.byId.has(result) && found.some(({ message_id }) => message_id === result)) continue;
      // The id of a person, company or product proves nothing and does no harm beside a quote.
      if (graph.nodes.has(result) && !dataset.byId.has(result) && found.length > 0) continue;
      const part = group && aggregate ? aggregate.groups.find(({ name }) => plain(name) === plain(group)) : undefined;
      if (!aggregate && !calculation) problems.push(`${where}: there is no result "${result}" in this run.`);
      else if (aggregate && group && group !== "total" && !part) problems.push(`${where}: ${id} has no group "${group}". It has ${aggregate.groups.slice(0, 12).map(({ name }) => name).join(", ")}.`);
      else {
        results.push(result);
        // Every counted message is cited with the words that were counted.
        const quoted = new Set(found.map(({ message_id }) => message_id));
        // A statement about some groups of a count rests on these groups, not on everything that was counted.
        const named = aggregate && !part ? aggregate.groups.filter(({ name }) => plain(finding.statement).includes(plain(name)) || plain(finding.statement).includes(plain(name.replaceAll("_", " ")))) : [];
        const members = part?.members ?? (named.length ? named.flatMap((g) => g.members) : aggregate?.members) ?? [];
        for (const item of members) if (!quoted.has(item.split("#")[0]!)) found.push(...stated(graph, item));
        if (aggregate?.group_by === "contact") found.push(...headersOf(aggregate, part?.name ?? null, finding.statement, dataset).filter(({ message_id }) => !quoted.has(message_id)));
        for (const operand of calculation?.operands ?? []) found.push(...sourcesOf(operand, graph, ledger));
      }
    }
    if (found.length === 0 && problems.length === before) problems.push(`${where}: it has no evidence. Every finding needs a message with a quote, or a result.`);
    const unique = [...new Map(found.map((c) => [`${c.message_id}|${c.field}|${c.quote}`, c])).values()];
    const ids = new Set(unique.map(({ message_id }) => message_id));
    const wrongs = unsupported(finding.statement, supportOf(ids, results));
    for (const wrong of wrongs) problems.push(`${where}: ${wrong}. ${tooStrong.test(wrong) ? keepTime : "Cite the message that says it, or leave it out."}`);
    // Nothing was calculated for it, and every number in it stands in its messages. Then it is a conclusion.
    const kind = finding.kind === "computed" && results.length === 0 ? "inference" : finding.kind;
    if (problems.length > before) badFindings.add(index);
    else {
      for (const id of ids) allMessages.add(id);
      for (const result of results) allResults.add(result);
      const overlap = plain(finding.statement).split(/[^\p{L}\p{N}]+/u).some((word) => word.length > 3 && plain(unique.map(({ quote }) => quote).join(" ")).includes(word.slice(0, 5)));
      if (!overlap && results.length === 0 && !isHebrew(finding.statement)) review.push(`${where}: its words and its quotes have nothing in common. Check that they mean the same.`);
      if (kind === "inference") review.push(`${where}: this is a conclusion from several messages. No message says it.`);
    }
    findings.push({ statement: finding.statement, kind, evidence: unique, results });
  });

  const conflicts: Answer["conflicts"] = draft.conflicts.map(({ description, evidence: list }, index) => {
    const { found } = citations(list, `Conflict ${index + 1}`);
    if (new Set(found.map(({ message_id }) => message_id)).size < 2) problems.push(`Conflict ${index + 1}: quote at least two messages, one for each side. If nothing disagrees, leave it out.`);
    for (const { message_id } of found) allMessages.add(message_id);
    return { description, status: "reported" as const, evidence: found };
  });

  const { status, missing } = draft;
  if (status === "answered" && findings.length === 0) problems.push("An answer needs at least one finding with evidence.");
  if (status !== "answered" && missing.length === 0) problems.push(`For ${status}, say in missing what is not known.`);
  if (status === "no_answer" && ledger.textSearches.length === 0) problems.push("Before no_answer, use searchEmails to look for it in the original messages.");
  if (badFindings.size === 0 && problems.length === 0) {
    for (const wrong of unsupported(draft.conclusion, supportOf(allMessages, [...allResults]))) problems.push(`Conclusion: ${wrong}. ${tooStrong.test(wrong) ? keepTime : "Add a finding that shows it, or leave it out."}`);
  }
  for (const conflict of ledger.conflicts.values()) {
    if (!isRelevant(conflict, allMessages)) continue;
    const told = conflicts.some(({ evidence: cited }) => conflict.sides.every(({ messages }) => cited.some(({ message_id }) => messages.includes(message_id))));
    if (told) continue;
    if (conflict.status === "unresolved") problems.push(`The messages disagree about ${conflict.kind} (${conflict.id}) and you rest on one side. Report both sides in conflicts.`);
    conflicts.push({ description: `${conflict.sides.map(({ says }) => says).join(" / ")}. ${conflict.why}`, status: conflict.status, evidence: conflict.sides.flatMap(({ item }) => stated(graph, item)) });
  }
  if (isHebrew(draft.conclusion) !== isHebrew(question) || (!isHebrew(question) && isEnglish(question) && !isEnglish(draft.conclusion))) problems.push(`Answer in the language of the question (${isHebrew(question) ? "Hebrew" : "English"}).`);
  return { problems: [...new Set(problems)], review: [...new Set(review)], findings, conflicts, badFindings };
}

/** Hours and minutes that no cited message says and no tool worked out. "At 3" is a time of day and does not support "three hours". */
export function hoursNotShown({ conclusion, findings }: Draft, question: string, cited: string[], { calculations }: Ledger, dataset: Dataset): string[] {
  const spells = (text: string) => [...plain(text).matchAll(/\b(\d+(?:\.\d+)?|[a-z]+)[- ](hour|minute)s?\b/g)].flatMap(([, n, unit]) => (/\d/.test(n!) ? [`${Number(n)} ${unit}`] : n! in numberWords ? [`${numberWords[n!]} ${unit}`] : []));
  const shown = new Set(spells([question, ...cited.map((id) => dataset.byId.get(id)!.body), ...[...calculations.values()].flatMap(({ result, steps }) => [result.text, ...steps.map(({ expression }) => expression)])].join("\n")));
  // A sentence that names both times shows where its hours come from.
  const named = (text: string) => {
    const times = [...clockTimes(text)].map((time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
    return new Set(times.flatMap((a) => times.filter((b) => b > a).flatMap((b) => [`${(b - a) / 60} hour`, `${b - a} minute`])));
  };
  const clear = new Set(findings.flatMap(({ statement }) => [...named(statement)]));
  return [...new Set([conclusion, ...findings.map(({ statement }) => statement)].flatMap((text) => spells(text).filter((spell) => !shown.has(spell) && !clear.has(spell) && !named(text).has(spell))))].map((spell) => `${spell}${spell.startsWith("1 ") ? "" : "s"}`);
}

/** A day that only the conclusion names is often the day something was due, not the day it happened. */
export function daysOnlyInConclusion({ conclusion, findings, conflicts }: Draft, question: string): string[] {
  const told = new Set(writtenDays([question, ...findings.map(({ statement }) => statement), ...conflicts.map(({ description }) => description)].join("\n")).map(({ monthDay }) => monthDay));
  return [...new Set(writtenDays(conclusion).map(({ monthDay }) => monthDay))].filter((day) => !told.has(day));
}
/** A calculation of this run whose result stands in the sentence with its unit, when the draft forgot to name it. */
function calculatedHere(statement: string, named: string[], ledger: Ledger): string[] {
  if (named.some((id) => ledger.calculations.has(splitResult(id)[0]))) return [];
  const written = plain(statement).replaceAll(",", "");
  return [...ledger.calculations.values()].filter(({ steps }) => steps.some(({ value, unit }) => {
    const name = unit.split("/")[0]!;
    return name !== "" && new RegExp(`(?<![\\d.])${String(value).replace(".", "\\.")} ?${name.replace(/[^\p{L}%]/gu, "")}`, "u").test(written);
  })).slice(-1).map(({ id }) => id);
}
/** Who wrote to whom stands in the head of a message. A sentence that names some contacts rests on their messages only. */
function headersOf({ groups }: Aggregate, only: string | null, statement: string, dataset: Dataset): Citation[] {
  const word = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${plain(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u").test(plain(statement));
  // The name of the company whose mail this is says nothing about which contact is meant, and their number means all of them.
  const own = plain(dataset.owner);
  const named = groups.filter(({ name, customers }) => (only ? name === only : [name, ...customers].some((n) => plain(n) !== own && word(n))));
  return (named.length > 0 && (only || !numbersIn(statement).has(groups.length)) ? named : groups).flatMap(({ name, messages }) => messages.flatMap((id) => cite(dataset.byId.get(id)!, name) ?? []));
}
/** The quotes behind a value: of its claim or event, of what was counted, or of the calculation it was taken from. */
function sourcesOf({ ref, messages }: Calculation["operands"][number], graph: Graph, ledger: Ledger): Citation[] {
  const letter = ref.endsWith(".sent") ? graph.dataset.byId.get(messages[0]!) : undefined;
  if (letter) return [{ message_id: letter.id, quote: letter.sentAt, field: "sent_at", start: null }];
  const own = stated(graph, ref.replace(/ \(.*\)$|\.(time|quantity)$/, ""));
  if (own.length > 0) return own;
  const [id] = splitResult(ref);
  // A calculation can only use earlier ones, so this ends.
  const earlier = ledger.calculations.get(id);
  if (earlier) return earlier.operands.flatMap((operand) => sourcesOf(operand, graph, ledger));
  return (ledger.aggregates.get(id)?.members ?? []).filter((item) => messages.includes(item.split("#")[0]!)).flatMap((item) => stated(graph, item));
}
const splitResult = (result: string): [string, string | null] => {
  const dot = result.indexOf(".");
  return dot < 0 ? [result, null] : [result.slice(0, dot), result.slice(dot + 1)];
};
/** A conflict matters when the answer rests on the very message of one of its sides. */
const isRelevant = (conflict: Conflict, cited: Set<string>) => conflict.sides.some(({ item }) => cited.has(item.split("#")[0]!));
const stated = (graph: Graph, item: string): Citation[] => (graph.claims.get(item) ?? graph.events.get(item))?.evidence.map(({ message_id, quote, start }) => ({ message_id, quote, field: "body" as const, start })) ?? [];
