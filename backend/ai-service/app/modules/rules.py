"""Rule layer: transparent, auditable patterns for known scam techniques.

Each rule has a base weight (its contribution strength to fusion), the categories it points to,
and an optional negation guard (e.g. legitimate bank SMS say "never share your OTP").
Weights are hand-set, documented heuristics, not learned probabilities.
"""

import re
from dataclasses import dataclass, field

RULESET_VERSION = "rules-1.3.0"
_F = re.IGNORECASE | re.UNICODE | re.DOTALL  # windows are bounded by {0,N}

# Includes Hinglish "mat" / "kabhi" / "nahi(n)" ("OTP kisi ko mat batao" = never share the OTP).
NEGATION_INSIDE = re.compile(
    r"\b(do not|don't|dont|never|not to|no one|mat|kabhi|nahi|nahin)\b", _F
)
NEGATION = re.compile(
    r"\b(do not|don't|dont|never|not to|will never|won't|no one)\b[^.!?\n]{0,25}$", _F
)


@dataclass(frozen=True)
class Rule:
    id: str
    title: str
    description: str
    pattern: re.Pattern[str]
    weight: float
    categories: dict[str, float] = field(default_factory=dict)
    negatable: bool = False
    severity: str = "medium"


def _r(p: str) -> re.Pattern[str]:
    return re.compile(p, _F)


