import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ExternalLink,
  FileText,
  Globe2,
  Lightbulb,
  LoaderCircle,
  Newspaper,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Target,
  X,
} from "lucide-react";
import { API_BASE } from "../lib/api";
import type { CurrentAffairsItem, View } from "../types";
import "./current-affairs.css";
import "./current-affairs-editorial.css";
import { CurrentAffairsShorts } from "./CurrentAffairsShorts";
import {
  SubjectArtwork,
  currentAffairsCategory,
} from "./CurrentAffairsArtwork";

import {
  CurrentAffairsPractice,
  hasCurrentAffairsQuiz,
} from "./CurrentAffairsPractice";

interface CurrentAffairsViewProps {
  userId?: string;
  setView: (view: View) => void;
  startPractice?: (
    exam: string,
    year: number,
    subject?: string,
    topic?: string,
  ) => void;
  startPYQPractice?: (params: {
    questionIds?: string[];
    title?: string;
    commission?: string;
    year?: number;
    subject?: string;
    count?: number;
  }) => void;
}

type ReaderTab = "overview" | "prelims" | "mains" | "quiz";
const savedKey = "pariksha_current_affairs_saved_v1";
const readKey = "pariksha_current_affairs_read_v1";
function readSaved(key = savedKey): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(
      Array.isArray(saved)
        ? saved.filter((id): id is string => typeof id === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}
function dateKey(value: string) {
  return /^\d{4}-\d{2}-\d{2}/.exec(value || "")?.[0] || "";
}
function editionLabel(value: string) {
  if (!value) return "Publication date unavailable";
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? "Publication date unavailable"
    : date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
}
function safeUrl(value?: string | null) {
  try {
    const url = new URL(value || "");
    return ["http:", "https:"].includes(url.protocol) ? url.href : undefined;
  } catch {
    return undefined;
  }
}
function Points({ items }: { items?: string[] | null }) {
  return items?.length ? (
    <ul className="ca-points">
      {items.map((point, index) => (
        <li key={index}>{point}</li>
      ))}
    </ul>
  ) : null;
}

export function CurrentAffairsView({
  userId,
  setView,
  startPractice,
  startPYQPractice,
}: CurrentAffairsViewProps) {
  const params = new URLSearchParams(window.location.search);
  const [requestedDate, setRequestedDate] = useState(dateKey(params.get("caDate") || ""));
  const editionSelection = useRef<string | null>(params.get("caDate") === "all" ? "" : requestedDate || null);
  const attemptKey = `pariksha_current_affairs_attempted_v1_${userId || "guest"}`;
  const [attempted, setAttempted] = useState(() => readSaved(attemptKey));
  useEffect(() => setAttempted(readSaved(attemptKey)), [attemptKey]);
  const [deskTab, setDeskTab] = useState<"news" | "practice">("news");
  const [items, setItems] = useState<CurrentAffairsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [curatedCount, setCuratedCount] = useState(0);
  const [retry, setRetry] = useState(0);
  const [edition, setEdition] = useState(requestedDate);
  function chooseEdition(value: string) {
    const selected = dateKey(value);
    const url = new URL(window.location.href);
    url.searchParams.set("caDate", selected || "all");
    url.searchParams.delete("article");
    window.history.replaceState({}, "", url);
    editionSelection.current = selected;
    if ((requestedDate && requestedDate !== selected) ||
        (selected && !items.some(item => dateKey(item.published_date) === selected))) {
      setRequestedDate(selected);
    }
    setEdition(selected);
    setSelectedId(null);
  }

  const [exam, setExam] = useState("All");
  const [paper, setPaper] = useState("All");
  const [source, setSource] = useState("All");
  const [search, setSearch] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [saved, setSaved] = useState(() => readSaved());
  const [read, setRead] = useState(() => readSaved(readKey));
  const [shortId, setShortId] = useState<string | null>(null);
  const [format, setFormat] = useState<"list" | "shorts">("list");
  const [selectedId, setSelectedId] = useState<string | null>(
    params.get("article"),
  );
  const [tab, setTab] = useState<ReaderTab>("overview");
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [notice, setNotice] = useState("");
  const [feedNotice, setFeedNotice] = useState("");
  const initialReaderTab = useRef<ReaderTab>("overview");
  const heading = useRef<HTMLHeadingElement>(null);
  const openedBy = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    let cancelled = false;
    setLoading(true);
    setError("");
    setFeedNotice("");
    setCuratedCount(0);
    void (async () => {
      let previewArticles: CurrentAffairsItem[] = [];
      if (import.meta.env.VITE_CURRENT_AFFAIRS_CURATED_PREVIEW === "true") {
        try {
          const { default: snapshot } = await import(
            "./data/pib-edition-2026-10-11.json"
          );
          previewArticles = snapshot.filter(
            (item) =>
              !requestedDate || dateKey(item.published_date) === requestedDate,
          );
          if (!cancelled && previewArticles.length) {
            setItems(previewArticles);
            setCuratedCount(previewArticles.length);
            setEdition(
              editionSelection.current ?? (requestedDate || dateKey(previewArticles[0].published_date)),
            );
            setLoading(false);
          }
        } catch {
          // A missing preview asset must not stop the normal published-feed request.
        }
      }
      try {
        const response = await fetch(
          `${API_BASE}/current-affairs?limit=200${requestedDate ? `&date=${requestedDate}` : ""}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("Feed unavailable");
        const data = await response.json();
        if (!Array.isArray(data.items)) throw new Error("Invalid feed");
        const articles = (data.items as CurrentAffairsItem[]).filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            typeof item.title === "string",
        );
        // This explicitly enabled, dated snapshot is separate from the live feed.
        if (previewArticles.length) {
          const added = previewArticles.filter(
            (item) =>
              (!requestedDate ||
                dateKey(item.published_date) === requestedDate) &&
              !articles.some(
                (existing) =>
                  existing.id === item.id ||
                  existing.source_url === item.source_url,
              ),
          );
          articles.push(...added);
          if (!cancelled) setCuratedCount(added.length);
        }
        articles.sort((a, b) =>
          dateKey(b.published_date).localeCompare(dateKey(a.published_date)),
        );
        if (!cancelled) {
          setItems(articles);
          setSelectedId((current) => {
            const preview = previewArticles.find((item) => item.id === current);
            const published =
              preview?.source_url &&
              articles.find((item) => item.source_url === preview.source_url);
            return published ? published.id : current;
          });
          setEdition(
            editionSelection.current ?? (requestedDate || dateKey(articles[0]?.published_date || "")),
          );
        }
      } catch {
        if (!cancelled) {
          if (previewArticles.length) {
            setFeedNotice(
              "The published feed is unavailable. Showing the dated curated edition.",
            );
          } else {
            setError("We couldn’t load the briefing. Please try again.");
          }
        }
      } finally {
        window.clearTimeout(timeout);
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [retry, requestedDate]);

  const dates = useMemo(
    () =>
      [
        ...new Set(
          items.map((item) => dateKey(item.published_date)).filter(Boolean),
        ),
      ]
        .sort()
        .reverse(),
    [items],
  );
  const sources = useMemo(
    () => [...new Set(items.map((item) => item.source).filter(Boolean))].sort(),
    [items],
  );
  const exams = useMemo(
    () =>
      [...new Set(items.flatMap((item) => item.exam_relevance || []))].sort(),
    [items],
  );
  const papers = useMemo(
    () => [...new Set(items.flatMap((item) => item.gs_paper || []))].sort(),
    [items],
  );
  const filtered = useMemo(
    () =>
      items.filter(
        (item) =>
          (!edition || dateKey(item.published_date) === edition) &&
          (exam === "All" || item.exam_relevance?.includes(exam)) &&
          (paper === "All" || item.gs_paper?.includes(paper)) &&
          (source === "All" || item.source === source) &&
          (!savedOnly || saved.has(item.id)) &&
          (!search.trim() ||
            `${item.title} ${item.summary} ${item.subject} ${item.topic}`
              .toLowerCase()
              .includes(search.trim().toLowerCase())),
      ),
    [items, edition, exam, paper, source, savedOnly, saved, search],
  );
  const filteredIds = filtered.map((item) => item.id).join("|");
  useEffect(() => {
    setShortId(null);
  }, [filteredIds]);
  const article = items.find((item) => item.id === selectedId);
  const linkedIds = [
    ...new Set(filtered.flatMap((item) => item.linked_question_ids || [])),
  ];
  const quizArticles = filtered.filter(hasCurrentAffairsQuiz);
  const editionIndex = dates.indexOf(edition || dates[0]);
  const relatedArticles = article
    ? items
        .filter(
          (item) =>
            item.id !== article.id &&
            !!item.subject &&
            item.subject === article.subject,
        )
        .slice(0, 3)
    : [];
  const hasFilters =
    exam !== "All" ||
    paper !== "All" ||
    source !== "All" ||
    !!search ||
    savedOnly;
  const quiz = article?.micro_quiz;
  const validQuiz = !!article && hasCurrentAffairsQuiz(article);
  const hasPrelims = !!(
    article?.prelims_angle ||
    article?.prelims_pointers?.length ||
    article?.trap_warning ||
    article?.static_gk_link ||
    article?.linked_question_ids?.length
  );
  const hasMains = !!(
    article?.mains_question ||
    article?.mains_dimensions?.length ||
    article?.syllabus_mapping
  );

  useEffect(() => {
    setTab(initialReaderTab.current);
    setQuizChoice(null);
    setQuizSubmitted(false);
    setNotice("");
    if (selectedId) heading.current?.focus();
  }, [selectedId, article?.id]);
  function recordAttempt(id: string) {
    const next = new Set(attempted).add(id);
    setAttempted(next);
    try {
      localStorage.setItem(attemptKey, JSON.stringify([...next]));
    } catch {
      setNotice(
        "Practice recorded for this visit. Device storage is unavailable.",
      );
    }
  }
  function toggleSave(id: string) {
    const next = new Set(saved);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSaved(next);
    try {
      localStorage.setItem(savedKey, JSON.stringify([...next]));
      setNotice(
        next.has(id) ? "Saved on this device." : "Removed from saved articles.",
      );
    } catch {
      setNotice("Saved for this visit. Device storage is unavailable.");
    }
  }
  function toggleRead(id: string) {
    const next = new Set(read);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setRead(next);
    try {
      localStorage.setItem(readKey, JSON.stringify([...next]));
      setNotice(
        next.has(id) ? "Marked as read on this device." : "Marked as unread.",
      );
    } catch {
      setNotice(
        "Read status saved for this visit. Device storage is unavailable.",
      );
    }
  }
  function openArticle(id: string, readerTab: ReaderTab = "overview") {
    setDeskTab("news");
    initialReaderTab.current = readerTab;
    openedBy.current = id;
    setSelectedId(id);
  }
  function closeArticle() {
    setSelectedId(null);
    window.requestAnimationFrame(() =>
      document.getElementById(`ca-open-${openedBy.current}`)?.focus(),
    );
  }
  function clearFilters() {
    setExam("All");
    setPaper("All");
    setSource("All");
    setSearch("");
    setSavedOnly(false);
  }
  function practice(ids: string[], title: string, item?: CurrentAffairsItem) {
    if (!ids.length) return;
    if (startPYQPractice)
      startPYQPractice({
        questionIds: [...new Set(ids)],
        title,
        commission:
          item?.exam_relevance?.[0] || (exam === "All" ? undefined : exam),
        subject: item?.subject,
        count: Math.min(5, new Set(ids).size),
      });
    else if (
      startPractice &&
      item?.linked_questions?.[0]?.exam &&
      item.linked_questions[0].year
    )
      startPractice(
        item.linked_questions[0].exam,
        item.linked_questions[0].year,
        item.subject || "All",
        "All",
      );
    else setView("browse");
  }
  const readerTabs: { key: ReaderTab; label: string }[] = [
    { key: "overview", label: "The briefing" },
    ...(hasPrelims ? [{ key: "prelims" as const, label: "Prelims lens" }] : []),
    ...(hasMains ? [{ key: "mains" as const, label: "Mains lens" }] : []),
    ...(validQuiz ? [{ key: "quiz" as const, label: "Quick check" }] : []),
  ];

  return (
    <div className="ca-page ca-editorial">
      <header className="ca-page-heading">
        <div className="ca-heading-mark" aria-hidden="true">
          <Newspaper size={25} />
        </div>
        <div>
          <h1>Current Affairs</h1>
          <p>Understand the news. Connect it to your syllabus.</p>
        </div>
      </header>
      <div
        className="ca-desk-tabs"
        role="tablist"
        aria-label="Current affairs workspace"
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const next = deskTab === "news" ? "practice" : "news";
          setDeskTab(next);
          setSelectedId(null);
          document
            .getElementById(next === "news" ? "ca-news-tab" : "ca-practice-tab")
            ?.focus();
        }}
      >
        <button
          id="ca-news-tab"
          role="tab"
          aria-selected={deskTab === "news"}
          tabIndex={deskTab === "news" ? 0 : -1}
          aria-controls="ca-newsdesk-panel"
          onClick={() => {
            setDeskTab("news");
            setSelectedId(null);
          }}
        >
          Daily News Analysis
        </button>
        <button
          id="ca-practice-tab"
          role="tab"
          aria-selected={deskTab === "practice"}
          tabIndex={deskTab === "practice" ? 0 : -1}
          aria-controls="ca-newsdesk-panel"
          onClick={() => {
            setDeskTab("practice");
            setSelectedId(null);
          }}
        >
          Practice
        </button>
      </div>
      {feedNotice && (
        <div className="ca-feed-warning" role="status">
          <span>{feedNotice}</span>
          <button
            type="button"
            className="ca-text-action"
            onClick={() => setRetry((value) => value + 1)}
          >
            <RefreshCw size={15} /> Try again
          </button>
        </div>
      )}
      {notice && (
        <div className="ca-notice" role="status">
          {notice}
          <button
            type="button"
            onClick={() => setNotice("")}
            aria-label="Dismiss message"
          >
            <X size={15} />
          </button>
        </div>
      )}
      <div
        id="ca-newsdesk-panel"
        role="tabpanel"
        aria-labelledby={deskTab === "news" ? "ca-news-tab" : "ca-practice-tab"}
      >
        {loading ? (
          <div className="ca-state" role="status">
            <LoaderCircle className="ca-loading" size={28} />
            <h2>Preparing your briefing</h2>
            <p>Loading published articles and their exam connections.</p>
          </div>
        ) : error ? (
          <div className="ca-state" role="alert">
            <Newspaper size={30} />
            <h2>The briefing is unavailable</h2>
            <p>{error}</p>
            <button
              type="button"
              className="ca-primary"
              onClick={() => setRetry((value) => value + 1)}
            >
              <RefreshCw size={16} /> Try again
            </button>
          </div>
        ) : article ? (
          <>
            <div className="ca-reader-toolbar">
              <button type="button" className="ca-back" onClick={closeArticle}>
                <ArrowLeft size={16} /> Back to briefings
              </button>
              <button
                type="button"
                className="ca-reader-save"
                aria-pressed={saved.has(article.id)}
                onClick={() => toggleSave(article.id)}
              >
                {saved.has(article.id) ? (
                  <BookmarkCheck size={17} />
                ) : (
                  <Bookmark size={17} />
                )}
                {saved.has(article.id) ? "Saved" : "Save article"}
              </button>
            </div>
            <div
              className={`ca-layout ca-reader-layout${relatedArticles.length ? "" : " ca-single-column"}`}
            >
              <article className="ca-reader">
                <div className="ca-article-meta">
                  <span>{article.source || "Source unavailable"}</span>
                  <span>{editionLabel(dateKey(article.published_date))}</span>
                </div>
                <h2 ref={heading} tabIndex={-1} className="ca-reader-title">
                  {article.title}
                </h2>
                <div className="ca-tags">
                  {[
                    article.subject,
                    ...(article.gs_paper || []),
                    ...(article.exam_relevance || []),
                  ]
                    .filter(Boolean)
                    .map((tag, index) => (
                      <span key={`${tag}-${index}`}>{tag}</span>
                    ))}
                </div>
                {safeUrl(article.source_url) && (
                  <a
                    className="ca-source"
                    href={safeUrl(article.source_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Read the original source <ExternalLink size={13} />
                  </a>
                )}
                <nav className="ca-reader-tabs" aria-label="Article sections">
                  {readerTabs.map((item) => (
                    <button
                      type="button"
                      key={item.key}
                      aria-pressed={tab === item.key}
                      onClick={() => setTab(item.key)}
                    >
                      {item.label}
                    </button>
                  ))}
                </nav>
                <div className="ca-reader-content" key={`${article.id}-${tab}`}>
                  {tab === "overview" && (
                    <>
                      <p className="ca-lead">
                        {article.summary ||
                          "A summary has not been published for this article."}
                      </p>
                      {article.why_in_news &&
                        article.why_in_news !== article.summary && (
                          <section>
                            <h3>
                              <Globe2 size={19} /> Why it matters now
                            </h3>
                            <p>{article.why_in_news}</p>
                          </section>
                        )}
                      {!!article.highlights?.length && (
                        <section>
                          <h3>
                            <FileText size={19} /> Key developments
                          </h3>
                          <Points items={article.highlights} />
                        </section>
                      )}
                      <div className="ca-reading-next">
                        <BookOpen size={22} />
                        <div>
                          <strong>Take the next step</strong>
                          <p>
                            {hasPrelims
                              ? "Connect this development to the concepts that appear in exam questions."
                              : "Save this briefing to revisit it later."}
                          </p>
                        </div>
                        {hasPrelims && (
                          <button
                            type="button"
                            className="ca-text-action"
                            onClick={() => setTab("prelims")}
                          >
                            Prelims lens <ArrowRight size={15} />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                  {tab === "prelims" && (
                    <>
                      {article.prelims_angle && (
                        <section>
                          <h3>
                            <Target size={19} /> The exam connection
                          </h3>
                          <p>{article.prelims_angle}</p>
                        </section>
                      )}
                      {!!article.prelims_pointers?.length && (
                        <section>
                          <h3>Facts to retain</h3>
                          <Points items={article.prelims_pointers} />
                        </section>
                      )}
                      {article.trap_warning && (
                        <aside className="ca-concept">
                          <Lightbulb size={21} />
                          <div>
                            <h3>Watch the distinction</h3>
                            <p>{article.trap_warning}</p>
                          </div>
                        </aside>
                      )}
                      {article.static_gk_link && (
                        <section>
                          <h3>Connect to static concepts</h3>
                          <p>{article.static_gk_link}</p>
                        </section>
                      )}
                      {!!article.linked_question_ids?.length && (
                        <section>
                          <h3>Put the connection into practice</h3>
                          <p>
                            {article.linked_question_ids.length} linked PYQs are
                            available for this briefing.
                          </p>
                          <button
                            type="button"
                            className="ca-primary"
                            onClick={() =>
                              practice(
                                article.linked_question_ids,
                                `PYQs · ${article.title}`,
                                article,
                              )
                            }
                          >
                            Practise linked PYQs <ArrowRight size={16} />
                          </button>
                        </section>
                      )}
                    </>
                  )}
                  {tab === "mains" && (
                    <>
                      {article.syllabus_mapping && (
                        <section>
                          <h3>Syllabus connection</h3>
                          <p>{article.syllabus_mapping}</p>
                        </section>
                      )}
                      {article.mains_question && (
                        <section className="ca-concept">
                          <div>
                            <h3>Consider the question</h3>
                            <p>{article.mains_question}</p>
                          </div>
                        </section>
                      )}
                      {!!article.mains_dimensions?.length && (
                        <section>
                          <h3>Dimensions for your answer</h3>
                          <Points items={article.mains_dimensions} />
                        </section>
                      )}
                    </>
                  )}
                  {tab === "quiz" && validQuiz && quiz && (
                    <section className="ca-quiz">
                      <div className="ca-kicker">
                        QUICK CHECK · ARTICLE QUIZ
                      </div>
                      <h3>{quiz.question}</h3>
                      <p>
                        Check your understanding. This does not affect your exam
                        score.
                      </p>
                      <div className="ca-quiz-options">
                        {quiz.options.map((option, index) => (
                          <button
                            type="button"
                            key={index}
                            disabled={quizSubmitted}
                            aria-label={`${String.fromCharCode(65 + index)}. ${option}`}
                            aria-pressed={quizChoice === index}
                            data-result={
                              quizSubmitted
                                ? index === quiz.correctIndex
                                  ? "correct"
                                  : index === quizChoice
                                    ? "incorrect"
                                    : undefined
                                : undefined
                            }
                            onClick={() => setQuizChoice(index)}
                          >
                            <span>{String.fromCharCode(65 + index)}</span>
                            {option}
                            {quizSubmitted && index === quiz.correctIndex && (
                              <CheckCircle2 size={18} />
                            )}
                          </button>
                        ))}
                      </div>
                      {!quizSubmitted ? (
                        <button
                          type="button"
                          className="ca-primary"
                          disabled={quizChoice === null}
                          onClick={() => {
                            setQuizSubmitted(true);
                            if (article) recordAttempt(article.id);
                          }}
                        >
                          Check answer <ArrowRight size={16} />
                        </button>
                      ) : (
                        <div className="ca-quiz-feedback" role="status">
                          <strong>
                            {quizChoice === quiz.correctIndex
                              ? "Correct answer."
                              : `The correct answer is ${String.fromCharCode(65 + quiz.correctIndex)}.`}
                          </strong>
                          {quiz.explanation && <p>{quiz.explanation}</p>}
                        </div>
                      )}
                    </section>
                  )}
                </div>
              </article>
              {relatedArticles.length > 0 && (
                <aside className="ca-sidebar" aria-label="Related briefings">
                  <div className="ca-related">
                    <h3>Related briefings</h3>
                    {relatedArticles.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => openArticle(item.id)}
                      >
                        {item.title}
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </div>
                </aside>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="ca-newsdesk-grid">
              <div className="ca-newsdesk-main">
                <div className="ca-date-toolbar">
                  <div className="ca-date-heading">
                    {dates.length > 1 && (
                      <button
                        aria-label="Previous edition"
                        disabled={
                          editionIndex < 0 || editionIndex >= dates.length - 1
                        }
                        onClick={() => chooseEdition(dates[editionIndex + 1])}
                      >
                        <ChevronLeft size={20} />
                      </button>
                    )}
                    <select
                      aria-label="Edition"
                      value={edition}
                      onChange={(event) => chooseEdition(event.target.value)}
                    >
                      <option value="">All dates</option>
                      {edition && !dates.includes(edition) && (
                        <option value={edition}>{editionLabel(edition)}</option>
                      )}
                      {dates.map((date) => (
                        <option key={date} value={date}>{editionLabel(date)}</option>
                      ))}
                    </select>
                    <label className="ca-calendar-picker">
                      <span>Choose date</span>
                      <input
                        type="date"
                        aria-label="Choose news date"
                        value={edition}
                        onChange={(event) => chooseEdition(event.target.value)}
                      />
                    </label>

                    {dates.length > 1 && (
                      <button
                        aria-label="Next edition"
                        disabled={editionIndex <= 0}
                        onClick={() => chooseEdition(dates[editionIndex - 1])}
                      >
                        <ChevronRight size={20} />
                      </button>
                    )}
                    {sources.length === 1 && (
                      <span className="ca-source-byline">{sources[0]}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ca-saved-filter"
                    aria-pressed={savedOnly}
                    onClick={() => setSavedOnly((value) => !value)}
                  >
                    <Bookmark size={16} /> Saved <span>{saved.size}</span>
                  </button>
                </div>
                <details className="ca-news-tools">
                  <summary>
                    <Search size={16} /> Search & filters
                  </summary>
                  <section
                    className="ca-filter-panel"
                    aria-label="Filter current affairs"
                  >
                    <div className="ca-filter-top">
                      <label className="ca-search">
                        <Search size={18} />
                        <input
                          type="search"
                          placeholder="Search headlines or topics"
                          aria-label="Search current affairs"
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                        />
                      </label>
                    </div>
                    <div className="ca-filters">
                      <SlidersHorizontal size={16} aria-hidden="true" />

                      <details className="ca-more-filters">
                        <summary>
                          More filters
                          {[exam, paper].filter((value) => value !== "All")
                            .length > 0
                            ? ` · ${[exam, paper].filter((value) => value !== "All").length} active`
                            : ""}
                        </summary>
                        <div className="ca-extra-filters">
                          <label>
                            Exam
                            <select
                              aria-label="Exam"
                              value={exam}
                              onChange={(event) => setExam(event.target.value)}
                            >
                              <option value="All">All exams</option>
                              {exams.map((value) => (
                                <option key={value}>{value}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            Paper
                            <select
                              aria-label="Paper"
                              value={paper}
                              onChange={(event) => setPaper(event.target.value)}
                            >
                              <option value="All">All papers</option>
                              {papers.map((value) => (
                                <option key={value}>{value}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </details>
                      {hasFilters && (
                        <button
                          type="button"
                          className="ca-clear"
                          onClick={clearFilters}
                        >
                          <X size={13} /> Clear filters
                        </button>
                      )}
                    </div>
                  </section>
                </details>
                {sources.length > 1 && (
                  <div
                    className="ca-source-tabs"
                    role="group"
                    aria-label="News sources"
                  >
                    {["All", ...sources].map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={source === value}
                        onClick={() => setSource(value)}
                      >
                        {value === "All" ? "All sources" : value}
                      </button>
                    ))}
                  </div>
                )}
                {deskTab === "practice" ? (
                  <div className="ca-practice-content">
                    <p className="ca-practice-meta">
                      {quizArticles.length} source-based{" "}
                      {quizArticles.length === 1 ? "MCQ" : "MCQs"} ·{" "}
                      {
                        quizArticles.filter((item) => attempted.has(item.id))
                          .length
                      }{" "}
                      attempted
                    </p>
                    <CurrentAffairsPractice
                      key={quizArticles.map((i) => i.id).join("|")}
                      items={quizArticles}
                      onAttempt={recordAttempt}
                      onOpen={openArticle}
                    />
                  </div>
                ) : (
                  <div className="ca-layout ca-single-column">
                    <main className="ca-feed">
                      <div className="ca-section-title">
                        <div>
                          <h2 className="ca-sr-only">Edition articles</h2>
                        </div>
                      </div>
                      {!!filtered.length && (
                        <div className="ca-format-row">
                          <div
                            className="ca-format-switch"
                            role="group"
                            aria-label="Reading format"
                          >
                            <button
                              type="button"
                              aria-label="Edition list"
                              aria-pressed={format === "list"}
                              onClick={() => setFormat("list")}
                            >
                              <Newspaper size={16} /> List
                            </button>
                            <button
                              type="button"
                              aria-label="Read as shorts"
                              aria-pressed={format === "shorts"}
                              onClick={() => setFormat("shorts")}
                            >
                              <BookOpen size={16} /> Shorts
                            </button>
                          </div>
                          {linkedIds.length > 0 && (
                            <button
                              type="button"
                              className="ca-text-action"
                              onClick={() =>
                                practice(
                                  linkedIds,
                                  `Current affairs PYQs · ${edition ? editionLabel(edition) : "Loaded editions"}`,
                                )
                              }
                            >
                              Practise related PYQs <ArrowRight size={16} />
                            </button>
                          )}
                          <span className="ca-loaded-count" aria-live="polite">
                            {filtered.length}{" "}
                            {filtered.length === 1 ? "article" : "articles"}
                          </span>
                        </div>
                      )}
                      {savedOnly &&
                        saved.size >
                          items.filter((item) => saved.has(item.id)).length && (
                          <p className="ca-saved-scope-note">
                            Some saved articles are outside the loaded editions.
                            Bookmarks stay on this device; the loaded articles
                            are shown here.
                          </p>
                        )}
                      {!filtered.length ? (
                        <div className="ca-state">
                          <BookOpen size={29} />
                          <h3>
                            {!items.length
                              ? "No briefings published yet"
                              : savedOnly
                                ? "No saved articles match"
                                : "No articles match these filters"}
                          </h3>
                          <p>
                            {!items.length
                              ? "Published articles will appear here when they are available."
                              : "Try another edition or adjust your filters."}
                          </p>
                          {items.length > 0 && (
                            <button
                              type="button"
                              className="ca-primary"
                              onClick={() => {
                                clearFilters();
                                chooseEdition("");
                              }}
                            >
                              Show loaded briefings <ArrowRight size={16} />
                            </button>
                          )}
                        </div>
                      ) : format === "shorts" ? (
                        <CurrentAffairsShorts
                          currentId={shortId}
                          onCurrentId={setShortId}
                          items={filtered}
                          saved={saved}
                          read={read}
                          onSave={toggleSave}
                          onRead={toggleRead}
                          onOpen={openArticle}
                          dateLabel={(value) => editionLabel(dateKey(value))}
                          sourceUrl={safeUrl}
                        />
                      ) : (
                        <div className="ca-edition-list">
                          {filtered.map((item) => (
                            <article
                              className="ca-card ca-edition-row"
                              key={item.id}
                              data-category={currentAffairsCategory(
                                item.subject || "",
                              )}
                            >
                              <SubjectArtwork subject={item.subject || ""} />
                              <div className="ca-edition-content">
                                <div className="ca-card-top">
                                  <span>
                                    <Newspaper size={13} />
                                    {item.source || "Source unavailable"}
                                  </span>
                                  <button
                                    type="button"
                                    className="ca-save-icon"
                                    aria-label={`${saved.has(item.id) ? "Unsave" : "Save"} ${item.title}`}
                                    aria-pressed={saved.has(item.id)}
                                    onClick={() => toggleSave(item.id)}
                                  >
                                    {saved.has(item.id) ? (
                                      <BookmarkCheck size={18} />
                                    ) : (
                                      <Bookmark size={18} />
                                    )}
                                  </button>
                                </div>
                                <div className="ca-news-badges">
                                  <span className="ca-badge-subject">
                                    {item.subject || "Current affairs"}
                                  </span>
                                  {!!item.gs_paper?.length && (
                                    <span className="ca-badge-gs">
                                      {item.gs_paper.join(" / ")}
                                    </span>
                                  )}
                                  {!!item.prelims_angle && (
                                    <span className="ca-badge-prelims">
                                      Prelims
                                    </span>
                                  )}
                                  {read.has(item.id) && (
                                    <span className="ca-read-badge">
                                      <CheckCircle2 size={13} /> Read
                                    </span>
                                  )}
                                </div>
                                <h3>
                                  <button
                                    type="button"
                                    id={`ca-open-${item.id}`}
                                    onClick={() => openArticle(item.id)}
                                  >
                                    {item.title}
                                  </button>
                                </h3>
                                <p>
                                  {item.summary ||
                                    "Open this briefing to view its published details."}
                                </p>
                                <div className="ca-card-bottom">
                                  <span>
                                    {editionLabel(dateKey(item.published_date))}
                                    {!!item.linked_question_ids?.length && (
                                      <small>
                                        <BookOpen size={12} />
                                        {item.linked_question_ids.length} linked
                                        PYQs
                                      </small>
                                    )}
                                  </span>
                                  <div className="ca-story-actions">
                                    {quizArticles.some(
                                      (quizItem) => quizItem.id === item.id,
                                    ) && (
                                      <button
                                        type="button"
                                        className="ca-text-action"
                                        aria-label={`Quick check: ${item.title}`}
                                        onClick={() =>
                                          openArticle(item.id, "quiz")
                                        }
                                      >
                                        <CheckCircle2 size={15} /> 1 MCQ
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="ca-text-action"
                                      onClick={() => openArticle(item.id)}
                                      aria-label={`Read briefing: ${item.title}`}
                                    >
                                      <span className="ca-sr-only">
                                        Read briefing
                                      </span>
                                      <ChevronRight size={20} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                      {!!items.length && (
                        <p className="ca-feed-note">
                          Showing the latest {items.length} loaded{" "}
                          {items.length === 1 ? "briefing" : "briefings"}
                          {requestedDate
                            ? ` for ${editionLabel(requestedDate)}`
                            : ""}
                          . Saved articles stay on this device.
                        </p>
                      )}
                    </main>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      {!!curatedCount && !loading && !error && (
        <details
          className="ca-curated-edition"
          aria-label="About the curated edition"
        >
          <summary>
            <Newspaper size={18} aria-hidden="true" />
            <div>
              <strong>Curated PIB edition · 11 October 2026</strong>
              <span className="ca-source-note-label">
                Dated preview · source notes
              </span>
            </div>
          </summary>
          <p>
            {curatedCount} sourced briefings added for this redesign preview.
            Summaries, exam connections and quick checks are prepared by
            ParikshaGPT. This dated edition does not update automatically.
          </p>
        </details>
      )}
    </div>
  );
}
