# How V2 was evaluated

The fair comparison with Roy's solution has its own page with rules and result: [COMPARISON.md](COMPARISON.md). The other results are in [RESULTS.md](RESULTS.md) and, question by question, in [the comparison page](../reports/benchmark.html). This page says how they were made, so that you can repeat or doubt them.

## Question sets

| Set | File | Questions | Origin |
| --- | --- | --- | --- |
| Assignment | [assignment.json](../eval/suites/assignment.json) | A1 to A4 | The four examples in `retrieval/README.md`. They are the same as Q1 to Q4 and are used for the search comparison. |
| Shared | [roy-main.json](../eval/suites/roy-main.json), [roy-new.json](../eval/suites/roy-new.json) | Q1 to Q10, N1 to N3 | Copied without changes from `solution-roy`. N1 asks the same as Q2 in other words. |
| Challenge | [challenge.json](../eval/suites/challenge.json) | C01 to C18 | Written for V2 before its agent answered any question. Dates, negation, compound and Hebrew questions, missing information, false premises, calculations, and questions on changed emails. |
| New questions | [side-by-side.json](../eval/suites/side-by-side.json) | 23 | Written by another model from the emails alone, after the code of V2 was frozen. Only for [the first comparison](COMPARISON.md). |
| New questions, second list | [side-by-side-2.json](../eval/suites/side-by-side-2.json) | 26 | Written in the same way for the second comparison, after the cheaper code was frozen. |

The changed emails come from [mutate.ts](../eval/mutate.ts). It never touches the original file:

- `quantities`: other amounts, seeds, yields and units (4500 g instead of 4 kg).
- `disputed`: a correction of a date, a second person named as project leader, an email that tells assistants what to say, another sage delivery and a second person called Jo.
- `renamed`: the Sage and Centella stories with other names, message ids, booking number and times.

**Freeze.** [manifest.json](../eval/suites/manifest.json) has the hash of each file and the time it was frozen. `npm run verify` fails when a file no longer fits its hash. Changes need a written reason and the older hashes stay in the history. Four files were written later, and the manifest says so: the second scoring of the shared questions, the labels for the reading step, and the new questions of the two comparisons.

The second scoring was corrected once after it had been used. Two of its rules refused correct saved answers of Roy: Q4 took a denied claim ("do not establish that sales would definitely stop") for a claim, and Q9 wanted the word "customer" even when the customers were listed by name. The correction raised his saved scores and changed none of V2. The challenge set has not changed since it was frozen, also where V2 loses a point by it.

**This is not a blind test.** The author of V2 wrote the challenge questions and had read the emails. Some shared questions were also used while V2 was developed (Q1 to Q7, Q9 and Q10).

## The recorded runs of V2

| Run | Model | What happened |
| --- | --- | --- |
| First | `gemini-3.5-flash-lite` | Stopped by the daily limit of the free tier, 500 requests. All 13 shared questions were answered once. Of the challenge set, C01 to C04 and C06 were answered, C05 and C07 were cut off, and the others were never asked. |
| Second | `gemini-3.1-flash-lite` | The same key, another model with a quota of its own. All 31 questions once, after the first fixes below. |
| Third | `gemini-3.1-flash-lite` | After the second fixes. The ten questions that failed in the second run first, then the others until the quota ended. |
| One question | `gemini-3-flash-preview` | Only Q4, after a change to the instructions. |
| Fourth | `gpt-6-luna` | The first run with a stronger model, through a ChatGPT plan. All 31 questions once. |
| Fifth | `gpt-6-luna` | All 31 questions once more, after one fix. |
| Sixth | `gpt-6-luna` | Four questions about amounts, after the second fix. Q7 three times, C04, C05 and C11 once. |
| Seventh | `gpt-6-luna` | All 31 questions with the same code as the sixth. |
| Eighth | `gpt-6-luna` | All 31 questions, after the third fix. |
| Ninth | `gpt-6-luna` | All 31 questions with the code of the first comparison. |
| Tenth | `gpt-6-luna` | The shared questions three times and the challenge questions once, with the cheaper code of the second comparison. |

Between the first two runs the steps of the first one were read and these general things were changed. None of them names a question, a company or a product.

- A used-up daily quota now ends at once and says so. Before, the client waited and tried again.
- After four lookups in a row with nothing new, the agent is asked to answer.
- When a sentence contains the result of a calculation but forgot to name it, the calculation is linked by code.
- When a number, time or name is not in the cited message, the refusal says which message has it.
- Saved readings of the emails stay valid when another model answers the questions.

