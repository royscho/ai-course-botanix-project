import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { summarize as summarizeSide } from "./side-summary.ts";
import type { Answer, TraceStep } from "../src/answer.ts";
import { displayPerson, localDate } from "../src/emails.ts";
import type { Edge, Node } from "../src/graph.ts";
import { codeHash, corpusFor, folder, readJson, royQuestions, suites } from "./data.ts";
import { checkCitations, citedBy, median, p95, royGrade, rubricGrade, type Gradable, type Rubric } from "./grade.ts";
import { gradable, readSaved, type Saved } from "./historical.ts";
import { layout } from "./layout.ts";
import type { Offline } from "./offline.ts";
import { isOutage, readRuns, type Run } from "./run.ts";

// node eval/reports.ts    builds the data behind the pages in reports/ from saved files only. Same files in, same bytes out.

export type Mode = "live" | "same-model" | "rules" | "historical" | "scripted";
export type Row = {
  key: string; run: string; system: string; mode: Mode; suite: string; id: string; repeat: number; data: string; question: string; status: string;
  correct: boolean; outage: boolean; problems: string[]; roy: string[] | null;
  required: number; found: number; missing: string[]; extra: string[]; cited: string[];
  citations: { total: number; invalid: number } | null; unsupported: number | null; review: string | null;
  calls: number | null; input: number | null; cached: number | null; output: number | null; seconds: number | null; error: string | null;
};
export type Summary = {
  run: string; system: string; mode: Mode; suite: string; asked: number; cases: number; outages: number; scored: number; correct: number; roy: { passed: number; of: number } | null;
  sources: { found: number; of: number }; citations: { total: number; invalid: number } | null; abstain: { right: number; of: number; wrongly: number; answerable: number };
  unsupported: { claims: number; answers: number } | null; calls: number | null; input: number | null; input_total: number | null; output_total: number | null; seconds: number | null; seconds_p95: number | null; limits: number;
};
type Review = { reviewer: string; method: string; answers: Record<string, { unsupported: string[]; note?: string }> };
type Detail = Pick<Answer, "question" | "status" | "conclusion" | "findings" | "conflicts" | "missing"> & {
  calculations: { id: string; steps: string[]; inputs: string[]; notes: string[] }[]; counts: Answer["counts"]; coverage: Answer["coverage"] | null; checks: Answer["checks"] | null;
  trace: Pick<TraceStep, "step" | "tool" | "input" | "ok" | "repeated" | "note" | "total" | "truncated" | "messages" | "preview" | "ms">[]; error: Answer["error"]; gold: string | null;
};

const rubricOf = (suite: string, id: string): Rubric | undefined => suites[suite]?.find((rubric) => rubric.id === id);
const reviews: Review | null = existsSync(folder("eval/reviews.json")) ? readJson<Review>("eval/reviews.json") : null;

/** The scoring looks for patterns. People should not have to read them as such. */
const readable = (problem: string) => problem.replace(/\\b/g, "").replace(/\[[.,]+\]/g, ".").replace(/\(\?[:!=][^)]*\)/g, "").replace(/ \?/g, " ").replace(/\|/g, " or ");

function score(suite: string, id: string, answer: Gradable) {
  const rubric = rubricOf(suite, id)!;
  const { correct, problems, evidence } = rubricGrade(rubric, answer);
  const question = suite === "shared" ? royQuestions.find((q) => q.id === id) : undefined;
  return { correct, problems: problems.map(readable), roy: question ? royGrade(question, answer) : null, ...evidence };
}
const reviewed = (key: string) => {
  const review = reviews?.answers[key];
  return { unsupported: review ? review.unsupported.length : null, review: review ? [...review.unsupported, review.note ?? ""].filter(Boolean).join(" ") || null : null };
};

