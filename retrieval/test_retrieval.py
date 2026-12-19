import json

import pytest
from pydantic import ValidationError

import model
from facts import Facts, load_graph
from graph import build_graph, read_threads, targets
from investigate import ask


@pytest.fixture
def graph():
    return load_graph()


def test_headers(graph):
    assert sum(n["kind"] == "Email" for _, n in graph.nodes(data=True)) == 56
    assert sum(n["kind"] == "Person" for _, n in graph.nodes(data=True)) == 41
    assert len(targets(graph, "MSG-063", "SENT_TO")) == 3
    assert targets(graph, "MSG-069", "REPLIES_TO") == ["MSG-068"]
    assert not graph.graph["unprocessed"]


def test_missing_parent():
    t = read_threads()[-1]
    t.messages.pop(0)
    g = build_graph([t])
    assert g.nodes["MSG-069"]["missing_parent"] == "MSG-068"
    assert "MSG-068" not in g


def test_duplicate_ids():
    t = read_threads()[0]
    with pytest.raises(ValueError, match="Duplicate"):
        build_graph([t, t])


def test_project(graph):
    report = ask(graph, "Who is in charge of the Centella project for Shannel?")
    assert "Steph" in report.answer and "Diego" not in report.answer
    assert report.emails == {"MSG-061", "MSG-063", "MSG-064"}
    assert "running the Centella project" in report.render(graph)


def test_conflicting_leads(graph):
    other = next(n for n, d in graph.nodes(data=True) if d.get("role") == "OFFERS_TO_HELP")
    graph.nodes[other]["predicate"] = "MANAGES"
    assert "Conflicting" in ask(graph, "Who leads Centella for Shannel?").answer


def test_delay(graph):
    report = ask(graph, "Why was the Sage delivery late?")
    assert "12:00" in report.answer and "15:00" in report.answer
    assert report.emails == {f"MSG-{i:03}" for i in range(66, 73)}
    assert "PU-317" in report.render(graph)


def test_unknown(graph):
    assert "Insufficient" in ask(graph, "Who leads Centella for ImaginaryCo?").answer


def test_complaints(graph):
    report = ask(graph, "What do customers complain about most?")
    assert report.answer == ("Late delivery: 11 | Out of stock: 8 | Packaging: 4 | "
                             "Quality: 3 | Billing: 2 | Slow response: 2")
    assert "Excluded ambiguous report of Late delivery [MSG-072]" in report.steps


def test_multi_label_once_per_incident(graph):
    node = targets(graph, "MSG-001", "SUPPORTS")[0]
    graph.nodes[node]["categories"].extend(["Packaging", "Packaging"])
    graph.add_edge("MSG-011", node, key="SUPPORTS")
    answer = ask(graph, "complaints").answer
    assert "Late delivery: 11" in answer and "Packaging: 5" in answer


def test_impact_and_short_delivery(graph):
    deal = targets(graph, "selssen.example", "SUPPLIER_OF")[0]
    receipts = targets(graph, deal, "HAS_DELIVERY")
    assert len(receipts) == 3
    graph.nodes[receipts[1]]["seeds"] = 400
    assert graph.nodes[deal]["monthly_seeds"] == 600
    report = ask(graph, "How would losing Selssen as a supplier affect our sales to Buyfon?")
    assert "66.7%" in report.answer and "6 kg" in report.answer
    assert "400 seeds" in report.render(graph)
    assert {"MSG-002", "MSG-018", "MSG-031"} <= report.emails
    assert "cannot be determined" in report.answer


def test_impact_uses_graph(graph):
    graph.remove_node("Product:lemon balm seeds")
    assert "Insufficient" in ask(graph, "losing Selssen as supplier to Buyfon").answer


def test_stale_cache():
    threads = read_threads()
    threads[0].messages[0].body = "Replacement text"
    report = ask(load_graph(threads), "complaints")
    assert "THR-001" in report.answer and "Late delivery: 10" in report.answer


def test_schema_rejects_unknown_label():
    with pytest.raises(ValidationError):
        Facts(complaints=[dict(sources=["MSG-001"], categories=["invented"])])


def test_invalid_model_evidence(monkeypatch):
    response = {"complaints": [{"sources": ["MSG-999"], "categories": ["Other"]}]}
    monkeypatch.setattr(model, "complete", lambda *_: json.dumps(response))
    with pytest.raises(ValueError, match="Unknown citation"):
        model.extract(read_threads()[0])


def test_cache_skips_unchanged_threads(tmp_path, monkeypatch):
    calls = []
    def fake(thread):
        calls.append(thread.thread_id)
        return Facts()
    monkeypatch.setattr(model, "extract", fake)
    path = tmp_path / "cache.json"
    threads = read_threads()[:2]
    model.refresh(threads, path)
    model.refresh(threads, path)
    threads[0].subject = "New topic"
    model.refresh(threads, path)
    assert calls == ["THR-001", "THR-002", "THR-001"]


def test_incomplete_timeline():
    threads = [t for t in read_threads() if t.thread_id != "THR-047"]
    assert "Insufficient" in ask(load_graph(threads), "Why was sage late?").answer


def test_edits_change_calculation(graph):
    rate = next(n for n, d in graph.nodes(data=True) if d.get("predicate") == "YIELD")
    graph.nodes[rate]["kg"] = 2
    assert "33.3%" in ask(graph, "supplier impact Selssen Buyfon").answer
