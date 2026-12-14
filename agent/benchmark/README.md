# Benchmark

Runs `questions.json` against agent variants and reports pass rate, tokens and time, plus savings versus `botanix`.

## Run

```sh
npm run benchmark -- --variants botanix,botanix-trim-tools --runs 3 [--questions D1,D3] [--include-held-out] [--timeout-minutes 15]
npm run benchmark -- --variants botanix --dry-run   # canned answers, no model calls
npm run benchmark:expected                          # expected answer per question
```

- Real runs need Node 24+, `npm run init-setup`, and a ChatGPT login: run `npm run dev`, enter `/login`, quit. The run stops before sending anything if the login is missing.
- The supplier site is started on 127.0.0.1:4173 if it is not already running.
- Each variant runs as `eve dev --agent <variant> --no-ui`; every run is a new session.
- H1–H3 are held out and run only with `--include-held-out`.
- If `botanix` is not in `--variants`, its latest results file is the reference.

## Output

- `results/<variant>/<timestamp>.jsonl`: one row per run (correctness, failure stage, tokens, time, answer, tool calls, environment).
- `results/<timestamp>-report.md`: the markdown report.
- `results/<variant>/<timestamp>.eve.log`: eve server output.
- Dry runs write to `results-dry-run/`.

## Add a variant

```sh
cp -R agents/botanix agents/botanix-trim-tools
```

Change only the copy. Never edit `agents/botanix`.