const rows: Row[] = [];
const details: Record<string, Detail> = {};
/** What each run was for. A recheck after reading failures must never stand for the score of a first try. */
type Role = "scored" | "compared" | "stopped" | "recheck";
const roles: Record<string, { role: Role; title: string }> = existsSync(folder("eval/run-roles.json")) ? readJson("eval/run-roles.json") : {};
const runs: { id: string; system: string; mode: Mode; role?: Role; title?: string; note: string; model: string; settings: string; code: string | null; started: string | null; finished: string | null; planned: number | null; skipped: Run["skipped"] }[] = [];
const numbered = (map: Map<string, number>, key: string) => { const n = (map.get(key) ?? 0) + 1; map.set(key, n); return n; };

// The recorded live runs of this version.
for (const { run, attempts } of readRuns()) {
  const { role = run.finished && !run.skipped.length ? "scored" : "stopped", title = run.note || run.id } = roles[run.id] ?? {};
  runs.push({ id: run.id, system: "V2", mode: "live", role, title, note: run.note, model: run.model.name, settings: `${run.model.provider}, reasoning ${run.model.reasoning ?? "default"}, ${run.model.temperature === null ? "no temperature setting" : `temperature ${run.model.temperature}`}, ${run.model.parallel} questions at a time`, code: run.code, started: run.started, finished: run.finished, planned: run.planned, skipped: run.skipped });
  const tries = new Map<string, number>();
  for (const { suite, id, repeat, data, question, answer } of attempts) {
    const base = `${run.id}/${suite}/${id}/${repeat}`;
    const again = numbered(tries, base);
    const key = again > 1 ? `${base}/${again}` : base;
    const { total, invalid } = checkCitations(answer, corpusFor(data).graph.dataset);
    const { usage } = answer.run;
    rows.push({
      key, run: run.id, system: "V2", mode: "live", suite, id, repeat, data, question, status: answer.status, outage: isOutage(answer), ...score(suite, id, answer),
      citations: { total, invalid: invalid.length }, ...reviewed(key), calls: answer.run.tool_calls, input: usage.input, cached: usage.cached, output: usage.output + usage.reasoning, seconds: answer.run.seconds,
      error: answer.error ? `${answer.error.kind}: ${answer.error.message}` : null,
    });
    details[key] = detail(answer, rubricOf(suite, id));
  }
}

// Saved answers of the earlier solutions.
const saved: { name: string; system: string; mode: Mode; split: boolean }[] = [
  { name: "roy-same-model", system: "Roy", mode: "same-model", split: false },
  { name: "nitai-rules", system: "Nitai V1", mode: "rules", split: false },
  { name: "roy", system: "Roy", mode: "historical", split: true },
];
for (const { name, system, mode, split } of saved) {
  const file = readSaved(name);
  if (!file) continue;
  for (const [run, list] of Map.groupBy(file.rows, (row) => row.run)) {
    const runId = split ? `roy-saved-${run}` : name;
    runs.push({ id: runId, system, mode, note: file.note, model: file.model, settings: file.source, code: null, started: null, finished: null, planned: null, skipped: [] });
    for (const row of list) addSaved(row, runId, system, mode);
  }
}
function addSaved(row: Saved, run: string, system: string, mode: Mode) {
  const suite = /^C\d/.test(row.id) ? "challenge" : "shared";
  const rubric = rubricOf(suite, row.id);
  if (!rubric) return;
  const key = `${run}/${suite}/${row.id}/${row.repeat}`;
  const answer = gradable(row);
  const outage = row.answer === null && /quota|429|timeout|timed out|503|unavailable|overloaded/i.test(row.error ?? "");
  rows.push({ key, run, system, mode, suite, id: row.id, repeat: row.repeat, data: rubric.data, question: row.question, status: answer.status, outage, ...score(suite, row.id, answer), citations: null, ...reviewed(key), calls: row.calls ? row.calls.filter((call) => call !== "submit_answer").length : null, input: row.input, cached: row.cached, output: row.output, seconds: row.seconds, error: row.error });
  details[key] = { question: row.question, status: answer.status, conclusion: answer.conclusion, findings: answer.findings, conflicts: answer.conflicts, missing: answer.missing, calculations: [], counts: [], coverage: null, checks: null, trace: (row.calls ?? []).map((tool, index) => ({ step: index + 1, tool, input: null, ok: true, repeated: false, note: "", total: null, truncated: false, messages: [], preview: "", ms: 0 })), error: row.error ? { kind: "error", message: row.error } : null, gold: rubric.gold ?? null };
}

