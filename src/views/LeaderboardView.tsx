import { useEffect, useMemo, useState } from 'react';
import { API_BASE, studentErrorMessage } from '../lib/api';
import { type UserStats } from '../lib/stats';
import { COMMISSION_FULL_NAMES } from '../lib/examUtils';
import { withTimeout } from '../lib/utils';
import { Check, ChevronDown } from 'lucide-react';
import { LeaderboardSkeleton } from '../components/skeletons/LeaderboardSkeleton';
import type { AppUser } from '../types';

interface LeaderboardViewProps {
  stats: UserStats;
  user: Pick<AppUser, 'uid' | 'displayName' | 'getIdToken'>;
}

const AV_COLORS = [
  '#1e3a8a','#065f46','#581c87','#1e4d3b','#0f4c81',
  '#7f1d1d','#1a4a42','#92400e','#164e63','#3b0764',
  '#1c3d5a','#3d1c5a','#1c5a3d','#5a3d1c','#1c5a1c',
];

function getInitials(name: string) {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
}

type TimeFilter = 'all-time' | 'monthly' | 'weekly';

const TIME_FILTER_OPTIONS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'all-time', label: 'All Time' },
  { value: 'monthly', label: 'This Month' },
  { value: 'weekly', label: 'This Week' },
];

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

function formatUpdatedAt(value: string | null | undefined) {
  if (!value) return 'Just now';
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'Just now';
  const diffMs = Date.now() - timestamp.getTime();
  const diffMinutes = Math.max(0, Math.round(diffMs / 60000));
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes === 1) return '1 min ago';
  if (diffMinutes < 60) return `${diffMinutes} mins ago`;
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours === 1) return '1 hour ago';
  if (diffHours < 24) return `${diffHours} hours ago`;
  return timestamp.toLocaleDateString();
}

