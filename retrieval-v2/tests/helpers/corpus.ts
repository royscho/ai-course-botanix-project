import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Corpus } from "../../src/agent.ts";
import { parseDataset, type Dataset } from "../../src/emails.ts";
import { ground } from "../../src/grounding.ts";
import { Graph } from "../../src/graph.ts";
import { emptyUsage } from "../../src/provider.ts";
import type { RawClaim, RawEvent, RawExtraction, Ref } from "../../src/schema.ts";
import { TextIndex } from "../../src/search.ts";

/** A small made-up mailbox. Its names and numbers have nothing to do with the course data. */
type M = { id: string; from: string; to?: string[]; at?: string; body: string; reply?: string };
export const thread = (id: string, subject: string, ...messages: M[]) => ({
  thread_id: id, subject,
  messages: messages.map(({ id: message_id, from, to = ["kim@acme.example"], at = "2021-05-03T09:00:00+02:00", body, reply }) => ({ message_id, in_reply_to: reply ?? null, sent_at: at, sender: from, to, body })),
});
export const person = (name: string): Ref => ({ kind: "person", name, form: null });
export const company = (name: string): Ref => ({ kind: "organization", name, form: null });
export const product = (name: string, form: Ref["form"] = null): Ref => ({ kind: "product", name, form });
export const project = (name: string): Ref => ({ kind: "project", name, form: null });
export const claim = (message_id: string, predicate: RawClaim["predicate"], subject: Ref, object: Ref | null, quote: string, more: Partial<RawClaim> = {}): RawClaim => ({ message_id, predicate, subject, object, quote, quantity: null, time: null, certainty: "stated", detail: null, context: [], ...more });
export const event = (message_id: string, type: RawEvent["type"], quote: string, more: Partial<RawEvent> = {}): RawEvent => ({ message_id, type, quote, complaint: "no", summary: quote, participants: [], products: [], references: [], quantity: null, time: null, cause: null, uncertainty: null, context: [], ...more });

export function corpusOf(threads: unknown[], readings: Record<string, Partial<RawExtraction>> = {}): Corpus & { dataset: Dataset } {
  const dataset = parseDataset(threads);
  const extractions = new Map(dataset.threads.map((t) => [t.id, ground({ claims: [], events: [], ...readings[t.id] }, t, dataset.owner)]));
  return {
    dataset, graph: new Graph(dataset, extractions), index: new TextIndex(dataset),
    knowledge: {
      extractions, usage: emptyUsage(), seconds: 0,
      coverage: { threads: threads.length, messages: dataset.emails.length, threadsRead: threads.length, messagesRead: dataset.emails.length, missing: [], stale: [], unused: [], damaged: [], models: ["test"], origins: ["curated"], claims: 0, events: 0, rejected: 0, messagesWithNothing: [] },
    },
  };
}

/** Mint: 300 seeds a month, 2 kg per 100 seeds, 5 kg a month for Orchid. */
export function mintCorpus({ order = 5, unit = "kg", seeds = 300 } = {}) {
  return corpusOf(
    [
      thread("T1", "Seeds", { id: "M-1", from: "kim@acme.example", to: ["sol@seedco.example"], body: `Seedco is our only source of mint seeds. Please keep sending ${seeds} seeds every month.` }),
      thread("T2", "Yield", { id: "M-2", from: "kim@acme.example", to: ["bo@acme.example"], body: "For planning, count on 2 kg of fresh mint per 100 seeds." }),
      thread("T3", "Order", { id: "M-3", from: "kim@acme.example", to: ["pat@orchid.example"], body: `Your standing order is ${order} ${unit} of fresh mint every month.` }),
      thread("T4", "Basil", { id: "M-4", from: "kim@acme.example", to: ["pat@orchid.example"], body: "You also get 1 kg of fresh basil every month." }),
    ],
    {
      T1: { claims: [claim("M-1", "sole_supplier_of", company("Seedco"), product("mint", "seeds"), "Seedco is our only source of mint seeds"), claim("M-1", "supplies", company("Seedco"), product("mint", "seeds"), `Please keep sending ${seeds} seeds every month`, { quantity: { value: seeds, unit: "seeds", per_value: 1, per_unit: "month" } })] },
      T2: { claims: [claim("M-2", "yields", product("mint", "seeds"), product("mint", "fresh"), "count on 2 kg of fresh mint per 100 seeds", { quantity: { value: 2, unit: "kg", per_value: 100, per_unit: "seeds" }, certainty: "estimate" })] },
      T3: { claims: [claim("M-3", "standing_order", company("Orchid"), product("mint", "fresh"), `standing order is ${order} ${unit} of fresh mint every month`, { quantity: { value: order, unit, per_value: 1, per_unit: "month" } })] },
      T4: { claims: [claim("M-4", "standing_order", company("Orchid"), product("basil", "fresh"), "1 kg of fresh basil every month", { quantity: { value: 1, unit: "kg", per_value: 1, per_unit: "month" } })] },
    },
  );
}

export const courseThreads = () => JSON.parse(readFileSync(fileURLToPath(new URL("../../../retrieval/data/emails.json", import.meta.url)), "utf8")) as any[];
export const projectFolder = fileURLToPath(new URL("../../", import.meta.url));
