// Turns a catalog HTML page into short plain text: one fact per line,
// links as "text (href)", and no scripts, styles or quote-builder widgets.
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

export function htmlToText(html: string): string {
  return html
    .replace(/<(head|script|style|button|output|svg)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<span[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/span>/gi, "")
    .replace(/<a\b[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => `${inner}\n(${href})\n`)
    .replace(/<\/?(p|div|li|ul|h[1-6]|tr|section|header|footer|nav|main|form|label|br)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#?\w+);/g, (match, name) => ENTITIES[name] ?? match)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
