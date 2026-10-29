-- Booklet purchases are independent of Premium. No membership/payment rows change.
BEGIN;
ALTER TABLE public.magazines ADD COLUMN IF NOT EXISTS sale_ready boolean NOT NULL DEFAULT false;
ALTER TABLE public.magazines ADD COLUMN IF NOT EXISTS estimated_copy_bytes bigint;
CREATE TABLE IF NOT EXISTS public.magazine_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  magazine_slug text NOT NULL REFERENCES public.magazines(slug),
  owner_id text NOT NULL,
  buyer_name text NOT NULL CHECK (length(buyer_name) BETWEEN 2 AND 80),
  buyer_phone text NOT NULL CHECK (buyer_phone ~ '^\+91[6-9][0-9]{9}$'),
  amount_paise integer NOT NULL DEFAULT 4900 CHECK (amount_paise = 4900),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  gateway_mode text NOT NULL CHECK (gateway_mode IN ('test','live')),
  razorpay_order_id text UNIQUE,
  razorpay_payment_id text UNIQUE,
  status text NOT NULL DEFAULT 'creating' CHECK (status IN ('creating','created','failed','paid')),
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  download_state text NOT NULL DEFAULT 'pending' CHECK (download_state IN ('pending','working','ready','failed')),
  download_key text UNIQUE,
  download_bytes bigint,
  download_lease uuid,
  download_lease_until timestamptz
);
CREATE INDEX IF NOT EXISTS magazine_purchases_owner_idx ON public.magazine_purchases(owner_id,magazine_slug,created_at DESC);
ALTER TABLE public.magazine_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.magazine_purchases FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.magazine_purchases TO service_role;

CREATE OR REPLACE FUNCTION public.begin_magazine_purchase(p_slug text,p_owner text,p_name text,p_phone text,p_mode text,p_storage_budget bigint)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_row public.magazine_purchases%ROWTYPE; v_usage jsonb; v_estimate bigint;
BEGIN
  IF coalesce(p_owner,'')='' OR length(trim(coalesce(p_name,''))) NOT BETWEEN 2 AND 80 OR coalesce(p_phone,'') !~ '^\+91[6-9][0-9]{9}$' OR coalesce(p_mode,'') NOT IN ('test','live') THEN
    RAISE EXCEPTION 'Invalid purchase identity';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.magazines WHERE slug=p_slug AND published AND sale_ready) THEN RAISE EXCEPTION 'Booklet download is not ready'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('magazine-purchase:'||p_owner||':'||p_slug,0));
  SELECT * INTO v_row FROM public.magazine_purchases WHERE owner_id=p_owner AND magazine_slug=p_slug AND gateway_mode=p_mode AND status='paid' ORDER BY paid_at LIMIT 1;
  IF FOUND THEN RETURN to_jsonb(v_row)||jsonb_build_object('reused',true); END IF;
  SELECT * INTO v_row FROM public.magazine_purchases WHERE owner_id=p_owner AND magazine_slug=p_slug AND gateway_mode=p_mode
    AND (status IN ('created','failed') OR (status='creating' AND created_at > now()-interval '2 minutes')) ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN RETURN to_jsonb(v_row)||jsonb_build_object('reused',true); END IF;
  -- Reserve room for each pending personal copy before opening checkout. A
  -- shared lock prevents simultaneous buyers overselling the storage budget.
  PERFORM pg_advisory_xact_lock(hashtextextended('magazine-download-storage',0));
  SELECT magazine_storage_usage() INTO v_usage;
  SELECT coalesce(estimated_copy_bytes,47185920)+1048576 INTO v_estimate FROM public.magazines WHERE slug=p_slug;
  IF coalesce(p_storage_budget,0)<1 OR (v_usage->>'total_bytes')::bigint+(v_usage->>'reserved_bytes')::bigint+v_estimate>p_storage_budget THEN
    RAISE EXCEPTION 'Booklet storage capacity is full';
  END IF;
  INSERT INTO public.magazine_purchases(magazine_slug,owner_id,buyer_name,buyer_phone,gateway_mode)
    VALUES(p_slug,p_owner,trim(p_name),p_phone,p_mode) RETURNING * INTO v_row;
  RETURN to_jsonb(v_row)||jsonb_build_object('reused',false);
END $$;

