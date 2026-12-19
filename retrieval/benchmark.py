"""Run offline reference checks and a lexical baseline. No model or network."""
import argparse
import json
import math
import re
from collections import Counter
from pathlib import Path
from statistics import median
from time import perf_counter

from facts import load_graph
from graph import DATA
from investigate import ask


# Minimum supporting messages, including context and counterexamples.
CASES = [
    ("Who is in charge of the Centella project for Shannel?",
     [61, 63, 64], ["Steph"], ["Diego"]),
    ("Why was the Sage delivery late?",
     list(range(66, 73)), ["12:00", "15:00", "likely", "missed"], []),
    ("What do customers complain about most?",
     [1, 6, 11, 13, 16, 19, 20, 22, 27, 29, 30, 33, 34, 37, 38, 39, 40,
      41, 42, 43, 44, 45, 46, 49, 50, 53, 54, 55, 56, 59, 72],
     ["Late delivery: 11", "Out of stock: 8", "Packaging: 4", "Quality: 3",
      "Billing: 2", "Slow response: 2"], []),
    ("How would losing Selssen as a supplier affect our sales to Buyfon?",
     [2, 5, 17, 18, 31, 32], ["4 kg", "6 kg", "66.7%", "cannot be determined"], [])
]

PROBES = [
    ("Who runs Centella for Shannel?", "Steph"),
    ("Who oversees the Shannel Centella project?", "Steph"),
    ("Who leads Centella for ImaginaryCo?", "Insufficient"),
    ("What delayed the sage shipment?", "12:00"),
    ("Why was the basil delivery late?", "Insufficient"),
    ("Which issue do buyers report most frequently?", "Late delivery: 11"),
    ("What is the impact on Buyfon if Selssen stops?", "66.7%"),
    ("What was the revenue lost in euros?", "Unsupported"),
]


def words(text):
    stop = "a an as at be by do for from how in is of our the to was what who why would".split()
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in stop}


def rank(g, question):
    """Simple inverted-document-frequency overlap. Exclude zero-score messages."""
    docs = {n: words(" ".join([d["subject"], d["body"], d["sender"], *d["to"]]))
            for n, d in g.nodes(data=True) if d["kind"] == "Email"}
    freq = Counter(term for terms in docs.values() for term in terms)
    q = words(question)
    scores = {n: sum(math.log(1 + len(docs)/freq[w]) for w in sorted(q & terms))
              for n, terms in docs.items()}
    return sorted((n for n in docs if scores[n]), key=lambda n: (-scores[n], n))


def run(cache=DATA / "facts.json", repeats=100):
    start = perf_counter()
    g = load_graph(cache=cache)
    build_ms = (perf_counter() - start)*1000
    rows = []
    for question, required, wanted, banned in CASES:
        ref = {f"MSG-{n:03d}" for n in required}
        elapsed = []
        for _ in range(repeats):
            start = perf_counter()
            report = ask(g, question)
            report.render(g)
            elapsed.append((perf_counter()-start)*1000)
        ranked = rank(g, question)
        ids = report.emails
        answer = report.answer.lower()
        rows.append(dict(question=question, answer=report.answer, steps=report.steps,
                         required=sorted(ref), retrieved=sorted(ids), lexical=ranked[:len(ids)],
                         missing=sorted(ref - ids), additional=sorted(ids - ref),
                         contains_expected=all(w.lower() in answer for w in wanted)
                         and all(w.lower() not in answer for w in banned)
                         and not g.graph["unprocessed"],
                         median_ms=median(elapsed)))
    probes = []
    for question, expected in PROBES:
        answer = ask(g, question).answer
        probes.append(dict(question=question, expected=expected, answer=answer,
                           passed=expected.lower() in answer.lower()))
    return dict(build_ms=build_ms, repeats=repeats, cases=rows, probes=probes,
                skipped=g.graph["unprocessed"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", type=Path, default=DATA / "facts.json")
    result = run(parser.parse_args().cache)
    print(json.dumps(result, indent=2))
    if any(c["missing"] or not c["contains_expected"] for c in result["cases"]):
        raise SystemExit(1)