function LeaderboardTimeFilter({
  value,
  onChange,
}: {
  value: TimeFilter;
  onChange: (value: TimeFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = TIME_FILTER_OPTIONS.find(option => option.value === value) ?? TIME_FILTER_OPTIONS[0];

  return (
    <div className="leaderboard-time-filter">
      <button type="button" aria-expanded={open} onClick={() => setOpen(item => !item)}>
        <span>{active.label}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="leaderboard-time-menu">
          {TIME_FILTER_OPTIONS.map(option => (
            <button
              type="button"
              key={option.value}
              data-active={option.value === value}
              onClick={() => {
                onChange(option.value);
                setOpen(false);
              }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function LeaderboardView({ stats, user }: LeaderboardViewProps) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all-time');
  const [entryLimit, setEntryLimit] = useState(10);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);
  const enrolledCommissions = useMemo(() => {
    try {
      const raw = localStorage.getItem(`pyq_commissions_${user.uid}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
    } catch {
      return [];
    }
  }, [user.uid]);

  const overallAcc = useMemo(() => {
    let correct = 0, total = 0;
    for (const v of Object.values(stats.bySubject)) { correct += v.correct; total += v.total; }
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  const myName = user.displayName ?? 'You';
  const myInitials = getInitials(myName);
  const primaryCommission = enrolledCommissions[0] || 'UPSC';
  const leaderboardScopeLabel = enrolledCommissions.length === 0
    ? 'All exams'
    : enrolledCommissions.length === 1
    ? COMMISSION_FULL_NAMES[primaryCommission] || primaryCommission
    : `${primaryCommission} +${enrolledCommissions.length - 1} more`;

  useEffect(() => {
    setEntryLimit(10);
  }, [timeFilter, enrolledCommissions]);

  useEffect(() => {
    let cancelled = false;

    async function loadLeaderboard() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          time_filter: timeFilter,
          limit: String(entryLimit),
        });
        if (enrolledCommissions.length > 0) {
          params.set('commissions', enrolledCommissions.join(','));
        }
        const url = `${API_BASE}/leaderboard?${params.toString()}`;

        // Force-refresh token to avoid 401s from stale cached tokens. Both
        // steps are wrapped in a timeout — an auth-token refresh or fetch
        // that never settles (seen in practice, likely a Supabase session
        // lock stuck across tabs) would otherwise leave `loading` stuck
        // forever with no way for the user to recover except reloading.
        const token = await withTimeout(user.getIdToken(true), 10000, 'Timed out refreshing your login token');
        const res = await withTimeout(
          fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
          }),
          10000,
          'Leaderboard request timed out',
        );
        if (!res.ok) {
          throw new Error(studentErrorMessage(res.status, 'the leaderboard'));
        }
        const data = (await res.json()) as LeaderboardResponse;
        if (!cancelled) {
          setLeaderboard(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load leaderboard');
          setLeaderboard(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadLeaderboard();
    return () => {
      cancelled = true;
    };
  }, [entryLimit, enrolledCommissions, refreshNonce, timeFilter, user]);

  const fallbackEntries = useMemo(() => {
    return [{
      name: myName,
      exam: leaderboardScopeLabel,
      commission: primaryCommission,
      initials: myInitials,
      xp: stats.xp,
      score: stats.xp,
      acc: overallAcc,
      streak: stats.streak,
      rank: 1,
      attempts: stats.totalAnswered,
      correct: 0,
      isMe: true,
      color: '#1e3a5f',
    }];
  }, [
    leaderboardScopeLabel,
    myInitials,
    myName,
    overallAcc,
    primaryCommission,
    stats.streak,
    stats.totalAnswered,
    stats.xp,
  ]);

  const entries = useMemo(() => {
    if (!leaderboard) return fallbackEntries;

    const mapped = leaderboard.entries.map((entry, index) => ({
      ...entry,
      initials: getInitials(entry.is_me ? myName : entry.name),
      isMe: entry.is_me,
      color: AV_COLORS[index % AV_COLORS.length],
      xp: entry.score,
      acc: entry.accuracy,
    }));
    return mapped;
  }, [fallbackEntries, leaderboard, myName]);

  const myEntry = useMemo(() => {
    const found = entries.find((entry) => entry.isMe);
    if (found) return found;
    if (leaderboard?.my_entry) {
      return {
        ...leaderboard.my_entry,
        initials: myInitials,
        isMe: true,
        color: '#1e3a5f',
        xp: leaderboard.my_entry.score,
        acc: leaderboard.my_entry.accuracy,
      };
    }
    return fallbackEntries[0];
  }, [entries, fallbackEntries, leaderboard, myInitials]);

  const hasMe = useMemo(() => entries.some(e => e.isMe), [entries]);
  const myRank = leaderboard?.my_rank ?? myEntry.rank ?? 1;
  const examsCovered = leaderboard?.exams_covered ?? 1;
  const totalAspirants = leaderboard?.total_aspirants ?? entries.length;
  const lastUpdatedLabel = formatUpdatedAt(leaderboard?.updated_at);

  const rankBadge = (rank: number) => {
    if (rank === 1) return { text: '🥇', bg: 'rgba(234,179,8,0.2)', color: 'var(--warn)' };
    if (rank === 2) return { text: '🥈', bg: 'rgba(148,163,184,0.18)', color: 'var(--text-sec)' };
    if (rank === 3) return { text: '🥉', bg: 'rgba(180,83,9,0.18)', color: 'var(--warn)' };
    return { text: `${rank}`, bg: 'transparent', color: 'var(--text-tert)' };
  };

  const top3 = entries.filter(e => (e.rank || 0) <= 3).sort((a, b) => (a.rank || 0) - (b.rank || 0));

  if (loading && !leaderboard) {
    return <LeaderboardSkeleton />;
  }

  return (
    <div className="leaderboard-shell" style={{ fontFamily: "var(--font-sans)" }}>

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 4px', color: 'var(--text)', letterSpacing: '-0.3px' }}>Leaderboard</h1>
        <p style={{ fontSize: 13, color: 'var(--text-sec)', margin: 0 }}>
          {enrolledCommissions.length === 0 ? 'Rankings across all exams' : `Scoped to ${leaderboardScopeLabel}`}
        </p>
      </div>

      <div className="leaderboard-layout" style={{ display: 'grid', gridTemplateColumns: '1fr 260px', gap: 20, alignItems: 'start' }}>

        {/* ── Left column ─────────────────────────────────────────────── */}
        <div>
          {/* Standings Header & Toolbar */}
          <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 18, paddingBottom: 8, alignItems: 'center' }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>
              Overall Standings
            </div>
            <div className="leaderboard-toolbar" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
              <LeaderboardTimeFilter value={timeFilter} onChange={setTimeFilter} />
              <button
                onClick={() => setRefreshNonce(v => v + 1)}
                title="Refresh"
                style={{ width: 30, height: 30, background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 7, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-tert)' }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>
                </svg>
              </button>
            </div>
          </div>

          {/* Top 3 podium */}
          {!loading && top3.length === 3 && (
            <div className="leaderboard-podium" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 20 }}>
              {[top3[1], top3[0], top3[2]].map((e, podiumIdx) => {
                if (!e) return null;
                const podiumOrder = [2, 1, 3];
                const rank = podiumOrder[podiumIdx];
                const heights = [72, 92, 56];
                const bg = rank === 1
                  ? 'linear-gradient(160deg, rgba(251,191,36,0.28), rgba(234,179,8,0.16))'
                  : rank === 2
                  ? 'linear-gradient(160deg, rgba(148,163,184,0.22), rgba(100,116,139,0.14))'
                  : 'linear-gradient(160deg, rgba(194,97,22,0.24), rgba(154,52,18,0.15))';
                const podiumBorder = rank === 1 ? '1px solid rgba(234,179,8,0.4)' : rank === 2 ? '1px solid rgba(148,163,184,0.3)' : '1px solid rgba(194,97,22,0.35)';
                const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : '🥉';
                return (
                  <div key={e.name} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: '50%',
                      background: e.isMe ? 'linear-gradient(135deg,#6366f1,#2563eb)' : e.color,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 13, fontWeight: 800, color: '#fff',
                      border: e.isMe ? '2px solid #2563eb' : '2px solid rgba(255,255,255,0.3)',
                    }}>{e.initials}</div>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{e.isMe ? 'You' : e.name.split(' ')[0]}</div>
                      <div style={{ fontSize: 11, color: 'var(--text-tert)' }}>{e.xp.toLocaleString()} pts</div>
                    </div>
                    <div style={{
                      width: '100%', height: heights[podiumIdx],
                      background: bg, border: podiumBorder, borderRadius: '10px 10px 0 0',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2,
                    }}>
                      <span style={{ fontSize: 22 }}>{medal}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)' }}>#{rank}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Error */}
          {error && (
            <div style={{ marginBottom: 14, padding: '11px 14px', borderRadius: 10, border: '1px solid rgba(220,77,77,0.2)', background: 'var(--red-soft)', color: 'var(--red)', fontSize: 13 }}>
              {error}. Showing your local stats.
            </div>
          )}

          {/* Table */}
          <div className="leaderboard-table-wrap" style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
            <div className="leaderboard-table-grid leaderboard-table-head" style={{
              display: 'grid', gridTemplateColumns: '52px 1fr 90px 140px',
              padding: '9px 16px', background: 'var(--bg-alt)',
              fontSize: 10.5, fontWeight: 700, color: 'var(--text-tert)',
              textTransform: 'uppercase', letterSpacing: '0.05em', gap: 12,
              borderBottom: '1px solid var(--border)',
            }}>
              <div>Rank</div><div>Aspirant</div>
              <div style={{ textAlign: 'right' }}>Score</div>
              <div style={{ textAlign: 'right' }}>Acc.</div>
            </div>

            {loading && entries.length === 0 && (
              <div style={{ padding: '20px 16px', fontSize: 13, color: 'var(--text-sec)' }}>Building leaderboard…</div>
            )}

            {entries.map((e, i) => {
              const rank = e.rank || i + 1;
              const badge = rankBadge(rank);
              return (
                <div
                  className="leaderboard-table-grid leaderboard-table-row"
                  key={`${rank}-${e.name}`}
                  style={{
                    display: 'grid', gridTemplateColumns: '52px 1fr 90px 140px',
                    padding: '11px 16px', gap: 12, alignItems: 'center',
                    borderBottom: i < entries.length - 1 ? '1px solid var(--border)' : 'none',
                    background: e.isMe ? 'var(--blue-soft)' : 'transparent',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={ev => { if (!e.isMe) ev.currentTarget.style.background = 'var(--bg-alt)'; }}
                  onMouseLeave={ev => { if (!e.isMe) ev.currentTarget.style.background = 'transparent'; }}
                >
                  <div className="leaderboard-rank-cell" style={{
                    width: 30, height: 30, borderRadius: 8,
                    background: badge.bg, color: badge.color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: rank <= 3 ? 16 : 12.5, fontWeight: 700,
                  }}>{badge.text}</div>

                  <div className="leaderboard-person-cell" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div style={{
                      width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                      background: e.isMe ? 'linear-gradient(135deg,#6366f1,#2563eb)' : e.color,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11.5, fontWeight: 700, color: '#fff',
                      border: e.isMe ? '2px solid #2563eb' : 'none',
                    }}>{e.initials}</div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: e.isMe ? 700 : 500, color: e.isMe ? '#2563eb' : 'var(--text)', lineHeight: 1.2 }}>
                        {e.isMe ? 'You' : e.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-tert)', marginTop: 2 }}>{e.exam || leaderboardScopeLabel}</div>
                    </div>
                  </div>

                  <div className="leaderboard-score-cell" style={{ textAlign: 'right', fontSize: 13.5, fontWeight: 700, color: '#2563eb' }}>
                    {e.xp.toLocaleString()}
                  </div>
                  <div className="leaderboard-accuracy-cell" style={{ 
                    textAlign: 'right', fontSize: 13.5, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 
                  }}>
                    <span style={{ color: e.acc >= 70 ? '#16a34a' : e.acc >= 50 ? '#d97706' : 'var(--text-sec)' }}>
                      {e.acc > 0 ? `${e.acc}%` : '—'}
                    </span>
                    {e.isMe && (
                      <span style={{
                        padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700,
                        color: '#0f766e', background: '#ccfbf1', whiteSpace: 'nowrap'
                      }}>Your Rank</span>
                    )}
                  </div>
                </div>
              );
            })}

            {!hasMe && leaderboard?.my_entry && (() => {
              const myEntryMapped = {
                ...leaderboard.my_entry,
                initials: myInitials,
                isMe: true,
                color: '#1e3a5f',
                xp: leaderboard.my_entry.score,
                acc: leaderboard.my_entry.accuracy,
              };
              const rank = leaderboard.my_rank || myEntryMapped.rank || totalAspirants;
              return (
                <div
                  className="leaderboard-table-grid leaderboard-table-row"
                  style={{
                    display: 'grid', gridTemplateColumns: '52px 1fr 90px 140px',
                    padding: '11px 16px', gap: 12, alignItems: 'center',
                    background: '#f0fdf4', // soft green background
                    borderTop: '2px solid #ccfbf1', // distinct separator border
                    transition: 'background 0.1s',
                  }}
                >
                  <div className="leaderboard-rank-cell" style={{
                    width: 30, height: 30, borderRadius: 8,
                    background: 'rgba(13,148,136,0.15)', color: '#0d9488',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12.5, fontWeight: 700,
                  }}>{rank}</div>

                  <div className="leaderboard-person-cell" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <div style={{
                      width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                      background: 'linear-gradient(135deg,#6366f1,#2563eb)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 11.5, fontWeight: 700, color: '#fff',
                      border: '2px solid #2563eb',
                    }}>{myInitials}</div>
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700, color: '#2563eb', lineHeight: 1.2 }}>
                        You
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-tert)', marginTop: 2 }}>{myEntryMapped.exam || leaderboardScopeLabel}</div>
                    </div>
                  </div>

                  <div className="leaderboard-score-cell" style={{ textAlign: 'right', fontSize: 13.5, fontWeight: 700, color: '#2563eb' }}>
                    {myEntryMapped.xp.toLocaleString()}
                  </div>
                  
                  <div className="leaderboard-accuracy-cell" style={{ 
                    textAlign: 'right', fontSize: 13.5, fontWeight: 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8
                  }}>
                    <span style={{ color: myEntryMapped.acc >= 70 ? '#16a34a' : myEntryMapped.acc >= 50 ? '#d97706' : 'var(--text-sec)' }}>
                      {myEntryMapped.acc > 0 ? `${myEntryMapped.acc}%` : '—'}
                    </span>
                    <span style={{
                      padding: '2px 8px', borderRadius: 6, fontSize: 10, fontWeight: 700,
                      color: '#0f766e', background: '#ccfbf1', whiteSpace: 'nowrap'
                    }}>Your Rank</span>
                  </div>
                </div>
              );
            })()}
          </div>


        </div>

        {/* ── Right sidebar ────────────────────────────────────────────── */}
        <div className="leaderboard-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 24 }}>

          {/* Your rank card */}
          <div style={{
            background: 'linear-gradient(160deg,#0f172a 0%,#1e3a8a 100%)',
            borderRadius: 16, padding: '22px 20px', textAlign: 'center',
          }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 14 }}>Your Rank</div>
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'linear-gradient(135deg,#6366f1,#2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 12px', fontSize: 16, fontWeight: 800, color: '#fff' }}>
              {myInitials}
            </div>
            <div style={{ fontSize: 38, fontWeight: 900, color: '#fff', letterSpacing: '-0.05em', lineHeight: 1 }}>
              #{myRank}
            </div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', margin: '6px 0 18px' }}>
              {myRank <= 3 ? 'Top of the board!' : myRank <= 10 ? 'Top 10 — keep going!' : 'Keep practicing to climb'}
            </div>
            <div className="leaderboard-rank-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 10, padding: '10px 8px' }}>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>Score</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>{myEntry.xp.toLocaleString()}</div>
              </div>
              <div style={{ background: 'rgba(255,255,255,0.1)', borderRadius: 10, padding: '10px 8px' }}>
                <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', marginBottom: 3 }}>Accuracy</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: myEntry.acc >= 70 ? '#86efac' : myEntry.acc >= 50 ? '#fde68a' : '#fca5a5' }}>
                  {myEntry.acc > 0 ? `${myEntry.acc}%` : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Stats */}
          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 14, padding: '16px 18px' }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', marginBottom: 12 }}>Board stats</div>
            {[
              { label: 'Aspirants', value: totalAspirants.toLocaleString() },
              { label: 'Exams tracked', value: examsCovered || 1 },
              { label: 'Updated', value: loading ? '…' : lastUpdatedLabel },
              { label: 'Scope', value: leaderboardScopeLabel },
            ].map(({ label, value }) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 12.5, color: 'var(--text-sec)' }}>{label}</span>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)', maxWidth: 120, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
