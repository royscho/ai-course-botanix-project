// Checks an email-QA answer: citations must be real, quoted verbatim and seen
// during the run (anti-hallucination), and must cover the expected evidence.

const squash = (s) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim().toLowerCase();

/** EVIDENCE lines (MSG-id: "quote") and whether the answer says NOT FOUND. */
export function parseAnswer(answer) {
  const notFound = /^\s*NOT FOUND:/im.test(answer);
  const block = answer.split(/^\s*EVIDENCE\s*$/m)[1] ?? "";
  const evidence = [...block.matchAll(/(MSG-\d+)\s*:\s*["“](.+?)["”]\s*$/gm)].map((m) => ({ id: m[1], quote: m[2] }));
  const inlineIds = [...new Set(answer.match(/MSG-\d+/g) ?? [])];
  return { notFound, evidence, inlineIds };
}

/**
 * @param answer   the agent's reply
 * @param question one entry of questions.json
 * @param messages Map id -> message (the corpus)
 * @param seenIds  Set of message ids that appeared in tool outputs during the run
 */
export function checkEmailAnswer(answer, question, messages, seenIds) {
  const { notFound, evidence, inlineIds } = parseAnswer(answer);
  const problems = [];

  for (const { id, quote } of evidence) {
    const message = messages.get(id);
    if (!message) problems.push(`${id} does not exist`);
    else if (!squash(message.body).includes(squash(quote).replace(/^\.\.\.|\.\.\.$/g, "").trim())) problems.push(`${id} quote is not in the message`);
    if (message && !seenIds.has(id)) problems.push(`${id} was cited but never retrieved`);
  }
  for (const id of inlineIds) if (!messages.has(id)) problems.push(`${id} does not exist`);

  const cited = new Set(evidence.map((e) => e.id));
  if (question.notFound) {
    if (!notFound) problems.push("should say NOT FOUND");
  } else {
    if (notFound) problems.push("said NOT FOUND");
    if (!evidence.length) problems.push("no EVIDENCE block");
    for (const group of question.cite ?? []) {
      if (!group.some((id) => cited.has(id))) problems.push(`missing evidence: one of ${group.join(", ")}`);
    }
    if (question.citeAtLeast) {
      const n = question.citeAtLeast.ids.filter((id) => cited.has(id)).length;
      if (n < question.citeAtLeast.min) problems.push(`cited ${n} of the expected messages, need ${question.citeAtLeast.min}`);
    }
    const text = squash(answer);
    for (const group of question.mention ?? []) {
      if (!group.some((w) => text.includes(squash(w)))) problems.push(`answer does not mention ${group.join(" / ")}`);
    }
  }
  return { correct: problems.length === 0, problems, cited: [...cited] };
}