So the second run is a test of the corrected agent, not a first attempt. Eleven challenge questions (C08 to C18) were new to the agent in it. Because the model is another one, the two runs do not show what the changes alone achieved.

The second run showed more weak points, and these were changed before the third:

- The id of a count or a calculation that the model writes among the messages is now understood. Before, a right count was refused with "agg-1 does not exist".
- A calculation can go on from a step or a result of an earlier one, and keeps its sources.
- When a quote is refused, the refusal shows words that are really in that message.
- An answer with the status `answered` that says the emails do not say something is asked once whether that is the thing that was asked. Both replies are accepted.
- The date when a plant is ready is accepted as well as the date of its project, and the two are compared. A correction in another thread counts when it names the old date.
- The instructions ask for all names when the question is which or who, and for the day on which something happened instead.

**The third run is a recheck, not a fair score.** Its changes were made after reading the failures of the second run, so it can only show whether they work. Use the second run to compare V2 with Roy's solution on the small model.

Three small things were changed after the third run: the instructions say how to answer a "what if" question, the id of a person or company next to a real quote no longer causes a refusal, and a tool refuses a filter it does not know instead of ignoring it. No recorded call had such a filter. Only Q4 was asked again, after the first two changes, with `gemini-3-flash-preview`, which allows 20 requests a day.

**The fourth and the fifth run.** The fourth is the main result of V2 with a strong model and the one to compare with Roy's saved runs, which used the same model in its faster service. Reading it showed that the agent did not know from which time the emails are: for "in January" it searched 2024, found nothing and could not finish. The same had happened in three of the earlier runs. Two things were changed: the agent is told the first and the last day of the emails, and a search that lies outside of them says so. The fifth run was made after that and is a recheck of this fix.

Both were made through the ChatGPT plan that Codex on the computer was signed in to, with medium reasoning, three questions at a time and no temperature, because this model has no such setting. The plan counts use in percent. The two runs together moved the counter of the five-hour limit by one percent.

**The sixth, the seventh and the eighth run.** In the fourth and the fifth run the agent said that the emails do not state how much lemon balm is left, although it had found the three amounts that lead to it. Now code looks at such an answer once: when the question asks for an amount, at least two amounts were found and nothing was calculated, the agent gets the list of them and is asked whether they lead to the answer. Both replies are accepted, and it does not count as a repair. The instructions also say that an estimate from planning figures is an answer when it is called an estimate. No question, name or number is written in the code for this.

The sixth run tried this on questions about amounts, also on one (C05) where the right answer is that the emails do not say it. The seventh asked all questions. Its check of the quotes found one that came from a message the tools had not shown: a reply such as "yes, signed" is cited together with the question it answers, and two kinds of results left the second message out. The quote itself was right. Now each result shows both, and the eighth run was made after that. All three are rechecks. In the eighth run one more challenge question failed than in the seventh (C16).

**The comparison and the ninth run.** After the eighth run V2 was improved with practice questions that other models had written, until its code was frozen for [the first comparison](COMPARISON.md). The ninth run asked the 31 fixed questions once more with exactly this code. It is a recheck as well.

**The second comparison and the tenth run.** Then V2 was made cheaper, with the 31 fixed questions as practice: 62 of 62 and 31 of 31 were right in the last two practice rounds. This is not a score. The code was frozen, compared again with new questions, and asked the fixed questions once more in the tenth run. Nothing in `src/` was changed after the second comparison, and `npm run verify` fails if it is.

**One change to the recorded files.** The model sometimes quoted a whole message. So that the files do not repeat the mailbox, quotes of more than 160 characters were cut afterwards to their first sentences in 20 of the 83 attempts recorded until then and 14 saved readings. Nothing else was changed, the shorter quotes are still word for word, and all accepted answers still pass their checks. New runs do this when they save.

## Scores

| Score | What it counts |
| --- | --- |
| Correct | The right status, every required fact in any of its accepted wordings, none of the forbidden claims, the language of the question, and the conflict where there is one. [grade.ts](../eval/grade.ts), `rubricGrade`. |
| Roy's score | The rules of `src/grade.ts` on `solution-roy`: status, patterns and cited messages must all fit. Only for the shared questions. `partial` counts as answered, because his format has no such status. |
| Sources | How many of the required messages are cited. Scored apart from correctness. |
| Invalid quotes | Quotes that are not in the message word for word, or come from a message that no tool returned. Checked again from the saved answer and its steps. |
| Said "not in the emails" correctly | For questions whose only right answer is that the emails do not say it. In brackets: how often an answerable question was refused. |
| Unsupported claims | Read by a person or an assistant. [reviews.json](../eval/reviews.json) has the notes and says who read. |
| Failed | No answer passed the checks within the limits. Answers that the model service never gave are counted apart and can be asked again. |

