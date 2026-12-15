import type { Extraction } from "./extract.ts";

type Fact = Extraction["facts"][number];
type Event = Extraction["events"][number];
type Thing = Fact["subject"];
type Message = { message_id: string; in_reply_to: string | null; sent_at: string; sender: string; to: string[]; body: string };
export type RawThread = { thread_id: string; subject: string; messages: Message[] };
export type MadeUp = { threads: RawThread[]; extractions: Map<string, Extraction> };

const plants = ["peppermint", "chamomile", "calendula", "sage", "basil", "holy basil", "lemon balm", "centella", "thyme", "lavender"];
const staff = ["michael", "anna", "gerald", "adam"];
// The same first names as in the real emails, on purpose.
const firstNames = ["steph", "diego", "liv", "ellis", "jo", "lee", "ines", "sam", "kim", "noor", "max", "tess", "omar", "rosa", "ivan", "lena"];
const starts = ["Oak", "Ash", "Elder", "Fox", "Stone", "River", "Moss", "Lark", "Birch", "Hazel", "Marsh", "Cedar", "Heron", "Amber", "Frost", "Wren"];
const ends = ["mere", "field", "bourne", "gate", "ridge", "dale", "combe", "stead", "well", "ford", "holm", "leigh"];
const kinds = ["Tea", "Labs", "Studio", "Apothecary", "Kitchen", "Soap", "Blends", "Skincare", "Farm", "Goods"];

