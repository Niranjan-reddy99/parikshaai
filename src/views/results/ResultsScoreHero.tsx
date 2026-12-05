import { CheckCircle2, Clock3, MinusCircle, Target, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import { Chiluka, type ChilukaMood } from '../../components/mascot/Chiluka';
import { displayPaperName } from '../../components/papers/paperUtils';
import { formatTime } from '../../lib/utils';
import '../../styles/play/results.css';

interface ResultsScoreHeroProps {
  correct: number;
  wrong: number;
  skipped: number;
  accuracy: number;
  totalQuestions: number;
  scorePct: number;
  timeTaken: number;
  examName: string;
  year: number;
  /** Subject with the lowest accuracy (at least two questions), if any. */
  focusSubject?: string | null;
}

function band(scorePct: number, attempted: number): { title: string; note: string; mood: ChilukaMood; tone: string } {
  if (attempted === 0) return { title: 'No answers this time', note: 'Try the paper again and answer what you can.', mood: 'think', tone: 'low' };
  if (scorePct >= 75) return { title: 'Excellent work!', note: 'You are scoring like a topper on this paper.', mood: 'cheer', tone: 'high' };
  if (scorePct >= 55) return { title: 'Good work!', note: 'A little more practice and you are there.', mood: 'cheer', tone: 'good' };
  if (scorePct >= 35) return { title: 'Getting there', note: 'Review the wrong answers below — that is where marks come from.', mood: 'think', tone: 'mid' };
  return { title: 'Keep going', note: 'Every attempt shows you what to study next.', mood: 'think', tone: 'low' };
}

const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ResultsScoreHero({
  correct,
  wrong,
  skipped,
  accuracy,
  totalQuestions,
  scorePct,
  timeTaken,
  examName,
  year,
  focusSubject,
}: ResultsScoreHeroProps) {
  const verdict = band(scorePct, correct + wrong);
  const name = examName && !examName.includes('::') ? displayPaperName(examName) : 'Exam';
  const stats = [
    { label: 'Correct', value: String(correct), Icon: CheckCircle2, tone: 'green' },
    { label: 'Wrong', value: String(wrong), Icon: XCircle, tone: 'coral' },
    { label: 'Skipped', value: String(skipped), Icon: MinusCircle, tone: 'grey' },
    { label: 'Accuracy', value: `${accuracy}%`, Icon: Target, tone: 'sky' },
    { label: 'Time', value: formatTime(Math.max(0, timeTaken)), Icon: Clock3, tone: 'violet' },
  ];

  return (
    <section className="rs-hero ph-rise" data-tone={verdict.tone} aria-label="Your score">
      <div className="rs-hero-top">
        <div className="rs-ring" role="img" aria-label={`${correct} of ${totalQuestions} correct, ${scorePct} percent`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r={RADIUS} className="rs-ring-track" />
            {scorePct > 0 && <motion.circle
              cx="60"
              cy="60"
              r={RADIUS}
              className="rs-ring-fill"
              strokeDasharray={CIRCUMFERENCE}
              initial={{ strokeDashoffset: CIRCUMFERENCE }}
              animate={{ strokeDashoffset: CIRCUMFERENCE * (1 - Math.min(100, Math.max(0, scorePct)) / 100) }}
              transition={{ duration: 1.1, ease: 'easeOut', delay: 0.15 }}
            />}
          </svg>
          <div className="rs-ring-copy">
            <b>{correct}<small>/{totalQuestions}</small></b>
            <span>{scorePct}% score</span>
          </div>
        </div>

        <div className="rs-hero-copy">
          <small>{name}{year > 0 ? ` · ${year}` : ''}</small>
          <h1>{verdict.title}</h1>
          <p>{verdict.note}</p>
          {focusSubject && (
            <p className="rs-focus"><Target size={14} aria-hidden="true" /><span>Work on <b>{focusSubject}</b> next</span></p>
          )}
        </div>
        <Chiluka mood={verdict.mood} size={92} className="rs-mascot" />
      </div>

      <ul className="rs-stats">
        {stats.map(({ label, value, Icon, tone }) => (
          <li key={label} data-tone={tone}>
            <span aria-hidden="true"><Icon size={16} /></span>
            <b>{value}</b>
            <small>{label}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
