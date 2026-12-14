"""Build the Task 1 report (report.html) from runs.json; print it to report.pdf with Chrome:
python3 benchmark/report/build_report.py && "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  --headless --no-pdf-header-footer --print-to-pdf=benchmark/report/report.pdf benchmark/report/report.html
"""
import html, json, math, statistics as st
from pathlib import Path

HERE = Path(__file__).parent
runs = json.loads((HERE / "runs.json").read_text())
final = lambda r: "final" in r["phase"]
med = lambda rows, f: st.median(r[f] for r in rows)
k = lambda v: f"{v/1000:,.1f}K" if v >= 1000 else f"{v:,.0f}"
e = html.escape

old = [r for r in runs if r["agent"] == "Old agent" and final(r)]
new = [r for r in runs if r["agent"] == "New agent" and final(r)]
oc, nc = sum(r["correct"] for r in old), sum(r["correct"] for r in new)
ot, nt = med(old, "input_tokens"), med(new, "input_tokens")
cut = round(1000 * (1 - nt / ot)) / 10

journey = {}
for r in runs:
    if r["question"] == "D1" and "journey" in r["phase"]:
        journey.setdefault((r["step"], r["version"]), []).append(r)
journey = [(v, rows) for (_, v), rows in sorted(journey.items())]

questions = sorted({r["question"] for r in runs if final(r)})
order = {"low": 0, "medium": 1, "high": 2}
grid = {}
for r in runs:
    if r["phase"] == "effort test":
        grid.setdefault((r["effort"], int(r["max_steps"])), []).append(r)
grid = sorted(grid.items(), key=lambda kv: (order[kv[0][0]], kv[0][1]))

# Log-scale bar chart of D1 tokens per version.
W, left, bh, gap, room = 760, 190, 28, 12, 150
lo, hi = math.log10(5000), math.log10(max(med(rows, "input_tokens") for _, rows in journey) * 1.1)
x = lambda v: left + (math.log10(v) - lo) / (hi - lo) * (W - left - room)
H = len(journey) * (bh + gap) + 30
bars = []
for i, (v, rows) in enumerate(journey):
    t = med(rows, "input_tokens"); y = i * (bh + gap) + 14
    c = sum(r["correct"] for r in rows)
    fill = "#b9b5ab" if rows[0]["step"] == 0 else "#c96442"
    bars.append(f'<text x="0" y="{y+bh/2+4}">{e(v)}</text><rect x="{left}" y="{y}" width="{x(t)-left:.1f}" height="{bh}" rx="3" fill="{fill}"/>'
                f'<text x="{x(t)+6:.1f}" y="{y+bh/2+4}" class="val">{k(t)} · {c}/{len(rows)} correct</text>')
ref = x(50000)
axis = "".join(f'<text x="{x(v):.1f}" y="{H-2}" text-anchor="middle">{k(v)}</text>' for v in (10000, 50000, 100000, 500000))
chart = (f'<svg width="{W}" height="{H+6}" role="img" aria-label="Median tokens per D1 run by version, log scale">{"".join(bars)}'
         f'<line x1="{ref:.1f}" x2="{ref:.1f}" y1="8" y2="{H-16}" stroke="#888" stroke-dasharray="4 3"/>'
         f'<text x="{ref+4:.1f}" y="9">target 50K</text>{axis}</svg>')

def row(cells, cls=None):
    return "<tr>" + "".join(f'<td class="{c or ""}">{e(str(v))}</td>' for v, c in zip(cells, cls or [None] * len(cells))) + "</tr>"

jt = "".join(row([v, f"{sum(r['correct'] for r in rs)}/{len(rs)}", k(med(rs, 'input_tokens')), f"{med(rs, 'model_calls'):g}", f"{med(rs, 'seconds'):.1f}"],
                 [None, "r", "r", "r", "r"]) for v, rs in journey)
qt = ""
for q in questions:
    o = [r for r in old if r["question"] == q]; n = [r for r in new if r["question"] == q]
    qt += row([q, f"{sum(r['correct'] for r in o)}/{len(o)}", k(med(o, 'input_tokens')), f"{sum(r['correct'] for r in n)}/{len(n)}", k(med(n, 'input_tokens'))],
              [None, "r bad", "r", "r good" if all(r["correct"] for r in n) else "r bad", "r"])