/** The same numbers on every run, so every run gets the same emails. */
function randomNumbers(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Makes up emails together with the facts in them, so a large graph costs no tokens.
 * They are meant to confuse: same first names, other Centella projects, other late sage, other moved pickups.
 * They never mention the customers, suppliers and bookings that the real questions ask about.
 */
export function makeUpEmails(count: number): MadeUp {
  const random = randomNumbers(7);
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  const number = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
  const threads: RawThread[] = [];
  const extractions: MadeUp["extractions"] = new Map();
  const total = () => extractions.size;

  const customers = Array.from({ length: Math.max(20, Math.ceil(count / 10)) }, (_, index) => {
    const name = `${starts[index % 16]}${ends[Math.floor(index / 16) % 12]} ${kinds[Math.floor(index / 192) % 10]}${index >= 1920 ? ` ${Math.floor(index / 1920) + 1}` : ""}`;
    const first = pick(firstNames);
    return { name, first: capital(first), address: `${first}@${name.toLowerCase().replace(/[^a-z0-9]/g, "")}.example` };
  });

  type Draft = { from: string; to: string; body: string; hours?: number; found?: Partial<Extraction>; answers?: boolean };
  const thread = (subject: string, start: number, drafts: Draft[]) => {
    const id = `THR-M${threads.length + 1}`;
    const messages: Message[] = [];
    for (const { from, to, body, hours = 0, found = {}, answers = true } of drafts) {
      const message_id = `MSG-${100001 + total()}`;
      const sent_at = new Date(start + hours * 3_600_000).toISOString().replace(".000Z", "+00:00");
      messages.push({ message_id, in_reply_to: answers ? (messages.at(-1)?.message_id ?? null) : null, sent_at, sender: from, to: [to], body });
      extractions.set(message_id, { organizations: [], facts: [], events: [], ...found });
    }
    threads.push({ thread_id: id, subject, messages });
  };

  const complaint = (start: number) => {
    const { name, address } = pick(customers);
    const plant = pick(plants);
    const [type, words, cause] = pick([
      ["late_delivery", `the ${plant} arrived a day after the agreed day`, null],
      ["late_delivery", `the ${plant} came late because the van broke down`, "The van broke down."],
      ["no_stock", `you had no ${plant} left when we tried to order`, null],
      ["packaging", `a bag of ${plant} was split when we opened the box`, null],
      ["uneven_quality", `the colour of the ${plant} differs from bag to bag`, null],
    ] as const);
    thread(`Problem with our ${plant}`, start, [
      {
        from: address,
        to: `${pick(staff)}@botanix.example`,
        body: `Hello, ${words}. We are not happy with this. Please get back to us. ${name}`,
        found: {
          organizations: [{ name, role: "customer", quote: name }],
          events: [event(type, `${name} reports that ${words}.`, words, { complaint: true, organizations: [name], products: [product(plant)], cause })],
        },
      },
    ]);
  };

  const order = (start: number) => {
    const { name, address, first } = pick(customers);
    const [plant, kilos] = [pick(plants), number(1, 9)];
    const words = `a standing order of ${kilos} kg of fresh ${plant} every month`;
    thread(`Monthly ${plant}`, start, [
      {
        from: address,
        to: `${pick(staff)}@botanix.example`,
        body: `Hello, we would like ${words} for ${name}. Is that possible? ${first}`,
        found: {
          organizations: [{ name, role: "customer", quote: name }],
          facts: [fact("buys", organization(name), product(plant, "fresh"), words, { amount: { value: kilos, unit: "kg" }, period: "month" })],
        },
      },
    ]);
  };

  const project = (start: number) => {
    const { name } = pick(customers);
    const plant = random() < 0.5 ? "centella" : pick(plants);
    const [title, lead, kilos] = [`${capital(plant)} project`, capital(pick(["steph", "diego", "anna", "gerald"])), number(2, 9)];
    const day = new Date(start + number(10, 40) * 86_400_000);
    const words = `${day.getUTCDate()} ${day.toLocaleString("en-GB", { month: "long", timeZone: "UTC" })}`;
    const deliver = `should be ready on ${words}`;
    const goal = `hoping for ${kilos} kg`;
    const made = { kind: "project", name: title, form: null } as const;
    thread(`${name} trial`, start, [
      {
        from: "adam@botanix.example",
        to: "ginna@botanix.example",
        body: `Ginna, ${lead} is running the ${title} for ${name}. I will ask for the date.`,
        found: {
          organizations: [{ name, role: "customer", quote: name }],
          facts: [
            fact("runs", { kind: "person", name: lead, form: null }, made, `${lead} is running the ${title}`),
            fact("project_for", made, organization(name), `the ${title} for ${name}`),
          ],
        },
      },
      {
        from: "adam@botanix.example",
        to: "ginna@botanix.example",
        hours: 24,
        body: `The ${plant} ${deliver}. ${lead} is ${goal}.`,
        found: {
          facts: [
            fact("project_delivers", made, product(plant), deliver, { date: day.toISOString().slice(0, 10) }),
            fact("project_delivers", made, product(plant), goal, { amount: { value: kilos, unit: "kg" }, certainty: "goal" }),
          ],
        },
      },
    ]);
  };

  const pickup = (start: number) => {
    const { name, address } = pick(customers);
    const plant = random() < 0.4 ? "sage" : pick(plants);
    const booking = `PU-${1000 + threads.length}`;
    const [about, goods] = [{ organizations: [name] }, { products: [product(plant)] }];
    const ready = `get the ${name} ${plant} ready for pickup`;
    const move = `move pickup ${booking} from 2 pm to 10 am`;
    thread(`Packing ${plant}`, start, [
      { from: "anna@botanix.example", to: "diego@botanix.example", body: `Diego, please ${ready}. The booking is ${booking}.`, found: { events: [event("pickup", `The ${plant} for ${name} is to be ready for pickup.`, ready, { ...about, ...goods })] } },
    ]);
    thread(`Pickup ${booking}`, start, [
      { from: "lee@courier.example", to: "michael@botanix.example", hours: 4, body: `Michael, can we ${move}?`, found: { events: [event("pickup_change", "The courier asks to move the pickup from 2 pm to 10 am.", move)] } },
      { from: "michael@botanix.example", to: "lee@courier.example", hours: 5, body: "Yes, 10 am is fine.", found: { events: [event("pickup_change", "Botanix agrees to 10 am.", "10 am is fine")] } },
    ]);
    thread(`${capital(plant)} for ${name}`, start, [
      { from: address, to: "anna@botanix.example", hours: 48, body: `Hello Anna, the ${plant} arrived today. ${name}`, found: { organizations: [{ name, role: "customer", quote: name }], events: [event("delivery", `The ${plant} arrived at ${name}.`, `the ${plant} arrived today`, { ...about, ...goods })] } },
    ]);
  };

  const chat = (start: number) => {
    const { address, first } = pick(customers);
    const to = pick(staff);
    thread("Quick question", start, [
      { from: address, to: `${to}@botanix.example`, body: `Hello ${capital(to)}, could you send me your opening hours? Thanks, ${first}` },
      { from: `${to}@botanix.example`, to: address, hours: 3, body: `Hello ${first}, we are open from 8 to 5 on weekdays.` },
    ]);
  };

  while (total() < count) {
    const start = Date.UTC(2020, 0, 2, 9) + number(0, 700) * 86_400_000 + number(0, 400) * 60_000;
    const left = count - total();
    if (left < 4) complaint(start);
    else pick([complaint, complaint, complaint, order, project, pickup, chat, chat])(start);
  }
  return { threads, extractions };
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
const product = (name: string, form: Thing["form"] = null): Thing => ({ kind: "product", name, form });
const organization = (name: string): Thing => ({ kind: "organization", name, form: null });
const fact = (type: Fact["type"], subject: Thing, object: Thing, quote: string, fields: Partial<Fact> = {}): Fact => ({
  type, subject, object, amount: null, period: null, date: null, certainty: "stated", quote, ...fields,
});
const event = (type: Event["type"], summary: string, quote: string, fields: Partial<Event> = {}): Event => ({
  type, complaint: false, summary, date: null, organizations: [], products: [], people: [], cause: null, quote, ...fields,
});
