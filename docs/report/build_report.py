"""Build the Detecto project report (DOCX + PDF) from docs/report/content/*.md.

    backend/ai-service/.venv/Scripts/python docs/report/build_report.py          # DOCX + PDF
    backend/ai-service/.venv/Scripts/python docs/report/build_report.py --no-pdf # DOCX only

Run it after every change. Numbers come from the measured result files in the repository
(training reports, test counts, git history), so the report never states a figure by hand.

Markdown subset: # / ## / ### headings, paragraphs, - bullets, 1. numbers, | tables |, ``` code,
> notes, **bold**, `code`, ![caption](figure-name), and {{PLACEHOLDERS}} filled from real data.
The PDF is produced by Microsoft Word (Windows) so it matches the DOCX exactly.
"""

import json
import re
import subprocess
import sys
from datetime import date
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.section import WD_ORIENT  # noqa: F401  (kept for readers extending the layout)
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
AI = ROOT / "backend" / "ai-service"
CONTENT = HERE / "content"
FIGURES = HERE / "figures"
OUT_DOCX = HERE / "Detecto_Project_Report.docx"
OUT_PDF = HERE / "Detecto_Project_Report.pdf"
GREEN = RGBColor(0x04, 0x78, 0x57)
GREY = RGBColor(0x55, 0x5F, 0x5A)

sys.path.insert(0, str(HERE))
import figures  # noqa: E402
import model_cards  # noqa: E402


# ------------------------------------------------------------------------------- live data


TABLE_WIDTH_CM = 16.4  # the paper (two columns) sets these smaller
FIGURE_WIDTH_CM = 15.5


def _json(path: Path) -> dict[str, Any] | None:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def _git(*args: str) -> str:
    try:
        return subprocess.run(
            ["git", *args], cwd=ROOT, capture_output=True, text=True, check=True
        ).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def _count(pattern: str, folder: Path, glob: str) -> int:
    rx = re.compile(pattern, re.MULTILINE)
    return sum(len(rx.findall(p.read_text(encoding="utf-8"))) for p in folder.rglob(glob))


MODEL_NAMES = {
    "baseline": "TF-IDF + logistic regression",
    "distilbert": "DistilBERT (English)",
    "distilmbert": "DistilBERT (multilingual)",
    "minilm": "Multilingual MiniLM",
    "ensemble": "Ensemble (TF-IDF + best transformer)",
    "ensemble3": "Ensemble (TF-IDF + two best transformers)",
}


def live_data() -> dict[str, Any]:
    reports = AI / "training" / "reports"
    data = _collect(reports)
    for key, c in ((data["selection"] or {}).get("candidates") or {}).items():
        c["model"] = MODEL_NAMES.get(key, c["model"])
    if data["shipped"] and "members" not in data["shipped"]:  # v5+ names its members itself
        data["shipped"]["model"] = MODEL_NAMES.get(data["shipped"]["kind"], data["shipped"]["model"])
    return data


def _counts() -> dict[str, str]:
    """Rule and brand counts, read from the running code so the report cannot go stale."""
    sys.path.insert(0, str(AI))
    from app.modules.rules import RULES, RULESET_VERSION
    from app.modules.url_features import BRANDS

    icons = _json(AI / "data" / "favicon_refs.json") or {"brands": {}}
    return {
        "RULE_COUNT": str(len(RULES)),
        "RULE_VERSION": RULESET_VERSION,
        "BRAND_COUNT": str(len(BRANDS)),
        "ICON_BRANDS": str(len(icons["brands"])),
    }


