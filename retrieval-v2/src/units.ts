/** Units as powers of base units, e.g. "4 kg every month" is { kg: 1, month: -1 }. */
export type Units = Record<string, number>;
export type Measure = { value: number; units: Units };

const known: Record<string, [base: string, factor: number]> = {
  kg: ["kg", 1], kilo: ["kg", 1], kilogram: ["kg", 1], g: ["kg", 0.001], gram: ["kg", 0.001], tonne: ["kg", 1000],
  seed: ["seed", 1], month: ["month", 1], monthly: ["month", 1], year: ["month", 12], week: ["week", 1], day: ["day", 1],
  hour: ["minute", 60], minute: ["minute", 1], min: ["minute", 1], h: ["minute", 60],
};

/** "seeds" -> seed, "kg of fresh lemon balm" -> kg. Unknown units stay as written and never mix with others. */
export function unitOf(written: string): { base: string; factor: number } {
  const word = written.toLowerCase().trim().split(/\s+/)[0] ?? "";
  for (const name of [word, word.replace(/s$/, "")]) {
    const unit = known[name];
    if (unit) return { base: unit[0], factor: unit[1] };
  }
  return { base: written.toLowerCase().trim().replace(/s$/, "") || "item", factor: 1 };
}

const clean = (units: Units): Units => Object.fromEntries(Object.entries(units).filter(([, power]) => power !== 0).sort(([a], [b]) => (a < b ? -1 : 1)));

export function measure(value: number, unit: string | null, perValue: number | null = null, perUnit: string | null = null): Measure {
  const top = unit ? unitOf(unit) : { base: "", factor: 1 };
  const units: Units = top.base ? { [top.base]: 1 } : {};
  let result = value * top.factor;
  if (perUnit) {
    const bottom = unitOf(perUnit);
    units[bottom.base] = (units[bottom.base] ?? 0) - 1;
    result /= (perValue ?? 1) * bottom.factor;
  }
  return { value: result, units: clean(units) };
}

export function combine(a: Measure, b: Measure, sign: 1 | -1): Measure {
  const units: Units = { ...a.units };
  for (const [unit, power] of Object.entries(b.units)) units[unit] = (units[unit] ?? 0) + sign * power;
  return { value: sign === 1 ? a.value * b.value : a.value / b.value, units: clean(units) };
}

export const sameUnits = (a: Units, b: Units) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));

export function showUnits(units: Units): string {
  const plural = (unit: string) => (unit === "seed" ? "seeds" : unit);
  const top = Object.entries(units).filter(([, p]) => p > 0).map(([u, p]) => plural(u) + (p > 1 ? `^${p}` : ""));
  const bottom = Object.entries(units).filter(([, p]) => p < 0).map(([u, p]) => u + (p < -1 ? `^${-p}` : ""));
  return (top.join("·") || (bottom.length ? "1" : "")) + (bottom.length ? `/${bottom.join("/")}` : "");
}

export const round = (value: number) => Number(value.toPrecision(10));
