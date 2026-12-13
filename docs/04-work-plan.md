# 04. Work plan for 4-5 people

## Roles

| Role | Owns | Delivers |
|---|---|---|
| **A. Agent optimization** | Tools, site reading, price calculation | Optimized agent and before/after table |
| **B. Agent testing** | Test cases, expected answers, token measurement | Baseline, test suite, accuracy report |
| **C. Graph building** | Loading, schema, extraction | Validated graph and reason for each type |
| **D. Question answering** | Retrieval, answer, trace | Command that answers with evidence |
| **E. Email testing** | Labelled questions, baseline comparison, presentation | Accuracy report and demo script |

| Role | Team of 5 | Team of 4 |
|---|---|---|
| A | Person 1 | Person 1 |
| B | Person 2 | Person 2 |
| C | Person 3 | Person 3 |
| D | Person 4 | Person 4 |
| E: labelled questions | Person 5 | Person 2 |
| E: baseline comparison | Person 5 | Person 3 |
| E: presentation | Person 5 leads | Everyone |

**Two rules**

1. Whoever builds a part doesn't write its expected answers.
2. Everyone can explain every decision. Each person presents a part they didn't build.

### Other ways to split

| Split | Good | Bad |
|---|---|---|
| **By role (suggested)** | Parallel work, independent testing | Needs agreed formats early |
| Everyone on one task | Deepest understanding, simplest | Only one task gets done |
| Two separate pairs, one per task | Few dependencies | Pairs don't learn each other's work or check it |

## Where we work

The code, supplier site and emails are in the [course repo](https://github.com/JonaCodes/ai-course-botanix-project), where we have read access only. We need our own copy. Neither the brief nor the course READMEs say that we must fork or how to submit, so ask Jona.

| | Public fork | Private copy |
|---|---|---|
| Link to the original | Visible on GitHub | None |
| Getting Jona's updates | Built in | By hand, from a second git remote |
| Who can see our work | Everyone, including other teams | Only people we add |

**Suggested default:** one shared fork, unless we want to keep our plans private. A fork of a public repo can't be made private.

Whichever we choose:

1. One person creates it and adds the others as collaborators.
2. Everyone works on branches and merges through pull requests.
3. These docs move in, so the decisions sit next to the code.

Record the choice in [decisions.md](decisions.md).

## Phases

```mermaid
flowchart LR
  P0[0 Read and set up] --> P1[1 Baselines and formats]
  P1 --> P2[2 Decide together]
  P2 --> P3A[3 Build agent: A + B]
  P2 --> P3B[3 Build retrieval: C + D + E]
  P3A --> P4[4 Swap and review]
  P3B --> P4
  P4 --> P5[5 Final tests and rehearsal]
```

We don't have the deadline in writing, so add dates after confirming it.

| Phase | Who | Done when |
|---|---|---|
| 0. Read and set up | Everyone | All read docs 01-03 and 06, the shared repo exists, and the agent starts on at least two laptops |
| 1. Baselines and formats | B: agent. E: emails. A, C, D: formats | Baseline numbers saved, three formats agreed |
| 2. Decide | Everyone | Every row in [decisions.md](decisions.md) has a choice and a reason |
| 3. Build | Per role | Checks for each part pass |
| 4. Swap and review | A↔C, B↔E, D reviews both | Reviewer can explain the part without its builder |
| 5. Final tests and rehearsal | Everyone | Hidden questions run once, results saved, timed rehearsal done |

In a team of 4, "B↔E" becomes: person 4 reviews the labels and person 1 reviews the baseline comparison.

## Formats to agree on first

Agreeing on these lets people work in parallel with fake data.

| Format | Needed by | Contents |
|---|---|---|
| Test case | A, B, D, E | Question, expected result, required evidence, type |
| Graph record | C, D | Type, stable ID, message ID, quote, date |
| Answer | D, E | Answer, claims with evidence, steps, missing, conflicts |

Field lists are in [06](06-reliability-and-testing.md#schemas-at-every-boundary).

## If time runs short

Finish one task with proof before starting another. Cut in this order:

1. Second-model checking
2. Vector RAG comparison
3. Model and reasoning experiments
4. Deferred tools, subagents, databases

**Never cut:** the baseline, the tests, the evidence, or everyone understanding the choices.

## Definition of done

**Agent**
- [ ] Baseline and final results come from the same test cases
- [ ] The example gives $23.85 from the right two suppliers in every run
- [ ] The example stays under 50K tokens in every run
- [ ] Harvest questions still work
- [ ] We can say how much each change saved

**Email**
- [ ] All four questions return an answer with evidence and steps
- [ ] Every quote passes the code check
- [ ] Unanswerable questions get "not in the emails"
- [ ] Results are compared with the everything-in-the-prompt baseline
- [ ] Each entity and relation has a written reason

**Team**
- [ ] All decisions are recorded
- [ ] Everyone can answer the questions in [05](05-learn-and-present.md#questions-we-should-expect)
