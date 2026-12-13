"""Antivirus scanning with ClamAV (free, open source, GPL) through its network daemon, clamd.

Files are streamed to clamd with the INSTREAM command, so nothing is written to disk and clamd can
run in its own container. Two rules:
- a file with a known virus signature is not opened by any Detecto parser;
- a scan that could not run is a limitation, never a clean result.

Enable with DETECTO_CLAMAV_HOST (and DETECTO_CLAMAV_PORT, default 3310).
"""

import logging
import re
import socket
import struct
import time
from dataclasses import dataclass

from app.core.config import Settings
from app.core.context import AnalysisContext, Signal

logger = logging.getLogger("detecto.antivirus")

CHUNK = 64 * 1024
MAX_REPLY = 4096
END = bytes(1)  # clamd "z" commands and replies end with a zero byte


class AntivirusUnavailable(Exception):
    """clamd could not be reached, timed out or refused the file."""


@dataclass(frozen=True)
class ScanResult:
    infected: bool
    signature: str | None = None


def enabled(settings: Settings) -> bool:
    return bool(settings.clamav_host)


def _exchange(settings: Settings, command: bytes, payload: bytes | None = None) -> str:
    try:
        with socket.create_connection(
            (settings.clamav_host, settings.clamav_port), timeout=settings.clamav_timeout_s
        ) as conn:
            conn.sendall(b"z" + command + END)
            if payload is not None:
                for i in range(0, len(payload), CHUNK):
                    part = payload[i : i + CHUNK]
                    conn.sendall(struct.pack("!I", len(part)) + part)
                conn.sendall(struct.pack("!I", 0))
            reply = b""
            while END not in reply and len(reply) < MAX_REPLY:
                data = conn.recv(MAX_REPLY)
                if not data:
                    break
                reply += data
    except OSError as exc:
        raise AntivirusUnavailable(type(exc).__name__) from exc
    return reply.split(END)[0].decode("utf-8", "replace").strip()


def scan(settings: Settings, data: bytes) -> ScanResult:
    reply = _exchange(settings, b"INSTREAM", data)
    if reply == "stream: OK":
        return ScanResult(False)
    found = re.fullmatch(r"stream: (.+) FOUND", reply)
    if found:
        return ScanResult(True, found.group(1)[:120])
    raise AntivirusUnavailable("size limit" if "size limit" in reply else "unexpected reply")


_status: tuple[float, dict[str, object]] | None = None


def status(settings: Settings) -> dict[str, object]:
    """Engine and signature version, cached for a minute."""
    global _status
    if not enabled(settings):
        return {"enabled": False, "detail": "set DETECTO_CLAMAV_HOST to enable ClamAV"}
    if _status is not None and time.monotonic() - _status[0] < 60:
        return _status[1]
    try:
        out: dict[str, object] = {
            "enabled": True,
            "up": True,
            "version": _exchange(settings, b"VERSION"),
        }
    except AntivirusUnavailable as exc:
        out = {"enabled": True, "up": False, "detail": str(exc)}
    _status = (time.monotonic(), out)
    return out


def check_file(ctx: AnalysisContext, input_id: str, name: str, data: bytes) -> bool:
    """Scan one file. Returns True when it is infected and must not be opened."""
    s = ctx.settings
    if not enabled(s):
        ctx.limit(
            "Files were not scanned for viruses (no antivirus engine is connected). Detecto's own "
            "checks for macros, scripts and disguised programs still ran."
        )
        return False
    try:
        with ctx.timed("antivirus"):
            result = scan(s, data)
    except AntivirusUnavailable as exc:
        logger.warning("antivirus scan failed: %s", exc)
        ctx.limit(f"'{name}' was not scanned for viruses ({exc}). This does not mean it is clean.")
        return False
    ctx.model_versions["antivirus"] = str(status(s).get("version", "ClamAV"))
    ctx.output("antivirus", input_id, {"infected": result.infected, "signature": result.signature})
    if not result.infected:
        return False
    ctx.add_signal(
        Signal(
            module="antivirus",
            kind="verified_external",
            group=f"antivirus:{input_id}",
            title="Known malware detected",
            reason=f"The antivirus engine ClamAV recognised '{name}' as {result.signature}. The file "
            "was not opened. Delete it and do not run it.",
            source="ClamAV signature database",
            strength=0.95,
            confidence=0.98,
            severity="critical",
            modality="document",
            input_id=input_id,
            categories={"other.malware": 1.0},
            floor=95,
            external="strong",
        )
    )
    return True
