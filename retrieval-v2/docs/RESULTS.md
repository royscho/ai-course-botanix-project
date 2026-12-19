# Results

Measured on 19 December 2026 with the 56 emails of `retrieval/data/emails.json`. [How it was done](EVALUATION.md). [All answers, with their steps and quotes](../reports/index.html).

## In short

- **V2 is not shown to be better than Roy's solution.** With the same small model, V2 had 13 of 19 questions right and Roy's solution 10 of 19. On the 13 shared questions alone Roy's was ahead, 8 to 7. Each question was asked once, so a difference of a few answers can be chance.
- **Roy's saved runs are better than anything measured here with the small model**: 28 to 30 of 30. They used a stronger model that V2 was never tried with.
- **V2 depends on its model.** With `gemini-3.5-flash-lite` it had all 13 shared questions right, with `gemini-3.1-flash-lite` 7 of 13.
- **No false quote got through.** All 478 quotes in the recorded answers are in the messages, word for word, and come from messages that the agent had really opened or found.
- **V2 is clearly better than the first version** on open questions: the rules of V1 had 4 of 13 and 1 of 11 right. V1 was built for another task, choosing one of its rules for a question.

## Correct answers

| System and model | Shared questions | Challenge questions | Required sources cited |
| --- | --- | --- | --- |
| V2, `gemini-3.5-flash-lite`, first run, stopped by the quota | 13/13 | 4/5 | 82/82 |
| **V2, `gemini-3.1-flash-lite`, second run** | **7/13** | **14/18** | **101/117** |
| **Roy, `gemini-3.1-flash-lite`** | **8/13** | **2/6** | **64/82** |
| Nitai V1, rules | 4/13 | 1/11 | 23/98 |
| Roy, saved runs, `gpt-6-luna-fast` | 28/30, 30/30, 30/30, 29/30, 30/30 and 9/9 | not asked | 824/825 |
| Roy, saved run with all emails in the prompt | 25/30 | not asked | 144/159 |

The two bold rows can be compared with each other. The others used another model, another day or fewer questions. The saved runs ask ten questions three times, and N1 to N3 three times in the run with nine answers.

## The same model for both

Only the 19 questions that both were asked:

| | V2 | Roy |
| --- | --- | --- |
| Shared questions correct | 7/13 | **8/13** |
| Challenge questions C01 to C06 correct | **6/6** | 2/6 |
| Required sources cited | 68/82 | 64/82 |
| No accepted answer | **0/19** | 5/19 |
| Claims without support, found by reading | 2 in 19 answers | 3 in 14 answers |
| Median time, shared questions | 8.6 s | 11.7 s |
| 95% of the shared questions within | 28.8 s | 77.3 s |
| Median input tokens, shared questions | 32,099 | **26,224** |

- Right only in Roy's solution: Q3, Q7, Q9.
- Right only in V2: Q1, N1, C02, C04, C05, C06.
- Wrong in both: Q2, Q10, N3.

Read this with care:

- The challenge questions were written by the author of V2. This favours V2.
- V2 had been corrected after its first run, in which it was asked 18 of these 19 questions. Roy's agent was never adapted to this model. This favours V2 too.
- Roy's agent was set to high reasoning and 100,000 tokens, V2 to medium reasoning and 250,000 tokens.
- His five answers without a result ended because the small model did not repeat message ids exactly as his checks want them. One of them, Q1, was the test of the connection.

## Where Roy's solution is better

- **Which and who.** To "If Michael leaves, which contacts are affected?" his agent listed 15 customers, the supplier and the courier. V2 named five customers and forgot the supplier and the courier.
- **Giving the number.** To "What do customers complain about most?" his agent said 11. V2 said late deliveries, cited all eleven messages and left out the number.
- **Not giving up.** V2 had calculated that 6 kg are produced and 4 kg are ordered, and still said that the emails do not state what is left.
- **Tokens.** His saved runs needed about 7,000 to 9,000 input tokens for an answer. V2 needs about 14,000 to 40,000.
- **Proven stability.** He asked each question three times in several runs. The live answers of V2 were not repeated.

## Where V2 went wrong

The wrong answers of the second run, and what happened when they were asked again after general changes. The changes were made after reading these failures, so the last column shows whether they work and is **not a score**.

| Question | What was wrong | Third run |
| --- | --- | --- |
| Q2 Why was the sage late? | Did not say who agreed to the new time, or that it arrived on Wednesday | wrong again |
| Q3 Most common complaint | Number 11 missing | right |
| Q7 Lemon balm left | Refused to answer although it had the numbers | right |
| Q9 Contacts of Michael | Supplier, courier and most customers missing | no answer, the model timed out |
| Q10 Cause of the late peppermint | Said correctly that no cause is given, but with the status `answered` | right |
| N3 Bed number | The same | right |
| C10 More than one complaint? | No answer passed the checks | right |
| C12 Corrected date | Gave the old date | right |
| C15 Sage again, with misleading emails | Did not say that it arrived on Wednesday | wrong, now without the time 1:30 |
| C16 Late thyme | Did not say that it arrived on Wednesday | right |

