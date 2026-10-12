import { useEffect, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight } from "lucide-react";
import type { CurrentAffairsItem } from "../types";
import { hasCurrentAffairsQuiz } from "./CurrentAffairsPractice";

export function CurrentAffairsProgress({
  items,
  selectedDate,
  read,
  attempted,
  onDate,
  onPractice,
  quizCount,
  attemptedCount,
}: {
  items: CurrentAffairsItem[];
  selectedDate: string;
  read: Set<string>;
  attempted: Set<string>;
  onDate: (date: string) => void;
  onPractice: () => void;
  quizCount: number;
  attemptedCount: number;
}) {
  const dates = [...new Set(items.map((i) => i.published_date.slice(0, 10)))]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const focus = selectedDate || dates.at(-1) || today;
  const [month, setMonth] = useState(focus.slice(0, 7));
  useEffect(() => setMonth(focus.slice(0, 7)), [focus]);
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))];
  const monthIndex = months.indexOf(month);
  const [year, m] = month.split("-").map(Number);
  const firstDay = new Date(year, m - 1, 1).getDay();
  const dayCount = new Date(year, m, 0).getDate();
  return (
    <aside
      className="ca-newsdesk-aside"
      aria-label="Current affairs practice and progress"
    >
      <section className="ca-edition-practice-callout">
        <h2>Practise this edition</h2>
        <p>
          {quizCount
            ? `${quizCount} source-based ${quizCount === 1 ? "MCQ" : "MCQs"} · ${attemptedCount} attempted`
            : "No MCQs available for these filters."}
        </p>
        <button
          className="ca-primary"
          disabled={!quizCount}
          onClick={onPractice}
        >
          Practice now
          <ArrowRight size={16} />
        </button>
      </section>
      {dates.length <= 1 ? (
        <section className="ca-reading-progress">
          <h2>Reading progress</h2>
          <p>
            {items.filter((item) => read.has(item.id)).length} of {items.length}{" "}
            articles marked read
          </p>
          <progress
            value={items.filter((item) => read.has(item.id)).length}
            max={Math.max(1, items.length)}
            aria-label="Articles marked read"
          />
          <p className="ca-device-note">
            Reading marks and bookmarks stay on this device.
          </p>
        </section>
      ) : (
        <section className="ca-daily-progress">
          <h2>Daily progress</h2>
          <div className="ca-calendar">
            <div className="ca-calendar-heading">
              <button
                aria-label="Previous available month"
                disabled={monthIndex <= 0}
                onClick={() => setMonth(months[monthIndex - 1])}
              >
                <ChevronLeft size={18} />
              </button>
              <h3>
                {new Date(year, m - 1, 1).toLocaleDateString("en-IN", {
                  month: "long",
                  year: "numeric",
                })}
              </h3>
              <button
                aria-label="Next available month"
                disabled={monthIndex < 0 || monthIndex >= months.length - 1}
                onClick={() => setMonth(months[monthIndex + 1])}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="ca-calendar-week" aria-hidden="true">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                <span key={d}>{d}</span>
              ))}
            </div>
            <div className="ca-calendar-days">
              {Array.from({ length: firstDay }, (_, i) => (
                <span key={`blank-${i}`} />
              ))}
              {Array.from({ length: dayCount }, (_, i) => {
                const day = i + 1,
                  date = `${month}-${String(day).padStart(2, "0")}`;
                const stories = items.filter(
                  (item) => item.published_date.slice(0, 10) === date,
                );
                const quizzes = stories.filter(hasCurrentAffairsQuiz);
                const complete =
                  quizzes.length > 0 &&
                  quizzes.every((item) => attempted.has(item.id));
                const started = stories.some(
                  (item) => read.has(item.id) || attempted.has(item.id),
                );
                const status = complete
                  ? "MCQs attempted"
                  : started
                    ? "In progress"
                    : "Not started";
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={!stories.length}
                    aria-pressed={date === selectedDate}
                    aria-label={`${new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })} · ${stories.length ? status : "No loaded edition"}`}
                    data-status={
                      complete ? "complete" : started ? "started" : "new"
                    }
                    data-today={date === today}
                    onClick={() => onDate(date)}
                  >
                    {day}
                    {complete && <Check size={10} aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
            <div className="ca-calendar-legend">
              <span>
                <i data-status="complete" /> MCQs attempted
              </span>
              <span>
                <i data-status="started" /> In progress
              </span>
              <span>
                <i data-status="new" /> Not started
              </span>
            </div>
          </div>
          <p className="ca-device-note">
            Loaded editions only. Progress stays on this device.
          </p>
        </section>
      )}
    </aside>
  );
}
