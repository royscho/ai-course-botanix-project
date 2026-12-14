const skipped = /<!--[\s\S]*?-->|<![^>]*>|<(script|style|svg|template|head)\b[\s\S]*?<\/\1\s*>/gi;
const rows = /^(li|tr|h[1-6]|p|div|section|article|header|footer|main|nav|form|ul|ol|table|button|output|dl|dt|dd)$/;
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Turns a page into short text: a line per row, a link as [text](path). Throws when there is nothing to read. */
export function pageText(html: string, url: string): string {
  const lines: string[] = [];
  let parts: string[] = [];
  let link: string | null = null;

  // Inside a link or table row, separate blocks become " · " so one offer stays on one line.
  const endLine = () => {
    const text = parts.join("").split("\n").map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean).join(" · ");
    if (text) lines.push(link ? `[${text}](${link})` : text);
    parts = [];
  };

  let inRow = false;
  for (const [token, name, attributes] of html.replace(skipped, " ").matchAll(/<\/?([a-z][a-z0-9]*)\b([^>]*)>|[^<]+|</gi)) {
    const tag = name?.toLowerCase();
    if (!tag) {
      parts.push(decode(token).replace(/\s+/g, " "));
    } else if (tag === "a") {
      endLine();
      link = token.startsWith("</") ? null : linkTarget(attributes, url);
      inRow = !token.startsWith("</");
    } else if (tag === "tr") {
      endLine();
      inRow = !token.startsWith("</");
    } else if (tag === "br") {
      parts.push(" ");
    } else if (tag === "td" || tag === "th" || (inRow && rows.test(tag))) {
      parts.push("\n");
    } else if (rows.test(tag)) {
      endLine();
    }
  }
  endLine();

  const text = lines.join("\n");
  if (text.length < 20) {
    throw new Error(
      `${url} has no readable text without a browser; it may need JavaScript. Find browser__open with eve__search, open the page, then call this tool without a url.`,
    );
  }
  return text;
}

function linkTarget(attributes: string, url: string) {
  const href = decode(attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? "");
  if (!href || href.startsWith("#") || !URL.canParse(href, url)) return null;
  const target = new URL(href, url);
  return target.origin === new URL(url).origin ? target.pathname + target.search + target.hash : target.href;
}

function decode(text: string) {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code: string) => {
    if (!code.startsWith("#")) return entities[code.toLowerCase()] ?? whole;
    const hex = code[1].toLowerCase() === "x";
    return String.fromCodePoint(parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10));
  });
}
