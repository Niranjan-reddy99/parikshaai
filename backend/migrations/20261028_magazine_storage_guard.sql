-- Keep clean magazine page objects private even if an older broad read policy exists.
-- Other buckets retain their existing access rules. Server service-role reads remain available.
BEGIN;
DROP POLICY IF EXISTS magazine_pages_private_guard ON storage.objects;
CREATE POLICY magazine_pages_private_guard ON storage.objects
  AS RESTRICTIVE FOR SELECT TO anon, authenticated
  USING (bucket_id IS DISTINCT FROM 'magazine-pages');
COMMIT;
