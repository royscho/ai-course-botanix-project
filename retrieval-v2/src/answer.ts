import { z } from "zod";
import type { Calculation } from "./calc.ts";
import { clockTimes, writtenDays } from "./dates.ts";
import { displayPerson, localDate, type Email } from "./emails.ts";
import type { Conflict, Graph } from "./graph.ts";
import { numbersIn } from "./grounding.ts";
import type { Usage } from "./provider.ts";
import { findSpan, isHebrew, numberWords, plain } from "./text.ts";
import type { Ledger } from "./tools.ts";
import { round } from "./units.ts";

const evidence = z.array(z.object({ message_id: z.string(), quote: z.string().describe("Exact words from that message. Keep the original language.") }));
export const draftSchema = z.object({
  status: z.enum(["answered", "partial", "no_answer", "needs_clarification"]).describe("partial: a part of the question itself stays open. no_answer: the emails do not say what is asked. needs_clarification: a name fits several people or things and the answer depends on which."),
  conclusion: z.string().min(1).describe("The answer in one to four sentences, in the language of the question. Only what the findings show."),
  findings: z.array(z.object({
    statement: z.string().min(1).describe("One step towards the answer."),
    kind: z.enum(["fact", "computed", "inference"]).describe("fact: a message says it. computed: from calculate or aggregate. inference: follows from several facts, but no message says it."),
    evidence,
    result_ids: z.array(z.string()).describe('Results this rests on: "calc-1", "agg-1", one group of a count such as "agg-1.late_delivery", or the id of a claim or event. Their messages are cited for you. Empty if none.'),
  })),
  conflicts: z.array(z.object({ description: z.string().min(1).describe("Both sides, which one you follow and why, or that it stays open."), evidence })).describe("Messages that disagree. Empty if none."),
  missing: z.array(z.string()).describe("What the emails do not say and the reader should know. Empty if nothing."),
});
export type Draft = z.infer<typeof draftSchema>;

export type Citation = { message_id: string; quote: string; field: "body" | "subject" | "sender" | "sent_at"; start: number | null };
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

/** Finds a quote in the body, or in the subject, sender or time of the message. */
export function cite(email: Email, quote: string): Citation | null {
  const inBody = findSpan(email.body, quote);
  if (inBody) return { message_id: email.id, quote: inBody.text, field: "body", start: inBody.start };
  for (const [field, text] of [["subject", email.subject], ["sender", displayPerson(email.sender)], ["sent_at", email.sentAt]] as const) {
    const found = findSpan(text, quote);
    if (found) return { message_id: email.id, quote: found.text, field, start: null };
  }
  return null;
}

