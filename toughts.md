task 1
1. Let's create a new agent and use the original one as base line.
2. In the final presentation we will display the modifications and the improvemtns per each change.
3. Definition of success: run a set of baseline questions on both the original agent and the improved agent we create. The goal is to show that, across all the questions, we improved by X percent (quality/accuracy) and by Y run time relative to the original agent.
   - review: add tokens as a success metric; the brief's main ask is token cost (500K+ -> <50K). Report accuracy, input tokens and time.
4. Improvement ideas for the agent:
   - Trim what the agent carries on every call: remove dead tools (most return "service not connected") and unrelated skills. Measure the "hi" request before and after (baseline: 37.3K input tokens).
     - review: confirmed. "hi": 37.3K -> 4.6K after removing the ~90 dead tools and 20 skills. read_table and web_fetch work, so they are deferred, not removed.
   - Focused instructions: tell the agent who it is, where the Field & Petal catalog is, and what it must not do (the baseline run searched Google/Bing and never opened the supplier site).
     - review: confirmed. D1: reached the site 0/3 -> 3/3, correct 0/3 -> 2/3. Web search allowed only when the user explicitly asks.
   - Read the site more cheaply: browsing and clicking like a human is the expensive part; check whether we can get only the information we need from the site.
     - review: confirmed. One plant page holds every offer (price, unit, stock, form, origin), so one HTTP request can replace 10-23 browsing steps.
   - Do the calculation in code, not in the model: the cheapest combination across suppliers, including unit conversion (g/kg).
     - review: incomplete. The real trap is the volume discount: each extra 100 g takes 1% off that supplier's whole line, up to 5%, and each line is rounded. Unit conversion alone gives wrong answers. Evidence: one D1 run picked Alder Creek ($4/100 g = $40/kg) over Stone Mill ($10/500 g = $20/kg).
   - Proof in the answer: show which supplier and which page each price came from.
     - review: mostly done by the focused instructions (answers link the catalog pages). What is left is checking the proof in code.
   - Limits: a maximum number of steps, and stop once there is enough information.
     - review: Eve has no max-steps setting, only a token budget (limits.sessionUsage). A step cap must be built. Likely less important once get_offers needs ~3 steps.
   - Model and reasoning level: change these last, so each improvement can be attributed to a single change.
     - Research the optimal reasoning effort level: run the baseline question set at each level (low / medium / high) and compare accuracy, tokens and run time. Find the lowest level that keeps accuracy, and show the trade-off as a chart in the presentation.
   - Baseline question set: several variations of the example question (quantity, origin, dry/fresh), each run several times, since results vary between runs.
     - review: the site has Raw/Dry, not fresh. Question set is in agent/benchmark/questions.json.
   - Each improvement gets its own benchmark: run the baseline question set with only that change applied and compare it to the baseline. Only improvements that actually help go into the final solution.
5. Planning points still to decide:
   - What counts as a real improvement: a rule decided in advance. Can we trade some accuracy for token savings? What minimum gain counts, so we don't decide based on run-to-run noise?
   - What counts as a correct answer: only the total, or also the suppliers and quantities? Partial credit? This decides how the agent must phrase its answer so it can be checked automatically.
   - Runs per question and how to summarize: results vary between runs. Decide how many runs, and whether to report mean, median and/or spread.
   - Run budget: a baseline run costs ~560K tokens. Questions x runs x versions adds up fast; check the ChatGPT subscription can handle it without hitting usage limits.
     - review: measured ~720K per baseline run (684K, 752K, 713K). Runs vary a lot (v2 after trimming: 82K-610K), so report median and range.
   - Fixed environment: record commit, model, reasoning level and Eve version for every run, so comparisons are fair.
   - Interacting improvements: separate benchmarks don't show what happens when improvements are combined. Decide whether to stack them incrementally, and run the full combination at the end.
   - Development vs. held-out questions: tuning on the same questions we test on "teaches the test". Keep some questions unseen until the final run.
   - Where results are stored: one consistent format, e.g. a file per run in the repo, used to build the presentation charts.
   - Roles and timeline: who owns each part, and the deadline.
