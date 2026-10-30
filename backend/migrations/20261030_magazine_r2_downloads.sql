-- Apply after the existing reader and purchase migrations. No Premium changes.
BEGIN;
ALTER TABLE public.magazine_purchases ADD COLUMN IF NOT EXISTS delivery_kind text NOT NULL DEFAULT 'personalised'
  CHECK (delivery_kind IN ('personalised','r2'));
ALTER TABLE public.magazine_purchases ALTER COLUMN buyer_phone DROP NOT NULL;
-- The existing check already accepts NULL; valid provided numbers remain required.
CREATE TABLE IF NOT EXISTS public.magazine_pdf_assets (
  magazine_slug text NOT NULL REFERENCES public.magazines(slug),
  environment text NOT NULL CHECK (environment IN ('staging','production')),
  object_key text NOT NULL UNIQUE,
  file_bytes bigint NOT NULL CHECK (file_bytes BETWEEN 1 AND 104857600),
  sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (magazine_slug,environment),
  CHECK (object_key ~ ('^'||environment||'/booklets/'||magazine_slug||'/[a-f0-9]{32}\.pdf$'))
);
ALTER TABLE public.magazine_pdf_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.magazine_pdf_assets FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.magazine_pdf_assets TO service_role;

CREATE OR REPLACE FUNCTION public.begin_r2_magazine_purchase(p_slug text,p_owner text,p_name text,p_phone text,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE v_row public.magazine_purchases%ROWTYPE;
BEGIN
  IF coalesce(p_owner,'')='' OR length(trim(coalesce(p_name,''))) NOT BETWEEN 2 AND 80
      OR (p_phone IS NOT NULL AND p_phone !~ '^\+91[6-9][0-9]{9}$')
      OR coalesce(p_mode,'') NOT IN ('test','live') THEN RAISE EXCEPTION 'Invalid purchase identity'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.magazines m JOIN public.magazine_pdf_assets a ON a.magazine_slug=m.slug
    WHERE m.slug=p_slug AND m.published AND a.environment=CASE WHEN p_mode='test' THEN 'staging' ELSE 'production' END)
    THEN RAISE EXCEPTION 'Private PDF is not ready'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('magazine-purchase:'||p_owner||':'||p_slug,0));
  SELECT * INTO v_row FROM public.magazine_purchases WHERE owner_id=p_owner AND magazine_slug=p_slug AND gateway_mode=p_mode AND status='paid' ORDER BY paid_at LIMIT 1;
  IF FOUND THEN RETURN to_jsonb(v_row)||jsonb_build_object('reused',true); END IF;
  SELECT * INTO v_row FROM public.magazine_purchases WHERE owner_id=p_owner AND magazine_slug=p_slug AND gateway_mode=p_mode
    AND (status IN ('created','failed') OR (status='creating' AND created_at > now()-interval '2 minutes')) ORDER BY created_at DESC LIMIT 1;
  IF FOUND THEN RETURN to_jsonb(v_row)||jsonb_build_object('reused',true); END IF;
  -- One original serves all buyers: no per-buyer PDF allocation/reservation.
  INSERT INTO public.magazine_purchases(magazine_slug,owner_id,buyer_name,buyer_phone,gateway_mode,delivery_kind)
    VALUES(p_slug,p_owner,trim(p_name),p_phone,p_mode,'r2') RETURNING * INTO v_row;
  RETURN to_jsonb(v_row)||jsonb_build_object('reused',false);
END $$;
REVOKE ALL ON FUNCTION public.begin_r2_magazine_purchase(text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.begin_r2_magazine_purchase(text,text,text,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.magazine_storage_usage()
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
  SELECT jsonb_build_object(
    'total_bytes',coalesce(sum(CASE WHEN metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0),
    'booklet_bytes',coalesce(sum(CASE WHEN bucket_id IN ('magazine-pages','magazine-downloads') AND metadata->>'size' ~ '^[0-9]+$' THEN (metadata->>'size')::bigint ELSE 0 END),0),
    'personalised_copies',count(*) FILTER (WHERE bucket_id='magazine-downloads'),
    'reserved_bytes',(SELECT coalesce(sum(coalesce(m.estimated_copy_bytes,47185920)+1048576),0)
      FROM public.magazine_purchases p JOIN public.magazines m ON m.slug=p.magazine_slug
      WHERE p.delivery_kind='personalised' AND p.download_state<>'ready'
        AND (p.razorpay_order_id IS NOT NULL OR (p.status='creating' AND p.created_at>now()-interval '2 minutes')))) FROM storage.objects;
$$;
COMMIT;
