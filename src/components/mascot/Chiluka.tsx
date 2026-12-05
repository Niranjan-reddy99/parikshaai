import './chiluka.css';

export type ChilukaMood = 'idle' | 'wave' | 'cheer' | 'think' | 'sad';

/**
 * Chiluka, ParikshaGPT's parrot mascot (an original drawing). It blinks and
 * bobs on its own; the mood changes its eyes and adds a wave, jump or droop.
 */
export function Chiluka({ mood = 'idle', size = 72, className = '' }: { mood?: ChilukaMood; size?: number; className?: string }) {
  const happy = mood === 'cheer' || mood === 'wave';
  const sad = mood === 'sad';
  return (
    <span className={`ck ck-${mood} ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <ellipse className="ck-shadow" cx="50" cy="96" rx="22" ry="3.5" />
        <g className="ck-bird">
          {/* tail */}
          <path d="M58 78 Q72 92 66 99 Q60 92 52 84Z" fill="#0ea5e9" />
          <path d="M52 80 Q60 96 52 100 Q48 92 46 84Z" fill="#2563eb" />
          {/* left wing (behind) */}
          <path className="ck-wing-l" d="M28 56 Q16 68 24 84 Q32 78 36 66Z" fill="#15803d" />
          {/* body */}
          <ellipse cx="50" cy="66" rx="24" ry="25" fill="#22c55e" />
          <ellipse cx="50" cy="72" rx="14" ry="16" fill="#bbf7d0" />
          {/* right wing (waves) */}
          <g className="ck-wing-r">
            <path d="M72 56 Q86 66 78 84 Q68 78 64 66Z" fill="#16a34a" />
            <path d="M74 64 Q80 70 77 78" stroke="#15803d" strokeWidth="2" fill="none" strokeLinecap="round" />
          </g>
          {/* feet */}
          <path d="M42 89 l-3 5 M42 89 l1 5 M58 89 l-1 5 M58 89 l3 5" stroke="#f97316" strokeWidth="3" strokeLinecap="round" />
          {/* head */}
          <g className="ck-head">
            <path d="M44 14 Q48 2 54 12 Q58 4 60 15Z" fill="#16a34a" />
            <circle cx="50" cy="34" r="22" fill="#22c55e" />
            {/* cheeks */}
            <circle cx="34" cy="42" r="4.5" fill="#fda4af" opacity="0.9" />
            <circle cx="66" cy="42" r="4.5" fill="#fda4af" opacity="0.9" />
            {/* eyes */}
            <g className="ck-eyes">
              {happy ? (
                <>
                  <path d="M36 33 Q41 26 46 33" stroke="#0f172a" strokeWidth="3.2" fill="none" strokeLinecap="round" />
                  <path d="M54 33 Q59 26 64 33" stroke="#0f172a" strokeWidth="3.2" fill="none" strokeLinecap="round" />
                </>
              ) : (
                <>
                  <circle cx="41" cy="32" r="7" fill="#fff" />
                  <circle cx="59" cy="32" r="7" fill="#fff" />
                  <circle className="ck-pupil" cx={mood === 'think' ? 43 : 41} cy={sad ? 34.5 : mood === 'think' ? 29.5 : 32.5} r="3.8" fill="#0f172a" />
                  <circle className="ck-pupil" cx={mood === 'think' ? 61 : 59} cy={sad ? 34.5 : mood === 'think' ? 29.5 : 32.5} r="3.8" fill="#0f172a" />
                  <circle cx={mood === 'think' ? 44.5 : 42.5} cy={sad ? 33 : mood === 'think' ? 28 : 31} r="1.3" fill="#fff" />
                  <circle cx={mood === 'think' ? 62.5 : 60.5} cy={sad ? 33 : mood === 'think' ? 28 : 31} r="1.3" fill="#fff" />
                  {sad && (
                    <>
                      <path d="M34 24 L46 27" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
                      <path d="M66 24 L54 27" stroke="#15803d" strokeWidth="2.5" strokeLinecap="round" />
                    </>
                  )}
                </>
              )}
            </g>
            {/* beak */}
            <path d="M43 40 Q50 35 57 40 Q56 49 50 53 Q45 48 43 40Z" fill="#fb923c" />
            <path d="M46 47 Q50 52 54 47 Q52 51 50 52 Q48 51 46 47Z" fill="#c2410c" />
            {/* graduation cap */}
            <g className="ck-cap">
              <path d="M30 15 L50 7 L70 15 L50 23Z" fill="#1e293b" />
              <path d="M40 18 L40 23 Q50 28 60 23 L60 18 L50 22Z" fill="#334155" />
              <path className="ck-tassel" d="M66 14 Q70 20 69 27" stroke="#f59e0b" strokeWidth="2" fill="none" strokeLinecap="round" />
              <circle className="ck-tassel" cx="69" cy="28" r="2.4" fill="#f59e0b" />
            </g>
          </g>
        </g>
        {mood === 'cheer' && (
          <g className="ck-sparkles">
            <path d="M12 22 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z" fill="#facc15" />
            <path d="M86 18 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5Z" fill="#facc15" />
            <path d="M90 50 l1.2 3 3 1.2 -3 1.2 -1.2 3 -1.2 -3 -3 -1.2 3 -1.2Z" fill="#a78bfa" />
          </g>
        )}
      </svg>
    </span>
  );
}