gt = ""
for (eff, ms), rs in grid:
    c = sum(r["correct"] for r in rs)
    fails = {}
    for r in rs:
        if not r["correct"]:
            fails[f"{r['question']} {r['failure']}"] = fails.get(f"{r['question']} {r['failure']}", 0) + 1
    ftxt = "; ".join(f"{kk} (×{v})" if v > 1 else kk for kk, v in fails.items()) or "none"
    tone = "ok" if c == len(rs) else ("warn" if c >= len(rs) - 1 else "bad")
    gt += row([f"{eff} · {ms}", f"{c}/{len(rs)}", k(med(rs, 'input_tokens')), f"{med(rs, 'seconds'):.1f}", ftxt], [None, f"r cell {tone}", "r", "r", None])

page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Botanix supplier agent: before vs after</title>
<style>
 @page {{ size: A4; margin: 16mm; }}
 body {{ font-family: -apple-system, "Helvetica Neue", Arial, sans-serif; color: #1f1e1d; font-size: 12px; line-height: 1.45; }}
 h1 {{ font-family: Georgia, serif; font-weight: 400; font-size: 26px; margin: 0 0 6px; }}
 h2 {{ font-size: 15px; margin: 22px 0 6px; }}
 .muted {{ color: #6b6a68; font-size: 11px; }}
 .cards {{ display: flex; gap: 10px; margin: 14px 0; }}
 .card {{ flex: 1; border: 1px solid #ddd9d0; border-radius: 8px; padding: 10px 12px; background: #faf9f5; }}
 .big {{ font-family: Georgia, serif; font-size: 24px; margin: 2px 0; }}
 table {{ border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }}
 th, td {{ text-align: left; padding: 4px 6px; border-bottom: 1px solid #e6e2d9; }}
 th {{ color: #6b6a68; font-weight: 600; font-size: 11px; }}
 .r {{ text-align: right; }} .good {{ color: #2f7d4f; }} .bad {{ color: #b3261e; }}
 .cell {{ text-align: center; font-weight: 600; }} .cell.ok {{ background: #e3f1e7; }} .cell.warn {{ background: #fbf0d6; }} .cell.bad {{ background: #f7e0de; }}
 svg text {{ font-size: 11px; fill: #6b6a68; }} svg text.val {{ fill: #1f1e1d; }}
 ol, ul {{ margin: 4px 0 10px; padding-left: 18px; }} li {{ margin-bottom: 3px; }}
 dl {{ display: grid; grid-template-columns: max-content 1fr; gap: 2px 10px; font-size: 11px; margin: 0 0 8px; }} dt {{ font-weight: 600; }} dd {{ margin: 0; color: #6b6a68; }}
 section {{ break-inside: avoid; }}
</style></head><body>
<h1>Botanix supplier agent: before vs after</h1>
<p>The new agent answered <b>{nc}</b> of <b>{len(new)}</b> test runs correctly; the old agent answered <b>{oc}</b> of <b>{len(old)}</b>. A typical run now uses <b>{cut}%</b> fewer tokens.</p>
<p class="muted">Task 1: find the cheapest supplier mix in the Field &amp; Petal catalog. Tokens are all input tokens sent to the model per run, cached or not, as in the brief.</p>
<div class="cards">
 <div class="card"><div class="muted">Correct answers, all test questions</div><div class="big">{round(100*nc/len(new))}%</div><div class="muted">Old agent: {round(100*oc/len(old))}%</div></div>
 <div class="card"><div class="muted">Tokens per run (median)</div><div class="big">{k(nt)}</div><div class="muted">Old agent: {k(ot)}. Brief's target: under 50K.</div></div>
 <div class="card"><div class="muted">Time per run (median)</div><div class="big">{med(new,'seconds'):.1f} s</div><div class="muted">Old agent: {med(old,'seconds'):.1f} s</div></div>
</div>
<section><h2>One change at a time, on the brief's question (D1)</h2>
<p class="muted">"I want 2kg of dry centella from France. Which suppliers will give me the cheapest deal?" Correct answer: $23.85 (Juniper &amp; Row 1.5 kg + Stone Mill 500 g). Three runs per version.</p>
<ol>
 <li><b>Fake tools removed.</b> About 90 tools that only answered "service unavailable", and 20 skills that described them, were taken out. Working tools stayed.</li>
 <li><b>Focused instructions.</b> The agent is told it works for Botanix, that suppliers are in the Field &amp; Petal catalog, how to answer with proof, and to say so when there is no answer.</li>
 <li><b>get_offers tool.</b> One request reads a plant's offers from the catalog site and returns a short list, instead of clicking through pages. The browser stays as a fallback.</li>
 <li><b>Price calculator.</b> The cheapest mix, with volume discounts and stock limits, is worked out in code instead of by the model.</li>
</ol>
{chart}
<table><thead><tr><th>Version</th><th class="r">Correct</th><th class="r">Tokens (median)</th><th class="r">Model calls</th><th class="r">Seconds</th></tr></thead><tbody>{jt}</tbody></table></section>
<section><h2>Every test question, old vs new</h2>
<dl><dt>D1</dt><dd>2 kg dry centella from France: $23.85, two suppliers</dd><dt>D2</dt><dd>300 g dry calendula: $2.94, one supplier is enough</dd>
<dt>D3</dt><dd>2 kg dry calendula from France: $57.00, the origin filter changes the answer</dd><dt>D4</dt><dd>20 kg dry centella from France: not enough stock (3.5 kg)</dd>
<dt>D5</dt><dd>1 kg dry holy basil from France: no supplier offers it</dd><dt>H1</dt><dd>Held out: 1.2 kg dry chamomile: $20.34, three suppliers</dd>
<dt>H2</dt><dd>Held out: "need 1500 grams of dry holy basil, indian origin pls": $19.10</dd><dt>H3</dt><dd>Held out: 1.5 kg dry sage from France, all the stock: $42.75</dd></dl>
<p class="muted">H1–H3 were written early and run only once the agent was finished, so no decision was tuned to them.</p>
<table><thead><tr><th>Question</th><th class="r">Old: correct</th><th class="r">Old: tokens</th><th class="r">New: correct</th><th class="r">New: tokens</th></tr></thead><tbody>{qt}</tbody></table></section>
<section><h2>Reasoning effort × step limit</h2>
<p class="muted">New agent with the calculator, D1–D5, three runs per question: 15 runs per cell. A step is one model call; a correct run needed at most 3. Chosen default: low effort, 4 steps.</p>
<table><thead><tr><th>Effort · step limit</th><th class="r">Correct</th><th class="r">Tokens (median)</th><th class="r">Seconds (median)</th><th>What went wrong</th></tr></thead><tbody>{gt}</tbody></table></section>
<section><h2>How this was measured</h2><ul>
 <li>Each run is one fresh session through Eve's eval runner; the answer is graded against expected answers computed from the catalog by a separate reference script.</li>
 <li>Correct means the total, the suppliers and the quantities all match, or the agent clearly says there is not enough stock or no matching offer. Any cheapest combination counts.</li>
 <li>The grader reads free text. Four correct no-answer replies were first misgraded; the phrasing was added and every run re-graded. The old agent's answers stayed wrong.</li>
 <li>Old agent: 10 runs (D1 three times, D2–D5 and H1–H3 once each, to save budget). One D1 run was made by hand in the Eve chat and read from its trace.</li>
 <li>Model: gpt-6-luna-fast through a ChatGPT subscription. About 95% of input tokens were cache reads; the totals here include them.</li>
 <li>Data: benchmark/report/runs.json ({len(runs)} runs). Code, results and decisions: branch nitai-solution, agent/benchmark/.</li>
</ul></section>
</body></html>"""
(HERE / "report.html").write_text(page)
print(f"old {oc}/{len(old)} new {nc}/{len(new)} tokens {k(ot)} -> {k(nt)} ({cut}% less)")
