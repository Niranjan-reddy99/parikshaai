/** Decorative mode cues, not a running timer or question content. */
export function StudyModeIllustration({ mode }: { mode: "practice" | "exam" }) {
  return (
    <svg
      className={`study-mode-illustration study-mode-illustration-${mode}`}
      viewBox="0 0 120 120"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="60" cy="62" r="48" fill="var(--mode-wash)" />
      {mode === "exam" ? (
        <>
          <g
            stroke="var(--mode-ink)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path
              d="M53 13h14M60 13v10M88 28l7-7m-4-4 8 8"
              stroke="var(--mode-accent)"
            />
            <circle cx="60" cy="65" r="36" fill="var(--mode-paper)" />
            <path d="M60 35v5m30 25h-5M60 95v-5M30 65h5" opacity=".45" />
            <path d="M60 65V46m0 19 15 10" className="study-timer-hands" />
            <circle cx="60" cy="65" r="3" fill="var(--mode-ink)" />
          </g>
          <path
            d="M39 41a31 31 0 0 1 48 16"
            stroke="var(--mode-accent)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path
            d="m94 93 4 4 8-9"
            stroke="var(--mode-accent)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <g
            stroke="var(--mode-ink)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="26"
              y="23"
              width="56"
              height="77"
              rx="8"
              fill="var(--mode-paper)"
            />
            <path d="M39 23v77M47 43h23m-23 12h16m-16 12h21" opacity=".45" />
            <path d="m49 81 5 5 11-13" stroke="var(--mode-accent)" />
            <path d="m81 71 17-34 7 4-17 34-9 8Z" fill="var(--mode-paper)" />
            <path d="m95 42 7 4" />
            <path
              d="M73 16h31v17H88l-7 7v-7h-8Z"
              fill="var(--mode-paper)"
              stroke="var(--mode-accent)"
            />
            <path d="M80 24h16" stroke="var(--mode-accent)" />
          </g>
        </>
      )}
    </svg>
  );
}
