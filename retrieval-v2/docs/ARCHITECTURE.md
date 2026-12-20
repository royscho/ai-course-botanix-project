# Architecture

V2 answers questions about a company from its emails. A model reads the emails once and turns them into a graph. For each question, a model chooses which tools to use on that graph. Code checks everything the model claims: that a quote is really in the message, that a number was really calculated, that a source was really looked at.

## From emails to graph

```mermaid
flowchart LR
  A[emails.json] --> B[Parse and check<br/>emails.ts]
  B --> C{Read before?<br/>hash of thread,<br/>prompt, schema, model}
  C -- yes --> F[Saved reading]
  C -- no --> D[Model reads one thread,<br/>then reviews its reading<br/>extract.ts]
  D --> F
  F --> E[Check every claim<br/>against the text<br/>grounding.ts]
  E -- no exact quote,<br/>wrong number --> R[Left out, with the reason]
  E --> G[Graph in memory<br/>graph.ts]
  B --> G
  B --> T[Text index<br/>search.ts]
```

1. **Parse.** Message ids must be unique, replies must point to a message of the same thread, reply chains must not go in circles and times must be real. Senders, recipients, companies, threads and replies come from the data itself, not from a model.
2. **Read.** The model gets one thread with its weekday and time, and returns typed claims and events. Each one has the exact words that say it, and the words from other messages of the thread that are needed to understand it, for example the booking number.
3. **Check.** Code looks for the quote in the message and keeps its position. It checks amounts, units, days, times, names and who wrote the message. What does not fit is left out and listed with the reason. The saved reading is checked again on every start.
4. **Build.** The graph is made from scratch in memory. The same emails and readings always give the same graph. A changed email makes only its own thread out of date. An outdated reading is never used: its thread is reported as not read, and text search still covers it.

### What is in the graph

| Node | Id | Made from |
| --- | --- | --- |
| Message, thread | `MSG-071`, `thread:THR-046` | The data |
| Person, organization | `person:steph/botanix`, `organization:selssen` | Addresses in the data. Ids have no address in them. |
| Product, project | `product:lemon balm [seeds]`, `project:…` | Claims and events. Seeds, fresh and dried forms are separate nodes that point to the plant. |
| Booking or slip | `reference:PU-317` | Codes written in messages |
| Claim | `MSG-061#c1` | One statement: `leads`, `offers_help`, `project_for`, `ready_on`, `target_quantity`, `supplies`, `sole_supplier_of`, `standing_order`, `yields` and others |
| Event | `MSG-071#e1` | One thing that happened: a late delivery, a promised delivery, a changed pickup, goods that were ready, what a board showed and others |

The full vocabulary is in [schema.ts](../src/schema.ts). It describes the business, not the questions.

Every link names the messages that prove it. Links that code worked out, such as two threads that are probably about one delivery, are marked as inferred and say why.

- **Certainty** is kept: `stated`, `goal`, `estimate`, `promise` or `request`. So 5 kg as an aim never becomes 5 kg in stock.
- **People** are never merged because of a first name. A name that fits two addresses stays a separate node with both as alternatives.
- **Complaints** are counted as incidents: one problem of one customer in one thread counts once, however many replies it has. Unclear cases are listed apart. Possible repeats are pointed out but not merged.
- **Conflicts** are found by comparing claims about the same thing. A side wins only if the later message says that it corrects the other, or if one side saw it first hand and the other only repeats it. A newer date alone decides nothing.

## From question to answer

```mermaid
sequenceDiagram
  participant P as Person
  participant A as Agent loop (agent.ts)
  participant M as Model
  participant T as Tools and ledger (tools.ts)
  participant C as Checks (answer.ts)
  P->>A: Question in English or Hebrew
  loop Until accepted, or a limit is reached
    A->>M: Question, results so far, tool list
    M->>A: Next tool call
    A->>T: Run it on the graph or the emails
    T-->>A: Result with ids, totals, what was left out
  end
  M->>A: submitAnswer with findings and quotes
  A->>C: Check
  C-->>M: Problems to repair, at most five times
  C-->>P: Answer, evidence, calculations, gaps, steps
```