def _collect(reports: Path) -> dict[str, Any]:
    return {
        "spam": _json(AI / "models" / "text_model_meta.json"),
        "experiments": _json(reports / "experiments.json"),
        "selection": _json(reports / "fraud_selection.json"),
        "baseline": _json(reports / "fraud_baseline.json"),
        "transformers": _json(reports / "fraud_transformers.json"),
        "v4_real": _json(reports / "fraud_v4_on_real_test.json"),
        "robustness": _json(reports / "robustness.json"),
        "campaigns": _json(reports / "campaigns_eval.json"),
        "student": _json(reports / "student_meta.json"),
        "explanations": _json(reports / "explanations_eval.json"),
        "shipped": _json(reports / "fraud_model_meta.json"),
        "features": (_json(reports / "feature_models.json") or {}).get("models"),
        "counts": _counts(),
        "tests": {
            "AI service (pytest)": _count(r"^def test_", AI / "tests", "test_*.py"),
            "Gateway (Vitest)": _count(r"^\s*it\(", ROOT / "backend/gateway/src/tests", "*.ts"),
            "Frontend (Vitest)": _count(r"^\s*it\(", ROOT / "frontend/src/tests", "*.ts*"),
            "Extension (node:test)": _count(r"^\s*(?:test|it)\(", ROOT / "extension", "*.test.*"),
            "JS SDK (node:test)": _count(r"^\s*(?:test|it)\(", ROOT / "sdk/js", "*.test.*"),
            "Python SDK (pytest)": _count(r"^def test_", ROOT / "sdk/python/tests", "test_*.py"),
        },
        "commit": _git("log", "-1", "--format=%h (%ad)", "--date=short"),
        "commits": _git("rev-list", "--count", "HEAD"),
        "history": _git("log", "--format=%ad|%s", "--date=short"),
    }


def _f(v: Any, digits: int = 3) -> str:
    return f"{v:.{digits}f}" if isinstance(v, float) else str(v)


