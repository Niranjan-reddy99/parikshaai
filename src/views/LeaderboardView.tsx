import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trophy } from 'lucide-react';
import type { User } from 'firebase/auth';
import { API_BASE } from '../lib/api';
import { type UserStats } from '../lib/stats';
import { COMMISSION_FULL_NAMES } from '../lib/examUtils';

interface LeaderboardViewProps {
  stats: UserStats;
  user: Pick<User, 'uid' | 'displayName' | 'getIdToken'>;
}

type TimeFilter = 'all-time' | 'monthly' | 'weekly';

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

const AVATAR_COLORS = ['#2563eb', '#0f766e', '#7c3aed', '#b45309', '#be185d', '#0369a1'];

function initials(name: string) {
  return name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase();
}

function updatedLabel(value?: string) {
  if (!value) return 'Updated now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Updated now';
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60_000));
  if (minutes < 1) return 'Updated now';
  if (minutes < 60) return `Updated ${minutes}m ago`;
  return `Updated ${Math.round(minutes / 60)}h ago`;
}

export function LeaderboardView({ stats, user }: LeaderboardViewProps) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all-time');
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LeaderboardResponse | null>(null);

  const enrolled = useMemo(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(`pyq_commissions_${user.uid}`) || '[]');
      return Array.isArray(parsed) ? parsed.filter(item => typeof item === 'string') : [];
    } catch { return []; }
  }, [user.uid]);

  const localAccuracy = useMemo(() => {
    const values = Object.values(stats.bySubject || {});
    const total = values.reduce((sum, item) => sum + item.total, 0);
    const correct = values.reduce((sum, item) => sum + item.correct, 0);
    return total ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  const scope = enrolled.length === 0
    ? 'All exams'
    : enrolled.length === 1
      ? COMMISSION_FULL_NAMES[enrolled[0]] || enrolled[0]
      : `${enrolled[0]} +${enrolled.length - 1}`;

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ time_filter: timeFilter, limit: '10' });
        if (enrolled.length) params.set('commissions', enrolled.join(','));
        const token = await user.getIdToken(true);
        const response = await fetch(`${API_BASE}/leaderboard?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        });
        if (!response.ok) throw new Error(`Unable to load rankings (${response.status})`);
        const result = await response.json() as LeaderboardResponse;
        if (!cancelled) setData(result);
      } catch (reason) {
        if (!cancelled) {
          setData(null);
          setError(reason instanceof Error ? reason.message : 'Unable to load rankings');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [enrolled, refresh, timeFilter, user]);

  const myName = user.displayName || 'You';
  const fallback: LeaderboardApiEntry = {
    rank: 1,
    name: myName,
    exam: scope,
    commission: enrolled[0] || 'UPSC',
    score: stats.xp,
    accuracy: localAccuracy,
    streak: stats.streak,
    attempts: stats.totalAnswered,
    correct: 0,
    is_me: true,
  };

  const entries = data?.entries?.length ? [...data.entries] : [fallback];
  if (data?.my_entry && !entries.some(entry => entry.is_me)) entries.push(data.my_entry);
  const me = entries.find(entry => entry.is_me) || data?.my_entry || fallback;
  const myRank = data?.my_rank || me.rank || 1;
  const aspirants = data?.total_aspirants || entries.length;

  return (
    <main className="leaderboard-clean-shell">
      <header className="leaderboard-clean-header">
        <div><h1>Leaderboard</h1><p>See how your practice compares with other aspirants.</p></div>
        <div><span>{aspirants} aspirant{aspirants === 1 ? '' : 's'}</span><i /> <span>{updatedLabel(data?.updated_at)}</span></div>
      </header>

      <section className="leaderboard-me-card">
        <span className="leaderboard-me-icon"><Trophy size={20} /></span>
        <div className="leaderboard-me-rank"><small>Your rank</small><strong>#{myRank}</strong></div>
        <div className="leaderboard-me-message"><strong>{myRank <= 3 ? 'Excellent work' : 'Keep climbing'}</strong><span>{scope}</span></div>
        <div className="leaderboard-me-stat"><small>Score</small><strong>{me.score.toLocaleString('en-IN')}</strong></div>
        <div className="leaderboard-me-stat"><small>Accuracy</small><strong>{me.accuracy ? `${me.accuracy}%` : '—'}</strong></div>
      </section>

      <section className="leaderboard-standings">
        <div className="leaderboard-clean-toolbar">
          <div><h2>Standings</h2><p>{scope}</p></div>
          <div className="leaderboard-period-switch">
            {([
              ['weekly', 'Week'],
              ['monthly', 'Month'],
              ['all-time', 'All time'],
            ] as [TimeFilter, string][]).map(([value, label]) => (
              <button type="button" key={value} data-active={timeFilter === value} onClick={() => setTimeFilter(value)}>{label}</button>
            ))}
          </div>
          <button type="button" className="leaderboard-refresh" onClick={() => setRefresh(value => value + 1)} aria-label="Refresh rankings"><RefreshCw size={15} /></button>
        </div>

        {error && <div className="leaderboard-clean-error">{error}. Showing your local result.</div>}
        {loading && !data ? <div className="leaderboard-clean-loading">Updating standings…</div> : (
          <div className="leaderboard-clean-list">
            {entries.sort((a, b) => a.rank - b.rank).map((entry, index) => {
              const rank = entry.rank || index + 1;
              return (
                <div key={`${rank}-${entry.name}`} className="leaderboard-clean-row" data-me={entry.is_me}>
                  <span className="leaderboard-clean-rank">{rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : `#${rank}`}</span>
                  <span className="leaderboard-clean-avatar" style={{ background: entry.is_me ? '#2563eb' : AVATAR_COLORS[index % AVATAR_COLORS.length] }}>{initials(entry.is_me ? myName : entry.name)}</span>
                  <span className="leaderboard-clean-person"><strong>{entry.is_me ? 'You' : entry.name}</strong><small>{entry.exam || scope}</small></span>
                  <span className="leaderboard-clean-score"><small>Score</small><strong>{entry.score.toLocaleString('en-IN')}</strong></span>
                  <span className="leaderboard-clean-accuracy"><small>Accuracy</small><strong>{entry.accuracy ? `${entry.accuracy}%` : '—'}</strong></span>
                </div>
              );
            })}
          </div>
        )}

      </section>
    </main>
  );
}