RULES: list[Rule] = [
    Rule(
        "urgency",
        "Pressure to act urgently",
        "Scammers create time pressure so victims act before thinking.",
        _r(
            r"\b(urgent(ly)?|immediately|within \d+ ?(hours?|hrs?|minutes?|mins?|days?)|act now|"
            r"last (chance|warning|reminder|date)|expires? (today|tonight|soon|in)|final (notice|warning)|"
            r"right now|asap|today itself)\b"
        ),
        0.18,
        {},
        severity="low",
    ),
    Rule(
        "account_threat",
        "Threat to block or suspend an account",
        "Messages claiming your account, card, SIM or service will be blocked are a common lure.",
        _r(
            r"\b(account|a/c|card|kyc|sim|number|service|wallet|connection|pan)\b.{0,40}"
            r"\b(will be |has been |is |being |get )?(blocked|suspended|deactivated|closed|frozen|"
            r"disabled|terminated|barred|discontinued)\b"
        ),
        0.32,
        {"financial.banking": 1.0},
    ),
    Rule(
        "kyc_update",
        "KYC / PAN / Aadhaar update request",
        "Banks do not ask you to update KYC through links in SMS or chat messages.",
        _r(
            r"\b(kyc|e-?kyc|pan( card)?|aadhaar|aadhar)\b.{0,40}\b(update|verify|verification|"
            r"expired?|pending|link|re-?kyc|incomplete)\b"
        ),
        0.35,
        {"financial.banking": 1.0},
    ),
    Rule(
        "credential_request",
        "Request for OTP, PIN, CVV or password",
        "Legitimate organisations never ask you to share an OTP, PIN, CVV or password.",
        _r(
            r"\b(share|send|enter|provide|tell|confirm|verify|forward|reply with)\b.{0,40}"
            r"\b(otp|one[- ]time password|m?pin|cvv|password|passcode|net ?banking (id|password)|"
            r"login (details|credentials))\b|\b(otp|cvv|m?pin|password)\b.{0,25}\b(share|send|tell|"
            r"forward|reply)\b"
        ),
        0.45,
        {"communication.credential_theft": 1.0},
        negatable=True,
        severity="high",
    ),
    Rule(
        "upi_pin_receive",
        "UPI PIN requested to 'receive' money",
        "A UPI PIN is only ever needed to SEND money. Any request to enter it to receive a payment, "
        "refund or cashback is a scam.",
        _r(
            r"\b(enter|use|type|put)\b.{0,25}\bupi pin\b.{0,50}\b(receive|get|credit(ed)?|refund|"
            r"cashback|accept)\b|\b(receive|get|refund|cashback|accept)\b.{0,50}\b(enter|use|type)\b"
            r".{0,25}\bupi pin\b|\bscan\b.{0,30}\b(qr|code)\b.{0,40}\b(receive|get|credited)\b"
        ),
        0.6,
        {"financial.upi": 1.0},
        severity="critical",
    ),
    Rule(
        "upi_collect",
        "UPI collect / payment request lure",
        "Unexpected UPI collect requests or 'approve to receive' prompts debit your account.",
        _r(
            r"\b(upi|gpay|google pay|phonepe|paytm|bhim)\b.{0,40}\b(collect request|approve|"
            r"request money|pin)\b"
        ),
        0.3,
        {"financial.upi": 1.0},
    ),
    Rule(
        "prize",
        "Prize, lottery or 'you have been selected' claim",
        "Unsolicited prize or lottery wins are a classic advance-fee lure.",
        _r(
            r"\b(you have won|you('ve| have)? won|you('ve| have)? been selected|congratulations|"
            r"winner|lucky draw|lottery|jackpot|claim (your )?(prize|reward|gift)|kbc)\b"
        ),
        0.28,
        {"financial.lottery": 1.0},
    ),
    Rule(
        "advance_fee",
        "Upfront fee to release money, prize or parcel",
        "Paying a 'processing', 'clearance' or 'release' fee to receive money is the advance-fee "
        "scam pattern.",
        _r(
            r"\b(processing|registration|clearance|release|customs|handling|activation|security|"
            r"refundable|insurance|tax|gst|transfer)\s+(fee|fees|charge|charges|deposit|amount)\b"
        ),
        0.38,
        {"financial.advance_fee": 1.0},
    ),
    Rule(
        "job_fee",
        "Payment demanded for a job, training, kit or registration",
        "Genuine employers do not charge candidates for training, registration, laptops or offer "
        "letters.",
        _r(
            r"\b(pay|deposit|transfer|remit|submit)\b.{0,50}\b(training|registration|joining|onboarding|"
            r"laptop|kit|uniform|verification|interview|document|offer letter)\b.{0,20}\b(fee|fees|charge|"
            r"charges|deposit|amount)\b|\b(training|registration|joining|onboarding|interview|laptop|"
            r"kit|security)\s+(fee|fees|charges?|deposit)\b.{0,60}\b(job|position|offer|joining|salary|"
            r"candidate|selected)\b|\b(refundable)\b.{0,30}\b(deposit|fee)\b"
        ),
        0.5,
        {"recruitment.training_fee": 1.0},
        severity="high",
    ),
    Rule(
        "job_offer",
        "Unsolicited job or work-from-home offer",
        "Unsolicited offers with high pay for little work are frequently fraudulent.",
        _r(
            r"\b(offer letter|job offer|work from home|part[- ]time (job|work)|earn (rs\.?|₹|inr|\$)?\s?"
            r"\d[\d,]*|daily (income|earning|payment|salary)|hiring now|vacancy|selected for (the )?"
            r"(post|position|role|job)|appointment letter|home based job)\b"
        ),
        0.14,
        {"recruitment.job_offer": 1.0},
        severity="low",
    ),
    Rule(
        "task_scam",
        "Paid 'tasks' (likes, reviews, ratings) or prepaid tasks",
        "Task scams pay small amounts at first, then demand deposits for 'prepaid' or 'merchant' "
        "tasks.",
        _r(
            r"\b(like|rate|review|subscribe|follow)\b.{0,30}\b(videos?|youtube|products?|hotels?|posts?|"
            r"channels?|pages?)\b.{0,50}\b(earn|paid|income|commission|salary|₹|rs)\b|\b(prepaid|"
            r"merchant|vip|recharge) tasks?\b|\btelegram\b.{0,40}\b(task|job|earn)\b"
        ),
        0.45,
        {"recruitment.task_scam": 1.0},
        severity="high",
    ),
    Rule(
        "investment_returns",
        "Guaranteed or unrealistic investment returns",
        "Guaranteed high returns are the hallmark of investment and crypto fraud.",
        _r(
            r"\b(guaranteed|assured|fixed|risk[- ]free)\s+(daily |weekly |monthly )?(returns?|profits?|"
            r"income)\b|\b(double|triple) your (money|investment|bitcoin|crypto)\b|\b\d{1,3}\s?%\s+"
            r"(daily|weekly|monthly|per day|per week)\s*(returns?|profit)?\b|\b(stock|trading|ipo) "
            r"(tips|group)\b.{0,40}\b(profit|vip|join)\b"
        ),
        0.45,
        {"financial.investment": 1.0},
        severity="high",
    ),
    Rule(
        "crypto",
        "Cryptocurrency payment or wallet mention",
        "Crypto is irreversible and frequently requested by scammers; context matters.",
        _r(
            r"\b(bitcoin|btc|ethereum|usdt|tether|crypto(currency)?|binance|wallet address|"
            r"mining pool|trust ?wallet)\b"
        ),
        0.12,
        {"financial.crypto": 1.0},
        severity="low",
    ),
    Rule(
        "loan",
        "Instant / pre-approved loan offer",
        "Predatory loan apps and fake lenders advertise instant approval without checks.",
        _r(
            r"\b(instant|pre-?approved|guaranteed)\s+(personal\s+)?loans?\b|\bloan (is )?(approved|"
            r"sanctioned)\b|\bno (cibil|credit) (check|score)\b"
        ),
        0.28,
        {"financial.loan": 1.0},
    ),
    Rule(
        "payment_redirection",
        "Changed bank details or payment redirection",
        "Requests to pay into a 'new' or 'updated' account are the core of business email "
        "compromise.",
        _r(
            r"\b(new|updated|changed|different|alternate)\s+(bank|account|payment|banking)\s+(details|"
            r"information|account|instructions)\b|\b(change|update)d?\s+(of\s+)?(our\s+)?(bank|banking|"
            r"account)\s+(details|information)\b|\burgent (wire|bank) transfer\b"
        ),
        0.45,
        {"communication.bec": 1.0},
        severity="high",
    ),
    Rule(
        "gift_cards",
        "Gift-card payment request",
        "Requests to buy gift cards and send the codes are almost always scams.",
        _r(
            r"\b(gift ?cards?|itunes card|google play (gift )?card|amazon (pay )?(gift )?card|steam "
            r"card)\b.{0,50}\b(buy|purchase|send|scratch|codes?)\b|\b(buy|purchase)\b.{0,30}\bgift ?cards?"
        ),
        0.45,
        {"communication.bec": 1.0},
        severity="high",
    ),
    Rule(
        "authority_threat",
        "Police, customs or government threat",
        "Officials do not threaten arrest over phone or chat; 'digital arrest' is always a scam.",
        _r(
            r"\b(police|cbi|customs|narcotics|ncb|enforcement directorate|cyber (cell|crime)|trai|"
            r"court|income tax (department|officer))\b.{0,70}\b(arrest(ed)?|warrant|case|fir|seized|"
            r"illegal|investigation|penalty|summons)\b|\bdigital arrest\b"
        ),
        0.5,
        {"other.impersonation": 1.0},
        severity="high",
    ),
    Rule(
        "tech_support",
        "Remote-access or fake tech-support request",
        "Installing remote-access apps at a stranger's request gives them control of your device.",
        _r(
            r"\b(virus|malware|hacked|infected|compromised|suspicious activity)\b.{0,60}\b(call|contact|"
            r"support|helpline|toll[- ]free)\b|\b(anydesk|teamviewer|quick ?support|rustdesk|"
            r"remote (access|desktop) app)\b"
        ),
        0.4,
        {"other.tech_support": 1.0},
    ),
    Rule(
        "romance_money",
        "Emotional appeal combined with a money request",
        "Romance scammers build trust, then invent emergencies, customs fees or travel costs.",
        _r(
            r"\b(my love|darling|honey|sweetheart|my dear)\b.{0,100}\b(send|transfer|money|gift|customs|"
            r"stuck|hospital|visa|ticket|western union)\b"
        ),
        0.35,
        {"other.romance": 1.0},
    ),
    Rule(
        "marketplace",
        "Marketplace advance / 'army officer' pattern",
        "Fake buyers or sellers ask for token amounts or send QR codes to 'pay' you.",
        _r(
            r"\b(advance (payment|amount)|token amount)\b.{0,50}\b(army|defence|crpf|officer|transfer|"
            r"relocat\w*)\b|\b(army|crpf|defence) (officer|personnel)\b.{0,60}\b(sell|selling|buy|"
            r"posted|transfer)\b"
        ),
        0.35,
        {"other.marketplace": 1.0},
    ),
    Rule(
        "delivery",
        "Parcel or delivery problem notice",
        "Fake delivery notices push you to pay small 'redelivery' fees or enter card details.",
        _r(
            r"\b(parcel|package|shipment|delivery|courier|consignment)\b.{0,60}\b(on hold|held|pending|"
            r"failed|undeliver\w*|address (is )?(incomplete|incorrect|invalid)|reschedule|customs "
            r"(fee|duty)|could not be delivered)\b"
        ),
        0.38,
        {"other.delivery": 1.0},
    ),
    Rule(
        "utility",
        "Electricity / utility disconnection threat",
        "Utilities do not disconnect service via SMS asking you to call a personal number.",
        _r(
            r"\b(electricity|power|gas|water)\b.{0,50}\b(disconnect\w*|cut off|will be cut|"
            r"discontinued)\b"
        ),
        0.45,
        {"other.utility": 1.0},
        severity="high",
    ),
    Rule(
        "refund_lure",
        "Refund or cashback lure",
        "Refund and cashback offers are used to harvest card or UPI details.",
        _r(
            r"\b(refund|cashback|tax refund|income tax refund|reward)\b.{0,40}\b(click|claim|link|"
            r"process|credited|pending|approve)\b"
        ),
        0.28,
        {"financial.upi": 0.5, "financial.banking": 0.5},
    ),
    Rule(
        "secrecy",
        "Request for secrecy",
        "Being told to keep a transaction secret from family or your bank is a strong warning "
        "sign.",
        _r(
            r"\b(do not|don't|dont) (tell|inform|share this with|disclose (this )?to) (anyone|family|"
            r"your bank|bank|others)\b|\bkeep (this|it) (confidential|secret|between us)\b"
        ),
        0.35,
        {},
    ),
    Rule(
        "personal_data",
        "Request for identity documents or bank details",
        "Sending ID documents or bank details to unknown parties enables identity theft.",
        _r(
            r"\b(send|share|provide|upload|submit|whatsapp)\b.{0,30}\b(aadhaar|aadhar|pan card|bank "
            r"details|account (number|details)|card details|photo id|selfie|passport|debit card|"
            r"credit card)\b"
        ),
        0.32,
        {"other.identity_theft": 1.0},
        negatable=True,
    ),
    Rule(
        "money_request",
        "Specific payment amount requested",
        "A request to transfer a specific amount; risky in combination with other signals.",
        _r(r"\b(send|transfer|pay|deposit)\b.{0,25}(rs\.?|₹|inr|\$|usd|usdt)\s?\d[\d,]*"),
        0.18,
        {},
        severity="low",
    ),
    Rule(
        "generic_greeting",
        "Generic greeting",
        "Mass scam messages often use generic greetings instead of your name.",
        _r(
            r"\bdear (customer|user|sir/madam|valued (customer|member)|account holder|candidate|"
            r"beneficiary|winner)\b"
        ),
        0.08,
        {},
        severity="info",
    ),
    Rule(
        "chat_redirect",
        "Move to WhatsApp / Telegram / personal number",
        "Moving the conversation to a private chat avoids platform protections.",
        _r(
            r"\b(whatsapp|telegram|signal)\b.{0,25}\b(me|us|now|on|at|number|hr|manager)\b|"
            r"\bcontact (hr|manager|agent) on\b"
        ),
        0.12,
        {},
        severity="low",
    ),
    # ------------------------------------------------------------ India-specific (rules-1.1.0)
    Rule(
        "courier_contraband",
        "'Illegal items in your parcel' courier call",
        "Callers posing as FedEx/DHL or customs claim a parcel in your name holds drugs or fake "
        "passports, then hand you to fake police. Couriers and police never do this.",
        _r(
            r"\b(parcel|package|courier|consignment|shipment|fedex|dhl|blue ?dart)\b.{0,80}\b(drugs|"
            r"narcotics|mdma|ganja|contraband|fake passports?|illegal (items|goods|substances))\b"
        ),
        0.5,
        {"other.impersonation": 1.0},
        severity="high",
    ),
    Rule(
        "apk_install",
        "Request to install an app file (.apk)",
        "Banks, utilities and the government never send app files over SMS or WhatsApp. Fake "
        "'reward', 'KYC' or 'challan' APKs steal OTPs and banking details.",
        _r(
            r"\b[\w-]{2,40}\.apk\b|\b(download|install)\b.{0,30}\bapk\b|\binstall\b.{0,25}\b(app|"
            r"application)\b.{0,30}\b(from|via|using) (the |this )?(link|file|attachment)\b"
        ),
        0.5,
        {"other.malware": 1.0},
        severity="high",
    ),
    Rule(
        "reward_points",
        "Expiring reward points to 'redeem'",
        "Messages about credit-card or bank reward points expiring today lead to phishing pages "
        "or malicious apps.",
        _r(
            r"\b(reward|bonus|credit card|loyalty)\s+points?\b.{0,60}\b(expir\w*|redeem\w*|worth|"
            r"lapse)\b"
        ),
        0.35,
        {"financial.banking": 1.0},
    ),
    Rule(
        "challan_fastag",
        "Unpaid e-challan or FASTag KYC notice",
        "Fake traffic-challan and FASTag messages link to lookalike payment sites. Check challans "
        "only on echallan.parivahan.gov.in and FASTag through your bank's app.",
        _r(
            r"\b(e-?challan|traffic challan|challan)\b.{0,60}\b(pending|unpaid|due|overdue|pay|"
            r"penalty)\b|\bfastag\b.{0,50}\b(kyc|blocked|deactivat\w*|suspend\w*|expire\w*|update)\b"
        ),
        0.35,
        {"other.impersonation": 1.0},
    ),
    Rule(
        "sim_swap",
        "SIM upgrade, swap or eSIM request",
        "'Upgrade your SIM to 5G' or eSIM activation messages are used to take over your number "
        "and receive your OTPs.",
        _r(
            r"\b(sim|e-?sim)\b.{0,40}\b(upgrade|5g|swap|replacement|activation code|will be "
            r"(blocked|deactivated))\b|\b4g to 5g\b"
        ),
        0.38,
        {"communication.credential_theft": 1.0},
    ),
    Rule(
        "wrong_transfer",
        "'Sent money to you by mistake' refund request",
        "A stranger claims to have paid you by mistake and asks for it back. The 'payment' is "
        "often a fake screenshot or a collect request. Check your bank balance, not the message.",
        _r(
            r"\b(sent|transferred|paid|credited)\b.{0,40}\b(by mistake|mistakenly|wrongly|"
            r"accidentally)\b|\b(return|refund|send back)\b.{0,30}\b(money|amount|payment)\b.{0,30}"
            r"\b(mistake|wrong(ly)?)\b"
        ),
        0.35,
        {"financial.upi": 1.0},
    ),
    Rule(
        "sextortion",
        "Threat to leak private photos or videos",
        "Blackmail with intimate video calls or morphed photos. Do not pay; save evidence and "
        "report at cybercrime.gov.in or 1930. Paying leads to more demands.",
        _r(
            r"\b(video|photos?|pictures?|recording|clip)\b.{0,50}\b(viral|leak\w*|upload\w*|"
            r"send (it )?to (your )?(family|friends|contacts|relatives))\b|\b(nude|obscene|"
            r"intimate|morphed)\s+(video|photos?|pictures?|call)\b"
        ),
        0.55,
        {"other.extortion": 1.0},
        severity="critical",
    ),
    Rule(
        "money_mule",
        "Offer to rent your bank account or SIM",
        "Lending your bank account, UPI ID or SIM for a commission makes you a money mule. "
        "Accounts used this way are frozen and the holder can face criminal charges.",
        _r(
            r"\b(rent|sell|lend|give|provide)\b.{0,25}\b(your )?(bank account|savings account|"
            r"current account|upi id|sim card|atm card)\b.{0,50}\b(earn|commission|(?:per|every|each|a) "
            r"(?:month|week|day)|monthly|weekly|₹|rs\.?|income)\b|\baccount (on|for) rent\b"
        ),
        0.5,
        {"financial.money_mule": 1.0},
        severity="high",
    ),
    Rule(
        "inheritance_lure",
        "Stranger offering a share of a fortune",
        "Letters about a dead relative's millions, an unclaimed fund or a secret transfer are the "
        "oldest advance-fee scam. The fortune does not exist; the fees are real.",
        _r(
            r"\b(late (husband|father|wife|client)|next of kin|inheritance|unclaimed (fund|estate|"
            r"deposit)|deceased (client|customer))\b.{0,160}\b(million|lakh|crore|dollars?|pounds?|"
            r"fund|transfer|share|percent)\b"
        ),
        0.5,
        {"financial.advance_fee": 1.0},
        severity="high",
    ),
    Rule(
        "army_seller_hinglish",
        "'Army' seller asking for a gate-pass fee (Hinglish)",
        "Fake sellers claim to be in the army and ask for a gate-pass, transport or token fee "
        "before delivery. The vehicle or phone does not exist.",
        _r(
            r"\b(army|fauji|crpf|bsf)\b.{0,120}\b(gate ?pass|token|transport|advance|paisa|paise)\b"
            r".{0,60}\b(bhej\w*|jama|de do|kar ?do|karein|send|pay)\b"
        ),
        0.5,
        {"other.marketplace": 1.0},
        severity="high",
    ),
    Rule(
        "insurance_bonus",
        "Insurance bonus or lapsed-policy fee",
        "Callers claiming a policy bonus or refund is waiting ask for a 'processing' or 'GST' "
        "payment first. Insurers pay bonuses without upfront fees.",
        _r(
            r"\b(policy|lic|insurance)\b.{0,50}\b(bonus|maturity|lapsed|refund)\b.{0,50}\b(pay|"
            r"fee|charges?|deposit|gst)\b"
        ),
        0.35,
        {"financial.advance_fee": 1.0},
    ),
    Rule(
        "hinglish_threat",
        "Account, SIM or power 'will be closed' (Hinglish)",
        "Threats such as 'aapka account band ho jayega' are the same block-or-suspend lure in "
        "Hinglish.",
        _r(
            r"\b(account|khata|sim|card|bijli|light|connection|number)\b.{0,40}\b(band|block|bandh|"
            r"cut|kat)\b\s*(ho\s*|kar\s*)?(jayega|jaega|jayegi|diya jayega|di jayegi|denge|dege)\b"
        ),
        0.32,
        {"financial.banking": 0.6, "other.utility": 0.4},
    ),
    Rule(
        "hinglish_otp",
        "OTP or PIN requested (Hinglish)",
        "'OTP bata dijiye' or 'PIN bhejo' is a request for your one-time password or PIN. Never "
        "share it.",
        _r(
            r"\b(otp|pin|cvv|password)\b.{0,25}\b(bata\s?(o|iye|dijiye|de|dein|do)|bhej\s?(o|iye|"
            r"dijiye|de|do)|share kar\s?(o|iye|dijiye|de|do)|de do)\b"
        ),
        0.45,
        {"communication.credential_theft": 1.0},
        negatable=True,
        severity="high",
    ),
    # ------------------------------------------------------------ Modern scams (rules-1.2.0)
    Rule(
        "family_emergency",
        "New-number family or friend emergency lure",
        "Scammers message from an unknown number claiming to be a child, parent or friend whose "
        "phone broke, then ask for an urgent transfer. Always call their old number to verify.",
        _r(
            r"\b(hi|hello|hey)\s+(mom|mum|dad|papa|mummy|bro|sis)\b.{0,80}\b(new number|"
            r"phone (broke|fell|damaged|lost|stopped)|temporar(y|ily) number|can'?t call)\b|"
            r"\b(my phone (is )?(broken|lost|damaged)|save (this|my) new number)\b.{0,80}\b"
            r"(send|transfer|pay|urgent|bill|upi)\b"
        ),
        0.42,
        {"other.impersonation": 1.0},
        severity="high",
    ),
    Rule(
        "fake_debit_alert",
        "Suspicious transaction / 'if not you, call' alert",
        "Fake debit alerts provoke panic so you call a scammer's helpline or click a phishing link "
        "to 'cancel' the charge.",
        _r(
            r"\b(debited|deducted|spent|charged)\b.{0,60}\b(if not (done by |made by )?you|not you|"
            r"did not authorise|unauthorized)\b.{0,50}\b(call|click|cancel|block|report|verify)\b"
        ),
        0.38,
        {"financial.banking": 1.0},
    ),
    Rule(
        "govt_subsidy_lure",
        "Fake government scheme, subsidy or free-gift claim",
        "Official government portals end in .gov.in or .nic.in and never charge fees via SMS or "
        "WhatsApp links to claim benefits.",
        _r(
            r"\b(pm[- ]?(kisan|awas|yojana)|ayushman|free (laptop|scooter|smartphone|5g recharge)|"
            r"ration card|gas subsidy|govt\.? (scheme|subsidy|grant|benefit))\b.{0,70}\b"
            r"(claim|apply|register|link|click|fee|rs\.?|₹|verify|list)\b"
        ),
        0.38,
        {"other.impersonation": 0.7, "financial.advance_fee": 0.3},
    ),
    Rule(
        "loan_harassment",
        "Predatory loan-app contact-list or photo blackmail",
        "Illegal instant-loan apps threaten to send morphed photos or messages to your contacts. "
        "Do not pay further extortion; save evidence and report at cybercrime.gov.in or 1930.",
        _r(
            r"\b(loan|repay(ment)?|overdue)\b.{0,70}\b(contacts? list|family|friends|relatives|"
            r"morphed|nude|viral|defam\w*|whatsapp group)\b"
        ),
        0.55,
        {"other.extortion": 0.7, "financial.loan": 0.3},
        severity="critical",
    ),
    Rule(
        "crypto_recovery",
        "Crypto recovery / frozen-profit withdrawal fee lure",
        "Claims that a 'recovery agent' can retrieve stolen crypto or that you must pay a tax, "
        "gas or verification fee to withdraw trading profits are secondary scams.",
        _r(
            r"\b(recovery (agent|expert|service)|recover (your )?(lost|stolen|scammed) (crypto|"
            r"funds|bitcoin|usdt))\b|\b(withdraw(al)?|unlock|release)\b.{0,50}\b(frozen|trading|"
            r"mining|crypto|usdt|profit)\b.{0,50}\b(fee|tax|gas|deposit|verify)\b|\b(fee|tax|gas|"
            r"deposit)\b.{0,45}\b(withdraw(al)?|unlock|release)\b.{0,50}\b(frozen|trading|mining|"
            r"crypto|usdt|profit)\b"
        ),
        0.48,
        {"financial.crypto": 1.0},
        severity="high",
    ),
    Rule(
        "telegram_channel_lure",
        "VIP Telegram / WhatsApp trading or leaked-exam group",
        "Private Telegram/WhatsApp groups promising guaranteed stock/crypto signals or leaked exam "
        "papers use fake screenshots to collect upfront fees.",
        _r(
            r"\b(vip|premium|paid)\s+(telegram|whatsapp)\s+(group|channel)\b.{0,60}\b"
            r"(profit|signals?|tips|accuracy|leaked|paper|join)\b|\b(sure[- ]?shot|100%)\s+"
            r"(trading|nifty|banknifty|option|betting)\s+(calls?|tips|signals?)\b"
        ),
        0.4,
        {"financial.investment": 1.0},
        severity="high",
    ),
]


@dataclass
class RuleHit:
    rule: Rule
    start: int
    end: int
    text: str


def run_rules(text: str) -> list[RuleHit]:
    hits: list[RuleHit] = []
    for rule in RULES:
        for m in rule.pattern.finditer(text):
            if rule.negatable and (
                NEGATION.search(text[max(0, m.start() - 40) : m.start()])
                or NEGATION_INSIDE.search(m.group(0))
            ):
                continue
            hits.append(RuleHit(rule, m.start(), m.end(), m.group(0)))
            if len([h for h in hits if h.rule.id == rule.id]) >= 3:
                break
    return hits
