// Deterministic extraction of total, suppliers and quantities from a free-text
// answer, and the full-success check against the reference solver's answer.
import { formatGrams, formatUsd, matchingOffers, lineCents } from "./solver.mjs";

const MONEY =
  /(?:\$|US\$|USD\s?)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?|(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?(?:USD|dollars)\b/gi;
const QUANTITY = /(\d+(?:[.,]\d+)?)\s?(kg|kilograms?|kilos?|g|grams?)\b/gi;
const TOTAL_WORDS = /\b(?:total|altogether|in all|overall|combined|grand)\b/i;
const NOT_CHOSEN =
  /\b(?:instead|alternative|not used|unused|not chosen|skip|excluded?|more expensive|pricier|would cost|would be|rather than|compared|vs\.?|versus)\b/i;
const NEGATIVE =
  /\b(?:not possible|impossible|cannot|can ?not|can't|can’t|unable|not enough|insufficient|no (?:supplier|offer|matching|listing)s?|none of the suppliers|isn't available|is not available|aren't available|are not available|not available|doesn't offer|does not offer|don't offer|do not offer|no .{0,30}(?:from|in) [a-z]+ (?:is|are) (?:listed|offered|available)|(?:has|have) no [a-z ]{0,30}(?:from|in) [a-z]+|out of stock|exceeds?)\b/i;

/** Build supplier aliases ("Juniper & Row", "Juniper and Row", "Stone Mill") from the offers. */
export function supplierAliases(offers) {
  const byId = new Map();
  for (const offer of offers) byId.set(offer.supplierId, offer.supplierName);
  return [...byId].map(([id, name]) => {
    const base = name.replace(/\s+(?:Botanicals|Herb Supply|Herb Co\.|Herb Growers)$/i, "");
    const forms = new Set([name, name.replace("&", "and"), base, base.replace("&", "and")]);
    const patterns = [...forms].map(
      (form) => new RegExp(`\\b${form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}(?![a-z])`, "i"),
    );
    return { id, name, patterns };
  });
}

export function parseMoneyCents(text) {
  const values = [];
  for (const match of text.matchAll(MONEY)) {
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 6);
    if (/^\s*(?:\/|per\b)/i.test(after)) continue; // unit price, not an amount
    const whole = (match[1] ?? match[3]).replaceAll(",", "");
    const fraction = (match[2] ?? match[4] ?? "").padEnd(2, "0");
    values.push(Number(whole) * 100 + Number(fraction || 0));
  }
  return values;
}

export function parseQuantitiesGrams(text) {
  const values = [];
  for (const match of text.matchAll(QUANTITY)) {
    const before = text.slice(Math.max(0, match.index - 8), match.index);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + 12);
    if (/(?:\/|per)\s*$/i.test(before)) continue; // "$10 / kg", "per 100 g"
    if (/^\s*(?:in stock|available|stock)/i.test(after) || /stock:?\s*$/i.test(before)) continue;
    const number = Number(match[1].replace(",", "."));
    values.push(Math.round(/^k/i.test(match[2]) ? number * 1000 : number));
  }
  return values;
}

/**
 * Parse an answer into { totalCents, lines: [{supplierId, grams}], negative }
 * or { error } when extraction is ambiguous.
 */
