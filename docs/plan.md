# Plan

Task 1 (supplier agent) first, then task 2 (email GraphRAG). All work is on branch `solution-roy`.

- Reasons and open choices: [decisions.md](decisions.md). Raw thinking: [toughts.md](../toughts.md).
- One step at a time: settle **You decide**, write the tests, build, record the decision, commit.

## Facts checked in the code

- **No price ties** in 1,620 plant/form/origin/quantity combinations checked. The reference script will fail loudly if one ever appears.
- **Forms are Dry and Raw**; there is no "fresh".
- **Price rule on the site:** 100 g steps; each extra 100 g from a supplier takes 1% off that supplier's whole line, up to 5%. Prices are per 100 g, 500 g or 1 kg.
- **Eve 0.88 already has** `eve eval`, `--repeat`, token usage including cached tokens, tool-call traces, structured output (`outputSchema`), custom reporters and `mockModel` (tests without tokens).
- **The tools in `tools/` are not the whole overhead:** Eve adds its own defaults (bash, web fetch, web search), and the browser extension lists 28 tools on every turn.
- **`npm test` passes 56 of 56** on Node 25.9, after a one-line fix in `agent/local-settings.mjs` (`parseEnv` returns a null-prototype object there).

## Task 1: supplier agent

Rule: the agent never imports `supplier-site/catalog.mjs` or its data. Only the reference script and tests may.

| Step | Build | Tests | You decide |
|---|---|---|---|
| **1.1 Reference answers** (done) | `agent/benchmark/reference.mjs`: tries every 100 g split over `loadCatalog()`; question file for D1-D5 | D1 = $23.85 (Juniper & Row 1.5 kg, Stone Mill 500 g); D3 = $28.50; D4 = not enough stock; D5 = no such offer; discount at 100 g / 600 g / above; never exceeds stock; offers match the rendered site pages; a tie throws | D2, D4, D5: settled. Held-out questions: open |
| **1.2 Grader** (done) | Pure function: answer + expected gives pass/fail and the first thing that is wrong (site not opened, no answer, status, available stock, suppliers, quantities, total) | Fake answers: exact; right total with wrong supplier; wrong quantity; invented answer to D4/D5; correct "no"; missing or malformed answer | Answer format: settled |
| **1.3 Benchmark runner** (done) | `npm run bench -- --agent <name>` around `eve eval`, reusing the site and browser start-up in `scripts/dev.mjs` (extract the shared part). One row per run in `agent/benchmark/results/<version>.jsonl`: correct, failure, input/cached/output tokens, steps, time, commit, model, reasoning, Eve version | Reporter row format; summary maths (success rate, median, spread); `mockModel` run end to end; failed runs are recorded as failures, never retried | Which summary numbers to present |
| **1.4 Baseline** (done) | One pilot run, then 5 x 3 on the original agent, one at a time; plus "hi" | Row count is 15; every row has usage; original agent folder has no diff | Go-ahead for ~8.4M tokens after the pilot |
| **1.5 Improvements** (done) | Copy the original to `botanix-suppliers` and confirm "hi" matches (~37.3K). Then one commit and one benchmark per improvement, below | Each row below, plus the full benchmark | Keep, reject or rerun, from the data |
| **1.6 Final proof** | Full set + held-out questions on both agents; each improvement removed once; charts | Target: D1 correct in every run and under 50K tokens; held-out pass rate reported as is | What the final claim is |

Improvements in step 1.5:

| # | Change | Specific test |
|---|---|---|
| a (done) | Load tools and skills on demand; only open and read a page are always sent | `benchmark/test/suppliers-agent.test.mjs`: exact list of sent tools; no tool or skill dropped; hidden tools are found and called. Size without tokens: `node benchmark/prompt-size.mjs <agent>` |
| b (done) | Focused instructions | The trace opens `127.0.0.1:4173` and no other site |
| c (done) | Calculation in code, written separately from the reference script | Unit tests for units, discount, stock, no solution; agrees with the reference on all catalog combinations |
| d (done) | Cheaper site reading | Parsed offers equal the site for all 7 plants; a failed page read is an error, never "no offers"; a changed price, a new supplier and a removed supplier are picked up; a changed page layout gives an error or falls back to the browser |
| e (done) | Proof and runtime checks | Every price has its page; checks reject unknown supplier, over-stock, wrong origin/form, wrong sum |
| f (done) | Token limit | A looping mock model stops cleanly with an explicit failure |
| g (done) | Model and reasoning (low / medium / high) | Same questions per level; pick the lowest level that keeps accuracy |

## Task 2: email GraphRAG

Starts after 1.6. Everything up to 2.6 is plain TypeScript in `retrieval/`.

