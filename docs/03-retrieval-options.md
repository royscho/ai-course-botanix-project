# 03. Task 2 options: email exploration

## The four questions need different things

| Question | Type | What finding the answer takes |
|---|---|---|
| Who is in charge of the Centella project for Shannel? | Direct fact | Find the statement, and don't confuse the owner with people who only mention the project |
| Why was the Sage delivery late? | Cause chain | Join several threads between different people into one timeline |
| What do customers complain about most? | Count over everything | Read and group **every** complaint, then count |
| How would losing Selssen affect our sales to Buyfon? | What-if | Link supplier → material → product → customer, do some arithmetic, and say what is unknown |

A method that is good at the first may fail at the third. Judge each option against all four.

```mermaid
flowchart LR
  E[Emails] --> V[Validate and load]
  V --> X[Extract entities and relations]
  X --> C{Quote found<br/>in email?}
  C -->|no| J[Reject and log]
  C -->|yes| G[(Graph + email text)]
  Q[Question] --> R[Investigate]
  G --> R
  R --> D[Draft answer with claims]
  D --> K{Claims pass<br/>checks?}
  K -->|yes| A[Answer, evidence, gaps]
  K -->|no| N[Repair once or say unknown]
```

This is one possible flow. Decisions R1-R6 can change it.

## Baseline: put everything in the prompt

All the emails fit in one prompt, so try that first. It may answer the four questions well.

**So why build a graph?** The brief describes hundreds of employees and thousands of emails, which won't fit cheaply in every prompt. A graph also gives a path we can show and check. On this small dataset the graph may not win on accuracy, and we should say so honestly.

---

## R1. Retrieval approach

### Option 1: vector RAG

Turn each email into an embedding and give the model the few emails most similar to the question.

- **Example:** "Why was the Sage delivery late?" finds emails that mention sage. A courier email that never says "sage" may be missed.
- **Pros:** quick to build, familiar, handles different wording.
- **Cons:** misses links between threads, and can't count when it only sees the top results.
- **Effort:** low. **Tokens:** low. **Accuracy:** good on direct facts, weak on chains and counts.
- **Choose it when** answers sit in one place.
- **Jona may ask:** "How do you know the top 5 contained everything?"

### Option 2: community GraphRAG (Microsoft style)

A model extracts a graph, groups related nodes into communities and writes a summary of each. Broad questions use the summaries.

- **Example:** a community about late deliveries gets a summary that helps answer the complaints question.
- **Pros:** strong on "what are the main themes?"
- **Cons:** many model calls up front, summaries sit between us and the original email, and it's heavy for 56 messages.
- **Effort:** high. **Tokens:** high to build. **Accuracy:** good on themes, less exact for counts and proof.
- **Choose it when** there are thousands of documents and broad questions.
- **Jona may ask:** "Can you trace a summary back to an exact email?"

### Option 3: small typed graph plus email search

Build a small graph with entity types we choose. Use search to find starting points, follow links, then read the original emails.

- **Example:** start at the Sage delivery, follow its order, people and booking, then read each linked email.
- **Pros:** shows a clear path, can count in code, every link points to an email.
- **Cons:** we must design the types well, and missing links lead to missing answers.
- **Effort:** medium. **Tokens:** some to build, low per question. **Accuracy:** can serve all four types if extraction is good.
- **Choose it when** proof and connections matter most.
- **Jona may ask:** "What happens when the graph is missing a link?"

| | Vector RAG | Community GraphRAG | Typed graph + search |
|---|---|---|---|
| Direct fact | Good | Good | Good |
| Cause chain | Weak | Medium | Good |
| Counting | Weak | Medium | Good, in code |
| What-if | Weak | Medium | Good |
| Traceable to an email | Yes | Indirect | Yes |

These ratings are expectations. Our tests should confirm them.

**Suggested default:** the small typed graph plus search, compared with the baseline and simple vector RAG.

**We chose ___ because ___**

---

## R2. Where the graph lives

### Option 1: `networkx` in memory

A Python library that keeps the graph in memory and can save it to a file.

- **Example:** find all paths between Selssen and Buyfon with one function call.
- **Pros:** no server, easy to inspect, and the graphs-for-agents workshop repo already uses it.
- **Cons:** not for many users or very large graphs.
- **Effort:** low. **Tokens and accuracy:** no effect.
- **Choose it when** the data is small and you want to focus on the thinking.
- **Jona may ask:** "What changes at a million emails?"

### Option 2: Neo4j

A database made for graphs, with its own query language, Cypher.

- **Example:** a short Cypher query returns the supplier-to-customer path, shown visually.
- **Pros:** scales well, strong queries, good pictures for a demo.
- **Cons:** setup and a new language for the team.
- **Effort:** medium to high. **Tokens and accuracy:** no direct effect.
- **Choose it when** the graph is large or shared.
- **Jona may ask:** "What did you need from it that `networkx` couldn't do?"

