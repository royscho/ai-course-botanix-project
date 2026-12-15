import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Row } from "./ask-row.ts";
import { loadEmails } from "./emails.ts";
import { loadExtractions } from "./extract.ts";
import { buildGraph, saveGraph } from "./graph.ts";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));

/** Asks the agent each question in a new conversation, one at a time. */
export async function ask(questions: string[], { root = projectRoot } = {}): Promise<Row[]> {
  await saveGraph(buildGraph(await loadEmails(), await loadExtractions()), join(root, "graph.json"));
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
