"""Normalisation: disguised scam words are undone, honest and non-Latin text is left alone."""

import pytest

from app.modules.normalise import normalise


@pytest.mark.parametrize(
    ("disguised", "expected"),
    [
        ("Share your 0TP now", "Share your OTP now"),
        ("Your acc0unt is bl0cked, v3r1fy now", "Your account is blocked, verify now"),
        ("Update K.Y.C or O T P today", "Update KYC or OTP today"),
        ("Your SBI \u0430cc\u043eunt is susp\u0435nded", "Your SBI account is suspended"),
        (
            "\uff36\uff45\uff52\uff49\uff46\uff59 your \U0001d40a\U0001d418\U0001d402",
            "Verify your KYC",
        ),
        ("ver\U0001f381ify your b\u200bank", "verify your bank"),
        ("P1N and CVV", "PIN and CVV"),
    ],
)
def test_disguises_are_undone(disguised: str, expected: str) -> None:
    assert normalise(disguised) == expected


@pytest.mark.parametrize(
    "honest",
    [
        "Recharge 2GB 4G plan for Rs 299, COVID19 update",
        "I a m fine",
        "Call 1800-123 at 9am",
        "ok \U0001f44d see you",
        "h3llo fr1end",
        "user@mail.com and $500",
        "\u0928\u092e\u0938\u094d\u0924\u0947 \u0915\u093c \u0906\u092a\u0915\u093e \u0916\u093e\u0924\u093e",
        "\u042d\u0442\u043e \u043e\u0431\u044b\u0447\u043d\u043e\u0435 \u0441\u043e\u043e\u0431\u0449\u0435\u043d\u0438\u0435",
    ],
)
def test_honest_and_non_latin_text_is_unchanged(honest: str) -> None:
    assert normalise(honest) == honest
