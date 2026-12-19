import type { Answer, Citation } from "./answer.ts";
import { isHebrew } from "./text.ts";

const words = {
  en: { answered: "Answered", partial: "Partly answered", no_answer: "The emails do not say", needs_clarification: "Needs clarification", error: "Technical problem", findings: "How the emails show it", conflicts: "Messages that disagree", missing: "Not in the emails", path: "Steps taken", calc: "Calculations", inference: "conclusion, no message says it", checks: "Checked by code: sources were seen, quotes are exact, numbers, dates and names occur in the sources. A person should check:", coverage: "Coverage" },
  he: { answered: "נמצאה תשובה", partial: "תשובה חלקית", no_answer: "המיילים לא אומרים", needs_clarification: "צריך הבהרה", error: "תקלה טכנית", findings: "איך המיילים מראים את זה", conflicts: "הודעות שסותרות זו את זו", missing: "מה לא כתוב במיילים", path: "צעדי החקירה", calc: "חישובים", inference: "מסקנה, אף הודעה לא אומרת זאת במפורש", checks: "הקוד בדק שהמקורות נקראו, שהציטוטים מדויקים ושהמספרים, התאריכים והשמות מופיעים במקורות. כדאי שאדם יבדוק:", coverage: "כיסוי" },
};
const citation = ({ message_id, quote, field }: Citation) => `[${message_id}] "${quote.replace(/\s+/g, " ")}"${field === "body" ? "" : ` (${field})`}`;

/** The answer for people. It only prints what is in the checked answer. */
export function render(answer: Answer, { trace = true } = {}): string {
  const t = words[isHebrew(answer.question) ? "he" : "en"];
  const out = [`${t[answer.status]}`, "", answer.conclusion];
  if (answer.error) out.push("", `${answer.error.kind}: ${answer.error.message}`);
  if (answer.findings.length) {
    out.push("", `${t.findings}:`);
    answer.findings.forEach(({ statement, kind, evidence, results }, index) => {
      out.push(`${index + 1}. ${statement}${kind === "inference" ? ` (${t.inference})` : ""}${results.length ? ` [${results.join(", ")}]` : ""}`);
      for (const item of evidence.slice(0, 12)) out.push(`   ${citation(item)}`);
      if (evidence.length > 12) out.push(`   + ${evidence.length - 12}: ${evidence.slice(12).map(({ message_id }) => message_id).join(", ")}`);
    });
  }
  const used = new Set(answer.findings.flatMap(({ results }) => results.map((result) => result.split(".")[0])));
  const calculations = answer.calculations.filter(({ id }) => used.has(id));
  if (calculations.length) {
    out.push("", `${t.calc}:`);
    for (const { id, steps, notes } of calculations) out.push(`- ${id}: ${steps.map(({ expression }) => expression).join("; ")}${notes.length ? `. ${notes.join(" ")}` : ""}`);
  }
  if (answer.conflicts.length) {
    out.push("", `${t.conflicts}:`);
    for (const { description, evidence } of answer.conflicts) out.push(`- ${description}`, ...evidence.map((item) => `   ${citation(item)}`));
  }
  if (answer.missing.length) out.push("", `${t.missing}:`, ...answer.missing.map((line) => `- ${line}`));
  if (trace) {
    out.push("", `${t.path}:`);
    for (const { step, tool, input, ok, note, preview } of answer.trace) out.push(`${step}. ${tool} ${tool === "submitAnswer" ? "" : JSON.stringify(input)} -> ${ok ? preview || note : `refused: ${note}`}`);
  }
  if (answer.checks.review.length) out.push("", t.checks, ...answer.checks.review.map((line) => `- ${line}`));
  const { coverage: c, run } = answer;
  out.push("", `${t.coverage}: ${c.messages_seen}/${c.messages} messages seen, ${c.messages_read_by_graph}/${c.messages} in the graph, ${c.text_searches} text searches${c.cut_results.length ? `, not looked at: ${c.cut_results.join("; ")}` : ""}.`);
  out.push(`${run.mode} ${run.model}, ${run.tool_calls} tool calls, ${run.usage.input} input and ${run.usage.output + run.usage.reasoning} output tokens, ${run.seconds} s.`);
  return out.join("\n");
}
