"""Download the UCI SMS Spam Collection (CC BY 4.0) into data/raw/."""

import io
import sys
import urllib.request
import zipfile
from pathlib import Path

URL = "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip"
DEST = Path(__file__).resolve().parents[1] / "data" / "raw"


def main() -> int:
    DEST.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {URL}")
    with urllib.request.urlopen(URL, timeout=120) as resp:  # noqa: S310 - fixed https URL
        data = resp.read()
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        zf.extract("SMSSpamCollection", DEST)
    print(f"Saved to {DEST / 'SMSSpamCollection'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
