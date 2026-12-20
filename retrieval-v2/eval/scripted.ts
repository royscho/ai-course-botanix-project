import type { Draft } from "../src/answer.ts";
import { emptyUsage, type ChatProvider, type Message } from "../src/provider.ts";
import { shortQuote } from "../src/text.ts";

/**
 * Investigations with a fixed order of tool calls, for demonstrations and checks without a model.
 * The tools, the calculation, the citations and the answer checks are the real ones, and every name and number in an answer
 * is taken from a tool result. Nothing here says how well a model finds its own way. src/ never imports this file.
 */
type Call = [tool: string, input: unknown];
type Results = { all: any[]; last: (tool: string) => any };
export type Script = { id: string; question: string; data?: string; turns: ((results: Results) => Call[])[] };

export function scripted({ turns }: Script): ChatProvider {
  let turn = 0;
  return {
    model: "none (scripted)", mode: "scripted",
    async complete({ messages }) {
      // What the agent loop looked up by itself stands below the question, one result in each line.
      const given = messages.filter(({ role }) => role === "user").flatMap(({ content }) => [...String(content).matchAll(/^(resolve|neighbors) \{.*?\}: (\{.*\})$/gm)].map(([, tool, result]) => ({ tool, ...JSON.parse(result!) })));
      const all = withQuotes([...given, ...messages.filter((m): m is Extract<Message, { role: "tool" }> => m.role === "tool").map(({ content, tool_call_id }) => ({ tool: tool_call_id.split("/")[1], ...JSON.parse(content) }))].filter(({ repeated }) => !repeated));
      const next = turns[turn];
      if (!next) throw new Error(`The script has no step ${turn + 1}. The last result was ${JSON.stringify(all.at(-1)).slice(0, 600)}`);
      const calls = next({ all, last: (tool) => all.findLast((result) => result.tool === tool) });
      turn++;
      return { message: { role: "assistant", content: null, tool_calls: calls.map(([name, input], i) => ({ id: `${turn}.${i}/${name}`, type: "function", function: { name, arguments: JSON.stringify(input) } })) }, usage: emptyUsage(), retries: 0, ms: 0 };
    },
  };
}

