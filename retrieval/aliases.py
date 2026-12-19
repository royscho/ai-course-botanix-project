"""Optional, source-backed search links. Never change the owner of a business fact."""
import re
from collections import defaultdict

from normalization import mentioned, normalize

# Only a standalone self-declaration, never a quotation or a third-party guess.
NAME = r"[A-Za-z]{2,30}(?:[ -][A-Za-z]{2,30}){0,3}"
DECLARATION = re.compile(
    rf"(?:I (?P<stop>no longer |do not |don't )?(?:also )?go by |My nickname is |"
    rf"(?P<company>[A-Za-z][A-Za-z0-9-]{{1,62}}) (?:(?:also )?trades as |is also known as |"
    rf"(?P<revoked>no longer trades as |does not trade as |is no longer known as )))"
    rf"(?P<alias>{NAME})[.]?", re.I | re.ASCII)


def declaration(email):
    match = DECLARATION.fullmatch(email["body"].strip())
    if not match:
        return None
    alias = normalize(match["alias"])
    if set(alias.split()) & {"or", "and", "maybe", "at", "not", "formerly", "if", "sometimes"}:
        return None
    owner = email["sender"].strip().lower()
    if company := match["company"]:
        owner = owner.partition("@")[2]
        if company.lower() != owner.removesuffix(".example"):
            return None
    return alias, owner, bool(match["stop"] or match["revoked"])


def index_aliases(g):
    # Collect before accepting so the order of threads cannot decide a collision.
    names, candidates = set(), defaultdict(list)
    for node, data in g.nodes(data=True):
        if data["kind"] == "Email":
            if entry := declaration(data):
                alias, owner, revoked = entry
                candidates[alias].append((owner, node, revoked))
        elif "name" in data:
            names.add(normalize(data["name"]).replace(" ", ""))
            if data["kind"] == "Organization":
                names.add(normalize(node.split(".")[0]).replace(" ", ""))

    suppliers = {u for u, _, key in g.edges(keys=True) if key == "SUPPLIER_OF"}
    index = {}
    for alias, entries in candidates.items():
        if alias.replace(" ", "") in names or len({e[0] for e in entries}) != 1:
            continue
        owner = entries[0][0]
        if any(revoked for _, _, revoked in entries):
            continue
        if g.nodes[owner]["kind"] == "Organization" and owner not in suppliers:
            continue
        index[alias] = owner, [mid for _, mid, _ in entries]
        for _, mid, _ in entries:
            g.add_edge(mid, owner, key="DECLARES_ALIAS", alias=alias)
    g.graph["aliases"] = index


def lookup(g, question):
    """Allow an exact identity lookup or one supplier name in a business question."""
    text = normalize(question)
    index = g.graph.get("aliases", {})
    for prefix in ("who is ", "show emails from "):
        if text.startswith(prefix):
            alias = text[len(prefix):]
            break
    else:
        prefix = ""
        hits = [name for name in index if mentioned(text, name)]
        if len(hits) != 1:
            return None
        alias = hits[0]
    if alias not in index:
        return None
    owner, mids = index[alias]
    if owner not in g:
        return None
    if not prefix and g.nodes[owner]["kind"] != "Organization":
        return None
    if prefix == "show emails from " and g.nodes[owner]["kind"] != "Person":
        return None
    sources = set()
    for mid in mids:
        if not g.has_edge(mid, owner, "DECLARES_ALIAS"):
            continue
        email = g.nodes[mid]
        if declaration(email) != (alias, owner, False):
            return None  # An edited declaration can contradict another source.
        if g.has_edge(email["sender"].strip().lower(), mid, "SENT"):
            sources.add(mid)
    if sources:
        return alias, owner, sources, prefix