CREATE OR REPLACE FUNCTION public.confirm_magazine_purchase(p_order text,p_payment text,p_owner text,p_amount integer,p_currency text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_row public.magazine_purchases%ROWTYPE;
BEGIN
  IF coalesce(p_payment,'')='' THEN RAISE EXCEPTION 'Missing payment'; END IF;
  SELECT * INTO STRICT v_row FROM public.magazine_purchases WHERE razorpay_order_id=p_order FOR UPDATE;
  IF v_row.owner_id IS DISTINCT FROM p_owner OR v_row.amount_paise IS DISTINCT FROM p_amount OR v_row.currency IS DISTINCT FROM p_currency THEN RAISE EXCEPTION 'Payment mismatch'; END IF;
  IF v_row.status='paid' THEN
    IF v_row.razorpay_payment_id IS DISTINCT FROM p_payment THEN RAISE EXCEPTION 'Different payment'; END IF;
    RETURN jsonb_build_object('purchase_id',v_row.id,'already_verified',true);
  END IF;
  UPDATE public.magazine_purchases SET status='paid',razorpay_payment_id=p_payment,paid_at=now() WHERE id=v_row.id;
  RETURN jsonb_build_object('purchase_id',v_row.id,'already_verified',false);
END $$;

CREATE OR REPLACE FUNCTION public.claim_magazine_download(p_purchase uuid,p_owner text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_row public.magazine_purchases%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_row FROM public.magazine_purchases WHERE id=p_purchase AND owner_id=p_owner AND status='paid' FOR UPDATE;
  IF v_row.download_state='ready' OR (v_row.download_state='working' AND v_row.download_lease_until>now()) THEN
    RETURN to_jsonb(v_row)||jsonb_build_object('claimed',false);
  END IF;
  UPDATE public.magazine_purchases SET download_state='working',download_lease=gen_random_uuid(),download_lease_until=now()+interval '10 minutes'
    WHERE id=v_row.id RETURNING * INTO v_row;
  RETURN to_jsonb(v_row)||jsonb_build_object('claimed',true);
END $$;

CREATE OR REPLACE FUNCTION public.finish_magazine_download(p_purchase uuid,p_lease uuid,p_key text,p_bytes bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
  IF coalesce(p_bytes,0) NOT BETWEEN 1 AND 47185920 OR coalesce(p_key,'') NOT LIKE p_purchase::text||'/%' THEN RAISE EXCEPTION 'Invalid generated copy'; END IF;
  UPDATE public.magazine_purchases SET download_state='ready',download_key=p_key,download_bytes=p_bytes,download_lease_until=NULL
    WHERE id=p_purchase AND download_lease=p_lease AND download_state='working' AND status='paid';
  RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION public.magazine_storage_usage()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object(
    'total_bytes',coalesce(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0),
    'booklet_bytes',coalesce(sum(CASE WHEN bucket_id IN ('magazine-pages','magazine-downloads') AND metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0),
    'personalised_copies',count(*) FILTER (WHERE bucket_id='magazine-downloads'),
    'reserved_bytes',(SELECT coalesce(sum(coalesce(m.estimated_copy_bytes,47185920)+1048576),0)
      FROM public.magazine_purchases p JOIN public.magazines m ON m.slug=p.magazine_slug
      WHERE p.download_state<>'ready' AND (p.razorpay_order_id IS NOT NULL OR (p.status='creating' AND p.created_at>now()-interval '2 minutes')))) FROM storage.objects;
$$;
REVOKE ALL ON FUNCTION public.begin_magazine_purchase(text,text,text,text,text,bigint),public.confirm_magazine_purchase(text,text,text,integer,text),public.claim_magazine_download(uuid,text),public.finish_magazine_download(uuid,uuid,text,bigint),public.magazine_storage_usage() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_magazine_purchase(text,text,text,text,text,bigint),public.confirm_magazine_purchase(text,text,text,integer,text),public.claim_magazine_download(uuid,text),public.finish_magazine_download(uuid,uuid,text,bigint),public.magazine_storage_usage() TO service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('magazine-downloads','magazine-downloads',false,47185920,ARRAY['application/pdf'])
 ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=47185920,allowed_mime_types=ARRAY['application/pdf'];
DROP POLICY IF EXISTS magazine_downloads_private_guard ON storage.objects;
CREATE POLICY magazine_downloads_private_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(bucket_id IS DISTINCT FROM 'magazine-downloads');
COMMIT;
