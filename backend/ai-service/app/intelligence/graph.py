"""Fraud graph: links ONLY when two reports share an extracted entity (evidence-based).
No inferred or probabilistic edges."""

from typing import Any

import httpx
import networkx as nx

from app.recognition.entities import extract_entities, registered_domain
from app.security.redaction import redact_value

LINK_TYPES = {"url", "email", "phone", "upi", "ip", "crypto_wallet", "domain"}


def url_host(value: str) -> str:
    """Host of an extracted link, or "" when the link is malformed (scam text often is)."""
    try:
        return httpx.URL(value).host or ""
    except (httpx.InvalidURL, ValueError):
        return ""


def build_graph(entries: list[dict[str, Any]]) -> dict[str, Any]:
    g = nx.Graph()
    for e in entries:
        nid = f"entry:{e['id']}"
        g.add_node(nid, kind="entry", label=e.get("label") or e["id"], category=e.get("category"))
        ents = e.get("entities")
        if ents is None:
            ents = [
                {"type": x.type, "value": redact_value(x.type, x.value)}
                for x in extract_entities(e.get("text", ""))
            ]
        for ent in ents:
            if ent["type"] not in LINK_TYPES:
                continue
            value = ent["value"].lower()
            if ent["type"] == "url":
                host = url_host(value)
                if not host:
                    continue
                g.add_node(
                    f"domain:{registered_domain(host)}",
                    kind="domain",
                    label=registered_domain(host),
                )
                g.add_edge(nid, f"domain:{registered_domain(host)}")
                continue
            eid = f"{ent['type']}:{value}"
            g.add_node(eid, kind=ent["type"], label=value)
            g.add_edge(nid, eid)
    # Drop entity nodes linked to only one entry (they do not connect anything)
    for n in [n for n, d in g.nodes(data=True) if d["kind"] != "entry" and g.degree(n) < 2]:
        g.remove_node(n)
    clusters = []
    for comp in nx.connected_components(g):
        members = sorted(n for n in comp if g.nodes[n]["kind"] == "entry")
        if len(members) >= 2:
            shared = sorted(g.nodes[n]["label"] for n in comp if g.nodes[n]["kind"] != "entry")
            clusters.append(
                {"entries": [m.split(":", 1)[1] for m in members], "sharedEntities": shared}
            )
    elements = [
        {"data": {"id": n, "label": d["label"], "kind": d["kind"]}} for n, d in g.nodes(data=True)
    ]
    elements += [{"data": {"id": f"{a}->{b}", "source": a, "target": b}} for a, b in g.edges()]
    return {
        "elements": elements,
        "clusters": clusters,
        "stats": {
            "entries": len(entries),
            "nodes": g.number_of_nodes(),
            "edges": g.number_of_edges(),
            "clusters": len(clusters),
        },
        "method": "Edges connect reports to entities extracted from them; only entities "
        "shared by 2+ reports are shown.",
    }
