"""WhatsApp chat exports: find where a conversation turns into a scam.

Romance, task and investment scams unfold over many messages: friendly contact, building trust,
an "opportunity", then a request for money or codes, often with pressure. One message alone can
look harmless; the order of the steps is the warning sign. This module:

1. recognises a WhatsApp "Export chat" text file (Android and iPhone formats);
2. scores every message (scam rules + the calibrated fraud model on short messages) and tags the
   scam-script steps it contains;
3. reports the first risky message, who asked for money or codes, and whether the conversation
   follows the known script (trust -> opportunity -> payment request) in that order.

Sender names are replaced by "Person A", "Person B"... and message text is already redacted
(phone numbers, e-mails and card numbers masked) before it reaches this module.
"""

import re
from dataclasses import dataclass
from typing import Any

from app.core.context import AnalysisContext, Signal
from app.modules import fraud_model as fm
from app.modules.normalise import normalise
from app.modules.rules import run_rules

MAX_MESSAGES = 500
MAX_CHARS = 200_000
_DATE = r"\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}"
_TIME = r"\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[\s\u202f]?[APap]\.?[Mm]\.?)?"
_ANDROID = re.compile(rf"^\u200e?({_DATE}),?\s({_TIME})\s[-\u2013]\s([^:\n]{{1,60}}?):\s(.*)$")
_IPHONE = re.compile(rf"^\u200e?\[({_DATE}),?\s({_TIME})\]\s([^:\n]{{1,60}}?):\s(.*)$")
_SYSTEM_START = re.compile(rf"^\u200e?\[?{_DATE},?\s{_TIME}\]?\s(?:[-\u2013]\s)?")

STEPS: dict[str, re.Pattern[str]] = {
    "trust": re.compile(
        r"\b(dear|my friend|honey|sweetheart|darling|love you|miss you|trust me|believe me|"
        r"wrong number|nice to meet|god bless|my dear)\b",
        re.I,
    ),
    "opportunity": re.compile(
        r"\b(invest\w*|profit\w*|returns?|earn\w*|commission|part[- ]time|task\w*|trading|"
        r"crypto\w*|bitcoin|usdt|bonus|prize|lottery|reward|double your|guaranteed|"
        r"work from home|salary|income|scheme|opportunity)\b",
        re.I,
    ),
    "payment_request": re.compile(
        r"\b(pay|payment|send (?:me |the )?(?:money|amount|rs|₹)|transfer|deposit|upi|fee|"
        r"charges?|recharge|otp|pin|password|cvv|bank details|account number|gift card|"
        r"processing fee|top[- ]?up|withdraw\w*)\b",
        re.I,
    ),
    "pressure": re.compile(
        r"\b(urgent\w*|immediately|right now|today only|last chance|hurry|limited|or else|"
        r"blocked|police|arrest\w*|legal action|deadline|expire\w*|before it'?s too late)\b",
        re.I,
    ),
}
SCRIPT = ("trust", "opportunity", "payment_request")


@dataclass
class ChatMessage:
    when: str
    sender: str
    text: str


def parse_chat(text: str) -> list[ChatMessage] | None:
    """Messages of a WhatsApp export, or None if the text is not one (needs 4+ messages)."""
    messages: list[ChatMessage] = []
    for line in text[:MAX_CHARS].splitlines():
        m = _ANDROID.match(line) or _IPHONE.match(line)
        if m:
            date, time, sender, body = m.groups()
            messages.append(ChatMessage(f"{date} {time}", sender.strip(), body.strip()))
        elif messages and line.strip() and not _SYSTEM_START.match(line):
            messages[-1].text += "\n" + line.strip()  # a message continued on the next line
    return messages if len(messages) >= 4 else None


def _steps(text: str) -> list[str]:
    clean = normalise(text)
    return [name for name, rx in STEPS.items() if rx.search(clean)]


