import { useState } from 'react';
import { ChevronRight, Play, Target, TrendingDown, TrendingUp, Zap } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SprintCard } from '../components/sprint/SprintCard';
import { useDailyTen } from '../lib/daily';

interface HomeViewProps {
  catalogSummary: CatalogSummary | null;
  commissionMap: CommissionMap;
  openCommission?: (c: string) => void;
  openExam: (examName: string, commission: string, examType: string, preferredYear?: number) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
  /** Starts (or continues) today's 10 for the given exam board. */
  startDailyPractice?: (commission: string) => void;
  /** What the home card offers once today's 10 is done (weak subject or upgrade). */
  dailyDoneAction?: (commission: string) => { label: string; detail: string; run: () => void };
  setView: (v: View) => void;
  openQuestionBankHome: () => void;
  openFeedWithSubject?: (subject: string) => void;
  stats: UserStats;
  userDisplayName: string | null;
  userId: string;
}

const ORDERED_COMMISSIONS = ['UPSC', 'APPSC', 'TSPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];

const COMMISSION_META: Record<string, { gradient: string; label: string }> = {
  UPSC:    { gradient: 'linear-gradient(135deg,#1e3a8a,#2563eb)', label: 'Civil Services' },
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

const CANONICAL_SUBJECTS = [
  { num: 1, name: 'History & Culture',     feedSubject: 'History',             keys: ['history', 'culture', 'art'],        color: '#92400e', bg: '#fef3c7', softBg: 'rgba(146,64,14,0.08)' },
  { num: 2, name: 'Polity & Governance',   feedSubject: 'Polity',              keys: ['polity', 'governance', 'constitu'], color: '#1d4ed8', bg: '#dbeafe', softBg: 'rgba(29,78,216,0.08)' },
  { num: 3, name: 'Geography',             feedSubject: 'Geography',           keys: ['geography', 'geo'],                 color: '#065f46', bg: '#d1fae5', softBg: 'rgba(6,95,70,0.08)'   },
  { num: 4, name: 'Indian Economy',        feedSubject: 'Economy',             keys: ['economy', 'economic', 'finance'],   color: '#c2410c', bg: '#ffedd5', softBg: 'rgba(194,65,12,0.08)' },
  { num: 5, name: 'Science & Technology',  feedSubject: 'Science & Technology', keys: ['science', 'tech', 'biology', 'physics', 'chemistry'], color: '#6d28d9', bg: '#ede9fe', softBg: 'rgba(109,40,217,0.08)' },
  { num: 6, name: 'Environment',           feedSubject: 'Environment',         keys: ['environment', 'ecology', 'enviro'], color: '#047857', bg: '#d1fae5', softBg: 'rgba(4,120,87,0.08)'  },
  { num: 7, name: 'Current Affairs',       feedSubject: 'Current Affairs',     keys: ['current', 'affairs', 'news'],       color: '#be185d', bg: '#fce7f3', softBg: 'rgba(190,24,93,0.08)' },
];

function StreakDots({ dailyActivity }: { dailyActivity: Record<string, number> }) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86_400_000);
    const key = localDateStr(d);
    const label = d.toLocaleDateString('en', { weekday: 'short' }).slice(0, 1);
    return { key, label, count: dailyActivity[key] || 0, isToday: i === 6 };
  });
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        {days.map(({ key, label }) => (
          <span key={key} style={{ fontSize: 10, color: 'var(--text-tert)', fontWeight: 600, width: 28, textAlign: 'center' }}>{label}</span>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        {days.map(({ key, count, isToday }) => (
          <div
            key={key}
            title={`${count} questions`}
            style={{
              width: 28, height: 28, borderRadius: 8,
              background: count > 0 ? '#2563eb' : 'var(--bg-canvas)',
              border: isToday ? '2px solid #2563eb' : '2px solid transparent',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.15s',
            }}
          >
            {count > 0 && (
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function GoalsModal({ dailyGoal, targetCommission, commissions, onSave, onClose }: {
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
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.35)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: 'var(--bg)', borderRadius: 20, padding: 24, width: 'min(320px, calc(100vw - 32px))', boxShadow: '0 24px 48px -12px rgba(0,0,0,0.2)', border: '1px solid var(--border)' }}
      >
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Update prep settings</div>
        <div style={{ fontSize: 12, color: 'var(--text-tert)', marginBottom: 20 }}>Set your target commission and daily question goal.</div>
        <label style={{ display: 'block', marginBottom: 14 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Target Commission</div>
          <select
            value={commission}
            onChange={e => setCommission(e.target.value)}
            style={{ width: '100%', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-alt)', fontSize: 13, fontFamily: 'inherit', color: 'var(--text)' }}
          >
            {commissions.map(c => (
              <option key={c} value={c}>
                {getCommissionMark(c)} - {c} ({COMMISSION_META[c]?.label || c})
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: 'block', marginBottom: 20 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>Daily target (questions)</div>
          <select
            value={goal}
            onChange={e => setGoal(Number(e.target.value))}
            style={{ width: '100%', padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-alt)', fontSize: 13, fontFamily: 'inherit', color: 'var(--text)' }}
          >
            {[10, 15, 20, 25, 30, 40, 50].map(g => <option key={g} value={g}>{g} questions/day</option>)}
          </select>
        </label>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={onClose}
            style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1px solid var(--border)', background: 'transparent', fontSize: 12.5, fontWeight: 600, color: 'var(--text-sec)', cursor: 'pointer', fontFamily: 'inherit' }}
          >
            Cancel
          </button>
          <button
            onClick={() => onSave(goal, commission)}
            style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: 'none', background: '#2563eb', fontSize: 12.5, fontWeight: 700, color: '#fff', cursor: 'pointer', fontFamily: 'inherit' }}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function HomeView({
  catalogSummary, commissionMap, openCommission,
  startPractice, startCommissionPractice, startDailyPractice, dailyDoneAction, openExam,
  setView, openQuestionBankHome, openFeedWithSubject,
  stats, userDisplayName, userId,
}: HomeViewProps) {
  const [hoveredCommission, setHoveredCommission] = useState<string | null>(null);
  const [hoveredSubject, setHoveredSubject] = useState<number | null>(null);
  const [showGoals, setShowGoals] = useState(false);
  const celebrateOpen = useDailyOpenCelebration(userId, (stats.totalAnswered || 0) > 0);

  const firstName = userDisplayName?.split(' ')[0] || 'Aspirant';

  const [dailyGoal, setDailyGoal] = useState(() =>
    parseInt(localStorage.getItem(`pyq_dailygoal_${userId}`) || '20', 10)
  );
  const [targetCommission, setTargetCommission] = useState(() =>
    localStorage.getItem(`pyq_targetcommission_${userId}`) || 'UPSC'
  );

  const today = localDateStr();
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
    ? summaryCommissions.map((item) => item.commission)
    : Object.keys(commissionMap)
  ).sort((a, b) => {
    const ai = ORDERED_COMMISSIONS.indexOf(a), bi = ORDERED_COMMISSIONS.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1; if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
  const summaryByCommission = new Map(summaryCommissions.map((item) => [item.commission, item]));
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

  // Next step card content: today's 10 when it has loaded, else the older daily-target card.
  const dailyTen = useDailyTen(userId, targetCommission, Boolean(startDailyPractice && userId));
  const daily = dailyTen.summary;
  const dailyLoadingStep = dailyTen.loading && startDailyPractice ? {
    done: false,
    loading: true,
    chip: "Today's 10",
    heading: `Today's 10 · ${targetCommission}`,
    sub: "Picking today's questions for you…",
    primaryLabel: 'Loading…',
    primaryAction: () => {},
    secondaryLabel: '',
    secondaryAction: null,
  } : null;
  const doneAction = daily?.completed ? dailyDoneAction?.(targetCommission) ?? null : null;
  const dailyStep = daily && startDailyPractice ? (daily.completed ? {
    done: true,
    chip: 'Done',
    heading: "Today's 10 done",
    sub: `${daily.streak > 0 ? `🔥 ${daily.streak}-day streak. ` : ''}A new set of 10 unlocks tomorrow. ${doneAction?.detail ?? `Want more today? Practise extra ${targetCommission} questions.`}`,
    primaryLabel: doneAction?.label ?? 'Practise 20 more',
    primaryAction: doneAction?.run ?? (() => startCommissionPractice?.(targetCommission, 20)),
    secondaryLabel: `${daily.size}/${daily.size} answered`,
    secondaryAction: null,
  } : {
    done: false,
    chip: daily.answered > 0 ? `${daily.answered}/${daily.size}` : "Today's 10",
    heading: `Today's 10 · ${targetCommission}`,
    sub: daily.answered > 0
      ? `${daily.remaining} question${daily.remaining === 1 ? '' : 's'} left. Finish them to keep your streak going.`
      : `10 questions from Polity, History, Economy, Geography, Science and Environment in real ${targetCommission} papers, with revision of past mistakes. About 8 minutes.`,
    primaryLabel: daily.answered > 0 ? `Continue (${daily.remaining} left)` : "Start today's 10",
    primaryAction: () => startDailyPractice(targetCommission),
    secondaryLabel: daily.streak > 0 ? `🔥 ${daily.streak}-day streak` : 'Start your streak today',
    secondaryAction: null,
  }) : null;

  const nextStep: { done?: boolean; loading?: boolean; chip: string; heading: string; sub: string; primaryLabel: string; primaryAction: () => void; secondaryLabel: string; secondaryAction: null } = dailyStep ?? dailyLoadingStep ?? (() => {
    if (goalPct >= 100) {
      return {
        chip: 'Well done',
        heading: 'Daily target reached',
        sub: `You've answered ${todayCount} questions today. Keep practicing ${targetCommission} questions to stay sharp.`,
        primaryLabel: `Practice ${targetCommission} questions`,
        primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
        secondaryLabel: `${todayCount}/${dailyGoal} done`,
        secondaryAction: null,
      };
    }
    if (hasActivityToday && lastSubject) {
      return {
        chip: 'Resume',
        heading: `Continue ${targetCommission} practice`,
        sub: `${remainingToday} more question${remainingToday === 1 ? '' : 's'} to hit today's target.`,
        primaryLabel: 'Resume practice',
        primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
        secondaryLabel: `${todayCount}/${dailyGoal} done`,
        secondaryAction: null,
      };
    }
    return {
      chip: 'Start',
      heading: `Practice ${targetCommission} questions`,
      sub: `Start a custom practice session of ${dailyGoal} random PYQs to hit your target.`,
      primaryLabel: 'Start practicing',
      primaryAction: () => startCommissionPractice?.(targetCommission, dailyGoal),
      secondaryLabel: `Goal: ${dailyGoal} questions`,
      secondaryAction: null,
    };
  })();

  const handleSaveGoals = (goal: number, commission: string) => {
    setDailyGoal(goal);
    setTargetCommission(commission);
    localStorage.setItem(`pyq_dailygoal_${userId}`, String(goal));
    localStorage.setItem(`pyq_targetcommission_${userId}`, commission);
    setShowGoals(false);
  };

  const dateLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div style={{ position: 'relative', minHeight: '100%' }}>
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

      <div className="home-layout" style={{ fontFamily: 'var(--font-sans)' }}>

      {/* ── LEFT: main content ─────────────────────────────────────────── */}
      <div className="home-main-column">

        {/* Page header */}
        <div className="home-page-header" style={{ marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: 8 }}>
              {dateLabel}
            </div>
            <h1 style={{ fontSize: 30, fontWeight: 800, color: 'var(--text)', margin: 0, letterSpacing: '-0.03em', lineHeight: 1.15 }}>
              {totals.total > 0 ? `Welcome back, ${firstName}` : `Welcome, ${firstName}`}
            </h1>
            <p style={{ fontSize: 13, color: 'var(--text-tert)', margin: '6px 0 0', lineHeight: 1.6 }}>
              Your daily progress, bookmarked sessions, and recommended next step — all in one place.
            </p>
          </div>
          <div className="home-readiness-chip">
            <span>{todayCount}/{dailyGoal}</span>
            <strong>Today’s goal</strong>
          </div>
        </div>

        {/* ── Next Step card ── */}
        <div className="home-focus-card" style={{
          background: '#0f172a',
          borderRadius: 20,
          padding: '22px 24px',
          marginBottom: 24,
          position: 'relative',
          overflow: 'hidden',
          border: '1px solid #1e293b',
        }}>
          {/* Subtle glow */}
          <div style={{ position: 'absolute', right: -40, top: -40, width: 180, height: 180, borderRadius: '50%', background: 'radial-gradient(circle, rgba(37,99,235,0.18) 0%, transparent 70%)', pointerEvents: 'none' }} />

          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, position: 'relative' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ fontSize: 10, fontWeight: 800, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                TODAY'S FOCUS
              </div>
              <div style={{
                padding: '3px 10px', borderRadius: 20,
                background: (nextStep.done ?? goalPct >= 100) ? 'rgba(16,185,129,0.18)' : 'rgba(255,255,255,0.1)',
                border: `1px solid ${(nextStep.done ?? goalPct >= 100) ? 'rgba(16,185,129,0.3)' : 'rgba(255,255,255,0.15)'}`,
                fontSize: 11, fontWeight: 700, color: (nextStep.done ?? goalPct >= 100) ? '#34d399' : 'rgba(255,255,255,0.7)',
              }}>
                {nextStep.chip}
              </div>
            </div>
            <button
              className="home-text-button"
              onClick={() => setShowGoals(true)}
              style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.4)', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}
            >
              Edit goals
            </button>
          </div>

          <div style={{ fontSize: 22, fontWeight: 800, color: '#fff', marginBottom: 8, letterSpacing: '-0.02em', lineHeight: 1.25, position: 'relative' }}>
            {nextStep.heading}
          </div>
          <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.55)', marginBottom: 20, lineHeight: 1.6, position: 'relative' }}>
            {nextStep.sub}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', position: 'relative' }}>
            <button
              className="home-focus-primary"
              onClick={() => nextStep.primaryAction?.()}
              disabled={nextStep.loading}
              aria-busy={nextStep.loading || undefined}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '10px 18px', borderRadius: 12, border: 'none',
                background: '#fff', color: '#0f172a',
                fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >
              <Play size={13} strokeWidth={2.5} />
              {nextStep.primaryLabel}
            </button>
            <div className="home-focus-note" style={{
              display: 'inline-flex', alignItems: 'center',
              padding: '10px 16px', borderRadius: 12,
              background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)',
              fontSize: 12.5, fontWeight: 600, color: 'rgba(255,255,255,0.6)',
            }}>
              {nextStep.secondaryLabel}
            </div>
          </div>
        </div>

        {/* ── Daily Sprint ── */}
        <div style={{ marginBottom: 28 }}>
          <SprintCard placement="home-desktop" />
        </div>

        {/* ── Practice Library ── */}
        <div style={{ marginBottom: 28 }}>
          <div className="home-section-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: 3 }}>PRACTICE LIBRARY</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>Browse subjects</div>
            </div>
            <button
              className="home-link-button"
              onClick={() => openFeedWithSubject ? openFeedWithSubject('') : openQuestionBankHome()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}
            >
              Open practice hub <ChevronRight size={14} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
            {CANONICAL_SUBJECTS.map(subj => {
              const hov = hoveredSubject === subj.num;
              return (
                <div
                  className="home-subject-card"
                  key={subj.num}
                  onMouseEnter={() => setHoveredSubject(subj.num)}
                  onMouseLeave={() => setHoveredSubject(null)}
                  onClick={() => openFeedWithSubject ? openFeedWithSubject(subj.feedSubject) : openQuestionBankHome()}
                  style={{
                    background: 'var(--bg)',
                    border: `1px solid ${hov ? subj.color + '44' : 'var(--border)'}`,
                    borderRadius: 16,
                    padding: '16px 16px',
                    cursor: 'pointer',
                    transform: hov ? 'translateY(-2px)' : 'none',
                    boxShadow: hov ? `0 8px 24px -8px ${subj.color}28` : '0 2px 8px -4px rgba(15,23,42,0.06)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{
                      width: 32, height: 32, borderRadius: 10,
                      background: subj.softBg,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 18, fontWeight: 900, color: subj.color,
                      fontVariantNumeric: 'tabular-nums',
                    }}>
                      {getSubjectEmoji(subj.name)}
                    </div>
                    <ChevronRight size={14} color="var(--text-tert)" />
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 4, lineHeight: 1.3 }}>
                    {subj.name}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-tert)' }}>Practice ready</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Commission Library ── */}
        <div>
          <div className="home-section-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.09em', marginBottom: 3 }}>YOUR COMMISSIONS</div>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>All question banks</div>
            </div>
            <button
              className="home-link-button"
              onClick={openQuestionBankHome}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#2563eb', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}
            >
              Browse all <ChevronRight size={14} />
            </button>
          </div>

          <div className="home-commission-grid">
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
                    borderRadius: 16, overflow: 'hidden', cursor: 'pointer',
                    background: 'var(--bg)', border: `1px solid ${hov ? '#94a3b8' : 'var(--border)'}`,
                    transform: hov ? 'translateY(-2px)' : 'none',
                    boxShadow: hov ? '0 12px 28px -16px rgba(15,23,42,0.18)' : '0 2px 8px -4px rgba(15,23,42,0.06)',
                    transition: 'transform 0.15s, box-shadow 0.15s, border-color 0.12s',
                  }}
                >
                  <div style={{ height: 4, background: meta?.gradient || '#475569' }} />
                  <div style={{ padding: '14px 15px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
                      <div style={{
                        width: 30, height: 30, borderRadius: 8, flexShrink: 0,
                        background: emblemSrc ? '#fff' : (meta?.gradient || '#475569'),
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        padding: emblemSrc ? 3 : '0 5px',
                        textAlign: 'center',
                        fontSize: mark.length > 5 ? 7.5 : 9.5,
                        lineHeight: 1,
                        letterSpacing: '0.02em',
                        fontWeight: 900,
                        color: '#fff',
                        boxShadow: emblemSrc ? 'inset 0 0 0 1px rgba(15,23,42,0.08)' : 'none',
                      }}>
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
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{commission}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-tert)', marginTop: 1 }}>{label || meta?.label || commission}</div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 14 }}>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>
                          {totalQs >= 1000 ? `${(totalQs / 1000).toFixed(1)}k` : totalQs}
                        </div>
                        <div style={{ fontSize: 9, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Qs</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{yearCount}</div>
                        <div style={{ fontSize: 9, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>years</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{papers}</div>
                        <div style={{ fontSize: 9, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>papers</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── RIGHT: sticky sidebar ──────────────────────────────────────── */}
      <div className="home-sidebar">

        {/* Profile Context */}
        <div className="surface-card home-profile-card" style={{ borderRadius: 20, padding: '18px 20px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14, marginBottom: 14 }}>
            <div>
              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--blue)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                Prep plan
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', lineHeight: 1.25 }}>
                Tune Today's Focus
              </div>
            </div>
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '5px 9px', borderRadius: 999,
              background: strongest ? 'var(--green-soft)' : 'var(--warn-soft)',
              border: `1px solid ${strongest ? 'rgba(15,159,140,0.2)' : 'rgba(212,138,23,0.22)'}`,
              fontSize: 11, fontWeight: 800,
              color: strongest ? 'var(--green)' : 'var(--warn)',
              whiteSpace: 'nowrap',
            }}>
              <span className={strongest ? undefined : 'status-dot-live'} style={{ width: 6, height: 6, borderRadius: '50%', background: strongest ? 'var(--green)' : 'var(--warn)' }} />
              {strongest ? 'Personalized' : 'Set up'}
            </span>
          </div>

          <p style={{ fontSize: 12.5, color: 'var(--text-sec)', lineHeight: 1.6, margin: '0 0 14px' }}>
            Choose your target exam and daily question count. ParikshaGPT uses this to shape your daily practice mix.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            <span style={{ padding: '6px 9px', borderRadius: 999, background: 'var(--blue-soft)', color: 'var(--blue)', fontSize: 11.5, fontWeight: 800 }}>
              {targetCommission}
            </span>
            <span style={{ padding: '6px 9px', borderRadius: 999, background: 'var(--bg-alt)', border: '1px solid var(--border)', color: 'var(--text-sec)', fontSize: 11.5, fontWeight: 800 }}>
              {dailyGoal} questions/day
            </span>
          </div>

          {[
            {
              label: 'Target exam',
              value: `${targetCommission} (${COMMISSION_META[targetCommission]?.label || targetCommission})`,
              icon: <Target size={13} color="#2563eb" />,
            },
            {
              label: 'Daily target',
              value: `${dailyGoal} questions`,
              icon: <Zap size={13} color="#f59e0b" />,
            },
            ...(strongest ? [{
              label: 'Strongest',
              value: strongest.name.split(' ')[0],
              icon: <TrendingUp size={13} color="#16a34a" />,
            }] : []),
            ...(weakest && weakest.name !== strongest?.name ? [{
              label: 'Needs work',
              value: weakest.name.split(' ')[0],
              icon: <TrendingDown size={13} color="#dc2626" />,
            }] : []),
          ].map(item => (
            <div
              key={item.label}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 12px', borderRadius: 12, marginBottom: 8,
                background: 'var(--bg-alt)', border: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {item.icon}
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-sec)' }}>
                  {item.label}
                </span>
              </div>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)', textAlign: 'right', marginLeft: 8 }}>
                {item.value}
              </span>
            </div>
          ))}

          <button
            className="app-button"
            onClick={() => setShowGoals(true)}
            style={{
              width: '100%', marginTop: 4, padding: '9px 0',
              border: '1px solid var(--border)', borderRadius: 10,
              background: 'transparent', fontSize: 12.5, fontWeight: 600,
              color: 'var(--text-sec)', cursor: 'pointer', fontFamily: 'inherit',
              transition: 'border-color 0.15s',
            }}
          >
            Update goals
          </button>
        </div>

        {/* Progress Signals */}
        <div className="surface-card home-signals-card" style={{ borderRadius: 20, padding: '18px 20px' }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-tert)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 12 }}>
            PROGRESS SIGNALS
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-tert)', marginBottom: 8 }}>Weekly consistency</div>
            <StreakDots dailyActivity={stats.dailyActivity || {}} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              {
                label: 'Total answered',
                value: totals.total > 999 ? `${(totals.total / 1000).toFixed(1)}k` : String(totals.total),
                color: '#2563eb',
              },
              {
                label: 'Accuracy',
                value: totals.total > 0 ? `${overallAccuracy}%` : '—',
                color: overallAccuracy >= 65 ? '#16a34a' : overallAccuracy >= 45 ? '#d97706' : '#dc2626',
              },
              {
                label: 'Streak',
                value: stats.streak > 0 ? `${stats.streak}d` : '0d',
                color: '#f59e0b',
              },
              {
                label: 'Daily Goal',
                value: `${todayCount}/${dailyGoal}`,
                color: goalPct >= 100 ? '#16a34a' : '#2563eb',
              },
            ].map(item => (
              <div key={item.label} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--bg-alt)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-tert)', marginBottom: 4 }}>{item.label}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: item.color, letterSpacing: '-0.02em' }}>{item.value}</div>
              </div>
            ))}
          </div>

          {stats.streak > 0 && (
            <div style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)', display: 'flex', alignItems: 'center', gap: 8 }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="#fbbf24" stroke="none"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#d97706' }}>{stats.streak}-day streak — keep it alive!</span>
            </div>
          )}
        </div>

      </div>
    </div>
    </div>
  );
}
