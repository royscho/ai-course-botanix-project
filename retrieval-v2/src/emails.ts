import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { titleCase } from "./text.ts";

const messageSchema = z.object({
  message_id: z.string().min(1),
  in_reply_to: z.string().min(1).nullable(),
  sent_at: z.string(),
  sender: z.string().min(3),
  to: z.array(z.string().min(3)).min(1),
  body: z.string().min(1),
});
const datasetSchema = z.array(z.object({ thread_id: z.string().min(1), subject: z.string(), messages: z.array(messageSchema).min(1) })).min(1);

export type Person = { id: string; name: string; organization: string };
export type Email = {
  id: string;
  threadId: string;
  subject: string;
  inReplyTo: string | null;
  /** The original text, with its own offset. */
  sentAt: string;
  sender: Person;
  to: Person[];
  body: string;
  /** JSON pointer into the source file. */
  source: string;
};
export type Thread = { id: string; subject: string; emails: Email[] };
export type Dataset = { hash: string; emails: Email[]; threads: Thread[]; byId: Map<string, Email>; people: Map<string, Person>; owner: string; warnings: string[] };

export class DatasetError extends Error {
  problems: string[];
  constructor(problems: string[]) {
    super(`The email file is not valid:\n- ${problems.join("\n- ")}`);
    this.problems = problems;
  }
}

export const sha256 = (value: unknown) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex");

/** An id without the address itself, so tools, prompts and reports never carry one. */
function personOf(address: string, domains: Map<string, Set<string>>): Person {
  const [local = "", domain = ""] = address.trim().toLowerCase().split("@");
  const label = domain.split(".")[0] ?? domain;
  const sameLabel = domains.get(label) ?? new Set([domain]);
  const organization = sameLabel.size > 1 ? domain.replaceAll(".", "-") : label;
  return { id: `person:${local}/${organization}`, name: titleCase(local.replace(/[._]/g, " ")), organization };
}

const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

/** Reads the raw threads, refuses anything inconsistent, and keeps text, offsets and source positions as they were. */
export function parseDataset(raw: unknown): Dataset {
  const parsed = datasetSchema.safeParse(raw);
  if (!parsed.success) throw new DatasetError(parsed.error.issues.slice(0, 20).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`));

  const problems: string[] = [];
  const warnings: string[] = [];
  const domains = new Map<string, Set<string>>();
  for (const { messages } of parsed.data) {
    for (const address of messages.flatMap(({ sender, to }) => [sender, ...to])) {
      if (!/^[^@\s]+@[^@\s]+$/.test(address)) problems.push(`Not an email address in sender or to: "${address}"`);
      const domain = address.toLowerCase().split("@")[1] ?? "";
      const label = domain.split(".")[0]!;
      domains.set(label, (domains.get(label) ?? new Set()).add(domain));
    }
  }

  const byId = new Map<string, Email>();
  const people = new Map<string, Person>();
  const threads: Thread[] = [];
  const seenThreads = new Set<string>();
  const person = (address: string) => {
    const found = personOf(address, domains);
    if (!people.has(found.id)) people.set(found.id, found);
    return people.get(found.id)!;
  };
  parsed.data.forEach(({ thread_id, subject, messages }, t) => {
    if (seenThreads.has(thread_id)) problems.push(`${thread_id} appears twice`);
    seenThreads.add(thread_id);
    const emails = messages.map((message, m): Email => {
      if (!timestamp.test(message.sent_at) || Number.isNaN(Date.parse(message.sent_at))) problems.push(`${message.message_id}: sent_at is not an ISO time with an offset`);
      const email: Email = {
        id: message.message_id, threadId: thread_id, subject, inReplyTo: message.in_reply_to, sentAt: message.sent_at,
        sender: person(message.sender), to: message.to.map(person), body: message.body, source: `/${t}/messages/${m}`,
      };
      if (byId.has(email.id)) problems.push(`${email.id} appears twice`);
      byId.set(email.id, email);
      return email;
    });
    threads.push({ id: thread_id, subject, emails });
  });

  for (const email of byId.values()) {
    const seen = new Set([email.id]);
    for (let at: Email | undefined = email; at?.inReplyTo; ) {
      const parent = byId.get(at.inReplyTo);
      if (!parent) {
        if (at === email) problems.push(`${email.id} answers ${email.inReplyTo}, which does not exist`);
        break;
      }
      if (seen.has(parent.id)) {
        problems.push(`${email.id} is part of a reply cycle`);
        break;
      }
      seen.add(parent.id);
      if (at === email) {
        if (parent.threadId !== email.threadId) warnings.push(`${email.id} answers ${parent.id} in another thread`);
        if (Date.parse(parent.sentAt) > Date.parse(email.sentAt)) warnings.push(`${email.id} was sent before the email it answers`);
      }
      at = parent;
    }
  }
  if (problems.length > 0) throw new DatasetError([...new Set(problems)]);
  const emails = [...byId.values()].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt) || (a.id < b.id ? -1 : 1));
  return { hash: sha256(parsed.data), emails, threads, byId, people, owner: mailboxOwner(threads), warnings };
}

/** The organization that takes part in the most threads is the one whose mailbox this is. */
function mailboxOwner(threads: Thread[]): string {
  const counts = new Map<string, number>();
  for (const { emails } of threads) {
    for (const name of new Set(emails.flatMap(({ sender, to }) => [sender, ...to].map(({ organization }) => organization)))) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))[0]![0];
}

export function loadDataset(file: string): Dataset {
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    throw new DatasetError([`${file}: ${(error as Error).message}`]);
  }
  return parseDataset(raw);
}

export const displayPerson = ({ name, organization }: Person) => `${name} (${organization})`;
/** The calendar day where the email was written, not the day in UTC. */
export const localDate = (sentAt: string) => sentAt.slice(0, 10);
/** The first and the last day on which a message was sent. */
export function period({ emails }: Dataset): { first: string; last: string } {
  const days = emails.map(({ sentAt }) => localDate(sentAt)).sort();
  return { first: days[0] ?? "", last: days.at(-1) ?? "" };
}
export const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
/** When a message was sent, as the tools show it: "Monday 2020-03-30 09:05". */
export const sentText = ({ sentAt }: { sentAt: string }) => `${weekday(localDate(sentAt))} ${sentAt.slice(0, 16).replace("T", " ")}`;
export const weekday = (date: string) => weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
