import { useEffect, useMemo, useState } from 'react';
import { API_BASE } from '../lib/api';
import { type UserStats } from '../lib/stats';
import { withTimeout } from '../lib/utils';
import {
  Trophy,
  Medal,
  Flame,
  Target,
  Search,
  Users,
  Award,
  BookOpen,
  Zap,
  RefreshCw,
  Crown
} from 'lucide-react';
import { LeaderboardSkeleton } from '../components/skeletons/LeaderboardSkeleton';
import type { AppUser } from '../types';
import { ProfilePortrait } from '../components/profile/ProfilePortrait';
import { avatarPath, profileAvatars } from '../lib/profileAvatars';
import './leaderboard-avatars.css';

interface LeaderboardViewProps {
  stats: UserStats;
  user: Pick<AppUser, 'uid' | 'displayName' | 'getIdToken' | 'photoURL'>;
}

const AVATAR_PALETTES = [
  'linear-gradient(135deg, #3b82f6, #1d4ed8)',
  'linear-gradient(135deg, #10b981, #047857)',
  'linear-gradient(135deg, #8b5cf6, #6d28d9)',
  'linear-gradient(135deg, #f59e0b, #b45309)',
  'linear-gradient(135deg, #ec4899, #be185d)',
  'linear-gradient(135deg, #06b6d4, #0e7490)',
  'linear-gradient(135deg, #6366f1, #4338ca)',
  'linear-gradient(135deg, #14b8a6, #0f766e)',
];

function getInitials(name: string) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

type TimeFilter = 'all-time' | 'monthly' | 'weekly';

const TIME_FILTER_TABS: Array<{ value: TimeFilter; label: string; icon: string }> = [
  { value: 'all-time', label: 'All Time', icon: '🌟' },
  { value: 'monthly', label: 'This Month', icon: '📅' },
  { value: 'weekly', label: 'This Week', icon: '⚡' },
];

interface LeaderboardApiEntry {
  photo_url?: string | null;
  rank: number;
  name: string;
  score: number;
  accuracy: number;
  streak: number;
  attempts: number;
  correct: number;
  is_me: boolean;
}

interface LeaderboardResponse {
  time_filter: TimeFilter;
  updated_at: string;
  total_aspirants: number;
  entries: LeaderboardApiEntry[];
  my_rank: number;
  my_entry: LeaderboardApiEntry | null;
}

