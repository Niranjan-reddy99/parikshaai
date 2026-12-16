"""The rate limit uses an address the client cannot fake (audit 2026-12-15, finding #7)."""
import pytest
from starlette.requests import Request

import main
from client_ip import client_ip

CF = "162.158.10.20"        # a Cloudflare address
CF6 = "2a06:98c0:3600::103"  # Cloudflare Worker subrequests


def _req(headers=None, peer="169.254.1.1"):
    raw = [(k.lower().encode(), v.encode("latin-1")) for k, v in (headers or {}).items()]
    return Request({"type": "http", "method": "GET", "path": "/", "headers": raw, "client": (peer, 1234)})


@pytest.fixture(autouse=True)
def _no_secret(monkeypatch):
    monkeypatch.delenv("TRUSTED_PROXY_SECRET", raising=False)


def test_first_forwarded_entry_is_ignored():
    # Direct call to run.app: the client wrote "1.1.1.1", Google's front end added the real one.
    assert client_ip(_req({"X-Forwarded-For": "1.1.1.1, 203.0.113.7"})) == "203.0.113.7"


def test_random_forwarded_values_do_not_change_the_address():
    seen = {client_ip(_req({"X-Forwarded-For": f"10.0.0.{i}, 203.0.113.7"})) for i in range(50)}
    assert seen == {"203.0.113.7"}


def test_through_cloudflare_uses_the_entry_cloudflare_added():
    assert client_ip(_req({"X-Forwarded-For": f"1.1.1.1, 203.0.113.7, {CF}"})) == "203.0.113.7"
    assert client_ip(_req({"X-Forwarded-For": f"198.51.100.4, {CF6}"})) == "198.51.100.4"


def test_cloudflare_alone_is_used_as_is():
    assert client_ip(_req({"X-Forwarded-For": CF})) == CF


def test_junk_entries_are_skipped():
    assert client_ip(_req({"X-Forwarded-For": "not-an-ip, , 203.0.113.7"})) == "203.0.113.7"


def test_no_forwarded_header_uses_connection_address():
    assert client_ip(_req(peer="127.0.0.1")) == "127.0.0.1"


def test_worker_header_with_the_right_secret_wins(monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    req = _req({"X-Client-IP": "198.51.100.9", "X-Proxy-Secret": "s3cret",
                "X-Forwarded-For": f"1.1.1.1, 198.51.100.9, {CF}"})
    assert client_ip(req) == "198.51.100.9"


def test_worker_header_without_the_secret_is_ignored(monkeypatch):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    for secret in ("", "wrong", "s3cret-not", "ünïcode"):
        req = _req({"X-Client-IP": "1.1.1.1", "X-Proxy-Secret": secret, "X-Forwarded-For": "203.0.113.7"})
        assert client_ip(req) == "203.0.113.7"


def test_with_secret_set_other_cloudflare_workers_are_not_trusted(monkeypatch):
    # Someone else's Worker calling run.app can write any X-Forwarded-For it likes.
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    assert client_ip(_req({"X-Forwarded-For": f"1.1.1.1, {CF}"})) == CF


def test_rate_limit_cannot_be_dodged_with_fake_forwarded_for(monkeypatch):
    from fastapi.testclient import TestClient

    monkeypatch.setattr(main, "_RL_MAX_PUBLIC", 3)
    main._rate_limit_store.clear()
    client = TestClient(main.app, raise_server_exceptions=False)
    codes = [
        client.get("/livez", headers={"X-Forwarded-For": f"10.9.8.{i}, 203.0.113.99"}).status_code
        for i in range(5)
    ]
    main._rate_limit_store.clear()
    assert codes[:3] == [200, 200, 200]
    assert codes[3:] == [429, 429]


# ── Log lines that show whether the Worker password works ──

@pytest.fixture()
def notes(monkeypatch):
    import client_ip as mod
    seen = []
    monkeypatch.setattr(mod, "_last_note", {})
    monkeypatch.setattr("builtins.print", lambda msg, *a, **k: seen.append(str(msg)))
    return seen


def test_matching_password_logs_ok_once(monkeypatch, notes):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    for _ in range(3):
        client_ip(_req({"X-Client-IP": "198.51.100.9", "X-Proxy-Secret": "s3cret"}))
    assert len(notes) == 1 and "password OK" in notes[0]


def test_wrong_password_logs_mismatch(monkeypatch, notes):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    client_ip(_req({"X-Client-IP": "198.51.100.9", "X-Proxy-Secret": "old-value"}))
    assert len(notes) == 1 and "PASSWORD MISMATCH" in notes[0]


def test_cloudflare_request_without_password_is_logged(monkeypatch, notes):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    client_ip(_req({"CF-Ray": "abc-BOM", "X-Forwarded-For": f"1.1.1.1, {CF}"}))
    assert len(notes) == 1 and "without the Worker password" in notes[0]


def test_cloudflare_request_without_password_says_who_sent_it(monkeypatch, notes):
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    client_ip(_req({"CF-Ray": "abc-BOM", "Host": "parikshagpt-api.run.app", "User-Agent": "SomeBot/1.0"}))
    assert "host=parikshagpt-api.run.app" in notes[0]
    assert "path=/" in notes[0] and "agent=SomeBot/1.0" in notes[0]


def test_nothing_logged_without_a_secret_or_for_direct_calls(monkeypatch, notes):
    monkeypatch.delenv("TRUSTED_PROXY_SECRET", raising=False)
    client_ip(_req({"X-Proxy-Secret": "x", "CF-Ray": "abc"}))
    monkeypatch.setenv("TRUSTED_PROXY_SECRET", "s3cret")
    client_ip(_req({"X-Forwarded-For": "203.0.113.7"}))
    assert notes == []
