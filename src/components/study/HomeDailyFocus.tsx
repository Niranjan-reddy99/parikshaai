import { ArrowRight, Check, Flag, Pencil, Play, Sparkles } from "lucide-react";
import { StudyBuddy } from "./StudyBuddy";
import "./home-daily-focus.css";

export function validDailyGoal(value: number) {
  return Number.isSafeInteger(value) && value > 0 ? value : 20;
}

interface Props {
  commission: string;
  commissionLabel?: string;
  count: number;
  goal: number;
  heading: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  onEditGoals: () => void;
}

export function HomeDailyFocus({
  commission,
  commissionLabel,
  count,
  goal: rawGoal,
  heading,
  description,
  actionLabel,
  onAction,
  onEditGoals,
}: Props) {
  const goal = validDailyGoal(rawGoal);
  const done = Math.max(0, Number.isFinite(count) ? count : 0);
  const complete = done >= goal;
  const started = done > 0;
  const pct = Math.min(100, (done / goal) * 100);
  const phrase = complete
    ? "You showed up. Nicely done."
    : started
      ? "One question at a time."
      : "Ready when you are.";
  return (
    <section
      className="daily-focus"
      aria-label="Today’s practice focus"
      data-state={complete ? "complete" : started ? "started" : "new"}
    >
      <div className="df-top">
        <span className="df-status">
          <span aria-hidden="true">
            {complete ? (
              <Check size={13} />
            ) : (
              <span className="df-status-dot" />
            )}
          </span>
          {complete
            ? "GOAL COMPLETE"
            : started
              ? "BUILDING MOMENTUM"
              : "TODAY’S FOCUS"}
        </span>
        <span className="df-commission">{commissionLabel || commission}</span>
        <button className="df-edit" onClick={onEditGoals}>
          <Pencil size={13} /> Edit goals
        </button>
      </div>
      <div className="df-main">
        <div className="df-copy">
          <h2>{heading}</h2>
          <p>{description}</p>
          <button className="df-primary" onClick={onAction}>
            {complete ? (
              <Sparkles size={17} />
            ) : (
              <Play size={15} fill="currentColor" />
            )}
            {actionLabel}
            <ArrowRight size={17} className="df-action-arrow" />
          </button>
        </div>
        <div className="df-companion" aria-hidden="true">
          <span className="df-speech">
            {phrase}
            <svg viewBox="0 0 22 20" fill="none">
              <path
                d="M2 1c4 17 13 16 17 16m-5-4 5 4-5 2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </span>
          <StudyBuddy
            mood={complete ? "celebrate" : started ? "encourage" : "hello"}
            variant={1}
          />
        </div>
      </div>
      <div className="df-goal">
        <div className="df-goal-heading">
          <span>
            YOUR DAILY GOAL <small>Across all exams</small>
          </span>
          <strong>
            {done.toLocaleString("en-IN")}{" "}
            <span>/ {goal.toLocaleString("en-IN")} answered</span>
          </strong>
        </div>
        <div
          className="df-progress"
          role="progressbar"
          aria-label="Today’s question goal"
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(done, goal)}
          aria-valuetext={`${done} of ${goal} questions answered today`}
        >
          <div className="df-progress-track">
            <span style={{ width: `${pct}%` }} />
          </div>
          <span
            className={`df-step df-step-start ${started ? "is-done" : ""}`}
            aria-hidden="true"
          >
            {started ? <Check size={12} /> : <span />}
          </span>
          <span
            className={`df-step df-step-middle ${done >= Math.ceil(goal / 2) ? "is-done" : ""}`}
            aria-hidden="true"
          >
            {done >= Math.ceil(goal / 2) ? <Check size={12} /> : <span />}
          </span>
          <span
            className={`df-step df-step-end ${complete ? "is-done" : ""}`}
            aria-hidden="true"
          >
            {complete ? <Check size={12} /> : <Flag size={12} />}
          </span>
        </div>
        <div className="df-progress-labels" aria-hidden="true">
          <span>A start</span>
          <span>Halfway</span>
          <span>Daily goal</span>
        </div>
      </div>
    </section>
  );
}
