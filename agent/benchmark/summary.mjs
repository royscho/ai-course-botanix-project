const measures = ["inputTokens", "cachedTokens", "outputTokens", "steps", "seconds"];

/** Success rate, median and range over results rows, in total and per question. */
export function summarize(rows) {
  if (rows.length === 0) throw new Error("There are no rows to summarize.");
  const byQuestion = Object.groupBy(rows, ({ question }) => question);
  return {
    all: summarizeGroup(rows),
    questions: Object.fromEntries(
      Object.keys(byQuestion).sort().map((id) => [id, summarizeGroup(byQuestion[id])]),
    ),
  };
}

function summarizeGroup(rows) {
  const failures = {};
  for (const { failure } of rows) if (failure) failures[failure] = (failures[failure] ?? 0) + 1;
  return {
    runs: rows.length,
    correct: rows.filter(({ correct }) => correct).length,
    failures,
    ...Object.fromEntries(measures.map((name) => [name, spread(rows.map((row) => row[name]))])),
  };
}

function spread(values) {
  const known = values.filter((value) => value !== null).sort((left, right) => left - right);
  const middle = known.length / 2;
  return {
    median: known.length === 0 ? null : (known[Math.ceil(middle) - 1] + known[Math.floor(middle)]) / 2,
    min: known[0] ?? null,
    max: known.at(-1) ?? null,
    missing: values.length - known.length,
  };
}

export function formatSummary({ all, questions }) {
  const lines = [["", "Correct", "Input tokens", "Cached", "Output", "Steps", "Seconds", "Failures"]];
  for (const [name, group] of [...Object.entries(questions), ["All", all]]) {
    lines.push([
      name,
      `${group.correct}/${group.runs}`,
      ...measures.map((measure) => formatSpread(group[measure])),
      Object.entries(group.failures).map(([failure, count]) => `${failure} ${count}`).join(", ") || "-",
    ]);
  }
  const widths = lines[0].map((_, column) => Math.max(...lines.map((line) => line[column].length)));
  return lines.map((line) => line.map((cell, column) => cell.padEnd(widths[column])).join("  ").trimEnd()).join("\n");
}

function formatSpread({ median, min, max, missing }) {
  if (median === null) return "unknown";
  const text = min === max ? number(median) : `${number(median)} (${number(min)}-${number(max)})`;
  return missing ? `${text}, ${missing} missing` : text;
}

const number = (value) => value.toLocaleString("en-US", { maximumFractionDigits: 1 });
