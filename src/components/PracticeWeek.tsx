import { localDateStr } from "../lib/stats";
import "./practice-week.css";

export function PracticeWeek({
  activity,
}: {
  activity: Record<string, number>;
}) {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + index);
    return { date, count: activity[localDateStr(date)] || 0 };
  });
  return (
    <div
      className="practice-week"
      aria-label="Questions answered in the last seven days"
    >
      <strong>Your last 7 days</strong>
      <div className="practice-week-days">
        {days.map(({ date, count }, index) => (
          <div key={localDateStr(date)} data-today={index === 6}>
            <span>
              {date.toLocaleDateString("en-IN", { weekday: "short" })}
            </span>
            <b>{count}</b>
            <small>{index === 6 ? "Today" : date.getDate()}</small>
            <span className="sr-only">questions answered</span>
          </div>
        ))}
      </div>
    </div>
  );
}
