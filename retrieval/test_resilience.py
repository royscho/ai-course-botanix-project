"""Offline regression suite. Neither the reviewed files nor the network are touched."""
import json

import pytest

import model
from evaluation import FOLLOW_UP, evaluate
from facts import DATA, Facts, fingerprint, load_graph
from graph import Thread, build_graph, read_threads, targets
from investigate import ask


@pytest.fixture(autouse=True)
def offline(monkeypatch):
    monkeypatch.setattr(model, "urlopen", lambda *_a, **_k: pytest.fail("Unexpected network"))


def synthetic(person="Nora", customer="Coast Lab", mid="MSG-900", tid="THR-900"):
    thread = Thread.model_validate(dict(
        thread_id=tid, subject="Anise pilot", messages=[dict(
            message_id=mid, in_reply_to=None, sent_at="2026-06-03T09:00:00+02:00",
            sender="toni@botanix.example", to=["team@botanix.example"],
            body=f"{person} leads the Anise pilot for {customer}.")]))
    facts = dict(roles=[dict(sources=[mid], project="Anise pilot", product="Anise",
                             customer=customer, person=person, role="MANAGES")])
    return thread, facts


def test_new_email_then_edit_and_delete(tmp_path, monkeypatch):
    cache = tmp_path / "new.json"
    original = (DATA / "emails.json").read_bytes()
    calls = []
    thread, facts = synthetic()

    def reply(_, raw):
        calls.append(json.loads(raw)["thread_id"])
        return json.dumps(facts)

    monkeypatch.setattr(model, "complete", reply)
    question = "Who leads Anise for Coast Lab?"
    model.refresh([thread], cache)
    model.refresh([thread], cache)
    assert calls == ["THR-900"]
    result = ask(load_graph([thread], cache), question)
    assert "Nora" in result.answer and result.emails == {"MSG-900"}
    thread, facts = synthetic("Kai")
    stale = ask(load_graph([thread], cache), question)
    assert not stale.emails and "Nora" not in stale.answer
    model.refresh([thread], cache)
    updated = ask(load_graph([thread], cache), question)
    assert "Kai" in updated.answer and "Nora" not in updated.answer
    assert len(calls) == 2
    model.refresh([], cache)
    assert json.loads(cache.read_text()) == {}
    assert not ask(load_graph([], cache), question).emails
    assert original == (DATA / "emails.json").read_bytes()


def test_reviewed_replay_and_source_coverage(tmp_path, monkeypatch):
    # Protocol replay only. This does not test live extraction accuracy.
    reviewed = json.loads((DATA / "facts.json").read_text())

    def replay(prompt, raw):
        assert "sources" in prompt
        return json.dumps(reviewed[json.loads(raw)["thread_id"]]["facts"])

    monkeypatch.setattr(model, "complete", replay)
    path = tmp_path / "replay.json"
    model.refresh(read_threads(), path)
    rebuilt = load_graph(cache=path)
    original = load_graph()
    assert not rebuilt.graph["unprocessed"]
    assert set(rebuilt.edges(keys=True)) == set(original.edges(keys=True))
    assert dict(rebuilt.nodes) == dict(original.nodes)


def test_bad_source_quarantined(tmp_path):
    entries = json.loads((DATA / "facts.json").read_text())
    entries["THR-043"]["facts"]["roles"][0]["sources"] = ["MSG-001"]
    path = tmp_path / "test.json"
    path.write_text(json.dumps(entries))
    g = load_graph(cache=path)
    assert g.graph["unprocessed"] == ["THR-043"]
    r = ask(g, "Who manages Centella for Shannel?")
    assert "Steph" not in r.answer and "MSG-001" not in r.emails


def test_cache_failures_do_not_replace_snapshot(tmp_path, monkeypatch):
    thread, facts = synthetic()
    path = tmp_path / "cache.json"
    monkeypatch.setattr(model, "complete", lambda *_: json.dumps(facts))
    model.refresh([thread], path)
    saved = path.read_bytes()
    monkeypatch.setenv("GRAPH_MODEL", "a-different-version")
    monkeypatch.setattr(model, "complete", lambda *_: "{invalid json")
    with pytest.raises(ValueError):
        model.refresh([thread], path)
    assert path.read_bytes() == saved


def test_corrupt_cache(tmp_path):
    path = tmp_path / "bad.json"
    path.write_text("not json")
    g = load_graph(cache=path)
    assert len(g.graph["unprocessed"]) == 42
    assert not ask(g, "complaints").emails


def test_fenced_json(monkeypatch):
    thread, facts = synthetic()
    monkeypatch.setattr(model, "complete", lambda *_: "```json\n" + json.dumps(facts) + "\n```")
    assert model.extract(thread).roles[0].person == "Nora"


def test_reject_fabricated_manager(monkeypatch):
    thread, facts = synthetic()
    facts["roles"][0]["person"] = "Invented"
    monkeypatch.setattr(model, "complete", lambda *_: json.dumps(facts))
    with pytest.raises(ValueError):
        model.extract(thread)


@pytest.mark.parametrize("number", [800, -1, float("inf")])
def test_unsupported_quantity(monkeypatch, number):
    data = {"agreements": [dict(sources=["MSG-002"], supplier="Selssen",
                                product="lemon balm seeds", monthly_seeds=number)]}
    monkeypatch.setattr(model, "complete", lambda *_: json.dumps(data))
    with pytest.raises(ValueError):
        model.extract(read_threads()[1])


def test_reject_unsupported_summary_id(monkeypatch):
    monkeypatch.setattr(model, "complete", lambda *_: "Invented [MSG-999]")
    assert "could not be verified" in model.summarize("Who?", "MSG-001  evidence")