def placeholder(name: str, data: dict[str, Any]) -> list[list[str]] | str:
    """Tables (list of rows; first row = header) or text for {{NAME}} markers."""
    sel, spam = data["selection"], data["spam"]
    if name == "DATE":
        return date.today().strftime("%d %B %Y")
    if name in ("RULE_COUNT", "RULE_VERSION", "BRAND_COUNT", "ICON_BRANDS"):
        return data["counts"][name]
    if name == "COMMIT":
        return f"{data['commit']}, {data['commits']} commits"
    if name == "TEST_TABLE":
        rows = [["Test suite", "Automated tests"]]
        rows += [[k, str(v)] for k, v in data["tests"].items()]
        rows.append(["Total", str(sum(data["tests"].values()))])
        return rows
    if name == "TEST_TOTAL":
        return str(sum(data["tests"].values()))
    if name == "SPAM_CANDIDATES" and data["experiments"]:
        rows = [["Model", "Precision", "Recall", "F1", "PR-AUC", "Fit time (s)"]]
        for e in data["experiments"]["candidates"]:
            v = e["validation"]
            rows.append(
                [e["model"], _f(v["precision"]), _f(v["recall"]), _f(v["f1"]), _f(v["pr_auc"]),
                 _f(e["fit_seconds"], 2)]
            )  # fmt: skip
        return rows
    if name == "SPAM_TEST" and spam:
        t = spam["test_metrics"]
        cm = t["confusion_matrix"]
        return [
            ["Metric", "Value"],
            ["Precision", _f(t["precision"])],
            ["Recall", _f(t["recall"])],
            ["F1", _f(t["f1"])],
            ["PR-AUC", _f(t["pr_auc"])],
            ["ROC-AUC", _f(t["roc_auc"])],
            ["Brier score", _f(t["brier"], 4)],
            ["Calibration error (ECE)", _f(t["ece"], 4)],
            ["Confusion matrix (TN / FP / FN / TP)", f"{cm['tn']} / {cm['fp']} / {cm['fn']} / {cm['tp']}"],
        ]  # fmt: skip
    if name == "FRAUD_REAL_COMPARE" and sel and data["v4_real"]:
        old = data["v4_real"]
        rows = [["Model", "Real scams caught", "Real adverts flagged", "Real personal flagged",
                 "F1", "PR-AUC"]]  # fmt: skip

        def rate(v: dict[str, Any] | None) -> str:
            return f"{v['flagged']}/{v['n']} ({v['rate']:.0%})" if v else "-"

        k = old["by_kind"]
        rows.append(["v4 shipped model (before)", rate(k.get("scam")), rate(k.get("spam")),
                     rate(k.get("safe")), _f(old["real_test"]["f1"]),
                     _f(old["real_test"]["pr_auc"])])  # fmt: skip
        for key, c in sel["candidates"].items():
            if "real_test" not in c:
                continue
            k, m = c["real_test_by_kind"], c["real_test"]
            mark = " (chosen)" if key == sel["chosen"] else ""
            rows.append([f"{c['model']}{mark}", rate(k.get("scam")), rate(k.get("spam")),
                         rate(k.get("safe")), _f(m["f1"]), _f(m["pr_auc"])])  # fmt: skip
        return rows
    if name in ("FRAUD_VALIDATION", "FRAUD_TEST", "FRAUD_INDIA", "FRAUD_REAL"):
        part = {"FRAUD_VALIDATION": "validation", "FRAUD_TEST": "test", "FRAUD_INDIA": "india",
                "FRAUD_REAL": "real_test"}[name]  # fmt: skip
        if not sel:
            return "(Run the training workflow to fill this table.)"
        rows = [["Model", "Precision", "Recall", "F1", "PR-AUC", "Brier"]]
        for key, c in sel["candidates"].items():
            if part not in c:
                continue
            m = c[part]
            mark = " (chosen)" if key == sel["chosen"] else ""
            rows.append(
                [f"{c['model']}{mark}", _f(m["precision"]), _f(m["recall"]), _f(m["f1"]),
                 _f(m["pr_auc"]), _f(m["brier"], 4)]
            )  # fmt: skip
        return rows
    if name == "FRAUD_FALSE_ALARMS" and sel:
        kinds = [
            ("advert_or_notice_seen_brand", "Adverts, brands seen in training"),
            ("advert_or_notice_unseen_brand", "Adverts, brands never seen"),
            ("chat", "Personal and work chat"),
            ("scam_template", "Scams (template style) caught"),
            ("scam_organic", "Scams (organic style) caught"),
        ]
        rows = [["Indian test messages", *[c["model"] for c in sel["candidates"].values()]]]
        for k, label in kinds:
            row = [label]
            for c in sel["candidates"].values():
                v = c["india_by_kind"].get(k)
                row.append(f"{v['flagged']} of {v['n']} ({v['rate']:.0%})" if v else "-")
            rows.append(row)
        return rows
    if name == "FRAUD_COST" and sel:
        rows = [["Model", "Size (MB)", "Latency, one message (ms)", "Per message in a batch (ms)"]]
        for c in sel["candidates"].values():
            lat = c["latency_ms"]
            rows.append([c["model"], _f(c.get("size_mb") or "-", 1), _f(lat["single_median"], 2),
                         _f(lat["per_message_in_batch"], 2)])  # fmt: skip
        return rows
    if name == "FRAUD_CHOSEN":
        if not sel:
            return "not yet selected"
        return sel["candidates"][sel["chosen"]]["model"]
    if name == "FRAUD_DATA" and data["baseline"]:
        d = data["baseline"]["data"]
        rows = [["Source", "Messages kept"]]
        names = {
            "smishing_5971:ham": "Real SMS, personal (ham)",
            "smishing_5971:spam": "Real SMS, advertising spam (not fraud)",
            "smishing_5971:smishing": "Real SMS, smishing (fraud)",
            "india_synthetic:safe": "Indian synthetic, genuine look-alikes (not fraud)",
            "india_synthetic:scam": "Indian synthetic, scams (fraud)",
            "india_adverts:spam": "Indian real adverts, four brands (not fraud)",
            "scamshield_real:scam": "Real reported SMS scams, Scam Shield (fraud, capped at 2,500)",
            "scamshield_real:spam": "Real reported SMS adverts, Scam Shield (not fraud)",
            "scamshield_real:safe": "Real personal SMS, Scam Shield (not fraud)",
            "detecto_authored:scam": "Scam types written for Detecto (fraud)",
            "detecto_authored:safe": "Honest look-alikes written for Detecto (not fraud)",
        }
        for k, v in d["by_source_and_label"].items():
            rows.append([names.get(k, k), str(v)])
        rows.append(["Total after removing duplicates", f"{d['n']} ({d['fraud']} fraud)"])
        for s, v in d["splits"].items():
            rows.append([f"{s.capitalize()} split", f"{v['n']} ({v['fraud']} fraud)"])
        return rows
    feats = data["features"]
    titles = {"url": "Link model", "email": "Email model", "jobs": "Job-advert model"}
    if name == "FEATURE_TABLE" and feats:
        rows = [["Model", "Method", "Examples", "Precision", "Recall", "F1", "PR-AUC"]]
        for k, title in titles.items():
            m, t = feats[k], feats[k]["test"]
            rows.append([title, m["model"], f"{m['n']:,}", _f(t["precision"]), _f(t["recall"]),
                         _f(t["f1"]), _f(t["pr_auc"])])  # fmt: skip
        return rows
    if name == "FEATURE_UNSEEN" and feats:
        rows = [["Model", "Test on data from a source it never saw", "Result"]]
        for k, title in titles.items():
            for what, v in feats[k]["unseen"].items():
                rows.append([title, what, f"{v['flagged']:,} of {v['n']:,} ({v['rate']:.1%})"])
        u = feats["scam_type"]["unseen"]
        rows.append(["Scam-type model", f"right type on {u['n']} unseen Indian scams",
                     f"{u['model_accuracy']:.0%} (rules alone {u['rules_accuracy']:.0%})"])  # fmt: skip
        return rows
    rob = data.get("robustness")
    if name == "ROBUSTNESS" and rob:
        rows = [["Disguise", "Model, no defence", "Model + defence", "Rules, no defence",
                 "Rules + defence"]]  # fmt: skip
        for k, v in rob["caught"].items():
            rows.append([k, f"{v['model_without_defence']:.0%}", f"{v['model_with_defence']:.0%}",
                         f"{v['rules_without_defence']:.0%}", f"{v['rules_with_defence']:.0%}"])  # fmt: skip
        h = rob["honest_flagged"]
        rows.append([f"Honest messages wrongly flagged ({rob['honest']})",
                     f"{h['without_defence']:.1%}", f"{h['with_defence']:.1%}", "-", "-"])  # fmt: skip
        return rows
    camp = data.get("campaigns")
    if name == "CAMPAIGN_EVAL" and camp:
        rows = [["Wording threshold", "Campaigns", "Reports grouped", "Purity", "Largest"]]
        for v in camp["train_sweep"]:
            mark = " (chosen)" if v["threshold"] == camp["chosen_threshold"] else ""
            rows.append([f"{v['threshold']}{mark}", str(v["campaigns"]),
                         f"{v['reports_grouped']:.0%}", f"{v['purity']:.1%}", str(v["largest"])])  # fmt: skip
        t = camp["test"]
        rows.append([f"Test split at {t['threshold']}", str(t["campaigns"]),
                     f"{t['reports_grouped']:.0%}", f"{t['purity']:.1%}", str(t["largest"])])  # fmt: skip
        return rows
    stu = data.get("student")
    if name == "STUDENT" and stu:
        rows = [["Model", "Size", "Test F1", "Real-SMS F1", "Real scams caught", "Indian set F1"]]
        k = stu["real_test_by_kind"]["scam"]
        rows.append([f"Teacher ({stu['teacher']})", "123 MB", _f(stu["teacher_test"]["f1"]),
                     _f(stu["teacher_real_test"]["f1"]), "-", "-"])  # fmt: skip
        rows.append([f"Student ({stu['version']})", f"{stu['size_kb']} KB", _f(stu["test"]["f1"]),
                     _f(stu["real_test"]["f1"]), f"{k['rate']:.0%}", _f(stu["india"]["f1"])])  # fmt: skip
        a = stu["agreement_with_teacher"]
        rows.append(["Agreement with the teacher", "-", f"{a['test']:.0%}", f"{a['real_test']:.0%}",
                     "-", "-"])  # fmt: skip
        return rows
    exp = data.get("explanations")
    if name == "EXPLANATIONS" and exp:
        rows = [["Phrases removed", "Messages", "Drop: highlighted", "Drop: random",
                 "Fell below 0.5: highlighted", "Fell below 0.5: random"]]  # fmt: skip
        for k, v in exp["deletion_test"].items():
            rows.append([k.split("=")[1], str(v["messages"]), _f(v["drop_explained"]),
                         _f(v["drop_random"]), f"{v['flipped_explained']:.0%}",
                         f"{v['flipped_random']:.0%}"])  # fmt: skip
        return rows
    if name == "HISTORY":
        rows = [["Date", "Change"]]
        for line in reversed(data["history"].splitlines()):
            d, _, s = line.partition("|")
            rows.append([d, s])
        return rows
    return f"[{name}: data not available yet]"


