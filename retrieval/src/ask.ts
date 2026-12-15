import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Row } from "./ask-row.ts";
import { buildGraph, saveGraph } from "./graph.ts";
import type { Input } from "./large.ts";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

/** A copy of the agent with its own emails and graph. Remove the folder when done. */
export async function copyAgent({ threads, dataset, extractions }: Input) {
  await mkdir(join(projectRoot, ".eve"), { recursive: true });
  const root = await mkdtemp(join(projectRoot, ".eve/copy-"));
  for (const part of ["agent", "evals", "src", "package.json"]) await cp(join(projectRoot, part), join(root, part), { recursive: true });
  await mkdir(join(root, "data"));
  await writeFile(join(root, "data/emails.json"), JSON.stringify(threads));
  await saveGraph(buildGraph(dataset, extractions), join(root, "graph.json"));
  return root;
}

/** Asks the agent each question in a new conversation, one at a time. `root` is a folder made by copyAgent. */
export async function ask(questions: string[], { root }: { root: string }): Promise<Row[]> {
  await mkdir(join(root, ".eve"), { recursive: true });
  const file = join(root, ".eve", `ask-${process.pid}-${Date.now()}.jsonl`);
  const child = spawn(process.execPath, [join(projectRoot, "node_modules/eve/bin/eve.js"), "eval", "--json"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ASK_RUN: JSON.stringify({ file, questions }) },
  });
  let log = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (log += chunk));
  const [exitCode] = await once(child, "close");
  const text = await readFile(file, "utf8").catch(() => "");
  await rm(file, { force: true });
  const rows = text.split("\n").filter(Boolean).map((line): Row => JSON.parse(line));
  if (rows.length !== questions.length) {
    throw new Error(`Got ${rows.length} of ${questions.length} answers (eve exit code ${exitCode}).\n${log.slice(-3000)}`);
  }
  return rows;
}
