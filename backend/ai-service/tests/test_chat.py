"""WhatsApp chat exports: parsing, the scam-script order, and names never leaving the module."""

import json

from app.core.config import Settings
from app.core.context import AnalysisContext
from app.modules.chat import analyze_chat, parse_chat
from app.modules.text import analyze_text

ANDROID = """12/03/2026, 9:15 pm - Messages and calls are end-to-end encrypted.
12/03/2026, 9:15 pm - Riya Sharma: Hello, sorry wrong number! But nice to meet you dear
12/03/2026, 9:20 pm - Arjun: Oh hi, no problem
13/03/2026, 10:02 am - Riya Sharma: Trust me, I earn good profit from crypto trading every week
13/03/2026, 10:03 am - Riya Sharma: My uncle is an expert, guaranteed returns of 30% daily.
You can start small
14/03/2026, 11:40 am - Arjun: How do I start?
14/03/2026, 11:45 am - Riya Sharma: Pay the registration fee of Rs 5000 to this UPI ID urgently, last chance today
"""

IPHONE = """[12/03/26, 9:15:02\u202fPM] Mom: Did you reach home?
[12/03/26, 9:16:10\u202fPM] Me: Yes, just now
[12/03/26, 9:16:40\u202fPM] Mom: Good, eat something
[12/03/26, 9:17:00\u202fPM] Me: Will do, good night
"""


def test_both_export_formats_are_parsed_with_continued_lines() -> None:
    a = parse_chat(ANDROID)
    assert a is not None and len(a) == 6  # the encryption notice is not a message
    assert a[3].text.endswith("You can start small")  # continued on the next line
    i = parse_chat(IPHONE)
    assert i is not None and [m.sender for m in i] == ["Mom", "Me", "Mom", "Me"]
    assert parse_chat("Just a normal message\nwith two lines") is None


def test_scam_script_order_is_detected_and_names_are_hidden(settings: Settings) -> None:
    msgs = parse_chat(ANDROID)
    assert msgs is not None
    ctx = AnalysisContext(settings=settings)
    out = analyze_chat(ctx, "in-1", msgs, "text")
    assert out["followsScamScript"] is True
    assert out["askedForMoneyOrCodes"] == ["Person A"]
    assert list(out["stepsFirstSeenAt"])[:3] == ["trust", "opportunity", "payment_request"]
    assert any(s.group == "chat.script:in-1" for s in ctx.signals)
    dumped = json.dumps(out) + json.dumps([s.reason for s in ctx.signals])
    assert "Riya" not in dumped and "Arjun" not in dumped


def test_family_chat_raises_nothing(settings: Settings) -> None:
    msgs = parse_chat(IPHONE)
    assert msgs is not None
    ctx = AnalysisContext(settings=settings)
    out = analyze_chat(ctx, "in-1", msgs, "text")
    assert out["followsScamScript"] is False and out["timeline"] == []
    assert not [s for s in ctx.signals if s.module.startswith("chat.")]


def test_text_module_runs_chat_analysis_on_exports(settings: Settings) -> None:
    ctx = AnalysisContext(settings=settings)
    analyze_text(ctx, "in-1", ANDROID, "text")
    assert ctx.module_outputs["chat.conversation:in-1"]["followsScamScript"] is True