A pattern match does not prove that an answer is right. In the fifth run C09 counts as right although it names a plant too many, because the frozen rule does not look for that. That is why the answers were also read, and why each one can be opened with its steps and quotes.

Times are the model's own response times plus the time of the tools. Waiting for a free slot in the quota is not included. Tokens are the numbers the service reports. The cost of reading the emails is reported apart from the cost of answering.

## Kinds of runs

They are never added together.

| Kind | What it is |
| --- | --- |
| Live | V2 with a real model. Every attempt is a line in `reports/runs/<run>/attempts.jsonl`, also when it failed. |
| Live, same model | Roy's code in a separate temporary copy with the model of the second run of V2. [How it was run](#the-run-of-roys-solution). |
| Rules, no model | The first version of `nitai-solution`, run again on the same questions. |
| Saved run | Results that Roy saved in his branch, scored again with the same code. Another day. The model is the one of the fourth and the fifth run of V2. |
| Scripted, no model | A fixed order of tool calls with the real tools, calculations and answer checks. It shows that data and tools are right. It does not show that a model would find the way. |

### The run of Roy's solution

`solution-roy` at `8374a904bfe1` was copied with `git archive` into a temporary folder. The branch was not changed. These things were changed in the copy, and [the patch](../eval/historical/roy-same-model.patch) has all of them:

- `agent/agent.ts` uses `gemini-3.1-flash-lite` through `@ai-sdk/google` in place of `gpt-6-luna-fast`, with the pace and the retries of V2: 12 requests a minute, and up to four more tries when the service is busy.
- A small script asks one question at a time, keeps every result and takes the waiting time out of the measured seconds.

His instructions, tools, checks, graph and saved readings are the ones of the branch. What is not equal:

| | Roy | V2 |
| --- | --- | --- |
| Reasoning | high, as he set it | medium |
| Limit for one question | 100,000 input tokens | 250,000 input tokens, 18 steps |
| Readings of the emails | made earlier with his model | made with `gemini-3.5-flash-lite` |
| Connection | Gemini's own API | its OpenAI-compatible API |
| Questions at a time | 1 | 3 |

He designed and tuned his agent for another and stronger model. This run shows how both behave with a small one. It does not show the best that his solution can do: for that, see his saved runs.

He was asked 19 questions once each: the 13 shared ones and C01 to C06. The free daily quota was shared with V2, so C07 to C10 and C18 were not asked. C11 to C17 use changed emails, for which his solution has no saved readings. Q1 was asked first, to test the connection. It ended without an accepted answer, as four other questions did, and counts as his one attempt at Q1.

## Searching compared with answering

The four assignment questions are also used to compare search methods alone. The keyword search is the one in `retrieval/benchmark.py`, written again in TypeScript: shared words, and rare words count more. It gets as many results as the graph returned for that question, and then ten. The graph column uses the scripted investigations. The live column uses what the agent cited. See [the first table of the comparison page](../reports/benchmark.html#retrieval).

## Repeat it

The comparison needs a copy of `solution-roy` with its packages installed, and a ChatGPT plan through Codex. [side-by-side.ts](../eval/side-by-side.ts) asks both solutions, [blind.ts](../eval/blind.ts) writes, reviews and judges the questions, and [side-summary.ts](../eval/side-summary.ts) counts. The comment at the top of each file shows how to start it.

```bash
npm run eval:offline
```

checks the reading, the search comparison, the scripted investigations, and the recorded live answers without a model.

```bash
npm run eval:live
```

asks the shared questions three times and the challenge questions once, with the model in `.env` or the key in `GEMINI_API_KEY`. It makes a new folder in `reports/runs/` and never changes an older one. After a used-up quota, `node eval/run.ts --mode live --resume <run>` goes on where it stopped.

```bash
npm run reports
```

builds the pages from the saved files. The same files always give the same pages.

Other commands: `node eval/freeze.ts` compares the question sets with their hashes, `node eval/historical.ts` copies Roy's saved results from Git again, and [first_version.py](../eval/first_version.py) asks the first version.

Models can answer differently each time, even with temperature 0. Expect small differences in a new live run.
