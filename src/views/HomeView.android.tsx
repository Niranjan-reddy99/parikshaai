import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Check, ChevronRight, FileText, Play, Settings2 } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SprintCard } from '../components/sprint/SprintCard';
import { useDailyTen } from '../lib/daily';
import '../styles/play/home-phone.css';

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
  { name: 'History & Culture', feed: 'History', tone: 'amber' },
  { name: 'Polity', feed: 'Polity', tone: 'violet' },
  { name: 'Economy', feed: 'Economy', tone: 'green' },
  { name: 'Geography', feed: 'Geography', tone: 'sky' },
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
  const goalPct = Math.min(100, Math.round((todayCount / Math.max(1, dailyGoal)) * 100));
  const pips = daily ? Array.from({ length: daily.size }, (_, i) => i < daily.answered) : null;

  const heroEyebrow = dailyLoading || daily ? `Today’s 10 · ${activeCommission}` : hasStarted ? `Today’s practice · ${activeCommission}` : `Free paper · ${activeCommission}`;
  const heroTitle = dailyLoading ? 'Getting today’s questions…' : daily
    ? (daily.completed ? 'Today’s 10 done! 🎉' : daily.answered > 0 ? `${daily.answered} of ${daily.size} done` : '10 real exam questions, picked for you')
    : hasStarted ? `Continue ${activeCommission} practice` : (freePaper ? `${freePaper.examName} · ${freePaper.year}` : `Explore ${activeCommission} papers`);
  const heroText = dailyLoading ? 'Picking 10 questions from real papers for you.' : daily
    ? (daily.completed
        ? `A new set unlocks tomorrow.${doneAction ? ` ${doneAction.detail}` : ''}`
        : daily.streak > 0
          ? `Finish today’s 10 to keep your ${daily.streak}-day streak alive.`
          : 'Polity, History, Economy and more · about 8 minutes.')
    : hasStarted
      ? `Daily target ${todayCount}/${dailyGoal}${bankLabel ? ` · ${bankLabel} verified PYQs` : ''}`
      : freePaper
        ? `${freePaper.count} official questions with AI explanations.`
        : `Choose an official paper from ${bankLabel ? `our ${bankLabel} question bank` : 'our question bank'}.`;
  const heroCta = dailyLoading ? 'Loading…' : daily
    ? (daily.completed ? (doneAction?.label ?? 'Practise 20 more') : daily.answered > 0 ? `Continue · ${daily.remaining} left` : 'Start today’s 10')
    : hasStarted ? 'Continue practice' : 'Start free paper';

  return (
    <main className="ph">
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

      <header className="ph-hud ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <div>
          <span className="ph-hello">{greeting}</span>
          <h1>Hi {firstName} <span className="ph-wave" aria-hidden="true">👋</span></h1>
        </div>
        <button type="button" className="ph-icon-btn" onClick={() => setShowSettings(true)} aria-label="Practice settings">
          <Settings2 size={18} />
        </button>
      </header>

      <div className="ph-stats ph-rise" style={{ '--i': 1 } as CSSProperties}>
        <button type="button" className="ph-stat ph-stat-fire" onClick={() => setView('dashboard')}>
          <span className="ph-stat-icon" aria-hidden="true">🔥</span>
          <span><strong>{streak}</strong><small>day streak</small></span>
        </button>
        <button type="button" className="ph-stat ph-stat-goal" onClick={() => setView('dashboard')}>
          <span className="ph-ring" style={{ '--pct': goalPct } as CSSProperties} aria-hidden="true"><i>🎯</i></span>
          <span><strong>{todayCount}/{dailyGoal}</strong><small>today</small></span>
        </button>
        <button type="button" className="ph-stat ph-stat-acc" onClick={() => setView('dashboard')}>
          <span className="ph-stat-icon" aria-hidden="true">✅</span>
          <span><strong>{hasStarted ? `${accuracy}%` : '—'}</strong><small>accuracy</small></span>
        </button>
      </div>

      <div className="ph-exams ph-rise" style={{ '--i': 2 } as CSSProperties} aria-label="Choose target exam">
        {PRIMARY_COMMISSIONS.filter(item => commissions.includes(item)).map(item => (
          <button type="button" key={item} data-active={item === activeCommission} onClick={() => saveSettings(item, dailyGoal)}>
            {item}
          </button>
        ))}
        <button type="button" data-active={!PRIMARY_COMMISSIONS.includes(activeCommission)} onClick={() => setShowSettings(true)}>
          {PRIMARY_COMMISSIONS.includes(activeCommission) ? 'More +' : `${activeCommission} ✓`}
        </button>
      </div>

      <section className={`ph-hero ph-rise${daily?.completed ? ' is-done' : ''}`} style={{ '--i': 3 } as CSSProperties}>
        <span className="ph-hero-blob ph-hero-blob-a" aria-hidden="true" />
        <span className="ph-hero-blob ph-hero-blob-b" aria-hidden="true" />
        <span className="ph-hero-glyph" aria-hidden="true">{daily?.completed ? '🏆' : '📝'}</span>
        <span className="ph-hero-eyebrow">{heroEyebrow}</span>
        <h2>{heroTitle}</h2>
        <p>{heroText}</p>
        {pips && (
          <div className="ph-pips" aria-label={`${daily?.answered ?? 0} of ${daily?.size ?? 10} answered`}>
            {pips.map((done, i) => <i key={i} data-done={done} style={{ '--i': i } as CSSProperties} />)}
          </div>
        )}
        <button type="button" className="ph-btn-3d" onClick={startMainAction} disabled={dailyLoading} aria-busy={dailyLoading || undefined}>
          <Play size={17} fill="currentColor" />
          {heroCta}
        </button>
      </section>

      <div className="ph-rise" style={{ '--i': 4 } as CSSProperties}>
        <SprintCard placement="home-phone" />
      </div>

      <section className="ph-section ph-rise" style={{ '--i': 5 } as CSSProperties}>
        <div className="ph-section-head">
          <h2>Practice by subject</h2>
          <button type="button" onClick={() => openPractice()}>See all <ChevronRight size={15} /></button>
        </div>
        <div className="ph-subjects">
          {SUBJECTS.map(subject => (
            <button type="button" key={subject.name} className="ph-subject" data-tone={subject.tone} onClick={() => openPractice(subject.feed)}>
              <span className="ph-subject-emoji" aria-hidden="true">{getSubjectEmoji(subject.name)}</span>
              <strong>{subject.name}</strong>
              <small>Practise now <ChevronRight size={13} /></small>
            </button>
          ))}
        </div>
      </section>

      <section className="ph-section ph-rise" style={{ '--i': 6 } as CSSProperties}>
        <div className="ph-section-head">
          <h2>Your free paper</h2>
          <button type="button" onClick={openQuestionBankHome}>All papers <ChevronRight size={15} /></button>
        </div>
        <button
          type="button"
          className="ph-ticket"
          onClick={() => freePaper
            ? openExam(freePaper.examName, activeCommission, freePaper.examType, freePaper.year)
            : openQuestionBankHome()}
        >
          <span className="ph-ticket-icon" aria-hidden="true"><FileText size={22} /></span>
          <span className="ph-ticket-body">
            <strong>{freePaper ? `${freePaper.examName} · ${freePaper.year}` : `${activeCommission} papers`}</strong>
            <small>{freePaper ? `${freePaper.count} questions · included free` : 'View available papers'}</small>
          </span>
          <span className="ph-ticket-go" aria-hidden="true"><ChevronRight size={18} /></span>
        </button>
      </section>
    </main>
  );
}
