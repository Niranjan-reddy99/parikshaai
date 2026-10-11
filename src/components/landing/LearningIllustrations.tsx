import { useId, useRef } from 'react';
import { motion, useInView } from 'motion/react';

/** Original vector artwork, with no external image or avatar services. */
export function AspirantAvatar({ variant = 0 }: { variant?: number }) {
  const female = variant % 2 === 1;
  return (
    <svg viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="39" fill={variant === 2 ? '#e8e5ff' : female ? '#ffead6' : '#d5f5ef'} />
      <g stroke="#19343b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {female && <path d="M22 48V28C22 6 59 7 59 30v24" fill="#19343b" />}
        <path d="M12 80c0-22 12-30 28-30s28 8 28 30" fill={female ? '#b4ade8' : '#5ed6c3'} />
        <path d="M34 46v12q6 7 12 0V46" fill="#e9b78e" />
        <path d="M24 30c0-21 33-21 33 0v10c0 12-8 19-16 19s-17-8-17-19Z" fill="#f4c9a4" />
        <path d={female ? 'M23 32q18-2 25-15 3 14 10 16v-9C57 4 20 9 23 32Z' : 'M23 33q5-14 14-12 13 6 20 1c3-16-29-24-35-7q-4 9 1 18Z'} fill="#19343b" />
        <path className="la-avatar-eyes" d="M32 35v2m17-2v2" />
        <path d="M39 38l-2 6h4m-5 5q5 4 10-1" />
        {variant === 2 && <><rect x="27" y="31" width="12" height="10" rx="4" /><rect x="43" y="31" width="12" height="10" rx="4" /><path d="M39 35h4" /></>}
      </g>
    </svg>
  );
}

