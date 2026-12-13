"""Download the trained fraud model released by .github/workflows/train-fraud-model.yml.

    python scripts/download_fraud_model.py          # into models/fraud_model/

The file's SHA-256 is pinned in training/fraud_model_release.json, so a changed or tampered
download is refused. Archive members are checked before extraction (no paths outside the folder).
"""

import hashlib
import io
import json
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PIN = ROOT / "training" / "fraud_model_release.json"
DEST = ROOT / "models" / "fraud_model"
ALLOWED = {"meta.json", "baseline.joblib", "model.onnx", "tokenizer.json"}


def main() -> int:
    pin = json.loads(PIN.read_text(encoding="utf-8"))
    print(f"Downloading {pin['url']}")
    with urllib.request.urlopen(pin["url"], timeout=600) as resp:  # noqa: S310 - pinned https URL
        data = resp.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != pin["sha256"]:
        print(f"Checksum mismatch: expected {pin['sha256']}, got {digest}. Not installed.")
        return 1
    staging = DEST.with_name("fraud_model.tmp")
    shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for member in tar.getmembers():
            name = Path(member.name).name
            if member.isdir():
                continue
            if not member.isfile() or name not in ALLOWED or member.name.lstrip("./") != name:
                print(f"Unexpected archive member {member.name!r}. Not installed.")
                return 1
            src = tar.extractfile(member)
            assert src is not None  # noqa: S101 - regular file
            (staging / name).write_bytes(src.read())
    shutil.rmtree(DEST, ignore_errors=True)
    staging.rename(DEST)
    meta = json.loads((DEST / "meta.json").read_text(encoding="utf-8"))
    print(f"Installed {meta['version']} ({meta['kind']}) into {DEST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
