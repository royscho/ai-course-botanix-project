# Results

Measured on 19 and 20 December 2026 with the 56 emails of `retrieval/data/emails.json`. [How it was done](EVALUATION.md). [All answers, with their steps and quotes](../reports/index.html).

## In short

- **The V2 of today is about as good as Roy's solution, and not better by the rules that were written first.** Both were asked on the same day with the same model, every question three times. V2 had 39 of 39 shared questions right and his solution 38, but on 26 new questions it was 75 against 76 of 78. [The comparison and its limits](COMPARISON.md).
- **What it costs is mixed.** In the median V2 reads 9,399 input tokens for a question and Roy's solution 8,897. Of these, 1,015 and 2,582 are not from the cache. A few hard questions take V2 many steps, so its mean is higher: 19,164 against 12,079. It is faster, 9.7 against 14.6 seconds.
- **An earlier V2 won narrowly, but was expensive.** In the first comparison it had 69 against 66 of 69 new questions right, with about twice the input tokens. After that it was made cheaper.
- **The first V2 was not better.** With the same model it had 11 of 13 shared questions right the first time, and 10, 12 and 12 after fixes. His saved runs have 28 to 30 of 30, and 9 of 9.
- **With a small model there is no clear winner.** V2 had 13 of 19 questions right and Roy's solution 10 of 19, but on the 13 shared ones his was ahead, 8 to 7.
- **A stronger model helps V2 most on the challenge questions**: 15 of 18 the first time and 18, 18, 17 and 15 after fixes, against 14 with the small model. In one answer that counts as right the reader found a wrong plant that the scoring rule does not look for.
- **Amounts that nobody wrote down are now worked out.** The question how much lemon balm is left was wrong in both runs before the change and right all six times after it.
- **The answers vary.** 22 of the 31 questions were right in all six full runs with `gpt-6-luna`. The other nine were counted as wrong at least once.
- **No false quote got through.** All 2,675 quotes in the recorded answers are in the messages, word for word. One of them, cited twice in the seventh run, came from a message that the code had added without showing it to the model. This is fixed. Twice the checks refused every answer to the same question, Q9, and it ended without a result.
- **V2 is clearly better than the first version** on open questions: the rules of V1 had 4 of 13 and 1 of 11 right. V1 was built for another task, choosing one of its rules for a question.

## Correct answers

| System and model | Shared questions | Challenge questions | Required sources cited |
| --- | --- | --- | --- |
| **V2, `gpt-6-luna`, fourth run** | **11/13** | **15/18** | **104/117** |
| V2, `gpt-6-luna`, fifth run, after a fix | 10/13 | 18/18 | 97/117 |
| V2, `gpt-6-luna`, seventh run, after a second fix | 12/13 | 18/18 | 106/117 |
| V2, `gpt-6-luna`, eighth run, after a third fix | 12/13 | 17/18 | 97/117 |
| V2, `gpt-6-luna`, ninth run, code of the first comparison | 13/13 | 15/18 | 117/117 |
| V2, `gpt-6-luna`, tenth run, the cheaper code of today | 39/39 | 18/18 | 243/243 |
| **Roy, saved runs, `gpt-6-luna-fast`** | **28/30, 30/30, 30/30, 29/30, 30/30 and 9/9** | not asked | **824/825** |
| V2, `gemini-3.1-flash-lite`, second run | 7/13 | 14/18 | 101/117 |
| Roy, `gemini-3.1-flash-lite` | 8/13 | 2/6 | 64/82 |
| V2, `gemini-3.5-flash-lite`, first run, stopped by the quota | 13/13 | 4/5 | 82/82 |
| Nitai V1, rules | 4/13 | 1/11 | 23/98 |
| Roy, saved run with all emails in the prompt | 25/30 | not asked | 144/159 |

Rows with the same model can be compared with each other, the others cannot. The saved runs ask ten questions three times, and N1 to N3 three times in the run with nine answers. The tenth run asks the shared questions three times. V2 had practised all 31 questions before it, so it is a recheck and not a score.

## The strong model for both, before the comparison

These are the runs of 19 December. The two fair comparisons came later and are in [COMPARISON.md](COMPARISON.md).

