import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronRight, FileText, Play, Settings2, Sparkles, Target } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { localDateStr, type UserStats } from '../lib/stats';
import { validDailyGoal } from '../lib/dailyGoal';
import { getSubjectEmoji } from '../lib/displayMeta';

interface HomeViewProps {
  catalogSummary?: CatalogSummary | null;
  commissionMap: CommissionMap;
  openCommission?: (commission: string) => void;
  openExam: (examName: string, commission: string, examType: string, preferredYear?: number) => void;
  startPractice: (examName: string, year: number, subject?: string, topic?: string) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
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

function AskParikshaButton({ onClick }: { onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.4 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return (
    <button ref={ref} type="button" className="home-ai-link" data-animate={visible}
      onClick={onClick} aria-label="Ask Pariksha">
      <span className="home-ai-icon" aria-hidden="true"><Sparkles size={20} /></span>
      <span>Ask Pariksha</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
  );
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
  catalogSummary,
  commissionMap,
  openExam,
  startPractice,
  startCommissionPractice,
  setView,
  openQuestionBankHome,
  openFeedWithSubject,
  stats,
  userDisplayName,
  userId,
}: HomeViewProps) {
  const commissions = useMemo(() => Object.keys(commissionMap).sort((a, b) => {
    const ai = COMMISSION_ORDER.indexOf(a);
    const bi = COMMISSION_ORDER.indexOf(b);
    if (ai === -1 && bi === -1) return a.localeCompare(b);
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  }), [commissionMap]);

  const [showSettings, setShowSettings] = useState(false);
  const [dailyGoal, setDailyGoal] = useState(() => validDailyGoal(Number(localStorage.getItem(`pyq_dailygoal_${userId}`) || '20')));
  const [targetCommission, setTargetCommission] = useState(() => localStorage.getItem(`pyq_targetcommission_${userId}`) || '');

  useEffect(() => {
    if (!commissions.length) return;
    const wasExplicitlySelected = localStorage.getItem(`pyq_targetcommission_selected_${userId}`) === 'true';
    const sensibleFirstChoice = PRIMARY_COMMISSIONS.includes(targetCommission);
    if (commissions.includes(targetCommission) && (wasExplicitlySelected || sensibleFirstChoice)) return;
    const fallback = defaultCommission(commissions);
    setTargetCommission(fallback);
    localStorage.setItem(`pyq_targetcommission_${userId}`, fallback);
  }, [commissions, targetCommission, userId]);

  const activeCommission = commissions.includes(targetCommission) ? targetCommission : defaultCommission(commissions);
  const firstName = userDisplayName?.trim().split(/\s+/)[0] || 'Aspirant';
  const today = localDateStr();
  const todayCount = stats.dailyActivity?.[today] || 0;
  const totals = Object.values(stats.bySubject || {}).reduce(
    (result, item) => ({ correct: result.correct + item.correct, total: result.total + item.total }),
    { correct: 0, total: 0 },
  );
  const accuracy = totals.total ? Math.round(totals.correct / totals.total * 100) : 0;
  const hasStarted = totals.total > 0;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const currentStreak = [today, localDateStr(yesterday)].includes(stats.lastActiveDate) ? stats.streak || 0 : 0;
  const verifiedQuestionBankLabel = catalogSummary?.total_questions
    ? `${catalogSummary.total_questions.toLocaleString('en-IN')} verified PYQs`
    : 'verified PYQs';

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

  const startMainAction = () => {
    if (todayCount >= dailyGoal) {
      setView('dashboard');
      return;
    }
    if (!hasStarted && freePaper) {
      startPractice(freePaper.examName, freePaper.year);
      return;
    }
    if (startCommissionPractice) startCommissionPractice(activeCommission, Math.min(10, Math.max(1, dailyGoal - todayCount)));
    else openQuestionBankHome();
  };

  const openPractice = (subject = '') => {
    if (openFeedWithSubject) openFeedWithSubject(subject);
    else openQuestionBankHome();
  };

  return (
    <main className="home-simple-shell home-mobile-main">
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
        <button type="button" className="home-settings-button" aria-label="Practice settings" onClick={() => setShowSettings(true)}>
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

      <section className="home-start-card" aria-label="Today’s practice focus">
        <div className="home-start-topline">
          <span className="home-exam-pill">{activeCommission}</span>
          <button type="button" onClick={() => setShowSettings(true)}>Change exam</button>
        </div>

        <div className="home-start-content">
          <div>
            <span className="home-eyebrow">{hasStarted ? 'TODAY’S PRACTICE' : 'FREE PAPER'}</span>
            <h2>{todayCount >= dailyGoal ? 'Daily question goal complete' : hasStarted ? `Continue ${activeCommission} practice` : (freePaper ? `${freePaper.examName} · ${freePaper.year}` : `Explore ${activeCommission} papers`)}</h2>
            <p>{hasStarted
              ? 'Continue with verified PYQs and review the reasoning behind your answers.'
              : freePaper ? `${freePaper.count} official questions with explanations · ${verifiedQuestionBankLabel}.` : 'Choose an official paper from the verified question bank.'}</p>
          </div>
        </div>

        <button type="button" className="home-start-button" onClick={startMainAction}>
          <Play size={17} fill="currentColor" />
          {todayCount >= dailyGoal ? 'Review my progress' : hasStarted ? 'Continue practice' : 'Start free paper'}
          <ChevronRight size={18} />
        </button>
        {!hasStarted && <p role="progressbar" aria-label="Today’s question goal" aria-valuemin={0} aria-valuemax={dailyGoal} aria-valuenow={Math.min(todayCount, dailyGoal)} aria-valuetext={`${todayCount} of ${dailyGoal} questions answered today`} className="home-single-goal">Today: {todayCount} / {dailyGoal} questions · Across all exams</p>}
      </section>

      {hasStarted && (
        <section className="home-progress-strip" aria-label="Your progress">
          <button type="button" onClick={() => setView('dashboard')} aria-label={`View today's progress: ${todayCount} of ${dailyGoal} questions`}>
            <span><Target size={18} aria-hidden="true" /> Today</span>
            <strong role="progressbar" aria-label="Today’s question goal" aria-valuemin={0} aria-valuemax={dailyGoal}
              aria-valuenow={Math.min(todayCount, dailyGoal)} aria-valuetext={`${todayCount} of ${dailyGoal} questions answered today`}>
              {todayCount}/{dailyGoal}
            </strong>
          </button>
          <button type="button" onClick={() => setView('dashboard')} aria-label={`View accuracy: ${accuracy}%`}>
            <span>Accuracy</span><strong>{accuracy}%</strong>
          </button>
          <button type="button" onClick={() => setView('dashboard')} aria-label={`View streak: ${currentStreak} days`}>
            <span>Streak</span><strong>{currentStreak} days</strong>
          </button>
          <button type="button" className="home-progress-link" onClick={() => setView('dashboard')} aria-label="Open progress">
            <ChevronRight size={19} />
          </button>
        </section>
      )}

      <AskParikshaButton onClick={() => setView('ai-copilot')} />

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
          <div><h2>Free paper · {activeCommission}</h2><p>One free paper included with your account.</p></div>
          <button type="button" onClick={openQuestionBankHome}>All papers <ChevronRight size={15} /></button>
        </div>
        <button type="button" className="home-paper-row" aria-label={freePaper ? `Open ${freePaper.examName} · ${freePaper.year}` : `Browse ${activeCommission} papers`}
          onClick={() => freePaper
            ? openExam(freePaper.examName, activeCommission, freePaper.examType, freePaper.year)
            : openQuestionBankHome()}>
          <span className="home-paper-row-icon"><FileText size={20} aria-hidden="true" /></span>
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
