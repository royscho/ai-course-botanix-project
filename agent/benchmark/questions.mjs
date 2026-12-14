import { readFile } from "node:fs/promises";

const questionsFile = new URL("./questions.json", import.meta.url);

/** Load questions; held-out ones only when asked, optionally filtered by id. */
export async function loadQuestions({ includeHeldOut = false, ids } = {}) {
  const { questions } = JSON.parse(await readFile(questionsFile, "utf8"));
  if (ids?.length) {
    const unknown = ids.filter((id) => !questions.some((q) => q.id === id));
    if (unknown.length) throw new Error(`Unknown question id: ${unknown.join(", ")}`);
    const picked = questions.filter((q) => ids.includes(q.id));
    const heldOut = picked.filter((q) => q.heldOut && !includeHeldOut);
    if (heldOut.length) {
      throw new Error(
        `${heldOut.map((q) => q.id).join(", ")} held-out; add --include-held-out.`,
      );
    }
    return picked;
  }
  return questions.filter((q) => includeHeldOut || !q.heldOut);
}
