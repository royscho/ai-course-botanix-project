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
5. Open question: should the improved agent stay a general assistant (e.g. farm questions via read_table), or only search suppliers in the catalog?



task 2 - email graphs
1. the graph - entities and relations is the heart of this task. 