// Scripted investigations of this version.
const offline = readJson<Offline>("reports/offline/checks.json");
runs.push({ id: "scripted", system: "V2", mode: "scripted", note: offline.note, model: "none", settings: "fixed order of tool calls", code: null, started: null, finished: null, planned: offline.scripted.length, skipped: [] });
const scriptedRows = offline.scripted.map(({ id, rubric, data, question, answer, correct, problems }) => {
  details[`scripted/${id}`] = detail(answer, rubric ? (rubricOf("shared", rubric) ?? rubricOf("challenge", rubric)) : undefined);
  return { key: `scripted/${id}`, id, rubric, data, question, status: answer.status, correct, problems, cited: citedBy(answer), calls: answer.run.tool_calls };
});

function detail(answer: Answer, rubric: Rubric | undefined): Detail {
  return {
    question: answer.question, status: answer.status, conclusion: answer.conclusion, findings: answer.findings, conflicts: answer.conflicts, missing: answer.missing,
    calculations: answer.calculations.map(({ id, steps, operands, notes }) => ({ id, steps: steps.map(({ expression }) => expression), inputs: operands.map(({ ref, label, value, unit, messages }) => `${unit === "moment" ? ref : `${value} ${unit}`.trim()}: ${label}${messages.length ? ` (${messages.join(", ")})` : ""}`), notes })),
    counts: answer.counts, coverage: answer.coverage, checks: answer.checks,
    trace: answer.trace.map(({ step, tool, input, ok, repeated, note, total, truncated, messages, preview, ms }) => ({ step, tool, input: tool === "submitAnswer" ? null : input, ok, repeated, note, total, truncated, messages, preview, ms })),
    error: answer.error, gold: rubric?.gold ?? null,
  };
}

function summarize(list: Row[]): Summary {
  const [{ run, system, mode, suite }] = list as [Row];
  const scored = list.filter(({ outage }) => !outage);
  const numbers = (pick: (row: Row) => number | null) => scored.map(pick).filter((n): n is number => n !== null);
  const total = (pick: (row: Row) => number | null) => { const all = numbers(pick); return all.length ? all.reduce((a, b) => a + b, 0) : null; };
  const abstaining = ({ suite: s, id }: Row) => rubricOf(s, id)!.status;
  const mustAbstain = scored.filter((row) => abstaining(row).every((status) => status === "no_answer"));
  const mustAnswer = scored.filter((row) => !abstaining(row).includes("no_answer"));
  const withQuotes = scored.filter(({ citations }) => citations);
  const read = scored.filter(({ unsupported }) => unsupported !== null);
  return {
    run, system, mode, suite, asked: list.length, cases: new Set(list.map(({ id }) => id)).size, outages: list.length - scored.length, scored: scored.length, correct: scored.filter(({ correct }) => correct).length,
    roy: suite === "shared" ? { passed: scored.filter(({ roy }) => roy?.length === 0).length, of: scored.length } : null,
    sources: { found: scored.reduce((n, row) => n + row.found, 0), of: scored.reduce((n, row) => n + row.required, 0) },
    citations: withQuotes.length ? { total: withQuotes.reduce((n, row) => n + row.citations!.total, 0), invalid: withQuotes.reduce((n, row) => n + row.citations!.invalid, 0) } : null,
    abstain: { right: mustAbstain.filter(({ status }) => status === "no_answer").length, of: mustAbstain.length, wrongly: mustAnswer.filter(({ status }) => status === "no_answer").length, answerable: mustAnswer.length },
    unsupported: read.length ? { claims: read.reduce((n, row) => n + row.unsupported!, 0), answers: read.length } : null,
    calls: median(numbers((row) => row.calls)), input: median(numbers((row) => row.input)), input_total: total((row) => row.input), output_total: total((row) => row.output),
    seconds: median(numbers((row) => row.seconds)), seconds_p95: p95(numbers((row) => row.seconds)), limits: scored.filter(({ error }) => error !== null).length,
  };
}
const summaries = [...Map.groupBy(rows, ({ run, suite }) => `${run}/${suite}`).values()].map(summarize);

