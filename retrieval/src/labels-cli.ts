import { readFile } from "node:fs/promises";
import { compare, loadLabels } from "./labels.ts";

// npm run check-labels   compares the saved extractions with evaluation/labels.json
const labels = await loadLabels();
let wanted = 0;
let missed = 0;
for (const [id, label] of Object.entries(labels)) {
  const { result } = JSON.parse(await readFile(new URL(`../extractions/${id}.json`, import.meta.url), "utf8"));
  const { missing, extra } = compare(label, result.extraction);
  wanted += (label.organizations?.length ?? 0) + (label.facts?.length ?? 0) + (label.events?.length ?? 0);
  missed += missing.length;
  console.log(`${id}: ${missing.length} missing, ${extra.length} extra, ${result.rejected.length} rejected`);
  for (const item of missing) console.log(`  missing ${JSON.stringify(item)}`);
  for (const item of extra) console.log(`  extra ${JSON.stringify(item)}`);
}
console.log(`Found ${wanted - missed} of ${wanted} expected items.`);
