-- Additive: does not read or alter subscriptions, payments or existing referrals.
BEGIN;
CREATE TABLE IF NOT EXISTS public.magazines (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{2,79}$'),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  issue_month date NOT NULL,
  page_count integer NOT NULL CHECK (page_count BETWEEN 1 AND 200),
  sample_pages integer NOT NULL CHECK (sample_pages BETWEEN 1 AND 5 AND sample_pages <= page_count),
  published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.magazine_pages (
  magazine_slug text REFERENCES public.magazines(slug) ON DELETE CASCADE,
  page integer NOT NULL CHECK (page BETWEEN 1 AND 200),
  object_key text NOT NULL UNIQUE,
  accessible_text text NOT NULL DEFAULT '',
  PRIMARY KEY (magazine_slug, page)
);
CREATE TABLE IF NOT EXISTS public.magazine_invites (
  code uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  magazine_slug text NOT NULL REFERENCES public.magazines(slug) ON DELETE CASCADE,
  owner_id text NOT NULL,
  owner_email_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (magazine_slug, owner_id)
);
-- A verified identity can credit only one invitation across all magazine campaigns.
CREATE TABLE IF NOT EXISTS public.magazine_referrals (
  referee_email_hash text PRIMARY KEY,
  referee_owner_id text NOT NULL UNIQUE,
  invite_code uuid NOT NULL REFERENCES public.magazine_invites(code),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS magazine_referrals_invite_idx ON public.magazine_referrals(invite_code);
ALTER TABLE public.magazines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.magazine_referrals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.magazines, public.magazine_pages, public.magazine_invites, public.magazine_referrals FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.magazines, public.magazine_pages, public.magazine_invites, public.magazine_referrals TO service_role;

CREATE OR REPLACE FUNCTION public.magazine_referral_status(
  p_slug text, p_owner text, p_email_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_code uuid; v_count integer;
BEGIN
  IF coalesce(p_owner, '') = '' OR coalesce(p_email_hash, '') !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid reader identity';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.magazines WHERE slug=p_slug AND published) THEN
    RAISE EXCEPTION 'Magazine unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.magazine_invites WHERE magazine_slug=p_slug AND owner_id=p_owner) THEN
    INSERT INTO public.magazine_invites(magazine_slug, owner_id, owner_email_hash)
      VALUES(p_slug, p_owner, p_email_hash) ON CONFLICT (magazine_slug, owner_id) DO NOTHING;
  END IF;
  SELECT code INTO STRICT v_code FROM public.magazine_invites WHERE magazine_slug=p_slug AND owner_id=p_owner;
  SELECT count(*) INTO v_count FROM public.magazine_referrals WHERE invite_code=v_code;
  RETURN jsonb_build_object('code', v_code, 'count', least(v_count, 2), 'required', 2, 'unlocked', v_count >= 2);
END $$;

CREATE OR REPLACE FUNCTION public.claim_magazine_referral(
  p_code uuid, p_referee_owner text, p_email_hash text, p_account_created_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_invite public.magazine_invites%ROWTYPE; v_existing uuid;
BEGIN
  IF coalesce(p_referee_owner, '') = '' OR coalesce(p_email_hash, '') !~ '^[a-f0-9]{64}$' OR p_account_created_at IS NULL THEN
    RETURN jsonb_build_object('credited', false, 'reason', 'invalid_identity');
  END IF;
  SELECT i.* INTO v_invite FROM public.magazine_invites i JOIN public.magazines m ON m.slug=i.magazine_slug
    WHERE i.code=p_code AND m.published;
  IF NOT FOUND THEN RETURN jsonb_build_object('credited', false, 'reason', 'invalid_invitation'); END IF;
  IF v_invite.owner_id=p_referee_owner OR v_invite.owner_email_hash=p_email_hash THEN
    RETURN jsonb_build_object('credited', false, 'reason', 'self_referral');
  END IF;
  -- Only accounts genuinely created after this invitation was issued qualify.
  IF p_account_created_at < v_invite.created_at OR p_account_created_at > now() THEN
    RETURN jsonb_build_object('credited', false, 'reason', 'existing_account');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('magazine-referee:' || p_referee_owner, 0));
  INSERT INTO public.magazine_referrals(referee_email_hash, referee_owner_id, invite_code)
    VALUES(p_email_hash, p_referee_owner, p_code) ON CONFLICT DO NOTHING;
  SELECT invite_code INTO v_existing FROM public.magazine_referrals
    WHERE referee_email_hash=p_email_hash OR referee_owner_id=p_referee_owner LIMIT 1;
  RETURN jsonb_build_object('credited', v_existing=p_code,
    'reason', CASE WHEN v_existing=p_code THEN 'verified' ELSE 'already_referred' END);
END $$;
REVOKE ALL ON FUNCTION public.magazine_referral_status(text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_magazine_referral(uuid,text,text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.magazine_referral_status(text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_magazine_referral(uuid,text,text,timestamptz) TO service_role;

-- No public object-read policies. All image delivery goes through the access check.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  VALUES('magazine-pages','magazine-pages',false,5242880,ARRAY['image/webp'])
  ON CONFLICT (id) DO UPDATE SET public=false, file_size_limit=5242880, allowed_mime_types=ARRAY['image/webp'];
COMMIT;