const liveRuns = runs.filter(({ mode }) => mode === "live");
const headline = liveRuns.filter(({ role }) => role === "scored" || role === "compared").at(-1) ?? liveRuns.at(-1);
/** The run with the model that Roy's solution was also asked with. */
const paired = liveRuns.filter(({ role }) => role === "compared").at(-1);

/** Both solutions on the same day with the same model, docs/COMPARISON.md. */
const sideParts = ["shared", "new"].map((part) => folder(`reports/side-by-side/${part}`)).filter((part) => existsSync(`${part}/answers.jsonl`));
const side = sideParts.length ? { reread: summarizeSide(sideParts), judge: summarizeSide(sideParts, false) } : null;

/** Two runs on the questions that both of them were asked and the model answered. */
function matched(a: string, b: string) {
  const usable = (run: string) => Map.groupBy(rows.filter((row) => row.run === run && !row.outage), ({ suite, id }) => `${suite}/${id}`);
  const [left, right] = [usable(a), usable(b)];
  const solved = (map: Map<string, Row[]>, key: string) => map.get(key)!.every(({ correct }) => correct);
  return ["shared", "challenge"].flatMap((suite) => {
    const keys = [...left.keys()].filter((key) => key.startsWith(`${suite}/`) && right.has(key));
    if (keys.length === 0) return [];
    const ids = (test: (key: string) => boolean) => keys.filter(test).map((key) => key.split("/")[1]!);
    return [{
      suite, questions: ids(() => true), v2: summarize(keys.flatMap((key) => left.get(key)!)), roy: summarize(keys.flatMap((key) => right.get(key)!)),
      both: ids((key) => solved(left, key) && solved(right, key)), only_v2: ids((key) => solved(left, key) && !solved(right, key)), only_roy: ids((key) => !solved(left, key) && solved(right, key)), neither: ids((key) => !solved(left, key) && !solved(right, key)),
    }];
  });
}
const sameModel = runs.find(({ mode }) => mode === "same-model");

// The graph, with the words that prove it and without the messages themselves.
const { graph, knowledge } = corpusFor("original");
const excerpts = new Map<string, Set<string>>();
const addExcerpt = (message: string, quote: string) => quote && (excerpts.get(message) ?? excerpts.set(message, new Set()).get(message)!).add(quote.replace(/\s+/g, " "));
for (const item of [...graph.claims.values(), ...graph.events.values()]) for (const { message_id, quote } of item.evidence) addExcerpt(message_id, quote);
const amountOf = (q: Edge["quantity"]) => (q ? `${q.value} ${q.unit}${q.per_unit ? ` per ${q.per_value === 1 ? "" : `${q.per_value} `}${q.per_unit}` : ""}` : undefined);
const whenOf = (time: Edge["time"]) => (time ? [time.date, time.clock].filter(Boolean).join(" ") || undefined : undefined);
const places = layout([...graph.nodes.keys()], graph.edges.filter(({ type }) => type !== "may_be_kind_of").map(({ from, to }) => [from, to]));
const nodeOut = ({ id, kind, name, claim, event, date, alternatives }: Node) => ({
  id, kind, at: places.get(id)!, name: kind === "person" && graph.targets(id, "works_for")[0] ? `${name} (${graph.name(graph.targets(id, "works_for")[0]!)})` : name, date,
  ...(claim && { type: claim.predicate, amount: amountOf(claim.quantity), when: whenOf(claim.time), certainty: claim.certainty, quotes: claim.evidence.map(({ message_id, quote }) => [message_id, quote]) }),
  ...(event && { type: event.type, amount: amountOf(event.quantity), when: whenOf(event.time), complaint: event.complaint, cause: event.cause ?? undefined, quotes: event.evidence.map(({ message_id, quote }) => [message_id, quote]) }),
  ...(alternatives && { may_be: alternatives }),
});
const messages = Object.fromEntries(graph.dataset.emails.map((email) => [email.id, { subject: email.subject, from: displayPerson(email.sender), to: email.to.map(displayPerson), date: localDate(email.sentAt), thread: email.threadId, answers: email.inReplyTo, excerpts: [...(excerpts.get(email.id) ?? [])] }]));

