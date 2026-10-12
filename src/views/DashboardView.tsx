import { useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Flame,
  Layers3,
  X,
} from "lucide-react";
import { type CommissionMap, type View } from "../types/index";
import { type UserStats } from "../lib/stats";
import { progressData, paceLabel } from "./progress/progressData";
import { ProgressArtwork } from "./progress/ProgressArtwork";
import { AccuracyRing } from "./progress/AccuracyRing";
import { SubjectArtwork } from "./CurrentAffairsArtwork";
import "./progress-page.css";

interface DashboardViewProps {
  user: { displayName: string | null; uid: string };
  availableSubjects: string[];
  commissionMap: CommissionMap;
  stats: UserStats;
  setView: (v: View) => void;
  openCommission?: (c: string) => void;
  startPractice: (
    examName: string,
    year: number,
    subject?: string,
    topic?: string,
  ) => void;
  onOpenFeed?: (subject?: string) => void;
}

function SubjectMark({ subject }: { subject: string }) {
  return (
    <span className="pg-subject-mark">
      <SubjectArtwork subject={subject} />
    </span>
  );
}

export function DashboardView({
  user,
  availableSubjects,
  stats,
  setView,
  onOpenFeed,
}: DashboardViewProps) {
  const data = useMemo(() => progressData(stats), [stats]);
  const [allSubjects, setAllSubjects] = useState(false);
  const [subjectOrder, setSubjectOrder] = useState("volume");
  const [historyFilter, setHistoryFilter] = useState<"all" | "mistakes">("all");
  const [allHistory, setAllHistory] = useState(false);
  const hasData = data.totalAnswered > 0;
  const weekTotal = data.week.reduce((sum, day) => sum + day.count, 0);
  const activeDays = data.week.filter((day) => day.count > 0).length;
  const maxDay = Math.max(...data.week.map((day) => day.count), 1);
  const history = data.recent.filter(
    (row) => historyFilter === "all" || !row.correct,
  );
  const visibleHistory = allHistory ? history : history.slice(0, 3);
  const orderedSubjects =
    subjectOrder === "accuracy"
      ? [...data.subjects].sort(
          (a, b) => a.accuracy - b.accuracy || b.total - a.total,
        )
      : data.subjects;
  const subjects = allSubjects ? orderedSubjects : orderedSubjects.slice(0, 6);
  const eligibleFocus =
    data.focus &&
    availableSubjects.find(
      (subject) =>
        subject.trim().toLowerCase() ===
        data.focus!.subject.trim().toLowerCase(),
    );
  const firstName = user.displayName?.trim().split(/\s+/)[0] || "Aspirant";
  const openLibrary = (subject?: string) => {
    const resolved =
      subject &&
      availableSubjects.find(
        (item) => item.trim().toLowerCase() === subject.trim().toLowerCase(),
      );
    if (onOpenFeed) onOpenFeed(resolved || undefined);
    else setView("feed");
  };

  return (
    <div className="pg-page">
      <header className="pg-header">
        <div className="pg-heading">
          <span className="pg-heading-mark" aria-hidden="true">
            <BarChart3 size={23} />
          </span>
          <div>
            <h1>My Progress</h1>
            <p>See what’s working. Know where to focus next.</p>
          </div>
        </div>
        {hasData && (
          <button
            className="pg-button pg-button-secondary"
            onClick={() => setView("home")}
          >
            Browse exams <ArrowRight size={16} />
          </button>
        )}
      </header>

      {!hasData ? (
        <section className="pg-empty pg-card">
          <ProgressArtwork />
          <span className="pg-eyebrow">YOUR FIRST STEP</span>
          <h2>
            A little practice.
            <br />A clearer picture.
          </h2>
          <p>
            Answer a few questions to see your accuracy, subject strengths and
            areas to revisit. Your progress starts with your first session.
          </p>
          <button className="pg-button" onClick={() => setView("home")}>
            Find a paper <ArrowRight size={17} />
          </button>
        </section>
      ) : (
        <>
          <section
            className="pg-overview pg-card"
            aria-labelledby="pg-overview-title"
          >
            <div className="pg-overview-top">
              <div className="pg-overview-copy">
                <span className="pg-eyebrow">
                  <span className="pg-live-dot" /> YOUR PRACTICE STORY
                </span>
                <h2 id="pg-overview-title">
                  Your effort.
                  <br />
                  <span>Made visible.</span>
                </h2>
                <p>
                  {firstName}, take a moment to see how far your practice has
                  come — and choose your next step.
                </p>
                <div className="pg-metrics">
                  <div>
                    <span className="pg-metric-icon">
                      <CheckCircle2 size={18} />
                    </span>
                    <strong>
                      {data.totalAnswered.toLocaleString("en-IN")}
                    </strong>
                    <span className="pg-metric-label">Questions answered</span>
                  </div>
                  <div>
                    <span className="pg-metric-icon">
                      <Layers3 size={18} />
                    </span>
                    <strong>{data.subjects.length}</strong>
                    <span className="pg-metric-label">Subjects practised</span>
                  </div>
                  <div>
                    <span className="pg-metric-icon pg-tone-gold">
                      <Flame size={18} />
                    </span>
                    <strong>
                      {data.streak}
                      <span> {data.streak === 1 ? "day" : "days"}</span>
                    </strong>
                    <span className="pg-metric-label">Current streak</span>
                  </div>
                </div>
              </div>
              <div className="pg-accuracy-panel">
                <div className="pg-accuracy-sticker">
                  <CheckCircle2 size={14} /> Your recorded answers
                </div>
                <AccuracyRing value={data.overallAccuracy} />
                <p>
                  {data.overallAccuracy === null
                    ? "No subject results yet"
                    : `${data.subjects.reduce((sum, row) => sum + row.correct, 0).toLocaleString("en-IN")} correct / ${data.taggedAnswered.toLocaleString("en-IN")} answered`}
                </p>
                {data.taggedAnswered !== data.totalAnswered &&
                  data.overallAccuracy !== null && (
                    <small>Accuracy uses subject-tagged answers.</small>
                  )}
              </div>
            </div>
          </section>

          {data.focus && (
            <div className="pg-focus pg-card">
              <span className="pg-focus-icon" aria-hidden="true">
                <ArrowDownRight size={20} />
              </span>
              <div>
                <strong>
                  Revisit {data.focus.topic || data.focus.subject}
                </strong>
                <p>
                  {data.focus.accuracy}% from {data.focus.total} answers
                  {data.focus.total < 5 ? " · early sample" : ""}. Try a focused
                  revision session.
                </p>
                <button
                  className="pg-text-button"
                  onClick={() => openLibrary(data.focus!.subject)}
                >
                  {eligibleFocus
                    ? `Explore ${eligibleFocus}`
                    : "Browse subjects"}{" "}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
          <div className="pg-main-grid">
            <section
              className="pg-card pg-subjects"
              aria-labelledby="pg-subject-title"
            >
              <div className="pg-section-heading">
                <div>
                  <span className="pg-eyebrow">FIND YOUR FOCUS</span>
                  <h2 id="pg-subject-title">Subject performance</h2>
                  <p>A clearer picture of each subject.</p>
                </div>
                <label className="pg-subject-sort">
                  <span className="sr-only">Sort subjects</span>
                  <select
                    aria-label="Sort subjects"
                    value={subjectOrder}
                    onChange={(event) => setSubjectOrder(event.target.value)}
                  >
                    <option value="volume">Most practised</option>
                    <option value="accuracy">Lowest accuracy</option>
                  </select>
                </label>
              </div>
              {subjects.length ? (
                <div className="pg-subject-list">
                  {subjects.map((row) => (
                    <div className="pg-subject-row" key={row.subject}>
                      <div className="pg-subject-top">
                        <SubjectMark subject={row.subject} />
                        <strong>
                          {row.accuracy}
                          <span>%</span>
                        </strong>
                      </div>
                      <div className="pg-subject-copy">
                        <h3>{row.subject}</h3>
                        <p>
                          {row.correct} / {row.total} correct
                          {row.total < 5 ? " · early sample" : ""}
                        </p>
                        <div
                          className="pg-track"
                          role="progressbar"
                          aria-label={`${row.subject} accuracy`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={row.accuracy}
                        >
                          <span
                            style={{
                              width: `${Math.min(100, Math.max(0, row.accuracy))}%`,
                            }}
                          />
                        </div>
                      </div>
                      <button
                        className="pg-subject-action"
                        aria-label={`Explore ${row.subject} questions`}
                        onClick={() => openLibrary(row.subject)}
                      >
                        Explore <ArrowRight size={15} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="pg-muted">
                  Subject results will appear when your answers have subject
                  tags.
                </p>
              )}
              {data.subjects.length > 6 && (
                <button
                  className="pg-text-button pg-show-more"
                  aria-expanded={allSubjects}
                  onClick={() => setAllSubjects((value) => !value)}
                >
                  {allSubjects
                    ? "Show fewer subjects"
                    : `View all ${data.subjects.length} subjects`}{" "}
                  <ChevronDown size={16} />
                </button>
              )}
            </section>

            <section
              className="pg-card pg-week"
              aria-labelledby="pg-week-title"
            >
              <div className="pg-section-heading">
                <div>
                  <span className="pg-eyebrow">BUILD YOUR RHYTHM</span>
                  <h2 id="pg-week-title">Your last 7 days</h2>
                  <p>
                    {activeDays} active {activeDays === 1 ? "day" : "days"}.
                    Every session matters.
                  </p>
                </div>
                <BarChart3 size={21} aria-hidden="true" />
              </div>
              <div className="pg-week-total">
                <strong>{weekTotal.toLocaleString("en-IN")}</strong>
                <span>
                  questions answered
                  <br />
                  in the last 7 days
                </span>
              </div>
              <div
                className="pg-week-chart"
                role="list"
                aria-label="Daily questions answered"
              >
                {data.week.map((day, index) => (
                  <div
                    role="listitem"
                    aria-label={`${day.date}: ${day.count} questions answered`}
                    title={`${day.date}: ${day.count} questions`}
                    key={day.key}
                    className={index === 6 ? "is-today" : ""}
                  >
                    <strong>{day.count || "—"}</strong>
                    <div className="pg-week-bar" aria-hidden="true">
                      <span
                        style={{ height: `${(day.count / maxDay) * 100}%` }}
                      />
                    </div>
                    <span>{day.label}</span>
                    <small>
                      {index === 6 ? "Today" : day.date.split(" ")[1]}
                    </small>
                  </div>
                ))}
              </div>
              <div className="pg-week-footer">
                <span aria-hidden="true">
                  <Check size={16} />
                </span>
                <p>
                  {weekTotal
                    ? "Every answered question is another step forward."
                    : "A short session today will get your week moving."}
                </p>
              </div>
              <details className="pg-details">
                <summary>
                  More practice insights <ChevronDown size={16} />
                </summary>
                <div>
                  {data.recent.length >= 5 && (
                    <div className="pg-recent-insight">
                      <span>Recent answer accuracy</span>
                      <strong>
                        {Math.round(
                          (data.recent.filter((row) => row.correct).length /
                            data.recent.length) *
                            100,
                        )}
                        %
                      </strong>
                      <p>
                        Correct answers across your latest {data.recent.length}{" "}
                        recorded questions. This sample may differ from your
                        overall accuracy.
                      </p>
                    </div>
                  )}
                  <span className="pg-detail-label">
                    <Clock3 size={16} /> Average answer time{" "}
                    <strong>{paceLabel(data.averagePace)}</strong>
                  </span>
                  <p>
                    Based on timed answers in your latest {data.recent.length}{" "}
                    recorded questions. This is practice pace, not a timed exam
                    score.
                  </p>
                  {data.patterns.length > 0 && (
                    <>
                      <h3>Question patterns</h3>
                      {data.patterns.slice(0, 5).map((row) => (
                        <div className="pg-detail-row" key={row.pattern}>
                          <span>{row.pattern}</span>
                          <strong>
                            {row.accuracy}% <small>· {row.total} answers</small>
                          </strong>
                        </div>
                      ))}
                    </>
                  )}
                  {data.topics.length > 0 && (
                    <>
                      <h3>Topic accuracy</h3>
                      {data.topics.slice(0, 5).map((row) => (
                        <div className="pg-detail-row" key={row.id}>
                          <span>
                            {row.topic || row.subtopic}
                            <small>{row.subject}</small>
                          </span>
                          <strong>
                            {row.accuracy}% <small>· {row.total} answers</small>
                          </strong>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </details>
            </section>
          </div>

          <section
            className="pg-card pg-history"
            aria-labelledby="pg-history-title"
          >
            <div className="pg-history-heading">
              <div className="pg-section-heading">
                <div>
                  <span className="pg-eyebrow">LEARN FROM YOUR ANSWERS</span>
                  <h2 id="pg-history-title">Recent practice</h2>
                  <p>
                    Your latest {data.recent.length} recorded questions. Open a
                    subject to keep practising.
                  </p>
                </div>
              </div>
              <div
                className="pg-history-filter"
                role="group"
                aria-label="Recent practice filter"
              >
                <button
                  aria-pressed={historyFilter === "all"}
                  onClick={() => {
                    setHistoryFilter("all");
                    setAllHistory(false);
                  }}
                >
                  All answers
                </button>
                <button
                  aria-pressed={historyFilter === "mistakes"}
                  onClick={() => {
                    setHistoryFilter("mistakes");
                    setAllHistory(false);
                  }}
                >
                  To revisit{" "}
                  <span>
                    {data.recent.filter((row) => !row.correct).length}
                  </span>
                </button>
              </div>
            </div>
            {visibleHistory.length ? (
              <div className="pg-history-list">
                {visibleHistory.map((row, index) => (
                  <div className="pg-history-row" key={`${row.q}-${index}`}>
                    <span
                      className={`pg-result ${row.correct ? "is-correct" : ""}`}
                      aria-hidden="true"
                    >
                      {row.correct ? <Check size={17} /> : <X size={17} />}
                    </span>
                    <div className="pg-history-copy">
                      <span className="pg-history-meta">
                        {row.subject || "General"}
                        {row.topic ? ` · ${row.topic}` : ""}
                      </span>
                      <h3>{row.q || "Practice question"}</h3>
                      <div>
                        <span
                          className={`pg-result-label ${row.correct ? "is-correct" : ""}`}
                        >
                          {row.correct ? "Correct" : "To revisit"}
                        </span>
                        {row.time && (
                          <span className="pg-answer-time">
                            <Clock3 size={12} /> {row.time}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      className="pg-history-link"
                      aria-label={`Explore questions in ${row.subject || "all subjects"}: ${row.q || "Practice question"}`}
                      onClick={() => openLibrary(row.subject)}
                    >
                      <ArrowRight size={18} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="pg-history-empty">
                <CheckCircle2 size={22} aria-hidden="true" />
                <p>
                  {historyFilter === "mistakes" && data.recent.length
                    ? "No mistakes in your recent recorded answers."
                    : "Recent answers will appear after your next practice session."}
                </p>
              </div>
            )}
            {history.length > 3 && (
              <button
                className="pg-text-button pg-show-more"
                aria-expanded={allHistory}
                onClick={() => setAllHistory((value) => !value)}
              >
                {allHistory
                  ? "Show fewer answers"
                  : `Show all ${history.length} answers`}{" "}
                <ChevronDown size={16} />
              </button>
            )}
          </section>
          <p className="pg-data-note">
            Based on your recorded question practice. Exam results remain in
            each paper’s attempt history.
          </p>
        </>
      )}
    </div>
  );
}
