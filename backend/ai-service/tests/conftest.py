import os
from pathlib import Path

import pytest

os.environ.setdefault("DETECTO_ISOLATE_PARSING", "false")
os.environ.setdefault("DETECTO_NETWORK_LOOKUPS", "false")
os.environ.setdefault("DETECTO_FEEDS_ENABLED", "false")

from app.core.config import Settings  # noqa: E402

SAMPLES = Path(__file__).resolve().parents[3] / "docs" / "samples"


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return Settings(network_lookups=False, feeds_enabled=False, feeds_dir=tmp_path / "feeds")


@pytest.fixture
def samples() -> Path:
    if not SAMPLES.exists():
        pytest.skip("docs/samples not generated")
    return SAMPLES


@pytest.fixture(autouse=True)
def _fresh_result_cache() -> None:
    from app.jobs import jobs

    jobs.cache.clear()
