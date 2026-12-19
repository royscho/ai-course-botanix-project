"""Step 2. Add business facts and keep a link back to each source email."""
import hashlib
import json
import re
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, PositiveFloat

from aliases import index_aliases
from graph import DATA, build_graph, read_threads, targets
from normalization import mentioned, normalize


Clock = Annotated[str, Field(pattern=r'^(?:[01][0-9]|2[0-3]):[0-5][0-9]$')]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, str_min_length=1, allow_inf_nan=False, strict=True)
    sources: list[str] = Field(min_length=1)


class Complaint(Record):
    categories: list[Literal["Late delivery", "Out of stock", "Packaging",
                             "Quality", "Billing", "Slow response", "Other"]] = Field(min_length=1)
    product: str | None = None
    uncertain: bool = False


class Role(Record):
    project: str
    customer: str
    product: str
    person: str
    role: Literal["MANAGES", "OFFERS_TO_HELP"]


class Shipment(Record):
    booking: str | None = None
    board_time: Clock | None = None
    departure_time: Clock | None = None
    product: str | None = None
    customer: str | None = None
    action: Literal["promised", "arrived", "requested", "approved", "departed", "packed"]
    detail: str


class Agreement(Record):
    supplier: str
    product: str
    monthly_seeds: PositiveFloat
    exclusive: bool | None = None


class Delivery(Record):
    supplier: str
    product: str
    seeds: PositiveFloat
    slip: str


class Yield(Record):
    seeds: str
    fresh: str
    seed_count: PositiveFloat
    kg: PositiveFloat


class Order(Record):
    customer: str
    product: str
    monthly_kg: PositiveFloat


class Facts(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, str_min_length=1, allow_inf_nan=False, strict=True)
    complaints: list[Complaint] = []
    roles: list[Role] = []
    shipments: list[Shipment] = []
    agreements: list[Agreement] = []
    deliveries: list[Delivery] = []
    yields: list[Yield] = []
    orders: list[Order] = []


def fingerprint(thread):
    return hashlib.sha256(thread.model_dump_json().encode()).hexdigest()


def validate_sources(thread, facts):
    """Reject the entire entry before mutating the graph if a citation fails."""
    messages = {m.message_id: m for m in thread.messages}
    for _, items in facts:
        for item in items:
            if not set(item.sources) <= messages.keys():
                raise ValueError(f"Unknown citation in {thread.thread_id}")
            cited = [messages[mid] for mid in item.sources]
            body = " ".join(m.body for m in cited)
            text = normalize(body + " " + thread.subject + " " + " ".join(
                a for m in cited for a in [m.sender, *m.to]))
            for field in ("supplier", "person", "customer"):
                value = getattr(item, field, None)
                if value and not any(mentioned(text, alias) for alias in
                                     (normalize(value), normalize(value).replace(" ", ""))):
                    raise ValueError(f"Unsupported {field}")
            products = [item.seeds, item.fresh] if isinstance(item, Yield) else [item.product]
            for product in products:
                if product and not set(normalize(product).split()) <= set(text.split()):
                    raise ValueError("Product not found in cited context")
            if isinstance(item, Role) and item.role == "MANAGES":
                if not re.search(r"\b(leads?|leader|head|headed|manag\w*|runs?|running|responsible|oversee\w*|in charge|owns?)\b", body, re.I):
                    raise ValueError("Missing evidence for management")
            if isinstance(item, Agreement) and item.exclusive is True:
                if not re.search(r"\b(only|sole|exclusive|single)\b", body, re.I):
                    raise ValueError("Exclusivity lacks explicit support")
            if isinstance(item, Shipment) and item.booking:
                # Only allow IDs in the cited messages or their actual ancestors.
                pending, seen = list(item.sources), set()
                while pending:
                    mid = pending.pop()
                    if mid in seen or mid not in messages:
                        continue
                    seen.add(mid)
                    pending.append(messages[mid].in_reply_to)
                evidence = " ".join(messages[mid].body for mid in seen)
                if not mentioned(normalize(evidence), normalize(item.booking)):
                    raise ValueError("Unsupported booking")
            if isinstance(item, (Agreement, Delivery, Yield, Order)):
                numbers = {float(n) for n in re.findall(r"(?<![\w-])\d+(?:\.\d+)?", body.replace(",", ""))}
                for key in ("monthly_seeds", "seeds", "seed_count", "kg", "monthly_kg"):
                    value = getattr(item, key, None)
                    if isinstance(value, float) and value not in numbers:
                        raise ValueError(f"Unsupported number for {key}")
                if isinstance(item, Delivery) and not mentioned(normalize(body), normalize(item.slip)):
                    raise ValueError("Unsupported delivery slip")
    return facts


def read_cache(path):
    path = Path(path)
    if not path.exists():
        return {}
    entries = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(entries, dict):
        raise ValueError("Expected a cache indexed by thread ID")
    return entries


def cached_facts(thread, entry):
    if not isinstance(entry, dict) or entry.get("fingerprint") != fingerprint(thread):
        raise ValueError("Missing or outdated cache entry")
    return validate_sources(thread, Facts.model_validate(entry.get("facts")))


