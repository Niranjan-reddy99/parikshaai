import { useState } from 'react';
import '../styles/play/home-desktop.css';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getCommissionMark, getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SPRINT_URL } from '../components/sprint/SprintCard';
import { HomeBoard, buildPaperRows, lastSevenDays, type HomeTask, type HomeTile } from '../components/home/HomeBoard';
import { phCapture } from '../lib/posthog';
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
  { num: 1, name: 'History & Culture', short: 'History',     feedSubject: 'History',             keys: ['history', 'culture', 'art'],        color: '#92400e', bg: '#fef3c7', softBg: 'rgba(146,64,14,0.08)' , tone: 'amber' },
  { num: 2, name: 'Polity & Governance', short: 'Polity',   feedSubject: 'Polity',              keys: ['polity', 'governance', 'constitu'], color: '#1d4ed8', bg: '#dbeafe', softBg: 'rgba(29,78,216,0.08)' , tone: 'violet' },
  { num: 3, name: 'Geography', short: 'Geography',             feedSubject: 'Geography',           keys: ['geography', 'geo'],                 color: '#065f46', bg: '#d1fae5', softBg: 'rgba(6,95,70,0.08)'   , tone: 'sky' },
  { num: 4, name: 'Indian Economy', short: 'Economy',        feedSubject: 'Economy',             keys: ['economy', 'economic', 'finance'],   color: '#c2410c', bg: '#ffedd5', softBg: 'rgba(194,65,12,0.08)' , tone: 'green' },
  { num: 5, name: 'Science & Technology', short: 'Science',  feedSubject: 'Science & Technology', keys: ['science', 'tech', 'biology', 'physics', 'chemistry'], color: '#6d28d9', bg: '#ede9fe', softBg: 'rgba(109,40,217,0.08)' , tone: 'coral' },
  { num: 6, name: 'Environment', short: 'Environment',           feedSubject: 'Environment',         keys: ['environment', 'ecology', 'enviro'], color: '#047857', bg: '#d1fae5', softBg: 'rgba(4,120,87,0.08)'  , tone: 'green' },
  { num: 7, name: 'Current Affairs', short: 'Current Affairs',       feedSubject: 'Current Affairs',     keys: ['current', 'affairs', 'news'],       color: '#be185d', bg: '#fce7f3', softBg: 'rgba(190,24,93,0.08)' , tone: 'coral' },
];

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

  const streak = stats.streak || 0;
  const isDone = Boolean(nextStep.done ?? goalPct >= 100);

  // What Chiluka says, based on where the student is today.
  const mascotLine = nextStep.loading
    ? 'Picking today’s questions for you…'
    : isDone
      ? 'Superb! Today’s work is done 🎉'
      : daily && daily.answered > 0
        ? `${daily.answered} done, ${daily.remaining} to go. You’ve got this!`
        : streak > 0
          ? `${streak}-day streak 🔥 Don’t break it today!`
          : daily
            ? 'Your 10 questions for today are ready.'
            : totals.total > 0
              ? `Let’s hit ${dailyGoal} questions today 💪`
              : 'I’m Chiluka 🦜 Let’s answer your first questions!';
  const mascotMood = isDone ? 'cheer' : nextStep.loading ? 'think' : 'wave';

  const task: HomeTask = nextStep.loading
    ? { title: 'Today’s 10', sub: 'Getting today’s questions ready…', cta: 'Loading', done: 0, total: 10, finished: false, loading: true, onStart: () => {} }
    : daily && startDailyPractice
      ? daily.completed
        ? { title: 'Today’s 10 done', sub: doneAction?.detail ?? 'A new set unlocks tomorrow.', cta: nextStep.primaryLabel, done: daily.size, total: daily.size, finished: true, loading: false, onStart: nextStep.primaryAction }
        : { title: 'Today’s 10', sub: `10 real ${targetCommission} exam questions, with revision of past mistakes · about 8 minutes`, cta: daily.answered > 0 ? 'Continue' : 'Start', done: daily.answered, total: daily.size, finished: false, loading: false, onStart: nextStep.primaryAction }
      : { title: `${targetCommission} practice`, sub: `Answer ${dailyGoal} questions from real ${targetCommission} papers to reach today’s goal.`, cta: todayCount > 0 ? 'Continue' : 'Start', done: todayCount, total: dailyGoal, finished: isDone, loading: false, onStart: nextStep.primaryAction };

  const openSprint = () => {
    phCapture('sprint_card_clicked', { placement: 'home-desktop', played: false });
    window.location.assign(SPRINT_URL);
  };
  const openSubject = (subject: string) => (openFeedWithSubject ? openFeedWithSubject(subject) : openQuestionBankHome());

  const tiles: HomeTile[] = [
    { key: 'sprint', name: 'Sprint', hint: '3-min game', emoji: '⚡', tone: 'sprint', badge: 'LIVE', onClick: openSprint },
    ...CANONICAL_SUBJECTS.map(subj => ({ key: subj.name, name: subj.short, hint: 'Practise', emoji: getSubjectEmoji(subj.name), tone: subj.tone, onClick: () => openSubject(subj.feedSubject) })),
  ];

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
      <HomeBoard
        layout="desktop"
        firstName={firstName}
        mascotLine={mascotLine}
        mascotMood={mascotMood}
        exam={targetCommission}
        onChangeExam={() => setShowGoals(true)}
        task={task}
        tiles={tiles}
        onAllSubjects={() => openSubject('')}
        streak={streak}
        todayCount={todayCount}
        dailyGoal={dailyGoal}
        accuracy={totals.total > 0 ? overallAccuracy : null}
        week={lastSevenDays(stats.dailyActivity)}
        onOpenProgress={() => setView('dashboard')}
        papers={buildPaperRows(commissions, catalogSummary, commissionMap)}
        onOpenBoard={(commission) => (openCommission ? openCommission(commission) : openQuestionBankHome())}
        onAllPapers={openQuestionBankHome}
      />
    </div>
  );
}