const evidence = {
  graph: {
    nodes: [...graph.nodes.values()].map(nodeOut),
    edges: graph.edges.map(({ id, type, from, to, source, messages: proof, date, quantity, time, certainty, basis }) => ({ id, type, from, to, source, messages: proof, date: date || undefined, amount: amountOf(quantity), when: whenOf(time), certainty, basis })),
    conflicts: graph.conflicts.map(({ id, about, kind, status, prefer, why, sides }) => ({ id, about, kind, status, prefer, why, sides: sides.map(({ item, says }) => ({ item, says })) })),
  },
  messages, answers: details,
};

// The first version, from the files it left in the repository.
const v1 = (() => {
  const file = folder("../retrieval/reports/measurements.js");
  const text = readFileSync(file, "utf8");
  const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1)) as { group: string; rules: boolean; hybrid: boolean; elapsed_ms: number | null }[];
  return { source: "retrieval/reports/measurements.js", hash: createHash("sha256").update(text).digest("hex").slice(0, 16), of: list.length, rules: list.filter((r) => r.rules).length, hybrid: list.filter((r) => r.hybrid).length, model_calls: list.filter((r) => r.elapsed_ms !== null).length };
})();

const tests = existsSync(folder("reports/offline/tests.json")) ? readJson<{ node: string; tests: { name: string; ok: boolean }[] }>("reports/offline/tests.json") : null;
const measurements = {
  about: { code: codeHash(), dataset: graph.dataset.hash.slice(0, 16), headline: headline?.id ?? null, paired: paired?.id ?? null, reviewer: reviews ? { name: reviews.reviewer, method: reviews.method } : null },
  runs, summaries, side, matched: paired && sameModel ? matched(paired.id, sameModel.id) : [], rows,
  cases: [...suites.shared!, ...suites.challenge!].map(({ id, question, data, tags, duplicateOf, gold, evidence: required }) => ({ id, suite: /^C/.test(id) ? "challenge" : "shared", question, data, tags: tags ?? [], duplicate_of: duplicateOf ?? null, gold: gold ?? null, required })),
  reading: { ...offline.reading[0]!, models: knowledge.coverage.models, nothing_found: knowledge.coverage.messagesWithNothing, input_tokens: knowledge.usage.input, output_tokens: knowledge.usage.output + knowledge.usage.reasoning, seconds: knowledge.seconds },
  changed_data: offline.reading.slice(1), extraction: offline.extraction, retrieval: offline.retrieval, scripted: scriptedRows, replay: offline.replay, frozen: offline.suites.length === 0, tests, v1,
};

/** "<" is written as \u003c, so no text of an email can end the script or start a tag. */
const script = (name: string, value: unknown, indent?: number) => `const ${name} = ${JSON.stringify(value, null, indent).replaceAll("<", "\\u003c").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029")};\n`;
writeFileSync(folder("reports/measurements.js"), script("measurements", measurements));
writeFileSync(folder("reports/evidence.js"), script("evidence", evidence));
writeFileSync(folder("reports/results.json"), `${JSON.stringify({ ...measurements, rows: measurements.rows.map(({ review: _, ...row }) => row) }, null, 1)}\n`);

for (const s of summaries) console.log(`${s.system.padEnd(8)} ${s.mode.padEnd(10)} ${s.suite.padEnd(9)} ${s.correct}/${s.scored} correct, sources ${s.sources.found}/${s.sources.of}${s.citations ? `, invalid quotes ${s.citations.invalid}/${s.citations.total}` : ""}${s.outages ? `, ${s.outages} without the model` : ""}  (${s.run})`);
console.log("Open reports/index.html in a browser.");
