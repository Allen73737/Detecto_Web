"""Model download: pinned checksum, exact allow-list of archive members (sub-folders included)."""

import hashlib
import importlib.util
import io
import json
import tarfile
from pathlib import Path
from typing import Any

import pytest

SPEC = importlib.util.spec_from_file_location(
    "download_fraud_model", Path(__file__).resolve().parents[1] / "scripts/download_fraud_model.py"
)
assert SPEC and SPEC.loader
dl: Any = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(dl)


def _archive(names: list[str]) -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for n in names:
            data = n.encode()
            info = tarfile.TarInfo(n)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    return buf.getvalue()


@pytest.fixture
def root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    (tmp_path / "training").mkdir()
    monkeypatch.setattr(dl, "ROOT", tmp_path)
    return tmp_path


def _serve(
    root: Path, monkeypatch: pytest.MonkeyPatch, blob: bytes, sha: str | None = None
) -> None:
    pin = {
        "url": "https://example.test/x.tar.gz",
        "sha256": sha or hashlib.sha256(blob).hexdigest(),
    }
    pin["release"] = "test"
    (root / "training" / "fraud_model_release.json").write_text(json.dumps(pin), encoding="utf-8")

    class Resp(io.BytesIO):
        def __enter__(self) -> "Resp":
            return self

        def __exit__(self, *a: object) -> None:
            pass

    monkeypatch.setattr(dl.urllib.request, "urlopen", lambda *a, **k: Resp(blob))


def test_member_folders_are_installed(root: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    names = ["./meta.json", "./baseline.joblib", "./minilm/model.onnx", "./minilm/tokenizer.json"]
    _serve(root, monkeypatch, _archive(names))
    assert dl.install("fraud_model") == 0
    assert (root / "models/fraud_model/minilm/model.onnx").read_text() == "./minilm/model.onnx"


@pytest.mark.parametrize("bad", ["../evil.json", "minilm/../../evil.onnx", "other/model.onnx"])
def test_unexpected_members_are_refused(
    root: Path, monkeypatch: pytest.MonkeyPatch, bad: str
) -> None:
    _serve(root, monkeypatch, _archive(["meta.json", bad]))
    assert dl.install("fraud_model") == 1
    assert not (root / "models/fraud_model").exists()


def test_checksum_mismatch_is_refused(root: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    _serve(root, monkeypatch, _archive(["meta.json"]), sha="0" * 64)
    assert dl.install("fraud_model") == 1
