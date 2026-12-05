import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Check, ChevronDown, ChevronRight, Play } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SPRINT_URL } from '../components/sprint/SprintCard';
import { Chiluka } from '../components/mascot/Chiluka';
import { phCapture } from '../lib/posthog';
import { useDailyTen } from '../lib/daily';
import '../styles/play/home-compact.css';

interface HomeViewProps {
  catalogSummary?: CatalogSummary | null;
  commissionMap: CommissionMap;
  openCommission?: (commission: string) => void;
  openExam: (examName: string, commission: string, examType: string, preferredYear?: number) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
  /** Starts (or continues) today's 10 for the given exam board. */
  startDailyPractice?: (commission: string) => void;
  /** What the home card offers once today's 10 is done (weak subject or upgrade). */
  dailyDoneAction?: (commission: string) => { label: string; detail: string; run: () => void };
  setView: (view: View) => void;
  openQuestionBankHome: () => void;
  openFeedWithSubject?: (subject: string) => void;
  stats: UserStats;
  userDisplayName: string | null;
  userId: string;
}

const COMMISSION_ORDER = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];
const PRIMARY_COMMISSIONS = ['APPSC', 'TSPSC', 'UPSC'];

const SUBJECTS = [
  { name: 'History & Culture', short: 'History', feed: 'History', tone: 'amber' },
  { name: 'Polity', short: 'Polity', feed: 'Polity', tone: 'violet' },
  { name: 'Economy', short: 'Economy', feed: 'Economy', tone: 'green' },
  { name: 'Geography', short: 'Geography', feed: 'Geography', tone: 'sky' },
];

function defaultCommission(commissions: string[]) {
  return COMMISSION_ORDER.find(item => commissions.includes(item)) || commissions[0] || 'UPSC';
}

function GoalSheet({
  commission,
  dailyGoal,
  commissions,
  onClose,
  onSave,
}: {
  commission: string;
  dailyGoal: number;
  commissions: string[];
  onClose: () => void;
  onSave: (commission: string, goal: number) => void;
}) {
  const [selectedCommission, setSelectedCommission] = useState(commission);
  const [goal, setGoal] = useState(dailyGoal);

  return (
    <div className="home-sheet-backdrop" onClick={onClose}>
      <div className="home-goal-sheet" onClick={event => event.stopPropagation()}>
        <div className="home-goal-sheet-head">
          <div>
            <span>Practice settings</span>
            <h2>Set your daily focus</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close">×</button>
        </div>

        <div className="home-goal-field">
          <div className="home-goal-label">
            <strong>Target exam</strong>
            <span>Choose what your Home screen should focus on.</span>
          </div>
          <div className="home-goal-choice-list">
            {commissions.map(item => (
              <button
                type="button"
                key={item}
                data-active={selectedCommission === item}
                onClick={() => setSelectedCommission(item)}
              >
                <span>{item}</span>
                {selectedCommission === item && <Check size={14} />}
              </button>
            ))}
          </div>
        </div>
        <div className="home-goal-field">
          <div className="home-goal-label">
            <strong>Questions per day</strong>
            <span>Pick a realistic daily practice target.</span>
          </div>
          <div className="home-goal-count-grid">
            {[10, 15, 20, 25, 30, 40, 50].map(item => (
              <button
                type="button"
                key={item}
                data-active={goal === item}
                onClick={() => setGoal(item)}
              >
                <strong>{item}</strong>
                <span>questions</span>
              </button>
            ))}
          </div>
        </div>

        <div className="home-goal-sheet-actions">
          <button type="button" className="home-secondary-button" onClick={onClose}>Cancel</button>
          <button type="button" className="home-primary-button" onClick={() => onSave(selectedCommission, goal)}>Save changes</button>
        </div>
      </div>
    </div>
  );
}

