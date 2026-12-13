# 06. Reliability: mistakes, safety and accuracy

**Principle:** the AI interprets, code checks, and the system says "I don't know" when a check fails.

No AI system is 100% safe from mistakes. Our goal is to prevent the ones we can, detect the rest, and report honestly how often they happen.

## Where things can go wrong

### Supplier agent

| Problem | Protection | Test |
|---|---|---|
| Mixes up $/100 g, $/500 g and $/kg | Unit is a required field; code converts | Suppliers with different units |
| Orders more than the stock | Code checks the final quote against the offers | Order larger than the cheapest supplier's stock |
| Wrong form or origin | Code checks each chosen offer against the request | Dry/raw and origin cases |
| Wrong discount or total | Calculation in code, in whole cents | 100 g, 500 g, 600 g and full stock |
| Not the cheapest split | Compare with a search of all splits | Many generated orders |
| Impossible request | Return "not enough stock" and what is available | Order above total stock |
| Unclear request | Ask, or state the assumption | No form or no amount given |
| Page changed or didn't load | Validate offers; **an error never means "no offers"** | Broken page, missing price, timeout |
| Loops and wastes tokens | Limit steps and tokens | Token check in every test |
| Old feature breaks | Keep `read_table` tests | A few harvest questions |

### Email system

| Problem | Protection | Test |
|---|---|---|
| Invented fact | Exact quote must exist in the cited email | Give it a fake quote; it must be rejected |
| Real quote, wrong conclusion | Evidence labelled by people; optional second model | Evidence precision |
| Two people or orders merged, or one split | Stable IDs: email address, booking number | Similar names, same plant in different orders |
| Misses a linked thread | Check that the needed evidence types were found | Questions that span threads |
| Miscounts | Count in code over all emails, once per complaint | Compare with a hand count |
| Treats a plan as a fact | Store planned and actual separately | Promised date against arrival date |
| Hides a conflict | `conflicts` field in the answer | Add two emails that disagree |
| Fills a gap | `missing` field in the answer | Unanswerable questions |
| Wrong time order | Keep time zones; the data changes from +01:00 to +02:00 | Events around late March |

## Schemas at every boundary

Use one validation library: **zod** in TypeScript or **Pydantic** in Python. The agent repo already uses zod.

| Object | Main fields |
|---|---|
| Request | plant, form, origin, grams |
| Offer | supplier, price in cents, unit in grams, stock in grams, form, origin |
| Quote | lines (supplier, grams, cents), total grams, total cents |
| Email | message ID, thread ID, reply-to, date, sender, recipients, body |
| Entity | stable ID, type from the allowed list, name |
| Relation | from, type, to, message ID, exact quote, date |
| Answer | answer, claims (text, message IDs, quotes, stated or concluded), steps, conflicts, missing |

**Validate twice**

1. **Shape:** are all fields present, with the right types? The schema does this.
2. **Meaning:** does it make sense? Our code does this:
   - Quote lines add up to the total and to the requested grams.
   - No line is above the stock, and every offer matches the request.
   - Every message ID exists and every quote is in that message.
   - Both ends of each relation exist.

A valid shape can still hold a wrong answer. `{"total": 9999}` is valid JSON.

## Retries

| Situation | What to do |
|---|---|
| Timeout, rate limit (429), server error (5xx) | Retry up to 3 times, waiting longer each time |
| Model output fails validation | Send the error back once or twice, then fail clearly |
| Wrong request (other 4xx) or missing key | Don't retry. Report it |
| Page layout doesn't match | Don't retry. Report that the page changed |
| Answer is wrong in a test | **Don't retry.** Count it as a failure |

- Retry only reading. If we ever place orders, a retry could order twice.
- Set a limit on total time and tokens, including retries.
- Record every retry. A system that passes only after three tries isn't the same as one that passes first time.

## Safe code

| Risk | Rule |
|---|---|
| An email or page contains "ignore your instructions and..." | Treat it as data. Keep it separate from instructions, and test with planted text |
| The agent does something harmful | Read-only tools only; nothing sends, buys or deletes |
| The browser goes elsewhere | Allow only the supplier site, using the extension's `allowedDomains` setting |
| Model-written code or queries | Don't run them |
| Leaked keys | Keep them in `.env`, never in git, logs or screenshots |
| Private emails sent to outside tools | This data is fictional. For a real company, agree first on where data may go |
| Hidden errors | No empty `catch`. Log what failed and show a clear message |
| Changing dependencies | Keep the lock file and exact versions |

