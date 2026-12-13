"""Deterministic recommended actions and executive-summary templates."""

from typing import Any

from app.modules.categories import label

REPORT_IN = (
    "If you have lost money or shared bank details, call the National Cyber Crime "
    "Helpline 1930 or report at cybercrime.gov.in (India) immediately, and contact your "
    "bank to freeze the transaction."
)

CATEGORY_ACTIONS: dict[str, list[tuple[str, str, str]]] = {
    "communication.credential_theft": [
        (
            "immediate",
            "Never share an OTP, PIN, CVV or password with anyone.",
            "Banks and companies never ask for these. If you already shared one, call your bank's "
            "official number now to block the card or account.",
        )
    ],
    "financial.upi": [
        (
            "immediate",
            "Do not enter your UPI PIN or scan a QR code to 'receive' money.",
            "A UPI PIN is only used to send money. Decline unexpected collect requests.",
        )
    ],
    "financial.banking": [
        (
            "recommended",
            "Contact your bank using the number printed on your card or its official " "app.",
            "KYC updates are never done through links sent by SMS or chat.",
        )
    ],
    "recruitment.training_fee": [
        (
            "immediate",
            "Do not pay any registration, training or equipment fee for a job.",
            "Genuine employers do not charge candidates. Verify the role on the company's official "
            "careers page.",
        )
    ],
    "recruitment.job_offer": [
        (
            "recommended",
            "Verify the offer directly with the company's official HR contact.",
            "Find contact details on the company's own website, not in the message.",
        )
    ],
    "recruitment.task_scam": [
        (
            "immediate",
            "Stop and do not deposit money for 'tasks'.",
            "Task scams pay small amounts first, then demand larger deposits you will not get back.",
        )
    ],
    "financial.investment": [
        (
            "immediate",
            "Do not invest through tips received by message or social media groups.",
            "Check that the advisor or platform is registered with SEBI (sebi.gov.in).",
        )
    ],
    "financial.crypto": [
        (
            "recommended",
            "Do not send cryptocurrency to people you met online.",
            "Crypto transfers cannot be reversed.",
        )
    ],
    "communication.bec": [
        (
            "immediate",
            "Confirm any change of bank details by phoning a number you already know.",
            "Do not use contact details from the same email or message.",
        )
    ],
    "other.fake_website": [
        (
            "immediate",
            "Do not enter details on this site. Type the official address yourself.",
            "Lookalike and listed phishing sites steal logins and card details.",
        )
    ],
    "other.impersonation": [
        (
            "immediate",
            "Hang up and contact the organisation through its official channels.",
            "Police, customs or courts never conduct 'digital arrests' or demand payment by phone.",
        )
    ],
    "other.malware": [
        (
            "immediate",
            "Do not open the file, enable macros or run attachments.",
            "Delete it. If already opened, disconnect from the internet and run a malware scan.",
        )
    ],
    "other.delivery": [
        (
            "recommended",
            "Track parcels only on the courier's official website or app.",
            "Delivery scams ask for small fees to steal card details.",
        )
    ],
    "other.tech_support": [
        (
            "immediate",
            "Do not install remote-access apps (AnyDesk, TeamViewer) on request.",
            "Uninstall any you installed and change your banking passwords.",
        )
    ],
    "financial.lottery": [
        (
            "recommended",
            "Ignore prize claims you did not enter for.",
            "Paying a fee to release a prize always means a scam.",
        )
    ],
    "other.extortion": [
        (
            "immediate",
            "Do not pay and stop replying. Paying only leads to more demands.",
            "Save screenshots, the profile link and payment details, report at cybercrime.gov.in "
            "or 1930, and use the platform's report button. You are not at fault.",
        )
    ],
    "financial.money_mule": [
        (
            "immediate",
            "Never let anyone use your bank account, UPI ID or SIM for money.",
            "Money passed through 'rented' accounts is fraud proceeds; the account holder's "
            "account is frozen and they can face criminal charges.",
        )
    ],
    "other.malicious_qr": [
        (
            "recommended",
            "Only scan QR codes from sources you trust and check the payee name.",
            "QR codes can hide payment requests and malicious links.",
        )
    ],
    "other.utility": [
        (
            "immediate",
            "Do not call mobile numbers from disconnection messages or install remote-access apps.",
            "Verify your bill status only in your electricity/utility provider's official app or bill.",
        )
    ],
}
FINANCIAL = (
    "financial.",
    "recruitment.training_fee",
    "recruitment.task_scam",
    "communication.credential_theft",
    "communication.bec",
    "other.impersonation",
    "other.extortion",
)