function LeaderboardAvatar({ src, initials, name }: { src?: string | null; initials: string; name: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);
  const safeSource = src && (profileAvatars.some(avatar => avatarPath(avatar.id) === src) || /^https:\/\//i.test(src)) ? src : null;
  return safeSource && !failed
    ? <ProfilePortrait src={safeSource} alt={`${name} avatar`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={() => setFailed(true)} />
    : <span aria-label={`${name} initials`}>{initials}</span>;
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

export function LeaderboardView({ stats, user }: LeaderboardViewProps) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all-time');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardResponse | null>(null);

  const overallAcc = useMemo(() => {
    let correct = 0, total = 0;
    for (const v of Object.values(stats.bySubject)) {
      correct += v.correct;
      total += v.total;
    }
    return total > 0 ? Math.round((correct / total) * 100) : 0;
  }, [stats.bySubject]);

  const myName = user.displayName || 'You';
  const myInitials = getInitials(myName);

  useEffect(() => {
    let cancelled = false;

    async function loadLeaderboard() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          time_filter: timeFilter,
          limit: '15',
        });

        const url = `${API_BASE}/leaderboard?${params.toString()}`;
        const token = await withTimeout(user.getIdToken(true), 10000, 'Timed out refreshing login credentials');
        const res = await withTimeout(
          fetch(url, {
            headers: { Authorization: `Bearer ${token}` },
            credentials: 'include',
          }),
          10000,
          'Leaderboard request timed out'
        );

        if (!res.ok) {
          throw new Error(`Leaderboard request failed (${res.status})`);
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
          setIsRefreshing(false);
        }
      }
    }

    loadLeaderboard();
    return () => {
      cancelled = true;
    };
  }, [refreshNonce, timeFilter, user]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshNonce(v => v + 1);
  };

  const fallbackEntries = useMemo(() => {
    return [{
      name: myName,
      photo_url: user.photoURL,
      initials: myInitials,
      score: stats.xp || 120,
      accuracy: overallAcc,
      streak: stats.streak || 1,
      rank: 1,
      attempts: stats.totalAnswered || 12,
      correct: 0,
      is_me: true,
      color: AVATAR_PALETTES[0],
    }];
  }, [
    myInitials,
    myName,
    user.photoURL,
    overallAcc,
    stats.streak,
    stats.totalAnswered,
    stats.xp,
  ]);

  const allEntries = useMemo(() => {
    if (!leaderboard || !leaderboard.entries.length) return fallbackEntries;

    return leaderboard.entries.map((entry, index) => ({
      ...entry,
      photo_url: entry.is_me ? user.photoURL : entry.photo_url,
      initials: getInitials(entry.is_me ? myName : entry.name),
      is_me: entry.is_me,
      color: AVATAR_PALETTES[index % AVATAR_PALETTES.length],
    }));
  }, [fallbackEntries, leaderboard, myName, user.photoURL]);

  const myEntry = useMemo(() => {
    const found = allEntries.find(e => e.is_me);
    if (found) return found;
    if (leaderboard?.my_entry) {
      return {
        ...leaderboard.my_entry,
        photo_url: user.photoURL,
        initials: myInitials,
        is_me: true,
        color: AVATAR_PALETTES[0],
      };
    }
    return fallbackEntries[0];
  }, [allEntries, fallbackEntries, leaderboard, myInitials, user.photoURL]);

  const myRank = leaderboard?.my_rank || myEntry.rank || 1;
  const totalAspirants = leaderboard?.total_aspirants || allEntries.length || 1;
  const lastUpdatedLabel = formatUpdatedAt(leaderboard?.updated_at);

  // Filter and STRICTLY LIMIT TO TOP 10
  const top10Entries = useMemo(() => {
    let list = [...allEntries];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(e => e.name.toLowerCase().includes(q));
    }
    // Hard cap at exactly 10 contestants
    return list.slice(0, 10);
  }, [allEntries, searchQuery]);

  const isUserInTop10 = useMemo(() => {
    return top10Entries.some(e => e.is_me);
  }, [top10Entries]);

  // Points needed to enter Top 10 if user is outside
  const pointsToTop10 = useMemo(() => {
    if (isUserInTop10 || top10Entries.length < 10) return 0;
    const tenthPerson = top10Entries[9];
    if (tenthPerson && tenthPerson.score >= myEntry.score) {
      return tenthPerson.score - myEntry.score + 10;
    }
    return 25;
  }, [isUserInTop10, myEntry.score, top10Entries]);

  // Percentile calculation
  const topPercentile = useMemo(() => {
    if (totalAspirants <= 1) return 1;
    const pct = Math.max(1, Math.round((myRank / totalAspirants) * 100));
    return pct;
  }, [myRank, totalAspirants]);

  // Top 3 Podium
  const top3 = useMemo(() => {
    const sorted = [...allEntries].sort((a, b) => (a.rank || 0) - (b.rank || 0));
    const first = sorted.find(e => e.rank === 1) || sorted[0];
    const second = sorted.find(e => e.rank === 2) || sorted[1];
    const third = sorted.find(e => e.rank === 3) || sorted[2];
    return { first, second, third };
  }, [allEntries]);

  if (loading && !leaderboard) {
    return <LeaderboardSkeleton />;
  }

  return (
    <div className="pro-lb-shell">
      {/* ── Hero Banner ────────────────────────────────────────────────────────── */}
      <div className="pro-lb-hero">
        <div className="pro-lb-badge">
          <span className="pro-lb-live-dot" />
          <span>Live Rankings • All-India Standings</span>
        </div>

        <div className="pro-lb-title-row">
          <div>
            <h1 className="pro-lb-title">Aspirant Standings</h1>
            <p className="pro-lb-subtitle">
              Official Top 10 Hall of Fame computed from practice accuracy, test scores & daily study streaks.
            </p>
          </div>

          <div className="pro-lb-meta-status">
            <span>{totalAspirants.toLocaleString()} Active Aspirants</span>
            <span>•</span>
            <span>Updated {lastUpdatedLabel}</span>
          </div>
        </div>
      </div>

      {/* ── Filter & Search Controls Bar ────────────────────────────────────────── */}
      <div className="pro-lb-controls-bar">
        {/* Time Tabs */}
        <div className="pro-lb-time-tabs">
          {TIME_FILTER_TABS.map(tab => (
            <button
              key={tab.value}
              type="button"
              className="pro-lb-time-tab"
              data-active={timeFilter === tab.value}
              onClick={() => setTimeFilter(tab.value)}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="pro-lb-search-wrap">
          <Search size={14} className="pro-lb-search-icon" />
          <input
            type="text"
            className="pro-lb-search-input"
            placeholder="Search Top 10 rankers..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
          />
        </div>

        {/* Refresh */}
        <button
          type="button"
          className={`pro-lb-refresh-btn ${isRefreshing ? 'spinning' : ''}`}
          onClick={handleRefresh}
          title="Refresh rankings"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {/* ── Personal Standing Spotlight Banner ──────────────────────────────────── */}
      <div className="pro-lb-spotlight">
        <div className="pro-lb-spotlight-rank-box">
          {myRank === 1 ? (
            <div className="pro-lb-champ-trophy-wrap">
              <Trophy size={36} className="pro-lb-champ-trophy-svg" />
              <span className="pro-lb-champ-tag">CHAMPION</span>
              <span className="pro-lb-spotlight-rank-num">1</span>
            </div>
          ) : (
            <div className="pro-lb-champ-trophy-wrap">
              <span className="pro-lb-spotlight-rank-label">YOUR RANK</span>
              <div className="pro-lb-rank-row-num">
                {myRank === 2 ? (
                  <Medal size={22} color="#cbd5e1" />
                ) : myRank === 3 ? (
                  <Medal size={22} color="#f97316" />
                ) : (
                  <Trophy size={20} color="#38bdf8" />
                )}
                <span className="pro-lb-spotlight-rank-num">{myRank}</span>
              </div>
              <span className="pro-lb-spotlight-rank-percentile">Top {topPercentile}%</span>
            </div>
          )}
        </div>

        <div className="pro-lb-spotlight-user">
          <div className="pro-lb-spotlight-avatar"><LeaderboardAvatar src={user.photoURL} initials={myInitials} name={myName} /></div>
          <div className="pro-lb-spotlight-info">
            <div className="pro-lb-spotlight-badge-row">
              {myRank === 1 ? (
                <span className="pro-lb-league-tag diamond">
                  👑 Reigning Champion
                </span>
              ) : myRank <= 3 ? (
                <span className="pro-lb-league-tag gold">
                  🏆 Podium Finisher
                </span>
              ) : myRank <= 10 ? (
                <span className="pro-lb-league-tag diamond">
                  💎 Top 10 Elite
                </span>
              ) : (
                <span className="pro-lb-league-tag silver">
                  🥈 Silver League
                </span>
              )}
            </div>
            <h3 className="pro-lb-spotlight-name">{myName}</h3>
            <p className="pro-lb-spotlight-desc">
              {myRank === 1
                ? 'Leading the entire national cohort at Rank 1! Maintain your streak.'
                : isUserInTop10
                ? `You are in the Top 10 Hall of Fame at Rank ${myRank}! Keep climbing.`
                : `Need +${pointsToTop10} XP to break into the Top 10 Hall of Fame.`}
            </p>
          </div>
        </div>

        <div className="pro-lb-spotlight-stats">
          <div className="pro-lb-stat-pill">
            <span className="pro-lb-stat-pill-label">
              <Zap size={11} /> Total XP
            </span>
            <span className="pro-lb-stat-pill-val">{myEntry.score.toLocaleString()}</span>
          </div>

          <div className="pro-lb-stat-pill">
            <span className="pro-lb-stat-pill-label">
              <Target size={11} /> Accuracy
            </span>
            <span
              className="pro-lb-stat-pill-val"
              style={{
                color:
                  myEntry.accuracy >= 75
                    ? '#10b981'
                    : myEntry.accuracy >= 50
                    ? '#f59e0b'
                    : 'var(--text)',
              }}
            >
              {myEntry.accuracy > 0 ? `${myEntry.accuracy}%` : '—'}
            </span>
          </div>

          <div className="pro-lb-stat-pill">
            <span className="pro-lb-stat-pill-label">
              <Flame size={11} /> Streak
            </span>
            <span className="pro-lb-stat-pill-val" style={{ color: '#f97316' }}>
              {myEntry.streak || stats.streak || 1}d
            </span>
          </div>

          <div className="pro-lb-stat-pill">
            <span className="pro-lb-stat-pill-label">
              <BookOpen size={11} /> Solved
            </span>
            <span className="pro-lb-stat-pill-val">{myEntry.attempts || stats.totalAnswered || 0}</span>
          </div>
        </div>
      </div>

      {/* ── Champions Olympic Podium (Top 3 Glory Zone) ───────────────────────── */}
      {top3.first && top3.second && top3.third && (
        <div className="pro-lb-podium-wrap">
          <div className="pro-lb-podium-header">
            <Trophy size={16} />
            <span>Top 3 Champions Podium</span>
          </div>

          <div className="pro-lb-podium-grid">
            {/* 2nd Place (Silver) */}
            <div className="pro-lb-podium-card silver">
              <div
                className="pro-lb-podium-avatar"
                style={{
                  background: top3.second.is_me
                    ? 'linear-gradient(135deg, #6366f1, #2563eb)'
                    : top3.second.color,
                }}
              >
                <LeaderboardAvatar src={top3.second.photo_url} initials={top3.second.initials} name={top3.second.is_me ? myName : top3.second.name} />
              </div>
              <div className="pro-lb-podium-name">
                {top3.second.is_me ? 'You' : top3.second.name}
              </div>
              <div className="pro-lb-podium-chips">
                <span className="pro-lb-podium-score-chip">
                  {top3.second.score.toLocaleString()} XP
                </span>
                <span className="pro-lb-podium-acc-chip">
                  {top3.second.accuracy}% Acc
                </span>
              </div>
              <div className="pro-lb-podium-base">
                <Medal size={22} color="#cbd5e1" />
                <span className="pro-lb-podium-rank-text">2nd Place</span>
              </div>
            </div>

            {/* 1st Place (Gold / Champion with Crown & Trophy) */}
            <div className="pro-lb-podium-card gold">
              <Crown size={28} className="pro-lb-crown-icon" color="#facc15" />
              <div
                className="pro-lb-podium-avatar"
                style={{
                  background: top3.first.is_me
                    ? 'linear-gradient(135deg, #6366f1, #2563eb)'
                    : top3.first.color,
                }}
              >
                <LeaderboardAvatar src={top3.first.photo_url} initials={top3.first.initials} name={top3.first.is_me ? myName : top3.first.name} />
              </div>
              <div className="pro-lb-podium-name">
                {top3.first.is_me ? 'You' : top3.first.name}
              </div>
              <div className="pro-lb-podium-chips">
                <span className="pro-lb-podium-score-chip">
                  {top3.first.score.toLocaleString()} XP
                </span>
                <span className="pro-lb-podium-acc-chip">
                  {top3.first.accuracy}% Acc
                </span>
              </div>
              <div className="pro-lb-podium-base">
                <Trophy size={26} color="#eab308" />
                <span className="pro-lb-podium-rank-text">1st Champion</span>
              </div>
            </div>

            {/* 3rd Place (Bronze) */}
            <div className="pro-lb-podium-card bronze">
              <div
                className="pro-lb-podium-avatar"
                style={{
                  background: top3.third.is_me
                    ? 'linear-gradient(135deg, #6366f1, #2563eb)'
                    : top3.third.color,
                }}
              >
                <LeaderboardAvatar src={top3.third.photo_url} initials={top3.third.initials} name={top3.third.is_me ? myName : top3.third.name} />
              </div>
              <div className="pro-lb-podium-name">
                {top3.third.is_me ? 'You' : top3.third.name}
              </div>
              <div className="pro-lb-podium-chips">
                <span className="pro-lb-podium-score-chip">
                  {top3.third.score.toLocaleString()} XP
                </span>
                <span className="pro-lb-podium-acc-chip">
                  {top3.third.accuracy}% Acc
                </span>
              </div>
              <div className="pro-lb-podium-base">
                <Medal size={22} color="#ea580c" />
                <span className="pro-lb-podium-rank-text">3rd Place</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Main Layout: Top 10 Table + Right Sidebar ─────────────────────────── */}
      <div className="pro-lb-layout">
        {/* Left: Top 10 Table Card */}
        <div>
          <div className="pro-lb-table-card">
            {/* Table Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '14px 18px',
                borderBottom: '1px solid var(--border)',
                background: 'var(--bg-alt)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Trophy size={16} color="#eab308" />
                <span style={{ fontSize: 13, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Top 10 Hall of Fame
                </span>
              </div>
              <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)' }}>
                Showing 10 Elite Aspirants
              </span>
            </div>

            <div className="pro-lb-table-head">
              <div>Rank</div>
              <div>Aspirant</div>
              <div style={{ textAlign: 'right' }}>Streak</div>
              <div style={{ textAlign: 'right' }}>Accuracy</div>
              <div style={{ textAlign: 'right' }}>Total XP</div>
            </div>

            {/* Exactly 10 Rows */}
            {top10Entries.map((e, index) => {
              const rank = e.rank || index + 1;
              const isMe = e.is_me;
              const accClass =
                e.accuracy >= 75 ? 'high' : e.accuracy >= 50 ? 'med' : 'low';

              return (
                <div
                  key={`${rank}-${e.name}`}
                  className={`pro-lb-row ${isMe ? 'is-me' : ''}`}
                >
                  {/* Rank Badge with Trophy for Rank 1 */}
                  <div>
                    {rank === 1 ? (
                      <div className="pro-lb-rank-trophy-gold" title="Rank 1 Champion Trophy">
                        <Trophy size={15} />
                        <span>1</span>
                      </div>
                    ) : rank === 2 ? (
                      <div className="pro-lb-rank-trophy-silver" title="Rank 2 Silver Medal">
                        <Medal size={15} />
                        <span>2</span>
                      </div>
                    ) : rank === 3 ? (
                      <div className="pro-lb-rank-trophy-bronze" title="Rank 3 Bronze Medal">
                        <Medal size={15} />
                        <span>3</span>
                      </div>
                    ) : (
                      <div className="pro-lb-rank-badge rank-norm">{rank}</div>
                    )}
                  </div>

                  {/* Aspirant Details */}
                  <div className="pro-lb-aspirant-cell">
                    <div
                      className="pro-lb-aspirant-avatar"
                      style={{
                        background: isMe
                          ? 'linear-gradient(135deg, #6366f1, #2563eb)'
                          : e.color,
                        border: isMe ? '2px solid #2563eb' : 'none',
                      }}
                    >
                      <LeaderboardAvatar src={e.photo_url} initials={e.initials} name={isMe ? myName : e.name} />
                    </div>
                    <div className="pro-lb-aspirant-meta">
                      <div className="pro-lb-aspirant-name">
                        <span>{isMe ? 'You' : e.name}</span>
                        {isMe && <span className="pro-lb-you-tag">You</span>}
                      </div>
                    </div>
                  </div>

                  {/* Streak */}
                  <div className="pro-lb-streak-cell">
                    <Flame size={13} />
                    <span>{e.streak || 1}d</span>
                  </div>

                  {/* Accuracy */}
                  <div className="pro-lb-accuracy-cell">
                    <span className={`pro-lb-acc-badge ${accClass}`}>
                      {e.accuracy > 0 ? `${e.accuracy}%` : '—'}
                    </span>
                  </div>

                  {/* Total XP Score */}
                  <div className="pro-lb-score-cell">
                    {e.score.toLocaleString()} XP
                  </div>
                </div>
              );
            })}
          </div>

          {/* If current user is outside Top 10, show a dedicated motivating card */}
          {!isUserInTop10 && (
            <div className="pro-lb-user-out-of-10-card">
              <div className="pro-lb-out-rank-badge">{myRank}</div>
              <div className="pro-lb-out-info">
                <strong>You are currently Rank {myRank}</strong>
                <span>
                  Earn +{pointsToTop10} XP to break into the Top 10 Hall of Fame!
                </span>
              </div>
              <div className="pro-lb-out-score">{myEntry.score.toLocaleString()} XP</div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Rules, Leagues & Stats */}
        <div className="pro-lb-sidebar">
          {/* League Rules Card */}
          <div className="pro-lb-side-card">
            <h4 className="pro-lb-side-title">
              <Award size={16} />
              <span>League Tiers</span>
            </h4>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon" style={{ color: '#0284c7' }}>💎</div>
              <div className="pro-lb-rule-text">
                <strong>Diamond League</strong>
                Ranks 1 to 10 (Top 1% Hall of Fame)
              </div>
            </div>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon" style={{ color: '#ca8a04' }}>🥇</div>
              <div className="pro-lb-rule-text">
                <strong>Gold League</strong>
                Ranks 11 to 50 (Strong contenders)
              </div>
            </div>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon" style={{ color: '#64748b' }}>🥈</div>
              <div className="pro-lb-rule-text">
                <strong>Silver League</strong>
                Rank 51 and above
              </div>
            </div>
          </div>

          {/* Point Scoring Mechanics */}
          <div className="pro-lb-side-card">
            <h4 className="pro-lb-side-title">
              <Zap size={16} />
              <span>How Points Work</span>
            </h4>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon">🎯</div>
              <div className="pro-lb-rule-text">
                <strong>+10 XP per Correct Answer</strong>
                Practice & test series questions
              </div>
            </div>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon">⚡</div>
              <div className="pro-lb-rule-text">
                <strong>+5 XP Accuracy Bonus</strong>
                When session accuracy exceeds 80%
              </div>
            </div>
            <div className="pro-lb-rule-item">
              <div className="pro-lb-rule-icon">🔥</div>
              <div className="pro-lb-rule-text">
                <strong>+20 XP Daily Streak</strong>
                Consistency multiplier every active day
              </div>
            </div>
          </div>

          {/* Competition Board Stats */}
          <div className="pro-lb-side-card">
            <h4 className="pro-lb-side-title">
              <Users size={16} />
              <span>Board Overview</span>
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-sec)' }}>Active Aspirants</span>
                <span style={{ fontWeight: 800 }}>{totalAspirants.toLocaleString()}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-sec)' }}>Competition Scope</span>
                <span style={{ fontWeight: 800 }}>All-India Open</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-sec)' }}>Hall of Fame Cap</span>
                <span style={{ fontWeight: 800, color: 'var(--blue)' }}>Top 10 Ranks</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
