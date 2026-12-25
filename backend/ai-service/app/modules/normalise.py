"""Undo the tricks scammers use to slip past filters, before rules and models read the text.

Handles: full-width / styled letters (NFKC), invisible characters, Cyrillic and Greek look-alike
letters inside Latin words, digits for letters ("0TP", "acc0unt"), spaced or dotted letters
("K.Y.C", "O T P") and emoji or symbols pushed inside a word ("ver🎁ify").

Careful by design: leetspeak and spaced letters are undone only when the result is a known scam
word, so "2GB", "4G", "COVID19" or "I a m" are left alone; look-alike letters are swapped only in
words that already contain Latin letters or consist only of look-alikes, so Russian and Hindi
text is untouched.
"""

import re
import unicodedata

# Words scammers disguise most. shortcut: hand-written list; derive from the model vocabulary if
# robustness tests show many misses outside it.
KEYWORDS = frozenset(
    """otp pin cvv upi kyc pan apk atm sms url aadhaar aadhar account bank blocked suspended
    verify verification update password login click link prize winner won lottery lucky refund
    reward claim free gift urgent payment pay fee fees loan job salary income bonus offer card
    credit debit sbi hdfc icici axis paytm phonepe gpay amazon flipkart netflix whatsapp
    customer support security secure alert expire expired expires deactivated deactivate reactivate
    package parcel delivery courier customs police arrest court legal tax income electricity bill
    disconnected recharge cashback investment crypto bitcoin profit trading double deposit
    withdraw transfer wallet code confirm details number limited today immediately now call
    usps fedex dhl toll fine penalty""".split()
)
_INVISIBLE = re.compile(
    r"[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]"
)
_HOMOGLYPHS = str.maketrans(
    "аеорсухкмтнвіјѕԁӏɡɩοαρτνκεχυΑΒΕΗΙΚΜΝΟΡΤΧΥЅАВЕКМНОРСТХ",
    "aeopcyxkmthbijsdlgioaptvkexuABEHIKMNOPTXYSABEKMHOPCTX",
)
_LOOKALIKE_LETTERS = set("аеорсухкмтнвіјѕԁӏɡɩοαρτνκεχυΑΒΕΗΙΚΜΝΟΡΤΧΥЅАВЕКМНОРСТХ")
_LEET = str.maketrans(
    {
        "0": "o",
        "1": "i",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "@": "a",
        "$": "s",
        "!": "i",
        "|": "l",
    }
)
_LEET_ALT = str.maketrans({"1": "l"})  # "1" is both i and l: try l when i gives no known word
_TOKEN = re.compile(r"[^\s]+")
_EDGES = re.compile(r"([.,!?;:'\"()\[\]{}]*)(.*?)([.,!?;:'\"()\[\]{}]*)", re.DOTALL)
_SPACED = re.compile(r"(?<!\w)(?:\w[.\-_*\s]){2,}\w(?!\w)")
_INSIDE_SYMBOL = re.compile(r"(?<=[^\W\d_])[^\w\s]+(?=[^\W\d_])")


def _is_symbol(chars: str) -> bool:
    return all(unicodedata.category(c) in ("So", "Sk", "Sm", "Cs") for c in chars)


def _fix_word(word: str) -> str:
    letters = [c for c in word if c.isalpha()]
    if letters and (
        any("a" <= c.lower() <= "z" for c in letters)
        or all(c in _LOOKALIKE_LETTERS for c in letters)
    ):
        word = word.translate(_HOMOGLYPHS)
    if any(c.isdigit() or c in "@$!|" for c in word) and any(c.isalpha() for c in word):
        for cand in (word.translate(_LEET), word.translate(_LEET_ALT).translate(_LEET)):
            if cand.lower() in KEYWORDS:
                letters = [c for c in word if c.isalpha()]
                return cand.upper() if all(c.isupper() for c in letters) else cand
    return word


def _fix_token(tok: str) -> str:
    m = _EDGES.fullmatch(tok)
    return tok if not m or not m.group(2) else m.group(1) + _fix_word(m.group(2)) + m.group(3)


def _nfkc(text: str) -> str:
    # Devanagari is left as written: NFKC splits some of its letters, which the models never saw
    return "".join(
        c if "\u0900" <= c <= "\u097f" else unicodedata.normalize("NFKC", c) for c in text
    )


def normalise(text: str) -> str:
    """Return the text as a person would read it; unchanged when nothing was disguised."""
    t = _INVISIBLE.sub("", _nfkc(text))
    t = _INSIDE_SYMBOL.sub(lambda m: "" if _is_symbol(m.group(0)) else m.group(0), t)

    def collapse(m: re.Match[str]) -> str:
        joined = _fix_word(re.sub(r"[.\-_*\s]", "", m.group(0)))
        return joined if joined.lower() in KEYWORDS else m.group(0)

    t = _SPACED.sub(collapse, t)
    return _TOKEN.sub(lambda m: _fix_token(m.group(0)), t)
