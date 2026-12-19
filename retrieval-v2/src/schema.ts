import { z } from "zod";

/** The vocabulary of the knowledge graph. It describes the domain, never a question. */
export const predicates = [
  "leads", "offers_help", "job_title", "project_for", "project_product", "ready_on", "target_quantity",
  "supplies", "sole_supplier_of", "standing_order", "yields",
] as const;
export const eventTypes = [
  "late_delivery", "out_of_stock", "packaging_problem", "quality_problem", "billing_problem", "unanswered_request",
  "delivery_promised", "goods_sent", "goods_received", "goods_ready", "pickup_scheduled", "pickup_change_requested",
  "pickup_change_accepted", "pickup_completed", "schedule_shown", "other",
] as const;
export const certainties = ["stated", "goal", "estimate", "promise", "request"] as const;

const ref = z.object({
  kind: z.enum(["person", "organization", "product", "project"]),
  name: z.string().describe("As written in the thread, without the form. 'rosemary', 'Dana', 'Rosemary project'."),
  form: z.enum(["seeds", "fresh", "dried"]).nullable().describe("Products only, and only when the thread says it. Otherwise null."),
});
const time = z
  .object({
    date: z.string().nullable().describe("YYYY-MM-DD. Work it out from sent_at and weekday. Null if no exact day is known."),
    clock: z.string().nullable().describe("HH:MM in 24 hours, only when a clock time is written. noon is 12:00."),
    words: z.string().describe("The exact words in the message that give the day or time, e.g. 'on Sunday' or 'at 9:15 tomorrow'."),
  })
  .nullable();
const quantity = z
  .object({
    value: z.number(),
    unit: z.string().describe("kg, g, seeds, ..."),
    per_value: z.number().nullable().describe("For rates: 50 in '2 g per 50 plants', 1 in '7 g every week'. Null when it is no rate."),
    per_unit: z.string().nullable().describe("For rates: 'plants', 'week', 'month', ... Null when it is no rate."),
  })
  .nullable();
const context = z
  .array(z.object({ message_id: z.string(), quote: z.string() }))
  .describe("Exact words from OTHER messages of this thread that are needed to understand this one, e.g. the booking number or the product. Empty if none.");
const quote = z.string().describe("Exact words copied from the body of message_id that state this. Do not change or shorten words inside it.");

export const claimSchema = z.object({
  message_id: z.string().describe("The message that says it."),
  predicate: z.enum(predicates).describe(
    "leads: person -> project, when a message says that somebody runs, leads or is in charge of it. offers_help: person -> project. job_title: person -> organization, with the title in detail. project_for: project -> customer organization. project_product: project -> the plant it grows. ready_on: project, with time. target_quantity: project -> product, an amount wanted or aimed at. supplies: the SELLING organization -> product, with the repeated amount if there is one. sole_supplier_of: the selling organization -> product, when nobody else sells it; list the amount apart as supplies. standing_order: the BUYING organization -> product, with the repeated amount. yields: what is sown -> what is harvested, with the rate.",
  ),
  subject: ref,
  object: ref.nullable(),
  quantity,
  time,
  certainty: z.enum(certainties).describe("stated: said as a fact. goal: wanted, hoped for or aimed at. estimate: an expected or planning figure, or an average of the past. promise: will happen. request: asked for."),
  detail: z.string().nullable(),
  quote,
  context,
});
export const eventSchema = z.object({
  message_id: z.string().describe("The message that reports it."),
  type: z.enum(eventTypes),
  complaint: z.enum(["yes", "no", "unclear"]).describe("yes: a customer reports a problem with words of displeasure, harm or a demand. unclear: a customer only mentions it or asks what happened. no: not from a customer, or no problem."),
  summary: z.string().describe("One short sentence with the names. Only what the message says, never a guessed cause."),
  participants: z.array(ref).describe("People and organizations it happened to or who did it."),
  products: z.array(ref).describe("Only plants that are named. Leave out vague words such as 'the herbs' or 'the delivery'."),
  references: z.array(z.string()).describe("Booking or slip numbers of this event, also when another message of the thread writes them."),
  quantity,
  time,
  cause: z.string().nullable().describe("Only a cause this message itself gives. Otherwise null."),
  uncertainty: z.string().nullable().describe("What is not clear about this reading, e.g. 'the product is not named'. Otherwise null."),
  quote,
  context,
});
export const extractionSchema = z.object({ claims: z.array(claimSchema), events: z.array(eventSchema) });

export type Ref = z.infer<typeof ref>;
export type RawClaim = z.infer<typeof claimSchema>;
export type RawEvent = z.infer<typeof eventSchema>;
export type RawExtraction = z.infer<typeof extractionSchema>;
export type Quantity = NonNullable<z.infer<typeof quantity>>;
export type Time = { date: string | null; clock: string | null; words: string };
export type Certainty = (typeof certainties)[number];
export type Predicate = (typeof predicates)[number];
export type EventType = (typeof eventTypes)[number];
export type Span = { message_id: string; quote: string; start: number; end: number; role: "states" | "context" };

/** An item that passed the checks. Its id names the message, so it stays readable and stable. */
export type Claim = Omit<RawClaim, "quote" | "context" | "time"> & { id: string; time: Time | null; evidence: Span[]; notes: string[] };
export type Event = Omit<RawEvent, "quote" | "context" | "time"> & { id: string; time: Time | null; evidence: Span[]; notes: string[] };
export type Rejected = { message_id: string; kind: "claim" | "event"; label: string; reasons: string[] };
export type ThreadExtraction = { claims: Claim[]; events: Event[]; rejected: Rejected[] };
