# Hybrid routing

Run from `retrieval/` using the existing environment.

```sh
.venv/bin/python investigate.py "What prevented Sage from reaching its destination on time?"
.venv/bin/python investigate.py --rules-only "What prevented Sage from reaching its destination on time?"
.venv/bin/python hybrid_benchmark.py
.venv/bin/python -m pytest -q
```

The CLI first runs the existing rules and alias lookup. Only an unknown intent
with a plausible scope can reach the local classifier. Multiple recognized intents,
unsupported filters on recognized questions, missing evidence after routing, and
incomplete caches do not trigger a second opinion. Some unfamiliar wording is
deliberately rejected. A model label can still be wrong.

Python callers opt in with `ask(g, question, router=local_model)` after importing
`local_model` from `hybrid`. Omitting the router keeps existing callers offline
and deterministic. Each eligible question gets at most one classification.
The model receives a question with recognized names and booking IDs replaced
by placeholders, plus allowed labels. It gets no email bodies, graph records,
tools or previous questions. Code maps a permitted label to a fixed query with
the original entities, then runs the usual graph search, calculations and citations.
Unrecognized output, unavailable model or timeout leaves the original refusal intact.

## What happens on another computer?

With the Python dependencies and bundled facts cache, the rules, NetworkX
search, calculations and citations work independently of the local model.

| Environment | What happens when the rules cannot identify the intent? |
|---|---|
| Compatible Mac with the on-device model available | The CLI asks Apple’s local model to classify eligible questions once. This adapter requires macOS 26.4+, Swift, a compatible SDK and an enabled, installed model. |
| Windows, Linux, or a Mac without those requirements | The CLI keeps the rules-only result. It reports `Local routing: unavailable` if it tried the fallback. |
| Local model times out or returns an invalid label | The CLI keeps the original result and asks the user to clarify. |
| Any computer with `--rules-only` | The CLI skips the model entirely. |

For example, “Why was the Sage delivery late?” works with rules alone.
“What prevented Sage from reaching its destination on time?” needed the local
model in our test. If that model is unavailable, try the first wording.

Routing never switches to a cloud provider. Leave the separate `--generate`
option off to keep evidence local. It can send retrieved emails to a configured
endpoint even when `--rules-only` is set.

The hybrid benchmark was measured on macOS 27.0.1. Without the local model or
token counts, it exits with an incomplete-measurement warning. The rules-only
benchmark (`python evaluation.py`) still runs with the Python environment active.

## Paired measurement

One local run, greedy decoding, fresh session per call. Use
`hybrid_benchmark.py --details` for per-question results. A nonzero exit flags
unavailable measurements or regressions. The test uses the bundled facts cache.

| Set | Rules | Hybrid | Calls | Input | Output |
|---|---:|---:|---:|---:|---:|
| Existing reference and regression questions | 45/45 | 45/45 | 0 | 0 | 0 |
| Development paraphrases | 0/15 | 14/15 | 15 | 1,657 | 78 |
| Development abstentions | 15/15 | 15/15 | 3 | 334 | 15 |
| Additional check after tuning | 8/16 | 14/16 | 10 | 1,100 | 51 |
| Total | 68/91 | 88/91 | 28 | 3,091 | 144 |

The original Sage paraphrase recovered the same answer and seven sources.
A paraphrase passes only with the exact answer and message set of the canonical
query. Negative cases require abstention without citations. The 45 existing
questions retain their original criteria. The additional 16 cases comprise eight
paraphrases and eight negatives. One supplier-direction error and two conservative
wording filters left three questions unanswered.

The local transcript counter includes instructions and model response framing.
The 3,235 tokens include five model abstentions. Median elapsed time for questions
sent to Swift was about 0.50 seconds including process startup. No paid API was used.
These figures cover routing only, excluding extraction, optional generation and
development trials. They do not predict token usage on other models. The sample
deliberately emphasizes rule failures. Its success rate is not a production estimate.
