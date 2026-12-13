"""Diagrams and charts for the project report, drawn with Pillow from the real result files."""

from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

W, H = 1800, 1000
INK = (20, 32, 27)
MUTED = (95, 107, 101)
GREEN = (4, 120, 87)
MINT = (220, 244, 234)
LINE = (170, 186, 178)
WHITE = (255, 255, 255)
ORANGE = (234, 120, 30)
BLUE = (40, 100, 190)
RED = (196, 50, 50)
PALETTE = [GREEN, BLUE, ORANGE, (130, 80, 170), (110, 110, 110)]


def font(size: int, bold: bool = False) -> Any:
    for name in (("arialbd.ttf", "Arial Bold.ttf") if bold else ("arial.ttf", "Arial.ttf")):
        for folder in ("C:/Windows/Fonts", "/usr/share/fonts/truetype/msttcorefonts", ""):
            try:
                return ImageFont.truetype(f"{folder}/{name}" if folder else name, size)
            except OSError:
                continue
    return ImageFont.load_default(size)


def canvas(w: int = W, h: int = H) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    img = Image.new("RGB", (w, h), WHITE)
    return img, ImageDraw.Draw(img)


def centred(d: ImageDraw.ImageDraw, box: tuple[int, int, int, int], lines: list[str], size: int = 30, bold_first: bool = True, fill: tuple[int, int, int] = INK) -> None:  # noqa: E501
    x0, y0, x1, y1 = box
    fonts = [font(size, bold_first and i == 0) for i in range(len(lines))]
    heights = [d.textbbox((0, 0), t, font=f)[3] + 8 for t, f in zip(lines, fonts, strict=True)]
    y = (y0 + y1 - sum(heights)) / 2
    for text, f, h in zip(lines, fonts, heights, strict=True):
        w = d.textlength(text, font=f)
        d.text(((x0 + x1 - w) / 2, y), text, font=f, fill=fill)
        y += h


def node(d: ImageDraw.ImageDraw, box: tuple[int, int, int, int], lines: list[str], fill: tuple[int, int, int] = MINT, outline: tuple[int, int, int] = GREEN, size: int = 28) -> None:  # noqa: E501
    d.rounded_rectangle(box, radius=22, fill=fill, outline=outline, width=4)
    centred(d, box, lines, size)


def arrow(d: ImageDraw.ImageDraw, a: tuple[float, float], b: tuple[float, float], label: str = "", color: tuple[int, int, int] = MUTED) -> None:  # noqa: E501
    d.line([a, b], fill=color, width=5)
    import math

    ang = math.atan2(b[1] - a[1], b[0] - a[0])
    for s in (0.45, -0.45):
        d.line([b, (b[0] - 26 * math.cos(ang + s), b[1] - 26 * math.sin(ang + s))], fill=color, width=5)
    if label:
        f = font(22)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        w = d.textlength(label, font=f)
        d.rectangle((mx - w / 2 - 6, my - 16, mx + w / 2 + 6, my + 14), fill=WHITE)
        d.text((mx - w / 2, my - 14), label, font=f, fill=MUTED)


def title(d: ImageDraw.ImageDraw, text: str, w: int = W) -> None:
    f = font(40, True)
    d.text(((w - d.textlength(text, font=f)) / 2, 28), text, font=f, fill=INK)


# --------------------------------------------------------------------------------- diagrams


def logo(path: Path) -> None:
    img, d = canvas(400, 400)
    d.rounded_rectangle((0, 0, 399, 399), radius=100, fill=(6, 21, 15))
    d.arc((60, 70, 340, 330), start=-90, end=90, fill=(16, 185, 129), width=40)
    d.line([(120, 90), (120, 310)], fill=(16, 185, 129), width=40)
    d.line([(100, 90), (200, 90)], fill=(16, 185, 129), width=40)
    d.line([(100, 310), (200, 310)], fill=(16, 185, 129), width=40)
    d.ellipse((150, 130, 290, 270), outline=(16, 185, 129), width=18)
    d.ellipse((185, 165, 255, 235), fill=(236, 253, 245))
    d.ellipse((222, 175, 244, 197), fill=(6, 21, 15))
    img.save(path)


