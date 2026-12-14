"""Download the trained models released by the GitHub training workflows.

    python scripts/download_fraud_model.py                  # both bundles
    python scripts/download_fraud_model.py feature_models   # one of them

The file's SHA-256 is pinned in training/<bundle>_release.json, so a changed or tampered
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
BUNDLES = {
    "fraud_model": {"meta.json", "baseline.joblib", "model.onnx", "tokenizer.json"},
    "feature_models": {
        "meta.json",
        "url.joblib",
        "email.joblib",
        "jobs.joblib",
        "scam_type.joblib",
    },
}


def install(bundle: str) -> int:
    dest = ROOT / "models" / bundle
    pin = json.loads((ROOT / "training" / f"{bundle}_release.json").read_text(encoding="utf-8"))
    print(f"Downloading {pin['url']}")
    with urllib.request.urlopen(pin["url"], timeout=600) as resp:  # noqa: S310 - pinned https URL
        data = resp.read()
    digest = hashlib.sha256(data).hexdigest()
    if digest != pin["sha256"]:
        print(f"Checksum mismatch: expected {pin['sha256']}, got {digest}. Not installed.")
        return 1
    staging = dest.with_name(f"{bundle}.tmp")
    shutil.rmtree(staging, ignore_errors=True)
    staging.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for member in tar.getmembers():
            name = Path(member.name).name
            if member.isdir():
                continue
            if (
                not member.isfile()
                or name not in BUNDLES[bundle]
                or member.name.lstrip("./") != name
            ):
                print(f"Unexpected archive member {member.name!r}. Not installed.")
                return 1
            src = tar.extractfile(member)
            assert src is not None  # noqa: S101 - regular file
            (staging / name).write_bytes(src.read())
    shutil.rmtree(dest, ignore_errors=True)
    staging.rename(dest)
    print(f"Installed {pin['release']} into {dest}")
    return 0


def main() -> int:
    wanted = sys.argv[1:] or list(BUNDLES)
    return max(install(b) for b in wanted)


if __name__ == "__main__":
    sys.exit(main())
