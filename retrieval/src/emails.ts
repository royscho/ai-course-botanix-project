import { readFile } from "node:fs/promises";
import { z } from "zod";

export type Email = {
  id: string;
  threadId: string;
  subject: string;
  inReplyTo: string | null;
  sentAt: string;
  from: string;
  to: string[];
  body: string;
};
export type Person = { address: string; organization: string };
export type Dataset = { emails: Email[]; people: Person[]; organizations: string[] };

const address = z.email().toLowerCase();
const threads = z.array(
  z.object({
    thread_id: z.string().min(1),
    subject: z.string(),
    messages: z
      .array(
        z.object({
          message_id: z.string().min(1),
          in_reply_to: z.string().nullable(),
          sent_at: z.iso.datetime({ offset: true }),
          sender: address,
          to: z.array(address).min(1),
          body: z.string().min(1),
        }),
      )
      .min(1),
  }),
);

export async function loadEmails(file: string | URL = new URL("../data/emails.json", import.meta.url)) {
  return parseEmails(JSON.parse(await readFile(file, "utf8")));
}

/** Checks the raw data and collects what needs no model: emails, reply links, people and organizations. */
export function parseEmails(data: unknown): Dataset {
  const parsed = threads.parse(data);
  refuseRepeats(parsed.map(({ thread_id }) => thread_id));
  const emails = parsed.flatMap(({ thread_id, subject, messages }) =>
    messages.map((message) => ({
      id: message.message_id,
      threadId: thread_id,
      subject,
      inReplyTo: message.in_reply_to,
      sentAt: message.sent_at,
      from: message.sender,
      to: message.to,
      body: message.body,
    })),
  );
  refuseRepeats(emails.map(({ id }) => id));

  const threadOf = new Map(emails.map(({ id, threadId }) => [id, threadId]));
  for (const { id, inReplyTo, threadId } of emails) {
    if (inReplyTo !== null && threadOf.get(inReplyTo) !== threadId) {
      throw new Error(`${id} answers ${inReplyTo}, which is not in the same thread.`);
    }
  }

  const addresses = [...new Set(emails.flatMap(({ from, to }) => [from, ...to]))].sort();
  const people = addresses.map((address) => ({ address, organization: address.split("@")[1] }));
  return { emails, people, organizations: [...new Set(people.map(({ organization }) => organization))].sort() };
}

function refuseRepeats(ids: string[]) {
  const repeated = ids.find((id, index) => ids.indexOf(id) !== index);
  if (repeated) throw new Error(`${repeated} appears twice.`);
}
