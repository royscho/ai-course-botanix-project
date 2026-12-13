# Botanix final project: options, plan and study guide

Planning docs for our team of 4-5. They explain the task, the solution options for each decision, how to split the work, and how to prove the result is right.

**No solution is chosen yet.** Each decision has a suggested default, but the team decides together and records why in [docs/decisions.md](decisions.md).

## The project in one minute

Botanix is a fictional plant company that cares about two things: low token cost, and proof that answers are right.

| | Task 1: Supplier agent | Task 2: Email exploration |
|---|---|---|
| Today | A working agent that is slow, expensive and sometimes wrong | A JSON file of emails and no code |
| Goal | Same job, under 50K tokens on the example prompt | Answer business questions, showing the emails that prove it |
| Proof | Automated tests with an accuracy percentage | A trace of evidence, plus tests |

Sources: the [project brief](<AI for Devs Final Project.md>), the instructor's messages and the [course repo](https://github.com/JonaCodes/ai-course-botanix-project). A third task (workflow) was dropped.

## What we have

| Piece | Where | What it is | Task |
|---|---|---|---|
| Agent | `agent/agents/` | The existing AI agent, built on Eve | 1 |
| Supplier site | `agent/supplier-site/` | A small local website. Its offers live in `catalog.mjs`, which the agent must not read; only tests may | 1 |
| Farm data | `agent/data/*.csv` | Plants, plantings and harvests, read by `read_table`. Must keep working | 1 |
| Emails | `retrieval/data/emails.json` | 56 emails in one JSON file, with no code yet | 2 |

There is no database today. Whether we need one is decision [R2](03-retrieval-options.md#r2-where-the-graph-lives).

## Reading order

| Doc | Read it for | Who |
|---|---|---|
| [01 Review](01-review.md) | What we were asked, what exists, what we found | Everyone |
| [02 Agent options](02-agent-options.md) | Task 1 decisions | Everyone; A and B in depth |
| [03 Retrieval options](03-retrieval-options.md) | Task 2 decisions | Everyone; C, D and E in depth |
| [04 Work plan](04-work-plan.md) | Roles, phases, dependencies | Everyone |
| [05 Learn and present](05-learn-and-present.md) | Concepts, demo, likely questions | Everyone |
| [06 Reliability and testing](06-reliability-and-testing.md) | Failure points, validation, retries, security, accuracy % | Everyone; B and E in depth |
| [Baseline](baseline.md) | How the original agent performs, before our changes | Everyone; A and B in depth |
| [Decisions](decisions.md) | Recording what we chose and why | Filled in together |

## Open decisions

| ID | Question | Options | Status |
|---|---|---|---|
| [A1](02-agent-options.md#a1-what-to-do-with-unused-tools-and-skills) | What to do with unused tools and skills? | Remove / defer / subagent | Open |
| [A2](02-agent-options.md#a2-how-the-agent-reads-the-site) | How does the agent read the site? | Instructions / narrow tool / smaller snapshots | Open |
| [A3](02-agent-options.md#a3-who-calculates-the-price) | Who calculates the price? | Model / code / site quote builder | Open |
| [A4](02-agent-options.md#a4-which-model-and-how-much-reasoning) | Which model and reasoning level? | Keep / lower reasoning / smaller model | Open |
| [A5](02-agent-options.md#a5-how-we-prove-it-works) | How do we prove it works? | `eve eval` / own script / LLM judge | Open |
| [R1](03-retrieval-options.md#r1-retrieval-approach) | Which retrieval approach? | Vector / community GraphRAG / typed graph + search | Open |
| [R2](03-retrieval-options.md#r2-where-the-graph-lives) | Where does the graph live? | `networkx` / Neo4j / Postgres | Open |
| [R3](03-retrieval-options.md#r3-which-entities-and-relations) | Which entities and relations? | Generic / question-driven / hybrid | Open |
| [R4](03-retrieval-options.md#r4-how-to-extract-the-graph) | How do we extract the graph? | Rules / LLM / hybrid | Open |
| [R5](03-retrieval-options.md#r5-how-questions-are-answered) | How are questions answered? | Fixed flows / agent with tools / generated queries | Open |
| [R6](03-retrieval-options.md#r6-how-we-stop-made-up-answers) | How do we stop made-up answers? | Citations / quote check / second model | Open |

## How sure are we?

Claims in these docs carry one of three labels:

- **Measured:** we computed it from the course repo's files.
- **From code / from docs:** we read it in the source or in the library documentation.
- **Estimate:** a guess to confirm with a baseline run.

The brief says the agent uses over 500K tokens. Our first run used 560.8K and gave a wrong answer (measured). That is only one run; see [baseline](baseline.md).
