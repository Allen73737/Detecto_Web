"""ClamAV client: protocol against a small fake clamd, plus the real engine when CI provides one."""

import os
import socket
import struct
import threading
from collections.abc import Iterator
from typing import Any

import pytest

from app.core.config import Settings
from app.modules import antivirus
from app.pipeline import run_pipeline

# The harmless industry-standard test file, assembled at run time so that this source file does not
# itself trigger antivirus software.
EICAR = (
    "X5O!P%@AP[4" + chr(92) + "PZX54(P^)7CC)7}$" + "EICAR-STANDARD-" + "ANTIVIRUS-TEST-FILE!$H+H*"
).encode()


def _read(conn: socket.socket, n: int) -> bytes:
    out = b""
    while len(out) < n:
        part = conn.recv(n - len(out))
        if not part:
            raise ConnectionError
        out += part
    return out


@pytest.fixture
def fake_clamd() -> Iterator[tuple[int, dict[str, Any]]]:
    state: dict[str, Any] = {"reply": None, "received": []}
    server = socket.create_server(("127.0.0.1", 0))

    def serve() -> None:
        while True:
            try:
                conn, _ = server.accept()
            except OSError:
                return
            with conn:
                cmd = b""
                while not cmd.endswith(bytes(1)):
                    cmd += _read(conn, 1)
                if cmd.startswith(b"zVERSION"):
                    conn.sendall(b"ClamAV 1.4.0/27000" + bytes(1))
                    continue
                data = b""
                while size := struct.unpack("!I", _read(conn, 4))[0]:
                    data += _read(conn, size)
                state["received"].append(data)
                verdict = b"stream: Eicar-Test-Signature FOUND" if EICAR in data else b"stream: OK"
                conn.sendall((state["reply"] or verdict) + bytes(1))

    threading.Thread(target=serve, daemon=True).start()
    antivirus._status = None
    yield server.getsockname()[1], state
    server.close()
    antivirus._status = None


def _with(settings: Settings, port: int, host: str = "127.0.0.1") -> Settings:
    settings.clamav_host, settings.clamav_port = host, port
    return settings


def test_infected_file_is_critical_and_never_opened(
    settings: Settings, fake_clamd: tuple[int, dict[str, Any]], monkeypatch: pytest.MonkeyPatch
) -> None:
    port, state = fake_clamd
    rep = run_pipeline(_with(settings, port), None, [("invoice.txt", EICAR)])
    assert state["received"] == [EICAR]
    assert rep.verdict == "critical" and (rep.risk_score or 0) >= 95
    assert rep.category.primary == "other.malware"
    assert rep.external_evidence_strength == "strong"
    assert rep.inputs[0].redacted_text in (None, "")  # contents were not read
    assert any("not opened" in lim for lim in rep.limitations)
    assert "known malware" in rep.executive_summary and "link" not in rep.executive_summary
    assert rep.technical.model_versions["antivirus"].startswith("ClamAV")


def test_clean_file_continues_and_large_files_are_chunked(
    settings: Settings, fake_clamd: tuple[int, dict[str, Any]]
) -> None:
    port, state = fake_clamd
    body = b"Hello, the meeting is at three tomorrow. " * 5000  # > one 64 KB chunk
    rep = run_pipeline(_with(settings, port), None, [("note.txt", body)])
    assert state["received"] == [body]
    assert rep.inputs[0].status == "analyzed"
    assert not any("virus" in lim for lim in rep.limitations)


def test_failed_scan_is_a_limitation_not_a_clean_result(
    settings: Settings, fake_clamd: tuple[int, dict[str, Any]]
) -> None:
    port, state = fake_clamd
    state["reply"] = b"INSTREAM size limit exceeded. ERROR"
    rep = run_pipeline(_with(settings, port), None, [("note.txt", b"plain words in a file here")])
    assert any("not scanned for viruses (size limit)" in lim for lim in rep.limitations)
    with socket.create_server(("127.0.0.1", 0)) as closed:
        dead = closed.getsockname()[1]
    rep = run_pipeline(_with(settings, dead), None, [("note.txt", b"plain words in a file here")])
    assert any("does not mean it is clean" in lim for lim in rep.limitations)


def test_reports_say_when_no_engine_is_connected(settings: Settings) -> None:
    settings.clamav_host = ""
    rep = run_pipeline(settings, None, [("note.txt", b"plain words in a file here")])
    assert any("no antivirus engine is connected" in lim for lim in rep.limitations)
    assert antivirus.status(settings)["enabled"] is False


@pytest.mark.skipif(
    not os.environ.get("DETECTO_TEST_CLAMAV_HOST"), reason="needs a real ClamAV daemon (CI has one)"
)
def test_real_clamav_engine(settings: Settings) -> None:
    antivirus._status = None
    s = _with(settings, 3310, os.environ["DETECTO_TEST_CLAMAV_HOST"])
    version = antivirus.status(s)
    assert version["up"] is True and "ClamAV" in str(version["version"])
    assert antivirus.scan(s, EICAR).infected
    assert not antivirus.scan(s, b"an ordinary text file").infected
    rep = run_pipeline(s, None, [("invoice.txt", EICAR)])
    assert rep.verdict == "critical" and rep.category.primary == "other.malware"
    antivirus._status = None