def test_same_project_name_two_customers(tmp_path):
    cases = [synthetic(), synthetic("Lee", "Elm", "MSG-901", "THR-901")]
    path = tmp_path / "facts.json"
    path.write_text(json.dumps({t.thread_id: dict(fingerprint=fingerprint(t), facts=f)
                                for t, f in cases}))
    g = load_graph([t for t, _ in cases], path)
    assert "Multiple" in ask(g, "Who runs Anise?").answer
    r = ask(g, "Who runs Anise for Elm?")
    assert "Lee" in r.answer and r.emails == {"MSG-901"}


def test_drop_evidence_node():
    g = load_graph()
    g.remove_node("MSG-061")
    result = ask(g, "Who leads the Centella project for Shannel?")
    assert "Insufficient" in result.answer and "MSG-061" not in result.emails


def test_no_cross_thread_replies():
    threads = read_threads()[:2]
    threads[0].messages[0].in_reply_to = "MSG-002"
    g = build_graph(threads)
    assert not targets(g, "MSG-001", "REPLIES_TO")


def test_stable_identity():
    threads = read_threads()
    assert set(load_graph(threads)) == set(load_graph(threads[::-1]))


def test_unrelated_filter_and_unknown_questions():
    g = load_graph()
    for q in ["Who manages the weather?", "Why was PU-777 for Sage late?",
              "Complaints from Unknown Ltd", "What is the price for 4 kg?",
              "Why is the chocolate melting?", "Who leads ShannelWest Centella?",
              "How many complaints in 2025?", "Who manages and supplies Sage?"]:
        reply = ask(g, q)
        assert not reply.emails and reply.answer.startswith(("Unsupported", "Insufficient"))


def test_product_filter():
    report = ask(load_graph(), "Complaints about calendula")
    assert report.emails == {"MSG-011", "MSG-022", "MSG-042", "MSG-053"}


def test_compact_contract():
    outline = model.schema_outline()
    schema = Facts.model_json_schema()
    for group, group_type in schema["properties"].items():
        line = next(line for line in outline.splitlines() if line.startswith(group + ":"))
        spec = schema["$defs"][group_type["items"]["$ref"].split("/")[-1]]
        for field in spec["properties"]:
            assert field == "sources" or field in line


def test_more_questions():
    failures = [r["question"] for r in evaluate() if not r["passed"]]
    assert not failures


def test_regression_phrasings():
    failures = [r["question"] for r in evaluate(FOLLOW_UP) if not r["passed"]]
    assert not failures


def test_do_not_reverse_supplier_customer():
    assert not ask(load_graph(), "What if we lose Buyfon as a supplier to Selssen?").emails


def test_missing_message_after_deletion():
    threads = read_threads()
    t = next(t for t in threads if t.thread_id == "THR-043")
    t.messages = [m for m in t.messages if m.message_id != "MSG-061"]
    g = load_graph(threads)
    assert "MSG-061" not in g and "THR-043" in g.graph["unprocessed"]
    response = ask(g, "Who leads Centella for Shannel?")
    assert "MSG-061" not in response.emails and "Steph" not in response.answer


def test_never_join_two_possible_shipments():
    g = load_graph()
    booking = next(n for n, d in g.nodes(data=True) if d["kind"] == "Booking")
    g.add_node("other", kind="Booking", name="PU-800")
    for relation in ("FOR_CLIENT", "FOR_PRODUCT"):
        for n in targets(g, booking, relation):
            g.add_edge("other", n, key=relation)
    assert "Multiple" in ask(g, "Why was sage late?").answer
    result = ask(g, "Why was pickup PU-317 late?")
    assert "Insufficient" in result.answer and "MSG-072" not in result.emails


def test_edited_new_complaint_and_missing_sources(tmp_path, monkeypatch):
    t, _ = synthetic()
    t.subject = "Broken bag"
    t.messages[0].body = "The anise bag arrived torn. The shipment was also late."
    response = {"complaints": [dict(categories=["Packaging", "Late delivery"],
                                    product="anise", sources=["MSG-900"])]}
    path = tmp_path / "model.json"
    monkeypatch.setattr(model, "complete", lambda *_: json.dumps(response))
    model.refresh([t], path)
    r = ask(load_graph([t], path), "What are the complaints about Anise?")
    assert r.emails == {"MSG-900"} and "Packaging: 1" in r.answer
    assert "Late delivery: 1" in r.answer
    response["complaints"][0]["sources"] = []
    t.messages[0].body = "Please ignore the earlier report."
    with pytest.raises(ValueError):
        model.refresh([t], path)
    assert not ask(load_graph([t], path), "complaints").emails


def test_conflicting_supplier(tmp_path):
    threads = read_threads()
    t, _ = synthetic()
    t.subject = "Another supplier"
    t.messages[0].body = "Oak supplies 200 lemon balm seeds per month."
    cache = json.loads((DATA / "facts.json").read_text())
    cache[t.thread_id] = dict(fingerprint=fingerprint(t), facts={"agreements": [
        dict(supplier="Oak", product="lemon balm seeds", monthly_seeds=200, sources=["MSG-900"])]})
    path = tmp_path / "facts.json"
    path.write_text(json.dumps(cache))
    answer = ask(load_graph(threads+[t], path), "Supplier impact of Selssen on Buyfon")
    assert "Conflicting" in answer.answer and {"MSG-002", "MSG-900"} <= answer.emails


def test_courier_and_shipment_are_distinct():
    g = load_graph()
    for q in ("Why was the van late for sage?", "Why was the courier delayed for PU-317?"):
        r = ask(g, q)
        assert "Insufficient" in r.answer and not r.emails
    assert "12:00" in ask(g, "What delayed the sage shipment?").answer
    assert "Diego" in ask(g, "Which person offered help with Centella for Shannel?").answer
