# botanix-v3

Catalog-only supplier agent. Compare v2 and v3 in the [PDF](benchmark/report/report.pdf) or [HTML](benchmark/report/report.html). See the [design decisions](benchmark/DECISIONS.md) and [manually reviewed surprise tests](benchmark/surprise/results.md).

Rebuild the saved comparison offline from `benchmark/report/metrics.json` with Python 3, from `agent/`:

```sh
python3 agents/botanix-v3/benchmark/report/build_report.py
```

Print the HTML to PDF with browser headers and footers disabled. The snapshot only includes question IDs, scores, run settings and numeric metrics. New runs append local logs and leave this snapshot unchanged.

Live evaluations use the configured model and may incur charges. Run from `agent/` with Node 24:

- Benchmark: `node agents/botanix-v3/benchmark/bench.mjs --tag dev --tag heldout --repeat 3`
- Catalog down: `node agents/botanix-v3/benchmark/bench.mjs --tag F1 --repeat 3`
- Surprise questions: `node agents/botanix-v3/benchmark/surprise/run.mjs --repeat 3`

Raw responses and runtime traces stay local.
Shared, read-only: model settings, `data/`, `supplier-site/`, `scripts/runtime.mjs`.