def architecture(path: Path) -> None:
    img, d = canvas(W, 1050)
    title(d, "Detecto: three separate programs talking over HTTP")
    node(d, (60, 140, 470, 330), ["Users", "Website (PWA)", "Browser extension", "API + SDKs"])
    node(d, (640, 140, 1150, 330), ["Frontend", "React 18 + Vite + TypeScript", "port 5173"])
    node(d, (640, 450, 1150, 720), ["Gateway", "Node.js + Express + TS", "validation, auth, limits,", "storage, PDF, cases"], size=27)  # noqa: E501
    node(d, (1300, 470, 1760, 700), ["AI service", "Python + FastAPI", "all analysis and models"])  # noqa: E501
    node(d, (640, 820, 1150, 990), ["MongoDB", "data that expires (TTL)"], fill=(232, 238, 250), outline=BLUE)  # noqa: E501
    node(d, (1300, 820, 1760, 990), ["Outside world (guarded)", "DNS, RDAP, websites, feeds,", "ClamAV"], fill=(253, 238, 225), outline=ORANGE, size=25)  # noqa: E501
    node(d, (1300, 140, 1760, 330), ["Parse workers", "separate processes,", "time + memory limits"], fill=(240, 240, 240), outline=MUTED, size=26)  # noqa: E501
    arrow(d, (470, 235), (640, 235), "HTTPS")
    arrow(d, (895, 330), (895, 470), "/api/v1 only")
    arrow(d, (1150, 585), (1300, 585), "internal token")
    arrow(d, (895, 700), (895, 820))
    arrow(d, (1530, 700), (1530, 820), "SSRF guard")
    arrow(d, (1530, 470), (1530, 330), "untrusted files")
    img.save(path)


def pipeline(path: Path) -> None:
    img, d = canvas(W, 760)
    title(d, "What happens to one scan (five real stages)")
    stages = [
        ("1 Recognising", ["file type from", "magic bytes,", "not the name"]),
        ("2 Extracting", ["OCR, QR, PDF,", "Word, email, ZIP", "(isolated)"]),
        ("3 Analysing", ["rules, models,", "links, feeds,", "antivirus"]),
        ("4 Fusing", ["noisy-OR of", "evidence +", "hard floors"]),
        ("5 Reporting", ["verdict, reasons,", "actions, limits,", "PDF"]),
    ]
    x = 50
    for i, (head, body) in enumerate(stages):
        node(d, (x, 170, x + 300, 520), [head, *body], size=27)
        if i < len(stages) - 1:
            arrow(d, (x + 300, 345), (x + 350, 345))
        x += 350
    centred(d, (50, 560, 1750, 720), [
        "Each stage is real: the progress bar and notes such as 'Reading page 2 of 3 with OCR'",
        "come from the running pipeline. Unreadable or unsupported input becomes 'inconclusive', never 'safe'.",
    ], size=27, bold_first=False, fill=MUTED)  # fmt: skip
    img.save(path)


