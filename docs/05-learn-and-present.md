# 05. What to learn and how to present

## Concepts everyone should be able to explain

| Concept | In plain words | Where it appears |
|---|---|---|
| Token | A piece of text the model reads or writes, and what we pay for | Task 1 goal |
| Context | Everything sent to the model in one call | Tools, history, page content |
| Agent loop | The model picks a tool, sees the result, and repeats | Each step sends the context again |
| Tool schema | The description of a tool the model sees | 90 unused ones |
| Prompt caching | Repeated text may be cheaper, but still counts as tokens | Report it separately |
| Structured output | The model must answer in a fixed shape | Offers, graph records, answers |
| Embedding | Text as numbers, so similar meanings are close | Vector RAG |
| Knowledge graph | Things (entities) and the links between them (relations) | Task 2 |
| Multi-hop | Following several links to reach an answer | Sage and Selssen questions |
| Provenance | Where a fact came from | Message ID and quote |
| Eval | A repeatable test for an AI system | Both tasks |
| Precision / recall | How much of what we found is right / how much of what's right we found | Evidence scores |
| Hallucination | A confident claim with no support | The main risk |
| Prompt injection | Text in data that tries to give the model orders | Emails and web pages |

## Extra depth per role

| Role | Must be able to answer |
|---|---|
| A | Where did the tokens go, and which change saved most? |
| B | Where do the expected answers come from, and why trust them? |
| C | Why each entity and relation, and why not others? |
| D | How did the system get from the question to this evidence? |
| E | Where does the system still fail? |

## Presentation outline

Adjust to the time we're given. This version is about 12 minutes.

| Minutes | Part | Show |
|---|---|---|
| 1 | The problem | Cost and trust |
| 4 | Agent | Where tokens went, one key decision, before/after table, live centella request |
| 5 | Emails | Schema and why, one question traced step by step, one unanswerable question |
| 1 | Results | Accuracy with counts, and what still fails |
| 1 | Next steps | What we'd change with thousands of emails |

**Tips**

- Show a failure you found and fixed. It proves the tests work.
- Show one answer that says "this isn't in the emails".
- Save results and a recording in case the live demo fails.
- Say which options you rejected and why.

## Questions we should expect

Write your own answers. The links show where to look.

**Agent**
1. Why did the original use so many tokens? How did you measure it? ([02](02-agent-options.md#how-it-works-today))
2. Which change helped most?
3. How do you know $23.85 is the cheapest, and not just what the brief says?
4. What happens when a supplier runs out, or the page changes?
5. Isn't reading the HTML the same as having an API?
6. Did you break anything the agent could do before?

**Emails**
1. Which entities did you choose, and why? ([03](03-retrieval-options.md#r3-which-entities-and-relations))
2. Why a graph, when all the emails fit in one prompt?
3. How do you know the answer isn't made up? ([03](03-retrieval-options.md#r6-how-we-stop-made-up-answers))
4. How do you know you found *all* the evidence?
5. What if two emails disagree?
6. What can't your system answer?

**Process**
1. What is your accuracy, and over how many runs? ([06](06-reliability-and-testing.md#accuracy-in-percent))
2. What did AI write, and how did you check it?
3. How did you split the work, and what would you change?

## Understanding check

Before presenting, each person explains a part they didn't build, without notes:

- [ ] What goes in and what comes out
- [ ] Why we chose it, and one option we rejected
- [ ] One way it can fail and the test that catches it
