import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { z } from "zod";
import type { Answer } from "../src/answer.ts";
import { liveProvider, loadEnv } from "../src/cli.ts";
import { displayPerson } from "../src/emails.ts";
import type { ChatProvider } from "../src/provider.ts";
import { datasetOf, royQuestions } from "./data.ts";

// node eval/blind.ts write  --out questions.json --count 26        a model writes questions from the emails alone
// node eval/blind.ts review --questions questions.json             another model looks for wrong or unclear ones
// node eval/blind.ts judge  --questions q.json --answers a.jsonl --out verdicts.jsonl     also knows the shared questions
// The model comes from RETRIEVAL_MODEL. See docs/COMPARISON.md for the rules.

export const questionSchema = z.object({
  id: z.string(), question: z.string(), kind: z.string(),
  answerable: z.boolean().describe("false when the emails do not say what is asked and it does not follow from them."),
  expected: z.string().describe("The complete right answer in one to four sentences."),
  required: z.array(z.string()).describe("The facts without which an answer is wrong or incomplete. Only what the question asks for."),
  emails: z.array(z.string()).describe("Ids of the emails that prove it."),
});
export type BlindQuestion = z.infer<typeof questionSchema>;
/** One answer in a form that does not show which solution wrote it. */
export type PlainAnswer = { key: string; id: string; answer: { status: string; conclusion: string; findings: { text: string; emails: string[] }[]; conflicts: { text: string; emails: string[] }[]; missing: string[] } | null };
export type Verdict = { key: string; id: string; correct: boolean; missing_or_wrong: string[]; unsupported: string[]; reason: string };

const sorted = (ids: string[]) => [...new Set(ids)].sort();
export const plainV2 = (answer: Answer): PlainAnswer["answer"] => (answer.error || answer.status === "error" ? null : {
  status: answer.status === "no_answer" ? "no_answer" : "answered", conclusion: answer.conclusion,
  findings: answer.findings.map(({ statement, evidence }) => ({ text: statement, emails: sorted(evidence.map(({ message_id }) => message_id)) })),
  conflicts: answer.conflicts.map(({ description, evidence }) => ({ text: description, emails: sorted(evidence.map(({ message_id }) => message_id)) })), missing: answer.missing,
});
type RoyAnswer = { status: string; conclusion: string; steps: { finding: string; emails: string[] }[]; conflicts: { description: string; emails: string[] }[]; missing: string[] };
export const plainRoy = (answer: RoyAnswer | null): PlainAnswer["answer"] => answer && {
  status: answer.status, conclusion: answer.conclusion, findings: answer.steps.map(({ finding, emails }) => ({ text: finding, emails: sorted(emails) })),
  conflicts: answer.conflicts.map(({ description, emails }) => ({ text: description, emails: sorted(emails) })), missing: answer.missing,
};

const mailbox = () => datasetOf("original").threads.map(({ id, emails }) => `=== conversation ${id}\n${emails.map((e) => `[${e.id}] ${e.sentAt}, from ${displayPerson(e.sender)} to ${e.to.map(displayPerson).join(", ")}, subject "${e.subject}"\n${e.body}`).join("\n\n")}`).join("\n\n");

const writer = `You write exam questions about the mailbox of a company, to find out how well a system answers questions from emails. You get all emails. Think like a colleague who needs the answer for work and does not know which emails exist.

Rules
- Every question has one right answer that a careful reader of the emails would agree on. Read the emails again before you write the expected answer, and check every count by listing its members.
- Vary the questions: a single fact; a fact that needs several conversations; a list that must be complete; a count; a comparison; a calculation with amounts from different emails; the order of events and how much time lay between them; why something happened; what would happen if something changed; what applies to one case but not to another; a question with a wrong assumption; who told whom; something that is close to what the emails say but is not in them.
- About one in five is not answered by the emails. One or two are in Hebrew, with the expected answer in Hebrew.
- Do not ask about the wording of an email, about ids, or for opinions. Do not name an email or its date when a colleague would not know it.
- Do not write two questions about the same fact.
- required has only facts that the question asks for, not extra detail that would be nice.`;
const reviewer = `You check exam questions about a mailbox before they are used. You get all emails and the questions with their expected answers. For every question, work out the answer yourself from the emails first. Then say whether the expected answer is right and complete, whether the question has only one sensible reading, and whether every required fact is really asked for. Be strict: a question that a careful reader could answer differently is unclear.`;
const judge = `You judge one answer to a question about a mailbox. You get all emails, the question, the expected answer with its required facts, and the answer.

- correct is true when the answer gives every required fact, in any wording or language, and nothing in it contradicts the emails on a point that the question asks about. Facts count wherever they stand in the answer. For a question that the emails do not answer, it is correct when the answer says so and does not make up an answer; related facts that it adds do no harm.
- The expected answer was written by a person and can be wrong. If the emails show that the answer is right and the expected one is not, judge by the emails and say so in reason.
- unsupported lists every claim in the answer that the emails do not say and that does not follow from them. Do not list estimates and conclusions that the answer marks as such, differences in wording, or rounding. Quote the claim. Empty when there is none.
- Length, style and extra detail do not matter.`;

