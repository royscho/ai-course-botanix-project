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
| D1 | 2 | 752K | — | 16 | 85 s | no (€77.82, Naturitas) | never reached the site |
| D1 | 3 | 713K | — | 13 | 130 s | no (€59.20, Pro Equi Garden) | never reached the site |
| D2 | 1 | 402K | — | 10 | 51 s | no ($8.60/lb, San Francisco Herb Co.) | never reached the site |
| D3 | 1 | 432K | — | 10 | 61 s | no (€162.30, Thés Direct) | never reached the site |
| D4 | 1 | 380K | — | 9 | 51 s | no (invented: €84 for 20 kg, Madagascar exporter) | never reached the site |
| D5 | 1 | 342K | — | 8 | 72 s | no (invented: €30.40, Obvious Tea) | never reached the site |

## v2 changes
| # | Change | "hi" input tokens |
|---|---|---|
| 0 | Baseline | 36.7K |
| 1 | Remove dead tools and skills; defer read_table, web_fetch | 4.6K |
| 2 | Focused instructions (catalog only, answer format with proof, no-answer path) | 4.8K |
| 3 | get_offers tool (catalog over HTTP, short JSON); browser as fallback | — |
| 4 | cheapest_quote calculator (quote rules in code) | — |

## v2 runs (D1)
| Change | Run | Input tokens | Model calls | Time | Correct | Failure stage |
|---|---|---|---|---|---|---|
| 1 | 1 | 610K | 19 | 103 s | no (€103.20, Epices.com) | never reached the site |
| 1 | 2 | 82K | 7 | 39 s | no (€77.82, Naturitas) | never reached the site |
| 1 | 3 | 370K | 17 | 122 s | no (€43.70, L’Île aux Épices) | never reached the site |
| 2 | 1 | 276K | 23 | 94 s | yes ($23.85) | — |
| 2 | 2 | 86K | 10 | 34 s | yes ($23.85) | — |
| 2 | 3 | 112K | 13 | 41 s | no ($33.45: Alder Creek instead of Stone Mill) | wrong offers or calculation |
| 3 | 1 | 10.3K | 2 | 8 s | yes ($23.85) | — |
| 3 | 2 | 10.3K | 2 | 13 s | yes ($23.85) | — |
| 3 | 3 | 10.3K | 2 | 8 s | no ($33.45: Alder Creek $40/kg instead of Stone Mill $20/kg) | wrong calculation |
| 4 | 1 | 10.6K | 2 | 5 s | yes ($23.85) | — |
| 4 | 2 | 10.6K | 2 | 4 s | yes ($23.85) | — |
| 4 | 3 | 10.6K | 2 | 4 s | yes ($23.85) | — |

## v2 runs (D2-D5), after improvement 4
| Q | Runs | Correct | Input tokens | Model calls | Time |
|---|---|---|---|---|---|
| D2 | 3 | 3/3 | 10.5K | 2 | 3-4 s |
| D3 | 3 | 3/3 | 10.5K | 2 | 3-5 s |
| D4 | 3 | 3/3 | 10.5K-16.1K | 2-3 | 3-7 s |
| D5 | 3 | 3/3 | 10.5K | 2 | 3-5 s |
| D5 (after no_match fix) | 3 | 3/3 | 10.5K | 2 | — |

D5 before the fix said "dry holy basil from India and Nepal"; Nepal offers are Raw. Graded correct (no match), but the detail was wrong.

## Effort x step limit (v2 after improvement 4, D1-D5 x 3 per cell)
| Effort | Max steps | Correct | Input tokens (median / max) | Time (median) | Failures |
|---|---|---|---|---|---|
| low | 2 | 14/15 | 10.5K / 10.6K | 3.4 s | D4 stopped by step limit |
| low | 4 | 15/15 | 10.5K / 16.1K | 3.5 s | — |
| low | 8 | 15/15 | 10.5K / 10.6K | 3.6 s | — |
| medium | 2 | 12/15 | 10.5K / 10.7K | 3.5 s | D3, D4 x2 stopped by step limit |
| medium | 4 | 15/15 | 10.5K / 10.6K | 3.5 s | — |
| medium | 8 | 15/15 | 10.5K / 16.3K | 3.8 s | — |
| high | 2 | 11/15 | 10.5K / 10.7K | 3.7 s | D3, D4 x3 stopped by step limit |
| high | 4 | 15/15 | 10.5K / 16.2K | 3.7 s | — |
| high | 8 | 15/15 | 10.5K / 16.3K | 3.5 s | — |

Grader fixes during this test: 4 correct replies were first marked wrong ("I can't fulfill 20 kg…", "I couldn't find a matching offer…"). Phrases added; all runs re-graded with benchmark/regrade.mjs; baseline rows unchanged (all still wrong).

## Held-out final test (defaults: low effort, 4 steps)
| Q | Agent | Runs | Correct | Input tokens | Time |
|---|---|---|---|---|---|
| H1 1.2 kg dry chamomile ($20.34, 3 suppliers) | v2 | 3 | 3/3 | 10.6K | 4.0-4.5 s |
| H2 1500 g dry holy basil, India, informal ($19.10) | v2 | 3 | 3/3 | 10.6K | 3.6-5.0 s |
| H3 1.5 kg dry sage, France, all stock ($42.75) | v2 | 3 | 3/3 | 10.5K-16.1K | 3.7-6.8 s |
| H1 | baseline | 1 | 0/1 (asked for a shipping country) | 186K | 18 s |
| H2 | baseline | 1 | 0/1 (₹210, New Delhi web listing) | 226K | 31 s |
| H3 | baseline | 1 | 0/1 (€31.85/kg, Thés Direct) | 628K | 94 s |
