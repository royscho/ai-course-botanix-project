# Decisions

Steps are in [plan.md](plan.md).

## Decided

| # | Decision | Why |
|---|---|---|
| 1 | Improved agent is a new folder, `agent/agents/botanix-suppliers`; the original is untouched | Both run from the same commit with the same evals |
| 2 | All work for both tasks is on one branch, `solution-roy` | One commit per step keeps each change traceable |
| 3 | D3 = "1 kg of dry calendula from France", expected $28.50 | An agent that ignores the origin answers $9.50 and fails |
| 4 | Task 1 is suppliers only | Brief and README |
| 5 | Correct = total, suppliers and quantities all exact; no partial credit | Mistakes are costly to Botanix |
| 6 | Baseline = 5 questions x 3 runs; borderline changes get 15-20 extra runs | Budget: about 8.4M tokens |
| 7 | Improvement order: tools, instructions, calculation, site reading, proof, limits, model/reasoning | Make it work, then cheap, then tune |
| 8 | Task 2 = plain TypeScript core, with only the answering agent on Eve | Testable core; reuses task 1's eval setup |
| 9 | Task 2 answers via an LLM with 4-6 high-level graph tools | Cheap, traceable traversal in code |
| 10 | Task 2 correct = right conclusion + supporting emails + path; no evidence means "no answer" | Brief requires proof |
| 11 | Conflicts: show both sides, ranked reply > first-hand > later | `toughts.md`, task 2 item 10 |
| 12 | D2 = "300 g of dry peppermint", expected $5.88 (Stone Mill) | Prices are shown per 100 g, 500 g or kg; picking the smallest number gives the wrong supplier |
| 13 | D4 = "20 kg of dry centella from France"; the answer must also say 3.5 kg is available | Proves the agent read the stock |
| 14 | D5 = "500 g of dry sage from India", expected "no supplier offers this" | Only suppliers on the site count |
| 15 | Both agents fill in the same fixed form at the end (`answerSchema` in `agent/benchmark/grader.mjs`) | Exact checking by code. Weakness: the form names the "not enough stock" and "no offer" options, which may help on D4/D5; both agents get the same help |
| 16 | A failure records the first thing that is wrong: site not opened, no answer, status, available stock, suppliers, quantities, total | Each can be read from the answer and trace without guessing why |
| 17 | A correct answer without opening the supplier site fails | It is a guess; it has no evidence |
| 18 | Each agent gets an `evals/` folder with two one-line files that point to `agent/benchmark/evals.mjs` | Eve only looks there, and ignores the folder when it builds the agent. This is the only addition to the original agent |
| 19 | A run stops after 10 minutes and counts as failed; broken runs are never retried | Retrying would hide failures |
| 20 | Two messages per run: the plain question, then the form. Tokens, time and site visits count for the question only; the form's tokens are saved separately | A form sent with the question can steer the agent |
| 21 | The form also offers "unknown", graded as no answer | Giving up is not the same as "nobody sells it" |
| 22 | Target: D1 under 50K input tokens, counting everything, cached tokens included | The strictest way to count, so it passes whatever the facilitator answers. Both numbers are still reported |
| 23 | The site can change, so the agent reads it fresh for every question and never stores plants, suppliers or prices in its code or instructions. A page it cannot read is an error, never "no offer" | Old or half-read data gives a confident wrong price |
| 24 | Improvement a loads tools on demand (`deferred: true`) instead of deleting them. Only `browser__open` and `browser__read` are always sent | Same abilities as the original; the agent finds the rest with `eve__search`, and can still open a browser page or click when needed |
| 25 | The model copies every offer and the discount rule from the page; code filters, converts units and finds the cheapest split (`find_cheapest`) | In the first D1 run the model took $4 / 100 g over $10 / 500 g |
| 26 | While improving, each version gets few runs, shown as a trend only. The final claim compares 15 runs of the original with 15 of the final agent | Saves tokens; one run proves nothing on its own |
| 27 | `browser__read` returns the page as short text with links, read fresh by address; an unreadable page is an error that points to `browser__open` | In the first D1 runs the agent spent two steps looking for links that the original tool leaves out |
| 28 | `find_cheapest` reads the plant page again and checks every copied supplier, price, unit, stock, form, origin and the discount rule before calculating; a mismatch is an error back to the model. The answer names the page | The copy is the one step left to the model; a wrong copy would give a confident wrong price |
| 29 | The agent pauses after 40K input tokens, cached included, and asks the user to continue or stop. In the benchmark this is the failure `stopped_by_limit` | Eve has a token limit, not a step limit. A normal question uses 8K, and a stuck one stays under 50K. In a long chat the question also appears after about 5 questions |
| 30 | Keep reasoning at `high`; `medium` is not tested | `low` was also 5 of 5, with about the same tokens and time, because code does the calculation. Same level as the original keeps the comparison fair |
| 31 | Six held-out questions S1-S6 run only on the new agent, 3 times each | Roy chose not to run the original on them, so they test the new agent on new questions and are not a comparison. Roy generated them after the agent was finished, using rules Claude wrote |
| 32 | A plant missing from the site's plant list means nobody sells it: the agent says so and stops | In the held-out runs S6 failed 1 of 3 and used up to 37K tokens searching. S6 is now a development question, so its new 3 of 3 is reported separately from the 17 of 18 |
| 33 | Task 2 lives in `retrieval/` with its own `package.json` | It shares no code with the supplier agent |
| 34 | Ten questions in `retrieval/evaluation/questions.json`: six from `toughts.md`, four new. Answers are drafts until Roy confirms them | Four old ones were duplicates, too easy or had the answer "everyone"; the new ones test a goal vs a promise, a calculation, one plant across problems, and no answer |
| 35 | The answering agent never reads `retrieval/evaluation/` | It holds the answers |
| 36 | Separate conversations connect only through a shared organization, person, project or reference | The same plant or a similar date would mix up different customers |
| 37 | The graph stores only what an email says; the answering agent draws conclusions and marks them as its own | A guessed cause saved in the graph would later look like a proven fact |
| 38 | Every connection keeps its email, date, quote and certainty (stated, goal, estimate) | "5 kg" for Shannel is a goal, not a promise |
| 39 | An extracted item stays only if its quote is in the email. An organization may also be proven by an address, and a date only by words that name a day | The model turned "next month" into 1 February and "January's" into 31 January |
| 40 | Extractions are saved in `retrieval/extractions/`, one file per email, and read again only when the email, the instructions or the model change | No token is paid twice, and a stopped run continues where it was |
| 41 | An email that gives no facts and no events is read once more | MSG-018 came back empty in one run and correct in the others |
| 42 | Known error, left as is: Claybrook's late delivery (MSG-042) also gives a billing complaint | Fixing the instructions means reading all 56 emails again, and late deliveries stay first, 11 to 8 |
| 43 | Names are joined by code only, without a model: an organization by its address, a first name by who is in the email, then Botanix, then anyone. A name that still fits several people stays apart, marked unsure | All names in the 56 emails were joined this way. With thousands of emails, the unsure ones show when a model is needed |
| 44 | An organization gets the role most emails give it | One email marked Selssen as a customer |
| 45 | The graph is a list of things and connections in memory, saved to `retrieval/graph.json`. The file is not committed | `npm run graph` rebuilds the same graph for free |
| 46 | The answering agent gets five read-only tools: `find`, `connections`, `events`, `count_events`, `read_emails`. Every result names its emails; an unknown ID is an error, not an empty result | An empty result must mean "the emails don't say", never "the name was wrong" |
| 47 | `connections` compares the facts it returns and adds conflicts with both sides and the rule that prefers one: reply, first hand, more recent | The real emails have none, so this is tested with made-up emails only |
| 48 | Different causes given for the same event are not compared | No real or planned question needs it; `events` still shows each cause |
| 49 | The answering agent (`retrieval/agent/`) has only the five graph tools and `submit_answer`; all Eve default tools are off. Model and reasoning as in task 1 | It cannot open files or the web, so it cannot see the expected answers |
| 50 | An answer is accepted only by `submit_answer`, after code checks that every step names an email and that a tool returned that email in this conversation | A made-up source is sent back. The checks do not prove the conclusion is right; that is step 2.8 |
| 51 | The path shown is the list of tool calls that really happened, not what the agent says it did | It cannot be invented |
| 52 | Answers are graded by code: status, words a right answer must contain, emails it must cite (`mustSay`, `mustCite`). Failed answers are also read by hand | On the first ten real answers it gave the same grades as reading them. It does not prove that every sentence is exact |
| 53 | The graph is compared with the simple way: all emails in one call, same model, reasoning, rules and checks | With 56 emails the simple way may well be cheaper |
| 54 | The large test adds made-up emails whose facts the code already knows, up to 560 and 5,600. They confuse on purpose: same first names, other Centella projects, other late sage | Reading 5,600 emails with the model costs about 10M tokens. So this tests searching and answering, not reading |
| 55 | Proposed before any large run: 14 of 15 right at 5,600 emails, at most twice the tokens per question, every lookup under a second | A goal set after seeing the results proves nothing |
| 56 | The customer is part of a project's name | In the large test all Centella projects became one, with a 36M character result |
| 57 | Every tool result is cut (20 names, 30 connections or events, 12 emails per line) and says how many there are | Keeps a result under about 4K tokens at any size |
| 58 | Roy confirmed the ten answers on 2026-12-15, with three choices: Alder House's "What happened yesterday?" (MSG-072) is not a complaint; losing Selssen puts Buyfon's whole 4 kg a month at risk; Michael's contacts are everyone outside Botanix who exchanged emails with him | The code graded against drafts until then |
| 59 | Tool results are short lines of text instead of JSON, and `find` and `connections` take several names or IDs at once | Asking the agent for fewer steps saved almost nothing (11.1K to 11.0K tokens over nine questions). Every result is sent again at each step, so shorter results should save more |
| 60 | Complaints are counted in emails, not events | The agent said "11 of 31" because MSG-042 is in the graph twice (decision 42). There are 30 |
| 61 | Every tool result says what a filter or a limit left out, and which emails name the thing while the graph has nothing from them. The agent must look there before it says the emails do not tell | Roy asked for a general solution instead of fixing Q7. Q2 and Q7 failed for the same reason: the agent did not know what it had not seen |
| 62 | `npm run gaps` lists the sentences that gave no fact or event | 59 of 146 sentences, mostly greetings and complaints said twice. Reading them showed no missing fact that the ten questions need |
| 63 | A list that fits in one result always comes whole, even if the agent asked for one type. Emails that the graph missed are quoted in the result | Roy asked for fewer needless searches without losing accuracy. In the last check the agent asked for one type at a time, up to 11 searches for Q7 |
| 64 | An `answered` answer that also lists something missing goes back once, with the question if the missing part is what was asked | Q10 was once marked `answered` while it said that the emails give no reason. General: it does not look at the question |
| 65 | What the agent said is missing before it was questioned stays in the answer, by code | In the check of decision 64 it dropped that list 5 of 5 times, and the exercise asks to make missing evidence clear |

