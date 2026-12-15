"""
Subscription + Razorpay payment routes — extracted from main.py.
"""
import hashlib
import hmac as _hmac
import html
import json
import os
import secrets
import time
from datetime import datetime, timedelta, timezone

import httpx
import razorpay as _razorpay
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from auth import get_current_user, verify_admin, _resolve_uid_pair
from config import supabase
from subscriptions import (
    _get_subscription_cached,
    _normalize_payment_plan,
    _activate_premium_subscription,
    _subscription_cache,
)

router = APIRouter()

_RAZORPAY_KEY_ID = os.getenv("RAZORPAY_KEY_ID", "")
_RAZORPAY_KEY_SECRET = os.getenv("RAZORPAY_KEY_SECRET", "")
_RAZORPAY_WEBHOOK_SECRET = os.getenv("RAZORPAY_WEBHOOK_SECRET", "")
_PLAN_AMOUNT_PAISE: dict[str, int] = {"half_yearly": 29900, "yearly": 59900}  # ₹299, ₹599
_PLAN_LABELS: dict[str, str] = {"half_yearly": "6 Months", "yearly": "1 Year"}
_PLAN_PRICES: dict[str, str] = {"half_yearly": "₹299", "yearly": "₹599"}
_RESEND_API_KEY = os.getenv("RESEND_API_KEY", "")
_EMAIL_FROM = os.getenv("EMAIL_FROM", "noreply@parikshagpt.in")
_EMAIL_REPLY_TO = os.getenv("EMAIL_REPLY_TO", "support@parikshagpt.in")
_APP_PUBLIC_URL = os.getenv("APP_PUBLIC_URL", "https://parikshagpt.in")


def _razorpay_client() -> "_razorpay.Client":
    return _razorpay.Client(auth=(_RAZORPAY_KEY_ID, _RAZORPAY_KEY_SECRET))