type Support = { text: string; numbers: Set<number>; days: Set<string>; clocks: Set<string>; messages: Set<string> };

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
          problem = `These words are not in ${message_id}: "${quote.slice(0, 80)}". Copy them exactly${known.length ? `, for example: ${[...new Set(known.map((c) => `"${c.quote}"`))].slice(0, 2).join(" or ")}` : ""}.`;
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
    const support: Support = { text: question, numbers: numbersIn(question), days: new Set(writtenDays(question).map(({ monthDay }) => monthDay)), clocks: clockTimes(question), messages: new Set(ids) };
    for (const id of support.messages) {
      const email = dataset.byId.get(id)!;
      support.text += `\n${email.subject}\n${email.body}\n${[email.sender, ...email.to].map((p) => `${p.name} ${graph.name(`organization:${p.organization}`)} ${p.organization}`).join(" ")}`;
      for (const n of numbersIn(email.body)) support.numbers.add(n);
      for (const { monthDay } of writtenDays(email.body)) support.days.add(monthDay);
      for (const clock of clockTimes(email.body)) support.clocks.add(clock);
      support.days.add(localDate(email.sentAt).slice(5));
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
        for (const g of aggregate.groups) if (!group || plain(g.name) === plain(group)) support.numbers.add(g.value);
        support.text += `\n${aggregate.groups.map(({ name, customers }) => [name, ...customers].join(" ")).join("\n")}`;
      }
    }
    support.numbers.add(support.messages.size);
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
    for (const { monthDay } of writtenDays(rest)) if (!support.days.has(monthDay)) wrong.push(`the day ${monthDay} (month-day) is not in the cited messages`);
    const months = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
    rest = rest.replace(new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${months})\\b|\\b(?:${months}) \\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, "gi"), " ");
    const clocks = rest.match(/\b\d{1,2}:\d{2}(?:\s*[ap]\.?m\b)?|\b\d{1,2}\s*[ap]\.?m\b|\b(?:noon|midday|midnight)\b/gi) ?? [];
    for (const clock of clocks) {
      if (![...clockTimes(clock)].some((time) => support.clocks.has(time))) wrong.push(`the time "${clock}" is not in the cited messages${seenIn((email) => [...clockTimes(clock)].some((time) => clockTimes(email.body).has(time)))}`);
      rest = rest.replace(clock, " ");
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
        for (const operand of calculation?.operands ?? []) found.push(...sourcesOf(operand, graph, ledger));
      }
    }
    if (found.length === 0 && problems.length === before) problems.push(`${where}: it has no evidence. Every finding needs a message with a quote, or a result.`);
    if (finding.kind === "computed" && results.length === 0) problems.push(`${where}: it is marked computed but names no calculate or aggregate result.`);
    const unique = [...new Map(found.map((c) => [`${c.message_id}|${c.field}|${c.quote}`, c])).values()];
    const ids = new Set(unique.map(({ message_id }) => message_id));
    for (const wrong of unsupported(finding.statement, supportOf(ids, results))) problems.push(`${where}: ${wrong}. Cite the message that says it, or leave it out.`);
    if (problems.length > before) badFindings.add(index);
    else {
      for (const id of ids) allMessages.add(id);
      for (const result of results) allResults.add(result);
      const overlap = plain(finding.statement).split(/[^\p{L}\p{N}]+/u).some((word) => word.length > 3 && plain(unique.map(({ quote }) => quote).join(" ")).includes(word.slice(0, 5)));
      if (!overlap && results.length === 0 && !isHebrew(finding.statement)) review.push(`${where}: its words and its quotes have nothing in common. Check that they mean the same.`);
      if (finding.kind === "inference") review.push(`${where}: this is a conclusion from several messages. No message says it.`);
    }
    findings.push({ statement: finding.statement, kind: finding.kind, evidence: unique, results });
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
    for (const wrong of unsupported(draft.conclusion, supportOf(allMessages, [...allResults]))) problems.push(`Conclusion: ${wrong}. Add a finding that shows it, or leave it out.`);
  }
  for (const conflict of ledger.conflicts.values()) {
    if (!isRelevant(conflict, allMessages)) continue;
    const told = conflicts.some(({ evidence: cited }) => conflict.sides.every(({ messages }) => cited.some(({ message_id }) => messages.includes(message_id))));
    if (told) continue;
    if (conflict.status === "unresolved") problems.push(`The messages disagree about ${conflict.kind} (${conflict.id}) and you rest on one side. Report both sides in conflicts.`);
    conflicts.push({ description: `${conflict.sides.map(({ says }) => says).join(" / ")}. ${conflict.why}`, status: conflict.status, evidence: conflict.sides.flatMap(({ item }) => stated(graph, item)) });
  }
  if (isHebrew(draft.conclusion) !== isHebrew(question)) problems.push(`Answer in the language of the question (${isHebrew(question) ? "Hebrew" : "English"}).`);
  return { problems: [...new Set(problems)], review: [...new Set(review)], findings, conflicts, badFindings };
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
/** The quotes behind a value: of its claim or event, of what was counted, or of the calculation it was taken from. */
function sourcesOf({ ref, messages }: Calculation["operands"][number], graph: Graph, ledger: Ledger): Citation[] {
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
