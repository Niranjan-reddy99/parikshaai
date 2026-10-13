import { useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Flame,
  Lightbulb,
  Target,
  X,
} from "lucide-react";
import type { CommissionMap, View } from "../types";
import type { UserStats } from "../lib/stats";
import { progressData, paceLabel } from "./progress/progressData";
import { AccuracyTrend } from "./progress/AccuracyTrend";
import { ProgressArtwork } from "./progress/ProgressArtwork";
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

export function DashboardView({
  user,
  availableSubjects,
  stats,
  setView,
  onOpenFeed,
}: DashboardViewProps) {
  const data = useMemo(() => progressData(stats), [stats]);
  const [tab, setTab] = useState<"overview" | "answers">("overview");
  const [subjectOrder, setSubjectOrder] = useState("volume");
  const [allSubjects, setAllSubjects] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<"all" | "mistakes">("all");
  const [allHistory, setAllHistory] = useState(false);
  const hasData = data.totalAnswered > 0;
  const orderedSubjects =
    subjectOrder === "accuracy"
      ? [...data.subjects].sort(
          (a, b) => a.accuracy - b.accuracy || b.total - a.total,
        )
      : data.subjects;
  const subjects = allSubjects ? orderedSubjects : orderedSubjects.slice(0, 6);
  const history = data.recent.filter(
    (row) => historyFilter === "all" || !row.correct,
  );
  const visibleHistory = allHistory ? history : history.slice(0, 5);
  const weekTotal = data.week.reduce((sum, day) => sum + day.count, 0);
  const activeDays = data.week.filter((day) => day.count > 0).length;
  const maxDay = Math.max(...data.week.map((day) => day.count), 1);
  const correct = data.subjects.reduce((sum, row) => sum + row.correct, 0);
  const eligibleSubject = (subject?: string) =>
    subject
      ? availableSubjects.find(
          (value) =>
            value.trim().toLowerCase() === subject.trim().toLowerCase(),
        )
      : undefined;
  const openLibrary = (subject?: string) => {
    if (onOpenFeed) onOpenFeed(eligibleSubject(subject));
    else setView("feed");
  };
  const firstName = user.displayName?.trim().split(/\s+/)[0] || "Aspirant";

  return (
    <div className="pg-page">
      <header className="pg-header">
        <div>
          <span className="pg-kicker">
            <BarChart3 size={14} /> YOUR PREPARATION
          </span>
          <h1>My Progress</h1>
          <p>{firstName}, see what’s working and choose your next step.</p>
        </div>
        {hasData && (
          <button className="pg-button" onClick={() => setView("home")}>
            Browse exams <ArrowRight size={16} />
          </button>
        )}
      </header>
      {!hasData ? (
        <section className="pg-empty pg-panel">
          <ProgressArtwork />
          <span className="pg-kicker">START WITH ONE SESSION</span>
          <h2>Your progress starts here.</h2>
          <p>
            Answer a few questions. We’ll help you see your accuracy, subject
            strengths and areas to revisit.
          </p>
          <button className="pg-button" onClick={() => setView("home")}>
            Find a paper <ArrowRight size={16} />
          </button>
        </section>
      ) : (
        <>
          <section className="pg-stat-grid" aria-label="Practice summary">
            <div className="pg-stat pg-stat-primary">
              <span className="pg-stat-label">
                <CheckCircle2 size={16} /> Questions answered
              </span>
              <strong>{data.totalAnswered.toLocaleString("en-IN")}</strong>
              <small>
                Across {data.subjects.length} practised{" "}
                {data.subjects.length === 1 ? "subject" : "subjects"}
              </small>
              <span className="pg-stat-decoration" aria-hidden="true" />
            </div>
            <div className="pg-stat">
              <span className="pg-stat-label">
                <Target size={16} /> Overall accuracy
              </span>
              <div className="pg-stat-value">
                <strong>
                  {data.overallAccuracy === null
                    ? "—"
                    : `${data.overallAccuracy}%`}
                </strong>
                {data.overallAccuracy !== null && (
                  <svg
                    viewBox="0 0 40 40"
                    aria-hidden="true"
                    className="pg-mini-ring"
                  >
                    <circle cx="20" cy="20" r="16" className="pg-ring-track" />
                    <circle
                      cx="20"
                      cy="20"
                      r="16"
                      pathLength="100"
                      strokeDasharray={`${Math.min(100, data.overallAccuracy)} 100`}
                      transform="rotate(-90 20 20)"
                      className="pg-ring-value"
                    />
                  </svg>
                )}
              </div>
              <small>
                {data.overallAccuracy === null
                  ? "No subject results yet"
                  : `${correct.toLocaleString("en-IN")} correct / ${data.taggedAnswered.toLocaleString("en-IN")} answered`}
              </small>
              {data.taggedAnswered !== data.totalAnswered &&
                data.overallAccuracy !== null && (
                  <small>Uses subject-tagged answers</small>
                )}
            </div>
            <div className="pg-stat">
              <span className="pg-stat-label pg-stat-warm">
                <Flame size={16} /> Current streak
              </span>
              <strong>
                {data.streak}
                <span> {data.streak === 1 ? "day" : "days"}</span>
              </strong>
              <small>
                {data.streak
                  ? "A routine worth keeping"
                  : "A fresh start is one session away"}
              </small>
            </div>
            <div className="pg-stat">
              <span className="pg-stat-label pg-stat-blue">
                <Clock3 size={16} /> Average answer time
              </span>
              <strong>{paceLabel(data.averagePace)}</strong>
              <small>From recent timed answers</small>
            </div>
          </section>

          <div
            className="pg-tabs"
            role="tablist"
            aria-label="Progress sections"
          >
            {(["overview", "answers"] as const).map((value) => (
              <button
                key={value}
                role="tab"
                id={`pg-tab-${value}`}
                aria-controls={`pg-panel-${value}`}
                aria-selected={tab === value}
                tabIndex={tab === value ? 0 : -1}
                onClick={() => setTab(value)}
                onKeyDown={(event) => {
                  if (
                    ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                      event.key,
                    )
                  ) {
                    event.preventDefault();
                    const next =
                      event.key === "Home"
                        ? "overview"
                        : event.key === "End"
                          ? "answers"
                          : value === "overview"
                            ? "answers"
                            : "overview";
                    setTab(next);
                    document.getElementById(`pg-tab-${next}`)?.focus();
                  }
                }}
              >
                {value === "overview" ? "Overview" : "Recent answers"}
                {value === "answers" && data.recent.length > 0 && (
                  <span>{data.recent.length}</span>
                )}
              </button>
            ))}
          </div>
          {tab === "overview" ? (
            <div
              id="pg-panel-overview"
              role="tabpanel"
              aria-labelledby="pg-tab-overview"
            >
              <div className="pg-top-grid">
                <section className="pg-panel pg-trend-panel">
                  <div className="pg-section-heading">
                    <div>
                      <h2>Accuracy over recent answers</h2>
                      <p>
                        Up to five answers per point · your latest{" "}
                        {data.recent.length} recorded questions
                      </p>
                    </div>
                    <span className="pg-label-chip">Practice</span>
                  </div>
                  <AccuracyTrend attempts={data.recent} />
                </section>
                <section className="pg-focus-panel">
                  <span className="pg-focus-mark" aria-hidden="true">
                    <Lightbulb size={22} />
                  </span>
                  <span className="pg-kicker">YOUR NEXT FOCUS</span>
                  {data.focus ? (
                    <>
                      <h2>Revisit {data.focus.topic || data.focus.subject}</h2>
                      <p>
                        {data.focus.accuracy}% accuracy from {data.focus.total}{" "}
                        answers in {data.focus.subject}.
                        {data.focus.total < 5
                          ? " This is an early sample."
                          : ""}
                      </p>
                      <div className="pg-focus-steps">
                        <span>
                          <Check size={13} /> Revisit the concept
                        </span>
                        <span>
                          <Check size={13} /> Try a focused set
                        </span>
                      </div>
                      <button
                        className="pg-button"
                        onClick={() => openLibrary(data.focus!.subject)}
                      >
                        {eligibleSubject(data.focus.subject)
                          ? `Explore ${eligibleSubject(data.focus.subject)}`
                          : "Browse subjects"}{" "}
                        <ArrowRight size={16} />
                      </button>
                    </>
                  ) : (
                    <>
                      <h2>Keep your practice balanced.</h2>
                      <p>
                        {data.subjects.length
                          ? "Try questions across different subjects. More answers help reveal a clear revision focus."
                          : "Subject insights will appear when your recorded answers include subject tags."}
                      </p>
                      <button
                        className="pg-button"
                        onClick={() => setView("home")}
                      >
                        Find your next paper <ArrowRight size={16} />
                      </button>
                    </>
                  )}
                </section>
              </div>

              <div className="pg-bottom-grid">
                <section className="pg-panel pg-subjects">
                  <div className="pg-section-heading">
                    <div>
                      <h2>Subject breakdown</h2>
                      <p>See your accuracy alongside the sample size.</p>
                    </div>
                    <select
                      aria-label="Sort subjects"
                      value={subjectOrder}
                      onChange={(event) => setSubjectOrder(event.target.value)}
                    >
                      <option value="volume">Most practised</option>
                      <option value="accuracy">Lowest accuracy</option>
                    </select>
                  </div>
                  {subjects.length ? (
                    <div className="pg-subject-list">
                      {subjects.map((row) => (
                        <div className="pg-subject-row" key={row.subject}>
                          <span className="pg-subject-mark">
                            <SubjectArtwork subject={row.subject} />
                          </span>
                          <div className="pg-subject-copy">
                            <div>
                              <h3>{row.subject}</h3>
                              <strong>{row.accuracy}%</strong>
                            </div>
                            <div
                              className="pg-track"
                              role="progressbar"
                              aria-label={`${row.subject} accuracy`}
                              aria-valuenow={row.accuracy}
                              aria-valuemin={0}
                              aria-valuemax={100}
                            >
                              <span
                                style={{
                                  width: `${Math.min(100, Math.max(0, row.accuracy))}%`,
                                }}
                              />
                            </div>
                            <p>
                              {row.correct} / {row.total} correct
                              {row.total < 5 ? " · early sample" : ""}
                            </p>
                          </div>
                          <button
                            className="pg-subject-action"
                            aria-label={
                              eligibleSubject(row.subject)
                                ? `Explore ${row.subject} questions`
                                : `Browse subjects for ${row.subject}`
                            }
                            onClick={() => openLibrary(row.subject)}
                          >
                            <ArrowRight size={16} />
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
                      <ChevronDown size={15} />
                    </button>
                  )}
                </section>
                <section className="pg-panel pg-week">
                  <div className="pg-section-heading">
                    <div>
                      <h2>Your practice rhythm</h2>
                      <p>Questions answered in the last 7 days.</p>
                    </div>
                  </div>
                  <div className="pg-week-summary">
                    <strong>{weekTotal.toLocaleString("en-IN")}</strong>
                    <span>
                      questions
                      <br />
                      <b>
                        {activeDays} active {activeDays === 1 ? "day" : "days"}
                      </b>
                    </span>
                  </div>
                  <div
                    className="pg-week-chart"
                    role="list"
                    aria-label="Daily questions answered"
                  >
                    {data.week.map((day, index) => (
                      <div
                        key={day.key}
                        role="listitem"
                        aria-label={`${day.date}: ${day.count} questions answered`}
                        title={`${day.date}: ${day.count} questions`}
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
                  <p className="pg-week-note">
                    {weekTotal
                      ? "One focused session at a time."
                      : "A short session today will get your week moving."}
                  </p>
                  <details className="pg-details">
                    <summary>
                      More practice insights <ChevronDown size={16} />
                    </summary>
                    <div>
                      {data.patterns.length > 0 && (
                        <>
                          <h3>Question patterns</h3>
                          {data.patterns.slice(0, 5).map((row) => (
                            <div className="pg-detail-row" key={row.pattern}>
                              <span>{row.pattern}</span>
                              <strong>
                                {row.accuracy}%
                                <small>{row.total} answers</small>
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
                                {row.accuracy}%
                                <small>{row.total} answers</small>
                              </strong>
                            </div>
                          ))}
                        </>
                      )}
                      {!data.patterns.length && !data.topics.length && (
                        <p>
                          Topic and pattern insights will appear after more
                          tagged answers.
                        </p>
                      )}
                    </div>
                  </details>
                </section>
              </div>
            </div>
          ) : (
            <section
              className="pg-panel pg-history"
              id="pg-panel-answers"
              role="tabpanel"
              aria-labelledby="pg-tab-answers"
            >
              <div className="pg-history-heading">
                <div className="pg-section-heading">
                  <div>
                    <h2>Recent practice</h2>
                    <p>
                      Your latest {data.recent.length} recorded answers. Subject
                      links open the practice library.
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
                        {row.correct ? <Check size={16} /> : <X size={16} />}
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
                        <ArrowRight size={16} />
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
              {history.length > 5 && (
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
          )}
          <p className="pg-data-note">
            Based on recorded question practice. Exam results remain in each
            paper’s attempt history.
          </p>
        </>
      )}
    </div>
  );
}
