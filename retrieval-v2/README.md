# Botanix GraphRAG V2

Ask questions about the Botanix emails and get an answer you can check: which messages it rests on, word for word, how numbers were worked out, where messages disagree and what the emails do not say.

[הוראות קצרות בעברית](docs/QUICKSTART.he.md)

## Start

You need [Node.js](https://nodejs.org) 22.18 or newer. From the root of the repository:

```bash
node retrieval-v2/run.mjs
```

It installs two development packages and one library, checks the code, runs the tests, shows a demo, builds the reports and tells you where they are. It needs no key and asks no model. Afterwards open [reports/index.html](reports/index.html) in a browser. The pages also work without any of this, straight from the folder.

## Ask your own question

This needs a model. A free Gemini key is enough: copy `.env.example` to `.env` and put the key in, or set `GEMINI_API_KEY`. The same file has blocks for an OpenAI key, for a ChatGPT plan through the login of Codex, and for other services.

```bash
cd retrieval-v2
```

```bash
npm run ask -- "How much lemon balm is left each month after Buyfon's order?"
```

```bash
npm run ask -- "למה המשלוח של ה-Sage איחר?"
```

Questions can be in English or Hebrew. The answer comes in the language of the question, the quotes stay in English. Add `--json` for the full result with every step.

## Reports

| Page | What you find there |
| --- | --- |
| [Dashboard](reports/index.html) | Scores of all runs, every answer with filters, what was read, what was not checked |
| [Comparison](reports/benchmark.html) | Each question with all systems side by side, missing and extra sources, search methods, times |
| [Graph explorer](reports/graph.html) | Search, zoom and follow links to the quoted words. Try [PU-317](reports/graph.html#PU-317) or [MSG-071](reports/graph.html#MSG-071). |
| [Investigations](reports/investigation.html) | The tool calls, quotes, calculations and gaps of each answer |

GitHub shows HTML as source. Clone or download the repository and open the files from there.

Documents: [comparison with Roy's solution](docs/COMPARISON.md), [results](docs/RESULTS.md), [תוצאות בעברית](docs/RESULTS.he.md), [how it was evaluated](docs/EVALUATION.md), [how it works](docs/ARCHITECTURE.md).

## Commands

Run these in `retrieval-v2/`, after `npm ci` or `run.mjs`.

| Command | What it does | Asks a model |
| --- | --- | --- |
| `npm run demo` | Shows five investigations with the real tools in a fixed order | no |
| `npm run ask -- "question"` | Lets the agent investigate | yes |
| `npm run tool -- events '{"references":["PU-317"]}'` | Runs one tool | no |
| `npm run email -- MSG-061` | Shows an original message | no |
| `npm run ingest` | Checks the emails and the saved readings. With `-- --live` it reads new or changed threads. | only with `--live` |
| `npm test`, `npm run typecheck`, `npm run build` | Checks of the code | no |
| `npm run eval:offline` | Reading, search, scripted investigations and recorded answers | no |
| `npm run eval:live` | Asks the evaluation questions and records every attempt | yes |
| `npm run reports`, `npm run verify` | Builds the pages and checks them, also for links, numbers and secrets | no |
| `npm run all` | Everything in order | only with `RETRIEVAL_LIVE=1` and a model |

### Offline and live

Offline, the saved reading of the emails is used and nothing leaves your computer. The demo is scripted: the tools, calculations and checks are real, but the order of the steps is fixed.

Live, the agent chooses each step itself. The parts of the emails that its tools return are sent to the model service you configured.

### Other emails

Set `RETRIEVAL_EMAILS` to a file in the same format and `RETRIEVAL_CACHE` to an empty folder, then run `npm run ingest -- --live`.

## If something does not work

| You see | Do this |
| --- | --- |
| `No model is configured` | Copy `.env.example` to `.env` and fill in one block. The demo and the reports work without one. |
| `The model's quota is used up` | The free tier has a limit for each minute and each day. The agent waits for the first. For the second, try again tomorrow or choose another model with `RETRIEVAL_MODEL`. An evaluation that was cut off goes on with `npm run eval:live -- --resume <run>`. |
| `The model refused the key` | Check the key. If `GEMINI_API_KEY` is also set in your shell, that one is used before the one in `.env`. |
| `The account has no credit left` | Add credit at the service, or raise its spending limit. Trying again does not help. |
| `Codex is not signed in with ChatGPT` | Run `codex login`, or use a key. |
| `The ChatGPT plan has no usage left for now` | Wait until the limit of the plan starts again, or use a key. |
| `The specified schema produces a constraint that has too many states` | The Gemma 4 models refuse the tools of the agent. Choose another model. |
| `threads are not read` | The emails, the prompt or the model changed. Run `npm run ingest -- --live`. Until then, text search covers these threads. |
| `npm ci failed` | The first installation needs the internet. |
| A page looks empty | Keep the whole `reports/` folder together. |

## Scope and limits

- Built and measured on 56 synthetic emails. It is not known how it behaves with thousands of messages.
- Code proves that sources, quotes, numbers, dates and names are real. Whether a sentence means what its quote says still needs a reader. Each answer lists what to look at.
- The answers depend on the model and change from run to run: of 13 shared questions, 10 to 12 were right with `gpt-6-luna` in four runs, 13 with `gemini-3.5-flash-lite` and 7 with `gemini-3.1-flash-lite`. Roy's solution does better on these questions with `gpt-6-luna`. Any service with an OpenAI-compatible API can be set, but others were not measured. [Results](docs/RESULTS.md).
- The graph knows the kinds of facts in [schema.ts](src/schema.ts). Other facts are only found by text search.
- It answers questions. It does not send, change or delete anything.

This folder does not change the first version in [`retrieval/`](../retrieval/README.md).
