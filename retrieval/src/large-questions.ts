import type { Input } from "./large.ts";
import type { Question } from "./questions.ts";

/** Made-up emails change some right answers. Only the five questions chosen for the large test are kept. */
export function questionsFor({ dataset, extractions, threads }: Input, questions: Question[]): Question[] {
  if (!threads.some(({ thread_id }) => thread_id.startsWith("THR-M"))) return questions;
  const late = [...extractions.values()].flatMap(({ events }) => events).filter(({ type, complaint }) => complaint && type === "late_delivery").length;
  const changed: Record<string, Partial<Question>> = {
    Q1: {},
    // Other customers also got late sage, so the question has to name this one.
    Q2: { question: "Why was the Sage delivery to Alder House late?" },
    Q3: { answer: `Late deliveries: ${late} complaints among ${dataset.emails.length} emails.`, mustSay: ["late", `\\b${late}\\b|${late.toLocaleString("en-US")}`], mustCite: [] },
    Q4: {},
    Q10: {},
  };
  return questions.filter(({ id }) => id in changed).map((question) => ({ ...question, ...changed[question.id] }));
}
