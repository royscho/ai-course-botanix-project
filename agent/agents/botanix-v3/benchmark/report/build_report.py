"""Rebuild the comparison HTML from the published numeric snapshot."""
import html, json, statistics as st
from pathlib import Path

HERE = Path(__file__).parent
runs = json.loads((HERE / "metrics.json").read_text(encoding="utf-8"))
e = html.escape
k = lambda v: f"{v/1000:,.1f}K"
med = lambda rows, f: st.median(f(r) for r in rows)
tok = lambda r: r["inputTokens"]
fresh = lambda r: r["inputTokens"] - r["cacheReadTokens"]
sec = lambda r: r["durationMs"] / 1000
good = lambda rows: sum(r["correct"] for r in rows)

# v2 saved runs with v3's settings (low effort, 4 steps): the grid cell for D1-D5, the final test for H1-H3.
v2 = [r for r in runs["v2-copy"] if r["question"][0] == "H" or (r["reasoning"] == "low" and r["maxSteps"] == "4")]
all3 = runs["final"]
v3 = [r for r in all3 if r["question"] != "F1"]
f1 = [r for r in all3 if r["question"] == "F1"]
first = runs["browser-on-demand"]  # first v3 design, replaced
first_f1 = [r for r in first if r["question"] == "F1"]
first = [r for r in first if r["question"] != "F1"]
assert len(v2) == len(v3) == 24, (len(v2), len(v3))
cut = round(100 * (1 - med(v3, tok) / med(v2, tok)))

def table(heads, rows):
    h = "".join(f'<th class="{"r" if i else ""}">{e(x)}</th>' for i, x in enumerate(heads))
    b = "".join("<tr>" + "".join(f'<td class="{"r" if i else ""}">{e(str(x))}</td>' for i, x in enumerate(r)) + "</tr>" for r in rows)
    return f"<table><thead><tr>{h}</tr></thead><tbody>{b}</tbody></table>"

summary = table(["All 8 questions × 3 runs", "v2 (saved runs)", "v3"], [
    ["Correct answers", f"{good(v2)}/24", f"{good(v3)}/24"],
    ["Input tokens per run (median)", k(med(v2, tok)), k(med(v3, tok))],
    ["of which not cached (median)", k(med(v2, fresh)), k(med(v3, fresh))],
    ["Seconds per run (median)", f"{med(v2, sec):.1f}", f"{med(v3, sec):.1f}"],
    ["Tools sent on every request", 38, 4],
])
qrows = []
for q in sorted({r["question"] for r in v3}):
    a, b = ([r for r in v if r["question"] == q] for v in (v2, v3))
    qrows.append([q, f"{good(a)}/{len(a)}", k(med(a, tok)), f"{good(b)}/{len(b)}", k(med(b, tok)), f"{med(b, lambda r: r['modelCalls']):g}", f"{med(b, sec):.1f}"])
questions = table(["Question", "v2: correct", "v2: tokens", "v3: correct", "v3: tokens", "v3: model calls", "v3: seconds"], qrows)
designs = table(["Design", "Tools sent", "Normal questions", "Catalog tools down", "Tokens (median)"], [
    ["v2: browser always loaded", 38, f"{good(v2)}/24", "not tested", k(med(v2, tok))],
    ["First v3: browser on demand", 10, f"{good(first)}/24", f"{good(first_f1)}/{len(first_f1)}", k(med(first, tok))],
    ["Final v3: catalog only", 4, f"{good(v3)}/24", f"{good(f1)}/{len(f1)}", k(med(v3, tok))],
])
style = (HERE / "style.html").read_text()

page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Botanix supplier agent v3: only the tools it needs</title>
{style}</head><body>
<h1>Botanix supplier agent v3: only the tools it needs</h1>
<p>v3 answered <b>{good(v3)} of 24</b> normal runs correctly, the same as v2, with <b>{cut}% fewer input tokens</b>. When the catalog is unreachable it says so and gives no price, in <b>{good(f1)} of {len(f1)}</b> runs.</p>
<p class="muted">Only v3 was run for this report. v2's numbers are its saved runs with the same settings (low effort, 4 steps).</p>
<div class="cards">
 <div class="card"><div class="muted">Correct, normal questions</div><div class="big">{good(v3)}/24</div><div class="muted">v2: {good(v2)}/24</div></div>
 <div class="card"><div class="muted">Input tokens per run (median)</div><div class="big">{k(med(v3, tok))}</div><div class="muted">v2: {k(med(v2, tok))}</div></div>
 <div class="card"><div class="muted">Catalog down: says so, no price</div><div class="big">{good(f1)}/{len(f1)}</div><div class="muted">v2: not tested</div></div>
</div>
<section><h2>What changed from v2</h2><ul>
 <li><b>Always loaded:</b> cheapest_quote and get_offers, plus eve__search and eve__tool, which reach on-demand tools.</li>
 <li><b>On demand:</b> read_table (farm records).</li>
 <li><b>Removed:</b> the browser, web_fetch, bash, read_file, write_file and agent. The browser, web_fetch and bash could reach other websites; no test question needs the others.</li>
 <li><b>When the catalog fails:</b> the code retries once, then the agent says it cannot reach the catalog and gives no price.</li>
</ul></section>
<section><h2>v2 vs v3</h2>{summary}
<p class="muted">The median input was smaller for v3, while the median uncached input was larger. Cached tokens are usually cheaper, so fewer tokens may not mean a lower cost. The cause was not tested.</p></section>
<section><h2>Every normal question</h2>{questions}</section>
<section><h2>Why the browser was removed</h2>{designs}
<p>The catalog-down test (F1) asks D1's question while the catalog tools cannot connect. In the first v3 design the model had to find the browser and work out the price itself. It ran out of steps in five of six runs (three with a limit of 4, two with 10) and gave a wrong total in the other. The final v3 withholds the quote to avoid an order based on an unverified price.</p>
<p class="muted">F1 used different grading rules. The first design had to find the $23.85 answer. The final design had to report the outage and withhold the price.</p></section>
<section><h2>How this was measured</h2><ul>
 <li>Same normal questions, reference answers and model (gpt-6-luna-fast) as the Task 1 report. Each run is a fresh session.</li>
 <li>One correct reply from the first v3 design was misgraded. The phrase was added to the grader and all runs were re-graded; no v2 or old-agent grade changed.</li>
 <li>H1–H3 had already been used for v2's final test, so they are no longer unseen questions.</li>
 <li>The retry was checked separately with a test server, not by the benchmark.</li>
 <li>The accompanying metrics.json contains {len(all3)} final v3 runs, {len(first) + len(first_f1)} earlier v3 runs and {len(v2)} saved v2 runs.</li>
</ul></section>
</body></html>"""
(HERE / "report.html").write_text(page)
print(good(v2), good(v3), k(med(v2, tok)), k(med(v3, tok)), k(med(v2, fresh)), k(med(v3, fresh)), cut)
