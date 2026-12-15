-- Profile photo uploads (src/lib/profilePhoto.ts, used by the Profile page).
--
-- The website uploads a student's own photo to the `profile-photos` storage bucket,
-- but the bucket was never created on the live project, so every upload failed with
-- "Could not upload the photo".
--
-- profile-photos  public bucket (photos show on the leaderboard and profile), photos
--                 only: JPG, PNG or WebP, at most 3 MB. SVG is not allowed (it can
--                 carry script). Files live at <supabase user id>/avatar-<time>.<ext>.
--
-- Rules: a signed-in student can add, see the list of, replace and delete files only
-- inside the folder named after their own user id. Anyone can open a photo by its
-- address (public bucket); nobody can write to another student's folder.
--
-- Safe to run more than once.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', true, 3145728,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
   set public = excluded.public,
       file_size_limit = excluded.file_size_limit,
       allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile photos: add own" on storage.objects;
create policy "profile photos: add own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'profile-photos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile photos: list own" on storage.objects;
create policy "profile photos: list own" on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile photos: replace own" on storage.objects;
create policy "profile photos: replace own" on storage.objects
  for update to authenticated
  using (bucket_id = 'profile-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'profile-photos'
              and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "profile photos: delete own" on storage.objects;
create policy "profile photos: delete own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'profile-photos'
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Check:
-- select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'profile-photos';
-- select policyname, cmd from pg_policies where schemaname = 'storage' and policyname like 'profile photos:%';
