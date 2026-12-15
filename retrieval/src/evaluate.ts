import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Row } from "./ask-row.ts";
import { grade, type Method, type Result } from "./grade.ts";
import type { Question } from "./questions.ts";

type Options = {
  questions: Question[];
  repeat: number;
  file: string;
  method: Method;
  size: number;
  commit: string;
  askAll: (questions: string[]) => Promise<Row[]>;
  onResult?: (result: Result) => void;
};

/** Asks every question `repeat` times, grades the answers and adds them to `file`. Failed runs count as wrong. */
export async function evaluate({ questions, repeat, file, method, size, commit, askAll, onResult }: Options) {
  if (await readFile(file).catch(() => null)) throw new Error(`${file} already exists. Choose another name.`);
  await mkdir(dirname(file), { recursive: true });
  const results: Result[] = [];
  for (let round = 0; round < repeat; round++) {
    const rows = await askAll(questions.map(({ question }) => question));
    for (const [index, row] of rows.entries()) {
      const problems = grade(questions[index], row.answer);
      // The tool results can be looked up again in the graph, so only the calls are kept.
      const calls = row.calls.map(({ output: _output, ...call }) => call);
      const result: Result = { id: questions[index].id, method, size, commit, passed: problems.length === 0, problems, ...row, calls };
      results.push(result);
      await appendFile(file, `${JSON.stringify(result)}\n`);
      onResult?.(result);
    }
  }
  return results;
}
