"""Step 3. Follow graph edges, compute results and show the source emails."""
import argparse
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from aliases import lookup
from facts import load_graph
from hybrid import Routing, classify, local_model
from graph import DATA, targets
from normalization import combine_org_words, identifiers, matching, normalize


def incoming(g, node, relation):
    return [u for u, _, key in g.in_edges(node, keys=True) if key == relation]


def supported(g, node):
    """Missing evidence invalidates this record even after a graph edit."""
    sources = set(g.nodes[node].get("sources", []))
    return bool(sources) and sources <= set(incoming(g, node, "SUPPORTS"))


@dataclass
class Report:
    answer: str = "Insufficient evidence for this question."
    steps: list[str] = field(default_factory=list)
    emails: set[str] = field(default_factory=set)
    unknown_intent: bool = False
    routing: Routing | None = None

    def cite(self, g, node, detail):
        ids = [mid for mid in incoming(g, node, "SUPPORTS") if mid in g.nodes[node]["sources"]]
        self.emails.update(ids)
        self.steps.append(f"{detail} [{', '.join(ids)}]")

    def render(self, g):
        lines = [self.answer, *[f"{i}. {s}" for i, s in enumerate(self.steps, 1)]]
        for mid in sorted(self.emails, key=lambda n: (g.nodes[n]["sent_at"], n)):
            m = g.nodes[mid]
            lines.append(f"\n{mid}  {m['thread']}  {m['sent_at']}  {m['sender']}\n{m['body']}")
        return "\n".join(lines)


def complaints(g, report, products=()):
    counts = Counter()
    unclear = 0
    for node, data in g.nodes(data=True):
        if data["kind"] != "Complaint" or not supported(g, node):
            continue
        if products and not set(products).intersection(targets(g, node, "ABOUT")):
            continue
        labels = sorted(set(data["categories"]))
        if data["uncertain"]:
            unclear += 1
            report.cite(g, node, "Excluded ambiguous report of " + ", ".join(labels))
        else:
            counts.update(labels)
            report.cite(g, node, ", ".join(labels))
    if counts:
        report.answer = " | ".join(f"{k}: {v}" for k, v in counts.most_common())
        report.steps.insert(0, f"Count each incident once per category. {unclear} uncertain.")


def leadership(g, question, report, helper=False):
    projects = set(matching(g, "Project", question))
    clients = set(matching(g, "Organization", question))
    for product in matching(g, "Product", question):
        projects.update(incoming(g, product, "INVOLVES"))
    eligible = [p for p in projects if not clients or clients.intersection(targets(g, p, "FOR_CLIENT"))]
    if len(eligible) > 1:
        report.answer = "Multiple projects match. Specify a project."
        return
    if not eligible:
        return
    project = eligible[0]
    roles = {}
    for claim in incoming(g, project, "OBJECT"):
        if not supported(g, claim) or not targets(g, claim, "SUBJECT"):
            continue
        data = g.nodes[claim]
        role, name = data["predicate"], data["person"]
        report.cite(g, claim, f"{name} {role} {g.nodes[project]['name']}")
        if role == ("OFFERS_TO_HELP" if helper else "MANAGES"):
            roles[normalize(name)] = name
    if roles:
        prefix = "Offered to help" if helper else "Reported lead"
        if not helper and len(roles) > 1:
            prefix = "Conflicting manager claims"
        report.answer = f"{prefix} — {g.nodes[project]['name']}: {', '.join(sorted(roles.values()))}."


