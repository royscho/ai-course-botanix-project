import { readFile } from "node:fs/promises";
import { z } from "zod";

// Only the evaluation and its tests may read this file; the answering agent must not see it.
const questions = z.array(
  z.object({
    id: z.string(),
    question: z.string().min(1),
    status: z.enum(["answered", "no_answer"]),
    answer: z.string().min(1),
    missing: z.string().optional(),
    path: z.array(z.string().min(1)),
    evidence: z.array(z.string()),
    /** Patterns that a right answer contains, in its conclusion or its steps. */
    mustSay: z.array(z.string().min(1)),
    /** Emails a right answer cites. "MSG-002|MSG-005" means either one is enough. */
    mustCite: z.array(z.string().min(1)),
  }),
);
export type Question = z.infer<typeof questions>[number];

export async function loadQuestions(file: string | URL = new URL("../evaluation/questions.json", import.meta.url)): Promise<Question[]> {
  return questions.parse(JSON.parse(await readFile(file, "utf8")));
}