# ------------------------------------------------------------------------------ rendering


def _shade(cell: Any, hex_fill: str) -> None:
    props = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    props.append(shd)


def _inline(par: Any, text: str, size: float | None = None) -> None:
    """**bold** and `code` inside a paragraph."""
    for part in re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = par.add_run(part[2:-2])
            run.bold = True
        elif part.startswith("`") and part.endswith("`"):
            run = par.add_run(part[1:-1])
            run.font.name = "Consolas"
            run.font.size = Pt(9.5)
            run.font.color.rgb = GREEN
        else:
            run = par.add_run(part)
        if size and not (part.startswith("`") and part.endswith("`")):
            run.font.size = Pt(size)


def add_table(doc: Any, rows: list[list[str]]) -> None:
    table = doc.add_table(rows=len(rows), cols=len(rows[0]))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    cols = len(rows[0])
    need = []
    for j in range(cols):
        cells = [re.sub(r"[*`]", "", r[j]) for r in rows]
        longest_word = max(len(w) for c in cells for w in (c.split() or [""]))
        need.append(max(min(max(len(c) for c in cells), 60), longest_word * 1.25, 9))
    widths = [Cm(TABLE_WIDTH_CM * n / sum(need)) for n in need]
    for j, width in enumerate(widths):
        table.columns[j].width = width
    for i, row in enumerate(rows):
        props = table.rows[i]._tr.get_or_add_trPr()
        props.append(OxmlElement("w:cantSplit"))  # never break a row across pages
        if i == 0:
            props.append(OxmlElement("w:tblHeader"))  # repeat the header on every page
        for j, value in enumerate(row):
            cell = table.cell(i, j)
            cell.width = widths[j]
            cell.text = ""
            p = cell.paragraphs[0]
            _inline(p, value, 9.5)
            p.paragraph_format.space_after = Pt(0)
            if len(rows) <= 8 and i < len(rows) - 1:
                p.paragraph_format.keep_with_next = True  # keep short tables on one page
            if i == 0:
                for run in p.runs:
                    run.bold = True
                    run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
                _shade(cell, "047857")
            elif i % 2 == 0:
                _shade(cell, "EEF6F2")
    doc.add_paragraph()


