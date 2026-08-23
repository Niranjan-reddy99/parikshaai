"""
Web push notification routes: token registration (per signed-in user/device)
and admin-triggered broadcast via Firebase Cloud Messaging.
"""
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import messaging
from pydantic import BaseModel, Field

from auth import get_current_user, verify_admin, _resolve_uid_pair
from config import supabase

router = APIRouter()


class RegisterTokenRequest(BaseModel):
    token: str = Field(..., min_length=1, max_length=4096)
    platform: str = Field(default="web", max_length=20)


@router.post("/notifications/register-token")
def register_push_token(
    req: RegisterTokenRequest,
    user: dict = Depends(get_current_user),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    _, firebase_uid_resolved = _resolve_uid_pair(user)
    resolved_uid = firebase_uid_resolved or uid

    try:
        supabase.table("push_tokens").upsert(
            {
                "firebase_uid": resolved_uid,
                "token": req.token,
                "platform": req.platform,
                "last_seen_at": "now()",
            },
            on_conflict="token",
        ).execute()
        return {"status": "registered"}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Could not register token: {e}")


class UnregisterTokenRequest(BaseModel):
    token: str = Field(..., min_length=1, max_length=4096)


@router.post("/notifications/unregister-token")
def unregister_push_token(
    req: UnregisterTokenRequest,
    user: dict = Depends(get_current_user),
):
    uid = user.get("uid")
    if not uid:
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        supabase.table("push_tokens").delete().eq("token", req.token).execute()
        return {"status": "unregistered"}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Could not unregister token: {e}")


class BroadcastRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    body: str = Field(..., min_length=1, max_length=500)
    url: Optional[str] = Field(default=None, max_length=500)
    uids: Optional[list[str]] = None


def _prune_invalid_tokens(tokens: list[str], responses: list) -> int:
    """FCM tells us per-token which registrations are dead (uninstalled app,
    revoked permission, expired token) — delete those rather than retrying
    them forever on every future broadcast."""
    dead = [
        tok for tok, resp in zip(tokens, responses)
        if not resp.success and resp.exception is not None
        and getattr(resp.exception, "code", "") in ("NOT_FOUND", "UNREGISTERED", "INVALID_ARGUMENT")
    ]
    if dead:
        supabase.table("push_tokens").delete().in_("token", dead).execute()
    return len(dead)


@router.post("/admin/notifications/broadcast", dependencies=[Depends(verify_admin)])
def broadcast_notification(req: BroadcastRequest):
    query = supabase.table("push_tokens").select("token")
    if req.uids:
        query = query.in_("firebase_uid", req.uids)
    rows = query.execute().data or []
    tokens = [r["token"] for r in rows]
    if not tokens:
        return {"status": "ok", "sent": 0, "failed": 0, "pruned": 0, "detail": "No registered devices"}

    sent = 0
    failed = 0
    pruned = 0
    # FCM caps multicast at 500 tokens per call.
    for i in range(0, len(tokens), 500):
        batch = tokens[i:i + 500]
        message = messaging.MulticastMessage(
            notification=messaging.Notification(title=req.title, body=req.body),
            webpush=messaging.WebpushConfig(
                fcm_options=messaging.WebpushFCMOptions(link=req.url) if req.url else None,
            ),
            tokens=batch,
        )
        try:
            result = messaging.send_each_for_multicast(message)
        except Exception as e:
            raise HTTPException(status_code=502, detail=f"FCM send failed: {e}")
        sent += result.success_count
        failed += result.failure_count
        pruned += _prune_invalid_tokens(batch, result.responses)

    return {"status": "ok", "sent": sent, "failed": failed, "pruned": pruned}
