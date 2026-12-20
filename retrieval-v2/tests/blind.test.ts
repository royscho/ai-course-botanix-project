import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { plainRoy, plainV2 } from "../eval/blind.ts";
import { summarize, table } from "../eval/side-summary.ts";
import { investigate } from "../src/agent.ts";
import { mintCorpus } from "./helpers/corpus.ts";

test("the judge sees both solutions in the same form, and nothing that tells them apart", async () => {
  const provider = { model: "script", mode: "scripted" as const, async complete() {
    return { message: { role: "assistant" as const, content: null, tool_calls: [
      { id: "a", type: "function" as const, function: { name: "readEmails", arguments: '{"ids":["M-1"]}' } },
      { id: "b", type: "function" as const, function: { name: "submitAnswer", arguments: JSON.stringify({ status: "partial", conclusion: "Seedco sells mint seeds.", findings: [{ statement: "Seedco sells mint seeds.", kind: "fact", evidence: [{ message_id: "M-1", quote: "Seedco is our only source of mint seeds" }], result_ids: [] }], conflicts: [], missing: ["The price."] }) } },
    ] }, usage: { input: 1, cached: 0, output: 1, reasoning: 0 }, retries: 0, ms: 1 };
  } };
  const own = plainV2(await investigate("Who sells mint seeds, and for how much?", mintCorpus(), provider));
  const roy = plainRoy({ status: "answered", conclusion: "Seedco sells mint seeds.", steps: [{ finding: "Seedco sells mint seeds.", emails: ["M-1", "M-1"] }], conflicts: [], missing: ["The price."] });
  assert.deepEqual(own, roy);
  assert.equal(plainRoy(null), null);
});

test("V2 is only called better when all three conditions hold and nothing is missing", () => {
  const folder = mkdtempSync(join(tmpdir(), "side-"));
  const row = (solution: string, set: string, id: string, problems: string[] | null) => ({ key: `${solution}-${set}-${id}-1`, solution, set, id, repeat: 1, problems, answer: {}, seconds: 1, input: 10, cached: 5, output: 1, steps: 1, error: null });
  const verdict = (key: string, correct: boolean, unsupported: string[] = []) => ({ key, id: "", correct, missing_or_wrong: [], unsupported, reason: "" });
  const result = (verdicts: unknown[]) => {
    writeFileSync(join(folder, "answers.jsonl"), [row("v2", "shared", "Q1", []), row("roy", "shared", "Q1", []), row("v2", "new", "B1", null), row("roy", "new", "B1", null)].map((r) => JSON.stringify(r)).join("\n"));
    writeFileSync(join(folder, "verdicts.jsonl"), verdicts.map((v) => JSON.stringify(v)).join("\n"));
    return summarize([folder]);
  };
  const shared = [verdict("v2-shared-Q1-1", true), verdict("roy-shared-Q1-1", true)];
  result([...shared, verdict("v2-new-B1-1", true), verdict("roy-new-B1-1", false)]);
  assert.match(table([folder]), /New questions, right \| 1 of 1 \| 0 of 1[\s\S]*V2 is better by these rules/);
  assert.equal(result([...shared, verdict("v2-new-B1-1", true), verdict("roy-new-B1-1", false)]).better, true);
  assert.equal(result([...shared, verdict("v2-new-B1-1", true), verdict("roy-new-B1-1", true)]).better, false, "a tie is not better");
  assert.equal(result([...shared, verdict("v2-new-B1-1", true, ["x"]), verdict("roy-new-B1-1", false)]).better, false, "an unsupported claim more");
  assert.equal(result([...shared, verdict("v2-new-B1-1", true)]).better, false, "an answer without a verdict");
  rmSync(folder, { recursive: true });
});
