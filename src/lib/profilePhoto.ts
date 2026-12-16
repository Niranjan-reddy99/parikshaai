import { supabase } from '../supabase';

/**
 * A student's own profile photo, kept in the `profile-photos` storage bucket at
 * <supabase user id>/avatar-<time>.<ext>. The bucket and its rules are in
 * backend/migrations/20261215_profile_photos_bucket.sql: photos only (JPG, PNG,
 * WebP), at most 3 MB, and each student can write only to their own folder.
 */

export const PHOTO_BUCKET = 'profile-photos';
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

/** Why this file can't be used, in words for the student, or null when it is fine. */
export function photoProblem(file: Pick<File, 'type' | 'size'>): string | null {
  if (!EXTENSIONS[file.type]) return 'Choose a JPG, PNG or WebP photo';
  if (file.size > MAX_PHOTO_BYTES) return 'Photo must be under 3 MB';
  if (file.size === 0) return 'That file is empty';
  return null;
}

/**
 * Uploads the photo and returns its public address. Older photos in the student's
 * folder are removed afterwards, so each student keeps one; if that clean-up fails
 * the new photo still counts.
 */
export async function uploadProfilePhoto(uid: string, file: File): Promise<string> {
  const problem = photoProblem(file);
  if (problem) throw new Error(problem);
  const name = `avatar-${Date.now()}.${EXTENSIONS[file.type]}`;
  const path = `${uid}/${name}`;
  const bucket = supabase.storage.from(PHOTO_BUCKET);

  const { data, error } = await bucket.upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) throw error;
  const { data: { publicUrl } } = bucket.getPublicUrl(data.path);

  try {
    const { data: old } = await bucket.list(uid, { limit: 100 });
    const stale = (old ?? []).map((f) => f.name).filter((n) => n !== name).map((n) => `${uid}/${n}`);
    if (stale.length) await bucket.remove(stale);
  } catch {
    // A leftover old photo is harmless.
  }
  return publicUrl;
}
