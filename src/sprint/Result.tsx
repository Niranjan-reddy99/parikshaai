import { useEffect, useRef } from 'react';
import { Avatar } from '../components/avatar/Avatar';
import type { Board, BoardRow } from './api';
import { emojiGrid, RANKS, rankFor } from './engine';
import { Confetti, gridTiles, useCountUp } from './fx';
import type { RunResult } from './types';

interface Me { name: string; photo: string | null }

interface ResultProps {
  result: RunResult;
  previousBest: number;
  board: Board | null;
  boardLoading: boolean;
  signedIn: boolean;
  me: Me | null;
  onShare: () => void;
  onSignIn: () => void;
  onPlayAgain: () => void;
  onHome: () => void;
}

/** How far the score has come from the current rank towards the next (0–1). */
export function rankProgress(score: number): number {
  let i = 0;
  while (i + 1 < RANKS.length && score >= RANKS[i + 1].min) i += 1;
  const next = RANKS[i + 1];
  if (!next) return 1;
  return Math.max(0, Math.min(1, (score - RANKS[i].min) / (next.min - RANKS[i].min)));
}

/** A cheer that fits the result. */
function headline(isDaily: boolean, accuracy: number, newBest: boolean, firstGame: boolean): string {
  if (newBest) return 'New personal best!';
  if (firstGame) return 'First game done!';
  if (accuracy >= 90) return 'Outstanding!';
  if (accuracy >= 75) return isDaily ? 'Great run today!' : 'Great run!';
  if (accuracy >= 50) return 'Good effort!';
  return 'Every miss is a lesson.';
}

export function Result({ result, previousBest, board, boardLoading, signedIn, me, onShare, onSignIn, onPlayAgain, onHome }: ResultProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const isDaily = result.mode === 'daily';
  const rank = rankFor(result.score);
  const newBest = !isDaily && result.score > previousBest && previousBest > 0;
  const firstGame = !isDaily && previousBest === 0;
  const misses = result.outcomes.filter((o) => !o.correct);
  const timedItems = result.outcomes.filter((o) => o.item.kind === 'typed');
  const choiceItems = result.outcomes.filter((o) => o.item.kind === 'choice');
  const avgChoice = choiceItems.length ? choiceItems.reduce((n, o) => n + o.ms, 0) / choiceItems.length / 1000 : 0;
  const shown = useCountUp(result.score);
  const celebrate = result.score > 0 && (isDaily || newBest || result.accuracy >= 80);
  const tiles = gridTiles(emojiGrid(result.outcomes));
  const progress = rankProgress(result.score);

  return (
    <main className="sp-result">
      {celebrate && <Confetti />}
      <section className="sp-card sp-result-card sp-rise" aria-labelledby="sp-result-title">
        <div className="sp-result-head">
          <span className="sp-result-face">
            {me ? (
              <Avatar src={me.photo} name={me.name} size={58} motion="cheer" ring="var(--brand)" />
            ) : (
              <span className="sp-result-medal" aria-hidden="true">{result.accuracy >= 75 ? '🏆' : '🎯'}</span>
            )}
          </span>
          <div>
            <p className="sp-eyebrow">{isDaily ? "Today's Challenge" : result.title}</p>
            <p className="sp-result-cheer">{headline(isDaily, result.accuracy, newBest, firstGame)}</p>
          </div>
        </div>

        <h1 id="sp-result-title" ref={headingRef} tabIndex={-1} className="sp-visually-hidden">Your result: {result.score} points</h1>
        <div className="sp-result-score">
          <strong aria-hidden="true">{shown}</strong>
          <div>
            {isDaily && board?.me && board.me.beat_percent !== null ? (
              <>
                <small>Better than</small>
                <em className="sp-pop-in">{board.me.beat_percent}% today</em>
              </>
            ) : (
              <>
                <small>points</small>
                <em>{result.accuracy}% accuracy</em>
              </>
            )}
          </div>
        </div>

        {isDaily ? (
          <div className="sp-rank">
            <span className="sp-badge sp-badge-shine">🏅 {rank.title}</span>
            <div className="sp-rank-bar" aria-hidden="true"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
            <span className="sp-rank-next">{rank.next ? `${rank.next.needed} more points to ${rank.next.title}` : 'Top rank. Legendary!'}</span>
          </div>
        ) : newBest ? (
          <span className="sp-badge sp-badge-new sp-badge-shine">🏆 New best! Previous {previousBest}</span>
        ) : firstGame ? (
          <span className="sp-badge sp-badge-new sp-badge-shine">🎯 First score saved. Beat it next time.</span>
        ) : (
          <span className="sp-badge">Your best: {Math.max(previousBest, result.score)}</span>
        )}

        {tiles.length > 0 && (
          <div className="sp-grid-emoji" aria-label={`${result.choiceCorrect} of ${result.choiceTotal} right`}>
            {tiles.map((t, i) => <span key={i} style={{ animationDelay: `${450 + i * 90}ms` }}>{t}</span>)}
          </div>
        )}

        <div className="sp-stats">
          {timedItems.length > 0 && <div className="sp-stat" style={{ animationDelay: '300ms' }}><b>{result.mathsCorrect}</b><span>maths right</span></div>}
          {choiceItems.length > 0 && <div className="sp-stat" style={{ animationDelay: '360ms' }}><b>{result.choiceCorrect}/{result.choiceTotal}</b><span>questions right</span></div>}
          <div className="sp-stat" style={{ animationDelay: '420ms' }}><b>{result.accuracy}%</b><span>accuracy</span></div>
          {choiceItems.length > 0 && <div className="sp-stat" style={{ animationDelay: '480ms' }}><b>{avgChoice.toFixed(1)}s</b><span>avg per question</span></div>}
        </div>
      </section>

      <div className="sp-stack sp-rise" style={{ animationDelay: '120ms' }}>
        <button type="button" className="sp-btn sp-btn-wa" onClick={onShare}>Share your score</button>
        {isDaily && !signedIn && (
          <button type="button" className="sp-btn sp-btn-outline" onClick={onSignIn}>Sign in to put your name on the leaderboard</button>
        )}
        {!isDaily && <button type="button" className="sp-btn sp-btn-brand" onClick={onPlayAgain}>↻ Play again</button>}
      </div>

      {isDaily && <BoardCard board={board} loading={boardLoading} signedIn={signedIn} me={me} />}

      {misses.length > 0 && (
        <section className="sp-card sp-rise" style={{ marginTop: 12, animationDelay: '200ms' }} aria-labelledby="sp-misses">
          <p className="sp-eyebrow" id="sp-misses">🧠 Remember these · they come back in Recall</p>
          {misses.slice(0, 12).map((o, i) => (
            <div key={`${o.item.id}-${i}`} className="sp-miss">
              <div className="sp-miss-q">
                {o.item.kind === 'typed' ? o.item.prompt : o.item.display ? `${o.item.prompt} ${o.item.display}` : o.item.prompt}
              </div>
              <div className="sp-miss-a">
                Answer: <b>{o.item.kind === 'typed' ? o.item.answer : o.item.options[o.item.answerIndex]}</b>
                {o.item.kind === 'typed' && o.skipped ? ' · skipped' : ''}
              </div>
              {o.item.kind === 'choice' && o.item.explain && <div className="sp-miss-note">{o.item.explain}</div>}
            </div>
          ))}
        </section>
      )}

      <div className="sp-stack" style={{ marginTop: 12 }}>
        <a className="sp-btn sp-btn-ghost" href="/">Next: Today's 10 real exam questions →</a>
        <button type="button" className="sp-btn sp-btn-ghost" onClick={onHome}>Back to Sprint home</button>
      </div>
    </main>
  );
}

