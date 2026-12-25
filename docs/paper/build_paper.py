"""Build the IEEE-style conference paper (DOCX + PDF) from paper.md.

Uses the project report's renderer, so every results table is filled from the same measured
result files ({{PLACEHOLDERS}}) and cannot disagree with the report. Layout: A4, title block in
one column, body in two columns (IEEE conference style), Times New Roman 10 pt.

    backend/ai-service/.venv/Scripts/python docs/paper/build_paper.py
"""

import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "report"))
import build_report as br  # noqa: E402

OUT_DOCX = HERE / "Detecto_IEEE_Paper.docx"
OUT_PDF = HERE / "Detecto_IEEE_Paper.pdf"
TITLE = "Detecto: Explainable, Robust and Privacy-Preserving Detection of Scam Messages and Links"
AUTHORS = "Allen Francis"
AFFILIATION = "[Department], [College], [City], India · [e-mail]"


def columns(section: object, n: int) -> None:
    sect_pr = section._sectPr  # type: ignore[attr-defined]
    cols = sect_pr.find(qn("w:cols"))
    if cols is None:
        cols = OxmlElement("w:cols")
        sect_pr.append(cols)
    cols.set(qn("w:num"), str(n))
    cols.set(qn("w:space"), "425")  # about 0.75 cm between columns


def main() -> int:
    data = br.live_data()
    br.TABLE_WIDTH_CM, br.FIGURE_WIDTH_CM = 17.6, 8.2
    full_width_table = br.add_table

    def spanning_table(doc: object, rows: list[list[str]]) -> None:
        """Tables span both columns (IEEE style): one-column section around each table."""
        columns(doc.add_section(WD_SECTION.CONTINUOUS), 1)  # type: ignore[attr-defined]
        full_width_table(doc, rows)
        columns(doc.add_section(WD_SECTION.CONTINUOUS), 2)  # type: ignore[attr-defined]

    br.add_table = spanning_table
    doc = Document()
    br.setup(doc)
    for name in ("Normal", "Heading 1", "Heading 2", "Heading 3"):
        doc.styles[name].font.name = "Times New Roman"
    doc.styles["Normal"].font.size = Pt(10)
    doc.styles["Normal"].paragraph_format.line_spacing = 1.0
    doc.styles["Normal"].paragraph_format.space_after = Pt(3)
    for name, size in (("Heading 1", 11), ("Heading 2", 10), ("Heading 3", 10)):
        doc.styles[name].font.size = Pt(size)
        doc.styles[name].font.color.rgb = RGBColor(0, 0, 0)
    sec = doc.sections[0]
    sec.left_margin = sec.right_margin = Cm(1.7)
    sec.top_margin, sec.bottom_margin = Cm(1.9), Cm(2.5)
    for text, size, bold in ((TITLE, 22, False), (AUTHORS, 11, False), (AFFILIATION, 9, False)):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(text)
        run.font.size, run.bold, run.font.name = Pt(size), bold, "Times New Roman"
    body = doc.add_section(WD_SECTION.CONTINUOUS)
    columns(body, 2)
    br.render(doc, (HERE / "paper.md").read_text(encoding="utf-8"), data)
    doc.save(str(OUT_DOCX))
    print(f"wrote {OUT_DOCX.name}")
    if "--no-pdf" not in sys.argv and br.to_pdf(OUT_DOCX, OUT_PDF):
        print(f"wrote {OUT_PDF.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
