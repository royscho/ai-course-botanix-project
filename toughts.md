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
6. Open question: should the improved agent stay a general assistant (e.g. farm questions via read_table), or only search suppliers in the catalog?



task 2 - email graphs
1. the graph - entities and relations is the heart of this task. 