6. Decisions so far:
   - Correct answer: full success only — total, suppliers and quantities must all be exact. No partial credit. Still log the stage where each failure happened (didn't find the site / read wrong offers / wrong calculation) for diagnosis.
   - Real improvement: by default, a change that lowers accuracy is rejected, but the final call is made from data. The benchmark shows success rate, tokens and time side by side. Borderline cases (e.g. 5/5 -> 4/5) get an extra round of 15-20 runs on that change only before deciding.
   - Baseline scope: a reduced baseline of 5 questions x 3 runs (~8.4M tokens at 560K per run). Expand once the agent is cheaper.
     - review: done: D1 x 3; D2-D5 x 1 each (decided to save budget).
   - Held-out questions (proposed): write 3 extra questions with answers now, but don't run them until the final run.
   - Environment and results (proposed): commit, model, reasoning level and Eve version recorded automatically; results in results/, one file per version, one row per run.
   - First improvement: trimming tools. Since the agent may still fail to reach the site after this step, measure its effect on fixed overhead ("hi" tokens) and tokens per step, not only total tokens.
   - Improvement order (first make it work, then make it cheap, then tune):
     1. Trim tools.
     2. Focused instructions — should unlock accuracy (agent reaches the site).
     3. Calculation in code — by then we know whether it reads offers correctly and only fails at math.
        - review: swapped with 4: get_offers first gives the calculator exact data, so the model never copies prices by hand.
     4. Cheaper site reading — likely the biggest token saving; easier once a working version exists.
     5. Proof in the answer + runtime sanity checks — both answer Botanix's request to see where each number came from; cheap once the rest works.
        - review: most sanity checks come free once the calculator works from real catalog data; merge into the calculator.
     6. Step limits — tune once we know how many steps a healthy run needs.
     7. Model and reasoning level — last.
   - Detecting wrong answers — both:
     - In the benchmark (answer known) — part of the measurement tool, ready before improvement 1: compare the agent's answer to the expected total, suppliers and quantities, using a fixed final-answer format so it can be checked automatically. Use the agent's tool-call trace to find the failure stage (e.g. never opened 127.0.0.1:4173).
     - At runtime (answer unknown) — part of improvement 5: sanity checks in code — every supplier exists in the catalog; quantities add up to the request; no supplier exceeds its stock; origin and form (dry) match; prices match what was read from the site and the total is their sum. These catch "completely wrong" answers (the baseline's ~€106 from François Nature fails the first check). They don't catch a valid but not-cheapest answer — that needs our own cheapest-combination calculation (improvement 3).
   - Agent scope: suppliers only. The improved agent only searches suppliers in the Field & Petal catalog, so tool trimming (improvement 1) may also remove read_table and the farm lines in instructions.md. Basis: the brief and the repo README define the task as supplier exploration; farm questions appear only in the original instructions and read_table, with no explanation. Confirmed: task 1 has no farm questions, only suppliers.
   - review: missing: ~95% of input tokens are cache reads. The course target counts all input tokens, so report total input with the cached share alongside.
   - review: missing: Eve hides the browser tools behind eve__search, one reason the baseline never opened the site.
7. Baseline question set (draft — plants and quantities still to be chosen from the site):
   - Development questions (5):
     - D1: "i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?" — the brief's question, known answer $23.85.
     - D2: a small quantity one supplier can cover alone (e.g. 300g of another plant) — does the agent overcomplicate when no combination is needed?
     - D3: same plant and quantity as D1, without an origin — does it really apply the filter? The answer should differ from D1.
       - review: centella without origin gives the same answer as D1 ($23.85), so it tests nothing. Replaced with 2 kg dry calendula from France ($57 vs $28.50 without the filter).
     - D4: a quantity larger than all available stock (e.g. 20kg) — does it say "not enough" instead of inventing an answer?
     - D5: an origin no supplier offers for that plant — a correct negative answer.
   - Held-out questions (3), not run until the final run:
     - H1: another plant that requires combining several suppliers — combining wasn't learned only on centella.
     - H2: different phrasing — other units (grams instead of kg), informal wording or a typo — robustness to phrasing.
     - H3: origin combined with a borderline quantity — a complex case combining several things.
   - D4 and D5 matter most: an agent that invents an answer when there is none is more dangerous than one that fails openly.
   - Finding the optimal supplier list is deterministic, so the benchmark runs against known answers: a small reference script, separate from the agent, computes the expected answer for each question. It must reproduce D1's $23.85, and its numbers must match what the site shows (npm run dev, 127.0.0.1:4173). The check is an exact match. Open: if two combinations cost exactly the same, does either count as correct?
     - review: done: agent/benchmark/reference.mjs reproduces $23.85. Ties: any cheapest valid combination counts; the current question set has none.



task 2 - email graphs
1. the graph - entities and relations is the heart of this task. 
2. Dataset reality: emails.json has only 42 threads / 56 messages (~8K chars, a few thousand tokens), Jan–Apr 2020, 41 addresses across 35 domains. Every message has in_reply_to, so thread structure comes straight from the data. At this size, an LLM reading all emails directly would likely beat any graph; the graph earns its place at scale and for multi-hop questions (e.g. Selssen -> supplies X -> X sold to Buyfon).
3. Decision: design for thousands of emails (as in the brief), not just the 56 we have. Extraction cost per email matters, so as much as possible should be done in code.
4. Proving scale: measure extraction cost (tokens, time) per email and cost per question on the 56 emails, and extrapolate to thousands. Generating a larger synthetic dataset is an optional extra if time allows (caveat: LLM-generated emails may be easier than real ones).
5. Question set (graph entities and relations are derived from these questions, not from "everything we can extract"):
   - From the brief:
     - Q1: Who is in charge of the Centella project for Shannel? — fact lookup (person -> in charge of -> project -> for -> customer)
     - Q2: Why was the Sage delivery late? — cause (event -> caused by -> something)
     - Q3: What do customers complain about most? — aggregation across many emails (customer -> complains about -> topic, then count)
     - Q4: How would losing Selssen as a supplier affect our sales to Buyfon? — multi-hop impact (supplier -> supplies -> product -> sold to -> customer)
   - Added (chosen after checking thread subjects; answers not checked yet):
     - Q5: Which customers are still waiting for a reply from us? — status / open vs. closed; partly detectable in code via in_reply_to
     - Q6: Which products did we fail to supply, and to whom? — aggregation + relations (several stockout threads)
     - Q7: Who is our contact person for customer X? — fact lookup; checks the graph's basics (person -> handles -> customer)
     - Q8: Which delivery problems recur, and what causes them? — aggregation + cause (late deliveries, damaged packaging, courier)
     - Q9: Which billing disputes are open? — aggregation + status (double freight charge, invoice rate)
     - Q10: If employee Y leaves, which customers and suppliers are affected? — multi-hop impact, on people instead of suppliers
   - X and Y in Q7 and Q10 are chosen when we read the emails.
   - Requirements these questions add: time on every relation ("latest", "still", "recurring"), and status on commitments/issues (open/closed).
   - Recurring entity types: person, organization (supplier/customer/courier), product/plant, project, event (delay, complaint, decision, billing dispute), and email as evidence.
   - Unlike task 1, there is no deterministic answer: we decide the correct answer and the supporting emails for each question by reading the emails.
6. Graph schema (draft):
   - Entities (code = extracted by code, LLM = needs the model):
     - Email — code (already in the data)
     - Person — code from addresses; LLM when mentioned only by name in the body
     - Organization (supplier / customer / courier) — code from domain; LLM for its role and for organizations mentioned only by name
     - Product — code from a closed list (7 plants), or LLM
     - Project — LLM
     - Event (delay, complaint, stockout, billing dispute, decision) — LLM; the expensive part
   - Relations:
     - Person -works_for-> Organization (Q7, Q10)
     - Person -handles-> Organization / Project (Q1, Q7, Q10)
     - Organization -supplies-> Product (Q4, Q6)
     - Organization -buys-> Product (Q4, Q6)
     - Event -about-> Product / Organization (Q2, Q3, Q6, Q8, Q9)
     - Event -caused_by-> Event / Organization (Q2, Q8)
     - Email -replies_to-> Email (Q5; code, from in_reply_to)
     - Every relation -evidence-> Email (all questions; this is the proof Botanix requires)
   - Principles:
     - Proof is part of the structure: every relation points to the email(s) it came from, with a date. Answers come with an email chain, and conflicts (two emails disagreeing about the same relation) can be detected.
     - Events are nodes, not edges: they need a date, status (open/closed), cause and source email.
     - Whatever code can do, code does. The LLM reads each email once and extracts only what needs understanding of the text.
   - Decision: event types come from a closed list with "other" (e.g. late delivery, damaged packaging, quality, stockout, billing, no response). Track how many events fall into "other"; if many, extend the list.
   - Decision: entity resolution (same person/organization under different names — address vs. first name in the body, domain vs. name only, e.g. Shannel has no domain) is a combination: code rules first (e.g. match a first name to the sender/recipient addresses of that email), and the LLM only when the code isn't sure (e.g. two people with the same name, an organization mentioned only by name). Track how often the LLM is needed, since it drives the per-email cost.
7. Answering questions — decision: approach C, an LLM with a few (4-6) high-level tools (e.g. "events by type/organization/status", "what is connected to X via relation Y"). Graph traversal happens in code; the LLM chooses which tools to call and in what order.
   - Why: traversal in code is cheap, consistent, and can return missing or conflicting evidence explicitly. The LLM composing the steps handles new question types. The tool calls themselves are the "investigation steps" the README requires.
   - Rejected: A (fixed query per question type) — fails on new question types and the investigation steps must be built separately. B (one subgraph + one LLM call) — limited to the retrieval radius, weak investigation trace. D (LLM with low-level tools) — the task 1 lesson: many generic tools waste tokens and wander.
8. No answer: if there is no supporting evidence in the emails, the system answers that there is no answer, and does not guess. Add at least one question to the question set whose correct answer is "no answer", to test this (like D4/D5 in task 1).
9. Correct answer: an answer counts as correct if and only if it brings proof — the supporting emails — and the path (the graph path / investigation steps that led from the question to the answer). A correct conclusion without proof and path is a failure. The conclusion itself must of course also match the expected answer.
10. Conflicting evidence (two emails saying different things about the same thing) — decision: show both sides by default, ranked by three rules in code:
    1. A reply in the same thread (in_reply_to) beats what it replies to — it is almost certainly a correction.
    2. A first-hand source beats a guess (e.g. a supplier explaining its own delay beats a customer guessing why the delivery was late). Needs each organization's role in the graph (supplier / customer / employee).
    3. If neither decides, the later email (sent_at) is marked "more recent", but the conflict is still shown.
    - The answer states which side was chosen, by which rule, and cites both emails. This becomes part of the path required for a correct answer.
    - Available metadata: message_id, in_reply_to, sent_at, sender, to; thread_id, subject. No importance, cc, labels or attachments. "to" is too weak to rank by.
11. Language: TypeScript (same as the task 1 agent). networkx (Python) is out. Storage still open — an in-memory graph is enough even for thousands of emails; a graph database is likely unnecessary complexity. Proposal: in-memory graph saved to a JSON file (graphology or plain Maps).
12. Open: build the answering system (approach C) on Eve, like the task 1 agent, or as a standalone script? Eve: the team knows it, tools use the same defineTool + zod, and it already shows tool calls and token counts. Standalone: task 2 doesn't need the browser or most of Eve, and is easier to test. Decide after checking Eve's capabilities (npm install in agent/, look in node_modules/eve: docs, built-in eval, running without the chat UI).



open items (as of 2026-12-13)
task 1 — decisions:
- Two combinations with exactly the same price: does either count as a correct answer?
- Combined improvements: at the end, remove each improvement separately to measure how much it contributed?
- Still marked "proposed": held-out questions, and results/ with automatic environment recording.
task 1 — work:
- Choose real plants and quantities for D2–D5 and H1–H3 from the site.
- Reference script that computes the expected answers; must reproduce D1's $23.85.
- Check what Eve can do (npm install in agent/) — postponed.
- Measurement tool and baseline run (5 questions x 3 runs).
- The new agent: a separate folder or a branch?
task 2 — decisions:
- Eve or a standalone script (item 12) — depends on checking Eve.
- Graph schema is still a draft.
task 2 — work:
- Read the emails and set, for each of Q1–Q10, the correct answer, the emails that must appear in the proof, and the path.
- Choose X and Y for Q7 and Q10.
- Add at least one "no answer" question, and preferably one with conflicting evidence.
- Define the 4–6 tools: what each takes and returns.
shared:
- Roles and timeline.
- Confirm with the facilitator that task 2 should be designed for thousands of emails.
- Clean up toughts.md: "dry/fresh" in task 1 item 4 (not checked that a fresh form exists); task 1 item 5 is mostly closed by item 6.