`gpt-6-luna-fast` is `gpt-6-luna` with faster service. On the ten questions of Roy's saved runs V2 had 9 right in the fourth run and 9 in the eighth, and on N1 to N3 two and then three.

| Shared questions | V2, fourth run | V2, eighth run | Roy, five saved runs |
| --- | --- | --- | --- |
| Correct | 11/13 | 12/13 | **28 to 30 of 30** |
| Required sources cited | 56/63 | 46/63 | **158 or 159 of 159** |
| No accepted answer | 1 | 1 | **0** |
| Median time | **13.9 s** | **15.4 s** | 17.1 to 21.5 s |
| Median input tokens | 15,433 | 18,377 | **6,608 to 9,292** |

What is not equal: his agent was set to high reasoning, V2 to medium. His emails were read with his model, those of V2 with `gemini-3.5-flash-lite`. His runs are from another day. The times are from two different services, so they say little.

The fourth run is the first one of V2 with this model. The code had been improved after reading earlier answers to the same questions, which favours V2. This holds even more for the eighth run.

## The small model for both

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

- **Always an answer.** In the second comparison every one of his 117 answers passed his checks. In V2 two did not, both to the question B18.
- **Even use of the model.** His most expensive question took 48,038 input tokens, the one of V2 236,430. In the mean he needs about a third less.
- **Proven stability.** He asked ten questions three times in each of five runs, and missed at most two of 30 answers. The V2 of today has asked the shared questions three times in two runs, 78 answers, all right, but after practising them.
- **A direct answer about Michael's contacts.** "If Michael leaves, which contacts are affected?" Both list the right people now. V2 adds that the emails do not show who depends on him. This is true, but it is less of an answer.

## Where V2 is better

- **Less new text for the model.** In the second comparison it needs 61% fewer tokens that are not in the cache in the median, and 19% fewer in the mean.
- **Time.** 9.7 against 14.6 seconds in the median.
- **Conditions and amounts.** It works them out with a calculator that names the source of each number.

## Where V2 went wrong

### With `gpt-6-luna`

| Question | Fourth run | Fifth run | Seventh run | Eighth run |
| --- | --- | --- | --- | --- |
| Q7 Lemon balm left | Said that the emails do not state it, instead of working it out | the same | right | right |
| N2 Late deliveries in January | Searched January 2024. The emails are from 2020, so it found nothing, and no answer passed the checks. | right | right | right |
| C09 Plants with both problems, in Hebrew | Left out peppermint and chamomile, although the tool had listed them | counted as right, but also names basil, which is wrong | right | right |
| C11 Lemon balm left, with other amounts | Like Q7 | right | right | right |
| C16 Late thyme | Did not say that it arrived on Wednesday | right | right | Said that no reason is given. It had read a message with the booking number and did not look for the others. |
| Q2 Why was the sage late? | right | Did not say who agreed to the new time | right | right |
| Q9 Contacts of Michael | right | No answer. The model kept giving quotes that are not in the messages, and the checks refused them. | Said that the emails do not tell who would be affected | No answer, as in the fifth run |

Three things were changed after reading these answers, so **only the fourth run is a score, and the later ones are rechecks**.

1. **The time of the emails, before the fifth run.** Nobody had told the agent from which time the emails are, and a search in a wrong year returned nothing without a word. The same had happened in three earlier runs. Now the agent is told the first and the last day, and a search outside of them says so.
2. **Working out amounts, before the sixth run.** For Q7 the tools had returned the seeds, the yield and the order, and the model still said that the amount is not written. Now an agent that wants to say so, although the question asks for an amount and it has found several, is shown them once and asked whether they lead to the answer. It may say no. Q7 was then right six times out of six and C11 four out of four. C05 asks for a price that no email gives, and it was still answered with "not in the emails" four times out of four.
3. **Showing every source, before the eighth run.** Some short replies can only be understood with the message they answer, and the code cites both. Some results did not show the second one. Now every result does, and a test goes through the whole graph to make sure.

Much more was changed before the first comparison and the ninth run, after practice questions had shown weak points, and before the second comparison and the tenth run to make V2 cheaper. [ARCHITECTURE.md](ARCHITECTURE.md) describes the code of today. In the ninth run three challenge questions did not pass:

