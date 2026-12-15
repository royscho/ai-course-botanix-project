Settled decisions: [docs/decisions.md](docs/decisions.md). Steps and tests: [docs/plan.md](docs/plan.md).

task 1
- Baseline question set: several variations of the example question (quantity, origin, dry/raw), each run several times, since results vary between runs.
- D3: "1 kg of dry calendula from France" — does it really apply the filter? Expected $28.50; ignoring the origin gives $9.50 (Egypt). Replaces "D1 without an origin", which has the same answer as D1.
- Finding the optimal supplier list is deterministic, so the benchmark runs against known answers: a small reference script, separate from the agent, computes the expected answer for each question. It must reproduce D1's $23.85, and its numbers must match what the site shows (npm run dev, 127.0.0.1:4173). The check is an exact match. No ties exist in the 1,620 combinations checked; the script throws if one appears.

task 2
12. Decision: plain TypeScript core (loading, extraction, graph, tools), with only the answering agent (approach C) on Eve. Eve has evals with repeats, token usage, tool-call traces and a mock model, so task 1's eval setup is reused.

Question set for task 2 (draft answers, not confirmed yet; numbers are message IDs in emails.json):
1. Who is in charge of the Centella project for Shannel? Steph. Proof: 061, 063, 065.
2. Why was the Sage delivery late? The courier moved pickup PU-317 from 3 pm to noon and Michael agreed, but Diego's board still said 3 pm, so the van left without the box. No email shows that Michael told Diego or Anna. Proof: 066-072.
3. What do customers complain about most? Late deliveries, 11 of 30 complaints. Proof:
   - Late (11): 001, 013, 020, 029, 034, 039, 042, 045, 050, 054, 059
   - No stock (8): 006, 016, 022, 030, 038, 041, 044, 056
   - Packaging (4): 011, 033, 043, 049
   - Uneven quality (3): 019, 040, 053
   - Billing (2): 027, 046
   - No reply (2): 037, 055
4. How would losing Selssen as a supplier affect our sales to Buyfon? All 4 kg of fresh lemon balm a month is at risk, because Selssen is our only supplier of the seeds. Missing: price, seeds in storage, other suppliers. Proof: 002, 018, 031, 058.
5. Which plants did we run out of, and who couldn't buy them? Chamomile (Rivermill Blends, Roanwren), peppermint (Copperfinch, Greenflint), calendula (Dunefield), sage (Cairn Studio), lemon balm (Hazelcourt), holy basil (Birchloom). Proof: 006, 016, 022, 030, 038, 041, 044, 056.
6. When will Shannel's Centella be ready, and is 5 kg guaranteed? 20 April. 5 kg is a goal, not a promise. Proof: 060, 065.
7. How much lemon balm is left each month after Buyfon's order? About 2 kg: 600 seeds give about 6 kg (1 kg per 100 seeds, a planning estimate), minus 4 kg. Proof: 002, 018, 031.
8. What problems did customers have with lemon balm? Two late deliveries (Willow Arch, Fernwharf) and one with no stock (Hazelcourt). Proof: 020, 038, 050.
9. If Michael leaves, which contacts are affected? Selssen, the courier, and 15 customers who wrote to him. Writing to him doesn't prove he manages them. Proof: 002, 069, and 006, 013, 019, 022, 029, 033, 037, 039, 041, 043, 045, 049, 053, 055, 059.
10. Why was Brindleworks' peppermint late? The emails don't say. Only the complaint exists: 001.

Compared with the list in toughts.md:
- Kept: Q1-Q4, Q6 (now 5), Q10 (now 9, with Michael).
- Removed: Q5 (no complaint has a reply in the data, so the answer is everyone), Q7 (like question 1), Q8 (overlaps with 3; only the sage delay is explained), Q9 (only two emails).
- Added: 6, 7, 8, 10.

Still to decide:
- Is Alder House's "What happened yesterday?" (072) a complaint? Not counted now; with it, late deliveries are 12 of 31.
- No two real emails clearly contradict each other, so conflicts need a few made-up test emails, kept apart from the real data.
- Show Dor the changes.

open items (as of 2026-12-14)
- Choose real plants and quantities for H1–H3 from the site.
- Clean up toughts.md: task 1 item 5 is mostly closed by item 6.
