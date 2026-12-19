import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { investigate } from "./agent.ts";
import { codexAccess } from "./codex.ts";
import { buildCorpus, loadCorpus, paths } from "./corpus.ts";
import { DatasetError, displayPerson, loadDataset } from "./emails.ts";
import { updateKnowledge, type Coverage } from "./extract.ts";
import { liveAuthorized, openAiCompatible, ProviderError, readModelConfig, type ChatProvider } from "./provider.ts";
import { render } from "./render.ts";
import { ToolError, Tools, toolInputs } from "./tools.ts";

const usage = `Usage (from retrieval-v2/):
  npm run ask -- "question" [--json]     ask the live agent
  npm run ingest [-- --live]             check the emails and the saved readings; --live reads new or changed threads
  npm run tool -- resolve '{"names":["Sage"]}'   run one tool without a model
  npm run email -- MSG-061               show an original message`;

export function loadEnv() {
  const file = fileURLToPath(new URL(import.meta.url.includes("/dist/src/") ? "../../.env" : "../.env", import.meta.url));
  if (existsSync(file)) process.loadEnvFile(file);
}

export function liveProvider(): ChatProvider {
  const config = readModelConfig();
  if (!config) throw new ProviderError("not_configured", "No model is configured. Copy .env.example to .env and fill in a key, or set GEMINI_API_KEY. The demo, the graph and the reports work without one.");
  return openAiCompatible(config, config.login === "codex" ? { access: codexAccess() } : {});
}

export function describeCoverage(c: Coverage): string {
  const list = (name: string, ids: string[]) => (ids.length ? `\n  ${name}: ${ids.join(", ")}` : "");
  return `${c.messagesRead} of ${c.messages} messages in ${c.threadsRead} of ${c.threads} threads are read: ${c.claims} claims, ${c.events} events, ${c.rejected} rejected. Read by: ${c.models.join(", ") || "nobody"} (${c.origins.join(", ") || "-"}).${list("not read yet", c.missing)}${list("changed since they were read, not used", c.stale)}${list("damaged files", c.damaged)}${list("no longer in the emails", c.unused)}${list("messages without a claim or event, still found by text search", c.messagesWithNothing)}`;
}

async function main() {
  loadEnv();
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: "boolean" }, live: { type: "boolean" }, help: { type: "boolean" } } });
  const [command, ...rest] = positionals;
  if (values.help || !command) return void console.log(usage);

  if (command === "ingest") {
    const dataset = loadDataset(paths.emails);
    console.log(`${dataset.emails.length} messages in ${dataset.threads.length} threads, ${dataset.people.size} people. Content hash ${dataset.hash.slice(0, 12)}.`);
    for (const warning of dataset.warnings) console.log(`Note: ${warning}`);
    let corpus = buildCorpus(dataset, paths.extractions);
    const { missing, stale, damaged } = corpus.knowledge.coverage;
    const todo = missing.length + stale.length;
    if (todo > 0 && (values.live || liveAuthorized())) {
      const { failures } = await updateKnowledge(dataset, paths.extractions, liveProvider(), { log: console.log });
      corpus = buildCorpus(dataset, paths.extractions);
      if (failures.length) process.exitCode = 1;
    } else if (todo > 0) {
      console.log(`${todo} threads are not read. Run npm run ingest -- --live to read them with the model.`);
      process.exitCode = 1;
    }
    if (damaged.length) process.exitCode = 1;
    console.log(describeCoverage(corpus.knowledge.coverage));
    console.log(`Graph: ${corpus.graph.nodes.size} nodes, ${corpus.graph.edges.length} edges, ${corpus.graph.incidents.filter(({ unclear }) => !unclear).length} complaints, ${corpus.graph.conflicts.length} conflicts.`);
    return;
  }
  if (command === "ask") {
    const question = rest.join(" ").trim();
    if (!question) throw new ToolError('Give a question, e.g. npm run ask -- "Why was the Sage delivery late?"');
    const provider = liveProvider();
    const answer = await investigate(question, loadCorpus(), provider, { onStep: ({ step, tool, ok, preview, note }) => values.json || console.error(`  ${step}. ${tool}: ${ok ? preview || note : note}`) });
    console.log(values.json ? JSON.stringify(answer, null, 2) : `\n${render(answer, { trace: false })}`);
    if (answer.status === "error") process.exitCode = 1;
    return;
  }
  if (command === "tool") {
    const [name = "", input = "{}"] = rest;
    if (!(name in toolInputs)) throw new ToolError(`Tools: ${Object.keys(toolInputs).join(", ")}`);
    let parsed: unknown;
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new ToolError("The input must be JSON.");
    }
    return void console.log(JSON.stringify(new Tools(loadCorpus().graph, "").run(name, parsed), null, 2));
  }
  if (command === "email") {
    const dataset = loadDataset(paths.emails);
    for (const id of rest) {
      const email = dataset.byId.get(id.toUpperCase());
      if (!email) process.exitCode = 1;
      console.log(email ? `${email.id} (${email.threadId}${email.inReplyTo ? `, answers ${email.inReplyTo}` : ""})\n${email.subject}\n${displayPerson(email.sender)} -> ${email.to.map(displayPerson).join(", ")}, ${email.sentAt}\n\n${email.body}\n` : `${id} is not in the emails.`);
    }
    return;
  }
  throw new ToolError(`Unknown command "${command}".\n${usage}`);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    if (error instanceof ProviderError || error instanceof ToolError || error instanceof DatasetError) console.error(error.message);
    else console.error(error);
    process.exitCode = 1;
  });
}