| Question | What happened |
| --- | --- |
| C02 February complaints that are not about late deliveries | All eight are right. It also names the four late deliveries and says that they are the others, and the frozen rule forbids these names. |
| C09 Plants with both problems, in Hebrew | All five plants are right, but the rule does not know this Hebrew spelling of holy basil. It also gives a wrong day for the lemon balm, which the rule does not see. |
| C15 Sage again, with misleading emails | The right reason, but with the status `partial`, because the emails do not say what happened after the van had left. |

The rules were not changed, so all three count as wrong. In the tenth run nothing was counted as wrong.

### With `gemini-3.1-flash-lite`

The wrong answers of the second run, and what happened when they were asked again after general changes. The last column shows whether the changes work and is **not a score** either.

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

Every accepted live answer of the first nine runs was read next to the emails: 221 of V2 and 14 of Roy's solution with the small model. The reader was the assistant that wrote V2, so this is not an independent review. [All notes](../eval/reviews.json). The answers of the tenth run were not read in this way. Those of the comparisons are not in these numbers either. Another model looked for such claims in them.

V2 had 22 such claims in 221 answers, four of them in the 31 answers of the ninth run. Most are side remarks, such as calling somebody "the manager" when no email says so, or "not packed until 1:30" where the email says "by 1:30". One changes the answer: the plant too many in C09 in the fifth run. The automatic checks of these runs could not find them, because the sentence has a real quote next to it. Since then one kind is refused: a time that is made stronger than in the email.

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
| Recorded live answers checked again with the code of today | 260 of 278 pass. The other 18 say "until 1:30" or "only by 1:30" where the email says "by 1:30". A check refuses that now, and none of them fails for another reason. |

Reading all emails took 66,438 input and 35,076 output tokens and two minutes, once. It is saved, so questions do not pay for it again.

## Two examples

**Right.** "If Selssen delivered only 450 lemon balm seeds a month, could we still fill Buyfon's standing order, and how much would be left over?"

> Yes. 450 seeds would produce approximately 4.5 kg, leaving 0.5 kg over.

The answer has the calculation `450 seeds × 0.01 kg/seed = 4.5 kg`, then `4.5 kg - 4 kg = 0.5 kg`, the messages MSG-018 and MSG-031 for the yield and the order, and says that 450 is a number from the question. [Open it](../reports/investigation.html#20261219-1449-gemini-3.1-flash-lite-all%2Fchallenge%2FC04%2F1).

**Wrong.** "When will Shannel's Centella be ready?", with an added email that corrects the date to 27 April.

> Shannel's Centella is scheduled to be ready on April 20, 2020.

The quote is real and the answer is still wrong, because a later message corrects it. The graph did not connect the two dates: one belonged to the project and the other to the plant. They are compared now. [Open it](../reports/investigation.html#20261219-1449-gemini-3.1-flash-lite-all%2Fchallenge%2FC12%2F1).

## What is not known

- How both would do with other emails. There are only 56, so new questions can be about facts that V2 had practised.
- How an independent person would judge the answers. Two other models wrote and judged the questions, but the author of V2 ran the comparisons.
- How much the answers vary. The comparisons have three answers to each question, the challenge questions were asked once in each run.
- How Roy's solution does on C07 to C18, and on any challenge question with the strong model.
- How any of it behaves with thousands of emails, or with emails written by real people.

## Next steps

1. Let a person who knows neither solution write questions and judge the answers.
2. Ask both about another mailbox, so that no fact is known.
3. Stop earlier when the checks refuse an answer again and again, as in B18. This needs new questions afterwards, because these have been read.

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

They need `RETRIEVAL_LIVE=1` and a model. The first used the default model. The second made the second run with `RETRIEVAL_MODEL=gemini-3.1-flash-lite`, and the fourth, fifth, seventh, eighth and ninth with `RETRIEVAL_LOGIN=codex` and `RETRIEVAL_MODEL=gpt-6-luna`. The tenth used the first command with these settings. The sixth used `--repeats 3 --only Q7,C11,C04,C05` with the same settings; only Q7 is repeated, because challenge questions are asked once. The third command made the third run and was continued with `--resume` for the remaining questions. Everything else needs no model:

```bash
npm run eval:offline
```

```bash
npm run reports
```
