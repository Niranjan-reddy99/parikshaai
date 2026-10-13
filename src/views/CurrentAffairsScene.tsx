/** Subject illustrations are editorial symbols, not photographs of a news event. */
export function CurrentAffairsScene({ subject }: { subject: string }) {
  const value = subject.toLowerCase();
  return (
    <div className="ca-story-scene" aria-hidden="true">
      <svg viewBox="0 0 260 190" fill="none">
        <circle cx="132" cy="94" r="74" fill="var(--green-soft)" />
        <g
          stroke="var(--text)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {/defen/.test(value) ? (
            <>
              <path d="M40 117h182l-25 30H67Z" fill="var(--bg)" />
              <path d="M88 117V91h48v26m-29-26V70h34v47m-17-47V47m0 7h34l-8 11h-26" />
              <path d="M146 117V99h34l10 18M61 128h132" />
              <path
                d="M33 155q17-8 34 0t34 0t34 0t34 0t34 0t34 0M53 168q17-8 34 0t34 0t34 0t34 0"
                stroke="var(--brand-teal)"
              />
              <circle cx="185" cy="59" r="15" stroke="var(--brand-teal)" />
            </>
          ) : /econom/.test(value) ? (
            <>
              <path
                d="M52 142h147M68 142v-35h28v35m18 0V83h28v59m18 0V57h28v85"
                fill="var(--bg)"
              />
              <path
                d="m58 85 54-28 43-8 33-25m-19 0h19v18"
                stroke="var(--brand-teal)"
              />
              <circle cx="202" cy="132" r="23" fill="var(--bg)" />
              <path
                d="M194 122h17m-17 7h17m-17-7q16 1 3 9l10 12"
                stroke="var(--brand-teal)"
              />
            </>
          ) : /science|tech/.test(value) ? (
            <>
              <circle
                cx="105"
                cy="86"
                r="7"
                fill="var(--brand-teal)"
                stroke="var(--brand-teal)"
              />
              <ellipse cx="105" cy="86" rx="53" ry="20" />
              <ellipse
                cx="105"
                cy="86"
                rx="53"
                ry="20"
                transform="rotate(60 105 86)"
              />
              <ellipse
                cx="105"
                cy="86"
                rx="53"
                ry="20"
                transform="rotate(120 105 86)"
              />
              <path
                d="M165 77h27m-22 0v38l-17 33q-4 10 9 10h36q13 0 9-10l-20-33V77"
                fill="var(--bg)"
              />
              <path d="M162 136h36m-29 10h8m9 0h5" stroke="var(--brand-teal)" />
            </>
          ) : /environment|ecolog/.test(value) ? (
            <>
              <path
                d="M124 139q-66-18-42-70 33-13 55 26m-13 44q77-4 67-84-58 0-67 84Z"
                fill="var(--bg)"
              />
              <path
                d="m130 154-22-64m19 57 40-64m-7 15 17 3m-24 10-3-17"
                stroke="var(--brand-teal)"
              />
              <path d="M74 164h114" />
            </>
          ) : /polity|governance|law/.test(value) ? (
            <>
              <path
                d="m55 79 77-36 77 36ZM63 87h138M64 145h136M55 156h154"
                fill="var(--bg)"
              />
              <path d="M73 91v49m11-49v49m30-49v49m11-49v49m30-49v49m11-49v49m24-49v49" />
              <circle cx="132" cy="66" r="7" stroke="var(--brand-teal)" />
            </>
          ) : (
            <>
              <circle cx="130" cy="94" r="56" fill="var(--bg)" />
              <ellipse cx="130" cy="94" rx="25" ry="56" />
              <path
                d="M74 94h112M85 63h90M85 125h90"
                stroke="var(--brand-teal)"
              />
            </>
          )}
        </g>
        <g stroke="var(--brand-teal)" strokeWidth="2" strokeLinecap="round">
          <path d="M34 64h10m-5-5v10M212 89h12m-6-6v12" />
          <circle cx="211" cy="36" r="3" />
        </g>
      </svg>
      <span>Subject illustration</span>
    </div>
  );
}
