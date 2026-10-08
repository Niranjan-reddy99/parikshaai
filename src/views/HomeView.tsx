import React, { useState } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  Sparkles,
  Target,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats } from '../lib/stats';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';

interface HomeViewProps {
  catalogSummary: CatalogSummary | null;
  commissionMap: CommissionMap;
  openCommission?: (c: string) => void;
  openExam: (examName: string, commission: string, examType: string, preferredYear?: number) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
  setView: (v: View) => void;
  openQuestionBankHome: () => void;
  openFeedWithSubject?: (subject: string) => void;
  stats: UserStats;
  userDisplayName: string | null;
  userId: string;
}

const ORDERED_COMMISSIONS = ['UPSC', 'APPSC', 'TSPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];

const COMMISSION_META: Record<string, { gradient: string; label: string }> = {
  UPSC:    { gradient: 'linear-gradient(135deg,#0d9488,#14b8a6)', label: 'Civil Services' },
  APPSC:   { gradient: 'linear-gradient(135deg,#064e3b,#059669)', label: 'Andhra Pradesh' },
  TSPSC:   { gradient: 'linear-gradient(135deg,#4c1d95,#7c3aed)', label: 'Telangana' },
  TSLPRB:  { gradient: 'linear-gradient(135deg,#1e4d3b,#0891b2)', label: 'TS Police' },
  APSLPRB: { gradient: 'linear-gradient(135deg,#0f4c81,#0369a1)', label: 'AP Police' },
  APHC:    { gradient: 'linear-gradient(135deg,#1a237e,#3949ab)', label: 'AP High Court' },
  TSHC:    { gradient: 'linear-gradient(135deg,#4a148c,#7b1fa2)', label: 'TS High Court' },
  SSC:     { gradient: 'linear-gradient(135deg,#92400e,#d97706)', label: 'Staff Selection' },
  IBPS:    { gradient: 'linear-gradient(135deg,#1e3a5f,#3b82f6)', label: 'Banking' },
  RRB:     { gradient: 'linear-gradient(135deg,#7f1d1d,#dc2626)', label: 'Railways' },
  AP:      { gradient: 'linear-gradient(135deg,#134e4a,#14b8a6)', label: 'AP Govt' },
  TS:      { gradient: 'linear-gradient(135deg,#4a044e,#a21caf)', label: 'TS Govt' },
};

interface SubjectCardInfo {
  num: number;
  name: string;
  feedSubject: string;
  keys: string[];
  color: string;
  bg: string;
  softBg: string;
  weightage: string;
  topics: string;
  qsCount: string;
  isSpecial?: boolean;
}

const CANONICAL_SUBJECTS: SubjectCardInfo[] = [
  {
    num: 1,
    name: 'Polity & Governance',
    feedSubject: 'Polity',
    keys: ['polity', 'governance', 'constitu'],
    color: '#0d9488',
    bg: '#ecfdf5',
    softBg: 'rgba(13,148,136,0.08)',
    weightage: 'High Yield • 15–18 Qs',
    topics: 'Preamble, Fundamental Rights & Parliament',
    qsCount: 'Explore verified PYQs',
  },
  {
    num: 2,
    name: 'Indian Economy',
    feedSubject: 'Economy',
    keys: ['economy', 'economic', 'finance'],
    color: '#c2410c',
    bg: '#ffedd5',
    softBg: 'rgba(194,65,12,0.08)',
    weightage: 'High Yield • 14–16 Qs',
    topics: 'Monetary Policy, Inflation, Budget & Schemes',
    qsCount: 'Explore verified PYQs',
  },
  {
    num: 3,
    name: 'Environment & Ecology',
    feedSubject: 'Environment',
    keys: ['environment', 'ecology', 'enviro'],
    color: '#047857',
    bg: '#d1fae5',
    softBg: 'rgba(4,120,87,0.08)',
    weightage: 'Top Yield • 16–20 Qs',
    topics: 'Biodiversity, Climate Change, Ramsar & Wildlife',
    qsCount: 'Explore verified PYQs',
  },
  {
    num: 4,
    name: 'History & Culture',
    feedSubject: 'History',
    keys: ['history', 'culture', 'art'],
    color: '#92400e',
    bg: '#fef3c7',
    softBg: 'rgba(146,64,14,0.08)',
    weightage: 'Core GS-I • 12–15 Qs',
    topics: 'Ancient, Medieval, Modern & Art Heritage',
    qsCount: 'Explore verified PYQs',
  },
  {
    num: 5,
    name: 'Geography',
    feedSubject: 'Geography',
    keys: ['geography', 'geo'],
    color: '#0284c7',
    bg: '#e0f2fe',
    softBg: 'rgba(2,132,199,0.08)',
    weightage: 'Concepts • 10–14 Qs',
    topics: 'Physical, Indian, Economic & World Maps',
    qsCount: 'Explore verified PYQs',
  },
  {
    num: 6,
    name: 'Science & Technology',
    feedSubject: 'Science & Technology',
    keys: ['science', 'tech', 'biology', 'physics', 'chemistry'],
    color: '#7c3aed',
    bg: '#ede9fe',
    softBg: 'rgba(124,58,237,0.08)',
    weightage: 'Applied • 10–12 Qs',
    topics: 'Space, Biotechnology, AI, Defense & Health',
    qsCount: 'Explore verified PYQs',
  },
];

// ── SuperKalam-Style Sleek Monthly Calendar Widget ───────────────────────────
function MonthCalendarWidget({ dailyActivity }: { dailyActivity: Record<string, number> }) {
  const [viewDate, setViewDate] = useState(() => new Date());

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const monthName = viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const firstDayIndex = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();

  const today = new Date();
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDate = today.getDate();

  const cells: {
    day: number;
    isCurrentMonth: boolean;
    isToday?: boolean;
    dateStr: string;
    count: number;
  }[] = [];

  // Previous month trailing days
  for (let i = firstDayIndex - 1; i >= 0; i--) {
    cells.push({
      day: daysInPrevMonth - i,
      isCurrentMonth: false,
      dateStr: '',
      count: 0,
    });
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const monthStr = String(month + 1).padStart(2, '0');
    const dayStr = String(d).padStart(2, '0');
    const dateStr = `${year}-${monthStr}-${dayStr}`;
    cells.push({
      day: d,
      isCurrentMonth: true,
      isToday: isCurrentMonth && d === todayDate,
      dateStr,
      count: dailyActivity[dateStr] || 0,
    });
  }

  // Next month leading days to complete 5 or 6 rows (35 or 42 cells)
  const targetCells = cells.length > 35 ? 42 : 35;
  const remaining = targetCells - cells.length;
  for (let i = 1; i <= remaining; i++) {
    cells.push({
      day: i,
      isCurrentMonth: false,
      dateStr: '',
      count: 0,
    });
  }

  const prevMonth = () => setViewDate(new Date(year, month - 1, 1));
  const nextMonth = () => setViewDate(new Date(year, month + 1, 1));

  return (
    <div style={{ marginTop: 6 }}>
      {/* Month Navigation Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <button
          type="button"
          onClick={prevMonth}
          style={{
            background: 'none',
            border: 'none',
            padding: 4,
            cursor: 'pointer',
            color: 'var(--text-tert, #64748b)',
            display: 'flex',
            alignItems: 'center',
            borderRadius: 6,
          }}
          aria-label="Previous month"
        >
          <ChevronLeft size={16} />
        </button>
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #0f172a)' }}>
          {monthName}
        </span>
        <button
          type="button"
          onClick={nextMonth}
          style={{
            background: 'none',
            border: 'none',
            padding: 4,
            cursor: 'pointer',
            color: 'var(--text-tert, #64748b)',
            display: 'flex',
            alignItems: 'center',
            borderRadius: 6,
          }}
          aria-label="Next month"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      {/* Weekday Headers */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2, marginBottom: 6, textAlign: 'center' }}>
        {['Su', 'M', 'T', 'W', 'Th', 'F', 'S'].map((wd, i) => (
          <span key={i} style={{ fontSize: 10.5, fontWeight: 750, color: 'var(--text-tert, #94a3b8)' }}>
            {wd}
          </span>
        ))}
      </div>

      {/* Calendar Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
        {cells.map((cell, idx) => {
          const hasSolved = cell.count > 0;
          return (
            <div
              key={idx}
              title={cell.isCurrentMonth ? `${cell.day} ${monthName}: ${cell.count} questions solved` : undefined}
              style={{
                height: 28,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 8,
                fontSize: 11.5,
                fontWeight: cell.isToday ? 800 : cell.isCurrentMonth ? 600 : 400,
                color: !cell.isCurrentMonth
                  ? 'var(--text-muted, #cbd5e1)'
                  : cell.isToday
                  ? '#0d9488'
                  : hasSolved
                  ? '#047857'
                  : 'var(--text, #1e293b)',
                background: cell.isToday
                  ? 'rgba(13, 148, 136, 0.12)'
                  : hasSolved
                  ? 'rgba(16, 185, 129, 0.12)'
                  : 'transparent',
                border: cell.isToday
                  ? '1.5px solid #0d9488'
                  : hasSolved
                  ? '1px solid rgba(16, 185, 129, 0.3)'
                  : '1px solid transparent',
                transition: 'all 0.15s ease',
              }}
            >
              {cell.day}
            </div>
          );
        })}
      </div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          marginTop: 12,
          paddingTop: 10,
          borderTop: '1px solid var(--border, #f1f5f9)',
          fontSize: 10.5,
          color: 'var(--text-tert, #64748b)',
          fontWeight: 650,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981' }} />
          Quiz attempted
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f59e0b' }} />
          In Progress
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#cbd5e1' }} />
          Not started
        </span>
      </div>
    </div>
  );
}

function GoalsModal({
  dailyGoal,
  targetCommission,
  commissions,
  onSave,
  onClose,
}: {
  dailyGoal: number;
  targetCommission: string;
  commissions: string[];
  onSave: (goal: number, commission: string) => void;
  onClose: () => void;
}) {
  const [goal, setGoal] = useState(dailyGoal);
  const [commission, setCommission] = useState(targetCommission);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(5px)',
        zIndex: 250,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg, #ffffff)',
          borderRadius: 20,
          padding: 24,
          width: 'min(360px, calc(100vw - 32px))',
          boxShadow: '0 24px 48px -12px rgba(0,0,0,0.2)',
          border: '1px solid var(--border, #e2e8f0)',
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text, #0f172a)', marginBottom: 4 }}>
          Update Prep Settings
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--text-tert, #64748b)', marginBottom: 20 }}>
          Set your target commission and daily question goal.
        </div>

        <label style={{ display: 'block', marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 750, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
            Target Commission
          </div>
          <select
            value={commission}
            onChange={e => setCommission(e.target.value)}
            style={{
              width: '100%',
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--border, #e2e8f0)',
              background: 'var(--bg-alt, #f8fafc)',
              fontSize: 13,
              fontFamily: 'inherit',
              color: 'var(--text, #0f172a)',
              fontWeight: 600,
            }}
          >
            {commissions.map(c => (
              <option key={c} value={c}>
                {getCommissionMark(c)} - {c} ({COMMISSION_META[c]?.label || c})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: 'block', marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 750, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
            Daily Target (Questions)
          </div>
          <select
            value={goal}
            onChange={e => setGoal(Number(e.target.value))}
            style={{
              width: '100%',
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--border, #e2e8f0)',
              background: 'var(--bg-alt, #f8fafc)',
              fontSize: 13,
              fontFamily: 'inherit',
              color: 'var(--text, #0f172a)',
              fontWeight: 600,
            }}
          >
            {[10, 15, 20, 25, 30, 40, 50].map(g => (
              <option key={g} value={g}>
                {g} questions/day
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              padding: '9px 0',
              borderRadius: 10,
              border: '1px solid var(--border, #e2e8f0)',
              background: 'transparent',
              fontSize: 12.5,
              fontWeight: 700,
              color: 'var(--text-sec, #64748b)',
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(goal, commission)}
            style={{
              flex: 1,
              padding: '9px 0',
              borderRadius: 10,
              border: 'none',
              background: '#0d9488',
              fontSize: 12.5,
              fontWeight: 750,
              color: '#ffffff',
              cursor: 'pointer',
              fontFamily: 'inherit',
              boxShadow: '0 4px 12px rgba(13,148,136,0.35)',
            }}
          >
            Save Target
          </button>
        </div>
      </div>
    </div>
  );
}

export function HomeView({
  catalogSummary,
  commissionMap,
  openCommission,
  startPractice: _startPractice,
  startCommissionPractice,
  openExam: _openExam,
  setView,
  openQuestionBankHome,
  openFeedWithSubject,
  stats,
  userDisplayName,
  userId,
}: HomeViewProps) {
  const [hoveredCommission, setHoveredCommission] = useState<string | null>(null);
  const [hoveredSubject, setHoveredSubject] = useState<number | null>(null);
  const [showGoals, setShowGoals] = useState(false);
  const celebrateOpen = useDailyOpenCelebration(userId);

  const firstName = userDisplayName?.split(' ')[0] || 'Aspirant';

  const [dailyGoal, setDailyGoal] = useState(() =>
    parseInt(localStorage.getItem(`pyq_dailygoal_${userId}`) || '20', 10)
  );
  const [targetCommission, setTargetCommission] = useState(() =>
    localStorage.getItem(`pyq_targetcommission_${userId}`) || 'UPSC'
  );

  const today = new Date().toISOString().split('T')[0];
  const todayCount = stats.dailyActivity?.[today] || 0;
  const goalPct = Math.min(100, Math.round((todayCount / dailyGoal) * 100));
  const remainingToday = Math.max(dailyGoal - todayCount, 0);

  const totals = Object.values(stats.bySubject || {}).reduce(
    (acc, s) => ({ correct: acc.correct + s.correct, total: acc.total + s.total }),
    { correct: 0, total: 0 },
  );
  const overallAccuracy = totals.total > 0 ? Math.round((totals.correct / totals.total) * 100) : 0;

  // Strongest / weakest subject from stats
  const subjectEntries = Object.entries(stats.bySubject || {})
    .filter(([, v]) => v.total >= 5)
    .map(([name, v]) => ({ name, pct: Math.round((v.correct / v.total) * 100) }));
  const strongest = subjectEntries.length > 0
    ? subjectEntries.reduce((a, b) => (a.pct >= b.pct ? a : b))
    : null;
  const weakest = subjectEntries.length > 0
    ? subjectEntries.reduce((a, b) => (a.pct <= b.pct ? a : b))
    : null;

  const lastSubject = stats.recentAttempts?.[0]?.subject;
  const hasActivityToday = todayCount > 0;

  // Commission list
  const summaryCommissions = catalogSummary?.commissions || [];
  const commissions = (summaryCommissions.length
    ? summaryCommissions.map(item => item.commission)
    : Object.keys(commissionMap)
  ).sort((a, b) => {
    const ai = ORDERED_COMMISSIONS.indexOf(a), bi = ORDERED_COMMISSIONS.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1; if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
  const summaryByCommission = new Map(summaryCommissions.map(item => [item.commission, item]));
  const commissionStats = commissions.map(c => {
    const summary = summaryByCommission.get(c);
    if (summary) {
      return {
        commission: c,
        totalQs: summary.questions,
        yearCount: summary.years,
        papers: summary.papers,
        meta: COMMISSION_META[c] || { gradient: 'linear-gradient(135deg,#334155,#64748b)', label: summary.full_name },
        label: summary.full_name,
      };
    }
    const exams = commissionMap[c] || {};
    const totalQs = Object.values(exams).reduce((s, e) => s + e.count, 0);
    const allYears = [...new Set(Object.values(exams).flatMap(e => e.years))].sort((a, b) => b - a);
    const papers = Object.keys(exams).length;
    return { commission: c, totalQs, yearCount: allYears.length, papers, meta: COMMISSION_META[c], label: COMMISSION_META[c]?.label || c };
  });

  // Next step card content
  const nextStep = (() => {
    if (goalPct >= 100) {
      return {
        chip: 'Target Reached',
        heading: `Daily ${targetCommission} Target Accomplished!`,
        sub: `You've solved ${todayCount} questions today with strong consistency. Continue with a bonus round to push your rank further.`,
        primaryLabel: `Practice bonus questions`,
        primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
        secondaryLabel: `${todayCount}/${dailyGoal} completed`,
      };
    }
    if (hasActivityToday && lastSubject) {
      return {
        chip: 'In Progress',
        heading: `Continue ${targetCommission} Prep Session`,
        sub: `You are on a roll! Just ${remainingToday} more question${remainingToday === 1 ? '' : 's'} needed to lock in today's target.`,
        primaryLabel: 'Resume practice',
        primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
        secondaryLabel: `${todayCount}/${dailyGoal} done`,
      };
    }
    return {
      chip: 'Daily Strategy Focus',
      heading: `Practice ${targetCommission} Prelims Questions`,
      sub: `Solve ${dailyGoal} curated PYQs calibrated for ${COMMISSION_META[targetCommission]?.label || targetCommission} pattern. Train exam intuition and avoid traps.`,
      primaryLabel: `Start practicing (${dailyGoal} Qs)`,
      primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
      secondaryLabel: `Target: ${dailyGoal} questions`,
    };
  })();

  const handleSaveGoals = (goal: number, commission: string) => {
    setDailyGoal(goal);
    setTargetCommission(commission);
    localStorage.setItem(`pyq_dailygoal_${userId}`, String(goal));
    localStorage.setItem(`pyq_targetcommission_${userId}`, commission);
    setShowGoals(false);
  };

  const dateLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).toUpperCase();

  return (
    <div style={{ position: 'relative', minHeight: '100%', paddingBottom: 40 }}>
      {celebrateOpen && <Confetti />}
      {showGoals && (
        <GoalsModal
          dailyGoal={dailyGoal}
          targetCommission={targetCommission}
          commissions={commissions}
          onSave={handleSaveGoals}
          onClose={() => setShowGoals(false)}
        />
      )}

      {/* ── Main Layout Grid ────────────────────────────────────────────────── */}
      <div
        className="home-layout"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) 310px',
          gap: 24,
          alignItems: 'start',
          fontFamily: 'var(--font-sans)',
        }}
      >
        {/* ── LEFT: Main Content ────────────────────────────────────────────── */}
        <div className="home-main-column">

          {/* Page Header */}
          <div className="home-page-header" style={{ marginBottom: 20 }}>
            <div>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#0d9488',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: 8,
                }}
              >
                {dateLabel}
              </div>
              <h1
                style={{
                  fontSize: 28,
                  fontWeight: 850,
                  color: 'var(--text, #0f172a)',
                  margin: 0,
                  letterSpacing: '-0.025em',
                  lineHeight: 1.15,
                }}
              >
                Welcome back, {firstName}
              </h1>
              <p
                style={{
                  fontSize: 13.5,
                  color: 'var(--text-tert, #64748b)',
                  margin: '6px 0 0',
                  lineHeight: 1.55,
                }}
              >
                Your daily progress, targeted PYQ feeds, and exam strategy — all in one place.
              </p>
            </div>

            {/* Today's Goal Chip */}
            <div
              className="home-readiness-chip"
              onClick={() => setShowGoals(true)}
              style={{
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
              title="Click to edit daily target"
            >
              <span>{todayCount}/{dailyGoal}</span>
              <strong>TODAY'S GOAL</strong>
            </div>
          </div>

          {/* ── Next Step / Today's Focus Card (High Performance Strategy Cockpit) ── */}
          <div
            className="home-focus-card"
            style={{
              background: 'linear-gradient(135deg, #091e28 0%, #0d2836 45%, #081a24 100%)',
              borderRadius: 22,
              padding: '24px 26px',
              marginBottom: 26,
              position: 'relative',
              overflow: 'hidden',
              border: '1px solid rgba(20, 184, 166, 0.35)',
              boxShadow: '0 14px 36px -10px rgba(13, 148, 136, 0.28), 0 0 0 1px rgba(255,255,255,0.06) inset',
            }}
          >
            {/* Ambient teal radiant glow */}
            <div
              style={{
                position: 'absolute',
                right: -60,
                top: -60,
                width: 260,
                height: 260,
                borderRadius: '50%',
                background: 'radial-gradient(circle, rgba(20, 184, 166, 0.26) 0%, rgba(13, 148, 136, 0.08) 45%, transparent 70%)',
                pointerEvents: 'none',
              }}
            />

            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 16, position: 'relative', zIndex: 2 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(20, 184, 166, 0.16)',
                    border: '1px solid rgba(20, 184, 166, 0.35)',
                    fontSize: 10.5,
                    fontWeight: 800,
                    color: '#5eead4',
                    letterSpacing: '0.06em',
                    textTransform: 'uppercase',
                  }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#14b8a6', boxShadow: '0 0 8px #14b8a6' }} />
                  {nextStep.chip}
                </span>

                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.8)',
                  }}
                >
                  {targetCommission} ({COMMISSION_META[targetCommission]?.label || targetCommission})
                </span>
              </div>

              <button
                type="button"
                className="home-text-button"
                onClick={() => setShowGoals(true)}
                style={{
                  fontSize: 12,
                  fontWeight: 650,
                  color: 'rgba(255,255,255,0.7)',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  fontFamily: 'inherit',
                  transition: 'color 0.15s ease',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = '#ffffff')}
                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,0.7)')}
              >
                Edit goals
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 24, alignItems: 'center', position: 'relative', zIndex: 2 }}>
              <div>
                <h2
                  style={{
                    fontSize: 23,
                    fontWeight: 850,
                    color: '#ffffff',
                    margin: '0 0 8px',
                    letterSpacing: '-0.02em',
                    lineHeight: 1.25,
                  }}
                >
                  {nextStep.heading}
                </h2>
                <p
                  style={{
                    fontSize: 13.5,
                    color: 'rgba(255,255,255,0.78)',
                    margin: '0 0 20px',
                    lineHeight: 1.6,
                    maxWidth: 580,
                  }}
                >
                  {nextStep.sub}
                </p>

                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="home-focus-primary"
                    onClick={() => nextStep.primaryAction?.()}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '11px 22px',
                      borderRadius: 12,
                      border: 'none',
                      background: '#ffffff',
                      color: '#0f172a',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      fontFamily: 'inherit',
                      boxShadow: '0 6px 18px rgba(0,0,0,0.22)',
                      transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.transform = 'translateY(-1px)';
                      e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,0,0,0.3)';
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.transform = 'none';
                      e.currentTarget.style.boxShadow = '0 6px 18px rgba(0,0,0,0.22)';
                    }}
                  >
                    <Play size={13} strokeWidth={2.5} fill="#0f172a" />
                    {nextStep.primaryLabel}
                  </button>

                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 12px',
                      borderRadius: 10,
                      background: 'rgba(20, 184, 166, 0.12)',
                      border: '1px solid rgba(20, 184, 166, 0.22)',
                      fontSize: 11.5,
                      fontWeight: 650,
                      color: '#5eead4',
                    }}
                  >
                    <Flame size={12} color="#14b8a6" />
                    <span>{todayCount > 0 ? `${todayCount} completed today` : `${dailyGoal} planned today`}</span>
                  </div>
                </div>
              </div>

              {/* Circular Progress Gauge */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '14px 18px',
                  borderRadius: 16,
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  minWidth: 120,
                  textAlign: 'center',
                }}
              >
                <div style={{ position: 'relative', width: 68, height: 68, marginBottom: 8 }}>
                  <svg width="68" height="68" viewBox="0 0 68 68">
                    <circle
                      cx="34"
                      cy="34"
                      r="28"
                      fill="none"
                      stroke="rgba(255, 255, 255, 0.12)"
                      strokeWidth="5"
                    />
                    <circle
                      cx="34"
                      cy="34"
                      r="28"
                      fill="none"
                      stroke="#14b8a6"
                      strokeWidth="5"
                      strokeDasharray={176}
                      strokeDashoffset={176 - (176 * goalPct) / 100}
                      strokeLinecap="round"
                      transform="rotate(-90 34 34)"
                      style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                    />
                  </svg>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 14,
                      fontWeight: 850,
                      color: '#ffffff',
                    }}
                  >
                    {goalPct}%
                  </div>
                </div>
                <div style={{ fontSize: 11, fontWeight: 750, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {todayCount}/{dailyGoal} Done
                </div>
              </div>
            </div>
          </div>

          {/* ── Practice Library (6 Core Canonical Subjects Grid) ── */}
          <div style={{ marginBottom: 28 }}>
            <div className="home-section-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 750, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3 }}>
                  PRACTICE LIBRARY
                </div>
                <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)' }}>
                  Browse subjects
                </div>
              </div>
              <button
                type="button"
                className="home-link-button"
                onClick={() => openFeedWithSubject ? openFeedWithSubject('') : openQuestionBankHome()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#0d9488',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  fontFamily: 'inherit',
                }}
              >
                Open practice hub <ChevronRight size={14} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 14 }}>
              {CANONICAL_SUBJECTS.map(subj => {
                const hov = hoveredSubject === subj.num;
                return (
                  <div
                    className="home-subject-card"
                    key={subj.num}
                    onMouseEnter={() => setHoveredSubject(subj.num)}
                    onMouseLeave={() => setHoveredSubject(null)}
                    onClick={() => {
                      if (subj.isSpecial) {
                        setView('ai-copilot');
                      } else if (openFeedWithSubject) {
                        openFeedWithSubject(subj.feedSubject);
                      } else {
                        openQuestionBankHome();
                      }
                    }}
                    style={{
                      background: 'var(--bg, #ffffff)',
                      border: `1px solid ${hov ? subj.color : 'var(--border, #e2e8f0)'}`,
                      borderRadius: 18,
                      padding: '16px 18px',
                      cursor: 'pointer',
                      transform: hov ? 'translateY(-3px)' : 'none',
                      boxShadow: hov
                        ? `0 12px 28px -8px ${subj.color}2e, 0 4px 10px -2px rgba(0,0,0,0.04)`
                        : '0 2px 8px -4px rgba(15,23,42,0.06)',
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      minHeight: 144,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <div
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            background: subj.softBg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 18,
                          }}
                        >
                          {subj.isSpecial ? <Sparkles size={18} color="#0d9488" /> : getSubjectEmoji(subj.name)}
                        </div>

                        <span
                          style={{
                            padding: '3px 8px',
                            borderRadius: 999,
                            background: subj.softBg,
                            border: `1px solid ${subj.color}33`,
                            fontSize: 10,
                            fontWeight: 750,
                            color: subj.color,
                            letterSpacing: '0.02em',
                          }}
                        >
                          {subj.weightage}
                        </span>
                      </div>

                      <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 4, lineHeight: 1.3 }}>
                        {subj.name}
                      </div>

                      <div style={{ fontSize: 11.5, color: 'var(--text-tert)', lineHeight: 1.45, marginBottom: 10 }}>
                        {subj.topics}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTop: '1px solid var(--border, #f1f5f9)' }}>
                      <span style={{ fontSize: 11, fontWeight: 750, color: subj.color }}>
                        {subj.qsCount}
                      </span>
                      <ChevronRight
                        size={14}
                        color={hov ? subj.color : 'var(--text-tert)'}
                        style={{ transform: hov ? 'translateX(3px)' : 'none', transition: 'transform 0.15s ease' }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── Commission Library ── */}
          <div>
            <div className="home-section-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 750, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 3 }}>
                  YOUR COMMISSIONS
                </div>
                <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)' }}>
                  All question banks
                </div>
              </div>
              <button
                type="button"
                className="home-link-button"
                onClick={openQuestionBankHome}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: '#0d9488',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  fontFamily: 'inherit',
                }}
              >
                Browse all <ChevronRight size={14} />
              </button>
            </div>

            <div className="home-commission-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))', gap: 14 }}>
              {commissionStats.map(({ commission, totalQs, yearCount, papers, meta, label }) => {
                const hov = hoveredCommission === commission;
                const emblemSrc = getCommissionEmblemSrc(commission);
                const mark = getCommissionMark(commission);
                return (
                  <div
                    className="home-commission-card"
                    key={commission}
                    onClick={() => openCommission ? openCommission(commission) : openQuestionBankHome()}
                    onMouseEnter={() => setHoveredCommission(commission)}
                    onMouseLeave={() => setHoveredCommission(null)}
                    style={{
                      borderRadius: 18,
                      overflow: 'hidden',
                      cursor: 'pointer',
                      background: 'var(--bg, #ffffff)',
                      border: `1px solid ${hov ? '#0d9488' : 'var(--border, #e2e8f0)'}`,
                      transform: hov ? 'translateY(-3px)' : 'none',
                      boxShadow: hov ? '0 14px 30px -12px rgba(13,148,136,0.25)' : '0 2px 8px -4px rgba(15,23,42,0.06)',
                      transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  >
                    <div style={{ height: 4, background: meta?.gradient || '#0d9488' }} />
                    <div style={{ padding: '15px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 14 }}>
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 9,
                            flexShrink: 0,
                            background: emblemSrc ? '#ffffff' : (meta?.gradient || '#0d9488'),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: emblemSrc ? 2 : '0 5px',
                            textAlign: 'center',
                            fontSize: mark.length > 5 ? 7.5 : 9.5,
                            lineHeight: 1,
                            fontWeight: 900,
                            color: '#ffffff',
                            boxShadow: emblemSrc ? 'inset 0 0 0 1px rgba(15,23,42,0.08)' : 'none',
                          }}
                        >
                          {emblemSrc ? (
                            <img
                              src={emblemSrc}
                              alt={`${commission} emblem`}
                              loading="lazy"
                              style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                            />
                          ) : mark}
                        </div>
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text)' }}>{commission}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-tert)', marginTop: 1 }}>{label || meta?.label || commission}</div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 14, paddingTop: 10, borderTop: '1px solid var(--border, #f1f5f9)' }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                            {totalQs >= 1000 ? `${(totalQs / 1000).toFixed(1)}k` : totalQs}
                          </div>
                          <div style={{ fontSize: 9.5, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Qs</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{yearCount}</div>
                          <div style={{ fontSize: 9.5, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>years</div>
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{papers}</div>
                          <div style={{ fontSize: 9.5, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>papers</div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── RIGHT: Sticky Sidebar (Professional & Engaging Widgets) ─────── */}
        <div className="home-sidebar" style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 20 }}>

          {/* Widget 1: A focused daily loop. Uses real learner progress rather
              than unverified social-proof counters. */}
          <div
            style={{
              borderRadius: 20,
              padding: '18px 20px',
              background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.08) 0%, rgba(59, 130, 246, 0.05) 100%)',
              border: '1.5px solid rgba(20, 184, 166, 0.28)',
              boxShadow: '0 8px 24px -6px rgba(13, 148, 136, 0.12)',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{ fontSize: 10.5, fontWeight: 800, color: '#0d9488', letterSpacing: '0.08em', marginBottom: 4 }}>
              TODAY'S STUDY LOOP
            </div>
            <div style={{ fontSize: 15, fontWeight: 850, color: 'var(--text, #0f172a)', marginBottom: 5 }}>
              Build consistency, one useful action at a time
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 12, lineHeight: 1.55, color: 'var(--text-sec, #475569)' }}>
              Your target: {todayCount}/{dailyGoal} {targetCommission} PYQs completed today.
            </p>

            <div style={{ display: 'grid', gap: 8 }}>
              <button
                type="button"
                onClick={() => setView('current-affairs')}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 11px', borderRadius: 12, border: '1px solid rgba(13, 148, 136, 0.24)', background: '#ffffff', color: 'var(--text, #0f172a)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
              >
                <span style={{ width: 30, height: 30, borderRadius: 9, background: 'rgba(13,148,136,0.1)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#0d9488' }}><Calendar size={16} /></span>
                <span style={{ flex: 1 }}><strong style={{ display: 'block', fontSize: 12.5 }}>Review current affairs</strong><small style={{ color: 'var(--text-tert, #64748b)', fontSize: 10.5 }}>Read what matters for your exam</small></span>
                <ChevronRight size={15} color="#0d9488" />
              </button>
              <button
                type="button"
                onClick={() => setView('ai-copilot')}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 11px', borderRadius: 12, border: '1px solid rgba(124,58,237,0.2)', background: '#ffffff', color: 'var(--text, #0f172a)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left' }}
              >
                <span style={{ width: 30, height: 30, borderRadius: 9, background: 'rgba(124,58,237,0.1)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: '#7c3aed' }}><Sparkles size={16} /></span>
                <span style={{ flex: 1 }}><strong style={{ display: 'block', fontSize: 12.5 }}>Ask Pariksha AI</strong><small style={{ color: 'var(--text-tert, #64748b)', fontSize: 10.5 }}>Clarify a doubt or revise a concept</small></span>
                <ChevronRight size={15} color="#7c3aed" />
              </button>
            </div>
          </div>

          {/* Widget 2: Daily Progress Calendar (Exact SuperKalam Finesse) */}
          <div
            className="surface-card home-signals-card"
            style={{
              borderRadius: 20,
              padding: '18px 20px',
              background: 'var(--bg, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              boxShadow: '0 4px 16px -4px rgba(15,23,42,0.05)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 850, color: 'var(--text, #0f172a)' }}>
                Daily Progress
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 750, color: '#f59e0b' }}>
                <Flame size={13} color="#f59e0b" fill="#f59e0b" />
                <span>{stats.streak || 0}d streak</span>
              </div>
            </div>

            <MonthCalendarWidget dailyActivity={stats.dailyActivity || {}} />
          </div>

          {/* Widget 3: Prep Plan Settings & Target Stats */}
          <div
            className="surface-card home-profile-card"
            style={{
              borderRadius: 20,
              padding: '18px 20px',
              background: 'var(--bg, #ffffff)',
              border: '1px solid var(--border, #e2e8f0)',
              boxShadow: '0 4px 16px -4px rgba(15,23,42,0.05)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 10.5, fontWeight: 800, color: '#0d9488', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>
                  PREP PLAN
                </div>
                <div style={{ fontSize: 15, fontWeight: 850, color: 'var(--text, #0f172a)' }}>
                  Tune Today's Focus
                </div>
              </div>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '3px 8px',
                  borderRadius: 999,
                  background: strongest ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)',
                  border: `1px solid ${strongest ? 'rgba(16,185,129,0.25)' : 'rgba(245,158,11,0.25)'}`,
                  fontSize: 10.5,
                  fontWeight: 800,
                  color: strongest ? '#16a34a' : '#d97706',
                  whiteSpace: 'nowrap',
                }}
              >
                <span style={{ width: 5, height: 5, borderRadius: '50%', background: strongest ? '#16a34a' : '#d97706' }} />
                {strongest ? 'Personalized' : 'Active'}
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
              <span style={{ padding: '4px 10px', borderRadius: 999, background: 'rgba(13,148,136,0.1)', color: '#0d9488', fontSize: 11, fontWeight: 800 }}>
                {targetCommission}
              </span>
              <span style={{ padding: '4px 10px', borderRadius: 999, background: 'var(--bg-alt, #f8fafc)', border: '1px solid var(--border, #e2e8f0)', color: 'var(--text-sec, #64748b)', fontSize: 11, fontWeight: 750 }}>
                {dailyGoal} questions/day
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-alt, #f8fafc)', border: '1px solid var(--border, #e2e8f0)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-tert)', marginBottom: 2 }}>Answered</div>
                <div style={{ fontSize: 15, fontWeight: 850, color: '#0d9488' }}>{totals.total}</div>
              </div>
              <div style={{ padding: '8px 10px', borderRadius: 10, background: 'var(--bg-alt, #f8fafc)', border: '1px solid var(--border, #e2e8f0)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-tert)', marginBottom: 2 }}>Accuracy</div>
                <div style={{ fontSize: 15, fontWeight: 850, color: overallAccuracy >= 65 ? '#16a34a' : overallAccuracy > 0 ? '#d97706' : 'var(--text-tert)' }}>
                  {totals.total > 0 ? `${overallAccuracy}%` : '—'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGoals(true)}
              style={{
                width: '100%',
                padding: '8px 0',
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: 10,
                background: 'transparent',
                fontSize: 12,
                fontWeight: 750,
                color: 'var(--text-sec, #64748b)',
                cursor: 'pointer',
                fontFamily: 'inherit',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={e => {
                e.currentTarget.style.borderColor = '#0d9488';
                e.currentTarget.style.color = '#0d9488';
              }}
              onMouseLeave={e => {
                e.currentTarget.style.borderColor = 'var(--border, #e2e8f0)';
                e.currentTarget.style.color = 'var(--text-sec, #64748b)';
              }}
            >
              Update goals
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}
