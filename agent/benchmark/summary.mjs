// Per-variant summary (pass rate, tokens, time) and savings versus botanix.
export const REFERENCE_VARIANT = "botanix";
const OVERALL = "overall";

export function median(values) {
  if (!values.length) return undefined;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function stats(values) {
  const present = values.filter((value) => Number.isFinite(value));
  if (!present.length) return { median: undefined, min: undefined, max: undefined };
  return { median: median(present), min: Math.min(...present), max: Math.max(...present) };
}

/** rows: result rows of one variant. Returns Map(questionId | "overall" -> stats). */
export function summarizeVariant(rows) {
  const groups = new Map();
  for (const row of rows) {
    if (!groups.has(row.questionId)) groups.set(row.questionId, []);
    groups.get(row.questionId).push(row);
  }
  groups.set(OVERALL, rows);
  const summary = new Map();
  for (const [questionId, group] of groups) {
    summary.set(questionId, {
      passed: group.filter((row) => row.correct).length,
      runs: group.length,
      tokens: stats(group.map((row) => row.totalTokens)),
      timeMs: stats(group.map((row) => row.timeMs)),
    });
  }
  return summary;
}

export function savings(reference, candidate) {
  if (!Number.isFinite(reference) || !Number.isFinite(candidate)) return undefined;
  const absolute = reference - candidate;
  return { absolute, percent: reference ? (absolute / reference) * 100 : undefined };
}

/** Questions where the candidate's pass rate is below the reference's. */
export function borderlineQuestions(referenceSummary, candidateSummary) {
  const flagged = [];
  for (const [questionId, candidate] of candidateSummary) {
    if (questionId === OVERALL) continue;
    const reference = referenceSummary.get(questionId);
    if (!reference || !reference.runs || !candidate.runs) continue;
    if (candidate.passed / candidate.runs < reference.passed / reference.runs) flagged.push(questionId);
  }
  return flagged;
}

/** variants: [{ name, rows, source? }]; reference: { name, rows, source? } | undefined. */
export function renderReport({ variants, reference, title = "Benchmark report" }) {
  const referenceSummary = reference && summarizeVariant(reference.rows);
  const out = [`# ${title}`, ""];
  if (reference && !variants.some((v) => v.name === reference.name)) {
    out.push(`Reference \`${reference.name}\` from ${reference.source}.`, "");
  } else if (!reference) {
    out.push(`No \`${REFERENCE_VARIANT}\` results found; savings are not shown.`, "");
  }

  for (const variant of variants) {
    const summary = summarizeVariant(variant.rows);
    const compare = referenceSummary && variant.name !== reference.name;
    out.push(`## ${variant.name}`, "");
    if (variant.environment) out.push(environmentLine(variant.environment), "");
    const header = ["Question", "Pass", "Tokens median", "Tokens min–max", "Time median", "Time min–max"];
    if (compare) header.push("Token savings", "Time savings");
    out.push(`| ${header.join(" | ")} |`, `|${header.map(() => "---").join("|")}|`);
    for (const [questionId, entry] of summary) {
      const cells = [
        questionId === OVERALL ? "**overall**" : questionId,
        `${entry.passed}/${entry.runs}`,
        formatTokens(entry.tokens.median),
        `${formatTokens(entry.tokens.min)}–${formatTokens(entry.tokens.max)}`,
        formatSeconds(entry.timeMs.median),
        `${formatSeconds(entry.timeMs.min)}–${formatSeconds(entry.timeMs.max)}`,
      ];
      if (compare) {
        const ref = referenceSummary.get(questionId);
        cells.push(
          formatSavings(savings(ref?.tokens.median, entry.tokens.median), formatTokens),
          formatSavings(savings(ref?.timeMs.median, entry.timeMs.median), formatSeconds),
        );
      }
      out.push(`| ${cells.join(" | ")} |`);
    }
    out.push("");
    if (compare) {
      const flagged = borderlineQuestions(referenceSummary, summary);
      if (flagged.length) {
        out.push(
          `**Borderline: needs an extra 15–20 runs before deciding.** Pass rate below \`${reference.name}\` on ${flagged.join(", ")}.`,
          "",
        );
      }
    }
    const failures = variant.rows.filter((row) => !row.correct);
    if (failures.length) {
      out.push("Failures:", "");
      for (const row of failures) {
        out.push(`- ${row.questionId} run ${row.run}: ${row.failureStage ?? "?"} — ${row.failureReason ?? ""}`);
      }
      out.push("");
    }
  }
  out.push("Tokens = input + output tokens summed over every model call in the run. Savings = reference median − variant median.");
  return `${out.join("\n")}\n`;
}

function environmentLine(env) {
  return `Commit ${env.gitCommit ?? "?"}${env.gitDirty ? " (dirty)" : ""} · model ${env.model ?? "?"} · reasoning ${env.reasoning ?? "?"} · eve ${env.eveVersion ?? "?"}${env.dryRun ? " · **dry run**" : ""}`;
}

export function formatTokens(value) {
  if (!Number.isFinite(value)) return "–";
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}K`;
  return String(Math.round(value));
}

export function formatSeconds(ms) {
  return Number.isFinite(ms) ? `${(ms / 1000).toFixed(1)}s` : "–";
}

function formatSavings(result, format) {
  if (!result) return "–";
  const percent = Number.isFinite(result.percent) ? ` (${result.percent.toFixed(1)}%)` : "";
  return `${format(result.absolute)}${percent}`;
}
