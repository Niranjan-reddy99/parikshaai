export function currentAffairsCategory(subject: string) {
  const value = subject.toLowerCase();
  if (/econom|finance/.test(value)) return "economy";
  if (/environment|ecolog|climate/.test(value)) return "environment";
  if (/polity|governance|law/.test(value)) return "polity";
  if (/science|tech|health/.test(value)) return "science";
  if (/defen|security/.test(value)) return "defence";
  if (/international|geography/.test(value)) return "world";
  if (/history|culture/.test(value)) return "history";
  return "news";
}

// Original editorial miniatures. Labels are supplied by the adjacent story text.
export function SubjectArtwork({ subject }: { subject: string }) {
  const category = currentAffairsCategory(subject);
  return (
    <span
      className="ca-subject-art"
      data-category={category}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        focusable="false"
      >
        <circle
          cx="33"
          cy="32"
          r="24"
          fill="var(--ca-art-wash)"
          stroke="none"
        />
        {category === "polity" ? (
          <>
            <path
              d="M32 12v38M21 51h22M26 47h12M15 23h34"
              className="ca-art-line"
            />
            <circle cx="32" cy="19" r="3" fill="var(--ca-art-main)" />
            <path
              d="m20 23-9 16h18L20 23Zm24 0-9 16h18L44 23Z"
              fill="var(--ca-art-highlight)"
              className="ca-art-line"
            />
            <path
              d="M11 39c1 9 17 9 18 0M35 39c1 9 17 9 18 0"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
          </>
        ) : category === "world" ? (
          <>
            <circle
              cx="31"
              cy="32"
              r="21"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <path
              d="m16 21 8-7 5 6-3 6 5 5-6 6-4-3-3 5-6-9M39 16l8 5-2 5-9 1-3 7 7 4-1 11-7 3-5-8 5-7-4-8"
              fill="var(--ca-art-highlight)"
              stroke="none"
            />
            <path
              d="M11 32h40M31 11c-12 9-12 33 0 42M31 11c12 9 12 33 0 42"
              stroke="var(--ca-art-ink)"
              opacity=".25"
            />
            <path
              d="M44 11c-7 0-8 9 0 16 8-7 7-16 0-16Z"
              fill="#f07879"
              stroke="var(--ca-art-ink)"
            />
            <circle cx="44" cy="17" r="2" fill="var(--bg)" stroke="none" />
          </>
        ) : category === "economy" ? (
          <>
            <path d="M11 48h42" className="ca-art-line" />
            <rect
              x="14"
              y="34"
              width="8"
              height="14"
              rx="2"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <rect
              x="27"
              y="26"
              width="8"
              height="22"
              rx="2"
              fill="var(--ca-art-highlight)"
              className="ca-art-line"
            />
            <rect
              x="40"
              y="17"
              width="8"
              height="31"
              rx="2"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <path
              d="m13 27 14-10 7 2 14-9m-8 0h8v8"
              stroke="var(--ca-art-ink)"
              strokeWidth="2"
            />
            <circle
              cx="17"
              cy="16"
              r="6"
              fill="var(--ca-art-highlight)"
              stroke="var(--ca-art-ink)"
            />
            <path
              d="M15 13h4m-4 2h4m-1-2c2 4-3 3-3 3l4 4"
              className="ca-art-line"
            />
          </>
        ) : category === "environment" ? (
          <>
            <path
              d="M12 51h41M33 51V28m0 10-9-9m9 14 10-12"
              stroke="var(--ca-art-ink)"
              strokeWidth="3"
            />
            <path
              d="M33 34C8 35 8 11 30 15c6-15 26 0 17 10 12 9-9 18-14 9Z"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <path d="M33 39V23m0 7-9-6m9 3 9-7" stroke="var(--ca-art-ink)" />
            <path
              d="M13 47c0-10 10-7 11-2-8 6-11 2-11 2Z"
              fill="var(--ca-art-highlight)"
            />
            <circle
              cx="45"
              cy="44"
              r="4"
              fill="var(--ca-art-highlight)"
              stroke="none"
            />
          </>
        ) : category === "science" ? (
          <>
            <path
              d="M25 12h14m-12 0v15L16 46c-2 4 1 7 5 7h22c4 0 7-3 5-7L37 27V12"
              fill="var(--bg)"
              className="ca-art-line"
            />
            <path
              d="m24 34-7 13c-1 2 0 4 4 4h22c4 0 5-2 4-4l-7-13c-5 5-10-4-16 0Z"
              fill="var(--ca-art-main)"
              stroke="none"
            />
            <circle
              cx="28"
              cy="42"
              r="3"
              fill="var(--ca-art-highlight)"
              stroke="none"
            />
            <circle cx="38" cy="46" r="2" fill="var(--bg)" stroke="none" />
            <circle cx="49" cy="18" r="7" stroke="var(--ca-art-ink)" />
            <path
              d="M46 18h6m-3-3v6"
              stroke="var(--ca-art-main)"
              strokeWidth="2"
            />
          </>
        ) : category === "defence" ? (
          <>
            <path
              d="M32 9 50 16v16c0 12-12 20-18 23-6-3-18-11-18-23V16L32 9Z"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <path
              d="M32 14 45 19v12c0 9-8 16-13 19-5-3-13-10-13-19V19l13-5Z"
              fill="var(--bg)"
              stroke="var(--ca-art-ink)"
              opacity=".85"
            />
            <path
              d="m32 22 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z"
              fill="var(--ca-art-highlight)"
              stroke="var(--ca-art-ink)"
            />
            <path
              d="M9 25v10m46-8v10"
              stroke="var(--ca-art-main)"
              strokeWidth="2"
            />
          </>
        ) : category === "history" ? (
          <>
            <path
              d="m11 24 21-13 21 13H11Z"
              fill="var(--ca-art-main)"
              className="ca-art-line"
            />
            <path d="M15 27h34M11 51h42M14 47h36" className="ca-art-line" />
            {[18, 29, 40].map((x) => (
              <rect
                key={x}
                x={x}
                y="29"
                width="6"
                height="18"
                rx="1"
                fill="var(--ca-art-highlight)"
                className="ca-art-line"
              />
            ))}
            <circle cx="32" cy="20" r="3" fill="var(--bg)" stroke="none" />
          </>
        ) : (
          <>
            <rect
              x="14"
              y="13"
              width="33"
              height="39"
              rx="3"
              fill="var(--bg)"
              className="ca-art-line"
            />
            <path d="M47 23h6v24c0 3-2 5-6 5" className="ca-art-line" />
            <rect
              x="20"
              y="20"
              width="21"
              height="9"
              rx="1"
              fill="var(--ca-art-main)"
              stroke="none"
            />
            <path
              d="M20 35h21m-21 6h9m5 0h7m-21 6h17"
              stroke="var(--ca-art-ink)"
            />
          </>
        )}
      </svg>
    </span>
  );
}
