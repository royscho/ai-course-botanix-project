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
  }),
);
export type Question = z.infer<typeof questions>[number];

export async function loadQuestions(): Promise<Question[]> {
  return questions.parse(JSON.parse(await readFile(new URL("../evaluation/questions.json", import.meta.url), "utf8")));
}
