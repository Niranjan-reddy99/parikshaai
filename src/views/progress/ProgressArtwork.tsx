export function ProgressArtwork() {
  return (
    <svg
      className="pg-artwork"
      viewBox="0 0 230 180"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M37 110C14 66 52 19 113 23c74-10 106 44 87 95-12 48-127 54-163-8Z"
        fill="var(--pg-art-wash)"
      />
      <g
        stroke="var(--pg-art-ink)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="m65 41 97-5 8 123-97 5-8-123Z" fill="var(--pg-art-paper)" />
        <path d="m76 35 9 132" />
        <path d="m98 63 47-3m-46 15 30-2" opacity=".35" />
        <path
          d="m103 134-1-29 14-1 2 29m9-1-3-44 14-1 4 44"
          fill="var(--pg-art-wash)"
        />
        <path d="m97 136 55-4" />
        <path
          className="pg-art-line"
          d="m97 105 18-14 14 4 17-17m-8-1 10-1-1 10"
          stroke="var(--green)"
        />
        <path d="m158 144 37-53 7 5-38 53-9 6 3-11Z" fill="var(--warn-soft)" />
        <path d="m190 96 7 5m-36 43 7 5" />
        <path d="M48 86v12m-6-6h12m126-43v12m-6-6h12" stroke="var(--green)" />
        <path d="m43 126 5 4 8-10" stroke="var(--green)" />
        <path d="M44 53c-10-7-18 3-14 9 6 8 23-1 15-13" opacity=".45" />
      </g>
    </svg>
  );
}
