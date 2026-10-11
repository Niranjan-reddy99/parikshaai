import { ArrowRight, BookOpen } from "lucide-react";
import type { UserStats } from "../lib/stats";
import type { View } from "../types";
import "./home-revision.css";

export function HomeRevisionCard({
  stats,
  setView,
}: {
  stats: UserStats;
  setView: (view: View) => void;
}) {
  const mistake = stats.recentAttempts?.find(
    (attempt) => !attempt.correct && attempt.q?.trim(),
  );
  if (!mistake) return null;
  return (
    <section className="home-revision-card" aria-label="Revision suggestion">
      <span className="home-revision-icon" aria-hidden="true">
        <BookOpen size={21} />
      </span>
      <div>
        <span className="home-revision-label">
          A QUICK REVISIT{mistake.subject ? ` · ${mistake.subject}` : ""}
        </span>
        <h2>Revisit a recent mistake</h2>
        <p>{mistake.q}</p>
      </div>
      <button type="button" onClick={() => setView("dashboard")}>
        Open revision review <ArrowRight size={16} />
      </button>
    </section>
  );
}