| Step | Build | Tests | You decide |
|---|---|---|---|
| **2.1 Expected answers** (done, answers confirmed by Roy) | You read the emails and write, for Q1-Q10, the answer, required emails and path; add one "no answer" question | Every cited email ID exists; every question has an answer or an explicit "no answer" | All answers; X and Y in Q7/Q10; whether "no reply in the data" means "not answered" |
| **2.2 Loading** (done) | Typed loader; people, organizations and reply links by code | 42 threads, 56 messages, 41 addresses, 35 domains; unique IDs; replies resolve; malformed input fails | Task 2 location |
| **2.3 Schema on paper** (done, see `graph.md`) | Walk each question's path through the draft schema before coding | Each 2.1 path can be expressed in the schema | Do threads that don't reply to each other connect? Which relations need a quantity or an identifier? |
| **2.4 Extraction** (done) | First a small spike: call the ChatGPT-subscription model from a script. Then one LLM call per email, schema-validated, cached by content and prompt version | Mock model: valid, invalid and failed output; each fact's quote must appear in its email; instructions inside an email are ignored; cache hit makes no call. Real run: precision/recall on ~10 hand-labelled emails, share of "other" events, tokens per email | Event type list; hand labels |
| **2.5 Graph** (done) | Merge names (code first, LLM if unsure); build and save the graph | Same-name people stay separate; Shannel resolves without a domain; every relation has an email and date; save/load round trip; same input gives the same graph | Storage; when the LLM is asked |
| **2.6 Graph tools** (done) | 4-6 read-only tools and the three conflict rules | Each tool against a small fixture graph: hit, empty, unknown name, multi-hop; each conflict rule on synthetic emails, showing both sides | What each tool takes and returns |
| **2.7 Answering agent** (done) | Eve agent with only those tools; returns conclusion, emails, path, conflicts, missing evidence | Mock model runs the loop; code rejects cited emails that don't exist or weren't returned by a tool; empty result gives "no answer" | Answer format |
| **2.8 Evaluation** (done) | All questions x 3, using the 1.3 runner; same questions with all emails in the prompt; cost projection to thousands of emails | Required emails and path checked in code; "no answer" question passes; tokens and time recorded for extraction and per question | How the conclusion is graded (exact facts or LLM judge); final claim |

## Every step is done when

- Its tests pass with `npm test` and `npm run typecheck`.
- Runs against a real model have their results file committed.
- Its decisions are recorded in `decisions.md`.

Checked in 1.3: `eve eval --agent <name>` reads `agents/<name>/evals/`, so each agent gets two one-line files that point to the shared evals.

Baseline (1.4, 2026-12-14, `agent/benchmark/results/original.jsonl`): 0 of 15 correct, the supplier site was never opened, median 537K input tokens (73K-1.49M, mostly cached) and 111 s per question. Form tokens are not included.

Final agent (1.6, 2026-12-15, `agent/benchmark/results/final.jsonl`): 15 of 15 correct, median 8.2K input tokens (8.1K-8.3K) and 12 s per question.

Held-out questions (1.6, 2026-12-15, `agent/benchmark/results/held-out.jsonl`): the new agent got 17 of 18 (S1-S6, 3 runs each). The failure was S6, a plant that is not on the site. Still open in 1.6: taking out one improvement at a time.

Extraction (2.4, 2026-12-15, `retrieval/extractions/`): all 56 emails read, 18 of 18 hand-labelled items found in 11 emails, all 30 complaints found and 29 exactly right. The instructions were tuned on some of these emails, so this is not an independent test. About 1.9K tokens per email.

Answering agent (2.7, 2026-12-15): `npm run ask -- "question"`. One trial question (Q1) with the real model: right, 5.4K tokens in, 0.2K out, 10 s.

First round (2026-12-15, each question once, read against the draft answers by hand): 9 right, Q2 partial: it left out that Diego's board still said 3 pm. About 14.5K tokens in per question. After one general rule in the agent's instructions (explain the whole chain when something went wrong) Q2 was right 3 of 3 times. The other nine have not been rerun with that rule.

Evaluation (2.8): `npm run evaluate -- --name <name>` with `--method graph|all-emails`, `--size 560|5600`, `--repeat 3`, `--only Q1,Q2`, `--questions <file>`. Results go to `retrieval/evaluation/results/`. Without a model, the slowest lookup takes under 0.1 s at 56,000 emails.

Results (2026-12-15, 56 real emails, 10 questions x 3, same model and reasoning; graded by code, failed answers read by hand):

| | Graph | All emails in one call |
|---|---|---|
| Right | 29 of 30 | 22 of 30 |
| Tokens in per question, average (median) | 11.9K (8.6K) | 6.2K (6.2K) |
| Seconds per question, average | 20 | 10 |

- Graph, wrong once: Q8 did not name the customers.
- All emails, wrong: Q3 x3 (no count, or 12 instead of 11; the late deliveries are still named first), Q9 x3 (contacts missing, once one invented), Q5 x1 (a customer missing), Q7 x1 (a step without an email; the graph agent may correct that, the single call may not).
- The grader was too strict on wording at first (28 and 18). It was fixed after reading the failed answers, the same for both. The agent was tuned on these questions, so this is not an independent test.
- The 12th complaint in Q3 is MSG-072, which Roy decided not to count. The model was not told.

