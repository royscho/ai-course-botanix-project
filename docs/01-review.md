# 01. Review: what we were asked and what we have

## Task 1: the supplier agent

**Today:** an agent browses a supplier website, *Field & Petal*, clicking like a person would. The site lists 7 plants, 6 suppliers and 35 offers (measured).

**Example request:** "i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?"

| Supplier | Amount | Calculation | Price |
|---|---|---|---|
| Juniper & Row | 1.5 kg, all its stock | $10/kg × 1.5 kg, 5% off | $14.25 |
| Stone Mill Botanicals | 500 g | $20/kg × 0.5 kg, 4% off | $9.60 |
| **Total** | **2 kg** | | **$23.85** |

**Problem:** the brief says this uses over 500K tokens and isn't always right.

**We deliver:** an optimized agent that consistently stays under 50K tokens on this prompt, and tests that prove it.

## Task 2: email exploration

**Today:** [`retrieval/data/emails.json`](https://github.com/JonaCodes/ai-course-botanix-project/blob/main/retrieval/data/emails.json) and four example questions. There is no code.

**Problem:** answers are spread over several emails and threads, and management won't accept an answer without proof.

**We deliver:** a GraphRAG system that returns an answer, the emails behind it, the investigation steps, and anything missing or conflicting. No UI is needed. The brief doesn't mention GraphRAG; that requirement comes from the course repo's [`retrieval/README.md`](https://github.com/JonaCodes/ai-course-botanix-project/blob/main/retrieval/README.md).

## What the instructor's messages add

- This is not a polished product. The way we think and our precision matter most.
- Understanding beats "it works". Expect questions like "which entities did you choose, and why?"
- "How do you know the AI isn't making things up?" came up repeatedly with the companies behind the exercise.
- We may do one task or both. Managing our own time is part of the exercise.

## Findings: agent

| Finding | Label | Why it matters |
|---|---|---|
| 90 workplace tools (email, travel, finance...) only return "not connected" | From code | Their descriptions are likely sent on every model call |
| 20 skills explain how to use those tools | From code | Skill descriptions also take up context |
| The browser extension lists 28 tools every turn and defers 14 | From docs | We need only a few of them |
| The instructions never mention the supplier site | From code | The agent must discover how it works every time |
| Reasoning is set to `high` | From code | More output tokens and time per step |
| The quote builder moves in 100 g steps | From code | Quoting 2 kg takes about 20 clicks |
| Filters also work through the URL: `?form=Dry&origin=France` | From code | One page load can replace several clicks |
| `read_table` answers farm harvest questions and works | From code | Our changes must not break it |

**What makes the price tricky**

- Prices are per 100 g, 500 g or 1 kg, depending on the supplier.
- Stock is limited, so the cheapest supplier may not cover the order.
- The first 100 g is full price. Each extra 100 g takes 1% off that supplier's whole line, up to 5%.
- Form (dry or raw) and origin must match the request.

**Cheapest rate first:** filling the order from the lowest price per kg matched a brute-force search in all 1,980 combinations of plant, filter and amount we tried (measured). It works here because price gaps are larger than the 5% discount. New prices could break that.

## Findings: emails

| Finding | Label | Why it matters |
|---|---|---|
| 42 threads, 56 messages, 41 email addresses | Measured | Small enough to check by hand |
| About 8K characters of body text | Measured | **Everything fits in one prompt**, so we must justify the graph |
| 30 threads are a single customer message | Measured | Counting questions need every email, not the top few |
| Some events span threads with different people and subjects | Read in the data | Following one thread is not enough |
| 16 IDs between MSG-001 and MSG-072 are absent | Measured | Maybe deliberate. Report gaps and never fill them |
| No email states inventory levels or sales value | Read in the data | Some answers must say what is unknown |

## Questions for Jona

1. May the agent read the site's public HTML with a small tool, or must it use the browser UI?
2. Does "under 50K tokens" mean input plus output? Do cached tokens count?
3. Must the agent stay general-purpose, or may we specialize it?
4. Which model will be used for grading or the demo?
5. Will there be questions beyond the four examples?
6. When do we present, and for how long?
7. How do we submit: a fork, a pull request or a link to our repo? May the repo be private?

## Ground rules

- The course repo's `agent/AGENTS.md` asks coding agents to guide participants and not hand over the solution. Make the decisions yourselves and use AI to explain, challenge and build in small steps.
- Don't open the facilitator material or the solution branch, and don't disable the repo's guardrails.
