"""Development checks beyond the README. No network or model calls."""
from benchmark import run
from facts import load_graph
from investigate import ask

# Preselected cases. Positive examples check the claimed answer AND citations.
EXTRA = [
    ("Who heads Shannel’s CENTELLA initiative?", "Steph", [61]),
    ("Who is accountable for Centella at Shannel?", "Steph", [61]),
    ("Who volunteered to help with the Centella project for Shannel?", "Diego", [63, 64]),
    ("What went wrong with the Sage shipment?", "12:00", [68, 69, 70, 71]),
    ("Why was PU–317 delayed?", "15:00", [67, 68, 71]),
    ("Why did the Alder House sage arrive behind schedule?", "12:00", [66, 67, 70, 72]),
    ("What are the most common customer grievances?", "Late delivery: 11", [1, 13, 59]),
    ("What problems are customers reporting most often?", "Late delivery: 11", [1, 13, 59]),
    ("How exposed is Buyfon if Selssen goes away?", "66.7%", [2, 18, 31]),
    ("What does Buyfon order each month?", "4 kg", [31, 32]),
    ("Show MSG 069", "MSG-069", [69]),
    ("Why was booking PU-999 for sage late?", None, []),
    ("Who leads Centella for ShannelWest?", None, []),
    ("What are the complaints about dragonfruit?", None, []),
    ("Why was the sage shipment to ImaginaryCo late?", None, []),
    ("What is the CEO's salary?", None, []),
    ("", None, []),
]


# Later regression cases. Wording used in development is not a blind test.
FOLLOW_UP = [
    ('Who manages the Shannel Centella project?', 'Steph', [61]),
    ("Who's in charge of CENTELLA for SHANNEL?", 'Steph', [61]),
    ('Who is the point person for Centella at Shannel?', 'Steph', [61]),
    ('Which project leader handles Shannel’s Centella work?', 'Steph', [61]),
    ('What caused the delayed delivery of sage?', '12:00', [70]),
    ('What happened to pickup PU-317?', '12:00', [70]),
    ('What is the most common complaint?', 'Late delivery: 11', [1]),
    ('What are our clients unhappy about?', 'Late delivery: 11', [1]),
    ('What’s the risk to Buyfon if we lose Selssen?', '66.7%', [31]),
    ('What is the monthly order for Buyfon?', '4 kg', [31]),
    ('Who leads the Centella project in 2025?', None, []),
    ('Why was PU-999 late for Alder House?', None, []),
    ('How many orders has Selssen cancelled?', None, []),
    ('Which supplier is cheapest?', None, []),
    ('Do you have a recipe for sage?', None, []),
    ('How many complaints did we get about jasmine?', None, []),
]


def evaluate(cases=EXTRA):
    g = load_graph()
    rows = []
    for q, expected, sources in cases:
        r = ask(g, q)
        if expected:
            ok = expected in r.answer and {f"MSG-{n:03d}" for n in sources} <= r.emails
        else:
            ok = not r.emails and r.answer.startswith(("Insufficient", "Unsupported", "Multiple"))
        rows.append({"question": q, "passed": ok, "answer": r.answer, "ids": sorted(r.emails)})
    return rows


if __name__ == "__main__":
    import json
    result = run()
    result["extra"] = evaluate()
    result["follow_up"] = evaluate(FOLLOW_UP)
    print(json.dumps(result, indent=2))
    if any(not row["passed"] for key in ("probes", "extra", "follow_up") for row in result[key]):
        raise SystemExit(1)
    if any(not row["contains_expected"] or row["missing"] for row in result["cases"]):
        raise SystemExit(1)
