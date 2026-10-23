/** Original study-club characters, drawn for ParikshaGPT. No external image requests. */
export function ClubAvatar({ variant }: { variant: number }) {
  return (
    <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" focusable="false">
      <circle
        cx="36"
        cy="36"
        r="36"
        fill={["#d3eee4", "#f5e5c8", "#e3e2f1"][variant % 3]}
      />
      <path
        d="M12 72c0-19 9-28 24-28s24 9 24 28"
        fill={["#168c7b", "#a8654c", "#5f648c"][variant % 3]}
      />
      {variant === 1 && (
        <path d="M18 46V27c0-25 38-25 38 0v21" fill="#253d3c" />
      )}
      <path
        d="M23 24c0-15 27-15 27 0v13c0 12-7 20-14 20s-13-8-13-20V24Z"
        fill={variant === 2 ? "#b77d5e" : "#e7ba91"}
      />
      <path
        d={
          variant === 1
            ? "M22 28c10-1 14-8 17-14 4 7 9 10 13 13C52 3 17 3 22 28Z"
            : "M22 28c0-22 30-25 30-5-14 3-16-9-23-1l-7 6Z"
        }
        fill="#253d3c"
      />
      <path
        d="M30 34v2m13-2v2m-8 7h3m-5 5c3 2 6 2 9-1"
        stroke="#34413a"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      {variant === 2 && (
        <g stroke="#253d3c" strokeWidth="1.5">
          <rect x="25" y="29" width="11" height="10" rx="4" />
          <rect x="39" y="29" width="11" height="10" rx="4" />
          <path d="M36 33h3" />
        </g>
      )}
    </svg>
  );
}
export function AspirantScene() {
  return (
    <svg viewBox="0 0 620 460" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M130 358c-59-38-68-143 7-208C175 55 303 36 376 85c135-6 207 116 152 206-5 96-155 132-253 102-66 18-101-8-145-35Z"
        fill="var(--la-wash,#e0eee2)"
      />
      <ellipse
        cx="329"
        cy="423"
        rx="198"
        ry="13"
        fill="#0b6e5d"
        opacity=".07"
      />
      <g
        stroke="var(--la-ink,#21433f)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <g transform="rotate(7 433 132)">
          <rect
            x="396"
            y="83"
            width="83"
            height="88"
            rx="7"
            fill="var(--lp-card-bg,#fffdf1)"
          />
          <path
            d="M396 104h83m-65-29v17m46-17v17m-45 25h12m13 0h22m-47 14h24m8 0h15"
            opacity=".6"
          />
          <path
            className="la-drawn-check"
            d="m427 149 7 7 14-17"
            stroke="var(--lp-accent,#159e85)"
            strokeWidth="3"
          />
        </g>
        <path d="M183 215v-77c0-77 105-76 105 2v84" fill="#263d3c" />
        <path
          d="M167 306c-12-52 4-100 49-105 46-4 74 44 75 105l-46 27-78-27Z"
          fill="#d89071"
        />
        <path d="M219 202v-25h28v27c-7 12-21 11-28-2Z" fill="#c38f6e" />
        <path
          d="M198 133c-4-47 75-49 73 0v29c0 26-16 41-34 41-23 0-37-18-39-45v-25Z"
          fill="#dfae87"
        />
        <path
          d="M197 141c17-7 28-20 31-39 6 18 21 27 43 30 0-56-88-54-74 9Z"
          fill="#263d3c"
        />
        <path d="M213 153v3m37-3v3m-16 5-3 10h6m-14 11c8 5 15 4 21-2" />
        <path
          d="M208 147h17v15h-17Zm30 0h17v15h-17Zm-13 5h13"
          strokeWidth="1.7"
        />
        <path
          d="m174 245 22 44 92-13 5 21-101 24c-15 2-23-1-31-16l-10-24"
          fill="#d89071"
        />
        <path d="m287 275 20-4c11-1 19 6 23 13l-16 9-22 4" fill="#dfae87" />
        <path d="m250 244 33 43 30-11-27-48" fill="#d89071" />
        <path d="M174 319h94l-5 84h-35l-4-53-24 53h-35l9-84Z" fill="#2e4e52" />
        <path
          d="M164 403h38v16h-52c-2-7 3-12 14-16Zm65 0h35l16 14h-51v-14Z"
          fill="var(--lp-card-bg,#fffdf1)"
        />
        <path
          d="M289 300h231v12H289Zm16 12-18 110m211-110 17 110"
          fill="var(--lp-card-bg,#fffdf1)"
        />
        <path
          d="m325 270 45-39 55 9-25 59-75-29Z"
          fill="var(--lp-card-bg,#fffdf1)"
        />
        <path d="m369 231 31 68 46-32-21-27-56-9Z" fill="#e9eee0" />
        <path
          d="m341 268 17-13m-8 24 18-13m15-15 25 6m-17 9 23 7"
          opacity=".45"
        />
        <path
          className="la-writing-pencil"
          d="m314 276 20-30 5 3-20 30-5-3Z"
          fill="#e5bf67"
        />
        <path d="M452 276h61v13h-61Zm-8 13h77v12h-77Z" fill="#7caf9a" />
        <path d="M469 282h37m-55 13h57" opacity=".5" />
        <path d="m515 239 6 36h25l6-36h-37Z" fill="#e6c185" />
        <path
          d="M534 239c-1-20-25-41-26-21-1 12 17 17 26 21 1-22 24-39 24-20 0 13-15 17-24 20Z"
          fill="var(--lp-accent,#159e85)"
        />
        <path d="M154 283v47c0 14 13 21 29 21h28m-28 0-9 64" />
        <path
          className="la-sparkle"
          d="M126 174v19m-9-10h19m210-97v15m-7-8h14"
          stroke="var(--lp-accent,#159e85)"
        />
        <path d="M327 136c4-18 25-28 39-14m-11-1 13 3-3-13" stroke="#b48a42" />
        <path
          d="m478 353 6 11 12 2-9 8 1 12-10-6-10 5 3-12-8-9 12-1 3-10Z"
          stroke="#b48a42"
        />
      </g>
    </svg>
  );
}
