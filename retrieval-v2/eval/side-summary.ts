import { existsSync, readFileSync } from "node:fs";
import { median } from "./grade.ts";
import type { Verdict } from "./blind.ts";
import type { SideRow } from "./side-by-side.ts";

// node eval/side-summary.ts <folder> [<folder> ...]    the numbers of docs/COMPARISON.md and its conditions

const mean = (numbers: number[]) => (numbers.length ? numbers.reduce((sum, n) => sum + n, 0) / numbers.length : null);
const lines = <T>(path: string): T[] => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as T) : []);

/** With `reread` false only the verdicts of the judge count, without the corrections made when its answers were read again. */
export function summarize(folders: string[], reread = true) {
  const rows = folders.flatMap((folder) => lines<SideRow>(`${folder}/answers.jsonl`));
  const verdicts = new Map(folders.flatMap((folder) => [...lines<Verdict>(`${folder}/verdicts.jsonl`), ...(reread ? lines<Verdict>(`${folder}/corrections.jsonl`) : [])]).map((verdict) => [verdict.key, verdict]));
  const right = (row: SideRow) => (row.set === "shared" ? row.problems!.length === 0 : verdicts.get(row.key)?.correct === true);
  const of = (solution: SideRow["solution"]) => {
    const own = rows.filter((row) => row.solution === solution);
    const count = (set: SideRow["set"]) => ({ right: own.filter((row) => row.set === set && right(row)).length, total: own.filter((row) => row.set === set).length });
    return {
      shared: count("shared"), new: count("new"), unsupported: own.filter((row) => (verdicts.get(row.key)?.unsupported.length ?? 0) > 0).length, total: own.length, no_answer_accepted: own.filter(({ answer }) => answer === null).length,
      median_seconds: median(own.map(({ seconds }) => seconds)), median_input: median(own.map(({ input }) => input)), median_new_input: median(own.map(({ input, cached }) => input - cached)),
      mean_input: mean(own.map(({ input }) => input)), mean_new_input: mean(own.map(({ input, cached }) => input - cached)),
    };
  };
  const [v2, roy] = [of("v2"), of("roy")];
  // The second comparison has its own rules, written before its questions: as good as Roy's solution, and not more expensive.
  const cost = folders.some((folder) => existsSync(`${folder}/run.json`) && (JSON.parse(readFileSync(`${folder}/run.json`, "utf8")) as { rules?: string }).rules === "quality and cost");
  const conditions: Record<string, boolean> = {
    "shared questions: V2 has at least as many right": v2.shared.right >= roy.shared.right,
    ...(cost ? { "new questions: V2 has at least as many right": v2.new.right >= roy.new.right } : { "new questions: V2 has more right": v2.new.right > roy.new.right }),
    "V2 does not have more answers with an unsupported claim": v2.unsupported <= roy.unsupported,
    ...(cost && { "median input tokens: V2 does not need more": v2.median_input! <= roy.median_input!, "median input tokens that are not from the cache: V2 does not need more": v2.median_new_input! <= roy.median_new_input! }),
  };
  const complete = v2.total === roy.total && v2.shared.total > 0 && v2.new.total > 0 && rows.every(({ key }) => verdicts.has(key));
  return { v2, roy, conditions, complete, better: complete && Object.values(conditions).every(Boolean), wrong: rows.filter((row) => !right(row)).map(({ key }) => key).sort() };
}

/** The table of docs/COMPARISON.md. verify.ts compares it with the document, so the document cannot say something else. */
export function table(folders: string[]): string {
  const { v2, roy, conditions, better } = summarize(folders);
  const judge = summarize(folders, false);
  const of = ({ right, total }: { right: number; total: number }) => `${right} of ${total}`;
  const number = (n: number | null) => (n === null ? "-" : Math.round(n).toLocaleString("en-US"));
  const seconds = (n: number | null) => (n === null ? "-" : `${n.toFixed(1)} s`);
  return [
    "| | V2 | Roy |", "| --- | --- | --- |",
    `| Shared questions, right | ${of(v2.shared)} | ${of(roy.shared)} |`,
    `| New questions, right | ${of(v2.new)} | ${of(roy.new)} |`,
    `| The same by the judge alone | ${of(judge.v2.new)} | ${of(judge.roy.new)} |`,
    `| Answers with an unsupported claim | ${v2.unsupported} of ${v2.total} | ${roy.unsupported} of ${roy.total} |`,
    `| The same by the judge alone | ${judge.v2.unsupported} of ${judge.v2.total} | ${judge.roy.unsupported} of ${judge.roy.total} |`,
    `| No answer that passed its own checks | ${v2.no_answer_accepted} | ${roy.no_answer_accepted} |`,
    `| Time for one question, median | ${seconds(v2.median_seconds)} | ${seconds(roy.median_seconds)} |`,
    `| Input tokens for one question, median | ${number(v2.median_input)} | ${number(roy.median_input)} |`,
    `| Of these not from the cache | ${number(v2.median_new_input)} | ${number(roy.median_new_input)} |`,
    `| Input tokens for one question, mean | ${number(v2.mean_input)} | ${number(roy.mean_input)} |`,
    `| Of these not from the cache | ${number(v2.mean_new_input)} | ${number(roy.mean_new_input)} |`,
    "", "| Condition | Holds | By the judge alone |", "| --- | --- | --- |",
    ...Object.entries(conditions).map(([name, holds]) => `| ${name[0]!.toUpperCase()}${name.slice(1)} | ${holds ? "yes" : "no"} | ${judge.conditions[name] ? "yes" : "no"} |`),
    "", `**V2 is ${better && judge.better ? "" : "not "}better by these rules.**`,
  ].join("\n");
}

if (import.meta.main) {
  const folders = process.argv.slice(2).filter((arg) => arg !== "--table");
  console.log(process.argv.includes("--table") ? table(folders) : JSON.stringify(summarize(folders), null, 1));
}