/** A result has either the quote or, once for each message, the whole text. A script quotes the text then, cut like the saved live answers, so that the files do not repeat the mailbox. */
function withQuotes(results: any[]): any[] {
  const texts = new Map<string, string>();
  JSON.stringify(results, (_, part) => (typeof part?.id === "string" && typeof part.text === "string" && texts.set(part.id, part.text), part));
  return JSON.parse(JSON.stringify(results, (_, part) => (typeof part?.message === "string" && part.quote === undefined ? { ...part, quote: shortQuote(texts.get(part.message) ?? "") } : part)));
}
const quote = (line: any) => (line.evidence as { message: string; quote: string }[]).map(({ message, quote: words }) => ({ message_id: message, quote: words }));
const submit = (draft: Partial<Draft> & Pick<Draft, "conclusion" | "findings">): Call[] => [["submitAnswer", { status: "answered", conflicts: [], missing: [], ...draft }]];
const fact = (statement: string, evidence: Draft["findings"][number]["evidence"], result_ids: string[] = []) => ({ statement, kind: "fact" as const, evidence, result_ids });
const of = (results: Results, type: string) => results.last("neighbors").connections.filter((line: any) => line.type === type);
const words = (text: string) => text.replaceAll("_", " ");
const clock = (line: any) => line.when.split(" ")[1];
const day = (line: any) => new Date(`${line.when.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** The chain behind a late delivery, for any product, customer and booking. */
const lateDelivery = (product: string, data = "original"): Script => ({
  id: `late-${product}`, question: `Why was the ${product} delivery late?`, data,
  turns: [
    () => [["resolve", { names: [product] }]],
    () => [["events", { products: [product], types: ["delivery_promised", "goods_ready", "goods_received", "late_delivery"] }]],
    (r) => [["events", { references: [...new Set(r.last("events").events.flatMap((e: any) => e.references ?? e.reference_in_its_thread ?? []))] }]],
    (r) => {
      const [first, second] = r.all.filter(({ tool }) => tool === "events");
      const pick = (list: any, type: string) => list.events.find((e: any) => e.type === type);
      const promised = pick(first, "delivery_promised");
      const arrived = pick(first, "goods_received") ?? pick(first, "late_delivery");
      const [booked, asked, agreed, left, ready, board] = ["pickup_scheduled", "pickup_change_requested", "pickup_change_accepted", "pickup_completed", "goods_ready", "schedule_shown"].map((type) => pick(second, type));
      const ref = asked.references[0];
      return submit({
        conclusion: `The pickup ${ref} was moved to ${clock(agreed)} and ${agreed.from.split(" (")[0]} agreed, but the board still showed ${clock(board)}. The ${product} was ready at ${clock(ready)}, after the van had left at ${clock(left)}, and it arrived on ${day(arrived)} instead of ${day(promised)}.`,
        findings: [
          fact(`Delivery was promised for ${day(promised)}.`, quote(promised)),
          ...(booked ? [fact(`The courier was booked with ${ref}.`, quote(booked))] : []),
          fact(`The courier asked to move ${ref} to ${clock(asked)}, and ${agreed.from.split(" (")[0]} agreed.`, [...quote(asked), ...quote(agreed)]),
          fact(`The van left at ${clock(left)}.`, quote(left)),
          fact(`The ${product} was ready at ${clock(ready)}, while the board still showed ${clock(board)}.`, [...quote(ready), ...quote(board)]),
          fact(`It arrived on ${day(arrived)}.`, quote(arrived)),
          { statement: `The ${product} missed the van because it was prepared for the old time.`, kind: "inference", evidence: [...quote(left), ...quote(ready), ...quote(board)], result_ids: [] },
        ],
        missing: ["Who should have updated the board. No message says it."],
      });
    },
  ],
});

/** What is left of a crop after one customer's standing order. */
const remainder = (product: string, customer: string, data = "original", extra?: { question: string; seeds: string }): Script => ({
  id: `left-${product.replace(" ", "-")}-${data}${extra ? "-if" : ""}`, data, question: extra?.question ?? `How much ${product} is left each month after ${customer}'s order?`,
  turns: [
    () => [["resolve", { names: [product, customer] }]],
    () => [["neighbors", { ids: [product], types: ["yields", "standing_order", "supplies", "sole_supplier_of"] }]],
    (r) => {
      const rate = of(r, "yields")[0];
      const seeds = [...of(r, "supplies"), ...of(r, "standing_order")].find((line: any) => /seed.* per month/.test(line.amount ?? ""));
      const order = of(r, "standing_order").find((line: any) => line.from.name === customer);
      return [["calculate", { steps: [{ id: "harvest", op: "multiply", args: [extra?.seeds ?? seeds.id, rate.id] }, { id: "left", op: "subtract", args: ["harvest", order.id] }] }]];
    },
    (r) => {
      const { id, result, steps, operands } = r.last("calculate");
      const harvest = `${steps[0].value} kg`;
      const order = operands.at(-1);
      return submit({
        conclusion: `About ${result.value} kg of ${product} is left each month, by the planning figure: a harvest of about ${harvest} minus ${customer}'s ${order.value} kg.`,
        findings: [{ statement: `${steps[0].expression}. ${steps[1].expression}.`, kind: "computed", evidence: [], result_ids: [id] }],
        missing: ["The real harvest and the stock. The yield is a planning estimate."],
      });
    },
  ],
});

