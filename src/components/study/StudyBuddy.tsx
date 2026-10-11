import './study-buddy.css';

export type BuddyMood = 'hello' | 'thinking' | 'encourage' | 'celebrate';

/** An original notebook character. Its expression follows the learner's action. */
export function StudyBuddy({ mood = 'hello' }: { mood?: BuddyMood }) {
  return <svg className="study-buddy" data-mood={mood} viewBox="0 0 280 245" fill="none" role="img" aria-label={`Notebook study companion: ${mood}`}>
    <ellipse cx="143" cy="225" rx="79" ry="7" fill="currentColor" opacity=".07"/>
    <g className="buddy-body" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <path d="m107 190-9 27-15 2m83-29 13 26 17 2"/>
      <path className="buddy-left-arm" d="M77 133q-32 2-41-24m0 0-9-2m9 2-1-11"/>
      <g className="buddy-wave"><path d="M206 136q26-4 32-31l-1-19m1 19 10-10m-10 10-9-11"/></g>
      <path d="M83 53q-5-13 8-16l103 7q14 1 14 14l-6 130q-1 14-15 13l-103-6q-14-1-13-16Z" fill="var(--buddy-accent)"/>
      <path d="m94 39 97 7q11 1 10 14l-5 124q0 10-11 9l-97-5q-10-1-10-11l6-126q0-12 10-12Z" fill="var(--buddy-paper)"/>
      <path d="m171 45-2 29 9-5 8 6 2-30" fill="var(--buddy-accent)"/>
      {[63,88,113,138,163].map(y=><path key={y} d={`M88 ${y}q-21-7-20 3t20 7`}/>)}
      <path d="m109 66 36 2m-37 10 23 1m-24 89 46 3m-47 7 62 4" opacity=".18"/>
      <g className="buddy-face">
        {mood === 'celebrate' ? <path d="m111 113 5-6 5 6m37 3 5-6 5 6m-40 11q13 23 27 1Z"/> : <><path className="buddy-eyes" d="m118 111-.3 5m43-2-.3 5"/>{mood === 'thinking' ? <path d="m138 137 8 1m-34-37 12-2m32 2 12 5"/> : <path d={mood === 'encourage' ? 'M131 137q10 7 20 0m-42-32 12-3m37 4 12 1' : 'M131 135q11 13 23 1'}/>}</>}
        <path d="m102 130 6 1m63 4 6 1" stroke="var(--buddy-accent)" strokeWidth="5"/>
      </g>
    </g>
    {mood === 'celebrate' && <g className="buddy-cheer" stroke="var(--buddy-accent)" strokeWidth="3" strokeLinecap="round"><path d="m48 52-6-8m180 12 8-7M145 20v-9m86 155 9 3m-186-7-9 3"/><path d="m55 28 2 7 7 2-7 3-2 7-3-7-7-3 7-2Z"/></g>}
  </svg>;
}
