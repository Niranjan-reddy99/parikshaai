export const profileAvatars = [
  { id: "teal-blazer", label: "Teal blazer" },
  { id: "soft-waves", label: "Soft waves" },
  { id: "round-glasses", label: "Round glasses" },
  { id: "side-part", label: "Side part" },
  { id: "headscarf", label: "Headscarf" },
  { id: "turban", label: "Turban" },
  { id: "silver-hair", label: "Silver hair" },
  { id: "cropped-hair", label: "Cropped hair" },
] as const;
export function avatarPath(id: unknown): string | null {
  return profileAvatars.some((avatar) => avatar.id === id)
    ? `/avatars/${id}.svg`
    : null;
}
export function profilePhoto(metadata: Record<string, unknown>): string | null {
  const portrait = avatarPath(metadata.pariksha_avatar_id);
  if (portrait) return portrait;
  const photo = metadata.avatar_url ?? metadata.picture;
  return typeof photo === "string" ? photo : null;
}
