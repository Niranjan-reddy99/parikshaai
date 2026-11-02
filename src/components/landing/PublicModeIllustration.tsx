/** Lightweight original UI illustrations; these depict tools, not user results. */
export function PublicModeIllustration({
  mode,
}: {
  mode: "practice" | "exam";
}) {
  return (
    <svg
      viewBox="0 0 340 165"
      className="pw-mode-illustration"
      aria-hidden="true"
      focusable="false"
    >
      {mode === "practice" ? (
        <>
          <rect
            x="41"
            y="19"
            width="244"
            height="136"
            rx="10"
            fill="var(--pw-wash)"
            transform="rotate(-5 163 87)"
          />
          <rect
            x="50"
            y="11"
            width="244"
            height="136"
            rx="10"
            fill="var(--pw-card)"
            stroke="var(--pw-line)"
          />
          <rect
            x="69"
            y="31"
            width="31"
            height="21"
            rx="5"
            fill="var(--pw-teal-soft)"
          />
          <path
            d="m78 41 4 4 8-9"
            stroke="var(--pw-teal)"
            strokeWidth="2"
            fill="none"
          />
          <path
            d="M111 36h146m-146 9h107M70 68h199m-199 10h172"
            stroke="var(--pw-line-strong)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <rect
            x="68"
            y="94"
            width="208"
            height="34"
            rx="6"
            fill="var(--pw-teal-soft)"
          />
          <path
            d="M80 106h146m-146 10h114"
            stroke="var(--pw-teal)"
            strokeWidth="2"
            strokeLinecap="round"
            opacity=".65"
          />
          <path d="m282 72 15 13-21 22-14-13z" fill="#d6a04c" />
          <path d="m262 94-3 17 17-4" fill="#edcf93" />
        </>
      ) : (
        <>
          <rect
            x="45"
            y="16"
            width="165"
            height="132"
            rx="10"
            fill="var(--pw-card)"
            stroke="var(--pw-line)"
          />
          <path
            d="M63 38h126m-126 10h87"
            stroke="var(--pw-line-strong)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {Array.from({ length: 12 }, (_, index) => (
            <rect
              key={index}
              x={63 + (index % 4) * 31}
              y={66 + Math.floor(index / 4) * 22}
              width="23"
              height="15"
              rx="3"
              fill={index < 4 ? "var(--pw-teal-soft)" : "var(--pw-wash)"}
              stroke="var(--pw-line)"
            />
          ))}
          <circle cx="252" cy="78" r="48" fill="var(--pw-teal-soft)" />
          <circle
            cx="252"
            cy="78"
            r="35"
            fill="var(--pw-card)"
            stroke="var(--pw-teal)"
            strokeWidth="2.5"
          />
          <path
            d="M252 55v23l17 12"
            stroke="var(--pw-teal)"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M244 24h16m-8 0v11"
            stroke="var(--pw-teal)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <rect
            x="228"
            y="133"
            width="67"
            height="5"
            rx="2"
            fill="var(--pw-line-strong)"
          />
        </>
      )}
    </svg>
  );
}