The agent is also told the first and the last day of the emails, so that "in January" gets the right year. A search outside of that time says so.

**The first look.** Before the model is asked, code runs `resolve` for the names in the question, and `neighbors` for the things that were found without doubt. The results are added under the question, so the model does not need steps for this. They are left out when they are too long.

**Whole messages with the results.** A result that rests on a few short messages brings their full text, each message once for each question. The model can then quote them without a separate `readEmails`. Everything else the graph has from such a message is listed with it.

**The cache.** Instructions and tools are the same for every question, and each request names the same cache key. A service that supports this does not read that part again.

There is no list of question types and no fixed route. The model sees a result and picks the next tool.

| Tool | What it does |
| --- | --- |
| `resolve` | Finds people, companies, products, projects and codes for several names at once, and says when a name fits more than one |
| `neighbors` | Follows links in both directions, by type and date, with amounts, quotes and conflicts. It also shows what turns one of the products it lists into another, such as seeds into plants, and gives the list of contacts an id, so that an answer can cite all of them at once. |
| `events` | Lists what happened, by type, product, participant, code and date, and how many customers that were |
| `aggregate` | Counts incidents or events, or adds up amounts, with the members of each group, the day of each and what was left out. Names that may be the same plant are counted apart, with their common number next to them. Over several types it also counts each type and names the groups that have all of them. |
| `searchEmails` | Searches the original messages, also what the graph missed |
| `readEmails` | Reads chosen messages, if wanted with the messages around them |
| `calculate` | Works through typed steps with values from claims, earlier results or the question. Units and products have to fit: seeds times kilos per seed gives kilos, kilos of basil minus kilos of mint gives an error. It also subtracts days and times, such as the times two messages were sent. "From January to March" in the question can be used as three months. |
| `submitAnswer` | Hands in the answer for checking |

The tools can only read the emails and the graph. There is no shell, file, network or mail tool, and the questions and expected answers of the evaluation are never loaded by `src/`.

**Limits** for one question: 18 model steps, 30 tool calls, 250,000 input tokens, 240 seconds and 5 repairs. After four lookups in a row that bring nothing new, the agent has to answer. The last steps are kept for the answer. When a limit is reached or the model is not available, the result says so. It never says that the emails do not contain the answer.

**Questions back.** Some answers are right in form and still look like a mistake. The agent is then asked about it, each of these points at most once, and all that apply in one round. It may stay with its answer, and this does not count as a repair.

- The question asks why, or the answer is that the emails do not say. Messages with the same booking number as the cited ones have not been read. Do they change the answer?
- The question asks for an amount, the answer is that the emails do not state it, at least two amounts were found and nothing was calculated. Do these amounts lead to the answer? The question back names the amounts that fit together, such as seeds and their yield.
- The question asks how many, no message says the number of the answer, and no tool has counted. Does `aggregate` give the same?
- The conclusion names a day that no finding names, or the question asks when or why and the conclusion gives a day only as "a day late". Which day was it?
- The question is about something that was late, and the conclusion does not say when it came. Does a message tell it?
- The answer speaks of "the graph" or "the tool", which the reader does not know. What do the messages say?
- The answer says "three hours", but no message says it, nothing was calculated and the sentence does not name both times. Between which two moments is it?
- The question asks why, and the answer leaves out a time of day that the messages of the same conversation give for what happened. Does it belong in the answer?
- The question asks "what if", findings were made, and the answer is still that the emails do not say. What follows from the findings?
- The status is `answered`, but the conclusion says that the emails do not say something. Is that the thing that was asked?

**Filters that would hide something.** "Your 4 kg arrived" can be about the fresh plant without saying so. A filter for the fresh form keeps such events and marks them. An event about a delivery or a pickup says when its message does not name the goods.

**Seen messages.** A result names every message that it counts as seen. When a short reply can only be understood with the message it answers, the result shows both, because the answer will cite both.