def _get_payment_order_context(order_id: str) -> dict:
    """Return server-trusted payment context for an order.

    Prefer our Supabase audit row. If that insert failed, fall back to Razorpay
    order notes that were written by create_payment_order.
    """
    order_id = str(order_id or "").strip()
    if not order_id:
        raise HTTPException(400, "Missing Razorpay order id.")

    try:
        rows = (
            supabase.table("payments")
            .select("firebase_uid, plan, amount_paise, status")
            .eq("razorpay_order_id", order_id)
            .limit(1)
            .execute()
            .data
            or []
        )
        if rows:
            row = rows[0]
            return {
                "firebase_uid": str(row.get("firebase_uid") or ""),
                "plan": _normalize_payment_plan(str(row.get("plan") or "")),
                "amount_paise": int(row.get("amount_paise") or 0),
                "status": str(row.get("status") or ""),
            }
    except HTTPException:
        raise
    except Exception as exc:
        print(f"WARN payment context DB lookup failed: {exc}")

    try:
        order = _razorpay_client().order.fetch(order_id)
        notes = order.get("notes") or {}
        plan = _normalize_payment_plan(str(notes.get("plan") or ""))
        return {
            "firebase_uid": str(notes.get("firebase_uid") or ""),
            "plan": plan,
            "amount_paise": int(order.get("amount") or 0),
            "status": str(order.get("status") or ""),
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(502, f"Could not verify payment order: {exc}")


def _is_duplicate_key_error(exc: Exception) -> bool:
    text = str(exc).lower()
    return "23505" in text or "duplicate key" in text


def _claim_paid_order(
    order_id: str,
    *,
    payment_id: str,
    signature: str | None,
    firebase_uid: str,
    plan: str,
    amount_paise: int,
) -> bool:
    """Mark a Razorpay order as paid, exactly once.

    Returns True only for the call that moved the order to 'paid'. /payment/verify,
    a replay of it with the same signature, and the webhook can all arrive for one
    order; only the first may give Premium. The conditional update is the lock:
    Postgres applies it to the row once, so two calls at the same moment cannot
    both see an unpaid order.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    fields: dict = {"razorpay_payment_id": payment_id, "status": "paid", "verified_at": now_iso}
    if signature:
        fields["razorpay_signature"] = signature
    claimed = (
        supabase.table("payments")
        .update(fields)
        .eq("razorpay_order_id", order_id)
        .neq("status", "paid")
        .execute()
        .data
        or []
    )
    if claimed:
        return True

    existing = (
        supabase.table("payments")
        .select("status")
        .eq("razorpay_order_id", order_id)
        .limit(1)
        .execute()
        .data
        or []
    )
    if existing:
        return False  # already paid: this is a repeat or a replay

    # The row was never saved when the order was created (that insert is
    # best-effort). Save it now as paid; razorpay_order_id is unique, so if a
    # second call gets here at the same time its insert fails and it gives nothing.
    try:
        supabase.table("payments").insert({
            "firebase_uid": firebase_uid,
            "razorpay_order_id": order_id,
            **fields,
            "amount_paise": amount_paise,
            "plan": plan,
        }).execute()
        return True
    except Exception as exc:
        if _is_duplicate_key_error(exc):
            return False
        raise


def _release_order(order_id: str) -> None:
    """Undo _claim_paid_order when Premium could not be switched on, so a retry
    (by the student or by Razorpay's webhook) can claim the order again."""
    try:
        supabase.table("payments").update(
            {"status": "created", "verified_at": None}
        ).eq("razorpay_order_id", order_id).execute()
    except Exception as exc:
        print(f"ERROR could not release payment order {order_id} after a failed activation: {exc}")


def _format_date_for_email(value: str) -> str:
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt.strftime("%d %b %Y")
    except Exception:
        return value


def _send_premium_activation_email(
    *,
    to_email: str | None,
    user_name: str | None,
    plan: str,
    expires_at: str,
    payment_id: str,
) -> bool:
    """Send a non-critical Premium activation email via Resend.

    Payment activation must never fail because email sending failed, so callers
    should only log the boolean result.
    """
    if not _RESEND_API_KEY:
        return False
    email = (to_email or "").strip()
    if not email or "@" not in email:
        return False

    plan_label = _PLAN_LABELS.get(plan, plan)
    price = _PLAN_PRICES.get(plan, "")
    display_name = (user_name or "Aspirant").strip() or "Aspirant"
    safe_name = html.escape(display_name)
    safe_plan = html.escape(plan_label)
    safe_price = html.escape(price)
    safe_expiry = html.escape(_format_date_for_email(expires_at))
    safe_payment_id = html.escape(payment_id)
    app_url = html.escape(_APP_PUBLIC_URL.rstrip("/") or "https://parikshagpt.in")

    subject = "Welcome to ParikshaGPT Premium"
    text = (
        f"Hi {display_name},\n\n"
        "Your ParikshaGPT Premium access is active.\n\n"
        f"Plan: {plan_label}\n"
        f"Amount: {price}\n"
        f"Valid till: {_format_date_for_email(expires_at)}\n"
        f"Payment ID: {payment_id}\n\n"
        f"Open ParikshaGPT: {_APP_PUBLIC_URL.rstrip('/')}\n\n"
        f"Need help? Reply to {_EMAIL_REPLY_TO}.\n"
    )
    html_body = f"""
    <div style="margin:0;padding:0;background:#f8fafc;font-family:Inter,Arial,sans-serif;color:#0f172a;">
      <div style="max-width:560px;margin:0 auto;padding:32px 18px;">
        <div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:18px;padding:28px;box-shadow:0 18px 45px rgba(15,23,42,0.08);">
          <div style="font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#0f9f8c;margin-bottom:12px;">ParikshaGPT Premium</div>
          <h1 style="font-size:24px;line-height:1.25;margin:0 0 10px;color:#0f172a;">Premium is active</h1>
          <p style="font-size:15px;line-height:1.7;margin:0 0 22px;color:#475569;">Hi {safe_name}, thank you for upgrading. Your full PYQ workspace is now unlocked.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:16px;margin-bottom:22px;">
            <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:10px;"><span style="color:#64748b;">Plan</span><strong>{safe_plan}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:10px;"><span style="color:#64748b;">Amount</span><strong>{safe_price}</strong></div>
            <div style="display:flex;justify-content:space-between;gap:16px;margin-bottom:10px;"><span style="color:#64748b;">Valid till</span><strong>{safe_expiry}</strong></div>
            <div style="border-top:1px solid #e2e8f0;padding-top:10px;"><span style="display:block;color:#64748b;font-size:12px;margin-bottom:4px;">Payment ID</span><code style="font-size:12px;color:#334155;word-break:break-all;">{safe_payment_id}</code></div>
          </div>
          <a href="{app_url}" style="display:inline-block;background:linear-gradient(135deg,#2563eb,#0f9f8c);color:#ffffff;text-decoration:none;font-weight:800;border-radius:12px;padding:12px 18px;">Open ParikshaGPT</a>
          <p style="font-size:13px;line-height:1.6;color:#64748b;margin:22px 0 0;">Need help? Reply to this email or write to <a href="mailto:{html.escape(_EMAIL_REPLY_TO)}" style="color:#2563eb;">{html.escape(_EMAIL_REPLY_TO)}</a>.</p>
        </div>
      </div>
    </div>
    """

    try:
        response = httpx.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {_RESEND_API_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "from": f"ParikshaGPT <{_EMAIL_FROM}>",
                "to": [email],
                "reply_to": _EMAIL_REPLY_TO,
                "subject": subject,
                "html": html_body,
                "text": text,
            },
            timeout=8,
        )
        if response.status_code >= 300:
            print(f"WARN Resend email failed status={response.status_code} body={response.text[:300]}")
            return False
        return True
    except Exception as exc:
        print(f"WARN Resend email exception: {exc}")
        return False


@router.get("/user/subscription")
def get_user_subscription(user: dict = Depends(get_current_user)):
    # Use the 5-minute in-process cache so this never hits Supabase on every page load.
    # Cache is evicted immediately when subscription changes (payment, admin grant/revoke).
    sub = _get_subscription_cached(user["uid"])
    return {
        **sub,
        "firebase_uid": user.get("uid"),
        "email": user.get("email"),
    }


class _GrantPremiumBody(BaseModel):
    firebase_uid: str
    plan: str = "pro"
    days: int = 30


@router.post("/admin/grant-premium", dependencies=[Depends(verify_admin)])
def admin_grant_premium(body: _GrantPremiumBody):
    expires_at = (datetime.now(timezone.utc) + timedelta(days=body.days)).isoformat()
    supabase.table("user_subscriptions").upsert({
        "firebase_uid": body.firebase_uid,
        "plan": body.plan,
        "status": "active",
        "plan_expires_at": expires_at,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }, on_conflict="firebase_uid").execute()
    # Evict from cache so user sees premium immediately on next request
    _subscription_cache.pop(body.firebase_uid, None)
    return {"status": "granted", "firebase_uid": body.firebase_uid, "plan": body.plan, "expires_at": expires_at}


class _RevokePremiumBody(BaseModel):
    firebase_uid: str


@router.post("/admin/revoke-premium", dependencies=[Depends(verify_admin)])
def admin_revoke_premium(body: _RevokePremiumBody):
    supabase.table("user_subscriptions").upsert({
        "firebase_uid": body.firebase_uid,
        "plan": "free",
        "status": "active",
        "plan_expires_at": None,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }, on_conflict="firebase_uid").execute()
    # Evict from cache so revocation takes effect immediately on next request
    _subscription_cache.pop(body.firebase_uid, None)
    return {"status": "revoked", "firebase_uid": body.firebase_uid}


class _CreateOrderBody(BaseModel):
    plan: str  # "half_yearly" | "yearly"


@router.post("/payment/create-order")
def create_payment_order(body: _CreateOrderBody, user: dict = Depends(get_current_user)):
    plan = _normalize_payment_plan(body.plan)
    if not _RAZORPAY_KEY_ID or not _RAZORPAY_KEY_SECRET:
        raise HTTPException(503, "Payment gateway not configured.")

    uid = user["uid"]
    # Resolve to the real firebase_uid before persisting anything — for a
    # Supabase-authenticated user, uid is a Supabase UUID, not their real
    # firebase_uid. Subscription lookups always resolve to the real
    # firebase_uid (see _get_subscription), so writes must use the same
    # identity or the payment becomes invisible to the premium check later.
    _, resolved_uid = _resolve_uid_pair(user)
    effective_uid = resolved_uid or uid
    amount_paise = _PLAN_AMOUNT_PAISE[plan]
    receipt = f"{uid[:10]}-{plan[:2]}-{int(time.time())}"

    try:
        order = _razorpay_client().order.create({
            "amount": amount_paise,
            "currency": "INR",
            "receipt": receipt,
            "notes": {"plan": plan, "firebase_uid": effective_uid},
        })
    except Exception as exc:
        raise HTTPException(502, f"Order creation failed: {exc}")

    try:
        supabase.table("payments").insert({
            "firebase_uid": effective_uid,
            "razorpay_order_id": order["id"],
            "amount_paise": amount_paise,
            "plan": plan,
            "status": "created",
        }).execute()
    except Exception as exc:
        print(f"WARN payments insert: {exc}")

    return {
        "order_id": order["id"],
        "amount": amount_paise,
        "currency": "INR",
        "key_id": _RAZORPAY_KEY_ID,
    }


class _VerifyPaymentBody(BaseModel):
    order_id: str
    payment_id: str
    signature: str
    plan: str


@router.post("/payment/verify")
def verify_payment(body: _VerifyPaymentBody, user: dict = Depends(get_current_user)):
    if not _RAZORPAY_KEY_SECRET:
        raise HTTPException(503, "Payment gateway not configured.")
    # Verify HMAC-SHA256 signature
    expected = _hmac.new(
        key=_RAZORPAY_KEY_SECRET.encode("utf-8"),
        msg=f"{body.order_id}|{body.payment_id}".encode("utf-8"),
        digestmod=hashlib.sha256,
    ).hexdigest()
    if not secrets.compare_digest(expected, body.signature):
        raise HTTPException(400, "Payment signature verification failed.")

    uid = user["uid"]
    # Same resolution as create_payment_order — must match what was stored
    # there, since payment order ownership and subscription activation both
    # need to key off the real firebase_uid, not the raw Supabase UUID.
    _, resolved_uid = _resolve_uid_pair(user)
    effective_uid = resolved_uid or uid
    order_context = _get_payment_order_context(body.order_id)
    order_uid = str(order_context.get("firebase_uid") or "")
    if order_uid and order_uid != effective_uid:
        raise HTTPException(403, "Payment order does not belong to this user.")
    plan = str(order_context["plan"])
    expected_amount = _PLAN_AMOUNT_PAISE[plan]
    order_amount = int(order_context.get("amount_paise") or 0)
    if order_amount and order_amount != expected_amount:
        raise HTTPException(400, "Payment amount does not match the selected plan.")

    # A valid signature stays valid forever, so the order itself must be used
    # only once — otherwise one payment could be replayed to renew Premium.
    try:
        claimed = _claim_paid_order(
            body.order_id,
            payment_id=body.payment_id,
            signature=body.signature,
            firebase_uid=effective_uid,
            plan=plan,
            amount_paise=expected_amount,
        )
    except Exception as exc:
        print(f"ERROR payment claim failed order={body.order_id}: {exc}")
        raise HTTPException(
            503,
            "We could not confirm your payment just now. Please don't pay again — "
            "try again in a minute, or write to support with your payment ID.",
        )

    if not claimed:
        # Already applied (a double tap, a retry, or a replay): give no more time.
        current = _get_subscription_cached(uid)
        return {
            "status": "success",
            "plan": plan,
            "expires_at": current.get("plan_expires_at"),
            "email_sent": False,
            "already_applied": True,
        }

    try:
        expires_at = _activate_premium_subscription(effective_uid, plan)
    except Exception:
        _release_order(body.order_id)
        raise

    _subscription_cache.pop(uid, None)
    email_sent = _send_premium_activation_email(
        to_email=user.get("email"),
        user_name=user.get("name") or user.get("display_name"),
        plan=plan,
        expires_at=expires_at,
        payment_id=body.payment_id,
    )
    return {"status": "success", "plan": plan, "expires_at": expires_at, "email_sent": email_sent}


@router.post("/payment/webhook")
async def razorpay_webhook(request: Request):
    """Razorpay webhook — handles async events (payment.captured, payment.failed)."""
    if not _RAZORPAY_WEBHOOK_SECRET:
        raise HTTPException(503, "Payment webhook not configured.")

    body_bytes = await request.body()
    signature = request.headers.get("x-razorpay-signature", "")

    expected = _hmac.new(
        key=_RAZORPAY_WEBHOOK_SECRET.encode("utf-8"),
        msg=body_bytes,
        digestmod=hashlib.sha256,
    ).hexdigest()
    if not secrets.compare_digest(expected, signature):
        raise HTTPException(400, "Invalid webhook signature.")

    try:
        data = json.loads(body_bytes)
    except Exception:
        raise HTTPException(400, "Invalid JSON body.")

    event = data.get("event", "")

    if event == "payment.captured":
        try:
            payment = data["payload"]["payment"]["entity"]
            order_id = payment.get("order_id")
            payment_id = payment.get("id")
            if not order_id:
                raise ValueError("payment.captured missing order_id")

            order_context = _get_payment_order_context(order_id)
            uid = str(order_context.get("firebase_uid") or "")
            normalized_plan = str(order_context["plan"])
            expected_amount = _PLAN_AMOUNT_PAISE[normalized_plan]
            order_amount = int(order_context.get("amount_paise") or 0)
            payment_amount = int(payment.get("amount") or 0)
            if (order_amount and order_amount != expected_amount) or payment_amount != expected_amount:
                raise ValueError("payment.captured amount does not match plan")
            if not uid:
                raise ValueError("payment.captured order has no owner")

            # Razorpay retries webhooks, and /payment/verify may already have
            # applied this order: only the first of them gives Premium.
            claimed = _claim_paid_order(
                order_id,
                payment_id=str(payment_id or ""),
                signature=None,
                firebase_uid=uid,
                plan=normalized_plan,
                amount_paise=expected_amount,
            )
            if claimed:
                try:
                    _activate_premium_subscription(uid, normalized_plan)
                except Exception:
                    _release_order(order_id)
                    raise
            else:
                print(f"[payments] webhook: order {order_id} was already applied")
        except HTTPException:
            raise
        except Exception as exc:
            print(f"WARN webhook payment.captured: {exc}")
            raise HTTPException(500, "Could not activate captured payment.")

    if event == "payment.failed":
        try:
            order_id = data["payload"]["payment"]["entity"]["order_id"]
            # Only mark failed if not already paid — prevents overwriting a successful /verify
            supabase.table("payments").update({"status": "failed"}).eq("razorpay_order_id", order_id).neq("status", "paid").execute()
        except Exception as exc:
            print(f"WARN webhook payment.failed: {exc}")

    return {"status": "ok"}