### Option 3: Postgres

Store nodes and edges in tables, with embeddings beside them through pgvector.

- **Example:** an `edges` row links Selssen to lemon balm seeds and holds the message ID.
- **Pros:** one familiar database for emails, graph and vectors; good for counting.
- **Cons:** multi-step paths need harder SQL.
- **Effort:** medium. **Tokens and accuracy:** no direct effect.
- **Choose it when** the company already runs Postgres.
- **Jona may ask:** "How do you follow a path of unknown length?"

| | `networkx` | Neo4j | Postgres |
|---|---|---|---|
| Setup | Minutes | Server | Server |
| Following paths | Easy | Easiest | Harder |
| Production scale | No | Yes | Yes |

**Suggested default:** `networkx`. Keep graph access behind a few functions so storage can be replaced.

**We chose ___ because ___**

---

## R3. Which entities and relations

This is the decision Jona named. Spend real time on it.

### Option 1: generic types

Person, Organization, Product, Event, and "related to".

- **Example:** Steph "related to" Centella. That doesn't say whether Steph leads it or just mentioned it.
- **Pros:** works on any data, fast to start.
- **Cons:** vague links give vague answers.
- **Effort:** low. **Tokens:** can be high, because it extracts a lot. **Accuracy:** weak on precise questions.
- **Choose it when** you don't know what will be asked.
- **Jona may ask:** "What does 'related to' prove?"

### Option 2: question-driven types

Start from the questions and include only what they need.

- **Example:** the complaints question needs a Complaint type with a category. The what-if question needs to know who supplies what and who buys what.
- **Pros:** each type has a reason; small and explainable.
- **Cons:** new kinds of questions may need new types.
- **Effort:** medium, mostly thinking. **Tokens:** low. **Accuracy:** strong on the expected questions.
- **Choose it when** the main questions are known.
- **Jona may ask:** "What question can't your schema answer?"

### Option 3: hybrid

Question-driven types, plus a generic "mentions" link from every email to the things it names.

- **Example:** an unexpected question about peppermint can still find every email mentioning it.
- **Pros:** precise where it matters, with a fallback for surprises.
- **Cons:** more to extract, and weak "mentions" links could be mistaken for evidence.
- **Effort:** medium. **Tokens:** medium. **Accuracy:** strong on expected questions, fair on others.
- **Choose it when** unknown questions will also be asked.
- **Jona may ask:** "How do you stop 'mentions' being used as proof?"

| | Generic | Question-driven | Hybrid |
|---|---|---|---|
| Easy to justify | No | Yes | Yes |
| Surprise questions | Medium | Weak | Good |
| Size | Large | Small | Medium |

**Suggested default:** question-driven, with the email text search from R1 as the fallback.

**Exercise for the team:** fill this in separately, then compare.

| Type or relation | Which question needs it? | Example email | What breaks without it? |
|---|---|---|---|
| | | | |

Also agree on:

- When are two names the same thing? Use stable IDs first: email address, message ID, booking number.
- How do facts that change over time keep their date?
- How do we store a plan ("we'll deliver Tuesday") differently from what happened?

**We chose ___ because ___**

---

## R4. How to extract the graph

### Option 1: rules in code

Use the JSON fields and text patterns.

- **Example:** sender, recipient, date and reply links come directly from the JSON. A booking number matches a pattern.
- **Pros:** free, repeatable, never invents anything.
- **Cons:** can't understand "the van finally turned up this morning".
- **Effort:** low for fields, high for meaning. **Tokens:** none. **Accuracy:** near perfect on fields, poor on meaning.
- **Choose it when** the data is structured.
- **Jona may ask:** "What did the rules miss?"

### Option 2: LLM with a schema

Give the model each email or thread and the allowed types. It returns structured data.

- **Example:** it labels the van email as a late-delivery complaint.
- **Pros:** understands many ways of saying the same thing.
- **Cons:** can invent or mislabel, costs tokens, and may vary between runs.
- **Effort:** medium. **Tokens:** one pass over the emails, then cached. **Accuracy:** good on meaning, needs checking.
- **Choose it when** the meaning is in free text.
- **Jona may ask:** "How many of its relations were wrong?"

### Option 3: hybrid

Code handles the exact fields. The model handles meaning, and must return the exact quote behind each fact.

- **Example:** code records who wrote the email and when; the model records the complaint and quotes the sentence.
- **Pros:** the model is used only where needed, and code can check every quote.
- **Cons:** two parts to maintain and merge.
- **Effort:** medium. **Tokens:** medium. **Accuracy:** best expected balance.
- **Choose it when** emails have both fixed fields and free text.
- **Jona may ask:** "Where is the line between code and model?"

