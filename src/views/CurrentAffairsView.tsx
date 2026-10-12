import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Globe2,
  Lightbulb,
  LoaderCircle,
  Newspaper,
  RefreshCw,
  Search,
  Share2,
  SlidersHorizontal,
  Target,
  X,
} from "lucide-react";
import { API_BASE } from "../lib/api";
import type { CurrentAffairsItem, View } from "../types";
import "./current-affairs.css";
import { CurrentAffairsShorts, SubjectArtwork } from "./CurrentAffairsShorts";

interface CurrentAffairsViewProps {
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
function NewsArtwork() {
  return (
    <svg viewBox="0 0 200 150" fill="none" aria-hidden="true">
      <circle cx="114" cy="76" r="61" fill="var(--green-soft)" />
      <g
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M41 34h103v91H41Z" fill="var(--bg-canvas)" />
        <path d="M144 47h15v68q0 10-15 10M56 51h73M56 61h73" />
        <rect
          x="56"
          y="75"
          width="31"
          height="32"
          rx="3"
          fill="var(--green-soft)"
        />
        <path d="M98 77h31m-31 10h31m-31 10h22" opacity=".45" />
        <circle
          cx="142"
          cy="41"
          r="23"
          fill="var(--bg-canvas)"
          stroke="var(--brand-teal)"
        />
        <path
          d="M119 41h46m-23-23q-15 22 0 46m0-46q15 22 0 46"
          stroke="var(--brand-teal)"
        />
      </g>
      <path
        d="m28 17 3 9 9 3-9 3-3 9-3-9-9-3 9-3"
        stroke="var(--brand-teal)"
        strokeWidth="2"
      />
      <path
        d="M35 137h131"
        stroke="currentColor"
        strokeWidth="2"
        opacity=".18"
      />
    </svg>
  );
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
  setView,
  startPractice,
  startPYQPractice,
}: CurrentAffairsViewProps) {
  const params = new URLSearchParams(window.location.search);
  const requestedDate = dateKey(params.get("caDate") || "");
  const [items, setItems] = useState<CurrentAffairsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [curatedCount, setCuratedCount] = useState(0);
  const [retry, setRetry] = useState(0);
  const [edition, setEdition] = useState(requestedDate);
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
  const initialReaderTab = useRef<ReaderTab>("overview");
  const heading = useRef<HTMLHeadingElement>(null);
  const openedBy = useRef<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    let cancelled = false;
    setLoading(true);
    setError("");
    setCuratedCount(0);
    void (async () => {
      try {
        const response = await fetch(
          `${API_BASE}/current-affairs?limit=40${requestedDate ? `&date=${requestedDate}` : ""}`,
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
        // Enabled only by the isolated redesign workflow. This is an attributed
        // editorial snapshot, not an invented API response or automatic feed.
        if (import.meta.env.VITE_CURRENT_AFFAIRS_CURATED_PREVIEW === "true") {
          const { default: snapshot } = await import(
            "./data/pib-edition-2026-10-11.json"
          );
          const added = snapshot.filter(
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
          setEdition(
            requestedDate || dateKey(articles[0]?.published_date || ""),
          );
        }
      } catch {
        if (!cancelled)
          setError("We couldn’t load the briefing. Please try again.");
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
    () => [
      ...new Set(
        items.map((item) => dateKey(item.published_date)).filter(Boolean),
      ),
    ],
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
  const quizArticles = filtered.filter((item) => {
    const quiz = item.micro_quiz;
    return (
      quiz?.question &&
      Array.isArray(quiz.options) &&
      quiz.options.length >= 2 &&
      Number.isInteger(quiz.correctIndex) &&
      quiz.correctIndex >= 0 &&
      quiz.correctIndex < quiz.options.length
    );
  });
  const hasFilters =
    exam !== "All" ||
    paper !== "All" ||
    source !== "All" ||
    !!search ||
    savedOnly;
  const quiz = article?.micro_quiz;
  const validQuiz =
    !!quiz?.question &&
    Array.isArray(quiz.options) &&
    quiz.options.length >= 2 &&
    Number.isInteger(quiz.correctIndex) &&
    quiz.correctIndex >= 0 &&
    quiz.correctIndex < quiz.options.length;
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
  async function shareArticle() {
    if (!article) return;
    const url = new URL(window.location.href);
    url.searchParams.set("article", article.id);
    const date = dateKey(article.published_date);
    if (date) url.searchParams.set("caDate", date);
    try {
      if (navigator.share)
        await navigator.share({ title: article.title, url: url.href });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url.href);
        setNotice("Article link copied.");
      } else setNotice("Sharing is unavailable in this browser.");
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === "AbortError"))
        setNotice("Couldn’t share this article. Please try again.");
    }
  }
  const readerTabs: { key: ReaderTab; label: string }[] = [
    { key: "overview", label: "The briefing" },
    ...(hasPrelims ? [{ key: "prelims" as const, label: "Prelims lens" }] : []),
    ...(hasMains ? [{ key: "mains" as const, label: "Mains lens" }] : []),
    ...(validQuiz ? [{ key: "quiz" as const, label: "Quick check" }] : []),
  ];

  return (
    <div className="ca-page">
      <header className="ca-masthead">
        <div>
          <div className="ca-kicker">
            <Newspaper size={15} /> THE EXAM BRIEFING
          </div>
          <h1>
            Current affairs.
            <br />
            <span>With an exam perspective.</span>
          </h1>
          <p>
            Understand the news, connect it to your syllabus, and practise the
            related PYQs.
          </p>
          <div className="ca-edition-stamp">
            <span />
            {loading
              ? "Loading the published feed"
              : dates[0]
                ? `Latest loaded edition · ${editionLabel(dates[0])}`
                : "Published briefings"}
          </div>
        </div>
        <div className="ca-masthead-art">
          <NewsArtwork />
        </div>
      </header>
      {!!curatedCount && !loading && !error && (
        <div className="ca-curated-edition" role="note">
          <Newspaper size={18} aria-hidden="true" />
          <div>
            <strong>Curated PIB edition · 11 October 2026</strong>
            <p>
              {curatedCount} sourced briefings added for this redesign preview.
              Summaries, exam connections and quick checks are prepared by
              ParikshaGPT. This dated edition does not update automatically.
            </p>
          </div>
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
            <div>
              <button
                type="button"
                className="ca-tool"
                aria-pressed={saved.has(article.id)}
                onClick={() => toggleSave(article.id)}
              >
                {saved.has(article.id) ? (
                  <BookmarkCheck size={17} />
                ) : (
                  <Bookmark size={17} />
                )}
                <span>{saved.has(article.id) ? "Saved" : "Save"}</span>
              </button>
              <button
                type="button"
                className="ca-tool"
                onClick={() => void shareArticle()}
              >
                <Share2 size={17} />
                <span>Share</span>
              </button>
              <button
                type="button"
                className="ca-tool ca-print"
                onClick={() => window.print()}
              >
                <Download size={17} />
                <span>Print section</span>
              </button>
            </div>
          </div>
          <div className="ca-layout ca-reader-layout">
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
                    <div className="ca-kicker">QUICK CHECK · ARTICLE QUIZ</div>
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
                        onClick={() => setQuizSubmitted(true)}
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
            <aside className="ca-sidebar">
              <div className="ca-guide">
                <div className="ca-kicker">READ WITH PURPOSE</div>
                <h3>News → concept → practice.</h3>
                <ol>
                  <li>
                    <span>01</span>
                    <div>
                      <strong>Understand the development</strong>
                      <p>Start with the briefing and its original source.</p>
                    </div>
                  </li>
                  <li>
                    <span>02</span>
                    <div>
                      <strong>Make the exam connection</strong>
                      <p>Look for the syllabus and static concepts.</p>
                    </div>
                  </li>
                  <li>
                    <span>03</span>
                    <div>
                      <strong>Test your understanding</strong>
                      <p>Use the article quiz or linked PYQs when available.</p>
                    </div>
                  </li>
                </ol>
              </div>
              {items
                .filter(
                  (item) =>
                    item.id !== article.id &&
                    item.subject &&
                    item.subject === article.subject,
                )
                .slice(0, 3).length > 0 && (
                <div className="ca-related">
                  <h3>Keep the context</h3>
                  {items
                    .filter(
                      (item) =>
                        item.id !== article.id &&
                        item.subject === article.subject,
                    )
                    .slice(0, 3)
                    .map((item) => (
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
              )}
            </aside>
          </div>
        </>
      ) : (
        <>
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
              <button
                type="button"
                className="ca-saved-filter"
                aria-pressed={savedOnly}
                onClick={() => setSavedOnly((value) => !value)}
              >
                <Bookmark size={16} /> Saved
                <span>{items.filter((item) => saved.has(item.id)).length}</span>
              </button>
            </div>
            <div className="ca-filters">
              <SlidersHorizontal size={16} aria-hidden="true" />
              <label>
                Edition
                <select
                  aria-label="Edition"
                  value={edition}
                  onChange={(event) => setEdition(event.target.value)}
                >
                  <option value="">All loaded editions</option>
                  {dates.map((date) => (
                    <option key={date} value={date}>
                      {editionLabel(date)}
                    </option>
                  ))}
                </select>
              </label>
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
              <label>
                Source
                <select
                  aria-label="Source"
                  value={source}
                  onChange={(event) => setSource(event.target.value)}
                >
                  <option value="All">All sources</option>
                  {sources.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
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
          <div className="ca-layout">
            <main className="ca-feed">
              <div className="ca-section-title">
                <div>
                  <div className="ca-kicker">
                    {savedOnly
                      ? "YOUR READING LIST"
                      : edition
                        ? "IN THIS EDITION"
                        : "PUBLISHED BRIEFINGS"}
                  </div>
                  <h2>
                    {savedOnly
                      ? "Saved in these editions"
                      : edition
                        ? editionLabel(edition)
                        : "Explore the briefings"}
                  </h2>
                </div>
                <span aria-live="polite">
                  {filtered.length}{" "}
                  {filtered.length === 1 ? "article" : "articles"}
                </span>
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
                      aria-pressed={format === "list"}
                      onClick={() => setFormat("list")}
                    >
                      <Newspaper size={16} /> Edition list
                    </button>
                    <button
                      type="button"
                      aria-pressed={format === "shorts"}
                      onClick={() => setFormat("shorts")}
                    >
                      <BookOpen size={16} /> Read as shorts
                    </button>
                  </div>
                  <span>
                    {filtered.filter((item) => read.has(item.id)).length} of{" "}
                    {filtered.length} marked read
                  </span>
                </div>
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
                        setEdition("");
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
                    <article className="ca-card ca-edition-row" key={item.id}>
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
                        <div className="ca-card-subject">
                          {item.subject || "Current affairs"}
                          {item.gs_paper?.length
                            ? ` · ${item.gs_paper.join(" / ")}`
                            : ""}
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
                                {item.linked_question_ids.length} linked PYQs
                              </small>
                            )}
                          </span>
                          <button
                            type="button"
                            className="ca-text-action"
                            onClick={() => openArticle(item.id)}
                            aria-label={`Read briefing: ${item.title}`}
                          >
                            Read briefing <ArrowRight size={15} />
                          </button>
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
                  {requestedDate ? ` for ${editionLabel(requestedDate)}` : ""}.
                  Saved articles stay on this device.
                </p>
              )}
            </main>
            <aside className="ca-sidebar">
              {linkedIds.length > 0 ? (
                <div className="ca-practice-card">
                  <div className="ca-practice-icon">
                    <Target size={23} />
                  </div>
                  <div className="ca-kicker">CONNECT NEWS TO QUESTIONS</div>
                  <h3>
                    Read it.
                    <br />
                    Then put it to work.
                  </h3>
                  <p>
                    {linkedIds.length
                      ? `${linkedIds.length} unique linked PYQs in the articles shown. Start with up to five.`
                      : "Open a briefing to explore its exam context. Linked PYQs appear when available."}
                  </p>
                  <button
                    type="button"
                    className="ca-primary"
                    disabled={!linkedIds.length}
                    onClick={() =>
                      practice(
                        linkedIds,
                        `Current affairs PYQs · ${edition ? editionLabel(edition) : "Loaded editions"}`,
                      )
                    }
                  >
                    Practise related PYQs <ArrowRight size={16} />
                  </button>
                  <small>Uses your existing question-access rules.</small>
                </div>
              ) : quizArticles.length > 0 ? (
                <div className="ca-practice-card">
                  <div className="ca-practice-icon">
                    <CheckCircle2 size={23} />
                  </div>
                  <div className="ca-kicker">PUT THE NEWS TO WORK</div>
                  <h3>
                    A quick check.
                    <br />A clearer memory.
                  </h3>
                  <p>
                    {quizArticles.length}{" "}
                    {quizArticles.length === 1
                      ? "briefing has"
                      : "briefings have"}{" "}
                    a source-based question. Test what you remember, then read
                    the explanation.
                  </p>
                  <button
                    type="button"
                    className="ca-primary"
                    onClick={() => openArticle(quizArticles[0].id, "quiz")}
                  >
                    Try a quick check <ArrowRight size={16} />
                  </button>
                  <small>
                    For revision. This does not change your exam score.
                  </small>
                </div>
              ) : null}
              <div className="ca-guide">
                <div className="ca-kicker">A BETTER READING ROUTINE</div>
                <h3>
                  Keep the signal.
                  <br />
                  Skip the noise.
                </h3>
                <ol>
                  <li>
                    <span>01</span>
                    <div>
                      <strong>Pick one development</strong>
                      <p>Focus on the subject relevant to your exam.</p>
                    </div>
                  </li>
                  <li>
                    <span>02</span>
                    <div>
                      <strong>Connect the concept</strong>
                      <p>Read the prelims or mains lens where published.</p>
                    </div>
                  </li>
                  <li>
                    <span>03</span>
                    <div>
                      <strong>Recall before revising</strong>
                      <p>Try the quiz or practise the linked questions.</p>
                    </div>
                  </li>
                </ol>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
