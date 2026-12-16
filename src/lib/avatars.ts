/**
 * ParikshaGPT avatars: eight illustrated study characters a student can pick as
 * their picture. The choice is saved in the student's account (Supabase user
 * metadata `pariksha_avatar_id`) and copied to user_profiles.avatar_id so
 * leaderboards can show it. Images live in /public/avatars/<id>.webp (256 px).
 */
export interface AvatarDef {
  id: string;
  /** Short personality tag shown in the picker. */
  vibe: string;
  /** Background behind the character, used for rings and placeholders. */
  tint: string;
  /** Where the eyes are (in a 100 × 100 box) and the skin tone, for the blink. */
  eyes: { left: [number, number]; right: [number, number]; tone: string };
}

export const AVATARS: AvatarDef[] = [
  { id: 'teal-blazer', vibe: 'The Sprinter', tint: '#f6ead6', eyes: { left: [44, 36], right: [61, 40], tone: '#efab65' } },
  { id: 'soft-waves', vibe: 'The Optimist', tint: '#cfe4ea', eyes: { left: [42, 35], right: [59, 40], tone: '#f7ae6a' } },
  { id: 'round-glasses', vibe: 'The Thinker', tint: '#cfe0f2', eyes: { left: [46, 36], right: [63, 41], tone: '#efab63' } },
  { id: 'side-part', vibe: 'The Planner', tint: '#d5e3cc', eyes: { left: [39, 42], right: [57, 35], tone: '#f5ae71' } },
  { id: 'headscarf', vibe: 'The Topper', tint: '#d3e3f1', eyes: { left: [47, 33], right: [65, 39], tone: '#f4ab6b' } },
  { id: 'turban', vibe: 'The Mentor', tint: '#d7e4cf', eyes: { left: [42, 39], right: [58, 35], tone: '#f0af70' } },
  { id: 'silver-hair', vibe: 'The Wise One', tint: '#f3e8d4', eyes: { left: [43, 36], right: [60, 41], tone: '#f4b777' } },
  { id: 'cropped-hair', vibe: 'The Night Owl', tint: '#d4e4f3', eyes: { left: [49, 29], right: [65, 35], tone: '#bc7c48' } },
];

const BY_ID = new Map(AVATARS.map((a) => [a.id, a]));

export function avatarById(id: unknown): AvatarDef | null {
  return typeof id === 'string' ? BY_ID.get(id) ?? null : null;
}

export function avatarSrc(id: string): string {
  return `/avatars/${id}.webp`;
}

/** The avatar id inside a picture URL like "/avatars/turban.webp", if it is one of ours. */
export function avatarIdFromUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const m = url.match(/\/avatars\/([a-z-]+)\.webp$/);
  return m && BY_ID.has(m[1]) ? m[1] : null;
}

/**
 * The student's own photo: the one they uploaded, else their Google photo. The
 * upload lives in `pariksha_photo_url` because Google rewrites `avatar_url` and
 * `picture` at every sign-in.
 */
export function ownPhoto(metadata: Record<string, unknown>): string | null {
  for (const photo of [metadata.pariksha_photo_url, metadata.avatar_url, metadata.picture]) {
    if (typeof photo === 'string' && photo) return photo;
  }
  return null;
}

/** The picture to show for a signed-in student: their chosen avatar, else their own photo. */
export function profilePhoto(metadata: Record<string, unknown>): string | null {
  const chosen = avatarById(metadata.pariksha_avatar_id);
  if (chosen) return avatarSrc(chosen.id);
  return ownPhoto(metadata);
}

/** Up to two initials for the letter placeholder. */
export function initialsOf(name: string | null | undefined): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const LETTER_COLOURS = ['#0f766e', '#2563eb', '#7c3aed', '#c2410c', '#be185d', '#0369a1', '#15803d', '#b45309'];

/** A steady colour for a name's letter placeholder. */
export function letterColour(name: string | null | undefined): string {
  let h = 0;
  for (const ch of name || 'A') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return LETTER_COLOURS[h % LETTER_COLOURS.length];
}
