import { useEffect, useRef } from 'react';
import type { Board, BoardRow } from './api';
import { emojiGrid, rankFor } from './engine';
import type { RunResult } from './types';

interface ResultProps {
  result: RunResult;
  previousBest: number;
  board: Board | null;
  boardLoading: boolean;
  signedIn: boolean;
  onShare: () => void;
  onSignIn: () => void;
  onPlayAgain: () => void;
  onHome: () => void;
}

export function Result({ result, previousBest, board, boardLoading, signedIn, onShare, onSignIn, onPlayAgain, onHome }: ResultProps) {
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

  return (
    <main>
      <section className="sp-card" aria-labelledby="sp-result-title">
        <p className="sp-eyebrow">{isDaily ? "Today's Challenge" : result.title}</p>
        <h1 id="sp-result-title" ref={headingRef} tabIndex={-1} className="sp-visually-hidden">Your result: {result.score} points</h1>
        <div className="sp-result-score">
          <strong>{result.score}</strong>
          <div>
            {isDaily && board?.me && board.me.beat_percent !== null ? (
              <>
                <small>Better than</small>
                <em>{board.me.beat_percent}% today</em>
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
          <span className="sp-badge">🎖 {rank.title}{rank.next ? ` · ${rank.next.needed} to ${rank.next.title}` : ' · top rank'}</span>
        ) : newBest ? (
          <span className="sp-badge sp-badge-new">🏆 New best! Previous {previousBest}</span>
        ) : firstGame ? (
          <span className="sp-badge sp-badge-new">🎯 First score saved. Beat it next time.</span>
        ) : (
          <span className="sp-badge">Your best: {Math.max(previousBest, result.score)}</span>
        )}

        {choiceItems.length > 0 && <div className="sp-grid-emoji" aria-label={`${result.choiceCorrect} of ${result.choiceTotal} right`}>{emojiGrid(result.outcomes)}</div>}

        <div className="sp-stats">
          {timedItems.length > 0 && <div className="sp-stat"><b>{result.mathsCorrect}</b><span>maths right</span></div>}
          {choiceItems.length > 0 && <div className="sp-stat"><b>{result.choiceCorrect}/{result.choiceTotal}</b><span>questions right</span></div>}
          <div className="sp-stat"><b>{result.accuracy}%</b><span>accuracy</span></div>
          {choiceItems.length > 0 && <div className="sp-stat"><b>{avgChoice.toFixed(1)}s</b><span>avg per question</span></div>}
        </div>
      </section>

      <div className="sp-stack">
        <button type="button" className="sp-btn sp-btn-wa" onClick={onShare}>Share your score</button>
        {isDaily && !signedIn && (
          <button type="button" className="sp-btn sp-btn-outline" onClick={onSignIn}>Sign in to put your name on the leaderboard</button>
        )}
        {!isDaily && <button type="button" className="sp-btn sp-btn-brand" onClick={onPlayAgain}>Play again</button>}
      </div>

      {isDaily && <BoardCard board={board} loading={boardLoading} signedIn={signedIn} />}

      {misses.length > 0 && (
        <section className="sp-card" style={{ marginTop: 12 }} aria-labelledby="sp-misses">
          <p className="sp-eyebrow" id="sp-misses">Remember these · they come back in Recall</p>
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

export function BoardCard({ board, loading, signedIn }: { board: Board | null; loading: boolean; signedIn: boolean }) {
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <section className="sp-card" style={{ marginTop: 12 }} aria-labelledby="sp-board-title">
      <div className="sp-section-head" style={{ margin: '0 0 6px' }}>
        <h2 id="sp-board-title">Today's leaderboard</h2>
        {board && <span>{board.players.toLocaleString('en-IN')} played</span>}
      </div>
      {loading && !board ? (
        <p className="sp-board-empty">Loading…</p>
      ) : !board ? (
        <p className="sp-board-empty">The leaderboard couldn't load right now. Your score is saved on this device.</p>
      ) : (
        <>
          {board.top.length === 0 && !board.me && <p className="sp-board-empty">No names on the board yet today. Sign in and be the first.</p>}
          {boardRows(board, signedIn).map((row, i) => (
            row === 'gap' ? (
              <div key={`gap-${i}`} className="sp-board-row" aria-hidden="true"><span className="sp-board-rank">⋯</span></div>
            ) : (
              <div key={`${row.rank}-${row.name}-${i}`} className={`sp-board-row${row.is_me ? ' is-me' : ''}`}>
                <span className="sp-board-rank">{row.rank <= 3 ? <span className="sp-board-medal">{medals[row.rank - 1]}</span> : row.rank}</span>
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