def recommended_actions(verdict: str, category: dict[str, Any]) -> list[dict[str, str]]:
    actions: list[dict[str, str]] = []
    cats = [category["primary"], *category.get("secondary", [])]

    def add(priority: str, action: str, rationale: str) -> None:
        if not any(a["action"] == action for a in actions):
            actions.append({"priority": priority, "action": action, "rationale": rationale})

    if verdict == "inconclusive":
        add(
            "recommended",
            "Treat this content with caution until you can verify it.",
            "Detecto could not analyse it; that is not the same as it being safe.",
        )
        add(
            "optional",
            "Try again with clearer input (paste the text, or a sharper screenshot).",
            "Better input lets more checks run.",
        )
        return actions
    if verdict in ("high", "critical"):
        add(
            "immediate",
            "Do not click links, call numbers, reply, or make any payment.",
            "Multiple strong scam indicators were found.",
        )
    for cat in cats if verdict != "low" else []:
        for p, a, r in CATEGORY_ACTIONS.get(cat, []):
            add(p, a, r)
    if verdict in ("moderate", "high", "critical"):
        if any(c.startswith(FINANCIAL) for c in cats):
            add("immediate" if verdict != "moderate" else "recommended", "Report it.", REPORT_IN)
        add(
            "recommended",
            "Block the sender and report the message as spam in the app you " "received it in.",
            "Reporting helps platforms take the sender down.",
        )
    if verdict in ("low", "limited"):
        add(
            "optional",
            "Still verify unexpected requests through an official channel you " "already know.",
            "A low score means no strong indicators were found, not "
            "that the content is guaranteed safe.",
        )
    return actions


def template_summary(fusion: Any, limitations: list[str], scope: str = "") -> str:
    v = fusion.verdict
    cat = label(fusion.category["primary"])
    secondary = [label(c) for c in fusion.category.get("secondary", [])[:2]]
    sec_txt = f"; also signs of: {', '.join(secondary)}" if secondary else ""
    titles = [f["title"].lower() for f in fusion.findings[:4]]
    joined = "; ".join(titles)
    ext = ""
    if any(f["title"] == "Known malware detected" for f in fusion.findings):
        ext = " The antivirus engine recognised a file as known malware."
    elif fusion.external_evidence_strength == "strong":
        ext = " Independent threat-intelligence sources list at least one link in it."
    scope_note = f" Detecto {scope}." if scope else ""
    if v == "inconclusive":
        return (
            f"Detecto could not reach a conclusion. {fusion.inconclusive_reason} This is not a "
            "sign that the content is safe."
        )
    if v in ("critical", "high"):
        return (
            f"This shows strong signs of a scam ({cat}{sec_txt}) with a heuristic risk score of "
            f"{fusion.risk_score:.0f}/100. Detecto found {len(fusion.findings)} warning sign(s), "
            f"including: {joined}.{ext}{scope_note} Do not act on it."
        )
    if v == "moderate":
        return (
            f"This has several warning signs commonly seen in scams ({cat}{sec_txt}, risk score "
            f"{fusion.risk_score:.0f}/100): {joined}.{ext}{scope_note} Verify it through an "
            "official channel before doing anything."
        )
    if v == "limited":
        return (
            f"Only weak warning signs were found (risk score {fusion.risk_score:.0f}/100): "
            f"{joined}.{scope_note} Stay cautious and verify the sender independently."
        )
    note = (
        f" {len(limitations)} check(s) could not be completed; see Limitations."
        if limitations
        else ""
    )
    return (
        f"Detecto did not find strong scam indicators in this content.{scope_note} This is not a "
        f"guarantee of safety.{note}"
    )
