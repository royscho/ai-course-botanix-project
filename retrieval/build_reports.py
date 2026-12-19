"""Export offline views of the bundled graph and benchmark. No model/network calls."""
import argparse
import json
from pathlib import Path

from benchmark import run
from facts import load_graph
from hybrid_benchmark import questions
from investigate import ask

OUT = Path(__file__).parent / "reports"
FIELDS = ("name", "predicate", "categories", "slip", "action", "sources", "thread",
          "sent_at", "product", "supplier", "customer", "role", "booking", "board_time",
          "departure_time", "monthly_seeds", "monthly_kg", "kg", "seeds", "seed_count",
          "fresh", "exclusive", "uncertain")


def graph_data(g):
    # IDs of Person nodes are addresses. Use opaque keys, keeping public message IDs.
    ids = {n: n if d["kind"] == "Email" else f"n{i}" for i, (n, d) in enumerate(g.nodes(data=True))}
    nodes = []
    for n, d in g.nodes(data=True):
        attrs = {k: d[k] for k in FIELDS if d.get(k) is not None}
        nodes.append(dict(id=ids[n], kind=d["kind"], **attrs))
    edges = [dict(source=ids[a], target=ids[b], key=k, **({"inferred": True} if d.get("inferred") else {}))
             for a, b, k, d in g.edges(keys=True, data=True)]
    return dict(nodes=nodes, edges=edges)


def export_measurements(g, path):
    rows = json.loads(path.read_text(encoding="utf-8"))
    results = []
    for (group, question, correct), row in zip(questions(g), rows, strict=True):
        if (row["group"], row["question"]) != (group, question):
            raise ValueError("Unexpected benchmark question or ordering")
        if row["rules"] is not correct(ask(g, question)) or type(row["hybrid"]) is not bool:
            raise ValueError("Measurement mismatch")
        record = dict(group=group, question=question, rules=row["rules"], hybrid=row["hybrid"])
        if row["routing"] is not None:
            for field in ("input_tokens", "output_tokens"):
                value = row["routing"][field]
                if type(value) is not int or value < 0:
                    raise ValueError("Incomplete routing metrics")
                record[field] = value
            elapsed = row["elapsed_ms"]
            if type(elapsed) not in (int, float) or elapsed < 0:
                raise ValueError("Invalid duration")
            record["elapsed_ms"] = elapsed
        results.append(record)
    if not any("elapsed_ms" in row for row in results):
        raise ValueError("Missing hybrid run")
    return results


def write(name, value):
    # Classic scripts work offline in browsers that disallow local JSON requests.
    data = json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2)
    (OUT / (name + ".js")).write_text(f"const {name} = " + data.replace("<", r"\u003c") + ";\n",
                                    encoding="utf-8")


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--measurements", type=Path)
    args = cli.parse_args()
    graph = load_graph()
    if graph.graph.get("unprocessed") or graph.graph.get("cache_error"):
        raise SystemExit("Fix missing or stale evidence before exporting")
    cases = run(repeats=1)["cases"]
    for case in cases:
        del case["median_ms"]  # A single timing is not representative.
    if args.measurements:
        write("measurements", export_measurements(graph, args.measurements))
    write("evidence", dict(graph=graph_data(graph), cases=cases))
