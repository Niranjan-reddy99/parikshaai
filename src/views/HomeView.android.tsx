import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { type CatalogSummary, type CommissionMap, type View } from '../types';
import { type UserStats, localDateStr } from '../lib/stats';
import { getSubjectEmoji } from '../lib/displayMeta';
import { Confetti } from '../components/ui/Confetti';
import { useDailyOpenCelebration } from '../lib/useDailyOpenCelebration';
import { SPRINT_URL } from '../components/sprint/SprintCard';
import { HomeBoard, buildPaperRows, type HomeTask, type HomeTile } from '../components/home/HomeBoard';
import { computeParikshaScore } from '../lib/parikshaScore';
import { phCapture } from '../lib/posthog';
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
  /** Today's current affairs card, shown under the greeting. */
  currentAffairs?: ReactNode;
  testSeries?: ReactNode;
}

const COMMISSION_ORDER = ['APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB', 'AP', 'TS'];
const PRIMARY_COMMISSIONS = ['APPSC', 'TSPSC', 'UPSC'];

const SUBJECTS = [
  { name: 'History & Culture', short: 'History', feed: 'History', tone: 'amber' },
  { name: 'Polity', short: 'Polity', feed: 'Polity', tone: 'violet' },
  { name: 'Economy', short: 'Economy', feed: 'Economy', tone: 'green' },
  { name: 'Geography', short: 'Geography', feed: 'Geography', tone: 'sky' },
  { name: 'Science & Technology', short: 'Science', feed: 'Science & Technology', tone: 'coral' },
  { name: 'Environment', short: 'Environment', feed: 'Environment', tone: 'green' },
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
  openCommission,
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
  currentAffairs,
  testSeries,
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

  const streak = stats.streak || 0;
  const answered = daily?.answered ?? 0;
  const size = daily?.size ?? 10;
  const dailyDone = Boolean(daily?.completed);

  // What Chiluka says, based on where the student is today.
  const mascotLine = dailyLoading
    ? 'Picking today’s questions for you…'
    : dailyDone
      ? 'Superb! Today’s 10 is done 🎉'
      : daily && answered > 0
        ? `${answered} done, ${size - answered} to go. You’ve got this!`
        : daily && streak > 0
          ? `${streak}-day streak 🔥 Don’t break it today!`
          : daily
            ? 'Your 10 questions for today are ready.'
            : hasStarted
              ? `Let’s hit ${dailyGoal} questions today 💪`
              : 'I’m Chiluka 🦜 Start with a free paper!';
  const mascotMood = dailyDone ? 'cheer' : dailyLoading ? 'think' : 'wave';

  const task: HomeTask = dailyLoading
    ? { title: 'Today’s 10', sub: 'Getting today’s questions ready…', cta: 'Loading', done: 0, total: 10, finished: false, loading: true, onStart: startMainAction }
    : daily
      ? dailyDone
        ? { title: 'Today’s 10 done', sub: doneAction?.detail ?? 'A new set unlocks tomorrow.', cta: doneAction?.label ?? 'Practise more', done: size, total: size, finished: true, loading: false, onStart: startMainAction }
        : { title: 'Today’s 10', sub: `10 real ${activeCommission} exam questions · about 8 minutes`, cta: answered > 0 ? 'Continue' : 'Start', done: answered, total: size, finished: false, loading: false, onStart: startMainAction }
      : hasStarted
        ? { title: `${activeCommission} practice`, sub: `Answer ${dailyGoal} questions to reach today’s goal.`, cta: todayCount > 0 ? 'Continue' : 'Start', done: todayCount, total: dailyGoal, finished: todayCount >= dailyGoal, loading: false, onStart: startMainAction }
        : { title: 'Your first paper', sub: freePaper ? `${freePaper.examName} · ${freePaper.year}` : `${activeCommission} previous-year paper`, note: 'Free · real exam questions', cta: 'Start', done: 0, total: 1, finished: false, loading: false, onStart: startMainAction };

  const openSprint = () => {
    phCapture('sprint_card_clicked', { placement: 'home-phone', played: false });
    window.location.assign(SPRINT_URL);
  };

  const battleRecord = (() => {
    try {
      const r = JSON.parse(localStorage.getItem(`pyq_battle_record_${userId}`) || 'null');
      return r && (r.wins || r.losses || r.draws) ? `${r.wins}W · ${r.losses}L` : null;
    } catch { return null; }
  })();

  const tiles: HomeTile[] = [
    ...SUBJECTS.map(subject => ({ key: subject.name, name: subject.short, hint: 'Practise', emoji: getSubjectEmoji(subject.name), tone: subject.tone, onClick: () => openPractice(subject.feed) })),
    ...(hasStarted && freePaper ? [{
      key: 'free-paper', name: 'Free paper', hint: String(freePaper.year), emoji: '📄', tone: 'paper', badge: 'FREE',
      onClick: () => openExam(freePaper.examName, activeCommission, freePaper.examType, freePaper.year),
    }] : []),
  ];

  return (
    <main>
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
      <HomeBoard
        layout="phone"
        firstName={firstName}
        mascotLine={mascotLine}
        mascotMood={mascotMood}
        exam={activeCommission}
        onChangeExam={() => setShowSettings(true)}
        task={task}
        tiles={tiles}
        onAllSubjects={() => openPractice()}
        battle={{ record: battleRecord, onStart: () => { phCapture('battle_card_clicked', { placement: 'home-phone' }); setView('battle'); } }}
        onSprint={openSprint}
        onStudyHall={() => setView('study-hall')}
        score={computeParikshaScore(stats)}
        onOpenProgress={() => setView('dashboard')}
        papers={buildPaperRows(commissions, catalogSummary, commissionMap)}
        onOpenBoard={(commission) => (openCommission ? openCommission(commission) : openQuestionBankHome())}
        onAllPapers={openQuestionBankHome}
        news={currentAffairs}
        testSeries={testSeries}
      />
    </main>
  );
}
