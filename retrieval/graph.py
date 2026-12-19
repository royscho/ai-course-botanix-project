"""Step 1. Make the parts we can read directly from the JSON."""
from collections import Counter
from pathlib import Path

import networkx as nx
from pydantic import BaseModel, TypeAdapter, field_validator

DATA = Path(__file__).parent / "data"


class Email(BaseModel):
    message_id: str
    in_reply_to: str | None
    sent_at: str
    sender: str
    to: list[str]
    body: str

    @field_validator("message_id")
    @classmethod
    def valid_id(cls, value):
        if not value.strip() or "@" in value:
            raise ValueError("Invalid message id")
        return value


class Thread(BaseModel):
    thread_id: str
    subject: str
    messages: list[Email]


def read_threads(path=DATA / "emails.json"):
    return TypeAdapter(list[Thread]).validate_json(path.read_bytes())


def person(graph, address):
    # Use the whole address. Two people called Alex may work at different companies.
    address = address.strip().lower()
    local, sep, domain = address.partition("@")
    if not local or not sep or not domain or "@" in domain:
        raise ValueError(f"Invalid address: {address}")
    if domain in graph and graph.nodes[domain]["kind"] != "Organization":
        raise ValueError("Ambiguous domain ID")
    graph.add_node(address, kind="Person", name=address.split("@")[0])
    graph.add_node(domain, kind="Organization", name=domain.removesuffix(".example"))
    # A domain suggests affiliation, not necessarily employment.
    graph.add_edge(address, domain, key="USES_DOMAIN")
    return address


def build_graph(threads):
    graph = nx.MultiDiGraph()
    seen = set()
    for thread in threads:
        if not thread.thread_id.strip() or thread.thread_id in seen:
            raise ValueError(f"Duplicate or invalid thread ID: {thread.thread_id}")
        seen.add(thread.thread_id)
        for msg in thread.messages:
            mid = msg.message_id
            if mid in graph:
                raise ValueError(f"Duplicate message id: {mid}")
            graph.add_node(mid, kind="Email", thread=thread.thread_id,
                           subject=thread.subject, **msg.model_dump())
            graph.add_edge(person(graph, msg.sender), mid, key="SENT")
            for recipient in msg.to:
                graph.add_edge(mid, person(graph, recipient), key="SENT_TO")

    # A reply may appear before its parent in the input file.
    for mid, node in graph.nodes(data=True):
        parent = node.get("in_reply_to")
        if (parent and parent != mid and parent in graph
                and graph.nodes[parent].get("thread") == node["thread"]):
            graph.add_edge(mid, parent, key="REPLIES_TO")
        elif parent:
            node["missing_parent"] = parent
    return graph


def targets(graph, node, relation):
    return [v for _, v, key in graph.out_edges(node, keys=True) if key == relation]


if __name__ == "__main__":
    g = build_graph(read_threads())
    print("Nodes:", dict(Counter(nx.get_node_attributes(g, "kind").values())))
    print("Edges:", dict(Counter(key for _, _, key in g.edges(keys=True))))
    print("Example reply:", "MSG-069 ->", targets(g, "MSG-069", "REPLIES_TO"))
