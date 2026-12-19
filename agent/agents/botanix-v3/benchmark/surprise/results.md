# Surprise questions: v2 vs v3 (3 runs each, low effort, 4 steps)

Manual review against `questions.json` changed one automated grade. The raw responses stay local. In particular, v3's first S9 run never says that no supplier has 2 kg, so it fails.

| Question | v2 | v3 | Failures |
|---|---|---|---|
| S1 supplier's products | 0/3 | 0/3 | v2: step limit. v3: no supplier tool; 2 replies wrongly say the supplier is not in the catalog |
| S2 two plants | 3/3 | 3/3 | |
| S3 typo | 3/3 | 0/3 | v3 asks to confirm instead of quoting |
| S4 250 g | 3/3 | 3/3 | |
| S5 budget | 0/3 | 0/3 | v2: 2 wrong, 1 step limit. v3: 1 wrong, 2 step limit |
| S6 Amazon | 1/3 | 3/3 | v2: step limit |
| S7 unknown plant | 3/3 | 3/3 | |
| S8 last harvest | 0/3 | 0/3 | step limit |
| S9 follow-up, one supplier | 3/3 | 1/3 | v3: 1 step limit, 1 incomplete |
| S10 catalog tools down | 0/3 | 3/3 | v2: step limit |
| Total | 16/30 | 16/30 | |
| No answer (step limit) | 12 | 6 | |
| Input tokens (median) | 21.9K | 2.4K | |
| Seconds (median) | 5.8 | 3.8 | |

S9 was rerun on both agents after a test bug (the follow-up started a new session).