async function ask<T>(provider: ChatProvider, instructions: string, content: string, name: string, schema: z.ZodType<T>): Promise<T> {
  const { $schema: _, ...json } = z.toJSONSchema(schema, { target: "draft-7" }) as Record<string, unknown>;
  for (let tries = 1; ; tries++) {
    const reply = await provider.complete({ messages: [{ role: "system", content: instructions }, { role: "user", content }], jsonSchema: { name, schema: json }, reasoning: true });
    try {
      return schema.parse(JSON.parse(reply.message.content ?? ""));
    } catch (error) {
      if (tries === 3) throw error;
    }
  }
}

if (import.meta.main) {
  loadEnv();
  const { values, positionals: [command] } = parseArgs({ allowPositionals: true, options: { out: { type: "string" }, questions: { type: "string" }, answers: { type: "string" }, count: { type: "string", default: "26" }, parallel: { type: "string", default: "4" } } });
  const provider = liveProvider();
  const emails = `The emails:\n\n${mailbox()}`;
  const load = () => (JSON.parse(readFileSync(values.questions!, "utf8")) as { questions: BlindQuestion[] }).questions;
  if (command === "write") {
    const { questions } = await ask(provider, writer, `${emails}\n\nWrite ${values.count} questions. Use the ids B01, B02 and so on.`, "questions", z.object({ questions: z.array(questionSchema) }));
    writeFileSync(values.out!, `${JSON.stringify({ written_by: provider.model, written_at: new Date().toISOString(), questions }, null, 1)}\n`);
    console.log(`${questions.length} questions written by ${provider.model}.`);
  } else if (command === "review") {
    const { reviews } = await ask(provider, reviewer, `${emails}\n\nThe questions:\n${JSON.stringify(load(), null, 1)}`, "reviews", z.object({ reviews: z.array(z.object({ id: z.string(), own_answer: z.string(), verdict: z.enum(["good", "wrong", "unclear"]), reason: z.string() })) }));
    if (values.out) writeFileSync(values.out, `${JSON.stringify({ reviewed_by: provider.model, reviews }, null, 1)}\n`);
    for (const { id, verdict, reason } of reviews) if (verdict !== "good") console.log(`${id} ${verdict}: ${reason}`);
    console.log(`${reviews.filter(({ verdict }) => verdict === "good").length} of ${reviews.length} are good, says ${provider.model}.`);
  } else if (command === "judge") {
    const shared = royQuestions.map(({ id, question, status, answer }) => ({ id, question, answerable: status === "answered", expected: answer, required: [] as string[] }));
    const questions = new Map([...shared, ...(values.questions ? load() : [])].map((q) => [q.id, q]));
    const done = new Set(existsSync(values.out!) ? readFileSync(values.out!, "utf8").split("\n").filter(Boolean).map((line) => (JSON.parse(line) as Verdict).key) : []);
    const queue = readFileSync(values.answers!, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as PlainAnswer).filter(({ key }) => !done.has(key));
    // The order says nothing about who wrote what.
    queue.sort(() => Math.random() - 0.5);
    await Promise.all(Array.from({ length: Number(values.parallel) }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const { key, id, answer } = item;
        const { question, answerable, expected, required } = questions.get(id)!;
        const verdict = answer === null ? { correct: false, missing_or_wrong: ["There is no answer."], unsupported: [], reason: "No answer passed the checks of the solution." }
          : await ask(provider, judge, `${emails}\n\nQuestion: ${question}\nAnswered by the emails: ${answerable ? "yes" : "no"}\nExpected answer: ${expected}${required.length ? `\nRequired facts:\n${required.map((r) => `- ${r}`).join("\n")}` : ""}\n\nThe answer to judge:\n${JSON.stringify(answer, null, 1)}`, "verdict", z.object({ correct: z.boolean(), missing_or_wrong: z.array(z.string()), unsupported: z.array(z.string()), reason: z.string() }));
        appendFileSync(values.out!, `${JSON.stringify({ key, id, ...verdict } satisfies Verdict)}\n`);
      }
    }));
  } else throw new Error("Say write, review or judge.");
}
