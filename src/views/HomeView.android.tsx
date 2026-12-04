import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight, FileText, Play, Settings2, Target } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SprintCard } from '../components/sprint/SprintCard';
import { useDailyTen } from '../lib/daily';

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
  { name: 'History & Culture', feed: 'History' },
  { name: 'Polity', feed: 'Polity' },
  { name: 'Economy', feed: 'Economy' },
  { name: 'Geography', feed: 'Geography' },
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

  return (
    <main className="home-simple-shell">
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

      <header className="home-simple-header">
        <div>
          <span>{hasStarted ? 'Ready for today?' : 'Welcome to ParikshaGPT'}</span>
          <h1>{hasStarted ? `Welcome back, ${firstName}` : `Hi ${firstName}, let’s begin`}</h1>
          <p>{hasStarted ? 'Continue your preparation from where you left off.' : 'Choose your exam and start with one free previous-year paper.'}</p>
        </div>
        <button type="button" className="home-settings-button" onClick={() => setShowSettings(true)}>
          <Settings2 size={17} />
          <span>Settings</span>
        </button>
      </header>

      <div className="home-exam-switcher" aria-label="Choose target exam">
        <span>Preparing for</span>
        <div>
          {PRIMARY_COMMISSIONS.filter(item => commissions.includes(item)).map(item => (
            <button
              type="button"
              key={item}
              data-active={item === activeCommission}
              onClick={() => saveSettings(item, dailyGoal)}
            >
              {item}
            </button>
          ))}
          <button type="button" data-active={!PRIMARY_COMMISSIONS.includes(activeCommission)} onClick={() => setShowSettings(true)}>
            More
          </button>
        </div>
      </div>

      <section className="home-start-card">
        <div className="home-start-topline">
          <span className="home-exam-pill">{activeCommission}</span>
          <button type="button" onClick={() => setShowSettings(true)}>Change exam</button>
        </div>

        <div className="home-start-content">
          <div>
            <span className="home-eyebrow">{daily || dailyLoading ? 'TODAY’S 10' : hasStarted ? 'TODAY’S PRACTICE' : 'FREE PAPER'}</span>
            <h2>{dailyLoading ? 'Getting today’s questions…' : daily
              ? (daily.completed ? 'Today’s 10 done' : daily.answered > 0 ? `${daily.answered}/${daily.size} done today` : `10 questions ready for you`)
              : hasStarted ? `Continue ${activeCommission} practice` : (freePaper ? `${freePaper.examName} · ${freePaper.year}` : `Explore ${activeCommission} papers`)}</h2>
            <p>{dailyLoading ? 'Picking 10 questions from real papers for you.' : daily
              ? (daily.completed
                  ? `${daily.streak > 0 ? `🔥 ${daily.streak}-day streak. ` : ''}A new set unlocks tomorrow.${doneAction ? ` ${doneAction.detail}` : ''}`
                  : daily.streak > 0
                    ? `🔥 ${daily.streak}-day streak. Finish today’s 10 to keep it going.`
                    : `Polity, History, Economy and more from real ${activeCommission} papers. About 8 minutes.`)
              : hasStarted
              ? `Daily target: ${todayCount}/${dailyGoal} completed${bankLabel ? ` · Access ${bankLabel} verified PYQs.` : '.'}`
              : freePaper
                ? `${freePaper.count} official questions with AI explanations${bankLabel ? ` · ${bankLabel} total question bank.` : '.'}`
                : `Choose an official paper from ${bankLabel ? `our ${bankLabel} question bank` : 'our question bank'}.`}</p>
          </div>
        </div>

        <button type="button" className="home-start-button" onClick={startMainAction} disabled={dailyLoading} aria-busy={dailyLoading || undefined}>
          <Play size={17} fill="currentColor" />
          {dailyLoading ? 'Loading…' : daily
            ? (daily.completed ? (doneAction?.label ?? 'Practise 20 more') : daily.answered > 0 ? `Continue (${daily.remaining} left)` : 'Start today’s 10')
            : hasStarted ? 'Continue practice' : 'Start free paper'}
          <ChevronRight size={18} />
        </button>
      </section>

      <div className="home-sprint-slot">
        <SprintCard placement="home-phone" />
      </div>

      {hasStarted && (
        <section className="home-progress-strip" aria-label="Your progress">
          <button type="button" onClick={() => setView('dashboard')}>
            <span><Target size={18} /> Today</span>
            <strong>{todayCount}/{dailyGoal}</strong>
          </button>
          <button type="button" onClick={() => setView('dashboard')}>
            <span>Accuracy</span>
            <strong>{accuracy}%</strong>
          </button>
          <button type="button" onClick={() => setView('dashboard')}>
            <span>Streak</span>
            <strong>{stats.streak || 0} {(stats.streak || 0) === 1 ? 'day' : 'days'}</strong>
          </button>
          <button type="button" className="home-progress-link" onClick={() => setView('dashboard')} aria-label="Open progress">
            <ChevronRight size={19} />
          </button>
        </section>
      )}

      <section className="home-clean-section">
        <div className="home-clean-section-head">
          <div>
            <h2>Practice by subject</h2>
            <p>Focus on one area at a time.</p>
          </div>
          <button type="button" onClick={() => openPractice()}>View all <ChevronRight size={15} /></button>
        </div>
        <div className="home-subject-shortcuts">
          {SUBJECTS.map(subject => (
            <button type="button" key={subject.name} onClick={() => openPractice(subject.feed)}>
              <span>{getSubjectEmoji(subject.name)}</span>
              <strong>{subject.name}</strong>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      </section>

      <section className="home-clean-section home-paper-section">
        <div className="home-clean-section-head">
          <div>
            <h2>Free paper · {activeCommission}</h2>
            <p>One free paper included with your account.</p>
          </div>
          <button type="button" onClick={openQuestionBankHome}>All papers <ChevronRight size={15} /></button>
        </div>
        <button
          type="button"
          className="home-paper-row"
          onClick={() => freePaper
            ? openExam(freePaper.examName, activeCommission, freePaper.examType, freePaper.year)
            : openQuestionBankHome()}
        >
          <span className="home-paper-row-icon" style={{ background: 'rgba(20,184,166,0.12)' }}>
            <FileText size={20} style={{ color: '#14b8a6' }} />
          </span>
          <span>
            <strong>{freePaper ? `${freePaper.examName} · ${freePaper.year}` : `${activeCommission} papers`}</strong>
            <small>{freePaper ? `${freePaper.count} questions · Free` : 'View available papers'}</small>
          </span>
          <ChevronRight size={18} />
        </button>
      </section>
    </main>
  );
}
