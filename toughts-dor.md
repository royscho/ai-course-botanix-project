task 1 - implementation (branch dor_branch)
1. First implementation step: a benchmark script that runs the question set against the original agent, each improvement on its own, and all improvements combined, and estimates the token and time savings of each improvement relative to the original.
2. Variant = an Eve agent folder under agent/agents/: botanix is the original (never modified); each improvement gets its own folder (e.g. botanix-trim-tools), and botanix-all combines them. This lets one checkout run every variant side by side, instead of switching branches. (Resolves the open item "new agent: separate folder or branch".)
3. The benchmark is built and checked with unit tests and a dry run that does not call the model. Real runs cost tokens and need an Eve /login, so we run them ourselves.
4. Environment note: the project requires Node.js 24+; this machine had Node 20.13.1. Node 24.24.0 is now installed with Homebrew (brew install node@24) and is first on the PATH.
5. Claude added as a model provider (PROJECT_PROVIDER=anthropic, chosen in npm run init-setup). It uses Eve's built-in anthropic() helper (eve/models/anthropic), so no new package. Default model claude-sonnet-5-5 with reasoning "high"; override with ANTHROPIC_MODEL. Credentials: Eve /login with an Anthropic API key (stored in the OS secret store, never in project files), or ANTHROPIC_API_KEY. ChatGPT stays the default.
   - Caveat: the baseline (560K tokens, wrong answer) was measured on ChatGPT gpt-6-luna-fast. Results on Claude are not comparable to it; if we switch, re-run the baseline on Claude first.
6. Benchmark built in agent/benchmark/ (npm run benchmark, npm run benchmark:expected). 21 tests pass; dry run works end to end. Eve is driven headless (eve dev --no-ui + POST /eve/v1/session, reading the event stream for reply, tokens, time and tool calls). Not yet verified on a real logged-in run.
7. To review: proposed D2-D5 and H1-H3 with solver-computed answers (agent/benchmark/questions.json, status "proposal").
   - D3 changed from the plan: at 2kg, dropping the origin gives the same $23.85 as D1, so it wouldn't test the filter. Now 3kg dry centella, no origin ($47.65; from France it would be $52.45).
   - No question has a tied cheapest answer; on a tie the checker currently accepts any of them (still an open decision).
8. The answer parser is a best guess at the original agent's free-text format; ambiguous answers are marked "unparseable" with the raw answer kept. Expect to fix it after the first real baseline. A fixed final-answer format in the improved agent would make checking reliable.
9. The reference solver computes the cheapest combination in code — the same thing as improvement 3. It is only for checking answers; don't copy it into an agent variant.
10. Before a real baseline: npm run init-setup (installs the automation Chrome), then npm run dev and /login, then npm run benchmark -- --variants botanix --runs 3 (~8.4M tokens on ChatGPT).
11. Setup done (2026-12-14): provider set to anthropic in agent/.env.local, dependencies OK, automation Chrome (Chrome for Testing 156) installed and checked. Eve starts with model anthropic/claude-sonnet-5.5, reasoning high.
    - Claude connection check: a one-line test message failed with "The model connection is unavailable. Run /login to reconnect." No Anthropic credentials yet: ANTHROPIC_API_KEY is not set and Eve has no stored key. Next: npm run dev, /login, enter the Anthropic API key (or export ANTHROPIC_API_KEY), then re-check.
    - The benchmark runner's login check was written for ChatGPT ("refuses to start unless ChatGPT is ready"); check it works with the anthropic provider before the first real run.
12. Claude connection verified (2026-12-14): a one-line message through Eve (anthropic/claude-sonnet-5.5, reasoning high) answered "ok" in 3.0s.
    - Fixed overhead on Claude: 78.4K input tokens for a one-line message (vs 37.3K for "hi" on ChatGPT gpt-6-luna-fast). Same agent, different model/tokenizer — another reason the ChatGPT baseline can't be compared with Claude runs. 0 cache-read tokens.
    - Eve allows one dev server per agent: stop npm run dev before running the benchmark, or it fails with "A dev server is already running".
    - The benchmark login gate only blocks when the endpoint is ChatGPT and not ready (benchmark/run.mjs:191), so it does not block the anthropic provider. The runner read answer, tokens and time correctly from a real Claude turn.