def add_toc(doc: Any) -> None:
    p = doc.add_paragraph()
    run = p.add_run()
    begin, instr, sep, end = (OxmlElement("w:fldChar"), OxmlElement("w:instrText"),
                              OxmlElement("w:fldChar"), OxmlElement("w:fldChar"))  # fmt: skip
    begin.set(qn("w:fldCharType"), "begin")
    instr.set(qn("xml:space"), "preserve")
    instr.text = 'TOC \\o "1-2" \\h \\z \\u'
    sep.set(qn("w:fldCharType"), "separate")
    end.set(qn("w:fldCharType"), "end")
    note = OxmlElement("w:t")
    note.text = "Right-click and choose Update Field to refresh the table of contents."
    for el in (begin, instr, sep, note, end):
        run._r.append(el)


def page_numbers(section: Any) -> None:
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    for kind, text in (("begin", None), (None, "PAGE"), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        run._r.append(el)


def setup(doc: Any) -> None:
    st = doc.styles
    st["Normal"].font.name = "Calibri"
    st["Normal"].font.size = Pt(11)
    st["Normal"].paragraph_format.space_after = Pt(6)
    st["Normal"].paragraph_format.line_spacing = 1.15
    for name, size in (("Heading 1", 18), ("Heading 2", 14), ("Heading 3", 12)):
        st[name].font.name = "Calibri"
        st[name].font.size = Pt(size)
        st[name].font.color.rgb = GREEN
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21.0)
    for side in ("left_margin", "right_margin"):
        setattr(sec, side, Cm(2.3))
    sec.top_margin = sec.bottom_margin = Cm(2.2)
    page_numbers(sec)


