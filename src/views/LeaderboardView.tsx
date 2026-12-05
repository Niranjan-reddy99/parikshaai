import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Flame, RefreshCw, Target, Trophy, Users } from 'lucide-react';
import { API_BASE, studentErrorMessage } from '../lib/api';
import { type UserStats } from '../lib/stats';
import { withTimeout } from '../lib/utils';
import type { AppUser } from '../types';
import { Avatar } from '../components/avatar/Avatar';
import { Chiluka } from '../components/mascot/Chiluka';
import '../styles/play/bank.css';
import '../styles/play/leaderboard.css';

interface LeaderboardViewProps {
  stats: UserStats;
  user: Pick<AppUser, 'uid' | 'displayName' | 'getIdToken'> & Partial<Pick<AppUser, 'photoURL'>>;
  /** Exam boards the student can narrow the board to. */
  commissions?: string[];
}

type TimeFilter = 'all-time' | 'monthly' | 'weekly';

const TIME_FILTERS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'weekly', label: 'This week' },
  { value: 'monthly', label: 'This month' },
  { value: 'all-time', label: 'All time' },
];

const BOARD_ORDER = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];
const BOARD_LABELS: Record<string, string> = { TSLPRB: 'TS Police', APSLPRB: 'AP Police', AP: 'Other AP', TS: 'Other TS' };

const PAGE_SIZE = 10;

interface LeaderboardApiEntry {
  rank: number;
  name: string;
  exam: string;
  commission: string;
  score: number;
  accuracy: number;
  streak: number;
  attempts: number;
  correct: number;
  is_me: boolean;
  /** The student's chosen illustrated avatar, or null (shown as initials). */
  avatar?: string | null;
}

interface LeaderboardResponse {
  time_filter: TimeFilter;
  scope_commissions: string[];
  updated_at: string;
  total_aspirants: number;
  exams_covered: number;
  has_more: boolean;
  entries: LeaderboardApiEntry[];
  my_rank: number;
  my_entry: LeaderboardApiEntry | null;
}

interface Row {
  rank: number;
  name: string;
  exam: string;
  score: number;
  accuracy: number;
  streak: number;
  isMe: boolean;
  avatar: string | null;
}

