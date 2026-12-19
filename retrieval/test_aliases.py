"""Small end-to-end alias fixtures. All messages and cached facts are synthetic."""
import json

from facts import fingerprint, load_graph
from graph import Thread
from investigate import ask


def mail(i, sender, body, **facts):
    mid = f"MSG-{i}"
    thread = Thread.model_validate(dict(thread_id=f"T-{i}", subject="Update", messages=[dict(
        message_id=mid, sender=sender, to=["team@buyer.example"], body=body,
        in_reply_to=None, sent_at="2026-01-01T08:00:00+00:00")]))
    for records in facts.values():
        for fact in records:
            fact["sources"] = [mid]
    return thread, {"facts": facts, "fingerprint": fingerprint(thread)}


def build(tmp_path, *cases):
    path = tmp_path / "facts.json"
    path.write_text(json.dumps({t.thread_id: data for t, data in cases}))
    return load_graph([t for t, _ in cases], path)


def supply_chain():
    return [
        mail(101, "liv@atlas.example", "Atlas supplies 300 mint seeds each month.",
             agreements=[dict(supplier="Atlas", product="mint seeds", monthly_seeds=300)]),
        mail(102, "team@buyer.example", "100 mint seeds yield 1 kg of fresh mint.",
             yields=[dict(seeds="mint seeds", fresh="fresh mint", seed_count=100, kg=1)]),
        mail(103, "ben@iris.example", "Iris orders 2 kg of fresh mint monthly.",
             orders=[dict(customer="Iris", product="fresh mint", monthly_kg=2)]),
    ]


def test_person_explicit_alias_and_similar_names(tmp_path):
    g = build(tmp_path, mail(201, "anna@atlas.example", "I also go by Annie."),
              mail(202, "ana@atlas.example", "Ana here."),
              mail(203, "anna@buyer.example", "Update."))
    result = ask(g, "Who is Annie?")
    assert "anna@atlas.example" in result.answer and result.emails == {"MSG-201"}
    assert "MSG-201" in result.steps[0]
    assert "ana@atlas.example" in g and "anna@buyer.example" in g
    assert not ask(g, "Who is Anni?").emails


def test_supplier_alias_preserves_path_and_proof(tmp_path):
    g = build(tmp_path, *supply_chain(), mail(204, "liv@atlas.example",
                                             "Atlas also trades as Blue Leaf."))
    direct = ask(g, "What if we lose Atlas as supplier to Iris?")
    result = ask(g, "What if we lose Blue Leaf as supplier to Iris?")
    assert "66.7%" in result.answer and result.answer == direct.answer
    assert direct.emails == {"MSG-101", "MSG-102", "MSG-103"}
    assert result.emails == direct.emails | {"MSG-204"}
    assert "MSG-204" in result.steps[0]
    assert not ask(g, "What if we lose Blue Leaves as supplier to Iris?").emails


def test_reassigned_supplier_name_does_not_transfer_contract(tmp_path):
    a = mail(205, "liv@atlas.example", "Atlas trades as Blue Leaf.")
    b = mail(206, "ev@fir.example", "Fir trades as Blue Leaf.")
    for declarations in [(a, b), (b, a), (b,)]:
        g = build(tmp_path, *supply_chain(), *declarations)
        assert "atlas.example" in g and "fir.example" in g
        assert not ask(g, "What if we lose Blue Leaf as supplier to Iris?").emails
        assert "66.7%" in ask(g, "What if we lose Atlas as supplier to Iris?").answer


def test_ambiguous_or_revoked_person_alias(tmp_path):
    first = mail(207, "jo@atlas.example", "I go by Jay.")
    for sender, body in [("j@iris.example", "I go by Jay."),
                         ("jo@atlas.example", "I no longer go by Jay."),
                         ("jay@iris.example", "I am a different person.")]:
        g = build(tmp_path, first, mail(208, sender, body))
        assert not ask(g, "Who is Jay?").emails