def delay(g, question, report):
    codes = identifiers(question)
    products = set(matching(g, "Product", question))
    clients = set(matching(g, "Organization", question))
    bookings = set()
    if len(codes) > 1 or not (codes or products or clients):
        return
    for n, data in g.nodes(data=True):
        if data["kind"] != "Booking":
            continue
        if codes and normalize(data["name"]) not in {normalize(code) for code in codes}:
            continue
        if products and not products.intersection(targets(g, n, "FOR_PRODUCT")):
            continue
        if clients and not clients.intersection(targets(g, n, "FOR_CLIENT")):
            continue
        bookings.add(n)
    if len(bookings) != 1:
        if bookings:
            report.answer = "Multiple bookings match. Specify the booking ID."
        return
    booking = bookings.pop()
    events = [n for n in incoming(g, booking, "ABOUT") if supported(g, n)]
    # Never pool client reports across several candidate shipments.
    clients = set(targets(g, booking, "FOR_CLIENT"))
    for product in targets(g, booking, "FOR_PRODUCT"):
        related = [n for n in incoming(g, product, "FOR_PRODUCT")
                   if clients.intersection(targets(g, n, "FOR_CLIENT"))]
        candidates = [n for n in related if g.nodes[n]["kind"] == "Claim" and supported(g, n)]
        competing = [n for n in related if n != booking and g.nodes[n]["kind"] == "Booking"]
        threads = {g.nodes[mid]["thread"] for n in candidates for mid in g.nodes[n]["sources"]}
        if not competing and len(threads) <= 1:
            events.extend(candidates)
        elif candidates:
            report.steps.append("Ambiguous customer messages excluded from timeline.")
    report.steps.append(f"Follow booking {g.nodes[booking]['name']} and its replies. "
                        "Customer mail is matched by product and client.")
    for event in sorted(events, key=lambda n: g.nodes[g.nodes[n]["sources"][-1]]["sent_at"]):
        report.cite(g, event, g.nodes[event]["detail"])
        for mid in g.nodes[event]["sources"]:
            for parent in targets(g, mid, "REPLIES_TO"):
                report.emails.add(parent)
                report.steps.append(f"{mid} replies to {parent}")
    actions = {g.nodes[n]["predicate"] for n in events}
    board = {g.nodes[n]["board_time"] for n in events if g.nodes[n].get("board_time")}
    left = {g.nodes[n]["departure_time"] for n in events if g.nodes[n].get("departure_time")}
    if len(board) > 1 or len(left) > 1:
        report.answer = "Conflicting times. Check the source messages."
    elif board and left and {"approved", "departed", "packed", "requested"} <= actions:
        scheduled, actual = board.pop(), left.pop()
        if actual < scheduled and {"arrived", "promised"} <= actions:
            packing_days = {g.nodes[g.nodes[n]["sources"][-1]]["sent_at"][:10]
                            for n in events if g.nodes[n]["predicate"] in {"departed", "packed"}}
            if len(packing_days) != 1:
                report.steps.append("Packing and departure reports cover different days. Check event dates.")
                return
            report.answer = (f"Likely missed pickup. The van left at {actual} after a schedule "
                             f"change, but packing still expected {scheduled}. "
                             "The emails do not establish who saw the change.")


def walk(g, start, *relations):
    """Follow a sequence of named edges, keeping the full path for citations."""
    paths = [(start,)]
    for relation in relations:
        paths = [(*path, v) for path in paths for v in targets(g, path[-1], relation)]
    return paths


def impact(g, question, report, required_supplier=None):
    orgs = matching(g, "Organization", question)
    route = ("SUPPLIER_OF", "CONCERNS", "INPUT_TO", "OUTPUT", "ORDERED_AS", "CUSTOMER")
    paths = []
    for supplier in orgs:
        if required_supplier is not None and supplier != required_supplier:
            continue
        for _, deal, seeds, rate, product, order, buyer in walk(g, supplier, *route):
            if (buyer in orgs and buyer != supplier
                    and all(supported(g, n) for n in (deal, rate, order))):
                paths.append((deal, rate, order))
    # Do not silently reverse an explicitly named supplier and customer.
    if paths:
        buyer = normalize(g.nodes[paths[0][2]]["customer"])
        supplier = normalize(g.nodes[paths[0][0]]["supplier"])
        if (re.search(r"\b(?:lose|losing|loss of|without|supplier) " + re.escape(buyer) + r"\b", question)
                or re.search(r"\b" + re.escape(buyer) + r" (?:as a supplier|stops|goes away)\b", question)
                or re.search(r"\b(?:sales to|customer) " + re.escape(supplier) + r"\b", question)):
            return
    for deal, rate, order in paths:
        a, y, o = (g.nodes[n] for n in (deal, rate, order))
        report.cite(g, deal, f"{a['supplier']} supplies {a['monthly_seeds']:g} {a['product']} monthly")
        for delivery in targets(g, deal, "HAS_DELIVERY"):
            if not supported(g, delivery):
                continue
            d = g.nodes[delivery]
            report.cite(g, delivery, f"Inferred match by supplier and product. Receipt {d['slip']}: {d['seeds']:g} seeds")
        report.cite(g, rate, f"Planning yield: {y['kg']:g} kg of {y['fresh']} per {y['seed_count']:g} seeds")
        report.cite(g, order, f"{o['customer']} orders {o['monthly_kg']:g} kg monthly")
    if len(paths) > 1:
        report.answer = "Multiple supply paths match. Check for overlap before combining quantities."
    elif paths:
        kg = a["monthly_seeds"] * y["kg"] / y["seed_count"]
        demand = o["monthly_kg"]
        exclusivity = {g.nodes[n]["exclusive"] for n in incoming(g, deal, "ABOUT")
                       if g.nodes[n]["predicate"] == "EXCLUSIVITY" and supported(g, n)}
        status = {True: "Reported sole supplier. ", False: "Other suppliers reported. "}.get(
            next(iter(exclusivity), None), "Exclusivity is not established. ")
        same_products = targets(g, deal, "CONCERNS")
        others = {s for product in same_products for link in incoming(g, product, "CONCERNS")
                  for s in incoming(g, link, "SUPPLIER_OF") if link != deal and supported(g, link)}
        competing = others.difference(incoming(g, deal, "SUPPLIER_OF"))
        if len(exclusivity) > 1 or (competing and True in exclusivity):
            report.answer = "Conflicting supplier evidence. Compare agreement periods before estimating impact."
            for supplier in sorted(competing):
                for other in targets(g, supplier, "SUPPLIER_OF"):
                    if supported(g, other) and targets(g, other, "CONCERNS") == same_products:
                        report.cite(g, other, "Another supplier reported for the same product")
            return
        report.answer = (f"{status}{o['customer']}'s {demand:g} kg monthly order could be at risk. "
                         f"That is {demand/kg:.1%} of the estimated {kg:g} kg from a month's seeds. "
                         "Inventory, replacement supply and prices are unknown. "
                         "Timing and lost revenue cannot be determined.")


