"""SSRF guard. Every outbound connection to a user-influenced host MUST pass through here.

Blocks private, loopback, link-local, multicast, reserved, CGNAT and cloud-metadata ranges.
Resolution happens here and callers connect to the *validated IP* (not the hostname) so a
second DNS answer cannot swap in an internal address (DNS-rebinding defence).
"""

import ipaddress
import re
import socket
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import urlsplit

Resolver = Callable[[str, int], list[str]]

ALLOWED_SCHEMES = {"http", "https"}
ALLOWED_PORTS = {80, 443, 8080, 8443}

# Explicit extra blocks beyond ipaddress' built-in flags.
_EXTRA_BLOCKED = [
    ipaddress.ip_network("100.64.0.0/10"),  # CGNAT
    ipaddress.ip_network("169.254.0.0/16"),  # link-local incl. 169.254.169.254 metadata
    ipaddress.ip_network("192.0.0.0/24"),
    ipaddress.ip_network("198.18.0.0/15"),  # benchmarking
    ipaddress.ip_network("0.0.0.0/8"),
    ipaddress.ip_network("fd00:ec2::254/128"),  # AWS IPv6 metadata
    ipaddress.ip_network("64:ff9b::/96"),  # NAT64 (can embed private v4)
]

_BLOCKED_HOSTNAMES = {
    "localhost",
    "metadata",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
    "instance-data.ec2.internal",
}


class SSRFBlocked(Exception):
    """Raised when a destination is not allowed."""


@dataclass(frozen=True)
class ValidatedTarget:
    scheme: str
    host: str
    port: int
    ip: str
    path: str


def is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
        or not ip.is_global
    ):
        return True
    return any(ip in net for net in _EXTRA_BLOCKED if ip.version == net.version)


def _resolve(host: str, port: int) -> list[str]:
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise SSRFBlocked(f"DNS resolution failed for host: {exc.strerror or 'error'}") from exc
    return sorted({str(info[4][0]) for info in infos})


_NUMERIC_HOST = re.compile(r"(0x[0-9a-f]+|[0-9]+)(\.(0x[0-9a-f]+|[0-9]+)){0,3}")


def _literal_ip(host: str) -> str | None:
    """Return the IP for literal hosts, including decimal/octal/hex forms like 2130706433."""
    bare = host.strip("[]")
    try:
        return str(ipaddress.ip_address(bare))
    except ValueError:
        pass
    if _NUMERIC_HOST.fullmatch(bare):
        try:
            return socket.inet_ntoa(socket.inet_aton(bare))
        except OSError as exc:
            raise SSRFBlocked("invalid numeric host") from exc
    return None


def validate_url(url: str, resolver: Resolver | None = None) -> ValidatedTarget:
    """Validate a URL and return the IP to connect to. Raises SSRFBlocked."""
    parts = urlsplit(url)
    scheme = (parts.scheme or "").lower()
    if scheme not in ALLOWED_SCHEMES:
        raise SSRFBlocked(f"scheme not allowed: {scheme or 'none'}")
    if parts.username or parts.password:
        raise SSRFBlocked("credentials in URL are not allowed")
    host = (parts.hostname or "").rstrip(".").lower()
    if not host:
        raise SSRFBlocked("missing host")
    if host in _BLOCKED_HOSTNAMES or host.endswith((".localhost", ".internal", ".local")):
        raise SSRFBlocked("internal hostname")
    try:
        port = parts.port or (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise SSRFBlocked("invalid port") from exc
    if port not in ALLOWED_PORTS:
        raise SSRFBlocked(f"port not allowed: {port}")

    literal = _literal_ip(host)
    ips = [literal] if literal else (resolver or _resolve)(host, port)
    if not ips:
        raise SSRFBlocked("host did not resolve")
    for ip in ips:
        if is_blocked_ip(ip):
            raise SSRFBlocked("destination resolves to a non-public address")

    path = parts.path or "/"
    if parts.query:
        path = f"{path}?{parts.query}"
    return ValidatedTarget(scheme=scheme, host=host, port=port, ip=ips[0], path=path)