def title_page(doc: Any, data: dict[str, Any]) -> None:
    for _ in range(3):
        doc.add_paragraph()
    logo = FIGURES / "logo.png"
    if logo.exists():
        doc.add_picture(str(logo), width=Cm(3.2))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    for text, size, bold, color in (
        ("DETECTO", 34, True, GREEN),
        ("Check Before You Trust", 15, False, GREY),
        ("An explainable, multi-modal fraud and scam detection system", 14, False, None),
        ("Final-year B.Tech major project report", 13, True, None),
        ("Submitted by: Allen Francis", 12, False, None),
        ("[Register number]   [Department]   [College]", 11, False, GREY),
        ("Project guide: [Guide's name]", 11, False, GREY),
        (f"Report generated {placeholder('DATE', data)} from commit {data['commit']}", 9.5, False, GREY),
    ):  # fmt: skip
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(text)
        run.font.size, run.bold = Pt(size), bold
        if color:
            run.font.color.rgb = color
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def render(doc: Any, md: str, data: dict[str, Any]) -> None:
    lines = []
    for raw in md.splitlines():  # generated sections expand into ordinary report markdown
        lines += model_cards.cards_markdown(data) if raw.strip() == "{{MODEL_CARDS}}" else [raw]
    i = 0
    def inline_value(m: re.Match[str]) -> str:
        value = placeholder(m.group(1), data)
        return value if isinstance(value, str) else m.group(0)

    lines = [
        re.sub(r"\{\{(RULE_COUNT|RULE_VERSION|BRAND_COUNT|ICON_BRANDS)\}\}", inline_value, x) for x in lines
    ]
    while i < len(lines):
        line = lines[i].rstrip()
        if "{{" in line and not re.fullmatch(r"\{\{\w+\}\}", line.strip()):
            line = lines[i] = re.sub(r"\{\{(\w+)\}\}", inline_value, line)
        if not line.strip():
            i += 1
            continue
        if line.strip() == "<<PAGEBREAK>>":
            doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
        elif line.strip() == "<<TOC>>":
            add_toc(doc)
        elif m := re.fullmatch(r"\{\{(\w+)\}\}", line.strip()):
            value = placeholder(m.group(1), data)
            if isinstance(value, list):
                add_table(doc, value)
            else:
                _inline(doc.add_paragraph(), value)
        elif line.startswith("#"):
            level = len(line) - len(line.lstrip("#"))
            doc.add_heading(line.lstrip("#").strip(), level=min(level, 3))
        elif line.startswith("```"):
            code = []
            i += 1
            while i < len(lines) and not lines[i].startswith("```"):
                code.append(lines[i])
                i += 1
            p = doc.add_paragraph()
            run = p.add_run("\n".join(code))
            run.font.name, run.font.size = "Consolas", Pt(9)
            p.paragraph_format.left_indent = Cm(0.5)
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-+:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            add_table(doc, rows)
            continue
        elif m := re.fullmatch(r"!\[(.*)\]\((.+)\)", line.strip()):
            path = FIGURES / f"{m.group(2)}.png"
            if path.exists():
                doc.add_picture(str(path), width=Cm(FIGURE_WIDTH_CM))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
                doc.paragraphs[-1].paragraph_format.keep_with_next = True
                cap = doc.add_paragraph()
                cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
                run = cap.add_run(m.group(1))
                run.italic, run.font.size, run.font.color.rgb = True, Pt(9.5), GREY
        elif line.startswith("> "):
            p = doc.add_paragraph()
            p.paragraph_format.left_indent = Cm(0.6)
            _inline(p, line[2:])
            for run in p.runs:
                run.font.color.rgb = GREEN
        elif m := re.match(r"^(\s*)([-*]|\d+\.) (.*)$", line):
            text = [m.group(3)]
            while i + 1 < len(lines) and re.match(r"^\s+[^\s\-*]", lines[i + 1]):
                i += 1
                text.append(lines[i].strip())
            nested = len(m.group(1)) >= 2
            if m.group(2) in "-*":
                p = doc.add_paragraph(style="List Bullet 2" if nested else "List Bullet")
            else:
                p = doc.add_paragraph()
                p.paragraph_format.left_indent = Cm(0.95)
                p.paragraph_format.first_line_indent = Cm(-0.8)
                p.paragraph_format.tab_stops.add_tab_stop(Cm(0.95))
                p.add_run(f"{m.group(2)}\t")
            p.paragraph_format.space_after = Pt(3)
            _inline(p, " ".join(text))
        else:
            if re.fullmatch(r"\*\*Q\d+[a-z]?\..*\*\*", line):
                p = doc.add_paragraph()
                p.paragraph_format.keep_with_next = True
                p.paragraph_format.space_after = Pt(1)
                _inline(p, line)
                i += 1
                continue
            para = [line]
            while (
                i + 1 < len(lines)
                and lines[i + 1].strip()
                and not re.match(r"^(#|\||```|> |\s*[-*] |\d+\. |!\[|\{\{|<<)", lines[i + 1])
            ):
                i += 1
                para.append(lines[i].strip())
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            _inline(p, " ".join(para))
        i += 1


