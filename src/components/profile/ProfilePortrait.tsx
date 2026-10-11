import type { CSSProperties } from "react";
import { avatarPath, profileAvatars } from "../../lib/profileAvatars";

/** Inline SVG clips a shared sheet without duplicating or altering its pixels. */
export function ProfilePortrait({
  src,
  alt = "",
  style,
  onError,
}: {
  src: string;
  alt?: string;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const index = profileAvatars.findIndex(
    (avatar) => avatarPath(avatar.id) === src,
  );
  if (index < 0)
    return <img src={src} alt={alt} style={style} onError={onError} />;
  return (
    <svg
      className="profile-portrait-art"
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      style={style}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <image
        href="/avatars/human-portraits-v2.webp"
        width="400"
        height="200"
        x={-(index % 4) * 100}
        y={-Math.floor(index / 4) * 100}
        onError={onError}
      />
    </svg>
  );
}
