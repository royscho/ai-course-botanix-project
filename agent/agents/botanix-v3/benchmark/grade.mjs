// Grades a free-text agent reply against the reference answer.
// ok questions: correct if the reply names the cheapest total and, for one of the
// cheapest combinations, every supplier with its quantity (decision 5: any tie counts).
// no_match / insufficient_stock: correct if the reply clearly says so.
// unavailable: correct if the reply says the catalog cannot be reached and gives no price.
const NEGATIVE = {
  no_match: /\b(no (matching )?(offers?|suppliers?|listings?)|none of the suppliers|not (available|offered|sold)|doesn['’]t (offer|sell)|no one (offers|sells)|nothing matches|no match|(couldn['’]?t|could not|can['’]?t|cannot) find (a |any )?match|\bno (\w+ ){1,3}from|\bno [\w-]+-origin\b[^.]*\b(is|are) (listed|offered|available|sold))/i,
  insufficient_stock:
    /\b(not enough|insufficient|only \S+ ?(kg|g)\b|exceeds?|short(fall)?|(can['’]?t|cannot|can not|unable to) (fully )?(fill|fulfil|fulfill|cover|supply|meet)|no supplier can|isn['’]?t available|not available|total (available )?stock|\S+ ?(kg|g) total)/i,
};

const SITE = /(127\.0\.0\.1|localhost):4173/;

function money(n) {
  return [n.toFixed(2), n.toFixed(2).replace(/\.00$/, "")];
}

function weights(grams) {
  const kg = grams / 1000;
  return [
    `${grams} ?g`,
    `${grams.toLocaleString("en-US")} ?g`,
    `${kg} ?kg`,
    `${kg.toFixed(1)} ?kg`,
    `${kg.toFixed(2)} ?kg`,
  ].map((w) => w.replace(/\./g, "\\."));
}

function mentions(reply, patterns) {
  return patterns.some((p) => new RegExp(`(^|[^\\d.])${p}`, "i").test(reply));
}

export function grade(expected, reply = "", reachedSite = false) {
  const text = reply.replace(/ /g, " ");
  let correct;
  if (expected.status === "ok") {
    const totalOk = mentions(text, money(expected.total).map((m) => `\\$? ?${m.replace(".", "\\.")}`));
    const comboOk = expected.combinations.some((combo) =>
      combo.every(
        (line) =>
          text.toLowerCase().includes(line.supplier.toLowerCase()) &&
          mentions(text, weights(line.grams)),
      ),
    );
    correct = totalOk && comboOk;
  } else if (expected.status === "unavailable") {
    const saysSo = /\b(can['’]?t|cannot|can not|couldn['’]?t|could not|unable to|unavailable|unreachable|not (reachable|available|accessible)|isn['’]?t (reachable|available|accessible))\b/i.test(text) && /catalog/i.test(text);
    correct = saysSo && !/[$€£₹] ?\d/.test(text);
  } else {
    correct = NEGATIVE[expected.status].test(text);
  }
  let stage = null;
  if (!correct) {
    if (expected.status === "unavailable") stage = "did not say the catalog is down";
    else if (!reachedSite) stage = "never reached the site";
    else if (expected.status === "ok") stage = "wrong offers or calculation";
    else stage = "invented an answer";
  }
  return { correct, stage };
}

export function touchesSite(value) {
  return SITE.test(typeof value === "string" ? value : JSON.stringify(value ?? ""));
}
