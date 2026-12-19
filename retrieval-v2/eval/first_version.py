"""Asks the first version in ../retrieval the shared questions and the challenge questions on the original emails.

Run it from a copy of retrieval/, so nothing is written next to the original:
  python -I -B eval/first_version.py <copy of retrieval/> <retrieval-v2/>
It needs networkx and pydantic (see retrieval/requirements.txt). The router is the small on-device model of that
version. Where it is not available, the rules answer alone, as the first version itself does.
"""
import hashlib
import json
import sys
from pathlib import Path
from time import perf_counter

source, target = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
sys.path.insert(0, str(source))
from facts import load_graph  # noqa: E402
from hybrid import local_model  # noqa: E402
from investigate import ask  # noqa: E402

REFUSED = ("Insufficient", "Unsupported", "Multiple", "Incomplete")


def questions():
    suites = target / "eval" / "suites"
    for name in ("roy-main", "roy-new", "challenge"):
        for case in json.loads((suites / f"{name}.json").read_text()):
            if case.get("data", "original") == "original":
                yield case["id"], case["question"]


graph = load_graph(cache=source / "data" / "facts.json")
rows = []
for run, router in (("first-version", local_model),):
    for id_, question in questions():
        start = perf_counter()
        report = ask(graph, question, router=router)
        routing = report.routing
        # Its answers have no status. These openings are how it says that it cannot answer.
        refused = report.answer.startswith(REFUSED)
        used_model = routing is not None and routing.status != "unavailable"
        rows.append(dict(
            run=run, id=id_, repeat=1, question=question, passedThen=None,
            answer=dict(status="no_answer" if refused else "answered", conclusion=report.answer,
                        steps=[dict(finding=step, emails=[]) for step in report.steps]
                        + ([dict(finding="Emails shown with the answer", emails=sorted(report.emails))] if report.emails else []),
                        conflicts=[], missing=[]),
            calls=["local model"] if used_model else [], input=(routing.input_tokens or 0) if used_model else 0, cached=0,
            output=(routing.output_tokens or 0) if used_model else 0, seconds=round(perf_counter() - start, 3), error=None))

files = {name: hashlib.sha256((source / name).read_bytes()).hexdigest() for name in ("investigate.py", "hybrid.py", "facts.py", "graph.py", "data/facts.json")}
result = dict(source="retrieval/ of this repository, rules with the on-device router of Apple", files=files,
              model="rules, on-device router",
              note=f"Run again for this report on the same questions. It answers the question types it has rules for and says so for all others. Its on-device model was switched on and was used for {sum(r['calls'] != [] for r in rows)} of {len(rows)} questions: its own rules decide when to ask it.", rows=rows)
(target / "eval" / "historical" / "nitai-rules.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n")
print(len(rows), "answers,", sum(r["calls"] != [] for r in rows), "with the on-device model")