export function StudyScene({ chapter }: { chapter: number }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className="la-study-scene" viewBox="0 0 620 460" fill="none" role="img" aria-label="Illustration of an aspirant learning at a desk with books, a laptop, and a study companion">
      <defs>
        <pattern id={`${id}-dots`} width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="currentColor" opacity=".12" /></pattern>
      </defs>
      <ellipse cx="316" cy="428" rx="248" ry="15" fill="currentColor" opacity=".06" />
      <path d="M98 321C36 226 128 59 264 63c118-69 280 14 283 131 47 121-45 200-164 197C247 434 151 406 98 321Z" fill="var(--la-wash)" />
      <path d="M103 143h415v200H103Z" fill={`url(#${id}-dots)`} />
      <g stroke="var(--la-ink)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        {/* A wall calendar and pencil strokes anchor the scene. */}
        <g className="la-calendar"><rect x="349" y="104" width="80" height="81" rx="7" fill="var(--lp-card-bg)" /><path d="M350 124h78m-58-28v17m38-17v17" /><path d="M364 138h10m9 0h10m9 0h10m-48 15h10m9 0h10m9 0h10" opacity=".3" /><path className="la-drawn-check" d="m381 166 6 6 16-14" stroke="var(--lp-accent)" strokeWidth="3" /></g>
        {/* The learner: hand-drawn profile, hair, sweater and writing arm. */}
        <g className="la-learner">
          <path d="M153 290c-8-50 18-87 53-86 38 1 59 34 57 88l-36 48-60-9Z" fill="var(--lp-accent)" />
          <path d="M187 204v-27h30v27q-15 18-30 0" fill="#e4ae88" />
          <path d="M173 146c-3-42 55-44 59-9l-1 28c-1 19-13 31-27 30-18-1-32-21-31-49Z" fill="#f0c4a0" />
          <path d="M171 154q13-7 12-26 21 11 48 6 6-32-23-34-24-8-37 14-7 18 0 40Z" fill="#223e45" />
          <path className="la-avatar-eyes" d="M194 149v3m25-3v3" /><path d="m206 155-3 9h5m-10 9q9 5 15-2" />
          <path d="M166 246c-3 27 0 51 19 52l75-13-4-16-65 6 3-20" fill="var(--lp-accent)" />
          <path d="m255 269 17-3q12 0 17 9l-13 7-17 3" fill="#f0c4a0" /><path className="la-writing-pencil" d="m276 267 19-30 4 3-18 31" fill="#fbbf24" />
          <path d="M181 329l-11 77h28l27-72m-2 5 36 56h28l-29-85" fill="#253b49" />
          <path d="M167 406h32v13h-51q0-11 19-13Zm91-11h28l22 22h-56Z" fill="var(--lp-card-bg)" />
        </g>
        {/* Laptop, desk, notebook and chair. */}
        <path d="M148 280v53q0 14 18 14h58m-58 0v65" /><path d="M244 288h273v12H244Zm17 12-15 113m247-113 15 113" fill="var(--lp-card-bg)" />
        <path d="m335 216 99 1-22 69h-99Z" fill="var(--lp-card-bg)" /><path d="M311 286h104v4H311Z" fill="var(--la-ink)" /><circle cx="372" cy="248" r="9" fill="var(--la-wash)" stroke="var(--lp-accent)" /><path d="m368 248 3 3 6-7" stroke="var(--lp-accent)" />
        <path d="m267 287 19-10 37 7-16 8Z" fill="var(--lp-card-bg)" /><path d="m287 277 21 6" opacity=".35" />
        {/* Plant and books add an aspirant's everyday details. */}
        <g className="la-plant"><path d="M473 239q-28-35-32-10 1 20 32 20m0-9q6-41 24-28 10 13-24 37m0 12v-39" fill="var(--lp-accent)" /><path d="m454 257 6 31h26l7-31Z" fill="#f2bd85" /></g>
        <g className="la-books"><rect x="400" y="347" width="93" height="18" rx="3" fill="var(--lp-accent)" /><rect x="414" y="327" width="87" height="18" rx="3" fill="var(--lp-card-bg)" /><path d="M422 334h70m-85 20h79" opacity=".35" /><path d="m395 306 92-7 2 22-92 6Z" fill="#ddd7fa" /></g>
        {/* Original study companion and dotted flight path. */}
        <g className="la-companion"><path d="M475 131q-25-18-35 2-5 25 19 29l32-2q19-8 10-24-8-13-26-5Z" fill="var(--lp-card-bg)" /><path className="la-avatar-eyes" d="M459 141v4m23-4v4" /><path d="M466 150q6 4 10-1m-15-24-4-12m30 16 8-11" stroke="var(--lp-accent)" /></g>
        <path className="la-flight-path" d="M512 151q61 36 7 79" stroke="var(--lp-accent)" strokeDasharray="3 7" />
        <path className="la-sparkle la-sparkle-one" d="m111 157 5 11 12 2-9 9 1 12-10-6-11 5 3-12-8-10 12-1Z" stroke="var(--lp-accent)" />
        <path className="la-sparkle la-sparkle-two" d="M280 88v21m-10-10h21M540 311v16m-8-8h16" stroke="var(--lp-accent)" />
        <path className="la-drawn-arrow" d="M310 147q-17-34-46-18m14-5-16 5 11 10" stroke="var(--lp-accent)" />
      </g>
      <motion.g key={chapter} initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: .4 }} style={{ transformOrigin: '310px 200px' }} stroke="var(--lp-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {chapter === 0 ? <><path d="M273 179q16-6 32 0v40q-16-6-32 0Zm32 0q16-6 32 0v40q-16-6-32 0Z" fill="var(--lp-card-bg)"/><path d="M281 189h15m-15 9h15m17-9h15m-15 9h15" opacity=".5"/></> : chapter === 1 ? <><path d="M287 194a18 18 0 1 1 34 0l-8 12h-18Z" fill="var(--lp-card-bg)"/><path d="M296 212h17m-15 5h13M306 206v-17m-10-1 10 6 8-6M277 180l-8-4m64 4 8-4m-36-24v9"/></> : <><circle cx="306" cy="195" r="25" fill="var(--lp-card-bg)"/><circle cx="306" cy="195" r="15"/><circle cx="306" cy="195" r="5"/><path d="m306 195 32-30m-12 11 1-13 14-2-2 13Z"/></>}
      </motion.g>
      <g className="la-scene-label" fill="var(--la-ink)" fontFamily="inherit" fontSize="12"><text x="354" y="97">one step, every day</text><text x="427" y="386">{['Make a start.', 'Find your why.', 'Build your confidence.'][chapter]}</text></g>
    </svg>
  );
}