5,600 emails, mostly made up, 5 questions once: 5 of 5 right, 25.7K tokens in on average. All emails in one call would be about 400K (estimate).

Improvements (same 10 questions x 3): shorter tool results, several lookups at once, complaints counted per email, and a rule to name customers. Right 29 -> 30 of 30, tokens in per question 11.9K -> 9.2K on average (goal was under 9K), still 20 s. Q4, Q7, Q9 and Q10 got cheaper, Q5 went from 7.7K to 13.3K. Reading all emails in one call stays cheaper at this size (6.2K) but was right 22 of 30 times.

After fixing a bug that sent right answers back (an email ID at the start of a line did not count as seen), Q5 costs 4.4K tokens, 3 of 3 right.

From how many emails is the graph cheaper per question? Same five questions, made-up emails added:

| Emails | Graph, tokens in | All emails, tokens in |
|---|---|---|
| 56 | 10.6K (15 runs) | 6.2K |
| 120 | 8.4K (5 runs) | 12.1K |
| 240 | 11.3K (5 runs) | 23.0K |

- All emails costs about 1.1K plus 91 per email. The graph stays around 10K, so they meet at about 100 emails (80 to 110).
- Building the graph costs about 1.9K tokens per email, once. With 1,000 emails it is paid back after about 25 questions, with 240 after about 40 (calculated). Cached tokens are counted in full.
- At 120 emails Q2 was wrong: the agent asked for `PU-317`, the tool only knew `reference:PU-317`, and it gave up. Both work now. Rerun at 56 emails: 2 of 3 right, 18.9K tokens on average. The third gave the right reason but did not look up or cite MSG-070, where the courier says the van left at noon, because it only listed `pickup_change` events. A list filtered by type now also says which other events there are; not rerun yet.

**Final result** (2026-12-15, commit bf0d968, 56 real emails, 10 questions x 3, not tuned afterwards):

| | First version | Final version | All emails in one call |
|---|---|---|---|
| Right, with proof | 29 of 30 | 29 of 30 | 22 of 30 |
| Tokens in per question, average | 11.9K | 8.7K | 6.2K |
| Seconds per question, average | 20 | 20 | 10 |

- Wrong once: Q7 gave the right 2 kg, but proved the 600 seeds with one delivery (MSG-036) and said the emails do not show it is monthly. MSG-002 does.
- The code missed one slip: an answer to Q9 says "20 contacts" and then correctly lists 19.
- Not tested: questions the agent was not tuned on (done later, see "New questions" below).

With decisions 61 and 62 (commit 0999f8b, same check): 30 of 30 right, 10.8K tokens in per question, 23 s. All conclusions were read by hand: no material error, one clumsy sentence (Q10: "after the promised time, before its Friday morning trial"). One answer more than before is within the noise. It costs 24% more, mostly Q7 and Q4: the agent asks for one type of connection at a time and then looks up what was left out.

**With whole lists in one result** (decision 63, commit 7f9500e, same check, `final-graph-4`): 29 of 30 right, 7.9K tokens in per question, 18 s. That is 27% cheaper than the version before and under the 9K goal. All conclusions were read by hand: no material error. The one miss is Q10: the conclusion says that the emails give no reason, but the status was `answered` instead of `no_answer`. One answer to Q3 says 3 billing complaints instead of 2 (known error, MSG-042).

The graph now becomes cheaper per question at about 80 emails (estimate: at 120 and 240 emails only earlier versions were measured).

Results page: `docs/dashboard/task-2/`.

**With the question about missing parts** (decision 64, commit 21f11cd, same check, `final-graph-5`): 30 of 30 right, 8.8K tokens in per question, 18 s. All conclusions were read by hand: no error in them. Q10 was `no_answer` 3 of 3 times. The agent was questioned 5 times (Q4 and Q9), kept its answer, but dropped the list of what is missing. Code now puts that list back (decision 65), tested without a model and not rerun: the model sees the same text. The meeting point with all emails in one call is now at about 90 emails (estimate).

**New questions** (2026-12-15, commit f3b890e, agent not changed, 3 questions written by Roy, x 3): 9 of 9 right, 11.3K tokens in per question on average. Questions: `retrieval/evaluation/new-questions.json`, results: `new-questions.jsonl`.

- N2 (count January's late deliveries) and N3 (which bed, no answer) are new: 6 of 6. N1 is almost the same question as Q2, so it proves nothing new. It was also the most expensive (14K to 19K).
- Small errors, read by hand, that do not change a conclusion: N1 twice gives 10:20 as the arrival time, but that is when Jo's email was sent. N3 twice calls Steph "she"; MSG-061 says "he".
- Only two really new questions, so this is a good sign and not a proof.

The whole graph as a page: `docs/dashboard/graph/`, built with `node ../docs/dashboard/graph/build.ts <output file>` from `retrieval/`.
