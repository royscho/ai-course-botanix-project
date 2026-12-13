# Decisions

Fill this in together. A choice without a reason or evidence isn't finished.

| ID | Question | Suggested default | We chose | Because | Evidence | Owner |
|---|---|---|---|---|---|---|
| A1 | Unused tools and skills | Remove dead ones, keep `read_table` | | | | |
| A2 | Reading the site | Narrow tool on the public page | | | | |
| A3 | Price calculation | Code | | | | |
| A4 | Model and reasoning | Change last | | | | |
| A5 | Proof | `eve eval` with exact checks | | | | |
| R1 | Retrieval | Small typed graph + search | | | | |
| R2 | Storage | `networkx` | | | | |
| R3 | Entities and relations | Question-driven | | | | |
| R4 | Extraction | Code for fields, LLM for meaning | | | | |
| R5 | Answering | Agent with a few tools | | | | |
| R6 | Made-up answers | Quote check in code | | | | |

Also decide:

| Question | We chose | Because |
|---|---|---|
| One task or both? | | |
| Who takes which role? | | |
| Public fork or private copy? ([options](04-work-plan.md#where-we-work)) | Public fork | |
| Language for Task 2 (Python or TypeScript)? | | |
| Accuracy targets | | |

## Running the decision session

1. Everyone reads 01-03 and 06 first.
2. Each person writes their choice for every row **before** talking or asking AI.
3. Discuss only the rows where you differ.
4. Use the prompt below to challenge the choices.
5. Record the choice, the reason and the rejected options.

### Prompt for the agent

```text
Read docs/README.md and everything else in docs/.

We are a team of [4/5] working on this learning project. Help us decide;
do not decide for us and do not write code.

Go through the decisions in docs/decisions.md one at a time. For each:
1. Ask what we chose and why, before giving your opinion.
2. Give the strongest argument against our choice.
3. Name one Botanix question or request where our choice could fail.
4. Say what small test would settle it.
5. Ask us to confirm, then write our choice and our reason, in our words,
   in docs/decisions.md.

Say when you are unsure. Tell us if two of our choices conflict.
Finish with the risks that remain and who should own each one.
```

## Changes

If tests prove a choice wrong, don't delete the old one. Add a row, because it's a good story for the presentation.

| Date | ID | Changed from | Changed to | What we learned |
|---|---|---|---|---|
| | | | | |
