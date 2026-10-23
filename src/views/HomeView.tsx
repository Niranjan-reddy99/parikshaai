import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  Compass,
  FileText,
  Flame,
  Globe2,
  Landmark,
  Leaf,
  Newspaper,
  Settings2,
  Target,
  TrendingUp,
  Atom,
  Building2,
  ChartNoAxesCombined,
} from "lucide-react";
import { type CatalogSummary, type CommissionMap, type View } from "../types";
import { localDateStr, type UserStats } from "../lib/stats";
import { validDailyGoal } from "../lib/dailyGoal";
import { StudyScene } from "../components/landing/LearningIllustrations";
import { StudyArtwork } from "../components/website/StudyArtwork";
import { PracticeWeek } from "../components/PracticeWeek";
import "./home-workspace.css";
import { getCommissionMark } from "../lib/displayMeta";

interface HomeViewProps {
  catalogSummary: CatalogSummary | null;
  commissionMap: CommissionMap;
  openCommission?: (c: string) => void;
  openExam: (
    examName: string,
    commission: string,
    examType: string,
    preferredYear?: number,
  ) => void;
  startPractice: (
    examName: string,
    year: number,
    subject?: string,
    topic?: string,
  ) => void;
  startCommissionPractice?: (commission: string, count: number) => void;
  setView: (v: View) => void;
  openQuestionBankHome: () => void;
  openFeedWithSubject?: (subject: string) => void;
  stats: UserStats;
  userDisplayName: string | null;
  userId: string;
}

const ORDERED_COMMISSIONS = [
  "UPSC",
  "APPSC",
  "TSPSC",
  "TSLPRB",
  "APSLPRB",
  "APHC",
  "TSHC",
  "SSC",
  "IBPS",
  "RRB",
  "AP",
  "TS",
];

const COMMISSION_META: Record<string, { gradient: string; label: string }> = {
  UPSC: {
    gradient: "linear-gradient(135deg,#0d9488,#14b8a6)",
    label: "Civil Services",
  },
  APPSC: {
    gradient: "linear-gradient(135deg,#064e3b,#059669)",
    label: "Andhra Pradesh",
  },
  TSPSC: {
    gradient: "linear-gradient(135deg,#4c1d95,#7c3aed)",
    label: "Telangana",
  },
  TSLPRB: {
    gradient: "linear-gradient(135deg,#1e4d3b,#0891b2)",
    label: "TS Police",
  },
  APSLPRB: {
    gradient: "linear-gradient(135deg,#0f4c81,#0369a1)",
    label: "AP Police",
  },
  APHC: {
    gradient: "linear-gradient(135deg,#1a237e,#3949ab)",
    label: "AP High Court",
  },
  TSHC: {
    gradient: "linear-gradient(135deg,#4a148c,#7b1fa2)",
    label: "TS High Court",
  },
  SSC: {
    gradient: "linear-gradient(135deg,#92400e,#d97706)",
    label: "Staff Selection",
  },
  IBPS: {
    gradient: "linear-gradient(135deg,#1e3a5f,#3b82f6)",
    label: "Banking",
  },
  RRB: {
    gradient: "linear-gradient(135deg,#7f1d1d,#dc2626)",
    label: "Railways",
  },
  AP: { gradient: "linear-gradient(135deg,#134e4a,#14b8a6)", label: "AP Govt" },
  TS: { gradient: "linear-gradient(135deg,#4a044e,#a21caf)", label: "TS Govt" },
};

interface SubjectCardInfo {
  num: number;
  name: string;
  feedSubject: string;
  keys: string[];
  color: string;
  bg: string;
  softBg: string;
  topics: string;
}

