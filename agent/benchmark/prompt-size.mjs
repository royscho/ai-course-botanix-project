import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { agentRoot, eveCli } from "../scripts/runtime.mjs";

/**
 * Shows what an agent sends to the model for "hi", without calling a real model:
 * a temporary copy of the agent runs on a fake model that only records its input.
 * With `calls`, the fake model first makes those tool calls, and `results` holds their outputs.
 */
export async function measurePrompt(agent, calls = []) {
  const parent = join(agentRoot, ".eve");
  await mkdir(parent, { recursive: true });
  const workspace = await mkdtemp(join(parent, "prompt-size-"));
  try {
    const copy = join(workspace, "agents", agent);
    await cp(join(agentRoot, "agents", agent), copy, {
      recursive: true,
      filter: (path) => !/\/(\.eve|evals|node_modules)$/.test(path),
    });
    await cp(join(agentRoot, "data"), join(workspace, "data"), { recursive: true });
    await writeFile(
      join(workspace, "package.json"),
      JSON.stringify({ name: "prompt-size", private: true, type: "module", dependencies: { eve: "*" } }),
    );
    const output = join(workspace, "prompt.json");
    await writeFile(
      join(copy, "agent.ts"),
      `import { writeFileSync } from "node:fs";
import { defineAgent } from "eve";
import { mockModel } from "eve/evals";
export default defineAgent({
  build: { externalDependencies: ["agent-browser"] },
  model: mockModel((request) => {
    const calls = ${JSON.stringify(calls)};
    const done = request.toolResults.length;
    if (done === 0) writeFileSync(${JSON.stringify(output)}, JSON.stringify(request));
    writeFileSync(${JSON.stringify(`${output}.results`)}, JSON.stringify(request.toolResults));
    return done < calls.length ? { toolCalls: [calls[done]] } : "hi";
  }),
});
`,
    );
    await mkdir(join(copy, "evals"));
    await writeFile(
      join(copy, "evals/evals.config.ts"),
      `import { defineEvalConfig } from "eve/evals";\nexport default defineEvalConfig({});\n`,
    );
    await writeFile(
      join(copy, "evals/hi.eval.ts"),
      `import { defineEval } from "eve/evals";\nexport default defineEval({ async test(t) { await t.send("hi"); t.succeeded(); } });\n`,
    );
    const child = spawn(process.execPath, [eveCli, "eval", "--agent", agent], {
      cwd: workspace,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (chunk) => (log += chunk));
    const [exitCode] = await once(child, "close");
    if (exitCode !== 0) throw new Error(`Could not run a copy of ${agent}:\n${log}`);

    const { tools, messages } = JSON.parse(await readFile(output, "utf8"));
    const toolCharacters = JSON.stringify(tools).length;
    const textCharacters = messages.reduce((sum, { text }) => sum + text.length, 0);
    const results = JSON.parse(await readFile(`${output}.results`, "utf8"));
    return { results, tools: tools.map(({ name }) => name).sort(), toolCharacters, textCharacters };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

if (process.argv[1] === import.meta.filename) {
  const { tools, toolCharacters, textCharacters } = await measurePrompt(process.argv[2]);
  console.log(`${tools.length} tools: ${tools.join(", ")}`);
  console.log(`${toolCharacters} characters of tools, ${textCharacters} of instructions and messages`);
}