def analyze_chat(
    ctx: AnalysisContext, input_id: str, messages: list[ChatMessage], modality: str
) -> dict[str, Any]:
    messages = messages[:MAX_MESSAGES]
    people: dict[str, str] = {}
    for msg in messages:
        people.setdefault(msg.sender, f"Person {chr(65 + len(people) % 26)}")
    model = fm.load_fraud_model(ctx.settings.models_dir)
    short = [
        i
        for i, m in enumerate(messages)
        if fm.MIN_WORDS <= fm.word_count(m.text) <= fm.MAX_WORDS and fm.supported_script(m.text)
    ]
    probs: dict[int, float] = {}
    if model is not None and short:
        with ctx.timed("chat.fraud_model"):
            values = model.probabilities([messages[i].text for i in short])
        probs = {i: float(p) for i, p in zip(short, values, strict=True)}

    timeline: list[dict[str, Any]] = []
    first_seen: dict[str, int] = {}
    for i, msg in enumerate(messages):
        hits = [h for h in run_rules(normalise(msg.text)) if h.rule.severity not in ("info", "low")]
        rule_risk = max((h.rule.weight for h in hits), default=0.0)
        risk = max(probs.get(i, 0.0), rule_risk)
        steps = _steps(msg.text)
        for s in steps:
            first_seen.setdefault(s, i)
        if risk >= 0.5 or "payment_request" in steps:
            timeline.append(
                {
                    "index": i + 1,
                    "when": msg.when,
                    "from": people[msg.sender],
                    "steps": steps,
                    "fraudProbability": round(probs[i], 3) if i in probs else None,
                    "rules": sorted({h.rule.title for h in hits})[:3],
                    "text": msg.text[:200],
                }
            )
    risky = [t for t in timeline if (t["fraudProbability"] or 0) >= 0.5 or t["rules"]]
    askers = sorted({t["from"] for t in timeline if "payment_request" in t["steps"]})
    follows_script = all(s in first_seen for s in SCRIPT) and (
        first_seen["trust"] <= first_seen["opportunity"] <= first_seen["payment_request"]
    )
    out = {
        "messages": len(messages),
        "truncated": len(messages) == MAX_MESSAGES,
        "people": len(people),
        "stepsFirstSeenAt": {k: v + 1 for k, v in sorted(first_seen.items(), key=lambda x: x[1])},
        "followsScamScript": follows_script,
        "firstRiskyMessage": risky[0]["index"] if risky else None,
        "askedForMoneyOrCodes": askers,
        "timeline": timeline[:40],
        "note": "Names are replaced by Person A, B... Each message is scored on its own; the "
        "order of the steps is what reveals a slow scam.",
    }
    ctx.output("chat.conversation", input_id, out)
    if follows_script:
        ctx.add_signal(
            Signal(
                module="chat.script",
                kind="rule_match",
                group=f"chat.script:{input_id}",
                title="Conversation follows a known scam script",
                reason=f"The chat moves from building trust (message {first_seen['trust'] + 1}) to "
                f"an 'opportunity' (message {first_seen['opportunity'] + 1}) to asking for money "
                f"or codes (message {first_seen['payment_request'] + 1}"
                + (f", by {', '.join(askers)}" if askers else "")
                + "). Romance, task and investment scams follow this order.",
                source="Detecto conversation analysis",
                strength=0.45 if risky else 0.3,
                confidence=0.8,
                severity="high" if risky else "medium",
                modality=modality,
                input_id=input_id,
                categories={"other.romance": 0.5, "financial.investment": 0.5,
                            "recruitment.task_scam": 0.4},
            )
        )  # fmt: skip
    if risky:
        first = risky[0]
        ctx.add_signal(
            Signal(
                module="chat.turn",
                kind="model_inference",
                group=f"chat.turn:{input_id}",
                title=f"Chat turns risky at message {first['index']}",
                reason=f"{len(risky)} of {len(messages)} messages look like fraud; the first is "
                f"message {first['index']} from {first['from']} ({first['when']}).",
                source="Detecto conversation analysis (rules + calibrated fraud model per message)",
                strength=min(0.5, 0.15 + 0.05 * len(risky)),
                confidence=0.7,
                severity="high" if len(risky) >= 3 else "medium",
                modality=modality,
                input_id=input_id,
            )
        )
    return out
