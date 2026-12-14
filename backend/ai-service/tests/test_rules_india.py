"""India-specific scam rules (rules-1.1.0): each fires on a realistic lure and stays quiet on a
benign look-alike."""

import pytest

from app.core.config import Settings
from app.modules.rules import run_rules
from app.pipeline import run_pipeline


def ids(text: str) -> set[str]:
    return {h.rule.id for h in run_rules(text)}


@pytest.mark.parametrize(
    ("rule", "text"),
    [
        (
            "courier_contraband",
            "This is FedEx. A parcel in your name to Taiwan contains 5 fake passports and MDMA.",
        ),
        ("apk_install", "Download SBI_Rewards.apk to redeem your points before midnight"),
        ("apk_install", "Install the app from this link to update your KYC"),
        ("reward_points", "Your HDFC credit card reward points worth Rs 7,850 expire today"),
        ("challan_fastag", "Your e-challan of Rs 500 is pending. Pay now to avoid court action"),
        ("challan_fastag", "FASTag KYC not updated, your FASTag will be deactivated"),
        ("sim_swap", "Dear customer, upgrade your SIM to 5G free. Reply with the code."),
        ("wrong_transfer", "Sir I sent Rs 3000 to your GPay by mistake, please return the money"),
        ("sextortion", "I have recorded your video call. Pay or it goes viral to your contacts"),
        ("sextortion", "Your morphed photos will be sent to your family"),
        ("money_mule", "Rent your bank account to us and earn Rs 15,000 per month commission"),
        ("money_mule", "Rent your bank account to us and get 20000 every month"),
        ("inheritance_lure", "My late husband left 4 million dollars, help me move it for a share"),
        ("army_seller_hinglish", "Main army mein hoon, pehle gate pass ka paisa bhej do"),
        ("insurance_bonus", "Your LIC policy bonus of Rs 2.4 lakh is pending, pay GST first"),
        ("hinglish_threat", "Aapka account band ho jayega aaj raat tak, turant KYC karein"),
        ("hinglish_threat", "Bijli connection kat diya jayega, is number par call karein"),
        ("hinglish_otp", "Sir aapke phone par OTP aaya hoga, woh bata dijiye"),
    ],
)
def test_india_rules_fire(rule: str, text: str) -> None:
    assert rule in ids(text)


@pytest.mark.parametrize(
    ("rule", "text"),
    [
        ("courier_contraband", "Your parcel has been delivered. Thank you for choosing Blue Dart."),
        ("apk_install", "Update the app from the Play Store to get the new features."),
        ("reward_points", "You earned 120 points on your last purchase."),
        ("sim_swap", "Your SIM card is now active. Welcome to our network."),
        ("wrong_transfer", "Rs 500 credited to your account from Rahul. Ref 4821."),
        ("money_mule", "Open a savings account online in 5 minutes."),
        ("inheritance_lure", "My late father loved this song. See you at the prayer meet."),
        ("army_seller_hinglish", "Mera bhai army mein hai, Diwali par ghar aa raha hai."),
        ("hinglish_otp", "Yeh OTP kisi ko mat batao. Bank kabhi OTP nahi maangta."),
    ],
)
def test_india_rules_stay_quiet_on_benign_text(rule: str, text: str) -> None:
    assert rule not in ids(text)


def test_sextortion_report_gets_specific_help(settings: Settings) -> None:
    rep = run_pipeline(
        settings,
        "I have recorded your nude video call. Send Rs 20000 now or it goes viral to your family.",
        [],
    )
    assert rep.category.primary == "other.extortion"
    titles = " ".join(a.action for a in rep.recommended_actions)
    assert "Do not pay" in titles
    assert "1930" in " ".join(a.rationale for a in rep.recommended_actions)


def test_money_mule_report(settings: Settings) -> None:
    rep = run_pipeline(
        settings,
        "Earn from home! Rent your bank account and UPI ID to our company, Rs 20000 monthly "
        "commission. WhatsApp me now.",
        [],
    )
    assert rep.category.primary == "financial.money_mule"
    assert rep.verdict in ("moderate", "high", "critical")
