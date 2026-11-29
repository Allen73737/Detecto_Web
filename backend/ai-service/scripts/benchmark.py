"""In-process latency benchmark of the analysis pipeline (warm, network lookups OFF).

    python scripts/benchmark.py [--n 50]

Measures the engine itself (recognition, rules, classifier, fusion, report assembly).
Live network checks and OCR are measured separately because they depend on the network
and the OCR engine/hardware.
"""

import argparse
import platform
import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.core.config import Settings  # noqa: E402
from app.pipeline import run_pipeline  # noqa: E402

SAMPLES = ROOT.parents[1] / "docs" / "samples"


def bench(name: str, fn, n: int) -> None:  # type: ignore[no-untyped-def]
    fn()  # warm-up
    times = []
    for _ in range(n):
        t0 = time.perf_counter()
        fn()
        times.append((time.perf_counter() - t0) * 1000)
    times.sort()
    p95 = times[max(0, int(len(times) * 0.95) - 1)]
    print(f"{name:34s} n={n:3d}  median={statistics.median(times):8.1f} ms  p95={p95:8.1f} ms")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=50)
    ap.add_argument("--ocr", action="store_true", help="also benchmark OCR on the screenshot")
    args = ap.parse_args()
    s = Settings(network_lookups=False, feeds_enabled=False)
    sms = (SAMPLES / "scam_sms.txt").read_text(encoding="utf-8")
    long_text = (sms + " ") * 45  # ~10,000 characters
    pdf = (SAMPLES / "fake_offer_letter.pdf").read_bytes()
    eml = (SAMPLES / "phishing_email.eml").read_bytes()
    print(
        f"platform: {platform.platform()} | {platform.processor()} | python {platform.python_version()}"
    )
    bench("text: scam SMS (214 chars)", lambda: run_pipeline(s, sms, []), args.n)
    bench("text: 10,000 characters", lambda: run_pipeline(s, long_text[:10_000], []), args.n)
    bench("pdf: offer letter", lambda: run_pipeline(s, None, [("o.pdf", pdf)]), args.n)
    bench("email: phishing .eml", lambda: run_pipeline(s, None, [("m.eml", eml)]), args.n)
    if args.ocr:
        png = (SAMPLES / "scam_screenshot.png").read_bytes()
        bench("image: screenshot (OCR)", lambda: run_pipeline(s, None, [("s.png", png)]), 3)


if __name__ == "__main__":
    import os

    os.environ.setdefault("DETECTO_ISOLATE_PARSING", "false")
    main()
