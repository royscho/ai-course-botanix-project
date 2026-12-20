import { combine, measure, round, sameUnits, showUnits, type Measure, type Units } from "./units.ts";

export const operations = ["add", "subtract", "multiply", "divide", "percent_of", "min", "max"] as const;
export type Step = { id: string; op: (typeof operations)[number]; args: string[] };

/** A value with where it comes from. `of` is the product it measures, so kilos of basil never meet kilos of mint. */
export type Operand = Measure & {
  ref: string;
  label: string;
  of: string | null;
  /** Rates such as a yield turn one product into another. */
  per: string | null;
  /** Minutes since 1970 for moments. Two moments can only be subtracted. */
  moment?: boolean;
  /** A moment that is a whole day. With one of these the difference is in days. */
  day?: boolean;
  certainty: string;
  messages: string[];
  quote: string | null;
};
export type Calculation = {
  id: string;
  steps: { id: string; expression: string; value: number; unit: string }[];
  result: { value: number; unit: string; of: string | null; text: string; certainty: "stated" | "estimate" | "assumption" };
  operands: { ref: string; label: string; value: number; unit: string; certainty: string; messages: string[]; quote: string | null }[];
  messages: string[];
  notes: string[];
};
export class CalculationError extends Error {}

const weakness = ["stated", "promise", "request", "estimate", "goal", "assumption"];
const weaker = (a: string, b: string) => (weakness.indexOf(a) >= weakness.indexOf(b) ? a : b);
const baseOf = (product: string | null) => product?.replace(/ \[.*\]$/, "") ?? null;
/** "lemon balm" and "lemon balm [fresh]" fit. "[seeds]" and "[fresh]" do not. */
const fits = (a: string | null, b: string | null) => a === null || b === null || a === b || (baseOf(a) === baseOf(b) && (a === baseOf(a) || b === baseOf(b)));
const show = ({ value, units, moment, day }: Measure & { moment?: boolean; day?: boolean }) => {
  if (moment) return new Date(value * 60_000).toISOString().slice(0, day ? 10 : 16).replace("T", " ");
  const unit = showUnits(units);
  return `${round(value)}${unit ? ` ${unit}` : ""}`;
};
const friendly = (value: number, units: Units) => (sameUnits(units, { minute: 1 }) && Math.abs(value) >= 60 ? `${round(value)} minutes = ${round(value / 60)} hours = ${duration(value)}` : show({ value, units }));
/** 4387 -> "3 days 1 hour 7 minutes" */
function duration(minutes: number): string {
  const left = Math.round(Math.abs(minutes));
  const parts = [[Math.floor(left / 1440), "day"], [Math.floor((left % 1440) / 60), "hour"], [left % 60, "minute"]] as const;
  return parts.filter(([n]) => n > 0).map(([n, unit]) => `${n} ${unit}${n === 1 ? "" : "s"}`).join(" ");
}

/** Works through typed steps in order. There is no expression text to evaluate. */
export function calculate(id: string, steps: Step[], resolve: (ref: string) => Operand): { calculation: Calculation; operand: Operand; parts: Map<string, Operand> } {
  if (steps.length === 0) throw new CalculationError("Give at least one step.");
  const done = new Map<string, Operand>();
  const used = new Map<string, Operand>();
  const shown: Calculation["steps"] = [];
  const get = (ref: string) => {
    const earlier = done.get(ref) ?? done.get(ref.replace(/^calc-/, ""));
    if (earlier) return earlier;
    const operand = resolve(ref);
    used.set(ref, operand);
    return operand;
  };
  for (const { id: name, op, args } of steps) {
    if (done.has(name)) throw new CalculationError(`Step "${name}" is there twice.`);
    if (args.length < 2) throw new CalculationError(`${op} needs at least two values.`);
    const values = args.map(get);
    const result = values.slice(1).reduce((a, b) => apply(op, a, b), values[0]!);
    const symbol = { add: " + ", subtract: " - ", multiply: " × ", divide: " ÷ ", percent_of: " as a percentage of ", min: " or ", max: " or " }[op];
    shown.push({ id: name, expression: `${op === "min" ? "smaller of " : op === "max" ? "larger of " : ""}${values.map(show).join(symbol)} = ${show(result)}`, value: round(result.value), unit: showUnits(result.units) });
    done.set(name, { ...result, ref: name, label: name });
  }
  const last = [...done.values()].at(-1)!;
  if (last.moment) throw new CalculationError("The result is a moment. Subtract two moments to get a duration.");
  const operands = [...used.values()];
  const notes: string[] = [];
  const certainty = last.certainty === "assumption" ? "assumption" : last.certainty === "stated" ? "stated" : "estimate";
  if (certainty === "estimate") notes.push(`Not a measured amount: ${operands.filter((o) => o.certainty !== "stated").map((o) => `${o.ref} is a ${o.certainty}`).join(", ")}.`);
  if (certainty === "assumption") notes.push("Uses a value from the question that no email states. Say so in the answer.");
  const messages = [...new Set(operands.flatMap((operand) => operand.messages))];
  const calculation: Calculation = {
    id, steps: shown, notes, messages,
    result: { value: round(last.value), unit: showUnits(last.units), of: last.of?.replace(/^product:/, "") ?? null, text: friendly(last.value, last.units), certainty },
    operands: operands.map(({ ref, label, value, units, certainty: c, messages: proof, quote, moment }) => ({ ref, label, value: round(value), unit: moment ? "moment" : showUnits(units), certainty: c, messages: proof, quote })),
  };
  // Every step can be used again later, not only the last one.
  const parts = new Map([...done].map(([name, part]) => [name, { ...part, ref: `${id}.${name}`, label: `${name} of ${id}`, messages }]));
  return { calculation, operand: { ...last, ref: id, label: `result of ${id}`, messages }, parts };
}