export function HomeView({
  commissionMap,
  openExam,
  startPractice,
  startCommissionPractice,
  startDailyPractice,
  dailyDoneAction,
  setView,
  openQuestionBankHome,
  openFeedWithSubject,
  stats,
  userDisplayName,
  userId,
  catalogSummary,
}: HomeViewProps) {
  // Live size of the question bank, rounded down to the nearest hundred ("11,800+").
  // Left out entirely until the catalog has loaded, so no stale number is ever shown.
  const liveTotal = catalogSummary?.total_questions ?? 0;
  const bankLabel = liveTotal >= 100 ? `${(Math.floor(liveTotal / 100) * 100).toLocaleString('en-IN')}+` : null;
  const commissions = useMemo(() => Object.keys(commissionMap).sort((a, b) => {
    const ai = COMMISSION_ORDER.indexOf(a);
    const bi = COMMISSION_ORDER.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  }), [commissionMap]);

  const [showSettings, setShowSettings] = useState(false);
  const celebrateOpen = useDailyOpenCelebration(userId, (stats.totalAnswered || 0) > 0);
  const [dailyGoal, setDailyGoal] = useState(() => Number(localStorage.getItem(`pyq_dailygoal_${userId}`)) || 20);
  const [targetCommission, setTargetCommission] = useState(() => localStorage.getItem(`pyq_targetcommission_${userId}`) || '');

  useEffect(() => {
    if (!commissions.length) return;
    const wasExplicitlySelected = localStorage.getItem(`pyq_targetcommission_selected_${userId}`) === 'true';
    // The catalog loads one board at a time, so a board the student chose can be
    // missing for a moment. Never overwrite an explicit choice because of that.
    if (wasExplicitlySelected && targetCommission) return;
    const sensibleFirstChoice = PRIMARY_COMMISSIONS.includes(targetCommission);
    if (commissions.includes(targetCommission) && sensibleFirstChoice) return;
    const fallback = defaultCommission(commissions);
    setTargetCommission(fallback);
    localStorage.setItem(`pyq_targetcommission_${userId}`, fallback);
  }, [commissions, targetCommission, userId]);

  // Show the student's explicit choice straight away, even while its board is still
  // loading, instead of briefly showing a default board.
  const choseExplicitly = (() => {
    try { return localStorage.getItem(`pyq_targetcommission_selected_${userId}`) === 'true'; } catch { return false; }
  })();
  const activeCommission = commissions.includes(targetCommission) || (choseExplicitly && targetCommission)
    ? targetCommission
    : defaultCommission(commissions);
  const firstName = userDisplayName?.trim().split(/\s+/)[0] || 'Aspirant';
  const today = localDateStr();
  const todayCount = stats.dailyActivity?.[today] || 0;
  const totals = Object.values(stats.bySubject || {}).reduce(
    (result, item) => ({ correct: result.correct + item.correct, total: result.total + item.total }),
    { correct: 0, total: 0 },
  );
  const accuracy = totals.total ? Math.round((totals.correct / totals.total) * 100) : 0;
  const hasStarted = totals.total > 0;

  const FLAGSHIP_KEYWORDS = ['prelims', 'group', 'cse', 'civil', 'cgl'];

  const freePaper = useMemo(() => {
    const exams = commissionMap[activeCommission] || {};
    const papers = Object.entries(exams)
      .flatMap(([examType, info]) => (info.years || []).map(year => ({
        examType,
        examName: info.fullName,
        year,
        count: info.yearCounts?.[String(year)] ?? info.count,
      })))
      .filter(item => item.examName && item.year);

    const isFlagship = (name: string) =>
      FLAGSHIP_KEYWORDS.some(k => name.toLowerCase().includes(k));

    return papers.sort((a, b) => {
      const fa = isFlagship(a.examName) ? 0 : 1;
      const fb = isFlagship(b.examName) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return b.year - a.year || a.examName.localeCompare(b.examName);
    })[0] || null;
  }, [activeCommission, commissionMap]);

  const saveSettings = (commission: string, goal: number) => {
    setTargetCommission(commission);
    setDailyGoal(goal);
    localStorage.setItem(`pyq_targetcommission_${userId}`, commission);
    localStorage.setItem(`pyq_targetcommission_selected_${userId}`, 'true');
    localStorage.setItem(`pyq_dailygoal_${userId}`, String(goal));
    setShowSettings(false);
  };

  // Students who have started see today's 10 as the main card; new students keep
  // the free-paper card. Falls back to the older daily-target practice if today's
  // set could not be loaded.
  // A board the student chose is used at once; otherwise wait until the board list
  // has loaded, so today's set is never built for a placeholder board.
  const dailyCommission = (choseExplicitly && /^[A-Z]{2,12}$/.test(targetCommission)) || commissions.includes(targetCommission)
    ? targetCommission
    : null;
  const dailyTen = useDailyTen(userId, dailyCommission, Boolean(startDailyPractice && userId && hasStarted));
  const daily = hasStarted && startDailyPractice ? dailyTen.summary : null;
  // Until today's set is known, show a neutral loading card instead of the older
  // daily-target card, which would otherwise flash and then be replaced.
  const dailyLoading = Boolean(hasStarted && startDailyPractice && !daily && dailyTen.loading);
  const doneAction = daily?.completed ? dailyDoneAction?.(activeCommission) ?? null : null;

  const startMainAction = () => {
    if (!hasStarted && freePaper) {
      startPractice(freePaper.examName, freePaper.year);
      return;
    }
    if (daily && startDailyPractice) {
      if (daily.completed) {
        if (doneAction) doneAction.run();
        else startCommissionPractice?.(activeCommission, 20);
      }
      else startDailyPractice(activeCommission);
      return;
    }
    startCommissionPractice?.(activeCommission, dailyGoal);
  };

  const openPractice = (subject = '') => {
    if (openFeedWithSubject) openFeedWithSubject(subject);
    else openQuestionBankHome();
  };

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const streak = stats.streak || 0;
  const answered = daily?.answered ?? 0;
  const size = daily?.size ?? 10;
  const dailyDone = Boolean(daily?.completed);
  const isFreePaperCard = !daily && !dailyLoading && !hasStarted;

  // What Chiluka says, based on where the student is today.
  const mascotLine = dailyLoading
    ? 'Picking today’s questions for you…'
    : dailyDone
      ? 'Superb! Today’s 10 is done 🎉 See you tomorrow.'
      : daily && answered > 0
        ? `${answered}/${size} done. Keep going, you’re on a roll!`
        : daily && streak > 0
          ? `${streak}-day streak 🔥 Don’t break it today!`
          : daily
            ? 'Today’s 10 is ready. Just 8 minutes!'
            : hasStarted
              ? `Let’s hit ${dailyGoal} questions today 💪`
              : 'I’m Chiluka 🦜 Let’s start with your free paper!';
  const mascotMood = dailyDone ? 'cheer' : dailyLoading ? 'think' : 'wave';

  const cardTitle = dailyLoading ? 'Loading today’s 10…' : daily
    ? (dailyDone ? 'Today’s 10 done' : 'Today’s 10')
    : hasStarted ? `${activeCommission} practice` : 'Your free paper';
  const cardSub = dailyLoading ? 'Real exam questions' : daily
    ? (dailyDone ? (doneAction?.detail ?? 'New set tomorrow') : `${activeCommission} · real exam questions · ~8 min`)
    : hasStarted
      ? `${todayCount}/${dailyGoal} today${bankLabel ? ` · ${bankLabel} PYQs` : ''}`
      : freePaper ? `${freePaper.examName} · ${freePaper.year}` : `${activeCommission} papers`;
  const cardCta = dailyLoading ? '…' : daily
    ? (dailyDone ? (doneAction?.label ?? 'Practise more') : answered > 0 ? 'Continue' : 'Start')
    : hasStarted ? 'Continue' : 'Start';
  const ringPct = daily ? Math.round((answered / Math.max(1, size)) * 100) : Math.min(100, Math.round((todayCount / Math.max(1, dailyGoal)) * 100));

  // The last 7 days, oldest first, lit when the student practised that day.
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const key = localDateStr(d);
    return { key, label: d.toLocaleDateString('en-IN', { weekday: 'narrow' }), active: (stats.dailyActivity?.[key] || 0) > 0, isToday: i === 6 };
  });
  const activeDays = week.filter(day => day.active).length;

  const openSprint = () => {
    phCapture('sprint_card_clicked', { placement: 'home-phone', played: false });
    window.location.assign(SPRINT_URL);
  };

  return (
    <main className="hx">
      {celebrateOpen && <Confetti />}
      {showSettings && (
        <GoalSheet
          commission={activeCommission}
          dailyGoal={dailyGoal}
          commissions={commissions}
          onClose={() => setShowSettings(false)}
          onSave={saveSettings}
        />
      )}

      {/* Chiluka greets the student */}
      <section className="hx-greet ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <Chiluka mood={mascotMood} size={86} className="hx-mascot" />
        <div className="hx-bubble">
          <span className="hx-bubble-hello">{greeting}, {firstName}!</span>
          <span className="hx-bubble-line">{mascotLine}</span>
        </div>
      </section>

      {/* One compact row: streak, accuracy, exam */}
      <div className="hx-chips ph-rise" style={{ '--i': 1 } as CSSProperties}>
        <button type="button" className="hx-chip hx-chip-fire" onClick={() => setView('dashboard')} aria-label={`${streak}-day streak`}>
          <span aria-hidden="true">🔥</span>{streak}
        </button>
        <button type="button" className="hx-chip hx-chip-acc" onClick={() => setView('dashboard')} aria-label="Accuracy">
          <span aria-hidden="true">🎯</span>{hasStarted ? `${accuracy}%` : '—'}
        </button>
        <button type="button" className="hx-chip hx-chip-xp" onClick={() => setView('dashboard')} aria-label="Questions today">
          <span aria-hidden="true">✅</span>{todayCount} today
        </button>
        <button type="button" className="hx-chip hx-chip-exam" onClick={() => setShowSettings(true)} aria-label="Change exam">
          {activeCommission} <ChevronDown size={14} />
        </button>
      </div>

      {/* Today's main task, as one slim card */}
      <button
        type="button"
        className={`hx-today ph-rise${dailyDone ? ' is-done' : ''}`}
        style={{ '--i': 2 } as CSSProperties}
        onClick={startMainAction}
        disabled={dailyLoading}
        aria-busy={dailyLoading || undefined}
      >
        <span className="hx-ring" style={{ '--pct': isFreePaperCard ? 100 : ringPct } as CSSProperties} aria-hidden="true">
          <span>{isFreePaperCard ? '📄' : dailyDone ? '🏆' : daily ? `${answered}/${size}` : `${ringPct}%`}</span>
        </span>
        <span className="hx-today-copy">
          <strong>{cardTitle}</strong>
          <small>{cardSub}</small>
        </span>
        <span className="hx-today-go">
          <Play size={14} fill="currentColor" />{cardCta}
        </span>
      </button>

      {/* Quick play: small, colourful game-like tiles */}
      <section className="hx-section ph-rise" style={{ '--i': 3 } as CSSProperties}>
        <div className="hx-section-head">
          <h2>Quick play</h2>
          <button type="button" onClick={() => openPractice()}>All subjects <ChevronRight size={14} /></button>
        </div>
        <div className="hx-tiles">
          <button type="button" className="hx-tile" data-tone="sprint" onClick={openSprint} style={{ '--t': 0 } as CSSProperties}>
            <span className="hx-tile-badge">LIVE</span>
            <span className="hx-tile-emoji" aria-hidden="true">⚡</span>
            <strong>Sprint</strong>
            <small>3-min game</small>
          </button>
          {SUBJECTS.map((subject, i) => (
            <button type="button" key={subject.name} className="hx-tile" data-tone={subject.tone} onClick={() => openPractice(subject.feed)} style={{ '--t': i + 1 } as CSSProperties}>
              <span className="hx-tile-emoji" aria-hidden="true">{getSubjectEmoji(subject.name)}</span>
              <strong>{subject.short}</strong>
              <small>Practise</small>
            </button>
          ))}
          {hasStarted && freePaper && (
            <button
              type="button"
              className="hx-tile"
              data-tone="paper"
              onClick={() => openExam(freePaper.examName, activeCommission, freePaper.examType, freePaper.year)}
              style={{ '--t': SUBJECTS.length + 1 } as CSSProperties}
            >
              <span className="hx-tile-badge">FREE</span>
              <span className="hx-tile-emoji" aria-hidden="true">📄</span>
              <strong>Free paper</strong>
              <small>{freePaper.year}</small>
            </button>
          )}
        </div>
      </section>

      {/* This week: one flame per day practised */}
      <section className="hx-week ph-rise" style={{ '--i': 4 } as CSSProperties} aria-label={`Practised ${activeDays} of the last 7 days`}>
        <div className="hx-week-head">
          <strong>Your week</strong>
          <span>{activeDays === 7 ? 'Perfect week! 🏆' : activeDays > 0 ? `${activeDays}/7 days` : 'Light up today 🔥'}</span>
        </div>
        <div className="hx-week-days">
          {week.map((day, i) => (
            <span key={day.key} className="hx-day" data-active={day.active || undefined} data-today={day.isToday || undefined} style={{ '--d': i } as CSSProperties}>
              <i aria-hidden="true">{day.active ? '🔥' : day.isToday ? '·' : ''}</i>
              <small>{day.label}</small>
            </span>
          ))}
        </div>
      </section>

      {/* Full papers */}
      <button type="button" className="hx-papers ph-rise" style={{ '--i': 5 } as CSSProperties} onClick={openQuestionBankHome}>
        <span className="hx-papers-stack" aria-hidden="true"><i /><i /><i /></span>
        <span className="hx-papers-copy">
          <strong>Previous-year papers</strong>
          <small>{bankLabel ? `${bankLabel} questions · ` : ''}APPSC, TSPSC, UPSC & more</small>
        </span>
        <ChevronRight size={18} />
      </button>
    </main>
  );
}
