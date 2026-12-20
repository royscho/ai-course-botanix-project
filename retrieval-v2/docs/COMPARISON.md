# V2 and Roy's solution, side by side

## The rules

Written on 19 December 2026, before the changes to V2 that this comparison tests and before any answer in it. They are not changed afterwards.

**What is compared**

- Roy's solution: `solution-roy` at `8374a904bfe1`, copied with `git archive`. Nothing in it is changed: his model `gpt-6-luna-fast`, high reasoning, his graph, readings, tools and checks.
- V2: its code is frozen first. Its model is `gpt-6-luna`, the same model in the normal service.
- Both run on the same day through the same ChatGPT plan, each question in a new conversation, every question three times.

**The questions**

1. The 13 shared questions: Q1 to Q10 and N1 to N3 of `solution-roy`. Both solutions were improved on them.
2. New questions on the same emails. A stronger model writes them from the emails alone, after the code of V2 is frozen. It does not see either solution or any earlier question. Wrong or unclear questions are taken out before the first answer, and the list is frozen. If V2 is changed after its answers to them were read, they are no longer new, and another list is needed.

**What counts as right**

1. For the shared questions: the rules in Roy's own `src/grade.ts`, with his patterns and his required messages. `partial` of V2 counts as answered, because his format has no such status.
2. For the new questions: a judge, which is a stronger model than the one that answers. It gets the question, the expected answer, the emails and one answer in a plain form that is the same for both. It is not told which solution wrote it. A question without an accepted answer counts as wrong. Every answer that the judge finds wrong is read again next to the emails.
3. When the model service is not available, the question is asked again. Nothing else is asked again.

**When V2 is better**

All of these have to hold:

- On the shared questions V2 has at least as many right as Roy's solution.
- On the new questions V2 has more right.
- V2 does not have more answers with a claim that the emails do not support.

Time and tokens are reported, but they do not decide. If one of the three does not hold, V2 is not better, whatever the other numbers say.

## The result

Measured on 20 December 2026. The code of V2 is `3572086b1533a89d`, the hash of the files in `src/`. The questions are in [side-by-side.json](../eval/suites/side-by-side.json). All [answers, verdicts and corrections](../reports/side-by-side) are stored, without the email address that two answers had in them.

| | V2 | Roy |
| --- | --- | --- |
| Shared questions, right | 39 of 39 | 36 of 39 |
| New questions, right | 69 of 69 | 66 of 69 |
| The same by the judge alone | 64 of 69 | 57 of 69 |
| Answers with an unsupported claim | 4 of 108 | 6 of 108 |
| The same by the judge alone | 6 of 108 | 10 of 108 |
| No answer that passed its own checks | 0 | 0 |
| Time for one question, median | 13.2 s | 14.7 s |
| Input tokens for one question, median | 19,822 | 9,288 |
| Of these not from the cache | 11,193 | 2,730 |

| Condition | Holds | By the judge alone |
| --- | --- | --- |
| Shared questions: V2 has at least as many right | yes | yes |
| New questions: V2 has more right | yes | yes |
| V2 does not have more answers with an unsupported claim | yes | yes |

**V2 is better by these rules.**

"By the judge alone" is the count before its wrong answers were read again.

### How to read it

- **V2 wins by the rules, but the lead is small.** After rereading, the lead on the new questions is one question, B03, in all three tries. Greenflint said that it had to change its purchasing plans for the third time. The question asks how the shortage affected it, and Roy's solution left that out each time.
- **The lead on the shared questions is three answers.** N1 once says that the emails do not explain the missed pickup, although they do. N1 another time leaves out that the box was ready by 1:30. Q7 once has the right amount, but does not cite where the 600 seeds come from.
- **Unsupported claims are about as rare in both.** 4 and 6 of 108 is too close to call one of them more careful.
- **Most new questions are not about new facts.** There are only 56 emails. 20 of the 23 questions are about facts that a practice question had also been about, and V2 was improved on the practice questions. Roy's solution never was. Only B03, B04 and B14 are about something else.
- **Both solutions were improved on the shared questions.**
- **The author of V2 ran the comparison and did the rereading.** The rules were written first, the questions, their review and the verdicts come from other models, and no answer was asked for again. It is still not an independent test.
- **V2 uses more of the model.** It sends about twice as many tokens for a question, and about four times as many that are not in the cache.

### What rereading changed

The same reading was used for both solutions. Each change has its reason in `corrections.jsonl`.

| What the judge said | Roy | V2 | After rereading |
| --- | --- | --- | --- |
| Wrong: B02 and B05 name the company, but not the person who wrote | 4 | 2 | Right. The questions ask which customer. |
| Wrong: B25 has the day of arrival, but not "in the morning" | 3 | 3 | Right. The question asks when, and the day is there. |
| Wrong: B08 says that two bags of sage differ, but not how | 2 | 0 | Right. The question asks which complaints are of which kind. |
| Wrong: B03 leaves out what the shortage did to Greenflint | 3 | 0 | Still wrong. This is what the question asks. |
| Unsupported: an address in Q1 | 2 | 0 | Supported. It is in the emails, but the judge was shown names instead. |
| Unsupported: the gender of a Hebrew verb in B10 | 2 | 1 | Not a claim. All six answers have one, and so does the expected answer. |
| Unsupported: that Diego relied on the board | 0 | 1 | Supported. Four of Roy's answers say it too, and the judge did not list them. |

The other unsupported claims were left as the judge found them. If B03 were counted as right as well, both would have 69 of 69, and V2 would not be better by these rules.

### What happened on the way

- Before this, V2 was tried on three practice lists, written in the same way, and changed after its mistakes. These answers are not a result and are not in the numbers.
- Three lists of new questions were written and thrown away unread, because V2 was still changed after they were written. This is the fourth. Of its 28 questions, the reviewer did not call five good (B18, B19, B22, B26, B27). All five were taken out before the first answer, also those whose expected answer is right.
- The judge could not start at first, because a path had a space in it. Later the plan's limit was reached after 197 of 216 verdicts, and the other 19 were made when it was open again.
