"""Scam campaigns: groups of human-reviewed scam reports that come from the same operation.

Two reports are linked when there is evidence they belong together:
  * wording: character n-gram cosine similarity >= WORDING_THRESHOLD after undoing disguises
    (so "0TP" and "OTP" copies of one template still match), or
  * a shared entity: the same phone number, UPI ID, e-mail, wallet or website domain.
Linked reports form a campaign (connected components). Every campaign lists WHY its members
were linked, so an analyst can check it; nothing is inferred beyond these two kinds of evidence.
"""

import hashlib
from collections import Counter, defaultdict
from datetime import UTC, datetime, timedelta
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from app.intelligence.graph import LINK_TYPES, url_host
from app.modules.normalise import normalise
from app.recognition.entities import extract_entities, registered_domain
from app.security.redaction import redact_value

WORDING_THRESHOLD = 0.6  # chosen on real reported scams: training/eval_campaigns.py
MIN_SIZE = 2


class _Union:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, i: int) -> int:
        while self.parent[i] != i:
            self.parent[i] = self.parent[self.parent[i]]
            i = self.parent[i]
        return i

    def join(self, a: int, b: int) -> None:
        self.parent[self.find(a)] = self.find(b)


def _entity_keys(entry: dict[str, Any]) -> set[str]:
    ents = entry.get("entities")
    if ents is None:
        ents = [
            {"type": x.type, "value": redact_value(x.type, x.value)}
            for x in extract_entities(entry.get("text", ""))
        ]
    keys = set()
    for ent in ents:
        if ent["type"] not in LINK_TYPES:
            continue
        value = ent["value"].lower()
        if ent["type"] == "url":
            if host := url_host(value):
                keys.add(f"domain:{registered_domain(host)}")
        else:
            keys.add(f"{ent['type']}:{value}")
    return keys


def _wording_pairs(texts: list[str], threshold: float) -> list[tuple[int, int, float]]:
    if len(texts) < 2:
        return []
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True)
    mat = vec.fit_transform([normalise(t).lower() for t in texts])
    pairs = []
    for start in range(0, mat.shape[0], 500):  # blocks keep memory flat for thousands of reports
        sims = (mat[start : start + 500] @ mat.T).tocoo()
        for i, j, v in zip(sims.row, sims.col, sims.data, strict=True):
            a = start + int(i)
            if a < j and v >= threshold:
                pairs.append((a, int(j), float(v)))
    return pairs


def _top_terms(texts: list[str], k: int = 6) -> list[str]:
    vec = TfidfVectorizer(stop_words="english", token_pattern=r"(?u)\b[^\W\d_]{3,}\b")  # noqa: S106
    try:
        mat = vec.fit_transform([normalise(t).lower() for t in texts])
    except ValueError:  # only stop words
        return []
    scores = np.asarray(mat.sum(axis=0)).ravel()
    terms = vec.get_feature_names_out()
    return [str(terms[i]) for i in np.argsort(-scores)[:k]]


def _day(value: Any) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def find_campaigns(
    entries: list[dict[str, Any]], threshold: float = WORDING_THRESHOLD
) -> dict[str, Any]:
    entries = [e for e in entries if e.get("text")]
    texts = [e["text"] for e in entries]
    uf = _Union(len(entries))
    reasons: dict[tuple[int, int], str] = {}
    for a, b, _v in _wording_pairs(texts, threshold):
        uf.join(a, b)
        reasons[(a, b)] = "wording"
    by_key: dict[str, list[int]] = defaultdict(list)
    keys = [_entity_keys(e) for e in entries]
    for i, ks in enumerate(keys):
        for key in ks:
            by_key[key].append(i)
    for members in by_key.values():
        for other in members[1:]:
            uf.join(members[0], other)
            reasons.setdefault((members[0], other), "shared_entity")

    groups: dict[int, list[int]] = defaultdict(list)
    for i in range(len(entries)):
        groups[uf.find(i)].append(i)
    now = datetime.now(UTC)
    campaigns = []
    for members in groups.values():
        if len(members) < MIN_SIZE:
            continue
        member_set = set(members)
        links = Counter(r for (a, b), r in reasons.items() if a in member_set and b in member_set)
        key_counts = Counter(k for i in members for k in keys[i])
        dates = sorted(d for i in members if (d := _day(entries[i].get("createdAt"))))
        weeks = [0] * 8
        for d in dates:
            age = (now - d).days // 7
            if 0 <= age < 8:
                weeks[7 - age] += 1
        ids = sorted(str(entries[i]["id"]) for i in members)
        campaigns.append(
            {
                "id": "campaign-" + hashlib.sha1("|".join(ids).encode()).hexdigest()[:10],  # noqa: S324 - an id, not security
                "size": len(members),
                "entries": ids,
                "categories": dict(
                    Counter(entries[i].get("category") or "unknown" for i in members)
                ),
                "sharedEntities": sorted(k for k, c in key_counts.items() if c >= 2),
                "topTerms": _top_terms([texts[i] for i in members]),
                "example": texts[members[0]][:300],
                "linkedBy": {
                    "wording": links.get("wording", 0),
                    "sharedEntity": links.get("shared_entity", 0),
                },
                "firstSeen": dates[0].isoformat() if dates else None,
                "lastSeen": dates[-1].isoformat() if dates else None,
                "lastEightWeeks": weeks,
                "activeThisWeek": bool(dates and now - dates[-1] <= timedelta(days=7)),
            }
        )
    campaigns.sort(key=lambda c: (-c["size"], c["id"]))
    return {
        "campaigns": campaigns,
        "stats": {"entries": len(entries), "campaigns": len(campaigns),
                  "inCampaigns": sum(c["size"] for c in campaigns)},
        "method": f"Reports are linked when their wording is at least {threshold:.0%} similar "
        "(after undoing disguises) or they share a phone number, UPI ID, e-mail, wallet or "
        "website domain. Only human-reviewed scam reports are used.",
    }  # fmt: skip


def match_campaign(
    text: str,
    entries: list[dict[str, Any]],
    threshold: float = WORDING_THRESHOLD,
    found: list[dict[str, Any]] | None = None,
) -> dict[str, Any] | None:
    """The campaign a new message most likely belongs to, or None."""
    if found is None:
        found = find_campaigns(entries, threshold)["campaigns"]
    if not found or not text.strip():
        return None
    by_id = {str(e["id"]): e for e in entries}
    probe = {"id": "__probe__", "text": text}
    best: tuple[float, dict[str, Any]] | None = None
    for c in found:
        members = [by_id[i] for i in c["entries"] if i in by_id]
        pairs = _wording_pairs([text, *(m["text"] for m in members)], threshold)
        sim = max((v for a, _b, v in pairs if a == 0), default=0.0)
        shared = _entity_keys(probe) & set(
            c["sharedEntities"] + [k for m in members for k in _entity_keys(m)]
        )
        score = max(sim, 1.0 if shared else 0.0)
        if score >= threshold and (best is None or score > best[0]):
            best = (score, {**c, "matchedBy": "shared entity" if shared else "wording",
                            "similarity": round(sim, 3)})  # fmt: skip
    return best[1] if best else None
