import { Check, Target, TrendingDown, TrendingUp, Zap } from "lucide-react";
import { localDateStr, type UserStats } from "../lib/stats";
import "./home-prep-signals.css";

export function HomePrepSignals({
  stats,
  commission,
  commissionLabel,
  dailyGoal,
  onEditGoals,
}: {
  stats: UserStats;
  commission: string;
  commissionLabel: string;
  dailyGoal: number;
  onEditGoals: () => void;
}) {
  const subjects = Object.entries(stats.bySubject || {}).filter(
    ([, value]) => value.total > 0,
  );
  const total = subjects.reduce((sum, [, value]) => sum + value.total, 0);
  const correct = subjects.reduce((sum, [, value]) => sum + value.correct, 0);
  const ranked = subjects
    .filter(([, value]) => value.total >= 5)
    .sort((a, b) => b[1].correct / b[1].total - a[1].correct / a[1].total);
  const strongest = ranked[0]?.[0];
  const weakest =
    ranked.length > 1 &&
    ranked.at(-1)![1].correct / ranked.at(-1)![1].total < 0.7
      ? ranked.at(-1)![0]
      : null;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const streak = [localDateStr(today), localDateStr(yesterday)].includes(
    stats.lastActiveDate,
  )
    ? stats.streak
    : 0;
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + index);
    return { date, count: stats.dailyActivity?.[localDateStr(date)] || 0 };
  });
  return (
    <aside
      className="home-prep-signals"
      aria-label="Preparation plan and progress"
    >
      <section className="home-prep-card" aria-labelledby="home-prep-title">
        <div className="home-prep-heading">
          <div>
            <span className="home-prep-eyebrow">PREP PLAN</span>
            <h2 id="home-prep-title">Tune Today’s Focus</h2>
          </div>
          <span className="home-prep-personalized">
            <i />
            Personalized
          </span>
        </div>
        <p>
          Choose your target exam and daily question count to set your practice
          focus.
        </p>
        <div className="home-prep-pills">
          <span>{commission}</span>
          <span>{dailyGoal} questions/day</span>
        </div>
        <dl className="home-prep-rows">
          <div>
            <dt>
              <Target size={16} />
              Target exam
            </dt>
            <dd>{commissionLabel}</dd>
          </div>
          <div>
            <dt>
              <Zap size={16} />
              Daily target
            </dt>
            <dd>{dailyGoal} questions</dd>
          </div>
          <div>
            <dt>
              <TrendingUp size={16} />
              Strongest
            </dt>
            <dd>{strongest || "Not enough practice yet"}</dd>
          </div>
          <div>
            <dt>
              <TrendingDown size={16} />
              Needs work
            </dt>
            <dd>
              {weakest ||
                (ranked.length > 1
                  ? "No clear gap yet"
                  : "Not enough practice yet")}
            </dd>
          </div>
        </dl>
        <button type="button" onClick={onEditGoals}>
          Update goals
        </button>
      </section>
      <section
        className="home-prep-card home-signals-summary"
        aria-labelledby="home-signals-title"
      >
        <h2 id="home-signals-title" className="home-prep-eyebrow">
          PROGRESS SIGNALS
        </h2>
        <p className="home-signals-week-label">Weekly consistency</p>
        <div
          className="home-signals-week"
          aria-label="Practice activity over the last seven days"
        >
          {days.map(({ date, count }, index) => (
            <div key={localDateStr(date)}>
              <span aria-hidden="true">
                {date.toLocaleDateString("en-IN", { weekday: "narrow" })}
              </span>
              <span
                className="home-signals-day"
                data-active={count > 0}
                data-today={index === 6}
                aria-label={`${date.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}: ${count} questions${index === 6 ? ", today" : ""}`}
              >
                {count > 0 && <Check size={16} aria-hidden="true" />}
              </span>
            </div>
          ))}
        </div>
        <dl className="home-signals-metrics">
          <div>
            <dt>Total answered</dt>
            <dd>{(stats.totalAnswered || total).toLocaleString("en-IN")}</dd>
          </div>
          <div>
            <dt>Accuracy</dt>
            <dd>{total ? `${Math.round((correct / total) * 100)}%` : "—"}</dd>
          </div>
          <div>
            <dt>Streak</dt>
            <dd>
              {streak} <small>day{streak === 1 ? "" : "s"}</small>
            </dd>
          </div>
          <div>
            <dt>Daily goal</dt>
            <dd>
              {stats.dailyActivity?.[localDateStr(today)] || 0}
              <small> / {dailyGoal}</small>
            </dd>
          </div>
        </dl>
      </section>
    </aside>
  );
}