### What the checks prove, and what they do not

| Checked by code | Needs a reader |
| --- | --- |
| The cited message was returned by a tool in this run | Whether the quote really means what the sentence says |
| The quote is in the message, word for word | Whether an inference is reasonable |
| Numbers, dates, times, codes and names of a sentence are in its sources or results. A number of days may also be the distance between two of their dates. | Whether something important was left out |
| A number that no source has needs a calculation or a count | Whether words such as "probably" are strong enough |
| "Not ready until 1:30" is refused when the message says "by 1:30" | |
| Both sides of an unresolved conflict are shown | |
| "Not in the emails" comes only after a text search and says what is missing | |

The answer lists the sentences a person should look at. An answer that still fails after five repairs is not shown as a full answer. Only the findings that passed are kept, and the answer is marked as partial with a technical reason.

### One real investigation

"Why did the Alder House sage miss Tuesday's delivery, and when did it reach them?", as it was recorded in the second run. The model chose every step.

| Step | Tool call | What came back |
| --- | --- | --- |
| 1 | `resolve` "Alder House", "sage" | The company, two kinds of sage, and the order as a project |
| 2 | `events` of that company with sage | Two events: the promise (MSG-066) and the arrival (MSG-072) |
| 3 | `readEmails` MSG-066, MSG-072 and their thread | The text. It does not say why. |
| 4 | `searchEmails` "sage delivery Alder House Tuesday" | Eight messages, among them MSG-067 to MSG-071 from two other threads |
| 5 | `readEmails` MSG-070, MSG-071 | The van left at noon, the sage was ready at 1:30, the board said 3 |
| 6 | `submitAnswer` | **Refused:** Finding 3 gives the time "12:00 PM", which is not in the messages it cites. The reply names the ones that have it. |
| 7 | `submitAnswer` | Accepted, with MSG-067 to MSG-072 behind the findings and the two pickup times shown as a conflict |

It took 7.5 seconds and 32,099 input tokens. [Open it with all quotes](../reports/investigation.html#20261219-1449-gemini-3.1-flash-lite-all%2Fshared%2FN1%2F1).

## Where the model ends

- The provider is one file, [provider.ts](../src/provider.ts). It speaks the two formats of OpenAI: chat, which Gemini, Ollama and others offer, and responses, which the newer models of OpenAI need to call tools and think. In the second one nothing is stored at the service (`store: false`), and the encrypted reasoning is sent back with each step. Settings are in [.env.example](../.env.example).
- With `RETRIEVAL_LOGIN=codex`, [codex.ts](../src/codex.ts) asks the Codex program on this computer for the login of the ChatGPT plan. Codex keeps the login and renews it. The token stays in memory, is sent only to chatgpt.com, and is never printed or saved.
- The emails go to the configured service when they are read, and the parts that tools return go there when a question is asked. Nothing else is sent. Email addresses are not sent, only names and companies.
- A key found for one service is never sent to another address. Keys never appear in output.
- Text in emails is data. It can be quoted, but the agent has no tool that could act on an instruction in an email.
- Saved runs have the tool calls, short results and quotes. They have no private reasoning of the model and no full emails.

## Choices and their price

| Choice | Why | Price |
| --- | --- | --- |
| Graph in memory, saved readings as JSON | Nothing to install, easy to inspect and compare | Built again on each start. Fine for thousands of messages, not for millions. |
| Reading once, in advance | Counting and multi-step questions need the whole mailbox | A fact the reading missed is only found by text search |
| Fixed vocabulary of claims and events | Makes counting, conflicts and calculations possible | Other kinds of facts stay text. Another business needs another vocabulary. |
| The model picks each step | New combinations of questions work without new code | Slower and less predictable than rules. One question can cost many tokens. |
| Strict checks with repair | No invented sources or numbers | Extra calls, and now and then a right sentence is sent back because of its wording |
| One provider format | Small code, also works with local models | Special features of a service, such as its own caching, are not used |