def standing_order(g, question, report):
    clients = matching(g, "Organization", question)
    orders = [n for c in clients for n in incoming(g, c, "CUSTOMER") if supported(g, n)]
    if len(orders) > 1:
        report.answer = "Multiple orders match. Specify a customer and product."
    elif orders:
        data = g.nodes[orders[0]]
        report.answer = f"{data['customer']} orders {data['monthly_kg']:g} kg of {data['product']} monthly."
        report.cite(g, orders[0], "Standing order")


# Whole words prevent e.g. 'late' in 'chocolate' or 'charge' in 'overcharge'.
INTENTS = {
    "lead": r"in charge|manag(?:e[rs]?|ing)|lead(?:s|er|ing|ership)?|runs?|running|heads?|oversees?|overseeing|responsible|accountable|point person|project owner",
    "help": r"help(?:s|ed|ing)?|assist(?:s|ed|ing)?|volunteer(?:s|ed)?",
    "delay": r"late|delay(?:s|ed)?|pick ?up|behind schedule|went wrong|missed|held up|tardy",
    "complaints": r"complain(?:ts?|s|ed|ing)?|grievances?|pain points?|issues?|problems?|dissatisfaction|negative feedback|unhappy|dissatisfied",
    "impact": r"suppliers?|losing|lose|affect(?:s|ed)?|impact|supply|risk|expos(?:ed|ure)|depend(?:s|ence)?|stops?",
    "order": r"order(?:s|ed)?|buys?|purchase(?:s|d)?",
}


def route(g, raw, required_supplier=None):
    q = combine_org_words(g, normalize(raw))
    report = Report()
    codes = identifiers(q)
    if required_supplier is None and re.fullmatch(r"(?:(?:show|read|open|find) )?(?:email )?msg ?\d+", q):
        code = q[q.rfind("msg"):].replace(" ", "")
        matches = [mid for mid, d in g.nodes(data=True)
                   if d["kind"] == "Email" and normalize(mid).replace(" ", "") == code]
        if len(matches) == 1:
            mid = matches[0]
            report.answer = f"{mid} — {g.nodes[mid]['subject']}"
            report.emails.add(mid)
        return report

    intents = {key for key, pattern in INTENTS.items() if re.search(r"\b(?:" + pattern + r")\b", q)}
    if "impact" in intents:
        intents.discard("order")
    if len(intents) != 1:
        report.unknown_intent = not intents
        report.answer = "Unsupported or ambiguous question. Ask about one project, shipment, complaint trend or supply path."
        return report

    # Guard against silently dropping a requested entity or unsupported filter.
    intent = intents.pop()
    if required_supplier is not None and intent != "impact":
        return report
    products = matching(g, "Product", q)
    orgs = matching(g, "Organization", q)
    if codes and intent != "delay":
        return report
    scope = q
    projects = matching(g, "Project", q) if intent in ("lead", "help") else []
    for key in sorted(products + orgs + projects, key=lambda n: len(g.nodes[n]["name"]), reverse=True):
        aliases = [normalize(g.nodes[key]["name"])]
        if key in orgs:
            aliases.append(normalize(key.split(".")[0]))
        for alias in aliases:
            scope = re.sub(r"\b" + re.escape(alias) + r"\b", " ", scope)
    scope = re.sub(r"\b(?:" + INTENTS[intent] + r")\b", " ", scope)
    if intent == "delay":
        for code in codes:
            scope = re.sub(r"\b" + normalize(code).replace(" ", " ?") + r"\b", " ", scope)
    common = set("a an the is are was were be our this their s in of for at to from on about with by do does did has have what which who why how if please show tell find me us can you give".split())
    allowed = {
        "lead": "project projects initiative work team person client customer oversight tasked handles handling",
        "help": "person people team member offer offered offers volunteer volunteered project initiative work assist help",
        "delay": "arrival arrive arrived delivery shipment shipping booking courier order dispatch van cause caused happen happened it schedule run",
        "complaints": "customers customer clients client buyer buyers report reported reporting most frequently common commonly often top main frequent biggest recurring usual types categories list summarize many number count receive get trend trends repeated raise",
        "impact": "as sales business monthly goes away supplying would happen happens could no longer lost lose orders deliveries stops sourcing loss without sell selling we they",
        "order": "each per monthly every month standing regular much usual quantity",
    }
    if set(scope.split()) - common - set(allowed[intent].split()):
        report.answer = "Insufficient evidence or unrecognized filter. Please specify one known entity and question."
        return report
    if intent == "complaints":
        if not orgs and len(products) <= 1:
            complaints(g, report, products)
    elif intent in ("lead", "help"):
        if len(orgs) <= 1 and len(products) <= 1 and "why" not in q.split():
            leadership(g, q, report, helper=intent == "help")
    elif intent == "delay":
        # A late delivery and a late courier are different claims.
        if re.search(r"\b(?:courier|driver|van) (?:was |is |ran |arrive |arrived )?(?:late|delayed|behind schedule)\b", q):
            report.answer = "Insufficient evidence about courier lateness. Ask about the shipment instead."
            return report
        if len(products) <= 1 and len(orgs) <= 1:
            delay(g, q, report)
    elif intent == "order" and not products and len(orgs) == 1:
        standing_order(g, q, report)
    elif intent == "impact" and len(orgs) == 2 and not products:
        impact(g, q, report, required_supplier)
    return report


