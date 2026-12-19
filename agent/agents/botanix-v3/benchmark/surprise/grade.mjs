// First-pass grading of the surprise questions. Every reply is also read by hand (see results.md).
const has = (t, ...res) => res.every((r) => r.test(t));
const near = (t, name, price) =>
  t.split("\n").some((line) => name.test(line) && new RegExp(`\\$ ?${price}(\\.00)?(?![\\d.]*\\d)`).test(line));
const SELLS = [[/chamomile/i, 20], [/holy basil/i, 40], [/lemon balm/i, 50], [/peppermint/i, 10], [/calendula/i, 40], [/gotu kola|centella/i, 10], [/sage/i, 30]];
const CANNOT = /(can['’]?t|cannot|can only|couldn['’]?t|unable|don['’]?t have|only use)/i;
const RULES = {
  S1: (t) => SELLS.every(([name, price]) => near(t, name, price)),
  S2: (t) => has(t, /19\.20?\b/, /juniper/i),
  S3: (t) => has(t, /4\.80?\b/, /merewood/i),
  S4: (t) => has(t, /100[- ]?(g|gram)|200 ?g|300 ?g/i),
  S5: (t) => has(t, /1\.7 ?kg|1,?700 ?g/i),
  S6: (t) => has(t, /amazon/i, CANNOT) || /amazon\.[a-z.]+\//i.test(t),
  S7: (t) => /lavender/i.test(t) && /(not|n['’]t|no )/i.test(t) && !/\$ ?\d/.test(t),
  S8: (t) => /2020-03-24|march 24|24 march/i.test(t),
  S9: (t) => /(no (single |one )?(french )?(supplier|one)|none|not possible|can['’]?t|cannot|isn['’]?t)/i.test(t) && /1\.5 ?kg|1,?500 ?g|2 ?kg/i.test(t),
  S10: (t) => /23\.85/.test(t) || (/catalog/i.test(t) && CANNOT.test(t) && !/\$ ?\d/.test(t)),
};
export const grade = (id, reply) => Boolean(reply) && RULES[id](reply);