/** Small study scenes tie the artwork directly to each feature. */
export function FeatureSketch({ kind }: { kind: number }) {
  return (
    <svg className="la-feature-sketch" viewBox="0 0 320 146" fill="none" aria-hidden="true">
      <g stroke="var(--la-ink)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {kind === 0 ? <>
          <rect x="77" y="22" width="150" height="112" rx="8" fill="var(--lp-card-bg)" transform="rotate(-5 77 22)" />
          <rect x="91" y="12" width="150" height="122" rx="8" fill="var(--lp-card-bg)" />
          <path d="M106 42h118" opacity=".18" />
          <path d="M109 59h66m-66 10h93m-93 22h51m-51 10h73" opacity=".4" />
          <rect x="192" y="79" width="64" height="38" rx="7" fill="var(--la-wash)" stroke="var(--lp-accent)" transform="rotate(-8 192 79)" />
          <path className="la-drawn-check" d="m213 95 6 6 13-15" stroke="var(--lp-accent)" strokeWidth="2.8" />
          <path d="M155 11v-2q0-12 9-12t9 12v17q0 6-5 6t-5-6V8" transform="translate(62 8)" />
          <path d="m60 81-10 9m13-24-12-3m211-26 9-8" stroke="var(--lp-accent)" />
          <text x="108" y="32" stroke="none" fill="var(--la-ink)" fontSize="10" fontWeight="700">OFFICIAL PYQ</text>
        </> : kind === 1 ? <>
          <rect x="57" y="16" width="174" height="116" rx="8" fill="var(--lp-card-bg)" transform="rotate(-3 57 16)" />
          <text x="74" y="36" stroke="none" fill="var(--la-ink)" fontSize="10" fontWeight="700">READ. REASON. REMEMBER.</text>
          <path d="M75 51h124m-124 10h75" opacity=".35" />
          <path d="M154 61h46" stroke="var(--lp-accent)" strokeWidth="5" opacity=".35" />
          <rect x="73" y="76" width="136" height="21" rx="5" fill="var(--la-wash)" stroke="var(--lp-accent)" />
          <path className="la-drawn-check" d="m81 85 4 4 7-9" stroke="var(--lp-accent)" strokeWidth="2" />
          <path d="M101 86h83m-110 27h94" opacity=".35" />
          <path d="M200 60q36-34 63-11m-9-4 11 5-12 5" stroke="var(--lp-accent)" />
          <text x="237" y="75" stroke="none" fill="var(--lp-accent)" fontSize="12" fontStyle="italic">aha!</text>
          <path d="m249 112 25-34 8 6-25 34-11 5Z" fill="var(--la-wash)" /><path d="m249 112 8 6" />
        </> : <>
          <rect x="75" y="14" width="174" height="119" rx="9" fill="var(--lp-card-bg)" />
          <path d="M90 14v119" opacity=".25" />
          <text x="104" y="36" stroke="none" fill="var(--la-ink)" fontSize="10" fontWeight="700">YOUR NEXT SMALL WIN</text>
          <rect x="105" y="49" width="13" height="13" rx="3" fill="var(--la-wash)" stroke="var(--lp-accent)" />
          <path className="la-drawn-check" d="m108 55 3 3 5-6" stroke="var(--lp-accent)" /><path d="M128 55h87" opacity=".4" />
          <rect x="105" y="75" width="13" height="13" rx="3" /><path d="M128 81h67" opacity=".4" />
          <rect x="105" y="101" width="13" height="13" rx="3" /><path d="M128 107h80" opacity=".4" />
          <path d="m263 30 4 9 10 1-8 7 3 10-9-5-9 5 2-10-8-7 11-1Z" fill="var(--la-wash)" stroke="var(--lp-accent)" />
          <path d="m50 86 4 10m-12-5 13-1M65 42h13m-7-6v12" stroke="var(--lp-accent)" />
        </>}
      </g>
    </svg>
  );
}