| | Rules | LLM | Hybrid |
|---|---|---|---|
| Understands meaning | No | Yes | Yes |
| Can invent facts | No | Yes | Yes, but checked |
| Cost | None | Higher | Medium |

**Suggested default:** hybrid. Review the result by hand, which is realistic with only 56 messages.

**We chose ___ because ___**

---

## R5. How questions are answered

### Option 1: a fixed flow per question type

Code decides the type, then runs a set procedure.

- **Example:** a "count" question always loads all complaints, groups them and counts.
- **Pros:** predictable, cheap, easy to test.
- **Cons:** fails on a type we didn't plan, or if the type is guessed wrong.
- **Effort:** medium. **Tokens:** low. **Accuracy:** high on known types.
- **Choose it when** questions repeat.
- **Jona may ask:** "What happens with a fifth type of question?"

### Option 2: an agent with a few graph tools

The model chooses between small tools such as search emails, get neighbours, read a thread and count complaints.

- **Example:** it finds the Sage delivery, follows the booking, then reads the courier thread.
- **Pros:** flexible, and its tool calls form a natural investigation trace.
- **Cons:** may stop too early or wander, and results vary.
- **Effort:** medium. **Tokens:** medium, so it needs a step limit. **Accuracy:** good if it checks that it has enough evidence.
- **Choose it when** questions are open-ended.
- **Jona may ask:** "How does it know when to stop?"

### Option 3: model-written graph queries

The model writes Cypher or SQL, and we run it.

- **Example:** a generated query finds every path from Selssen to Buyfon.
- **Pros:** powerful and precise when the query is right.
- **Cons:** a wrong query can look right and return nothing, and running model-written code is a security risk.
- **Effort:** medium to high. **Tokens:** low to medium. **Accuracy:** depends on query quality.
- **Choose it when** the schema is stable and queries are read-only and checked.
- **Jona may ask:** "Does an empty result mean 'no', or a bad query?"

| | Fixed flows | Agent with tools | Generated queries |
|---|---|---|---|
| Flexible | Low | High | High |
| Predictable | High | Medium | Low |
| Security risk | Low | Low | Higher |

**Suggested default:** the agent with a few read-only tools and a step limit. Counting and arithmetic stay in code.

**We chose ___ because ___**

---

## R6. How we stop made-up answers

### Option 1: ask for citations

The prompt requires message IDs beside each claim.

- **Example:** "The delivery was late [MSG-...]."
- **Pros:** simple and easy to read.
- **Cons:** a cited ID may not exist, or may not support the claim.
- **Effort:** low. **Tokens:** low. **Accuracy:** weak protection alone.
- **Choose it when** a person checks every answer.
- **Jona may ask:** "Can it cite the wrong email?"

### Option 2: check quotes in code

Each claim must include a message ID and an exact quote. Code confirms both.

- **Example:** if the quoted sentence isn't in that email, the claim is rejected.
- **Pros:** free, strict, and stops invented quotes completely.
- **Cons:** a real quote can still be misunderstood.
- **Effort:** low to medium. **Tokens:** low. **Accuracy:** strong against invention, not against wrong reasoning.
- **Choose it** almost always when proof matters.
- **Jona may ask:** "The quote is real, but does it prove the claim?"

### Option 3: a second model checks

Another call sees only the claim and its quotes and decides whether they support it.

- **Example:** "Anna asked about the sage" doesn't support "Anna caused the delay".
- **Pros:** can catch bad reasoning.
- **Cons:** costs more, can be wrong, and may share the first model's mistakes.
- **Effort:** medium. **Tokens:** extra per answer. **Accuracy:** helpful, but must itself be measured.
- **Choose it when** wrong conclusions are expensive.
- **Jona may ask:** "How accurate is the checker?"

| | Citations | Quote check | Second model |
|---|---|---|---|
| Catches fake quotes | No | Yes | Sometimes |
| Catches wrong reasoning | No | No | Often |
| Extra cost | None | None | Tokens |

**Suggested default:** check quotes in code, and measure reasoning with questions labelled by people. Add the second model only if tests show a need.

**We chose ___ because ___**

---

## What an answer should look like

This is a made-up example, not from the dataset:

```text
Question:      Why was the mint order short?
Answer:        The order was probably short because one crate was damaged.

Evidence
 1. Order was for 3 crates      MSG-X1  "please send three crates"
 2. One crate was damaged       MSG-X7  "one crate was crushed in the van"

Investigation  mint order → customer thread → driver thread
Conflicts      None found
Missing        Nobody confirmed whether the damaged crate was replaced
Confidence     Medium: the cause is inferred from two emails
```

It separates **what an email says** from **what we concluded**, and shows what is missing. "Confidence" is a written reason and not a percentage, because a model's own percentage isn't a measurement.
