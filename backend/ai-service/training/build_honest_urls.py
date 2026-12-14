"""Build training/datasets/honest_urls.csv: genuine deep links of reputable sites.

    python training/build_honest_urls.py

Public phishing datasets contain few honest login, account or payment pages, so a model trained on
them learns "login = phishing". This script collects such pages from the open Common Crawl index
(static index files, small byte ranges, one request at a time). Sites in eval/official_urls.txt are
refused here, so that list stays an independent test.
"""

import bisect
import csv
import gzip
import http.client
import json
import random
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.modules.feature_models import url_text  # noqa: E402
from app.recognition.entities import registered_domain  # noqa: E402

CRAWL = "CC-MAIN-2026-43"
BASE = f"https://data.commoncrawl.org/cc-index/collections/{CRAWL}/indexes"
OUT = ROOT / "training" / "datasets" / "honest_urls.csv"
PER_SITE = 30
SITES = """
federalbank.co.in unionbankofindia.co.in indianbank.in iob.in idbibank.in ucobank.com
centralbankofindia.co.in bankofindia.co.in southindianbank.com karnatakabank.com kvb.co.in
rblbank.com bandhanbank.com indusind.com aubank.in dcbbank.com sc.com hsbc.co.in citibank.com
bajajfinserv.in bajajallianz.com policybazaar.com starhealth.in tatacapital.com muthootfinance.com
nseindia.com bseindia.com sebi.gov.in amfiindia.com angelone.in 5paisa.com hdfcfund.com
mca.gov.in gst.gov.in mygov.in eci.gov.in pib.gov.in nhp.gov.in labour.gov.in education.gov.in
mohfw.gov.in maharashtra.gov.in tn.gov.in kerala.gov.in karnataka.gov.in upsc.gov.in ssc.gov.in
cbse.gov.in ignou.ac.in iitb.ac.in iitm.ac.in annauniv.edu du.ac.in vtu.ac.in manipal.edu
bsnl.co.in tatasky.com tataplay.com croma.com reliancedigital.in ajio.com meesho.com nykaa.com
snapdeal.com bigbasket.com blinkit.com firstcry.com lenskart.com shoppersstop.com pantaloons.com
pepperfry.com urbancompany.com olacabs.com redbus.in goibibo.com cleartrip.com yatra.com ixigo.com
airindia.com goindigo.in spicejet.com oyorooms.com practo.com apollopharmacy.in 1mg.com netmeds.com
byjus.com unacademy.com vedantu.com testbook.com monsterindia.com shine.com foundit.in apna.co
hindustantimes.com indianexpress.com moneycontrol.com livemint.com economictimes.com news18.com
chase.com bankofamerica.com wellsfargo.com americanexpress.com capitalone.com barclays.co.uk
lloydsbank.com santander.co.uk ing.com dbs.com wise.com stripe.com squareup.com visa.com
mastercard.com ebay.com etsy.com walmart.com target.com bestbuy.com ikea.com booking.com airbnb.com
expedia.com uber.com netflix.com spotify.com adobe.com dropbox.com zoom.us slack.com salesforce.com
oracle.com ibm.com sap.com cisco.com intel.com samsung.com dell.com hp.com lenovo.com reddit.com
x.com pinterest.com quora.com medium.com stackoverflow.com gitlab.com atlassian.com wordpress.com
shopify.com godaddy.com cloudflare.com digitalocean.com ups.com usps.com royalmail.com irs.gov
gov.uk nhs.uk europa.eu who.int un.org coursera.org edx.org udemy.com khanacademy.org bbc.co.uk
""".split()
SENSITIVE = re.compile(
    r"log-?in|sign-?in|sign-?up|account|verif|secure|update|payment|pay|billing|password|auth|"
    r"customer|support|card|kyc|net-?banking|register|track|order",
    re.I,
)
JUNK = re.compile(r"robots\.txt|\.(?:js|css|png|jpe?g|gif|svg|xml|json|ico|woff2?)(?:\?|$)", re.I)


def get(url: str, span: tuple[int, int] | None = None) -> bytes:
    req = urllib.request.Request(url)  # noqa: S310 - fixed https host
    if span:
        req.add_header("Range", f"bytes={span[0]}-{span[0] + span[1] - 1}")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:  # noqa: S310
                data: bytes = r.read()
                return data
        except (OSError, http.client.HTTPException):
            time.sleep(5 * (attempt + 1))
    raise OSError(f"could not read {url}")


def main() -> None:
    tests = {
        registered_domain(url_text(ln).split("/")[0])
        for ln in (ROOT / "training/eval/official_urls.txt")
        .read_text(encoding="utf-8")
        .splitlines()
        if ln.startswith("http")
    }
    sites = [s for s in dict.fromkeys(SITES) if registered_domain(s) not in tests]
    keys, blocks = [], []
    for line in get(f"{BASE}/cluster.idx").decode("utf-8", "replace").splitlines():
        left, name, offset, length, _ = line.split("\t")
        keys.append(left)
        blocks.append((name, int(offset), int(length)))
    print(len(keys), "index blocks;", len(sites), "sites", flush=True)
    rng = random.Random(42)  # noqa: S311
    rows: list[tuple[str, str]] = []
    if OUT.exists():  # resume after an interruption
        with OUT.open(encoding="utf-8") as f:
            rows = [(r["url"], r["site"]) for r in csv.DictReader(f)]
        done = {s for _, s in rows}
        sites = [s for s in sites if s not in done]
    for site in sites:
        surt = ",".join(reversed(site.split(".")))
        found: dict[str, bool] = {}
        for start in (f"{surt})/", f"{surt}),", f"{surt},"):  # bare domain, then subdomains
            at = max(0, bisect.bisect_left(keys, start) - 1)
            for name, offset, length in blocks[at : at + 2]:
                text = gzip.decompress(get(f"{BASE}/{name}", (offset, length))).decode(
                    "utf-8", "replace"
                )
                for line in text.splitlines():
                    key, _, rest = line.partition(" ")
                    if not key.startswith((f"{surt})", f"{surt},")):
                        continue
                    rec = json.loads(rest.split(" ", 1)[1])
                    u = rec["url"]
                    query = u.partition("?")[2]
                    if rec.get("status") != "200" or JUNK.search(u) or len(u) > 250:
                        continue
                    if (
                        "@" in u
                        or "%40" in u
                        or len(query) > 60
                        or re.search(r"\w{33,}", query)
                        or "jsessionid" in u.lower()
                    ):
                        continue  # may carry personal data or session tokens
                    found[u] = bool(SENSITIVE.search(url_text(u).partition("/")[2]))
                time.sleep(0.15)
        hot = sorted(u for u, s in found.items() if s)
        cold = sorted(u for u, s in found.items() if not s)
        rng.shuffle(hot)
        rng.shuffle(cold)
        picked = hot[: PER_SITE * 2 // 3]
        picked += cold[: PER_SITE - len(picked)]
        rows += [(u, site) for u in picked]
        print(f"{site:28}{len(found):6} pages, {len(hot):5} sensitive -> {len(picked)}", flush=True)
        with OUT.open("w", encoding="utf-8", newline="") as f:
            w = csv.writer(f, lineterminator="\n")
            w.writerow(["url", "site"])
            w.writerows(rows)
    print("wrote", len(rows), "links from", len({s for _, s in rows}), "sites")


if __name__ == "__main__":
    main()