def to_pdf(docx: Path, pdf: Path) -> bool:
    """Ask Microsoft Word to refresh the table of contents and export a PDF."""
    script = f"""
$ErrorActionPreference = 'Stop'
$w = New-Object -ComObject Word.Application
$w.Visible = $false; $w.DisplayAlerts = 0
try {{
  $d = $w.Documents.Open('{docx}', $false, $false)
  foreach ($t in $d.TablesOfContents) {{ $t.Update() }}
  $d.Fields.Update() | Out-Null
  $d.Save()
  $d.SaveAs2('{pdf}', 17)
  $d.Close($false)
}} finally {{ $w.Quit() }}
"""
    try:
        subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
            check=True,
            timeout=600,
        )
        return pdf.exists()
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"PDF export skipped ({type(exc).__name__}); open the DOCX in Word and save as PDF.")
        return False


def main() -> int:
    data = live_data()
    figures.build_all(FIGURES, data)
    doc = Document()
    setup(doc)
    title_page(doc, data)
    for path in sorted(CONTENT.glob("*.md")):
        render(doc, path.read_text(encoding="utf-8"), data)
    doc.save(str(OUT_DOCX))
    print(f"wrote {OUT_DOCX.relative_to(ROOT)}")
    if "--no-pdf" not in sys.argv and to_pdf(OUT_DOCX, OUT_PDF):
        print(f"wrote {OUT_PDF.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