function apply(op: Step["op"], a: Operand, b: Operand): Operand {
  const base = { ref: "", label: "", certainty: weaker(a.certainty, b.certainty), messages: [], quote: null, per: null };
  if (a.moment || b.moment) {
    if (op !== "subtract" || !a.moment || !b.moment) throw new CalculationError("Moments can only be subtracted from each other.");
    if (a.day || b.day) return { ...base, value: Math.floor(a.value / 1440) - Math.floor(b.value / 1440), units: { day: 1 }, of: null };
    return { ...base, value: a.value - b.value, units: { minute: 1 }, of: null };
  }
  if (op === "multiply" || op === "divide") {
    if (op === "divide" && b.value === 0) throw new CalculationError("Cannot divide by zero.");
    const result = combine(a, b, op === "multiply" ? 1 : -1);
    // With a yield the seeds must be the seeds that are sown.
    const rate = op === "multiply" ? (a.per ? a : b.per ? b : null) : b.per ? b : null;
    if (rate) {
      const other = rate === a ? b : a;
      const wanted = op === "multiply" ? rate.per : rate.of;
      // From seeds to kilos one multiplies by a yield, and from kilos back to seeds one divides.
      const goal = op === "multiply" ? rate.of : rate.per;
      const wrongWay = op === "multiply" ? fits(other.of, goal) && Object.entries(rate.units).some(([unit, power]) => power > 0 && other.units[unit] === power) : false;
      if ((other.of && !fits(other.of, wanted)) || wrongWay) throw new CalculationError(`${rate.ref} turns ${rate.per} into ${rate.of}. ${op === "multiply" ? `To get ${rate.per} from ${rate.of}, divide by it instead of multiplying` : `To get ${rate.of} from ${rate.per}, multiply by it instead of dividing`}.`);
      return { ...base, ...result, of: op === "multiply" ? rate.of : rate.per };
    }
    if (op === "divide" && sameUnits(a.units, b.units) && !fits(a.of, b.of)) throw new CalculationError(`These are different products: ${a.of} and ${b.of}.`);
    // 600 seeds of 100 seeds is a share. What is left no longer measures seeds.
    const share = op === "divide" && a.of !== null && b.of !== null;
    return { ...base, ...result, of: share || Object.keys(result.units).length === 0 ? null : (a.of ?? b.of) };
  }
  if (!sameUnits(a.units, b.units)) {
    const perPeriod = [a, b].some(({ units }) => (units.month ?? units.week ?? units.day ?? 0) > 0 && Object.keys(units).length > 1);
    throw new CalculationError(`Units do not match: ${showUnits(a.units) || "a plain number"} and ${showUnits(b.units) || "a plain number"}.${perPeriod ? ' Only an amount per month can be multiplied by months. Use the monthly amount, or multiply an amount without a period by the number alone, such as "3".' : ""}`);
  }
  if (!fits(a.of, b.of)) throw new CalculationError(`These are different products: ${a.of} and ${b.of}.`);
  const of = a.of && a.of.endsWith("]") ? a.of : (b.of ?? a.of);
  if (op === "percent_of") {
    if (b.value === 0) throw new CalculationError("Cannot take a percentage of zero.");
    return { ...base, value: (100 * a.value) / b.value, units: { "%": 1 }, of: null };
  }
  const value = { add: a.value + b.value, subtract: a.value - b.value, min: Math.min(a.value, b.value), max: Math.max(a.value, b.value) }[op];
  return { ...base, value, units: a.units, of };
}

const written = /^(?:given:)?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*([\p{L}%]+(?: [\p{L}]+)*?)?(?:\s*(?:\/|per|every|each)\s*(\d+(?:\.\d+)?)?\s*([\p{L}]+))?$/u;

/** Reads "given:450 seeds/month" or "1 kg per 100 seeds". Null when it is not a written amount. */
export function parseAmount(ref: string): (Measure & { number: number }) | null {
  const match = written.exec(ref.trim());
  if (!match) return null;
  const number = Number(match[1]!.replaceAll(",", ""));
  return { ...measure(number, match[2] ?? null, match[3] ? Number(match[3]) : 1, match[4] ?? null), number };
}

/** A written amount must come from the question. Anything else needs a source. */
export function fromQuestion(ref: string, amount: Measure & { number: number }, question: Set<number>): Operand {
  if (!question.has(amount.number)) throw new CalculationError(`${amount.number} is not in the question and no amount you have found is the same. Use the id of a claim or an event.`);
  return { value: amount.value, units: amount.units, ref, label: "from the question", of: null, per: null, certainty: "assumption", messages: [], quote: null };
}