function formatUpdatedAt(value: string | null | undefined) {
  if (!value) return 'just now';
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'just now';
  const minutes = Math.max(0, Math.round((Date.now() - timestamp.getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes === 1) return '1 minute ago';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours === 1) return '1 hour ago';
  if (hours < 24) return `${hours} hours ago`;
  return timestamp.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function readScope(uid: string): string[] {
  try {
    const raw = localStorage.getItem(`pyq_commissions_${uid}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      : [];
  } catch {
    return [];
  }
}

function rankMessage(rank: number, total: number): string {
  if (rank <= 1) return 'You are at the top. Keep it up!';
  if (rank <= 3) return 'You are on the podium!';
  if (rank <= 10) return 'You are in the top 10.';
  if (total > 0 && rank / total <= 0.25) return 'You are in the top quarter.';
  return 'Answer more questions correctly to climb.';
}

const MEDALS = ['🥇', '🥈', '🥉'];

export function LeaderboardView({ stats, user, commissions = [] }: LeaderboardViewProps) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('weekly');
  const [scope, setScope] = useState<string[]>(() => readScope(user.uid));
  const [entryLimit, setEntryLimit] = useState(PAGE_SIZE);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);

  const scopeKey = scope.join(',');
  const myName = user.displayName || 'You';

  const boards = useMemo(() => {
    const set = new Set([...commissions, ...scope]);
    return [...set].sort((a, b) => {
      const ai = BOARD_ORDER.indexOf(a);
      const bi = BOARD_ORDER.indexOf(b);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.localeCompare(b);
    });
  }, [commissions, scope]);

  const overallAcc = useMemo(() => {
    let correct = 0, total = 0;
    for (const v of Object.values(stats.bySubject)) { correct += v.correct; total += v.total; }
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  useEffect(() => { setEntryLimit(PAGE_SIZE); }, [timeFilter, scopeKey]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ time_filter: timeFilter, limit: String(entryLimit) });
        if (scopeKey) params.set('commissions', scopeKey);
        // Force-refresh the token to avoid 401s from a stale cached one. Both steps
        // time out so a stuck token refresh can never leave the page loading forever.
        const token = await withTimeout(user.getIdToken(true), 10000, 'Timed out refreshing your login');
        const res = await withTimeout(
          fetch(`${API_BASE}/leaderboard?${params.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
          }),
          10000,
          'The leaderboard took too long to load',
        );
        if (!res.ok) throw new Error(studentErrorMessage(res.status, 'the leaderboard'));
        const data = (await res.json()) as LeaderboardResponse;
        if (!cancelled) setBoard(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the leaderboard');
          setBoard(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [entryLimit, scopeKey, refreshNonce, timeFilter, user]);

  const chooseScope = (commission: string | null) => {
    const next = commission ? [commission] : [];
    setScope(next);
    try { localStorage.setItem(`pyq_commissions_${user.uid}`, JSON.stringify(next)); } catch { /* keep for this visit */ }
  };

  const rows: Row[] = useMemo(() => {
    if (!board) return [];
    return board.entries.map((e) => ({
      rank: e.rank,
      name: e.is_me ? myName : e.name,
      exam: e.exam,
      score: e.score,
      accuracy: e.accuracy,
      streak: e.streak,
      isMe: e.is_me,
      avatar: e.avatar ?? null,
    }));
  }, [board, myName]);

  const me: Row = useMemo(() => {
    const listed = rows.find((r) => r.isMe);
    if (listed) return listed;
    if (board?.my_entry) {
      const e = board.my_entry;
      return { rank: board.my_rank || e.rank, name: myName, exam: e.exam, score: e.score, accuracy: e.accuracy, streak: e.streak, isMe: true, avatar: null };
    }
    return { rank: 0, name: myName, exam: '', score: stats.xp, accuracy: overallAcc, streak: stats.streak, isMe: true, avatar: null };
  }, [board, myName, overallAcc, rows, stats.streak, stats.xp]);

  const meListed = rows.some((r) => r.isMe);
  const total = board?.total_aspirants ?? 0;
  const podium = rows.filter((r) => r.rank >= 1 && r.rank <= 3).sort((a, b) => a.rank - b.rank);
  const showPodium = podium.length === 3;
  const listRows = showPodium ? rows.filter((r) => r.rank > 3) : rows;
  const scopeLabel = scope.length === 0 ? 'all exams' : scope.map((c) => BOARD_LABELS[c] ?? c).join(', ');
  const firstLoad = loading && !board;

  const avatarFor = (r: Row, size: number, ring?: string) => (
    <Avatar
      src={r.isMe ? user.photoURL ?? null : null}
      avatarId={r.isMe ? null : r.avatar}
      name={r.name}
      size={size}
      motion={r.isMe ? 'idle' : 'none'}
      ring={ring}
    />
  );

  return (
    <main className="qb lb">
      <header className="lb-head ph-rise" style={{ ['--i' as string]: 0 }}>
        <div>
          <span className="qb-kicker">Leaderboard</span>
          <h1>Who is practising the most</h1>
          <p>You get 10 points for a right answer and 2 for every other try. Showing {scopeLabel}{board ? `, updated ${formatUpdatedAt(board.updated_at)}` : ''}.</p>
        </div>
        <div className="lb-tabs" role="tablist" aria-label="Time period">
          {TIME_FILTERS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={timeFilter === t.value}
              data-on={timeFilter === t.value || undefined}
              onClick={() => setTimeFilter(t.value)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {boards.length > 0 && (
        <div className="qb-chips qb-chips-scroll lb-scope ph-rise" style={{ ['--i' as string]: 1 }} role="radiogroup" aria-label="Exam">
          <button type="button" role="radio" aria-checked={scope.length === 0} className="qb-chip" data-on={scope.length === 0 || undefined} onClick={() => chooseScope(null)}>
            All exams
          </button>
          {boards.map((c) => {
            const on = scope.length === 1 && scope[0] === c;
            return (
              <button key={c} type="button" role="radio" aria-checked={on} className="qb-chip" data-on={on || undefined} onClick={() => chooseScope(c)}>
                {BOARD_LABELS[c] ?? c}
              </button>
            );
          })}
        </div>
      )}

      <div className="lb-layout">
        <section className="lb-main">
          {showPodium && (
            <ol className="lb-podium ph-rise" style={{ ['--i' as string]: 2 }} aria-label="Top three">
              {[podium[1], podium[0], podium[2]].map((r) => (
                <li key={`${r.rank}-${r.name}`} data-rank={r.rank} data-me={r.isMe || undefined}>
                  <div className="lb-podium-person">
                    <span className="lb-podium-avatar">
                      {avatarFor(r, r.rank === 1 ? 64 : 52)}
                      <span className="lb-medal" aria-hidden="true">{MEDALS[r.rank - 1]}</span>
                    </span>
                    <b>{r.isMe ? 'You' : r.name.split(' ')[0]}</b>
                    <small>{r.score.toLocaleString('en-IN')} pts</small>
                  </div>
                  <div className="lb-step"><span>{r.rank}</span></div>
                </li>
              ))}
            </ol>
          )}

          {error && (
            <div className="lb-error" role="alert">
              <Chiluka mood="sad" size={52} />
              <div>
                <b>We could not load the leaderboard</b>
                <p>{error}</p>
              </div>
              <button type="button" className="qb-btn qb-btn-sm" onClick={() => setRefreshNonce((v) => v + 1)}>
                <RefreshCw size={14} /> Try again
              </button>
            </div>
          )}

          {!error && (
            <div className="lb-list ph-rise" style={{ ['--i' as string]: 3 }}>
              <div className="lb-list-head" aria-hidden="true">
                <span>Rank</span><span>Name</span><span>Points</span><span>Correct</span>
              </div>
              {firstLoad && Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="lb-row lb-row-ghost" aria-hidden="true">
                  <span className="lb-rank" /><span className="lb-ghost-bar" /><span /><span />
                </div>
              ))}
              {!firstLoad && rows.length === 0 && (
                <div className="lb-empty">
                  <Chiluka mood="wave" size={64} />
                  <b>No one on this board yet</b>
                  <p>Answer a few questions {timeFilter === 'weekly' ? 'this week' : timeFilter === 'monthly' ? 'this month' : ''} to be the first.</p>
                </div>
              )}
              <ol className="lb-rows">
                {listRows.map((r) => (
                  <li key={`${r.rank}-${r.name}`} className="lb-row" data-me={r.isMe || undefined}>
                    <span className="lb-rank" data-top={r.rank <= 3 || undefined}>{r.rank <= 3 ? MEDALS[r.rank - 1] : r.rank}</span>
                    <span className="lb-person">
                      {avatarFor(r, 38, r.isMe ? 'var(--pl-teal)' : undefined)}
                      <span>
                        <b>{r.isMe ? 'You' : r.name}</b>
                        {r.exam && <small>{r.exam}</small>}
                      </span>
                    </span>
                    <span className="lb-score">{r.score.toLocaleString('en-IN')}</span>
                    <span className="lb-acc">{r.accuracy > 0 ? `${r.accuracy}%` : '—'}</span>
                  </li>
                ))}
                {!meListed && board?.my_entry && (
                  <li className="lb-row lb-row-you" data-me>
                    <span className="lb-rank">{me.rank || '—'}</span>
                    <span className="lb-person">
                      {avatarFor(me, 38, 'var(--pl-teal)')}
                      <span><b>You</b>{me.exam && <small>{me.exam}</small>}</span>
                    </span>
                    <span className="lb-score">{me.score.toLocaleString('en-IN')}</span>
                    <span className="lb-acc">{me.accuracy > 0 ? `${me.accuracy}%` : '—'}</span>
                  </li>
                )}
              </ol>
              {board?.has_more && (
                <button
                  type="button"
                  className="qb-btn qb-btn-ghost lb-more"
                  disabled={loading}
                  onClick={() => setEntryLimit((n) => n + PAGE_SIZE)}
                >
                  {loading ? 'Loading…' : <>Show more <ChevronDown size={16} /></>}
                </button>
              )}
            </div>
          )}
        </section>

        <aside className="lb-side">
          <section className="lb-you ph-rise" style={{ ['--i' as string]: 2 }}>
            <div className="lb-you-top">
              {avatarFor(me, 56)}
              <div>
                <small>Your rank</small>
                <b>{me.rank ? `#${me.rank}` : '—'}</b>
                {total > 0 && me.rank > 0 && <span>of {total.toLocaleString('en-IN')}</span>}
              </div>
            </div>
            <p>{me.rank ? rankMessage(me.rank, total) : 'Answer a question to join the board.'}</p>
            <ul>
              <li><Trophy size={16} /><b>{me.score.toLocaleString('en-IN')}</b><small>Points</small></li>
              <li><Target size={16} /><b>{me.accuracy > 0 ? `${me.accuracy}%` : '—'}</b><small>Correct</small></li>
              <li><Flame size={16} /><b>{me.streak || stats.streak || 0}</b><small>Day streak</small></li>
            </ul>
          </section>

          <section className="lb-how ph-rise" style={{ ['--i' as string]: 3 }}>
            <h2>How points work</h2>
            <ul>
              <li><span data-tone="green">+10</span>For each right answer.</li>
              <li><span data-tone="sky">+2</span>For each answer that is not right. Every try counts.</li>
              <li><span data-tone="amber"><Flame size={13} /></span>Practise every day to keep your streak.</li>
              <li><span data-tone="violet"><Users size={13} /></span>{total > 0 ? `${total.toLocaleString('en-IN')} students on this board.` : 'Students who practised in this period appear here.'}</li>
            </ul>
            <button type="button" className="qb-text-btn" onClick={() => setRefreshNonce((v) => v + 1)} disabled={loading}>
              <RefreshCw size={13} /> Refresh
            </button>
          </section>
        </aside>
      </div>
    </main>
  );
}
