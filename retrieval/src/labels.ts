import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Extraction } from "./extract.ts";

// What a person expects from an email. Only the fields that are written are compared.
const oneOrMore = z.union([z.string(), z.array(z.string())]);
const factLabel = z.strictObject({
  type: oneOrMore,
  subject: z.string().optional(),
  subjectForm: z.string().optional(),
  object: z.string().optional(),
  objectForm: z.string().optional(),
  amount: z.number().optional(),
  period: z.string().optional(),
  certainty: z.string().optional(),
  date: z.string().nullable().optional(),
});
const eventLabel = z.strictObject({
  type: oneOrMore,
  complaint: z.boolean().optional(),
  organizations: z.array(z.string()).optional(),
  products: z.array(z.string()).optional(),
  date: z.string().nullable().optional(),
  cause: z.null().optional(),
});
const roleLabel = z.strictObject({ name: z.string(), role: z.string() });
const label = z.strictObject({
  organizations: z.array(roleLabel).optional(),
  facts: z.array(factLabel).optional(),
  events: z.array(eventLabel).optional(),
});
type FactLabel = z.infer<typeof factLabel>;
type EventLabel = z.infer<typeof eventLabel>;
type Fact = Extraction["facts"][number];
type Event = Extraction["events"][number];

export async function loadLabels() {
  const text = await readFile(new URL("../evaluation/labels.json", import.meta.url), "utf8");
  return z.record(z.string(), label).parse(JSON.parse(text));
}

/** missing: expected but not found. extra: found but not expected, for a person to judge. */
export function compare({ organizations = [], facts = [], events = [] }: z.infer<typeof label>, found: Extraction) {
  return {
    missing: [
      ...organizations.filter(
        (wanted) => !found.organizations.some(({ name, role }) => names(wanted.name, name) && wanted.role === role),
      ),
      ...facts.filter((wanted) => !found.facts.some((fact) => factFits(wanted, fact))),
      ...events.filter((wanted) => !found.events.some((event) => eventFits(wanted, event))),
    ],
    extra: [
      ...found.facts.filter((fact) => !facts.some((wanted) => factFits(wanted, fact))),
      ...found.events.filter((event) => !events.some((wanted) => eventFits(wanted, event))),
    ],
  };
}

function factFits(wanted: FactLabel, fact: Fact) {
  return (
    [wanted.type].flat().includes(fact.type) &&
    names(wanted.subject, fact.subject.name) &&
    names(wanted.object, fact.object.name) &&
    same(wanted.subjectForm, fact.subject.form) &&
    same(wanted.objectForm, fact.object.form) &&
    same(wanted.amount, fact.amount?.value) &&
    names(wanted.period, fact.period ?? "") &&
    same(wanted.certainty, fact.certainty) &&
    same(wanted.date, fact.date)
  );
}

function eventFits(wanted: EventLabel, event: Event) {
  return (
    [wanted.type].flat().includes(event.type) &&
    same(wanted.complaint, event.complaint) &&
    (wanted.organizations ?? []).every((name) => event.organizations.some((found) => names(name, found))) &&
    (wanted.products ?? []).every((name) => event.products.some((found) => names(name, found.name))) &&
    same(wanted.date, event.date) &&
    same(wanted.cause, event.cause)
  );
}

function same(wanted: unknown, found: unknown) {
  return wanted === undefined || wanted === found;
}

function names(wanted: string | undefined, found: string) {
  return wanted === undefined || found.toLowerCase().includes(wanted.toLowerCase());
}
