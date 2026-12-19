# v3 decisions: catalog only (low effort, 4 steps)
Report: `report/report.pdf`. Comparable v2 runs (low, 4 steps): 24/24, 10.6K.

| Design | Tools sent | D1-D5, H1-H3 x 3 | Input tokens (median) | F1 (catalog tools down) |
|---|---|---|---|---|
| First: 28 browser tools deferred | 10 | 24/24 | 5.7K | 0/3 at 4 steps, 0/3 at 10 steps |
| Final: no browser, `defaultTools: false` | 4 | 24/24 | 2.4K | 3/3 |

- Catalog failure: retry once, then say so and give no price. F1 passes on that; the first design was graded on the $23.85 answer.
- `bash`, `web_fetch` and the browser are removed because they can reach other sites. `read_table` stays deferred.
- The `browser-on-demand` group in `report/metrics.json` contains the first design’s measurements.
- Grader: added "No X-origin ... is listed" (one D5 reply); no other grade changed.