13. Benchmark now stops at the first run that cannot reach the model ("model connection is unavailable" / "Run /login"), before writing any results, so a missing key no longer produces a fake 0/15 baseline. The first baseline attempt from Claude's shell failed this way: the key set in the user's terminal was not visible to a separately started Eve server. Run the benchmark in the same terminal where the key is set.
14. First real baseline runs on Claude (2026-12-14, run in the user's terminal; stopped with Ctrl+C after D1): D1 0/3, ~171-174K tokens, ~12s per run, all site_not_opened.
    - Same failure as the ChatGPT baseline: in every run the agent called web_search twice (public web, French shops), never opened the catalog, and answered with estimates in euros (e.g. François Nature ~€106).
    - The checker classified all three correctly (no total/supplier quantities parsed -> site_not_opened).
    - Partial results kept in agent/benchmark/results/botanix/2026-12-14T20-37-35-441Z.jsonl (no report, since the run was interrupted).
15. Reasoning lowered to medium for Claude (agent/model.mjs; test updated). This applies to every variant, including the botanix reference, so all comparisons run at medium. Verified: Eve reports reasoning "medium" and Claude answers. Earlier Claude D1 runs (item 14) were at high — not comparable.
16. The key is now in the local env file, so benchmarks can run from Claude's shell. Full baseline (botanix, 5 questions x 3 runs, medium) started 2026-12-14.
17. web_search is not one of the agent's own tools: it comes from Eve's defaults (eve:defaults:tools/web_search.ts). Relevant for improvement 1 (trim tools).
18. Improvement 1 split into two variants (one change each, per our rule):
    - botanix-trim-tools: copy of botanix with tools/ (90 stub tools + read_table) and skills/ (20) removed. Eve tools 139 -> 48; skills 20 -> 0. web_search still present.
    - botanix-no-web-search: copy of botanix plus tools/web_search.ts = disableTool() (how Eve disables a default tool: node_modules/eve/docs/concepts/built-in-tools.md). Tools 139 -> 138.
    - Both load in Eve with status ready. Browser tools, bash/read_file/write_file and web_fetch kept in both (browser trimming deferred to improvement 4).
19. Baseline (botanix, Claude Sonnet 5.5, reasoning medium, 5 questions x 3 runs, 2026-12-14): 0/15 correct, median 166.5K tokens and 9.4s per run. Every run used web_search only and never opened the catalog.
    - Checker bug found and fixed: the first scoring gave 2/15, from D4 and D5 "not possible" answers built only on web search. A negative answer can be right by luck. Rule now: an answer is never correct if the trace shows the catalog was never opened (failure stage site_not_opened). Test added; baseline re-scored to 0/15.
20. Variant results (Claude Sonnet 5.5, medium, 5 x 3 runs, vs. baseline 0/15, 166.5K tokens, 9.4s):
    - botanix-trim-tools: 0/15, median 37.9K tokens (-77.2%), 9.3s (no change). Still only web_search (18 calls), never opened the catalog. Fixed overhead dropped as expected; accuracy unchanged.
    - botanix-no-web-search: 0/15, median 249.5K tokens (+49.9%), 17.3s (+85%). Without web_search it browsed the public web instead (DuckDuckGo, Google, shop sites via browser__read and web_fetch) — more steps, more tokens, still never opened the catalog.
    - Lesson: removing web_search alone doesn't send the agent to the catalog; it needs to be told where the catalog is (improvement 2, focused instructions).
    - botanix-all (trim-tools + no web_search): 47 tools, 0 skills; benchmark running.
21. Improvement 2 (focused instructions), as the team decided: the agent works only with the catalog. New variant botanix-instructions = copy of botanix with only instructions.md changed: it is the Field & Petal supplier explorer, the catalog at http://127.0.0.1:4173 is the only source, no web search / other sites / outside knowledge, and it says plainly when the catalog can't satisfy a request. The farm lines and read_table mention are gone from the text (the tools themselves are unchanged, per one-change-per-variant). botanix-all gets the same instructions after its current run.
22. 2026-12-14: all earlier benchmark results deleted at the user's request (including the baseline and the trim-tools / no-web-search runs; their numbers are kept in items 19-20 above). botanix-all now = trim-tools + no web_search + catalog-only instructions. New round started: botanix (baseline), botanix-instructions, botanix-all, 5 questions x 3 runs each, Claude Sonnet 5.5, medium.
23. Round 2 results (2026-12-14, Claude Sonnet 5.5, medium, 5 questions x 3 runs; report: agent/benchmark/results/2026-12-14T21-02-16-498Z-report.md):
    | Variant | Scored | After manual review | Median tokens | Median time |
    |---|---|---|---|---|
    | botanix (baseline) | 0/15 | 0/15 | 166.3K | 8.6s |
    | botanix-instructions | 8/15 | 12/15 (14/15 if D5 alternatives count) | 400.4K (+141%) | 13.0s (+52%) |
    | botanix-all | 7/15 | 11/15 (13/15 if D5 alternatives count) | 67.2K (-60%) | 10.7s (+24%) |
    - The checker under-counts: 7 failures are correct answers the free-text parser misread (it picks up quantities/suppliers mentioned in the "other options" part or in stock columns): instructions D1 x3, D3 x1; all D1 x1, D2 x3.
    - Debatable (4): D5 answers say plainly there is no French holy basil, then offer the cheapest Indian option from the catalog. The checker fails them for "claiming 1 kg". Team to decide whether that is allowed.
    - Real errors (3): totals without the volume discount ($50 instead of $47.65 on D3 twice; $25 instead of $23.85 on D1 once) -> improvement 3 (calculation in code).
    - Catalog-only instructions unlock accuracy (0 -> 12/15), but with all 139 tools the agent now browses the catalog with a huge context: 2.4x the baseline tokens. Combined with trimmed tools and no web_search: 11-13/15 at 67K tokens, 6x cheaper than instructions alone.
    - Not yet at the brief's target: <50K tokens consistently (median 67K, min 26.5K). Time is up vs. baseline because the baseline gave up after a quick web search.
    - Next: a fixed final-answer format (improvement 5) or a better parser, so scoring is trustworthy; then improvement 3 for the discount math; then improvement 4 for cheaper site reading.
24. Decision: a "not possible" answer that says so plainly and then offers an alternative from the catalog (e.g. no French holy basil -> cheapest Indian option) counts as correct. Checker updated (test added; negative phrasing "has no ... from X" now recognized). Round 2 re-scored: botanix 0/15, botanix-instructions 10/15, botanix-all 9/15 (D5 now 3/3 for both). The remaining gap to the manual review is the free-text parser (see item 23).
25. Toward 100% (2026-12-14). The remaining gaps in round 2: 7 correct answers misread by the free-text checker, and 3 real errors (prices without the volume discount). Team decision for improvement 3: the model reads, the code calculates.
    - Improvement 3: cheapest_combination tool (agents/botanix-all/tools/cheapest_combination.ts + lib/cheapest.ts). The model passes the matching offers it read (supplier, priceUsd, perGrams, stockGrams) and the requested grams; the tool applies the catalog's quote rule (100 g steps, 1% off per extra 100 g up to 5%, rounded per line, as in supplier-site/public/quote.js) and finds the cheapest exact split, or says not possible. Written separately from the benchmark solver; tests check $23.85 (D1) and $47.65 (D3).
    - Improvement 5 (part): fixed final answer. Instructions end every answer with a "FINAL ANSWER" block (one "Supplier: grams g = $price" line each, then "Total: $amount", or "Not possible: reason"). The checker scores only that block when present. Tests added (30 benchmark tests pass).
    - New variant botanix-format = previous botanix-all (trim + no web_search + catalog-only) + answer format. botanix-all = botanix-format + cheapest_combination. Round 3 benchmark started against the round 2 baseline.
26. Round 3 results (2026-12-14; report agent/benchmark/results/2026-12-14T21-20-01-735Z-report.md), vs. baseline 0/15, 166.3K tokens, 8.6s:
    | Variant | Correct | Median tokens | Max tokens | Median time |
    |---|---|---|---|---|
    | botanix-format (trim + no web_search + catalog-only + answer format) | 15/15 | 79.5K (-52%) | 178.1K | 10.4s (+21%) |
    | botanix-all (+ cheapest_combination) | 15/15 | 85.3K (-49%) | 98.8K | 8.0s (-7%) |
    - 100% on all five questions for both. Every answer ended with a FINAL ANSWER block, so the checker no longer misreads answers.
    - botanix-format got the discounts right without the tool: it clicked the catalog's quote builder (20 browser__click calls), which applies the discount itself.
    - botanix-all called cheapest_combination in 9 of 15 runs (the "possible" questions D1-D3); fewer clicks, more stable cost (max 98.8K vs 178.1K) and faster (8.0s vs 10.4s, now faster than the baseline).
    - Still above the brief's <50K token target (min 40.7K / 57.6K). Next lever: improvement 4 (cheaper site reading) and 6 (step limits).
    - Held-out questions H1-H3 not run yet: they are the real check that 15/15 isn't tuned to D1-D5.
27. Round 4: improvement 4 (cheaper site reading) -> under 50K (2026-12-15; reports agent/benchmark/results/2026-12-15T09-25-44-376Z-report.md and 2026-12-15T09-27-28-060Z-report.md).
    - Finding: every model step re-sent ~14K tokens of fixed context (instructions + 47 tool schemas, mostly the browser's), and a run took 5-8 steps. Page content itself was small. So the cost was tool count x step count, not the pages.
    - New variant botanix-lean = botanix-all without the browser extension, sandbox and default tools (`defaultTools: false`). Two tools only: catalog_page (fetches a catalog path from http://127.0.0.1:4173 and returns it as compact text, ~700 chars: links as "(href)", no scripts/styles/quote-builder buttons; lib/page-text.ts, tested) and cheapest_combination. Instructions: start from / to find the botanical's page.
    - Trade-off: the agent reads the catalog's HTML over HTTP instead of driving a browser. Fine for this server-rendered catalog; would need the browser back for pages that only render in JavaScript.
    | Variant | Correct | Median tokens | Max tokens | Median time |
    |---|---|---|---|---|
    | botanix (baseline) | 0/15 | 166.3K | 167.4K | 8.6s |
    | botanix-all (round 3) | 15/15 | 85.3K (-49%) | 98.8K | 8.0s (-7%) |
    | botanix-lean, D1-D5 | 15/15 | 16.2K (-90%) | 16.5K | 6.3s (-27%) |
    | botanix-lean, held-out H1-H3 | 9/9 | 16.2K | 16.3K | 6.0s |
    - Brief's target met: every run under 17K tokens (target <50K), 100% on dev and held-out questions. Improvement 6 (step limits) not needed.

28. Round 5: one tool per question (2026-12-18; report agent/benchmark/results/2026-12-18T07-20-29-855Z-report.md).
    - Finding: botanix-lean made 4 model calls per run (read /, read the filtered page, cheapest_combination, answer), each ~4K tokens of fixed context plus the growing history.
    - New variant botanix-quote: one tool, cheapest_quote(botanical, grams, form?, origin?), does in code what the model did with three calls:
      - finds the botanical on the live catalog index, tolerating typos (lemmon balm);
      - checks the requested form/origin against the page's own filter options;
      - reads the filtered page's offers (price, unit, stock from the page's quote data);
      - runs the same cheapest-combination code;
      - returns the result with the source URL and the offers used.
    - Run = 2 model calls (tool + answer). Instructions shortened to 4 lines. lib/catalog.ts is tested.
    - Before the model run, the tool's output matched the reference solver on all 8 questions.
    - First run: D5 0/3 marked "site_not_opened". The answer was right, but the "origin not offered" branch returned no catalog URL, so the trace showed no proof the catalog was read. Fixed by returning the source URL there too, then reran everything.
    - Trade-off: catalog parsing now lives in code, tied to this catalog's HTML (data-stock/data-price/data-unit). A page change breaks the tool rather than the model adapting. It also only answers "cheapest X grams of one botanical"; other questions would need the reading tool back.
    | Variant | Correct | Median tokens | Max tokens | Median time |
    |---|---|---|---|---|
    | botanix-lean (round 4), D1-D5 | 15/15 | 16.2K | 16.5K | 6.3s |
    | botanix-quote, D1-D5 | 15/15 | 6.0K (-63% vs round 4, -96% vs baseline) | 6.2K | 3.5s (-44%) |
    | botanix-quote, held-out H1-H3 | 9/9 | 6.0K | 6.1K | 3.4s |
