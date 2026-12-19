import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { royQuestions, folder } from "./data.ts";
import type { Gradable } from "./grade.ts";

// node eval/historical.ts    condenses the saved results of solution-roy from Git into eval/historical/roy.json
// The reports read the condensed file, so they also work in a copy without that branch.

const branch = "solution-roy";
const commitId = "8374a904bfe1e07ef1bf540d45fe5745b6f6aa23";
const base = "retrieval/evaluation/results";
const names = ["final-graph", "final-graph-2", "final-graph-3", "final-graph-4", "final-graph-5", "new-questions", "final-all-emails"];

/** One saved answer of an earlier solution, with what is needed to score and show it. */
export type Saved = {
  run: string; id: string; repeat: number; question: string; passedThen: boolean | null;
  answer: { status: string; conclusion: string; steps: { finding: string; emails: string[] }[]; conflicts: { description: string; emails: string[] }[]; missing: string[] } | null;
  calls: string[] | null; input: number | null; cached: number | null; output: number | null; seconds: number | null; error: string | null;
};
export type SavedFile = { source: string; files: Record<string, string>; note: string; model: string; rows: Saved[] };

/** Quotes were not part of the earlier answers, so only the cited messages are carried over. */
export const gradable = ({ answer }: Saved): Gradable => ({
  status: (answer?.status ?? "error") as Gradable["status"], conclusion: answer?.conclusion ?? "", missing: answer?.missing ?? [],
  findings: answer?.steps.map(({ finding, emails }) => ({ statement: finding, kind: "fact", results: [], evidence: emails.map(source) })) ?? [],
  conflicts: answer?.conflicts.map(({ description, emails }) => ({ description, status: "reported", evidence: emails.map(source) })) ?? [],
});
const source = (message_id: string) => ({ message_id, quote: "", field: "body" as const, start: null });

export const readSaved = (name: string): SavedFile | null => (existsSync(folder(`eval/historical/${name}.json`)) ? JSON.parse(readFileSync(folder(`eval/historical/${name}.json`), "utf8")) : null);

/** Brings rows in the format of solution-roy into the common form. */
export function condense(run: string, text: string): Saved[] {
  const times = new Map<string, number>();
  return text.split("\n").filter(Boolean).map((line) => {
    const row = JSON.parse(line);
    const repeat = (times.get(row.id) ?? 0) + 1;
    times.set(row.id, repeat);
    return {
      run, id: row.id, repeat, question: row.question ?? royQuestions.find(({ id }) => id === row.id)!.question, passedThen: row.passed ?? null, answer: row.answer ?? null,
      calls: row.calls?.map(({ name }: { name: string }) => name) ?? null, input: row.inputTokens ?? null, cached: row.cachedTokens ?? null, output: row.outputTokens ?? null, seconds: row.seconds ?? null, error: row.error ?? null,
    };
  });
}

if (import.meta.main) {
  const files: Record<string, string> = {};
  const rows: Saved[] = [];
  for (const name of names) {
    const text = execFileSync("git", ["show", `${commitId}:${base}/${name}.jsonl`], { cwd: folder("."), encoding: "utf8", maxBuffer: 50_000_000 });
    files[`${name}.jsonl`] = createHash("sha256").update(text).digest("hex");
    rows.push(...condense(name, text));
  }
  const file: SavedFile = {
    source: `${branch} ${commitId.slice(0, 12)}, ${base}`, files, model: "gpt-6-luna-fast",
    note: "Runs of the author of solution-roy, saved in that branch. Copied here without tool inputs. They were not repeated for this report.", rows,
  };
  mkdirSync(folder("eval/historical"), { recursive: true });
  // Some of his answers give an email address. The copy does not.
  writeFileSync(folder("eval/historical/roy.json"), `${JSON.stringify(file, null, 1).replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[address]")}\n`);
  console.log(`${rows.length} saved answers from ${names.length} runs.`);
}
