-- Required only where payment processing is enabled; not for nonpayment staging features.
-- Atomic activation: membership and payment audit commit together, or neither does.
ALTER TABLE public.payments ADD COLUMN IF NOT EXISTS activation_expires_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_payments_gateway_payment ON public.payments(razorpay_payment_id)
  WHERE razorpay_payment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.activate_razorpay_payment(
  p_order_id text, p_payment_id text, p_firebase_uid text,
  p_plan text, p_amount_paise integer, p_signature text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.payments%ROWTYPE;
  v_expires timestamptz;
  v_days integer;
  v_expected integer;
BEGIN
  IF coalesce(btrim(p_order_id), '') = '' OR coalesce(btrim(p_payment_id), '') = ''
     OR coalesce(btrim(p_firebase_uid), '') = '' THEN
    RAISE EXCEPTION 'Missing payment identity';
  END IF;
  CASE p_plan
    WHEN 'half_yearly' THEN v_days := 182; v_expected := 29900;
    WHEN 'yearly' THEN v_days := 365; v_expected := 59900;
    ELSE RAISE EXCEPTION 'Unsupported payment plan';
  END CASE;
  IF p_amount_paise IS DISTINCT FROM v_expected THEN
    RAISE EXCEPTION 'Payment amount does not match plan';
  END IF;

  -- Shared by every API worker. Lock payment identity before user identity.
  PERFORM pg_advisory_xact_lock(hashtextextended('payment:' || p_payment_id, 0));
  PERFORM pg_advisory_xact_lock(hashtextextended('subscription:' || p_firebase_uid, 0));
  IF EXISTS (SELECT 1 FROM public.payments WHERE razorpay_payment_id = p_payment_id
             AND razorpay_order_id <> p_order_id) THEN
    RAISE EXCEPTION 'Payment already belongs to another order';
  END IF;

  -- Supports a verified gateway order whose original audit insert failed.
  INSERT INTO public.payments(firebase_uid, razorpay_order_id, amount_paise, plan, status)
    VALUES (p_firebase_uid, p_order_id, p_amount_paise, p_plan, 'created')
    ON CONFLICT (razorpay_order_id) DO NOTHING;
  SELECT * INTO STRICT v_order FROM public.payments
    WHERE razorpay_order_id = p_order_id FOR UPDATE;
  IF v_order.firebase_uid <> p_firebase_uid OR v_order.plan <> p_plan
     OR v_order.amount_paise <> p_amount_paise THEN
    RAISE EXCEPTION 'Payment order ownership or plan mismatch';
  END IF;
  IF v_order.razorpay_payment_id IS NOT NULL AND v_order.razorpay_payment_id <> p_payment_id THEN
    RAISE EXCEPTION 'Order already has a different payment';
  END IF;

  IF v_order.status = 'paid' THEN
    v_expires := v_order.activation_expires_at;
    IF v_expires IS NULL THEN
      -- Legacy paid rows must never reactivate or extend an expired membership.
      SELECT plan_expires_at INTO v_expires FROM public.user_subscriptions
        WHERE firebase_uid = p_firebase_uid;
      IF v_expires IS NULL THEN RAISE EXCEPTION 'Paid order needs membership reconciliation'; END IF;
      UPDATE public.payments SET activation_expires_at = v_expires
        WHERE razorpay_order_id = p_order_id;
    END IF;
    RETURN jsonb_build_object('expires_at', v_expires, 'already_verified', true);
  END IF;

  -- Keep duration-from-processing for new purchases, but never shorten time
  -- already granted. Lock the membership row against concurrent admin writes.
  SELECT plan_expires_at INTO v_expires FROM public.user_subscriptions
    WHERE firebase_uid = p_firebase_uid FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.user_subscriptions WHERE firebase_uid = p_firebase_uid
             AND plan <> 'free' AND status = 'active' AND plan_expires_at IS NULL) THEN
    RAISE EXCEPTION 'Unlimited membership requires manual renewal reconciliation';
  END IF;
  v_expires := greatest(v_expires, now() + make_interval(days => v_days));
  INSERT INTO public.user_subscriptions(firebase_uid, plan, status, plan_expires_at, updated_at)
    VALUES(p_firebase_uid, p_plan, 'active', v_expires, now())
    ON CONFLICT(firebase_uid) DO UPDATE SET plan = EXCLUDED.plan, status = EXCLUDED.status,
      plan_expires_at = greatest(public.user_subscriptions.plan_expires_at, EXCLUDED.plan_expires_at),
      updated_at = EXCLUDED.updated_at
    RETURNING plan_expires_at INTO v_expires;
  UPDATE public.payments SET razorpay_payment_id = p_payment_id,
    razorpay_signature = coalesce(p_signature, razorpay_signature), status = 'paid',
    verified_at = now(), activation_expires_at = v_expires WHERE razorpay_order_id = p_order_id;
  RETURN jsonb_build_object('expires_at', v_expires, 'already_verified', false);
END;
$$;
REVOKE ALL ON FUNCTION public.activate_razorpay_payment(text,text,text,text,integer,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.activate_razorpay_payment(text,text,text,text,integer,text) TO service_role;
NOTIFY pgrst, 'reload schema';
