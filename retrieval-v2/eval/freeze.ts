import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseDataset } from "../src/emails.ts";
import { variant, variants, type RawThread } from "./mutate.ts";

// node eval/freeze.ts            checks the suites against the manifest
// node eval/freeze.ts --write "reason"   records a change; the older hashes stay in the history
export const suiteFiles = ["eval/suites/assignment.json", "eval/suites/roy-main.json", "eval/suites/roy-new.json", "eval/suites/challenge.json", "eval/mutate.ts", "eval/suites/shared-rubric.json", "eval/suites/extraction-gold.json", "eval/suites/side-by-side.json", "eval/suites/side-by-side-2.json"];
const root = new URL("../", import.meta.url);
const file = new URL("eval/suites/manifest.json", root);
const hash = (path: string) => createHash("sha256").update(readFileSync(new URL(path, root))).digest("hex");
/** These two were not written before everything else, and the manifest says so. */
const writtenLater = {
  "eval/suites/shared-rubric.json": "The second scoring of the shared questions. Written after development runs on these questions, before any recorded run.",
  "eval/suites/extraction-gold.json": "Labels for the reading of the emails. They were used to improve the reading prompt, so this score is not a blind test.",
  "eval/suites/side-by-side.json": "The new questions of docs/COMPARISON.md. Written by another model after the code was frozen, and frozen before the first answer to them.",
  "eval/suites/side-by-side-2.json": "The new questions of the second comparison. Written by another model after the code was frozen. The list was fixed before the first answer, outside this folder, and added here with the results.",
};
type Manifest = { frozenAt: string; note: string; writtenLater: Record<string, string>; files: Record<string, string>; datasets: Record<string, string>; history: { at: string; reason: string; files: Record<string, string> }[] };

export function currentHashes() {
  const raw = JSON.parse(readFileSync(new URL("../retrieval/data/emails.json", root), "utf8")) as RawThread[];
  return {
    files: Object.fromEntries(suiteFiles.map((path) => [path, hash(path)])),
    datasets: Object.fromEntries(Object.keys(variants).map((name) => [name, parseDataset(variant(name, raw)).hash])),
  };
}

export function checkManifest(): string[] {
  const manifest = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  const now = currentHashes();
  return [...Object.entries(now.files), ...Object.entries(now.datasets)].filter(([name, value]) => (manifest.files[name] ?? manifest.datasets[name]) !== value).map(([name]) => `${name} changed after it was frozen`);
}

if (import.meta.main) {
  const reason = process.argv[process.argv.indexOf("--write") + 1];
  if (process.argv.includes("--write")) {
    const old = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Manifest) : null;
    const at = new Date().toISOString();
    const manifest: Manifest = {
      frozenAt: old?.frozenAt ?? at,
      note: "Frozen before the agent answered any question, except for the files in writtenLater. Self-authored cases are not an independent blind test: their author had read the emails.", writtenLater,
      ...currentHashes(), history: old ? [...old.history, { at, reason: reason ?? "", files: old.files }] : [],
    };
    writeFileSync(file, `${JSON.stringify(manifest, null, 1)}\n`);
    console.log(`Frozen ${manifest.frozenAt}, ${manifest.history.length} recorded changes.`);
  } else {
    const changed = checkManifest();
    console.log(changed.join("\n") || "The suites are as frozen.");
    process.exitCode = changed.length ? 1 : 0;
  }
}
