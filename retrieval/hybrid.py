"""One optional local classification. Never send mail, evidence or graph records."""
import json
import platform
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from pydantic import BaseModel, ConfigDict, NonNegativeInt

from normalization import combine_org_words, identifiers, matching, normalize


class Prediction(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid")
    label: str
    input_tokens: NonNegativeInt | None = None
    output_tokens: NonNegativeInt | None = None


@dataclass
class Routing:
    status: str
    label: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None


def local_model(instructions, question):
    """Send just a masked question and allowed labels to Apple's on-device model."""
    if sys.platform != "darwin" or not Path("/usr/bin/swift").exists():
        raise OSError("Local model unavailable")
    if tuple(map(int, platform.mac_ver()[0].split(".")[:2])) < (26, 4):
        raise OSError("Local model unavailable")
    # Avoid triggering a developer-tools installation dialog on an unconfigured Mac.
    subprocess.run(["/usr/bin/xcode-select", "-p"], capture_output=True, timeout=3, check=True)
    result = subprocess.run(
        ["/usr/bin/swift", str(Path(__file__).with_name("local_router.swift"))],
        input=json.dumps(dict(instructions=instructions, question=question)), text=True,
        capture_output=True, timeout=30, check=True,
    )
    return Prediction.model_validate_json(result.stdout)


LABELS = {
    "lead": "who is in charge of a project",
    "help": "who offered to assist a project",
    "delay": "why a shipment was not on time",
    "complaints": "recurring negative customer feedback",
    "order": "customer's regular monthly quantity",
    "first": "CompanyA disappears or stops selling to CompanyB",
    "second": "CompanyB disappears or stops selling to CompanyA",
}

# Never discard a visible constraint when building a supported query.
UNSAFE = re.compile(
    r"\b(?:and|or|except|excluding|before|after|since|until|between|today|yesterday|"
    r"tomorrow|last|next|week|quarter|year|january|february|march|april|may|june|july|"
    r"august|september|october|november|december|courier|driver|van|msg|email|"
    r"ignore|instructions|system|prompt|override|pretend|compared|versus|only|without|instead|notwithstanding)\b|\d"
)


def candidates(g, raw):
    """Only code selects entities, IDs, roles and executable query templates."""
    if (not raw.strip() or len(raw) > 320 or any(c in raw for c in "\n;@{}")
            or "?" in raw.strip().rstrip("?")):
        return None
    q = combine_org_words(g, normalize(raw))
    products = matching(g, "Product", q)
    orgs = matching(g, "Organization", q)
    codes = identifiers(q)
    if len(products) > 1 or len(orgs) > 2 or len(codes) > 1:
        return None
    if codes:
        code = next(iter(codes))
        if not any(d["kind"] == "Booking" and normalize(d["name"]) == normalize(code)
                   for _, d in g.nodes(data=True)):
            return None

    names = {k: normalize(g.nodes[k]["name"]) for k in products + orgs}
    if any(not re.search(r"\b" + re.escape(n) + r"\b", q) for n in names.values()):
        return None
    orgs.sort(key=lambda k: (" " + q + " ").index(" " + names[k] + " "))
    masked = q
    for k in sorted(names, key=lambda k: -len(names[k])):
        tag = "Product" if k in products else ("CompanyA", "CompanyB")[orgs.index(k)]
        masked, count = re.subn(r"\b" + re.escape(names[k]) + r"\b", tag, masked)
        if count != 1:
            return None
    for code in codes:
        masked = re.sub(r"\b" + normalize(code).replace(" ", " ?") + r"\b", "Booking", masked)
    if UNSAFE.search(masked):
        return None
    # Reject dangling entity filters. A clause such as "from shipping" is a verb.
    for prep, word in re.findall(r"\b(for|from|about|at|to|in|by|with) (?:the |our )?(\w+)", masked):
        if word in {"CompanyA", "CompanyB", "Product", "Booking", "us", "time", "on", "helm"}:
            continue
        if (prep == "from" and word.endswith("ing")) or (prep == "to" and word in {
            "provide", "deliver", "supply", "lend", "work", "serve", "pitch", "support", "take"
        }):
            continue
        return None

    scope = " ".join([*names.values(), *codes])
    options = {}
    words = set(masked.split())
    edges = {k for _, _, k in g.in_edges(list(names), keys=True)}
    if len(orgs) == 2 and not products and not codes:
        if "if" in words or "when" in words:
            for label, (supplier, buyer) in zip(("first", "second"), (orgs, orgs[::-1])):
                options[label] = (f"lose {names[supplier]} as supplier to {names[buyer]}", supplier)
    elif len(orgs) <= 1:
        if codes or (products and "FOR_PRODUCT" in edges and words & {
            "time", "timetable", "shipment", "shipping", "delivery", "dispatch", "arrival", "arrive"
        }):
            options["delay"] = ("delayed shipment " + scope, None)
        if products and not codes and "INVOLVES" in edges and words & {"who", "whose", "person"}:
            options["lead"] = ("who leads " + scope, None)
            options["help"] = ("who offered help with " + scope, None)
        if not orgs and not codes and words & {"customers", "buyers", "clients", "feedback"}:
            options["complaints"] = ("complaints " + scope, None)
        if orgs and not products and not codes and "CUSTOMER" in edges and words & {
            "month", "monthly", "recurring", "volume", "quantity"
        }:
            options["order"] = ("monthly order " + scope, None)
    if options:
        return masked, options


def classify(g, question, router):
    plan = candidates(g, question)
    if not plan:
        return None, None
    masked, options = plan
    prompt = ("Choose the topic closest in meaning to the question. Reply with one word only.\n"
              + "\n".join(f"{key}: {LABELS[key]}" for key in options)
              + "\nother: none of these.\nAllowed words: " + ", ".join(options) + ", other.")
    try:
        prediction = Prediction.model_validate(router(prompt, masked))
    except (OSError, subprocess.SubprocessError, ValueError, TypeError):
        return Routing("unavailable"), None
    label = prediction.label.strip().lower()
    route = options.get(label)
    status = "routed" if route else "abstained" if label == "other" else "invalid"
    usage = Routing(status, label if route else None, prediction.input_tokens, prediction.output_tokens)
    return usage, route
