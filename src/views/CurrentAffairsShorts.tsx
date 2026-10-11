import { useRef } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Atom,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  ExternalLink,
  Globe2,
  Landmark,
  Leaf,
  Newspaper,
  Shield,
  TrendingUp,
} from "lucide-react";
import type { CurrentAffairsItem } from "../types";

export function SubjectArtwork({ subject }: { subject: string }) {
  const value = subject.toLowerCase();
  const Icon = /econom/.test(value)
    ? TrendingUp
    : /environment|ecolog/.test(value)
      ? Leaf
      : /polity|governance|law/.test(value)
        ? Landmark
        : /science|tech/.test(value)
          ? Atom
          : /defen/.test(value)
            ? Shield
            : /international|geography/.test(value)
              ? Globe2
              : Newspaper;
  return (
    <span className="ca-subject-art" aria-hidden="true">
      <Icon size={30} strokeWidth={1.5} />
      <span className="ca-art-orbit" />
    </span>
  );
}

interface Props {
  items: CurrentAffairsItem[];
  currentId: string | null;
  onCurrentId: (id: string) => void;
  saved: Set<string>;
  read: Set<string>;
  onSave: (id: string) => void;
  onRead: (id: string) => void;
  onOpen: (id: string) => void;
  dateLabel: (date: string) => string;
  sourceUrl: (url?: string | null) => string | undefined;
}

// The parent retains the active story when opening a full briefing, and resets
// on filter changes. No timers, auto-play or automatic "read" credit.
export function CurrentAffairsShorts({
  items,
  currentId,
  onCurrentId,
  saved,
  read,
  onSave,
  onRead,
  onOpen,
  dateLabel,
  sourceUrl,
}: Props) {
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === currentId),
  );
  const touch = useRef<{ x: number; y: number } | null>(null);
  const item = items[index];
  if (!item) return null;
  const move = (direction: number) =>
    onCurrentId(
      items[Math.max(0, Math.min(items.length - 1, index + direction))].id,
    );
  const url = sourceUrl(item.source_url);
  return (
    <section
      className="ca-shorts"
      aria-label="Current affairs shorts"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onTouchStart={(event) => {
        if ((event.target as HTMLElement).closest("button, a")) {
          touch.current = null;
          return;
        }
        touch.current =
          event.touches.length === 1
            ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
            : null;
      }}
      onTouchEnd={(event) => {
        const start = touch.current;
        touch.current = null;
        if (!start || event.changedTouches.length !== 1) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5)
          move(dx < 0 ? 1 : -1);
      }}
      onTouchCancel={() => {
        touch.current = null;
      }}
    >
      <div className="ca-shorts-top">
        <span className="ca-kicker">THE SHORT VERSION</span>
        <span aria-live="polite">
          Story {index + 1} of {items.length}
        </span>
      </div>
      <div className="ca-short-progress" aria-hidden="true">
        <span style={{ width: `${((index + 1) / items.length) * 100}%` }} />
      </div>
      <article className="ca-short-story" key={item.id}>
        <div className="ca-short-identity">
          <SubjectArtwork subject={item.subject || ""} />
          <div>
            <span className="ca-kicker">
              {item.subject || "Current affairs"}
            </span>
            <small>{dateLabel(item.published_date)}</small>
          </div>
          <button
            type="button"
            className="ca-save-icon"
            aria-label={`${saved.has(item.id) ? "Unsave" : "Save"} ${item.title}`}
            aria-pressed={saved.has(item.id)}
            onClick={() => onSave(item.id)}
          >
            {saved.has(item.id) ? (
              <BookmarkCheck size={20} />
            ) : (
              <Bookmark size={20} />
            )}
          </button>
        </div>
        <h3>{item.title}</h3>
        <p className="ca-short-summary">
          {item.summary || "Open the full briefing for the published details."}
        </p>
        {item.why_in_news && (
          <div className="ca-short-context">
            <strong>Why it matters now</strong>
            <p>{item.why_in_news}</p>
          </div>
        )}
        <div className="ca-short-tags">
          {[...(item.gs_paper || []), ...(item.exam_relevance || [])].map(
            (tag) => (
              <span key={tag}>{tag}</span>
            ),
          )}
        </div>
        <div className="ca-short-source">
          Source:{" "}
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer">
              {item.source || "Original report"} <ExternalLink size={13} />
            </a>
          ) : (
            <span>{item.source || "Unavailable"}</span>
          )}
        </div>
        <div className="ca-short-actions">
          <button
            id={`ca-open-${item.id}`}
            type="button"
            className="ca-primary"
            onClick={() => onOpen(item.id)}
          >
            Full briefing <ArrowRight size={16} />
          </button>
          <button
            type="button"
            className="ca-read-action"
            aria-pressed={read.has(item.id)}
            onClick={() => onRead(item.id)}
          >
            <CheckCircle2 size={17} />
            {read.has(item.id) ? "Read" : "Mark as read"}
          </button>
        </div>
      </article>
      <div className="ca-short-controls">
        <button
          type="button"
          aria-label="Previous story"
          disabled={index === 0}
          onClick={() => move(-1)}
        >
          <ArrowLeft size={18} /> Previous
        </button>
        <span>Swipe or use the arrows</span>
        <button
          type="button"
          aria-label="Next story"
          disabled={index === items.length - 1}
          onClick={() => move(1)}
        >
          Next <ArrowRight size={18} />
        </button>
      </div>
      <p className="ca-short-note">
        Read status stays on this device. Reading a story does not change your
        exam scores.
      </p>
    </section>
  );
}
