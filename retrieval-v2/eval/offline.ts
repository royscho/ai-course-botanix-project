import { mkdirSync, writeFileSync } from "node:fs";
import { investigate, type Corpus } from "../src/agent.ts";
import { checkDraft, type Answer } from "../src/answer.ts";
import { describeCoverage } from "../src/cli.ts";
import { ToolError, Tools } from "../src/tools.ts";
import { bm25Rank, keywordRank, retrievalScore } from "./baseline.ts";
import { assignment, corpusFor, folder, suites } from "./data.ts";
import { scoreExtraction } from "./extraction.ts";
import { checkManifest } from "./freeze.ts";
import { citedBy, rubricGrade } from "./grade.ts";
import { scripted, scripts } from "./scripted.ts";
import { readRuns } from "./run.ts";

export type Scripted = { id: string; rubric: string | null; data: string; question: string; answer: Answer; correct: boolean; problems: string[]; repeatable: boolean };
export type Retrieval = { id: string; question: string; gold: string[]; graph: ReturnType<typeof retrievalScore>; keyword: ReturnType<typeof retrievalScore>; keyword10: ReturnType<typeof retrievalScore>; bm25: ReturnType<typeof retrievalScore> };
export type Replayed = { run: string; key: string; problems: string[] };
export type Offline = {
  mode: "offline"; note: string; suites: string[]; extraction: ReturnType<typeof scoreExtraction>;
  reading: { data: string; threads: number; messages: number; read: number; claims: number; events: number; rejected: number; nodes: number; edges: number; complaints: number; conflicts: number }[];
  retrieval: Retrieval[]; scripted: Scripted[]; replay: { checked: number; accepted: number; differences: Replayed[] };
};

/** Which rubric a script can be scored with. The script fixes the order of the tools, so this checks tools and data, not the model. */
const rubricOf: Record<string, [string, string]> = {
  lead: ["shared", "Q1"], "late-sage": ["shared", "Q2"], complaints: ["shared", "Q3"], supplier: ["shared", "Q4"], "left-lemon-balm-original": ["shared", "Q7"], "no-cause": ["shared", "Q10"],
  "left-lemon-balm-quantities": ["challenge", "C11"], "left-lemon-balm-original-if": ["challenge", "C04"], "late-thyme": ["challenge", "C16"],
};
const scriptOf: Record<string, string> = { A1: "lead", A2: "late-sage", A3: "complaints", A4: "supplier" };

/** Times differ on every computer. Without them the same input always gives the same file. */
const withoutTimes = (answer: Answer): Answer => ({ ...answer, trace: answer.trace.map((step) => ({ ...step, ms: 0 })), run: { ...answer.run, seconds: 0 } });

/** Runs the recorded tool calls again and checks the recorded answer with the code of today. No model is asked. */
export function replay(answer: Answer, corpus: Corpus): string[] {
  const tools = new Tools(corpus.graph, answer.question, corpus.index);
  const problems: string[] = [];
  for (const { tool, input, ok, repeated, note } of answer.trace) {
    if (tool === "submitAnswer" || repeated || (!ok && note !== "result too long")) continue;
    try {
      tools.run(tool, input);
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      problems.push(`${tool}: ${error.message}`);
    }
  }
  if (answer.status === "error") return problems;
  const words = (list: Answer["findings"][number]["evidence"]) => list.map(({ message_id, quote }) => ({ message_id, quote }));
  const draft = {
    status: answer.status, conclusion: answer.conclusion, missing: answer.missing,
    findings: answer.findings.map(({ statement, kind, evidence, results }) => ({ statement, kind, evidence: words(evidence), result_ids: results })),
    conflicts: answer.conflicts.filter(({ status }) => status === "reported").map(({ description, evidence }) => ({ description, evidence: words(evidence) })),
  };
  return [...problems, ...checkDraft(draft, { graph: corpus.graph, ledger: tools.ledger, question: answer.question }).problems];
}