def fusion(path: Path) -> None:
    img, d = canvas(W, 900)
    title(d, "Fusion: how separate warning signs become one risk score")
    rows = [("Rule: asks for OTP", 0.45, 0.9), ("Rule: account will be blocked", 0.32, 0.9),
            ("Fraud model: wording", 0.5, 0.88), ("Link: look-alike of a bank", 0.5, 0.85)]  # fmt: skip
    prod = 1.0
    y = 140
    for name, s, c in rows:
        e = s * c
        prod *= 1 - e
        d.text((80, y), name, font=font(30), fill=INK)
        d.rectangle((760, y, 760 + 700 * e, y + 40), fill=GREEN)
        d.text((1500, y), f"e = {s} x {c} = {e:.2f}", font=font(28), fill=MUTED)
        y += 90
    risk = 100 * (1 - prod)
    d.line([(80, y + 10), (1720, y + 10)], fill=LINE, width=3)
    d.text((80, y + 40), "risk = 100 x (1 - (1-e1)(1-e2)(1-e3)(1-e4))", font=font(32, True), fill=INK)
    d.text((80, y + 100), f"= {risk:.1f} out of 100  ->  band 'critical' (80 and above)", font=font(32), fill=GREEN)  # noqa: E501
    d.text((80, y + 170), "Hard evidence sets a minimum: a phishing-feed listing gives at least 85, known malware 95.", font=font(27), fill=MUTED)  # noqa: E501
    d.text((80, y + 215), "The risk score is a severity scale, not a probability. The fraud probability is calculated separately.", font=font(27), fill=MUTED)  # noqa: E501
    img.save(path)


def ml_flow(path: Path) -> None:
    img, d = canvas(W, 820)
    title(d, "How the fraud model was built and chosen")
    boxes = [
        ((40, 150, 380, 420), ["Data", "real SMS (CC BY 4.0)", "Indian synthetic", "Indian adverts"]),
        ((440, 150, 780, 420), ["Clean", "mask phones/IDs", "drop duplicates", "and conflicts"]),
        ((840, 150, 1180, 420), ["Split by group", "near-duplicates kept", "together: 70/15/15"]),
        ((1240, 150, 1760, 420), ["Train candidates", "TF-IDF + logistic reg.", "DistilBERT (2 kinds)", "ensemble"]),  # noqa: E501
        ((40, 520, 560, 780), ["Calibrate", "Platt scaling on", "the validation split"]),
        ((640, 520, 1160, 780), ["Choose", "one fixed rule: best", "validation PR-AUC"]),
        ((1240, 520, 1760, 780), ["Report", "test split + separate", "Indian test set (once)"]),
    ]
    for box, lines in boxes:
        node(d, box, lines, size=26)
    for a, b in (((380, 285), (440, 285)), ((780, 285), (840, 285)), ((1180, 285), (1240, 285)),
                 ((1500, 420), (300, 520)), ((560, 650), (640, 650)), ((1160, 650), (1240, 650))):  # fmt: skip
        arrow(d, a, b)
    img.save(path)


# ------------------------------------------------------------------------------------ charts


def bars(path: Path, heading: str, groups: list[str], series: dict[str, list[float]], ymax: float = 1.0, fmt: str = "{:.2f}") -> None:  # noqa: E501
    img, d = canvas(W, 900)
    title(d, heading)
    x0, y0, x1, y1 = 150, 140, 1740, 760
    for k in range(6):
        y = y1 - (y1 - y0) * k / 5
        d.line([(x0, y), (x1, y)], fill=(230, 236, 233), width=2)
        d.text((60, y - 14), f"{ymax * k / 5:.1f}", font=font(24), fill=MUTED)
    n = len(series)
    gw = (x1 - x0) / len(groups)
    bw = gw * 0.7 / n
    for gi, g in enumerate(groups):
        for si, (_name, vals) in enumerate(series.items()):
            v = vals[gi]
            bx = x0 + gi * gw + gw * 0.15 + si * bw
            top = y1 - (y1 - y0) * min(v, ymax) / ymax
            d.rectangle((bx, top, bx + bw - 6, y1), fill=PALETTE[si % len(PALETTE)])
            label = fmt.format(v)
            d.text((bx + (bw - 6 - d.textlength(label, font=font(20))) / 2, top - 28), label, font=font(20), fill=INK)  # noqa: E501
        gwidth = d.textlength(g, font=font(26, True))
        d.text((x0 + gi * gw + (gw - gwidth) / 2, y1 + 14), g, font=font(26, True), fill=INK)
    lx = x0
    for si, name in enumerate(series):
        d.rectangle((lx, 830, lx + 30, 860), fill=PALETTE[si % len(PALETTE)])
        d.text((lx + 40, 830), name, font=font(24), fill=INK)
        lx += 60 + d.textlength(name, font=font(24))
    img.save(path)