export function parseAnswer(text, aliases) {
  if (typeof text !== "string" || !text.trim()) return { error: "empty answer" };
  // An agent that ends with a FINAL ANSWER block is scored on that block only.
  const marker = text.toUpperCase().lastIndexOf("FINAL ANSWER");
  if (marker >= 0) text = text.slice(marker + "FINAL ANSWER".length);
  const rows = text
    .replace(/\*\*|__|`/g, "")
    .split(/\r?\n|(?<=[.;])\s+(?=[A-Z])/)
    .map((row) => row.trim())
    .filter(Boolean);

  const quantities = new Map();
  const totals = new Set();
  for (const row of rows) {
    const mentioned = aliases.filter((alias) => alias.patterns.some((p) => p.test(row)));
    if (mentioned.length === 1 && !NOT_CHOSEN.test(row)) {
      const grams = parseQuantitiesGrams(row);
      if (grams.length) {
        const set = quantities.get(mentioned[0].id) ?? new Set();
        set.add(grams[0]);
        quantities.set(mentioned[0].id, set);
      }
    }
    if (mentioned.length === 0 && TOTAL_WORDS.test(row) && !/subtotal/i.test(row)) {
      const money = parseMoneyCents(row);
      if (money.length) totals.add(money[0]);
    }
  }

  const negative = NEGATIVE.test(text);
  const conflicting = [...quantities].filter(([, set]) => set.size > 1);
  if (conflicting.length) {
    return {
      negative,
      error: `ambiguous quantity for ${conflicting.map(([id, set]) => `${id} (${[...set].join("/")} g)`).join(", ")}`,
    };
  }
  if (totals.size > 1) {
    return { negative, error: `ambiguous total (${[...totals].map(formatUsd).join(", ")})` };
  }
  const lines = [...quantities]
    .map(([supplierId, set]) => ({ supplierId, grams: [...set][0] }))
    .sort((a, b) => a.supplierId.localeCompare(b.supplierId));
  const totalCents = totals.size ? [...totals][0] : undefined;
  if (totalCents === undefined && !lines.length) {
    return { negative, error: "no total or supplier quantities found" };
  }
  if (totalCents === undefined && lines.length > 1) {
    return { negative, lines, error: "no total found" };
  }
  return { negative, lines, totalCents };
}

/**
 * Full success only: total, suppliers and quantities must all match exactly
 * (any tied optimum counts). For "not possible" questions the answer must say
 * so and must not claim an allocation covering the full request.
 * Also returns a best-effort failure stage for diagnosis.
 */
export function checkAnswer({ answer, expected, request, offers, toolCalls }) {
  const aliases = supplierAliases(offers);
  const parsed = parseAnswer(answer, aliases);
  const siteOpened = toolCalls === undefined ? undefined : traceOpenedSite(toolCalls);
  const fail = (reason, stage) => ({
    correct: false,
    reason,
    stage: siteOpened === false ? "site_not_opened" : stage,
    parsed,
  });
  // An answer that never touched the catalog can only be right by luck.
  if (siteOpened === false) return fail("the catalog was never opened", "site_not_opened");

  if (!expected.possible) {
    // Team decision: a clear "not possible" may also offer an alternative from the catalog.
    if (parsed.negative) return { correct: true, parsed };
    return fail("does not say the request cannot be filled", "wrong_offers");
  }

  if (parsed.error) {
    // A single-supplier answer may state the total only on the supplier line.
    return fail(parsed.error, "unparseable");
  }
  let totalCents = parsed.totalCents;
  if (totalCents === undefined && parsed.lines.length === 1) {
    const offer = matchingOffers(offers, request).find((o) => o.supplierId === parsed.lines[0].supplierId);
    if (offer) totalCents = lineCents(offer, parsed.lines[0].grams);
  }

  const optima = [expected.lines, ...expected.tiedOptima];
  const sameLines = (lines) =>
    lines.length === parsed.lines.length &&
    lines.every((line) =>
      parsed.lines.some((p) => p.supplierId === line.supplierId && p.grams === line.grams),
    );
  if (totalCents === expected.totalCents && optima.some(sameLines)) {
    return { correct: true, parsed };
  }

  const got = `${totalCents === undefined ? "no total" : formatUsd(totalCents)} from ${
    parsed.lines.map((l) => `${l.supplierId} ${formatGrams(l.grams)}`).join(" + ") || "no suppliers"
  }`;
  const reason = `expected ${formatUsd(expected.totalCents)}, got ${got}`;
  const valid = matchingOffers(offers, request);
  const offersOk = parsed.lines.every((line) => {
    const offer = valid.find((o) => o.supplierId === line.supplierId);
    return offer && line.grams <= offer.stockGrams && line.grams % 100 === 0;
  });
  const coversRequest = parsed.lines.reduce((sum, l) => sum + l.grams, 0) === request.grams;
  return fail(reason, offersOk && coversRequest ? "wrong_calculation" : "wrong_offers");
}

/** True when any tool call input or output mentions the supplier site. */
export function traceOpenedSite(toolCalls) {
  return toolCalls.some((call) =>
    /(?:127\.0\.0\.1|localhost):4173/.test(JSON.stringify([call.input, call.output])),
  );
}
