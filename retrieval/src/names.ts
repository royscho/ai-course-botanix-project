import type { Dataset, Email } from "./emails.ts";

// Other names for the plants Botanix sells. "basil" stays apart: the emails don't say which basil it is.
const plantNames: Record<string, string> = {
  "common sage": "sage",
  "german chamomile": "chamomile",
  "gotu kola": "centella",
};

export function plantName(name: string) {
  const plain = name.trim().toLowerCase().replace(/\s+plants?$/, "");
  return plantNames[plain] ?? plain;
}

/** "Alder House", "alderhouse" and "jo@alderhouse" all become "alderhouse". */
export function organizationKey(name: string) {
  return name.toLowerCase().replace(/^.*@/, "").replace(/\.example$/, "").replace(/[^a-z0-9]/g, "");
}

/** Finds the person a first name means: in the email first, then at Botanix, then anywhere. Undefined when unsure. */
export function findPerson(name: string, email: Email, { people }: Dataset) {
  const first = name.trim().toLowerCase().split(/[\s@]/)[0];
  const named = people.map(({ address }) => address).filter((address) => address.split("@")[0] === first);
  const inEmail = named.filter((address) => [email.from, ...email.to].includes(address));
  const atBotanix = named.filter((address) => address.endsWith("@botanix.example"));
  return [inEmail, atBotanix, named].find((group) => group.length > 0 && group.length === 1)?.[0];
}