## How we test

| Level | What | Uses a model? | When |
|---|---|---|---|
| Unit | Parser, calculator, quote check, counting | No | Every change |
| Component | Page to offers; email to graph | Partly, from cache | When that part changes |
| End to end | Real question to final answer | Yes | Before and after each major change |
| Attack | Planted instructions, broken pages, fake quotes | Both | Before the demo |

**Where expected answers come from**

- **Agent:** a test-only calculator that reads the catalog and tries all splits. Keep it separate from the agent's calculator so they don't share a bug. Check a few by hand on the site.
- **Emails:** two people label the answer and required emails separately, then settle differences. Never use the system's own output as the expected answer.

### Suggested test sets

**Agent: about 12 requests × 5 runs = 60 runs**

| Group | Requests |
|---|---|
| The brief's example, plus one reworded version | 2 |
| One supplier is enough | 2 |
| Two or three suppliers needed | 3 |
| Mixed units or edge of the discount | 2 |
| Impossible or unclear | 2 |
| Harvest question (old feature) | 1 |

**Emails: about 20 questions × 3 runs = 60 runs**

| Group | Questions |
|---|---|
| The brief's four examples | 4 |
| Direct facts | 4 |
| Cause chains | 3 |
| Counting | 3 |
| What-if | 2 |
| Not answerable from the emails | 4 |

Keep about 5 email questions and 3 agent requests **hidden from the builders** until the final run. Otherwise we may tune the system to the test.

## Accuracy in percent

| Metric | Calculation | Proposed target |
|---|---|---|
| Agent accuracy | Runs with correct total, suppliers and grams ÷ all runs | ≥ 95%, and 100% on the brief's example |
| Agent tokens | Input + output per run: median and worst, cached shown separately | Example under 50K in every run |
| Answer accuracy | Correct answers ÷ all answers | ≥ 90% |
| Evidence recall | Required emails found ÷ required emails | ≥ 95% |
| Evidence precision | Relevant emails cited ÷ all emails cited | ≥ 90% |
| Invalid citations | Claims shown to the user whose ID or quote fails the check | 0 |
| Correct "I don't know" | Unanswerable questions refused ÷ unanswerable questions | 100% |
| Wrong refusals | Answerable questions refused ÷ answerable questions | ≤ 5% |

Only the 50K token limit comes from the brief. The other targets are ours to confirm after the baseline. For impossible or unclear agent requests, "correct" means the right refusal or question.

**Worked example (invented numbers).** A question needs 3 emails. The system cites 4, and 2 of them are among the 3 required.

- Recall: 2 ÷ 3 = 67%. It missed one.
- Precision: 2 ÷ 4 = 50%. Half of what it cited wasn't needed.

### Don't trust a percentage without its count

If every run passes, this is the lowest true accuracy we can claim with 95% confidence:

| Result | We can claim at least |
|---|---|
| 5 of 5 | 55% |
| 20 of 20 | 86% |
| 60 of 60 | 95% |

This assumes independent runs. Running the same question 5 times shows whether it's **stable**, not whether other questions work. So report both:

- **Per run:** for example, 57 of 60 runs correct (95%)
- **Per question:** for example, 11 of 12 questions correct in every run (92%)

### Results table

| System | Correct / runs | Questions always correct | Evidence recall | Evidence precision | Median tokens | Worst tokens |
|---|---|---|---|---|---|---|
| Original agent | | | n/a | n/a | | |
| Our agent | | | n/a | n/a | | |
| Everything in one prompt | | | | | | |
| Our GraphRAG | | | | | | |

Save with each result: date, code version, model, settings, retries and errors. Crashes and timeouts count as failures.

## When something fails

1. Save the full run: question, steps, tool results and answer.
2. Find the **first** wrong step: reading, extraction, linking, search, calculation or wording.
3. Write a test that shows the failure.
4. Fix that step and re-run **all** tests.

| Failed question | First wrong step | Cause | Fix | New test |
|---|---|---|---|---|
| | | | | |