export function BoardCard({ board, loading, signedIn, me }: { board: Board | null; loading: boolean; signedIn: boolean; me: Me | null }) {
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <section className="sp-card sp-board sp-rise" style={{ marginTop: 12, animationDelay: '160ms' }} aria-labelledby="sp-board-title">
      <div className="sp-section-head" style={{ margin: '0 0 6px' }}>
        <h2 id="sp-board-title"><span className="sp-section-icon" aria-hidden="true">🏆</span>Today's leaderboard</h2>
        {board && <span>{board.players.toLocaleString('en-IN')} played</span>}
      </div>
      {loading && !board ? (
        <div aria-label="Loading">
          {[0, 1, 2].map((i) => <div key={i} className="sp-board-row sp-skeleton-row" aria-hidden="true"><i /><i /><i /></div>)}
        </div>
      ) : !board ? (
        <p className="sp-board-empty">The leaderboard couldn't load right now. Your score is saved on this device.</p>
      ) : (
        <>
          {board.top.length === 0 && !board.me && <p className="sp-board-empty">No names on the board yet today. Sign in and be the first.</p>}
          {boardRows(board, signedIn).map((row, i) => (
            row === 'gap' ? (
              <div key={`gap-${i}`} className="sp-board-row sp-board-gap" aria-hidden="true"><span className="sp-board-rank">⋯</span></div>
            ) : (
              <div
                key={`${row.rank}-${row.name}-${i}`}
                className={`sp-board-row${row.is_me ? ' is-me' : ''}${row.rank <= 3 ? ` is-top is-top-${row.rank}` : ''}`}
                style={{ animationDelay: `${120 + i * 45}ms` }}
              >
                <span className="sp-board-rank">{row.rank <= 3 ? <span className="sp-board-medal">{medals[row.rank - 1]}</span> : row.rank}</span>
                <Avatar
                  src={row.is_me && me ? me.photo : null}
                  avatarId={row.is_me ? null : row.avatar}
                  name={row.is_me ? (me?.name ?? 'Guest') : row.name}
                  size={30}
                  motion={row.is_me ? 'idle' : 'none'}
                  ring={row.is_me ? 'var(--brand)' : undefined}
                />
                <span className="sp-board-name">{row.name}</span>
                <span className="sp-board-score">{row.score}</span>
              </div>
            )
          ))}
        </>
      )}
    </section>
  );
}

/**
 * The rows to show: the named top list, with the caller placed where their score
 * belongs (a guest's score is not on the named list, so it is slotted in by score;
 * a score below the list goes after a gap).
 */
export function boardRows(board: Board, signedIn: boolean): (BoardRow | 'gap')[] {
  const rows: (BoardRow | 'gap')[] = board.top.map((r) => (r.is_me ? { ...r, name: `${r.name} (you)` } : r));
  const me = board.me;
  if (!me || board.top.some((r) => r.is_me)) return rows;
  const mine: BoardRow = { rank: me.board_rank, name: signedIn ? 'You' : 'You (guest)', score: me.score, is_me: true };
  const at = board.top.findIndex((r) => r.score < me.score);
  if (at >= 0) {
    // Everyone listed below the caller moves down one place on this view.
    const below = rows.slice(at).map((r) => (r === 'gap' ? r : { ...r, rank: r.rank + 1 }));
    return [...rows.slice(0, at), mine, ...below];
  }
  const last = board.top[board.top.length - 1];
  if (last && me.board_rank > last.rank + 1) rows.push('gap');
  rows.push(mine);
  return rows;
}
