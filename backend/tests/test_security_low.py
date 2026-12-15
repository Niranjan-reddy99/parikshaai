"""Low findings from the 2026-12-15 audit (#10, #11, #14)."""
import pytest
from fastapi.testclient import TestClient

import main
import subscriptions
from routers import ai_layer
from routers.telegram import webhook_secret


# ── #10: Premium override switches only work off Cloud Run ──

@pytest.mark.parametrize("value", ["1", "true", "YES"])
def test_override_works_on_a_laptop(monkeypatch, value):
    monkeypatch.delenv("K_SERVICE", raising=False)
    monkeypatch.setenv("FORCE_PREMIUM", value)
    assert subscriptions.dev_override("FORCE_PREMIUM") is True


def test_override_is_ignored_on_cloud_run(monkeypatch):
    monkeypatch.setenv("K_SERVICE", "parikshagpt-api")
    monkeypatch.setenv("FORCE_PREMIUM", "true")
    monkeypatch.setenv("DISABLE_EXAM_GATING", "true")
    assert subscriptions.dev_override("FORCE_PREMIUM") is False
    assert subscriptions.dev_override("DISABLE_EXAM_GATING") is False


def test_override_off_by_default(monkeypatch):
    monkeypatch.delenv("K_SERVICE", raising=False)
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)
    assert subscriptions.dev_override("FORCE_PREMIUM") is False


def test_ai_premium_check_on_cloud_run_ignores_force_premium(monkeypatch):
    monkeypatch.setenv("K_SERVICE", "parikshagpt-api")
    monkeypatch.setenv("FORCE_PREMIUM", "true")
    with pytest.raises(ai_layer.HTTPException) as exc:
        ai_layer._verify_premium_access(None, {})
    assert exc.value.status_code == 401


def test_ai_has_no_localhost_shortcut(monkeypatch):
    monkeypatch.delenv("FORCE_PREMIUM", raising=False)

    class _Req:
        class client:
            host = "127.0.0.1"

    with pytest.raises(ai_layer.HTTPException) as exc:
        ai_layer._verify_premium_access(_Req(), {})
    assert exc.value.status_code == 401


# ── #14: only the real Telegram secret skips the rate limit ──

def _webhook_req(secret):
    from starlette.requests import Request
    headers = [(b"x-telegram-bot-api-secret-token", secret.encode())] if secret is not None else []
    return Request({"type": "http", "method": "POST", "path": "/telegram/webhook", "headers": headers,
                    "client": ("1.2.3.4", 1)})


def test_telegram_skip_needs_the_right_secret(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123:abc")
    assert main._is_telegram_webhook(_webhook_req(webhook_secret("123:abc"))) is True
    for wrong in (None, "", "anything", webhook_secret("other-token")):
        assert main._is_telegram_webhook(_webhook_req(wrong)) is False


def test_telegram_skip_off_without_a_bot_token(monkeypatch):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    assert main._is_telegram_webhook(_webhook_req("anything")) is False


def test_fake_telegram_header_is_rate_limited(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "123:abc")
    monkeypatch.setattr(main, "_RL_MAX_PUBLIC", 2)
    main._rate_limit_store.clear()
    client = TestClient(main.app, raise_server_exceptions=False)
    codes = [
        client.post("/telegram/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "fake"}).status_code
        for _ in range(4)
    ]
    main._rate_limit_store.clear()
    assert codes[2:] == [429, 429]
