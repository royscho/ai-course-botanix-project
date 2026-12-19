# Final presentation: Two agents for Botanix

Based on the existing deck (9 slides). Task 1 numbers come from Nitai's v3 (`origin/nitai-solution`, `agent/agents/botanix-v3`).
About 10 minutes, three parts. For each task: what we learned, then the main improvements.

| Part | Presenter | Slides | Time |
|---|---|---|---|
| Title and opening | Dor | 1-2 | ~1.5 min |
| Task 1: supplier agent | Nitai | 3-5 | ~3.5 min |
| Task 2: questions about the emails | Roy | 6-8 | ~4 min |
| Closing: thanks and questions | Everyone | 9 | ~1 min |

The line that runs through the whole deck: **"The model understands. Code calculates and checks."**

---

## Title (Dor)

### Slide 1: Two agents for Botanix
**The model understands. Code calculates and checks.**

One agent finds the cheapest way to buy a plant from the suppliers. The other answers business questions from the emails, with proof for every answer.

| ![Dor Shwartz](assets/dor.jpg) | ![Nitai Shavit](assets/nitai.png) | ![Roy Schonberg](assets/roy.png) |
|:---:|:---:|:---:|
| **Dor Shwartz** | **Nitai Shavit** | **Roy Schonberg** |

---

## Opening (Dor)

### Slide 2: How we worked
- We started from shared planning, not code: `toughts.md` is the team's thinking document.
  - We defined success before building: correct answers, tokens and time, on the same questions.
  - We wrote development questions (D1-D5) and held-out questions (H1-H3) that did not run until the end.
  - Separate code computed the correct answers. Only an exact match counted, with no partial credit.
- We converged on the decisions, and each of us built a solution on our own branch. Every change was measured on its own.

---

## Task 1: supplier agent (Nitai)

### Slide 3: What we learned: the original agent was never right, and even on the right site it picked an expensive supplier
- **The request:** the cheapest way to buy a plant from the suppliers on the site.
- **0 of 10** correct answers for the original agent: D1 three times, D2-D5 and H1-H3 once each.
  - It searched the open web and never opened the supplier site.
  - It made up prices even when there was no stock (D4) or no such origin (D5).
- About 90 dead tools and 20 skills were sent at every step: "hi" alone cost 36.7K tokens.
- **Right site, wrong supplier** (2 kg of dry Centella from France):

