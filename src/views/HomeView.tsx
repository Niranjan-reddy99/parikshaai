import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Flame,
  Play,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { localDateStr, type UserStats } from '../lib/stats';
import { validDailyGoal } from '../lib/dailyGoal';
import { StudyBuddy } from '../components/study/StudyBuddy';
import { HomePrepSignals } from '../components/HomePrepSignals';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji } from '../lib/displayMeta';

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

  const firstName = userDisplayName?.split(' ')[0] || 'Aspirant';

  const [dailyGoal, setDailyGoal] = useState(() =>
    validDailyGoal(Number(localStorage.getItem(`pyq_dailygoal_${userId}`) || '20'))
  );
  const [targetCommission, setTargetCommission] = useState(() =>
    localStorage.getItem(`pyq_targetcommission_${userId}`) || 'UPSC'
  );

  const today = localDateStr();
  const todayCount = stats.dailyActivity?.[today] || 0;
  const goalPct = todayCount >= dailyGoal ? 100 : Math.min(99, Math.round((todayCount / dailyGoal) * 100));
  const remainingToday = Math.max(dailyGoal - todayCount, 0);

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
    if (todayCount >= dailyGoal) {
      return {
        chip: 'Target Reached',
        heading: `Daily ${targetCommission} Target Accomplished!`,
        sub: `You've reached your daily question goal. Review your results and choose one concept to revisit tomorrow.`,
        primaryLabel: 'Review my progress',
        primaryAction: () => setView('dashboard'),
        secondaryLabel: `${todayCount}/${dailyGoal} completed`,
      };
    }
    if (hasActivityToday) {
      return {
        chip: 'In Progress',
        heading: `Continue ${targetCommission} Prep Session`,
        sub: `You are on a roll! Just ${remainingToday} more question${remainingToday === 1 ? '' : 's'} needed to lock in today's target.`,
        primaryLabel: 'Continue practice',
        primaryAction: () => startCommissionPractice ? startCommissionPractice(targetCommission, Math.min(10, remainingToday)) : openQuestionBankHome(),
        secondaryLabel: `${todayCount}/${dailyGoal} done`,
      };
    }
    return {
      chip: 'Daily Strategy Focus',
      heading: `Practice ${targetCommission} Prelims Questions`,
      sub: `Start a short ${targetCommission} PYQ session, then review your answers. Your daily goal is ${dailyGoal} questions across all exams.`,
      primaryLabel: `Start practicing (${Math.min(10, dailyGoal)} Qs)`,
      primaryAction: () => startCommissionPractice ? startCommissionPractice(targetCommission, Math.min(10, dailyGoal)) : openQuestionBankHome(),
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
    <div className="home-prep-responsive" style={{ position: 'relative', minHeight: '100%', paddingBottom: 40 }}>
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
          gridTemplateColumns: 'minmax(0, 1fr)',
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
                Pick a paper. Practise a little. Know what to revise next.
              </p>
            </div>

          </div>

          {/* ── Next Step / Today's Focus Card (High Performance Strategy Cockpit) ── */}
          <div
            className="home-focus-card"
            role="region" aria-label="Today’s practice focus"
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

                </div>
              </div>

              <div className="study-home-sidekick">
                <div className="study-home-companion" aria-hidden="true"><StudyBuddy mood="encourage" variant={1} /></div>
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
                  <div role="progressbar" aria-label="Today’s question goal" aria-valuemin={0} aria-valuemax={dailyGoal} aria-valuenow={Math.min(todayCount, dailyGoal)} aria-valuetext={`${todayCount} of ${dailyGoal} questions answered today`} style={{ position: 'relative', width: 68, height: 68, marginBottom: 8 }}>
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

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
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
        <HomePrepSignals stats={stats} commission={targetCommission} commissionLabel={`${targetCommission} (${COMMISSION_META[targetCommission]?.label || targetCommission})`} dailyGoal={dailyGoal} onEditGoals={() => setShowGoals(true)} />
      </div>
    </div>
  );
}
