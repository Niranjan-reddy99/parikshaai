import type { CSSProperties } from "react";
import { avatarPath, profileAvatars } from "../../lib/profileAvatars";
import "./profile-portrait-motion.css";

// Eye locations in each square of the original character sheet.
const eyes = [
  { left: [44, 36], right: [61, 40], tone: "#efab65" },
  { left: [42, 35], right: [59, 40], tone: "#f7ae6a" },
  { left: [46, 36], right: [63, 41], tone: "#efab63" },
  { left: [39, 42], right: [57, 35], tone: "#f5ae71" },
  { left: [47, 33], right: [65, 39], tone: "#f4ab6b" },
  { left: [42, 39], right: [58, 35], tone: "#f0af70" },
  { left: [43, 36], right: [60, 41], tone: "#f4b777" },
  { left: [49, 29], right: [65, 35], tone: "#bc7c48" },
];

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
        href="/avatars/cartoon-portraits-v3.webp"
        width="400"
        height="200"
        x={-(index % 4) * 100}
        y={-Math.floor(index / 4) * 100}
        onError={onError}
      />
      <g className="profile-portrait-eyelids" aria-hidden="true">
        {[eyes[index].left, eyes[index].right].map(([x, y], eye) => (
          <g key={eye}>
            <ellipse cx={x} cy={y} rx="6.8" ry="4.2" fill={eyes[index].tone} />
            <path
              d={`M${x - 5.5} ${y}q5.5 3 11 0`}
              stroke="#54382b"
              strokeWidth=".9"
              fill="none"
              strokeLinecap="round"
            />
          </g>
        ))}
      </g>
    </svg>
  );
}