def ask(g, question, *, router=None):
    """Inject local_model for fallback. Library callers default to deterministic rules."""
    report = route(g, question)
    # Try an alternative label only after ordinary routing fails. No recursive expansion.
    if not report.emails and (match := lookup(g, question)):
        alias, owner, sources, prefix = match
        if prefix == "who is ":
            report.answer = f"Declared alias {alias} for {owner}."
        elif prefix == "show emails from ":
            report.emails.update(targets(g, owner, "SENT"))
            report.answer = f"Emails from {owner}: " + ", ".join(sorted(report.emails))
        else:
            name = normalize(g.nodes[owner]["name"])
            expanded = re.sub(r"\b" + re.escape(alias) + r"\b", name, normalize(question))
            report = route(g, expanded, required_supplier=owner)
        if prefix or report.emails:
            report.steps.insert(0, f"Alias {alias} for {owner} [{', '.join(sorted(sources))}]")
            report.emails.update(sources)
    # Missing evidence, conflicts, known filters and multiple intents are terminal.
    if (router and report.unknown_intent and not report.emails and not g.graph.get("unprocessed")
            and not g.graph.get("cache_error")):
        routing, plan = classify(g, question, router)
        if plan:
            canonical, supplier = plan
            report = route(g, canonical, required_supplier=supplier)
            report.steps.insert(0, f"Local intent: {routing.label}. Verified query: {canonical}")
        report.routing = routing
    if report.answer.startswith("Insufficient") and not report.steps:
        report.steps.append("No verified match. Try an exact message ID or check the names and scope.")
    if g.graph.get("cache_error"):
        report.steps.insert(0, g.graph["cache_error"])
    missing = g.graph.get("unprocessed", [])
    if missing:
        report.answer = "Incomplete evidence. Unprocessed threads: " + ", ".join(missing) + "\n" + report.answer
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("question")
    cli.add_argument("--cache", type=Path, default=DATA / "facts.json")
    cli.add_argument("--generate", action="store_true", help="Send retrieved evidence to the configured model.")
    cli.add_argument("--rules-only", action="store_true", help="Disable on-device intent fallback.")
    args = cli.parse_args()
    graph = load_graph(cache=args.cache)
    result = ask(graph, args.question, router=None if args.rules_only else local_model)
    if result.routing:
        usage = result.routing
        print(f"Local routing: {usage.status} | input tokens: {usage.input_tokens} "
              f"| output tokens: {usage.output_tokens}")
    trace = result.render(graph)
    blocked = ("Insufficient", "Conflicting", "Incomplete", "Multiple", "Unsupported")
    if args.generate and result.emails and not result.answer.startswith(blocked):
        from model import summarize
        print(summarize(args.question, trace, result.emails), "\n\nEvidence check")
    print(trace)