const CANONICAL_SUBJECTS: SubjectCardInfo[] = [
  {
    num: 1,
    name: "Polity & Governance",
    feedSubject: "Polity",
    keys: ["polity", "governance", "constitu"],
    color: "#0d9488",
    bg: "#ecfdf5",
    softBg: "rgba(13,148,136,0.08)",
    topics: "Preamble, Fundamental Rights & Parliament",
  },
  {
    num: 2,
    name: "Indian Economy",
    feedSubject: "Economy",
    keys: ["economy", "economic", "finance"],
    color: "#c2410c",
    bg: "#ffedd5",
    softBg: "rgba(194,65,12,0.08)",
    topics: "Monetary Policy, Inflation, Budget & Schemes",
  },
  {
    num: 3,
    name: "Environment & Ecology",
    feedSubject: "Environment",
    keys: ["environment", "ecology", "enviro"],
    color: "#047857",
    bg: "#d1fae5",
    softBg: "rgba(4,120,87,0.08)",
    topics: "Biodiversity, Climate Change, Ramsar & Wildlife",
  },
  {
    num: 4,
    name: "History & Culture",
    feedSubject: "History",
    keys: ["history", "culture", "art"],
    color: "#92400e",
    bg: "#fef3c7",
    softBg: "rgba(146,64,14,0.08)",
    topics: "Ancient, Medieval, Modern & Art Heritage",
  },
  {
    num: 5,
    name: "Geography",
    feedSubject: "Geography",
    keys: ["geography", "geo"],
    color: "#0284c7",
    bg: "#e0f2fe",
    softBg: "rgba(2,132,199,0.08)",
    topics: "Physical, Indian, Economic & World Maps",
  },
  {
    num: 6,
    name: "Science & Technology",
    feedSubject: "Science & Technology",
    keys: ["science", "tech", "biology", "physics", "chemistry"],
    color: "#7c3aed",
    bg: "#ede9fe",
    softBg: "rgba(124,58,237,0.08)",
    topics: "Space, Biotechnology, AI, Defense & Health",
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
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLSelectElement>("select")?.focus();
    return () => previous?.focus();
  }, []);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        backdropFilter: "blur(5px)",
        zIndex: 250,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="club-goals-title"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
          if (event.key !== "Tab") return;
          const controls =
            dialogRef.current?.querySelectorAll<HTMLElement>("select, button");
          if (!controls?.length) return;
          const first = controls[0],
            last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          }
          if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg, #ffffff)",
          borderRadius: 20,
          padding: 24,
          maxHeight: "calc(100dvh - 32px)",
          overflowY: "auto",
          width: "min(360px, calc(100vw - 32px))",
          boxShadow: "0 24px 48px -12px rgba(0,0,0,0.2)",
          border: "1px solid var(--border, #e2e8f0)",
        }}
      >
        <div
          id="club-goals-title"
          style={{
            fontSize: 16,
            fontWeight: 800,
            color: "var(--text, #0f172a)",
            marginBottom: 4,
          }}
        >
          Update Prep Settings
        </div>
        <div
          style={{
            fontSize: 12.5,
            color: "var(--text-tert, #64748b)",
            marginBottom: 20,
          }}
        >
          Set your target commission and daily question goal.
        </div>

        <label style={{ display: "block", marginBottom: 14 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 750,
              color: "var(--text-tert)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 6,
            }}
          >
            Target Commission
          </div>
          <select
            value={commission}
            onChange={(e) => setCommission(e.target.value)}
            style={{
              width: "100%",
              padding: "9px 12px",
              borderRadius: 10,
              border: "1px solid var(--border, #e2e8f0)",
              background: "var(--bg-alt, #f8fafc)",
              fontSize: 13,
              fontFamily: "inherit",
              color: "var(--text, #0f172a)",
              fontWeight: 600,
            }}
          >
            {commissions.map((c) => (
              <option key={c} value={c}>
                {getCommissionMark(c)} - {c} ({COMMISSION_META[c]?.label || c})
              </option>
            ))}
          </select>
        </label>

        <label style={{ display: "block", marginBottom: 20 }}>
          <div
            style={{
              fontSize: 11,
              fontWeight: 750,
              color: "var(--text-tert)",
              textTransform: "uppercase",
              letterSpacing: "0.06em",
              marginBottom: 6,
            }}
          >
            Daily Target (Questions)
          </div>
          <select
            value={goal}
            onChange={(e) => setGoal(Number(e.target.value))}
            style={{
              width: "100%",
              padding: "9px 12px",
              borderRadius: 10,
              border: "1px solid var(--border, #e2e8f0)",
              background: "var(--bg-alt, #f8fafc)",
              fontSize: 13,
              fontFamily: "inherit",
              color: "var(--text, #0f172a)",
              fontWeight: 600,
            }}
          >
            {[10, 15, 20, 25, 30, 40, 50].map((g) => (
              <option key={g} value={g}>
                {g} questions/day
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: 1,
              padding: "9px 0",
              borderRadius: 10,
              border: "1px solid var(--border, #e2e8f0)",
              background: "transparent",
              fontSize: 12.5,
              fontWeight: 700,
              color: "var(--text-sec, #64748b)",
              cursor: "pointer",
              fontFamily: "inherit",
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSave(goal, commission)}
            style={{
              flex: 1,
              padding: "9px 0",
              borderRadius: 10,
              border: "none",
              background: "#0d9488",
              fontSize: 12.5,
              fontWeight: 750,
              color: "#ffffff",
              cursor: "pointer",
              fontFamily: "inherit",
              boxShadow: "0 4px 12px rgba(13,148,136,0.35)",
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
  const [showGoals, setShowGoals] = useState(false);

  const firstName = userDisplayName?.split(" ")[0] || "Aspirant";

  const [dailyGoal, setDailyGoal] = useState(() =>
    validDailyGoal(
      Number(localStorage.getItem(`pyq_dailygoal_${userId}`) || "20"),
    ),
  );
  const [targetCommission, setTargetCommission] = useState(
    () => localStorage.getItem(`pyq_targetcommission_${userId}`) || "UPSC",
  );

  const today = localDateStr();
  const todayCount = stats.dailyActivity?.[today] || 0;
  const goalPct =
    todayCount >= dailyGoal
      ? 100
      : Math.min(99, Math.round((todayCount / dailyGoal) * 100));
  const remainingToday = Math.max(dailyGoal - todayCount, 0);

  const hasActivityToday = todayCount > 0;

  // Commission list
  const summaryCommissions = catalogSummary?.commissions || [];
  const commissions = (
    summaryCommissions.length
      ? summaryCommissions.map((item) => item.commission)
      : Object.keys(commissionMap)
  ).sort((a, b) => {
    const ai = ORDERED_COMMISSIONS.indexOf(a),
      bi = ORDERED_COMMISSIONS.indexOf(b);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });
  const summaryByCommission = new Map(
    summaryCommissions.map((item) => [item.commission, item]),
  );
  const commissionStats = commissions.map((c) => {
    const summary = summaryByCommission.get(c);
    if (summary) {
      return {
        commission: c,
        totalQs: summary.questions,
        yearCount: summary.years,
        papers: summary.papers,
        meta: COMMISSION_META[c] || {
          gradient: "linear-gradient(135deg,#334155,#64748b)",
          label: summary.full_name,
        },
        label: summary.full_name,
      };
    }
    const exams = commissionMap[c] || {};
    const totalQs = Object.values(exams).reduce((s, e) => s + e.count, 0);
    const allYears = [
      ...new Set(Object.values(exams).flatMap((e) => e.years)),
    ].sort((a, b) => b - a);
    const papers = Object.keys(exams).length;
    return {
      commission: c,
      totalQs,
      yearCount: allYears.length,
      papers,
      meta: COMMISSION_META[c],
      label: COMMISSION_META[c]?.label || c,
    };
  });

  // Next step card content
  const nextStep = (() => {
    if (todayCount >= dailyGoal) {
      return {
        chip: "Target Reached",
        heading: `Daily ${targetCommission} Target Accomplished!`,
        sub: `You've reached your daily question goal. Review your results and choose one concept to revisit tomorrow.`,
        primaryLabel: "Review my progress",
        primaryAction: () => setView("dashboard"),
        secondaryLabel: `${todayCount}/${dailyGoal} completed`,
      };
    }
    if (hasActivityToday) {
      return {
        chip: "In Progress",
        heading: `Continue ${targetCommission} Prep Session`,
        sub: `You are on a roll! Just ${remainingToday} more question${remainingToday === 1 ? "" : "s"} needed to lock in today's target.`,
        primaryLabel: "Continue practice",
        primaryAction: () =>
          startCommissionPractice
            ? startCommissionPractice(
                targetCommission,
                Math.min(10, remainingToday),
              )
            : openQuestionBankHome(),
        secondaryLabel: `${todayCount}/${dailyGoal} done`,
      };
    }
    return {
      chip: "Daily Strategy Focus",
      heading: `Practice ${targetCommission} Prelims Questions`,
      sub: `Start a short ${targetCommission} PYQ session, then review your answers. Your daily goal is ${dailyGoal} questions across all exams.`,
      primaryLabel: `Start practicing (${Math.min(10, dailyGoal)} Qs)`,
      primaryAction: () =>
        startCommissionPractice
          ? startCommissionPractice(targetCommission, Math.min(10, dailyGoal))
          : openQuestionBankHome(),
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

  const dateLabel = new Date()
    .toLocaleDateString("en-IN", {
      weekday: "long",
      day: "numeric",
      month: "long",
    })
    .toUpperCase();

  const subjectTotals = Object.values(stats.bySubject || {});
  const attempts = subjectTotals.reduce((sum, item) => sum + item.total, 0);
  const accuracy = attempts
    ? Math.round(
        (subjectTotals.reduce((sum, item) => sum + item.correct, 0) /
          attempts) *
          100,
      )
    : null;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const activeStreak = [today, localDateStr(yesterday)].includes(
    stats.lastActiveDate,
  )
    ? stats.streak
    : 0;
  const subjectIcons = [
    Landmark,
    ChartNoAxesCombined,
    Leaf,
    Building2,
    Globe2,
    Atom,
  ];
  return (
    <main className="club-home">
      {showGoals && (
        <GoalsModal
          dailyGoal={dailyGoal}
          targetCommission={targetCommission}
          commissions={commissions}
          onSave={handleSaveGoals}
          onClose={() => setShowGoals(false)}
        />
      )}
      <header className="club-home-heading">
        <div>
          <span className="club-eyebrow">
            YOUR DAILY PRACTICE CLUB · {dateLabel}
          </span>
          <h1>
            Welcome back, {firstName}
            <span className="club-greeting-mark" aria-hidden="true">
              ✳
            </span>
          </h1>
          <p>Make room for a little progress today.</p>
        </div>
        <button
          type="button"
          className="club-subtle-button"
          onClick={() => setShowGoals(true)}
        >
          <Settings2 size={17} />
          Study settings
        </button>
      </header>
      <div className="club-home-layout">
        <div className="club-home-main">
          <section
            className="club-focus"
            role="region"
            aria-label="Today’s practice focus"
          >
            <div className="club-focus-content">
              <div className="club-focus-top">
                <span className="club-eyebrow">ONE SESSION AT A TIME</span>
                <span className="club-status">{nextStep.chip}</span>
              </div>
              <h2>
                {remainingToday === 0
                  ? "A good day’s work."
                  : hasActivityToday
                    ? "Let’s pick up where you left off."
                    : "A little practice. A clearer next step."}
              </h2>
              <p>{nextStep.sub}</p>
              <div className="club-focus-action">
                <button
                  type="button"
                  className="club-primary"
                  onClick={nextStep.primaryAction}
                >
                  {nextStep.primaryLabel}
                  <ArrowRight size={18} />
                </button>
                <button
                  type="button"
                  className="club-text-link"
                  onClick={() => setShowGoals(true)}
                >
                  {targetCommission}
                  <Settings2 size={14} />
                </button>
              </div>
            </div>
            <div className="club-focus-art" aria-hidden="true">
              {remainingToday === 0 ? (
                <StudyArtwork variant="progress" />
              ) : (
                <StudyScene chapter={0} />
              )}
            </div>
            <div className="club-daily-progress">
              <div>
                <span>Today’s question goal</span>
                <strong>
                  {todayCount} / {dailyGoal}
                  <small>Across all exams</small>
                </strong>
              </div>
              <div
                className="club-progress-track"
                role="progressbar"
                aria-label="Today’s question goal"
                aria-valuemin={0}
                aria-valuemax={dailyGoal}
                aria-valuenow={Math.min(todayCount, dailyGoal)}
              >
                <span style={{ width: `${goalPct}%` }} />
              </div>
              <span>{goalPct}%</span>
            </div>
          </section>
          <section className="club-library">
            <div className="club-section-heading">
              <div>
                <span className="club-eyebrow">FOLLOW YOUR CURIOSITY</span>
                <h2>One subject. A sharper focus.</h2>
              </div>
              <button
                type="button"
                className="club-text-link"
                onClick={() =>
                  openFeedWithSubject
                    ? openFeedWithSubject("")
                    : openQuestionBankHome()
                }
              >
                Practice hub
                <ArrowUpRight size={16} />
              </button>
            </div>
            <div className="club-subject-grid">
              {CANONICAL_SUBJECTS.map((subject, i) => {
                const Icon = subjectIcons[i];
                return (
                  <button
                    type="button"
                    className="club-subject"
                    key={subject.num}
                    onClick={() =>
                      openFeedWithSubject
                        ? openFeedWithSubject(subject.feedSubject)
                        : openQuestionBankHome()
                    }
                  >
                    <span
                      className={`club-subject-icon club-subject-tone-${i}`}
                    >
                      <Icon size={24} strokeWidth={1.6} />
                    </span>
                    <span className="club-subject-copy">
                      <strong>{subject.name}</strong>
                      <span>{subject.topics}</span>
                    </span>
                    <ArrowUpRight size={17} className="club-subject-arrow" />
                    <span className="club-subject-foot">
                      Explore official PYQs
                      <ArrowRight size={14} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
          <section className="club-library">
            <div className="club-section-heading">
              <div>
                <span className="club-eyebrow">MAKE IT YOUR OWN</span>
                <h2>Your exam starts here.</h2>
              </div>
              <button
                type="button"
                className="club-text-link"
                onClick={openQuestionBankHome}
              >
                All papers
                <ArrowUpRight size={16} />
              </button>
            </div>
            <div className="club-commission-grid">
              {commissionStats.map((item) => (
                <button
                  type="button"
                  className="club-commission"
                  key={item.commission}
                  onClick={() =>
                    openCommission
                      ? openCommission(item.commission)
                      : openQuestionBankHome()
                  }
                >
                  <span className="club-commission-mark">
                    <Compass size={22} />
                  </span>
                  <strong>
                    {item.commission === "TSPSC"
                      ? "TGPSC / TSPSC"
                      : item.commission}
                  </strong>
                  <p>{item.label}</p>
                  <span className="club-commission-count">
                    {item.totalQs.toLocaleString("en-IN")} questions
                    <ArrowUpRight size={15} />
                  </span>
                </button>
              ))}
            </div>
            {!commissionStats.length && (
              <div className="club-empty">
                <BookOpen size={28} />
                <h3>Your paper catalog is getting ready.</h3>
                <p>Open the library to find available exams.</p>
                <button
                  type="button"
                  onClick={openQuestionBankHome}
                  className="club-text-link"
                >
                  Browse the library
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
          </section>
        </div>
        <aside
          className="club-home-aside"
          aria-label="Preparation plan and progress"
        >
          <section className="club-snapshot">
            <span className="club-eyebrow">YOUR PREPARATION, IN CONTEXT</span>
            <h2>Small steps add up.</h2>
            <div className="club-snapshot-row">
              <span>
                <FileText size={17} />
                Questions answered
              </span>
              <strong>{stats.totalAnswered.toLocaleString("en-IN")}</strong>
            </div>
            <div className="club-snapshot-row">
              <span>
                <Target size={17} />
                Accuracy
              </span>
              <strong>{accuracy === null ? "—" : `${accuracy}%`}</strong>
            </div>
            <div className="club-snapshot-row">
              <span>
                <Flame size={17} />
                Current streak
              </span>
              <strong>{activeStreak} days</strong>
            </div>
            {accuracy === null && (
              <p className="club-caption">
                Your first session will give these numbers a starting point.
              </p>
            )}
            <button
              type="button"
              className="club-text-link"
              onClick={() => setView("dashboard")}
            >
              See your progress
              <ArrowUpRight size={16} />
            </button>
          </section>
          <section className="club-week">
            <PracticeWeek activity={stats.dailyActivity || {}} />
          </section>
          <button
            type="button"
            className="club-news-card"
            onClick={() => setView("current-affairs")}
          >
            <span className="club-eyebrow">
              <Newspaper size={15} />A LITTLE CONTEXT GOES A LONG WAY
            </span>
            <h2>
              Today’s news.
              <br />
              Tomorrow’s exam.
            </h2>
            <p>Connect current affairs to your syllabus.</p>
            <span className="club-text-link">
              Read current affairs
              <ArrowRight size={16} />
            </span>
            <svg viewBox="0 0 160 60" fill="none" aria-hidden="true">
              <path
                d="M12 44c39-38 75-8 126-28m-13-3 15 2-8 14"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="m48 15 3 6 7 1-5 4 1 7-6-3-6 3 1-7-5-4 7-1 3-6Z"
                stroke="currentColor"
              />
            </svg>
          </button>
          <div className="club-quiet-note">
            <span aria-hidden="true">✳</span>
            <p>
              A focused session is a good session.
              <br />
              Start where you are.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );
}