In the third run Q1, Q5, Q6 and Q8 were right again. Q4, which had been right before, was wrong: the agent said that no email reports the loss of the supplier. The instructions for "what if" questions were made clearer after that. Q4 was then asked once with a third model, `gemini-3-flash-preview`, and was right. It was not asked again with the model that had failed.

In the first run, C04 was counted as wrong. The answer (50 seeds, or 0.5 kg, left over) is right, but it does not name the harvest of 4.5 kg that the frozen rule asks for. The rule was not changed.

## Claims without support

Every accepted live answer was read next to the emails: 63 of V2 and 14 of Roy's solution. The reader was the assistant that wrote V2, so this is not an independent review. [All notes](../eval/reviews.json).

V2 had 6 such claims in 63 answers. All are side remarks, such as calling somebody "the manager" or "warehouse staff" when no email says so. The automatic checks cannot find these, because the sentence has a real quote next to it.

## Finding the right emails

For the four questions of the assignment, how many of the required messages each search returns:

| Question | Graph, scripted steps | Keywords, same number of results | Keywords, first ten |
| --- | --- | --- | --- |
| Who leads the Centella project? | 1/1 | 1/1 | 1/1 |
| Why was the Sage delivery late? | 7/7 | 3/7 | 4/7 |
| What do customers complain about most? | 11/11 | 1/11 | 1/11 |
| What if we lose Selssen? | 3/3 | 2/3 | 2/3 |

The graph wins where the answer is spread over several threads or has to be counted. For a simple question, keyword search is as good. The steps on the graph were chosen by the author, so this shows what the graph can return, not what a model will find.

## Checks without a model

| Check | Result |
| --- | --- |
| Messages read | 56 of 56, in 42 of 42 threads |
| What was kept | 19 claims and 48 events. One item was refused because it did not fit its quote. |
| Facts labelled by hand that were found | 57 of 59. Missing: that Selssen supplies Botanix in MSG-002, and an offer to help in MSG-064. The labels were also used to improve the reading. |
| Scripted investigations | 9 of 9 |
| Recorded live answers checked again with the code of today | 63 of 63 pass |

Reading all emails took 66,438 input and 35,076 output tokens and two minutes, once. It is saved, so questions do not pay for it again.

## Two examples

**Right.** "If Selssen delivered only 450 lemon balm seeds a month, could we still fill Buyfon's standing order, and how much would be left over?"

> Yes. 450 seeds would produce approximately 4.5 kg, leaving 0.5 kg over.

The answer has the calculation `450 seeds × 0.01 kg/seed = 4.5 kg`, then `4.5 kg - 4 kg = 0.5 kg`, the messages MSG-018 and MSG-031 for the yield and the order, and says that 450 is a number from the question. [Open it](../reports/investigation.html#20261219-1449-gemini-3.1-flash-lite-all%2Fchallenge%2FC04%2F1).

**Wrong.** "When will Shannel's Centella be ready?", with an added email that corrects the date to 27 April.

> Shannel's Centella is scheduled to be ready on April 20, 2020.

The quote is real and the answer is still wrong, because a later message corrects it. The graph did not connect the two dates: one belonged to the project and the other to the plant. They are compared now. [Open it](../reports/investigation.html#20261219-1449-gemini-3.1-flash-lite-all%2Fchallenge%2FC12%2F1).

## What is not known

- How V2 does with a strong model, and how Roy's solution and V2 compare there.
- How much the answers vary. No question was answered twice by V2 with the same model and the same code.
- How the final code scores as a whole. It has the changes described above, and no full live run was made with it, because the daily quota was used up.
- How Roy's solution does on C07 to C18.
- How any of it behaves with thousands of emails, or with emails written by real people.

## Next steps

1. Run `npm run eval:live` on a day with a fresh quota: all shared questions three times, all challenge questions once, with the code as it is.
2. Run both solutions with one stronger model.
3. Let somebody else write questions, without looking at the code.
4. Shorten what the tools return. Most tokens of V2 are tool results that are sent again at each step.

## The commands that made these numbers

```bash
node eval/run.ts --mode live --suite all --repeats 3
```

```bash
node eval/run.ts --mode live --suite all --repeats 1
```

```bash
node eval/run.ts --mode live --suite all --repeats 1 --only Q2,Q3,Q7,Q9,Q10,N3,C10,C12,C15,C16
```

They need `RETRIEVAL_LIVE=1` and a key. The first used the default model, the others `RETRIEVAL_MODEL=gemini-3.1-flash-lite`. The third was continued with `--resume` for the remaining questions. Everything else needs no model:

```bash
npm run eval:offline
```

```bash
npm run reports
```
