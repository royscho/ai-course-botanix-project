Settled decisions: [docs/decisions.md](docs/decisions.md). Steps and tests: [docs/plan.md](docs/plan.md).

task 1
- Baseline question set: several variations of the example question (quantity, origin, dry/raw), each run several times, since results vary between runs.
- D3: "1 kg of dry calendula from France" — does it really apply the filter? Expected $28.50; ignoring the origin gives $9.50 (Egypt). Replaces "D1 without an origin", which has the same answer as D1.
- Finding the optimal supplier list is deterministic, so the benchmark runs against known answers: a small reference script, separate from the agent, computes the expected answer for each question. It must reproduce D1's $23.85, and its numbers must match what the site shows (npm run dev, 127.0.0.1:4173). The check is an exact match. No ties exist in the 1,620 combinations checked; the script throws if one appears.

task 2
12. Decision: plain TypeScript core (loading, extraction, graph, tools), with only the answering agent (approach C) on Eve. Eve has evals with repeats, token usage, tool-call traces and a mock model, so task 1's eval setup is reused.

open items (as of 2026-12-14)
- Choose real plants and quantities for H1–H3 from the site.
- Clean up toughts.md: task 1 item 5 is mostly closed by item 6.
