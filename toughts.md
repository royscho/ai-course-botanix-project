task 1
1. Let's create a new agent and use the original one as base line.
2. In the final presentation we will display the modifications and the improvemtns per each change.
3. Definition of success: run a set of baseline questions on both the original agent and the improved agent we create. The goal is to show that, across all the questions, we improved by X percent (quality/accuracy) and by Y run time relative to the original agent.
4. Improvement ideas for the agent:
   - Trim what the agent carries on every call: remove dead tools (most return "service not connected") and unrelated skills. Measure the "hi" request before and after (baseline: 37.3K input tokens).
   - Focused instructions: tell the agent who it is, where the Field & Petal catalog is, and what it must not do (the baseline run searched Google/Bing and never opened the supplier site).
   - Read the site more cheaply: browsing and clicking like a human is the expensive part; check whether we can get only the information we need from the site.
   - Do the calculation in code, not in the model: the cheapest combination across suppliers, including unit conversion (g/kg).
   - Proof in the answer: show which supplier and which page each price came from.
   - Limits: a maximum number of steps, and stop once there is enough information.
   - Model and reasoning level: change these last, so each improvement can be attributed to a single change.
     - Research the optimal reasoning effort level: run the baseline question set at each level (low / medium / high) and compare accuracy, tokens and run time. Find the lowest level that keeps accuracy, and show the trade-off as a chart in the presentation.
   - Baseline question set: several variations of the example question (quantity, origin, dry/fresh), each run several times, since results vary between runs.
   - Each improvement gets its own benchmark: run the baseline question set with only that change applied and compare it to the baseline. Only improvements that actually help go into the final solution.
5. Planning points still to decide:
   - What counts as a real improvement: a rule decided in advance. Can we trade some accuracy for token savings? What minimum gain counts, so we don't decide based on run-to-run noise?
   - What counts as a correct answer: only the total, or also the suppliers and quantities? Partial credit? This decides how the agent must phrase its answer so it can be checked automatically.
   - Runs per question and how to summarize: results vary between runs. Decide how many runs, and whether to report mean, median and/or spread.
   - Run budget: a baseline run costs ~560K tokens. Questions x runs x versions adds up fast; check the ChatGPT subscription can handle it without hitting usage limits.
   - Fixed environment: record commit, model, reasoning level and Eve version for every run, so comparisons are fair.
   - Interacting improvements: separate benchmarks don't show what happens when improvements are combined. Decide whether to stack them incrementally, and run the full combination at the end.
   - Development vs. held-out questions: tuning on the same questions we test on "teaches the test". Keep some questions unseen until the final run.
   - Where results are stored: one consistent format, e.g. a file per run in the repo, used to build the presentation charts.
   - Roles and timeline: who owns each part, and the deadline.
6. Decisions so far:
   - Correct answer: full success only — total, suppliers and quantities must all be exact. No partial credit. Still log the stage where each failure happened (didn't find the site / read wrong offers / wrong calculation) for diagnosis.
   - Real improvement: by default, a change that lowers accuracy is rejected, but the final call is made from data. The benchmark shows success rate, tokens and time side by side. Borderline cases (e.g. 5/5 -> 4/5) get an extra round of 15-20 runs on that change only before deciding.
   - Baseline scope: a reduced baseline of 5 questions x 3 runs (~8.4M tokens at 560K per run). Expand once the agent is cheaper.
   - Held-out questions (proposed): write 3 extra questions with answers now, but don't run them until the final run.
   - Environment and results (proposed): commit, model, reasoning level and Eve version recorded automatically; results in results/, one file per version, one row per run.
   - First improvement: trimming tools. Since the agent may still fail to reach the site after this step, measure its effect on fixed overhead ("hi" tokens) and tokens per step, not only total tokens.
   - Improvement order (first make it work, then make it cheap, then tune):
     1. Trim tools.
     2. Focused instructions — should unlock accuracy (agent reaches the site).
     3. Calculation in code — by then we know whether it reads offers correctly and only fails at math.
     4. Cheaper site reading — likely the biggest token saving; easier once a working version exists.
     5. Proof in the answer + runtime sanity checks — both answer Botanix's request to see where each number came from; cheap once the rest works.
     6. Step limits — tune once we know how many steps a healthy run needs.
     7. Model and reasoning level — last.
   - Detecting wrong answers — both:
     - In the benchmark (answer known) — part of the measurement tool, ready before improvement 1: compare the agent's answer to the expected total, suppliers and quantities, using a fixed final-answer format so it can be checked automatically. Use the agent's tool-call trace to find the failure stage (e.g. never opened 127.0.0.1:4173).
     - At runtime (answer unknown) — part of improvement 5: sanity checks in code — every supplier exists in the catalog; quantities add up to the request; no supplier exceeds its stock; origin and form (dry) match; prices match what was read from the site and the total is their sum. These catch "completely wrong" answers (the baseline's ~€106 from François Nature fails the first check). They don't catch a valid but not-cheapest answer — that needs our own cheapest-combination calculation (improvement 3).
   - Agent scope: suppliers only. The improved agent only searches suppliers in the Field & Petal catalog, so tool trimming (improvement 1) may also remove read_table and the farm lines in instructions.md. Basis: the brief and the repo README define the task as supplier exploration; farm questions appear only in the original instructions and read_table, with no explanation.
7. Baseline question set (draft — plants and quantities still to be chosen from the site):
   - Development questions (5):
     - D1: "i want 2kg of dry centella from france. which suppliers will give me the cheapest deal?" — the brief's question, known answer $23.85.
     - D2: a small quantity one supplier can cover alone (e.g. 300g of another plant) — does the agent overcomplicate when no combination is needed?
     - D3: same plant and quantity as D1, without an origin — does it really apply the filter? The answer should differ from D1.
     - D4: a quantity larger than all available stock (e.g. 20kg) — does it say "not enough" instead of inventing an answer?
     - D5: an origin no supplier offers for that plant — a correct negative answer.
   - Held-out questions (3), not run until the final run:
     - H1: another plant that requires combining several suppliers — combining wasn't learned only on centella.
     - H2: different phrasing — other units (grams instead of kg), informal wording or a typo — robustness to phrasing.
     - H3: origin combined with a borderline quantity — a complex case combining several things.
   - D4 and D5 matter most: an agent that invents an answer when there is none is more dangerous than one that fails openly.
   - Finding the optimal supplier list is deterministic, so the benchmark runs against known answers: a small reference script, separate from the agent, computes the expected answer for each question. It must reproduce D1's $23.85, and its numbers must match what the site shows (npm run dev, 127.0.0.1:4173). The check is an exact match. Open: if two combinations cost exactly the same, does either count as correct?



task 2 - email graphs
1. the graph - entities and relations is the heart of this task. 