def add_facts(g, thread, facts):
    def entity(kind, name, *, scope=None):
        if kind == "Organization":
            # Reuse domain nodes where the normalized company name matches.
            domain = normalize(name).replace(" ", "") + ".example"
            if domain in g and g.nodes[domain]["kind"] == kind:
                return domain
        identity = name.casefold() if kind == "Booking" else normalize(name)
        key = f"{kind}:{identity}"
        if scope:
            key += "@" + normalize(scope)
        if key in g and g.nodes[key]["kind"] != kind:
            raise ValueError("Graph identity collision")
        g.add_node(key, kind=kind, name=name)
        return key

    def record(kind, item, predicate):
        # A new unrelated thread must not renumber every existing claim.
        digest = hashlib.sha256(item.model_dump_json().encode()).hexdigest()[:20]
        key = f"{kind}:{thread.thread_id}:{predicate}:{digest}"
        g.add_node(key, kind=kind, predicate=predicate, **item.model_dump())
        for mid in item.sources:
            if mid not in g or g.nodes[mid].get("thread") != thread.thread_id:
                raise ValueError(f"Invalid evidence {mid} for {thread.thread_id}")
            g.add_edge(mid, key, key="SUPPORTS")
        return key

    for c in facts.complaints:
        node = record("Complaint", c, "COMPLAINT")
        g.add_edge(g.nodes[c.sources[0]]["sender"].strip().lower(), node, key="SUBMITTED")
        if c.product:
            g.add_edge(node, entity("Product", c.product), key="ABOUT")
    for r in facts.roles:
        # Project names can be reused by different customers.
        project = entity("Project", r.project, scope=r.customer)
        g.add_edge(project, entity("Organization", r.customer), key="FOR_CLIENT")
        g.add_edge(project, entity("Product", r.product), key="INVOLVES")
        claim = record("Claim", r, r.role)
        matches = [n for n, d in g.nodes(data=True)
                   if d["kind"] == "Person" and "@" in n and r.person.casefold() in (n, d["name"])]
        # Name alone cannot distinguish two people. Keep unresolved mentions local.
        actor = matches[0] if len(matches) == 1 else entity("Person", r.person, scope=thread.thread_id)
        g.add_edge(claim, actor, key="SUBJECT")
        g.add_edge(claim, project, key="OBJECT")
    for s in facts.shipments:
        claim = record("Claim", s, s.action)
        booking = entity("Booking", s.booking) if s.booking else claim
        if s.booking:
            g.add_edge(claim, booking, key="ABOUT")
        if s.product:
            g.add_edge(booking, entity("Product", s.product), key="FOR_PRODUCT")
        if s.customer:
            g.add_edge(booking, entity("Organization", s.customer), key="FOR_CLIENT")
    for a in facts.agreements:
        deal = record("SupplyAgreement", a, "SUPPLY")
        supplier = entity("Organization", a.supplier)
        g.add_edge(supplier, deal, key="SUPPLIER_OF")
        g.add_edge(deal, entity("Product", a.product), key="CONCERNS")
        g.add_edge(deal, entity("Organization", "Botanix"), key="BUYER")
        if a.exclusive is not None:
            g.add_edge(record("Claim", a, "EXCLUSIVITY"), deal, key="ABOUT")
    for d in facts.deliveries:
        node = record("Delivery", d, "RECEIPT")
        g.add_edge(entity("Organization", d.supplier), node, key="DELIVERED")
        g.add_edge(node, entity("Product", d.product), key="CONCERNS")
    for y in facts.yields:
        claim = record("Claim", y, "YIELD")
        g.add_edge(entity("Product", y.seeds), claim, key="INPUT_TO")
        g.add_edge(claim, entity("Product", y.fresh), key="OUTPUT")
    for o in facts.orders:
        claim = record("Claim", o, "STANDING_ORDER")
        g.add_edge(entity("Product", o.product), claim, key="ORDERED_AS")
        g.add_edge(claim, entity("Organization", o.customer), key="CUSTOMER")


def load_graph(threads=None, cache=DATA / "facts.json"):
    threads = read_threads() if threads is None else list(threads)
    g = build_graph(threads)
    try:
        entries = read_cache(cache)
    except ValueError:
        entries = {}
        g.graph["cache_error"] = "Unreadable cache. No extracted facts used."
    g.graph["unprocessed"] = []
    for t in threads:
        try:
            validated = cached_facts(t, entries.get(t.thread_id))
        except ValueError:
            g.graph["unprocessed"].append(t.thread_id)
            continue
        add_facts(g, t, validated)

    # Only attach receipts when the supplier and product identify a single agreement.
    for supplier, delivery, relation in list(g.edges(keys=True)):
        if relation == "DELIVERED":
            matches = [a for a in targets(g, supplier, "SUPPLIER_OF")
                       if targets(g, a, "CONCERNS") == targets(g, delivery, "CONCERNS")]
            if len(matches) == 1:
                g.add_edge(matches[0], delivery, key="HAS_DELIVERY", inferred=True)
    index_aliases(g)
    return g