def test_no_inference_from_mentions_quotes_or_third_party(tmp_path):
    for text in ["Atlas trades as Blue Leaf.", "I might go by Blue Leaf.",
                 "> I go by Blue Leaf.", "Regards, Blue Leaf", "I go by Blue Leaf?"]:
        g = build(tmp_path, *supply_chain(), mail(209, "joe@other.example", text))
        assert not ask(g, "Who is Blue Leaf?").emails
        assert not ask(g, "What if we lose Blue Leaf as supplier to Iris?").emails


def test_edit_delete_and_detach_evidence(tmp_path):
    t, cache = mail(210, "jo@iris.example", "I go by Jay.")
    g = build(tmp_path, (t, cache))
    assert ask(g, "Who is Jay?").emails == {"MSG-210"}
    g.remove_node("MSG-210")
    assert not ask(g, "Who is Jay?").emails
    t.messages[0].body = "I go by Jade."
    g = build(tmp_path, (t, cache))
    assert not ask(g, "Who is Jay?").emails
    assert ask(g, "Who is Jade?").emails == {"MSG-210"}
    assert not ask(build(tmp_path), "Who is Jade?").emails


def test_person_mail_search_respects_exact_sender(tmp_path):
    g = build(tmp_path, mail(211, "jo@atlas.example", "My nickname is Jay."),
              mail(212, "jo@atlas.example", "Update."),
              mail(213, "jo@iris.example", "Jay was here."))
    assert ask(g, "Show emails from JAY").emails == {"MSG-211", "MSG-212"}
    assert not ask(g, "Show emails from Jay or Jo").emails
    g.remove_edge("MSG-211", "jo@atlas.example", "DECLARES_ALIAS")
    assert not ask(g, "Show emails from Jay").emails


def test_supplier_change_and_revocation(tmp_path):
    first = mail(214, "liv@atlas.example", "Atlas is also known as Blue Leaf.")
    second = mail(215, "ev@fir.example", "Fir trades as Blue Leaf.")
    new_deal = mail(216, "ev@fir.example", "Fir supplies 800 mint seeds each month.",
                    agreements=[dict(supplier="Fir", product="mint seeds", monthly_seeds=800)])
    question = "What if we lose Blue Leaf as supplier to Iris?"
    chain = [*supply_chain(), new_deal]
    for declarations in [(first, second), (second, first),
                         (first, mail(217, "liv@atlas.example", "Atlas no longer trades as Blue Leaf."))]:
        g = build(tmp_path, *chain, *declarations)
        assert not ask(g, question).emails
        assert not ask(g, "Who is Blue Leaf?").emails
    g = build(tmp_path, *chain, second)
    assert ask(g, question).emails == {"MSG-215", "MSG-216", "MSG-102", "MSG-103"}
    assert ask(g, question).answer == ask(g, "What if we lose Fir as supplier to Iris?").answer
    g.remove_node("MSG-216")
    assert not ask(g, question).emails


def test_conflicts_across_kinds_and_existing_names(tmp_path):
    for text in ["I go by Blue Leaf.", "I go by Atlas.", "I go by Jay or Jo."]:
        g = build(tmp_path, *supply_chain(), mail(218, "liv@atlas.example", "Atlas trades as Blue Leaf."),
                  mail(219, "jo@iris.example", text))
        assert not ask(g, "Who is Atlas?").emails
        assert not ask(g, "Who is Jay or Jo?").emails
        if text == "I go by Blue Leaf.":
            assert not ask(g, "Who is Blue Leaf?").emails
            assert not ask(g, "What if we lose Blue Leaf as supplier to Iris?").emails


def test_declaration_requires_live_proof(tmp_path):
    g = build(tmp_path, mail(220, "jo@iris.example", "I go by Jay."),
              mail(221, "jo@iris.example", "My nickname is Jay."))
    assert ask(g, "Who is Jay?").emails == {"MSG-220", "MSG-221"}
    g.nodes["MSG-220"]["body"] = "I no longer go by Jay."
    assert not ask(g, "Who is Jay?").emails
    g.remove_node("MSG-220")
    assert ask(g, "Who is Jay?").emails == {"MSG-221"}
    g.nodes["MSG-221"]["body"] = "I do not go by Jay."
    assert not ask(g, "Who is Jay?").emails