## Proposed: confirm at the step shown

| Question | Proposal | Step |
|---|---|---|
| Stack improvements or test each alone? The notes say both | Stack in order, then remove each one once at the end to see its contribution | 1.5 |
| May a tool read the site's public HTML, or must it use the browser? | Ask the facilitator | 1.5 |
| Held-out questions | Written before step 1.5, kept out of this public repo until the final run | 1.1 |
| Graph storage | In-memory Maps saved to JSON | 2.5 |
| Where task 2 lives | `retrieval/`, with its own `package.json` and the same pinned versions | 2.2 |
| Compare the graph with "LLM reads all 56 emails"? | Yes; it is the honest baseline | 2.8 |

## Still open

- Roles and timeline.
- Facilitator: confirm task 2 should be designed for thousands of emails.

## Changes

When a decision changes, add a row here; keep the old decision above.

| Date | Changed from | Changed to | Why |
|---|---|---|---|
| 2026-12-14 | D3 = D1 without an origin | D3 = 1 kg dry calendula from France | Both gave $23.85 from the same suppliers, so D3 could not detect an ignored origin |
| 2026-12-14 | Open: do two equal-price combinations both count? | Closed: the reference script throws on a tie | No ties in the 1,620 combinations checked |
| 2026-12-14 | "The original is untouched" (1) | Its own files are untouched; `evals/` is added (18) | Eve needs it to run the benchmark |
| 2026-12-14 | The form is sent with the question (15) | The form is a second message (20) | First baseline: 15 of 15 runs answered "no offer" without opening the site, and one tool search copied words from the form. Kept in `agent/benchmark/results/original-form-with-question.jsonl`, not used as the baseline |
| 2026-12-14 | Broken runs are never retried (19) | Unchanged for anything the agent causes. One D1 run was set aside and run again | The Mac went to sleep during it (18:29). Row kept in `agent/benchmark/results/original-set-aside.jsonl`; the runner now keeps the Mac awake |
| 2026-12-14 | Improvement a removes unneeded tools and skills | It loads them on demand (24) | Your choice. Cost: the search tools are sent every step, and the agent may still search for tools it does not need; watch this in the traces |
| 2026-12-14 | `browser__open` is always sent (24) | It is loaded on demand too | Reading by address does not need an open tab; opening is only needed for pages that require JavaScript |
| 2026-12-15 | Improvement f is a step limit | It is a token limit (29) | Eve supports it directly, and tokens are what we want to cap |