| Supplier | Price on the site | Price per kg | Stock |
|---|---|---|---|
| Juniper & Row | $10 per kg | $10 | 1.5 kg |
| Stone Mill | $10 per 500 g | $20 | 1 kg |
| Alder Creek (the model's pick) | $4 per 100 g | $40 | 1 kg |

  - **The model alone:** Juniper & Row $14.25 plus Alder Creek $19.20, total **$33.45**.
  - **Code:** Juniper & Row $14.25 plus Stone Mill $9.60, total **$23.85**.
  - Code tried every split of the 2 kg within stock and the volume discount, and picked the cheapest.

### Slide 4: From 713K tokens and wrong to 2.5K and right (the Centella question, D1)

| Step | Input tokens (median) | Correct |
|---|---|---|
| Original agent (never opened the site) | 713K | 0/3 |
| Remove dead tools | 370K | 0/3 |
| Focused instructions: catalog only | 112K | 2/3 |
| `get_offers` tool: read the catalog over HTTP | 10.3K | 2/3 |
| `cheapest_quote` calculator: the math in code | 10.6K | 3/3 |
| v3: no browser, only 4 tools | **2.5K** | 3/3 |

- Each step is 3 runs of D1.
- Low reasoning is enough when code does the math. A 2-step limit broke D4; 4 steps were enough.

### Slide 5: Main improvements: from 0 to 24 correct answers out of 24
- **24 of 24** (D1-D5 and H1-H3, three times each).
- **About 170× fewer tokens per question:** median 417K before, 2.4K after (max 2.5K).
- **About 17× faster:** median 67 seconds before, 3.9 seconds after.
- **2 model calls per question.** 4 tools are sent; no browser, `bash` or `web_fetch`, which could reach other sites.
- **Catalog down (F1): 3 of 3.** The agent retried once, then said so without giving a price.
- **Surprise questions (S1-S10): 16 of 30.** The agent is strong on the kind of question it was built for. Asking by supplier name, by budget or about "the last harvest" is not supported.
- Note: the baseline is the median of its 10 runs (D1 three times, the rest once).

---

## Task 2: questions about the emails, with proof (Roy)

### Slide 6: What we learned: why was the sage delivery late?
- No single email answers it. The answer is spread over three conversations:
  - **With the customer:** delivery was promised for Tuesday, and it only came on Wednesday (MSG-066, 072).
  - **Inside Botanix:** the box was ready at 13:30, and the board said pickup at 15:00 (MSG-067, 071).
  - **With the courier:** the pickup moved to 12:00, and the van left at 12:00 (MSG-068, 069, 070).
- The conversations connect through something they share: the customer Alder House and the pickup PU-317.
- **Conclusion** (revealed on click): the pickup moved earlier, but the board kept the old time, so the van left before the box was ready.
- The lesson: choose the entities from the questions, and store only what each email says.

### Slide 7: Every answer needs email proof (with the dependency graph)
- **Before, only once:**
  - **Read:** the model extracts facts with a quote from each email, and code checks the quote is really in the email.
  - **Connect:** code builds a graph of people, companies, plants and events.
- **For every question:**
  - **Search:** the agent walks the graph with 6 tools: 5 for searching and 1 to submit.
  - **Check:** code rejects a step with no email, or with an email the agent never saw.
- Example paths:
  - "Who runs the project?": find → connections → answer.
  - "Why was the sage late?": find → events → connections → read_emails, 6 to 8 lookups.

**Dependency graph:** entities and relations from Roy's graph schema (`docs/graph.md` on `solution-roy`).

```mermaid
graph LR
  Person -- works for --> Organization
  Person -- emailed --> Person
  Person -- runs --> Project
  Project -- is for --> Organization
  Project -- delivers --> Product
  Organization -- supplies / only supplier of --> Product
  Organization -- buys --> Product
  Product -- grows into / is a form of --> Product
  Event -- about --> Product
  Event -- about / reported by --> Organization
  Event -- involves --> Person
  Event -- has --> Reference
  Event -- caused by --> Event
  Email -- answers --> Email
  Email -- mentions --> Reference
```

A real dependency chain from the emails, question 4: what happens if we lose Selssen?

```mermaid
graph LR
  S[Selssen] -- "only supplier of (MSG-002)" --> Seeds[lemon balm seeds, 600/month]
  Seeds -- "grows into, 1 kg per 100 seeds, estimate (MSG-018)" --> LB[fresh lemon balm]
  B[Buyfon] -- "buys 4 kg/month (MSG-031, MSG-058)" --> LB
```

- All of Buyfon's 4 kg a month is at risk. Every arrow carries an email and a quote.

### Slide 8: Main improvements: the graph is more accurate, and pays off with more emails
- **30 of 30** correct and with proof, with the graph.
- **22 of 30** when the model reads all the emails at once.
- With 56 emails the graph still costs more and is slower: 18 seconds against 10.

| Emails | All emails, tokens per question | Graph, tokens per question |
|---|---|---|
| 56 | 6.2K | 8.8K |
| 120 | 12.1K | 8.4K |
| 240 | 23.0K | 11.3K |

- Break-even is at about 85 emails. Building the graph costs about 1.9K tokens per email, once.
- At 120 and 240, made-up emails were added, with an early version of the graph and few runs.
- **3 new questions, written after the agent was finished: 9 of 9.**

---

## Closing (everyone)

### Slide 9: Two accurate agents, with answers you can check
- **24 of 24:** the supplier agent, with about 170× fewer tokens (2.4K per question).
- **30 of 30:** the email agent, with proof for every answer.
- **New questions:**
  - Email agent: 9 of 9.
  - Supplier agent: 16 of 30 surprise questions, and 3 of 3 when the catalog is down.
- "The model understands. Code calculates and checks." It worked in both tasks, and we can carry it to the next agent.
- **Next step:** more new questions and more real emails.
- Thank you. Questions?