export async function runOffline(): Promise<Offline> {
  const original = corpusFor("original");
  console.log(describeCoverage(original.knowledge.coverage));

  const results: Scripted[] = [];
  for (const script of scripts) {
    const data = script.data ?? "original";
    const ask = async () => withoutTimes(await investigate(script.question, corpusFor(data), scripted(script)));
    const answer = await ask();
    const again = await ask();
    const [suite, id] = rubricOf[script.id] ?? [];
    const rubric = suite ? suites[suite]!.find((r) => r.id === id) : undefined;
    const graded = rubric ? rubricGrade(rubric, answer) : null;
    results.push({ id: script.id, rubric: id ?? null, data, question: script.question, answer, correct: answer.error === null && (graded?.correct ?? true) && graded?.evidence.missing.length === 0, problems: [...(graded?.problems ?? []), ...(graded?.evidence.missing.map((m) => `does not cite ${m}`) ?? [])], repeatable: JSON.stringify(answer) === JSON.stringify(again) });
  }

  const retrieval = assignment.map(({ id, question, gold, context }): Retrieval => {
    const found = citedBy(results.find((r) => r.id === scriptOf[id])!.answer);
    const keyword = keywordRank(original.graph.dataset, question);
    const score = (ids: string[]) => retrievalScore(ids, gold, context);
    // The same number of results for both, as in the first version, and ten results as a person would look at.
    return { id, question, gold, graph: score(found), keyword: score(keyword.slice(0, found.length)), keyword10: score(keyword.slice(0, 10)), bm25: score(bm25Rank(original.graph.dataset, question).slice(0, found.length)) };
  });

  const recorded = readRuns().flatMap(({ run, attempts }) => attempts.filter(({ answer }) => answer.checks.passed).map((attempt) => ({ run: run.id, attempt })));
  const differences = recorded.map(({ run, attempt }) => ({ run, key: `${attempt.suite} ${attempt.id} #${attempt.repeat}`, problems: replay(attempt.answer, corpusFor(attempt.data)) })).filter(({ problems }) => problems.length > 0);

  const offline: Offline = {
    mode: "offline", note: "No model was asked. Scripts fix the order of the tool calls. Their results check the data, the tools and the answer checks. They say nothing about how well a model finds its way.",
    suites: checkManifest(),
    extraction: scoreExtraction(original.knowledge.extractions),
    reading: ["original", "quantities", "disputed", "renamed"].map((data) => {
      const { graph, knowledge: { coverage: c } } = corpusFor(data);
      return { data, threads: c.threads, messages: c.messages, read: c.messagesRead, claims: c.claims, events: c.events, rejected: c.rejected, nodes: graph.nodes.size, edges: graph.edges.length, complaints: graph.incidents.filter(({ unclear }) => !unclear).length, conflicts: graph.conflicts.length };
    }),
    retrieval, scripted: results, replay: { checked: recorded.length, accepted: recorded.length - differences.length, differences },
  };
  mkdirSync(folder("reports/offline"), { recursive: true });
  writeFileSync(folder("reports/offline/checks.json"), `${JSON.stringify(offline, null, 1)}\n`);

  console.log(`\nReading of the emails: ${offline.extraction.found} of ${offline.extraction.labels} labels found${offline.extraction.missing.length ? `, not found: ${offline.extraction.missing.join(", ")}` : ""}. ${offline.extraction.wrongFields.length} details differ.`);
  console.log("\nSources for the four assignment questions (found of the required messages, in how many returned):");
  for (const { id, question, graph, keyword, keyword10 } of retrieval) console.log(`  ${id} graph ${graph.found}/${graph.gold} in ${graph.sources} | keywords, same number: ${keyword.found}/${keyword.gold} | keywords, first ten: ${keyword10.found}/${keyword10.gold} | ${question}`);
  console.log("\nScripted investigations (real tools, fixed order, no model):");
  for (const { id, data, correct, problems, repeatable } of results) console.log(`  ${correct && repeatable ? "ok  " : "FAIL"} ${id}${data === "original" ? "" : ` on the changed emails "${data}"`}${problems.length ? `: ${problems.join("; ")}` : ""}${repeatable ? "" : " (two runs differ)"}`);
  if (recorded.length) console.log(`\nRecorded live answers checked again without a model: ${offline.replay.accepted} of ${recorded.length} still pass.`);
  for (const { run, key, problems } of differences) console.log(`  ${run} ${key}: ${problems.join(" ").slice(0, 300)}`);
  if (offline.suites.length) console.log(offline.suites.join("\n"));
  if (offline.suites.length || results.some(({ correct, repeatable }) => !correct || !repeatable)) process.exitCode = 1;
  return offline;
}