export const scripts: Script[] = [
  {
    id: "lead", question: "Who is in charge of the Centella project for Shannel?",
    turns: [
      () => [["resolve", { names: ["Centella project", "Shannel"] }]],
      (r) => [["neighbors", { ids: [r.last("resolve").results[0].candidates.find((c: any) => c.id.startsWith("project:")).id] }]],
      (r) => {
        const [line] = of(r, "leads");
        const name = line.from.name.split(" (")[0];
        return submit({ conclusion: `${name} leads the ${line.to.name}.`, findings: [fact(`${name} leads the ${line.to.name}.`, quote(line))] });
      },
    ],
  },
  lateDelivery("sage"),
  {
    id: "complaints", question: "What do customers complain about most?",
    turns: [
      () => [["aggregate", { metric: "count_incidents", group_by: "type", complaints: "only" }]],
      (r) => {
        const { id, groups, total } = r.last("aggregate");
        const [top, ...rest] = groups;
        return submit({
          conclusion: `${words(top.name)}: ${top.value} of ${total} complaints. Then ${rest.map((g: any) => `${words(g.name)} ${g.value}`).join(", ")}.`,
          findings: [fact(`${words(top.name)} comes up in ${top.value} complaints.`, [], [`${id}.${top.name}`]), ...rest.map((g: any) => fact(`${words(g.name)} comes up in ${g.value} complaints.`, [], [`${id}.${g.name}`]))],
        });
      },
    ],
  },
  {
    id: "supplier", question: "How would losing Selssen as a supplier affect our sales to Buyfon?",
    turns: [
      () => [["resolve", { names: ["Selssen", "Buyfon"] }]],
      () => [["neighbors", { ids: ["organization:selssen", "organization:buyfon"], types: ["sole_supplier_of", "standing_order"] }]],
      (r) => [["neighbors", { ids: [of(r, "sole_supplier_of")[0].to.id.replace(/ \[.*/, "")], types: ["yields", "standing_order", "supplies", "sole_supplier_of"] }]],
      (r) => {
        const seeds = [...of(r, "supplies"), ...of(r, "standing_order")].find((line: any) => /seed.* per month/.test(line.amount ?? ""));
        return [["calculate", { steps: [{ id: "harvest", op: "multiply", args: [seeds.id, of(r, "yields")[0].id] }, { id: "left", op: "subtract", args: ["harvest", of(r, "standing_order").find((line: any) => line.from.name === "Buyfon").id] }] }]];
      },
      (r) => {
        const { id, steps, operands } = r.last("calculate");
        const sole = of(r, "sole_supplier_of")[0];
        const order = operands.at(-1);
        return submit({
          conclusion: `It would put Buyfon's whole standing order of ${order.value} kg of fresh lemon balm a month at risk, because Selssen is the only supplier of the seeds it is grown from.`,
          findings: [
            fact("Selssen is the only supplier of lemon balm seeds.", quote(sole)),
            { statement: `The seeds give about ${steps[0].value} kg a month by the planning figure, and Buyfon takes ${order.value} kg of it.`, kind: "computed", evidence: [], result_ids: [id] },
            { statement: "Without these seeds there is no new lemon balm to fill Buyfon's order.", kind: "inference", evidence: quote(sole), result_ids: [id] },
          ],
          missing: ["Seeds or plants in stock, how soon another supplier could step in, and what the order is worth."],
        });
      },
    ],
  },
  remainder("lemon balm", "Buyfon"),
  remainder("lemon balm", "Buyfon", "quantities"),
  remainder("lemon balm", "Buyfon", "original", { question: "If Selssen delivered only 450 lemon balm seeds a month, how much would be left after Buyfon's order?", seeds: "given:450 seeds/month" }),
  lateDelivery("thyme", "renamed"),
  {
    id: "no-cause", question: "Why was Brindleworks' peppermint late?",
    turns: [
      () => [["events", { participants: ["Brindleworks"] }]],
      () => [["searchEmails", { query: "Brindleworks peppermint late reason" }]],
      (r) => {
        const [event] = r.last("events").events;
        return submit({ status: "no_answer", conclusion: "The emails do not say why. Only the complaint is there.", findings: [fact(`${event.customer} complained about late ${event.products[0]}.`, quote(event))], missing: ["Any explanation of the delay."] });
      },
    ],
  },
];
