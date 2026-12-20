/** Text helpers shared by extraction, search and answer checks. No domain knowledge lives here. */

const fold = (char: string): string => {
  if (/[‘’ʼ′]/.test(char)) return "'";
  if (/[“”″]/.test(char)) return '"';
  if (/[–—−]/.test(char)) return "-";
  return char.toLowerCase();
};

/** Case, quote style and spacing do not matter when comparing text. Everything else does. */
export function plain(text: string): string {
  return [...text].map(fold).join("").replace(/\s+/g, " ").trim();
}

/** Finds a quote in a text and returns the exact original span, or null when the words are not there. */
export function findSpan(text: string, quote: string): { start: number; end: number; text: string } | null {
  const wanted = plain(quote);
  if (!wanted) return null;
  let normal = "";
  const offsets: number[] = [];
  let offset = 0;
  for (const char of text) {
    const folded = /\s/.test(char) ? " " : fold(char);
    if (folded !== " " || !normal.endsWith(" ")) {
      for (const unit of folded) {
        normal += unit;
        for (let i = 0; i < unit.length; i++) offsets.push(offset);
      }
    }
    offset += char.length;
  }
  const at = normal.indexOf(wanted);
  if (at < 0) return null;
  const start = offsets[at]!;
  const lastStart = offsets[at + wanted.length - 1]!;
  const end = lastStart + String.fromCodePoint(text.codePointAt(lastStart)!).length;
  return { start, end, text: text.slice(start, end) };
}

/** Cuts a long quote after the last whole sentence that fits, or after a word. What is left is still word for word in the text. */
export function shortQuote(quote: string, most = 160): string {
  if (quote.length <= most) return quote;
  const head = quote.slice(0, most + 1);
  const sentence = [...head.matchAll(/[.!?](?=\s)/g)].at(-1);
  return sentence ? head.slice(0, sentence.index + 1) : head.slice(0, head.lastIndexOf(" ") > 0 ? head.lastIndexOf(" ") : most);
}

const stop = new Set(
  "a an and are as at be been but by did do does for from had has have he her his how i if in is it its me my not of on or our she so that the their them they this to us was we were what when where which who why will with would you your".split(" "),
);

/** A light stemmer: enough to match "deliveries" with "delivery" and "packed" with "packing". */
export function stem(word: string): string {
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && /(?:ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  return (plain(text).match(/[\p{L}\p{N}]+(?:[-:.]\d+)*/gu) ?? []).filter((word) => !stop.has(word)).map(stem);
}

export const numberWords: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
};

export function escapeHtml(text: unknown): string {
  return String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** "rose hill" -> "Rose Hill". */
export const titleCase = (name: string) => name.replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());

const english = new Set("the of and is are was were that for by with from not it to on at".split(" "));
const other = new Set("el la y et le los las que una del para con por pero der das und ist nicht ein eine mit les des est une dans pour avec il che di della sono het een van niet".split(" "));
/** False only when the small words of another language outweigh the English ones. A bare list of names and numbers passes. */
export function isEnglish(text: string): boolean {
  const words = plain(text).split(/[^\p{L}']+/u);
  const count = (set: Set<string>) => words.filter((word) => set.has(word)).length;
  return count(other) < 2 || count(other) <= count(english);
}
export const isHebrew = (text: string) => /[\u0590-\u05FF]/.test(text);
