import { useId } from "react";

/** Original vector artwork. Decorative only: content and actions remain real HTML. */
export function StudyArtwork({
  variant = "desk",
  className = "",
}: {
  variant?: "desk" | "practice" | "review" | "progress";
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  return (
    <svg
      className={`study-artwork ${className}`}
      viewBox="0 0 480 350"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={`${uid}-paper`}
          x1="100"
          y1="60"
          x2="360"
          y2="300"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#e4f3ee" />
        </linearGradient>
        <linearGradient
          id={`${uid}-teal`}
          x1="140"
          y1="20"
          x2="350"
          y2="290"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#34d3b6" />
          <stop offset="1" stopColor="#08756d" />
        </linearGradient>
      </defs>
      <ellipse
        cx="244"
        cy="306"
        rx="179"
        ry="19"
        fill="currentColor"
        opacity=".06"
      />
      <circle cx="245" cy="168" r="130" fill="currentColor" opacity=".035" />
      <circle
        cx="245"
        cy="168"
        r="151"
        stroke="currentColor"
        strokeOpacity=".12"
        strokeDasharray="3 9"
      />
      {variant === "desk" ? (
        <>
          <g className="study-artwork-float">
            <path d="m110 117 209-32 52 167-209 32-52-167Z" fill="#102c38" />
            <path
              d="m122 110 209-32 52 167-209 32-52-167Z"
              fill={`url(#${uid}-paper)`}
              stroke="#acd2c8"
              strokeWidth="2"
            />
            <path
              d="m152 139 106-16m-101 33 138-21m-132 40 127-20m-121 39 95-15"
              stroke="#a6bcb7"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <rect
              x="277"
              y="202"
              width="72"
              height="36"
              rx="10"
              transform="rotate(-9 277 202)"
              fill="#cdf2e7"
            />
            <path
              d="m295 218 7 5 11-16"
              stroke="#08756d"
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <g transform="rotate(11 99 214)">
            <rect
              x="54"
              y="168"
              width="83"
              height="99"
              rx="13"
              fill="#f0c56c"
            />
            <path d="M68 169v97" stroke="#b5883e" strokeWidth="3" />
            <rect x="80" y="188" width="40" height="6" rx="3" fill="#6a4e22" />
            <path
              d="M82 207h29m-29 11h21"
              stroke="#a77d36"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>
          <path d="m359 112 24 113-10 23-18-19-17-112 21-5Z" fill="#f0c56c" />
          <path d="m373 248-5-24 15 1-10 23Z" fill="#c89652" />
          <path d="m373 248-3-11 7 1-4 10Z" fill="#173542" />
          <g className="study-artwork-float-delay">
            <circle cx="329" cy="72" r="35" fill={`url(#${uid}-teal)`} />
            <path
              d="m313 72 11 11 22-24"
              stroke="white"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <path
            d="M104 83v19m-9-10h19m283 52v13m-7-6h14"
            stroke="#41bca3"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M164 48c-18-10-36 2-33 18m-7-5 7 6 5-9"
            stroke="#b59856"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      ) : variant === "practice" ? (
        <>
          <rect
            x="132"
            y="55"
            width="215"
            height="241"
            rx="22"
            fill={`url(#${uid}-paper)`}
            stroke="#a8c7be"
            strokeWidth="2"
          />
          <rect
            x="190"
            y="41"
            width="99"
            height="28"
            rx="12"
            fill={`url(#${uid}-teal)`}
          />
          {[114, 163, 212].map((y, i) => (
            <g key={y}>
              <rect
                x="155"
                y={y}
                width="35"
                height="35"
                rx="9"
                fill={i === 1 ? "#c4ede1" : "#e0e9e5"}
              />
              {i === 1 ? (
                <path
                  d={`m164 ${y + 17} 6 6 12-14`}
                  stroke="#08756d"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <circle
                  cx="173"
                  cy={y + 18}
                  r="6"
                  stroke="#99ada6"
                  strokeWidth="2"
                />
              )}
              <path
                d={`M210 ${y + 12}h104m-104 12h76`}
                stroke="#9eb6ae"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </g>
          ))}
          <circle cx="349" cy="249" r="42" fill={`url(#${uid}-teal)`} />
          <path
            d="m334 249 10 11 21-24"
            stroke="white"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : variant === "review" ? (
        <>
          <path
            d="M102 103c59-22 94-17 138 6 44-23 79-28 138-6v174c-59-22-94-17-138 6-44-23-79-28-138-6V103Z"
            fill={`url(#${uid}-paper)`}
            stroke="#a8c7be"
            strokeWidth="3"
          />
          <path
            d="M240 109v174m-110-146 78 3m-78 17 78 3m-78 17 78 3m-78 17 57 3m80-60 78-3m-78 23 78-3m-78 23 78-3m-78 23 57-3"
            stroke="#abc2ba"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M326 50c-26 0-43 20-43 42 0 21 14 28 20 42h43c6-14 20-21 20-42 0-22-17-42-40-42Z"
            fill="#f3d994"
          />
          <path
            d="M308 145h33m-28 10h23m-10-24V97m-10-8 10 8 10-8"
            stroke="#9c783a"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <rect
            x="101"
            y="71"
            width="278"
            height="211"
            rx="21"
            fill={`url(#${uid}-paper)`}
            stroke="#a8c7be"
            strokeWidth="2"
          />
          <path d="M132 246h216M132 245V108" stroke="#b6c8c1" strokeWidth="2" />
          {[
            { x: 155, h: 46 },
            { x: 203, h: 71 },
            { x: 251, h: 94 },
            { x: 299, h: 119 },
          ].map(({ x, h }) => (
            <rect
              key={x}
              x={x}
              y={245 - h}
              width="28"
              height={h}
              rx="7"
              fill={`url(#${uid}-teal)`}
            />
          ))}
          <path
            className="study-artwork-chart"
            d="m143 178 50-25 48 5 55-52 39-13"
            stroke="#c69d49"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="335" cy="93" r="7" fill="#e7bf6d" />
          <circle cx="365" cy="74" r="29" fill="#e9c57a" />
          <path
            d="m354 73 8 8 15-17"
            stroke="#72561e"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
