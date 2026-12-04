import { ArrowRight } from 'lucide-react';
import { phCapture } from '../../lib/posthog';
import { SPRINT_URL } from './SprintCard';
import './landing-sprint.css';

const MODES = [
  { icon: '🧮', label: 'Maths' },
  { icon: '🧩', label: 'Reasoning' },
  { icon: '🌏', label: 'GK' },
];

const OPTIONS = ['300', '360', '340', '420'];
const CORRECT = 1;

/**
 * Landing-page invitation to ParikshaGPT Sprint. Sprint needs no sign-in, so this
 * is the easiest thing a first-time visitor can try. The link is a plain <a> so
 * search engines can follow it to /sprint.
 */
export function LandingSprint() {
  const track = () => phCapture('sprint_card_clicked', { placement: 'landing', played: false });

  return (
    <section className="lsp-section" id="sprint" aria-labelledby="lsp-title">
      <div className="lsp-inner">
        <div className="lsp-card">
          <div className="lsp-copy">
            <span className="lsp-badge"><span className="lsp-badge-dot" aria-hidden="true" />New · Free game</span>
            <h2 id="lsp-title" className="lsp-title">Warm up your brain in 3&nbsp;minutes.</h2>
            <p className="lsp-text">
              ParikshaGPT Sprint is quick maths, reasoning puzzles and GK. Today&rsquo;s challenge is the same
              for every aspirant, so you can see where you stand on the daily leaderboard.
            </p>
            <ul className="lsp-modes" aria-label="Sprint has">
              {MODES.map(mode => (
                <li key={mode.label}><span aria-hidden="true">{mode.icon}</span>{mode.label}</li>
              ))}
            </ul>
            <div className="lsp-actions">
              <a className="lsp-cta" href={SPRINT_URL} onClick={track}>
                Play today&rsquo;s Sprint <ArrowRight size={17} strokeWidth={2.4} />
              </a>
              <span className="lsp-note">No sign-in needed · Works on any phone</span>
            </div>
          </div>

          <div className="lsp-visual" aria-hidden="true">
            <div className="lsp-phone">
              <div className="lsp-phone-top">
                <span className="lsp-chip">⚡ Daily Sprint</span>
                <span className="lsp-count">Q 4/10</span>
              </div>
              <div className="lsp-timer"><i /></div>
              <div className="lsp-question">
                <small>Quick maths</small>
                <strong>24 × 15 = ?</strong>
              </div>
              <div className="lsp-options">
                {OPTIONS.map((opt, i) => (
                  <span key={opt} className={i === CORRECT ? 'is-correct' : undefined}>
                    {opt}
                    {i === CORRECT && <em className="lsp-plus">+10</em>}
                  </span>
                ))}
              </div>
              <div className="lsp-score">
                <span><b>Score</b> 85</span>
                <span className="lsp-streak">🔥 4 in a row</span>
              </div>
            </div>
            <div className="lsp-float lsp-float-rank">🏆 <b>Today&rsquo;s leaderboard</b></div>
            <div className="lsp-float lsp-float-share">Share on WhatsApp</div>
          </div>
        </div>
      </div>
    </section>
  );
}
