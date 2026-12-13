"""Numbers shown on the home page must match the code and the measured results."""

import json
import re
from pathlib import Path

import pytest

from app.modules.rules import RULES

ROOT = Path(__file__).resolve().parents[3]
HOME = ROOT / "frontend" / "src" / "routes" / "Home.tsx"
SELECTION = Path(__file__).resolve().parents[1] / "training" / "reports" / "fraud_selection.json"


@pytest.mark.skipif(not HOME.exists(), reason="frontend not checked out")
def test_home_page_statistics_are_current() -> None:
    stats = dict(
        (label, float(value))
        for value, label in re.findall(
            r"value: ([\d.]+),.*?label: '([^']+)'", HOME.read_text(encoding="utf-8")
        )
    )
    assert stats["detection rules"] == len(RULES)
    sel = json.loads(SELECTION.read_text(encoding="utf-8"))
    f1 = sel["candidates"][sel["chosen"]]["test"]["f1"]
    assert abs(stats["fraud-model F1 (held-out test)"] - f1) < 0.001
