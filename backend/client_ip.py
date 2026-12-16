"""Work out the real address of the person making a request.

Production path: browser → Cloudflare (api.parikshagpt.in, a Worker) → Google Front End
→ Cloud Run. Anyone can also call the run.app address directly.

``X-Forwarded-For`` is a list that each hop appends to, and its first entries are written
by the client, so the first entry can be anything. Only entries added by hops we trust
count:

1. The Cloudflare Worker sends ``X-Client-IP`` (from Cloudflare's own ``CF-Connecting-IP``)
   together with ``X-Proxy-Secret``. When that secret matches ``TRUSTED_PROXY_SECRET``,
   ``X-Client-IP`` is the answer. Nobody else knows the secret.
2. Otherwise, the last ``X-Forwarded-For`` entry is the address Google's front end saw.
   If that address is Cloudflare's and no secret is set up yet, the entry before it is
   the one Cloudflare added for the real visitor.
3. With no ``X-Forwarded-For`` (local development), the direct connection address.
"""
from __future__ import annotations

import ipaddress
import logging
import os
import secrets
import threading
import time
from functools import lru_cache

from fastapi import Request

# Published at https://www.cloudflare.com/ips/ (they change very rarely).
_CLOUDFLARE_RANGES = (
    "173.245.48.0/20", "103.21.244.0/22", "103.22.200.0/22", "103.31.4.0/22",
    "141.101.64.0/18", "108.162.192.0/18", "190.93.240.0/20", "188.114.96.0/20",
    "197.234.240.0/22", "198.41.128.0/17", "162.158.0.0/15", "104.16.0.0/13",
    "104.24.0.0/14", "172.64.0.0/13", "131.0.72.0/22",
    "2400:cb00::/32", "2606:4700::/32", "2803:f800::/32", "2405:b500::/32",
    "2405:8100::/32", "2a06:98c0::/29", "2c0f:f248::/32",
)


@lru_cache(maxsize=1)
def _cloudflare_networks() -> tuple:
    return tuple(ipaddress.ip_network(r) for r in _CLOUDFLARE_RANGES)


def _parse_ip(value: str) -> str | None:
    value = (value or "").strip()
    if not value:
        return None
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        return None


def _is_cloudflare(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    return any(addr.version == net.version and addr in net for net in _cloudflare_networks())


logger = logging.getLogger(__name__)

# Log lines that tell the owner whether the Worker password works. Each kind is
# written at most once every 10 minutes, so a busy server doesn't flood the log.
_NOTE_EVERY_S = 600
_last_note: dict[str, float] = {}
_note_lock = threading.Lock()


def _note(kind: str, message: str, *, warning: bool) -> None:
    now = time.monotonic()
    with _note_lock:
        if now - _last_note.get(kind, -_NOTE_EVERY_S) < _NOTE_EVERY_S:
            return
        _last_note[kind] = now
    print(f"[client-ip] {message}")
    (logger.warning if warning else logger.info)(message)


def client_ip(request: Request) -> str:
    """The best address we can trust for this request (never raises)."""
    secret = os.getenv("TRUSTED_PROXY_SECRET") or ""
    if secret:
        sent = request.headers.get("x-proxy-secret") or ""
        if sent and secrets.compare_digest(sent.encode(), secret.encode()):
            ip = _parse_ip(request.headers.get("x-client-ip", ""))
            if ip:
                _note("ok", "Cloudflare Worker password OK: counting visitors by their real address.",
                      warning=False)
                return ip
            _note("no-address", "Cloudflare Worker password OK, but X-Client-IP is missing or not an "
                  "address: check the Worker code.", warning=True)
        elif sent:
            _note("mismatch", "PASSWORD MISMATCH: the Cloudflare Worker's PROXY_SECRET is not the same as "
                  "TRUSTED_PROXY_SECRET on Cloud Run, so visitors may share one request limit. "
                  "Set both to the same value.", warning=True)
        elif request.headers.get("cf-ray") or request.headers.get("cf-connecting-ip"):
            # Host, path and agent say who sent it: our Worker on another route, or
            # someone else's Cloudflare service calling the run.app address directly.
            seen = (f"host={request.headers.get('host', '?')[:80]} path={request.url.path[:120]} "
                    f"agent={(request.headers.get('user-agent') or '-')[:120]}")
            _note("missing", "A request came through Cloudflare without the Worker password: check that the "
                  "Worker has PROXY_SECRET and the new code (deploy/cloudrun/README.md). "
                  f"Example request: {seen}", warning=True)

    hops = [h for h in (_parse_ip(p) for p in request.headers.get("x-forwarded-for", "").split(",")) if h]
    if hops:
        last = hops[-1]
        # Once our Worker sends the secret, a Cloudflare request without it is someone
        # else's Worker, and the entry before it is whatever they chose to write.
        if not secret and _is_cloudflare(last) and len(hops) >= 2:
            return hops[-2]
        return last

    return request.client.host if request.client else "unknown"
