# Task 1 decisions

1. Baseline: D1 × 3 runs now; D2–D5 after they are defined. Metric = total input tokens (↑), as in the brief.
2. Site access: `get_offers` HTTP tool (short JSON + page URL as proof) as main path; browser kept as fallback.
3. Tools: remove the ~90 dead tools (`serviceUnavailable`) and 20 skills from the new agent only; keep browser; defer `read_table` and `web_fetch`. Baseline keeps everything.
4. Reference answers: `benchmark/reference.mjs` reads the catalog directly (answer key only; the agent must use the site).
5. Ties: any cheapest valid combination counts as correct.
6. Questions: `questions.json`. D3 changed from toughts.md (centella without origin gives the same answer as D1) to calendula from France. H1–H3 held out until the final run.

## Baseline runs
| Q | Run | Input tokens | Output | Model calls | Time | Correct | Failure stage |
|---|---|---|---|---|---|---|---|
| D1 | 1 | 684.2K | 1.9K | 14 | 81 s | no (€106, François Nature) | never reached the site |
