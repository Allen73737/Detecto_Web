"""Campaigns: linked by similar wording or a shared entity, with the reason recorded."""

from app.intelligence.campaigns import find_campaigns, match_campaign

KYC = "Dear customer your SBI KYC is pending, update now at http://sbi-kyc-update.top or account blocked"
ENTRIES = [
    {"id": "a", "text": KYC, "category": "financial.banking", "createdAt": "2026-12-20T10:00:00Z"},
    {"id": "b", "text": KYC.replace("Dear customer", "Dear user"), "category": "financial.banking"},
    {
        "id": "c",
        "text": "Your SBI K.Y.C is p3nding, upd4te now at http://sbi-kyc-update.top or acc0unt bl0cked",
    },
    {
        "id": "d",
        "text": "You won a lucky draw prize, pay Rs 500 fee to UPI winner@okaxis to claim it",
    },
    {"id": "e", "text": "Totally different words but send the money to winner@okaxis today please"},
    {"id": "f", "text": "Are we still meeting for lunch tomorrow at the usual place"},
]


def test_wording_and_shared_entities_form_campaigns() -> None:
    out = find_campaigns(ENTRIES)
    groups = sorted(sorted(c["entries"]) for c in out["campaigns"])
    assert groups == [["a", "b", "c"], ["d", "e"]]
    kyc = next(c for c in out["campaigns"] if "a" in c["entries"])
    assert kyc["linkedBy"]["wording"] >= 1 and "domain:sbi-kyc-update.top" in kyc["sharedEntities"]
    prize = next(c for c in out["campaigns"] if "d" in c["entries"])
    assert prize["linkedBy"] == {"wording": 0, "sharedEntity": 1}
    assert out["stats"] == {"entries": 6, "campaigns": 2, "inCampaigns": 5}


def test_new_message_is_matched_to_its_campaign() -> None:
    no_link = KYC.replace("SBI", "State Bank").replace("http://sbi-kyc-update.top", "the link")
    hit = match_campaign(no_link, ENTRIES)
    assert hit is not None and "a" in hit["entries"] and hit["matchedBy"] == "wording"
    by_link = match_campaign("Hello, please check http://sbi-kyc-update.top/login", ENTRIES)
    assert by_link is not None and by_link["matchedBy"] == "shared entity"
    assert match_campaign("Happy birthday, have a lovely day", ENTRIES) is None


def test_malformed_links_in_scam_text_do_not_break_grouping() -> None:
    from app.intelligence.graph import build_graph

    bad = [
        {"id": "x", "text": "Claim now at http://4821.fsp49140:4821.fsp49140/x or lose it"},
        {"id": "y", "text": "Claim now at http://4821.fsp49140:4821.fsp49140/x or lose it today"},
        {"id": "z", "text": "Unrelated: visit http://9:9.9/q please"},
    ]
    out = find_campaigns(bad)
    assert [sorted(c["entries"]) for c in out["campaigns"]] == [["x", "y"]]  # by wording only
    assert all(not k.startswith("domain:") for c in out["campaigns"] for k in c["sharedEntities"])
    assert build_graph(bad)["stats"]["clusters"] == 0


def test_masked_numbers_and_shorteners_are_not_evidence() -> None:
    from app.intelligence.graph import link_key

    entries = [
        {"id": "p", "text": "Your parcel is held, pay the customs duty quickly at bit.ly/abc1 now",
         "entities": [{"type": "phone", "value": "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u202210"},
                      {"type": "url", "value": "https://bit.ly/abc1"}]},
        {"id": "q", "text": "Congratulations on winning the cricket quiz, collect from bit.ly/zz9",
         "entities": [{"type": "phone", "value": "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u202210"},
                      {"type": "url", "value": "https://bit.ly/zz9"}]},
    ]  # fmt: skip
    assert find_campaigns(entries)["campaigns"] == []  # same masked tail and shortener: no link
    assert link_key("domain", "blogspot.com") == ""
    assert link_key("upi", "Winner@OkAxis") == "upi:winner@okaxis"
