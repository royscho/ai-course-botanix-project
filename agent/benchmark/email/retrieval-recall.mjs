// No-model check: for each question, which expected evidence messages one search with the question text returns in its top 8.
import { readFile } from "node:fs/promises";
import { createIndex, loadThreads } from "../../agents/email-qa/lib/emails.ts";

const index = createIndex(loadThreads(new URL("../../../retrieval/data/emails.json", import.meta.url).pathname));
const { questions } = JSON.parse(await readFile(new URL("questions.json", import.meta.url), "utf8"));
for (const q of questions) {
  const ids = new Set(index.search(q.question, 8).map((h) => h.message_id));
  const groups = [...(q.cite ?? []), ...(q.citeAtLeast ? [q.citeAtLeast.ids] : [])];
  const found = groups.map((g) => `${g.filter((id) => ids.has(id)).length}/${g.length}`);
  console.log(`${q.id} evidence groups found in top 8: ${found.join(" ") || "(none expected)"} · top: ${[...ids].join(" ")}`);
}
