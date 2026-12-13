"""Build data/favicon_refs.json: dHash of each brand's official site icon.

Run occasionally (brands redesign icons):  python scripts/build_favicon_refs.py
Fetches each brand's official home page and icon through the SSRF-guarded fetcher. Icons that
are SVG-only or unreachable are skipped and listed in the output, never guessed.
"""

import json
import sys
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.modules import favicon as fav  # noqa: E402
from app.modules.url_features import BRANDS  # noqa: E402
from app.security.safe_fetch import safe_fetch  # noqa: E402


def icon_hashes(domain: str) -> tuple[list[str], str | None]:
    page = safe_fetch(f"https://www.{domain}/", timeout_s=8, max_bytes=1_500_000)
    if page.error or not page.body:
        page = safe_fetch(f"https://{domain}/", timeout_s=8, max_bytes=1_500_000)
    candidates: list[str] = []
    if page.body:
        candidates.append(fav.icon_url(page.body.decode("utf-8", "replace"), page.final_url))
    candidates.append(f"https://{domain}/favicon.ico")
    hashes: list[str] = []
    for url in dict.fromkeys(c for c in candidates if c):
        res = safe_fetch(url, timeout_s=8, max_bytes=fav.MAX_ICON_BYTES, max_redirects=3)
        h = fav.dhash(res.body) if res.body and not res.truncated else None
        if h is not None and f"{h:016x}" not in hashes:
            hashes.append(f"{h:016x}")
    return hashes, None if hashes else (page.error or "no bitmap icon found")


SAME_ICON = {"googlepay": "google"}  # shares its owner's icon, so it adds no information


def main() -> None:
    previous: dict[str, dict[str, list[str]]] = (
        json.loads(fav.REFS_PATH.read_text(encoding="utf-8"))["brands"]
        if fav.REFS_PATH.exists()
        else {}
    )
    out: dict[str, dict[str, object]] = {}
    skipped: dict[str, str] = {}
    for brand, domains in sorted(BRANDS.items()):
        if brand in SAME_ICON:
            continue
        all_hashes: list[str] = []
        for domain in sorted(domains):
            hashes, err = icon_hashes(domain)
            all_hashes += [h for h in hashes if h not in all_hashes]
            if err and not hashes:
                skipped[domain] = err
        if not all_hashes:  # a timeout today must not erase a known icon
            all_hashes = list(previous.get(brand, {}).get("hashes", []))
        if all_hashes:
            out[brand] = {"hashes": all_hashes}
        print(f"{brand:12} {len(all_hashes)} hash(es)")
    fav.REFS_PATH.write_text(
        json.dumps(
            {
                "builtAt": datetime.now(UTC).isoformat(timespec="seconds"),
                "method": "dHash 9x8 of the official site icon (bitmap only)",
                "brands": out,
                "skipped": skipped,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {fav.REFS_PATH} ({len(out)} brands, {len(skipped)} domains skipped)")


if __name__ == "__main__":
    main()