def calibration(path: Path, curves: dict[str, list[dict[str, Any]]]) -> None:
    img, d = canvas(1400, 1200)
    title(d, "Calibration: stated probability vs. what really happened", 1400)
    x0, y0, x1, y1 = 170, 130, 1330, 990
    d.rectangle((x0, y0, x1, y1), outline=LINE, width=3)
    for k in range(6):
        t = k / 5
        d.text((x0 + (x1 - x0) * t - 18, y1 + 12), f"{t:.1f}", font=font(24), fill=MUTED)
        d.text((x0 - 60, y1 - (y1 - y0) * t - 12), f"{t:.1f}", font=font(24), fill=MUTED)
    d.line([(x0, y1), (x1, y0)], fill=LINE, width=3)
    d.text((x0 + 20, y0 + 20), "grey diagonal = perfectly calibrated; circle size = number of messages", font=font(24), fill=MUTED)  # noqa: E501
    for ci, (name, pts) in enumerate(curves.items()):
        col = PALETTE[ci % len(PALETTE)]
        xy = [(x0 + (x1 - x0) * p["mean_predicted"], y1 - (y1 - y0) * p["actual_rate"]) for p in pts]
        if len(xy) > 1:
            d.line(xy, fill=col, width=5)
        for (px, py), p in zip(xy, pts, strict=True):
            r = 6 + min(14, p["n"] ** 0.5)
            d.ellipse((px - r, py - r, px + r, py + r), outline=col, width=4)
        d.rectangle((x0 + 20, y0 + 70 + ci * 40, x0 + 50, y0 + 100 + ci * 40), fill=col)
        d.text((x0 + 60, y0 + 70 + ci * 40), name, font=font(24), fill=INK)
    d.text((x0 + 300, y1 + 60), "probability the model stated (test split)", font=font(26, True), fill=INK)  # noqa: E501
    d.text((x0, y1 + 105), "Most messages sit near 0 or 1 (big circles, close to the diagonal). Middle bins hold only a few", font=font(22), fill=MUTED)  # noqa: E501
    d.text((x0, y1 + 135), "messages each, so their points move a lot by chance. Brier score and ECE summarise all bins.", font=font(22), fill=MUTED)  # noqa: E501
    d.text((20, y0 - 60), "share that were really fraud", font=font(26, True), fill=INK)
    img.save(path)


def build_all(folder: Path, data: dict[str, Any]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    logo(folder / "logo.png")
    architecture(folder / "architecture.png")
    pipeline(folder / "pipeline.png")
    fusion(folder / "fusion.png")
    ml_flow(folder / "ml_flow.png")
    if data.get("experiments"):
        cands = data["experiments"]["candidates"]
        bars(
            folder / "spam_models.png",
            "Spam model candidates (validation split)",
            [c["model"].replace("tfidf_", "").replace("_", " ") for c in cands],
            {k: [c["validation"][k] for c in cands] for k in ("precision", "recall", "f1", "pr_auc")},
        )
    sel = data.get("selection")
    if sel:
        names = [c["model"].split(",")[0].split(" (")[0][:34] for c in sel["candidates"].values()]
        bars(
            folder / "fraud_models.png",
            "Fraud model candidates: F1 on each test set",
            ["validation", "test", "Indian test"],
            {n: [c[p]["f1"] for p in ("validation", "test", "india")] for n, c in zip(names, sel["candidates"].values(), strict=True)},  # noqa: E501
        )
    base = data.get("baseline")
    if base and "calibration_curve" in base.get("test", {}):
        calibration(folder / "calibration.png", {"TF-IDF + logistic regression": base["test"]["calibration_curve"]})  # noqa: E501
