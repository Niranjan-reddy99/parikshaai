import './study-buddy.css';

export type BuddyMood = 'hello' | 'thinking' | 'encourage' | 'celebrate';
const members = ['Curious', 'Comeback', 'Focused'];

/** Original aspirant characters for the illustrated club; these aren't user profiles. */
export function StudyBuddy({ mood = 'hello', variant = 0 }: { mood?: BuddyMood; variant?: number }) {
  const female = variant === 1;
  return <svg className="study-buddy" data-mood={mood} viewBox="0 0 280 245" fill="none" role="img" aria-label={`Study club companion: ${mood}`}>
    <path d="M51 139C22 51 87 16 151 29c102-32 127 97 78 165-50 67-158 35-178-55Z" fill="var(--buddy-wash)"/>
    <g stroke="var(--buddy-accent)" strokeWidth="2" strokeLinecap="round"><path d="m39 48 4 10 10 3-10 4-4 10-4-10-10-4 10-3ZM227 42l6-8m3 22 12-1M34 180l-11 6"/><path d="M214 207q20 17 33-2t-12-16q-16 8 3 21"/></g>
    <g className="buddy-body" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {female && <path d="M93 121V73c0-55 90-51 92 1v56" fill="currentColor"/>}
      <path d="M65 223c1-55 25-78 74-78 48 0 70 26 74 78Z" fill="var(--buddy-accent)"/>
      <path d="m94 171-8 49m91-49 8 49" opacity=".5"/>
      <path d="M123 136v18q17 21 33 0v-18" fill="#e9b78e"/>
      <path d="M100 80c0-51 80-51 80 0v30c0 29-19 44-40 44s-40-18-40-44Z" fill="#f4c9a4"/>
      <path d={female ? 'M100 86q25-4 44-35 8 27 35 31V68c-1-41-77-38-79 5Z' : variant === 2 ? 'M99 87q2-24 22-28 25 19 60 7 1-43-48-34-40-6-34 55Z' : 'M99 86q16-4 22-25 21 15 59 10 10-35-25-35-38-18-58 19-4 16 2 31Z'} fill="currentColor"/>
      <g className="buddy-face">
        {mood==='celebrate' ? <path d="m115 100 6-6 6 6m27 0 6-6 6 6m-39 22q13 21 27 0Z"/> : <><path className="buddy-eyes" d="M121 100v4m39-4v4"/><path d={mood==='thinking' ? 'M133 126h13m-33-35 14-3m27 1 13 5' : mood==='encourage' ? 'M129 126q13 9 24 0m-40-34 14-2m27 0 13 2' : 'M129 124q12 15 25 0'}/></>}
        <path d="m140 108-3 7h6"/>
        <path d="m109 116 4 1m53-1 4-1" stroke="var(--buddy-accent)" strokeWidth="4"/>
        {variant===2 && <><rect x="110" y="92" width="25" height="20" rx="7"/><rect x="148" y="92" width="25" height="20" rx="7"/><path d="M135 100h13"/></>}
      </g>
      <path className="buddy-left-arm" d="m76 181 8 29 53-10 3-16-40 4" fill="var(--buddy-accent)"/>
      <g className="buddy-wave"><path d="m193 180 21-34-12-8-20 24" fill="var(--buddy-accent)"/><path d="m202 138-8-17q-2-8 4-6l10 15-6-28q-1-8 5-6l9 26 1-29q1-7 6-3l2 31 10-22q4-6 7-1l-9 35q-3 17-19 18Z" fill="#f4c9a4"/></g>
      <g transform="rotate(-9 143 187)"><rect x="120" y="165" width="48" height="60" rx="5" fill="var(--buddy-paper)"/><path d="M130 166v59m10-43h18m-18 9h12"/><path d="m143 207 5 5 12-14" stroke="var(--buddy-accent)"/></g>
      <path d="M125 186q-12-1-11 8t14 6" fill="#f4c9a4"/>
    </g>
    {mood==='celebrate' && <g className="buddy-cheer" stroke="var(--buddy-accent)" strokeWidth="3" strokeLinecap="round"><path d="m44 92-12-5m184-63 8-9M141 17v-9m105 164 10 4m-213-12-9 8"/><circle cx="64" cy="23" r="4"/><path d="m244 73 8 6m-36 136 9-6"/></g>}
  </svg>;
}

export function ClubPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return <div className="club-picker" role="group" aria-label="Choose your study avatar">{members.map((name,index)=><button type="button" key={name} aria-label={`${name} avatar`} aria-pressed={value===index} onClick={()=>onChange(index)}><span aria-hidden="true"><StudyBuddy variant={index}/></span><small>{name}</small></button>)}</div>;
}

export function ClubSticker({ earned = false }: { earned?: boolean }) {
  return <div key={String(earned)} className={`club-sticker ${earned ? 'club-sticker-earned' : ''}`} aria-live="polite"><svg viewBox="0 0 50 50" aria-hidden="true"><path d="m25 3 6 8 10 1 1 10 6 8-8 6-3 10-10-2-9 5-5-9-10-4 4-10-1-10 10-3Z" fill="currentColor"/>{earned ? <path d="m15 25 7 7 14-17" stroke="var(--buddy-paper, var(--bg-canvas))" strokeWidth="3" fill="none"/> : <path d="m25 14 3 8 9 1-7 6 2 8-7-4-7 4 2-8-7-6 9-1Z" stroke="var(--buddy-paper, var(--bg-canvas))" strokeWidth="2" fill="none"/>}</svg><span>{earned ? 'SMALL WIN!' : 'PYQ CLUB'}<small>{earned ? 'you showed up. that counts.' : 'try · learn · repeat'}</small></span></div>;
}
