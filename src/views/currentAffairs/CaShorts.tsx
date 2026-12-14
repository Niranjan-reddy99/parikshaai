import { Fragment, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { ArrowRight, BookOpen, Check, ChevronUp, CircleCheck, List, Share2, Target, X, type LucideIcon } from 'lucide-react';
import { onBack } from '../../lib/backHandlers';
import '../../styles/play/ca-shorts.css';

/* The day's current affairs as a swipe reader for phones: one story fills the
   screen, swipe up for the next (scroll snap, so it is the phone's own smooth
   scrolling). Each card is all text (there are no pictures to show): the topic,
   the headline, the summary, the number to remember, the key facts and why it
   matters, with buttons for the full story and the quiz. The last screen offers the quiz and the
   previous day. Arrow keys and Page Up/Down move one story at a time; Escape,
   the × button and the phone's back button close it. */

type Lang = 'en' | 'te';

export interface ShortStory {
  id: number;
  tone: string;
  Icon: LucideIcon;
  category: string;
  headline: string;
  summary: string;
  /** May hold **bold** markers. */
  facts: string[];
  keyFact: { label: string; value: string } | null;
  /** Why the news matters, when the story explains it. */
  why: string | null;
  /** "Remember" / "Source" / "Why it matters" in the card's own language. */
  keyFactLabel: string;
  sourceLabel: string;
  whyLabel: string;
  tags: string[];
  sources: string[];
  /** The quiz has a question on this story. */
  hasQuiz: boolean;
  read: boolean;
  /** Shown in English because its Telugu version is missing. */
  english: boolean;
}

export interface ShortsLabels {
  title: string;
  close: string;
  readFull: string;
  quiz: string;
  share: string;
  copied: string;
  swipeHint: string;
  swipeEnd: string;
  storyOf: (i: number, n: number) => string;
  endTitle: string;
  progress: string;
  startQuiz: string;
  older: string | null;
  seeList: string;
  loading: string;
}

export interface ShortsJump {
  index: number;
  key: number;
  smooth: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  lang: Lang;
  onLang: (lang: Lang) => void;
  dateLabel: string;
  stories: ShortStory[];
  loading: boolean;
  labels: ShortsLabels;
  /** Scrolls to this story when its key changes (start at the first unread, a shared link…). */
  jump: ShortsJump | null;
  copiedId: number | null;
  readCount: number;
  total: number;
  quizCount: number;
  onSeen: (id: number) => void;
  onReadMore: (id: number) => void;
  onQuiz: (id: number | null) => void;
  onShare: (id: number) => void;
  onOlder?: () => void;
  /** Shown on the last slide, under the progress line (the "get it at 6 PM" card). */
  endExtra?: ReactNode;
  /** Layers shown above the reader (the full story, the quiz). */
  children?: ReactNode;
}

/** A story counts as read once it has been on screen this long. */
const SEEN_MS = 700;

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** Renders **bold** markers as <strong>. */
function Bold({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))}</>;
}

export function CaShorts({
  open, onClose, lang, onLang, dateLabel, stories, loading, labels, jump, copiedId,
  readCount, total, quizCount, onSeen, onReadMore, onQuiz, onShare, onOlder, endExtra, children,
}: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const [index, setIndex] = useState(0);
  const slides = loading ? 1 : stories.length + 1;
  const current = loading ? undefined : stories[index];

  const onSeenRef = useRef(onSeen);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onSeenRef.current = onSeen; onCloseRef.current = onClose; });

  const goTo = useCallback((target: number, smooth: boolean) => {
    const box = scroller.current;
    const slide = box?.children[Math.max(0, Math.min(box.children.length - 1, target))] as HTMLElement | undefined;
    if (!box || !slide) return;
    box.scrollTo({ top: slide.offsetTop, behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'auto' });
  }, []);

  // The slide in view decides the counter, the progress bar and what is read.
  const onScroll = () => {
    if (frame.current) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = 0;
      const box = scroller.current;
      if (!box || !box.clientHeight) return;
      setIndex(Math.max(0, Math.min(slides - 1, Math.round(box.scrollTop / box.clientHeight))));
    });
  };
  useEffect(() => () => window.cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    if (!open || !jump) return;
    setIndex(Math.max(0, Math.min(slides - 1, jump.index)));
    const id = window.requestAnimationFrame(() => goTo(jump.index, jump.smooth));
    return () => window.cancelAnimationFrame(id);
    // Only a new jump (its key) moves the reader; the list changing does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, jump?.key]);

  useEffect(() => {
    if (!open || !current || current.read) return;
    const id = current.id;
    const timer = window.setTimeout(() => onSeenRef.current(id), SEEN_MS);
    return () => window.clearTimeout(timer);
  }, [open, current?.id, current?.read]); // eslint-disable-line react-hooks/exhaustive-deps

  // The phone's back button closes the reader before it leaves the page.
  useEffect(() => (open ? onBack(() => onCloseRef.current()) : undefined), [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0;
    if (step) {
      e.preventDefault();
      goTo(index + step, true);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      goTo(e.key === 'Home' ? 0 : slides - 1, true);
    }
  };

  const pct = total ? Math.round((readCount / total) * 100) : 0;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          className="cs"
          data-lang={lang}
          lang={lang === 'te' ? 'te' : 'en'}
          aria-describedby={undefined}
          onKeyDown={onKeyDown}
          // Focus the reader itself, not the × button: no ring on a button nobody chose.
          onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
        >
          <div className="cs-top">
            <DialogPrimitive.Close className="cs-icon" aria-label={labels.close}>
              <X size={20} aria-hidden />
            </DialogPrimitive.Close>
            <div className="cs-top-title">
              <DialogPrimitive.Title className="cs-title">{labels.title}</DialogPrimitive.Title>
              <span>{dateLabel}</span>
            </div>
            <div className="cs-lang" role="group" aria-label="Language">
              <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => onLang('en')}>EN</button>
              <button type="button" aria-pressed={lang === 'te'} aria-label="తెలుగు" lang="te" onClick={() => onLang('te')}>తె</button>
            </div>
          </div>

          {!loading && stories.length > 1 ? (
            <div className="cs-progress" aria-hidden>
              {stories.map((s, i) => (
                <i key={s.id} data-state={i === index ? 'now' : s.read ? 'read' : undefined} />
              ))}
            </div>
          ) : null}

          <div className="cs-scroller" ref={scroller} onScroll={onScroll}>
            {loading ? (
              <section className="cs-slide" aria-label={labels.loading}>
                <div className="cs-card cs-skel" aria-busy="true">
                  <span className="cs-skel-art" />
                  <span className="cs-skel-line" />
                  <span className="cs-skel-line" />
                  <span className="cs-skel-line cs-skel-short" />
                </div>
              </section>
            ) : (
              <>
                {stories.map((s, i) => {
                  const copied = copiedId === s.id;
                  const last = i === stories.length - 1;
                  return (
                    <section key={s.id} className="cs-slide" aria-label={labels.storyOf(i + 1, stories.length)}>
                      <article className="cs-card" data-tone={s.tone} data-story={s.id} lang={s.english ? 'en' : undefined}>
                        <div className="cs-body">
                          <div className="cs-head">
                            <span className="cs-cat"><s.Icon size={14} aria-hidden /><span>{s.category}</span></span>
                            <span className="cs-count">{i + 1} / {stories.length}</span>
                          </div>
                          {s.sources.length || s.tags.length ? (
                            <div className="cs-meta">
                              {s.tags.map(x => <span key={x} className="cs-tag">{x}</span>)}
                              {s.sources.length ? <span className="cs-src">{s.sourceLabel}: {s.sources.join(', ')}</span> : null}
                            </div>
                          ) : null}
                          <h2 className="cs-headline">{s.headline}</h2>
                          <div className="cs-more">
                            <p className="cs-summary">{s.summary}</p>
                            {s.keyFact ? (
                              <div className="cs-fact">
                                <small>{s.keyFactLabel} · {s.keyFact.label}</small>
                                <strong>{s.keyFact.value}</strong>
                              </div>
                            ) : null}
                            {s.facts.length ? (
                              <ul className="cs-facts">
                                {s.facts.map((f, k) => <li key={k}><Bold text={f} /></li>)}
                              </ul>
                            ) : null}
                            {s.why ? (
                              <div className="cs-why">
                                <small>{s.whyLabel}</small>
                                <p>{s.why}</p>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        <div className="cs-actions">
                          <button type="button" className="cs-btn cs-btn-main" onClick={() => onReadMore(s.id)}>
                            <BookOpen size={17} aria-hidden />{labels.readFull}
                          </button>
                          {quizCount ? (
                            <button type="button" className="cs-btn" onClick={() => onQuiz(s.hasQuiz ? s.id : null)}>
                              <Target size={17} aria-hidden />{labels.quiz}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="cs-btn cs-btn-icon"
                            aria-label={copied ? labels.copied : labels.share}
                            onClick={() => onShare(s.id)}
                          >
                            {copied ? <Check size={18} aria-hidden /> : <Share2 size={18} aria-hidden />}
                          </button>
                        </div>
                        {i === 0 && !last ? (
                          <p className="cs-hint"><ChevronUp size={16} aria-hidden />{labels.swipeHint}</p>
                        ) : last ? (
                          <p className="cs-hint"><ChevronUp size={16} aria-hidden />{labels.swipeEnd}</p>
                        ) : null}
                      </article>
                    </section>
                  );
                })}

                <section className="cs-slide" aria-label={labels.endTitle}>
                  <div className="cs-card cs-end">
                    <span className="cs-end-icon" aria-hidden><CircleCheck size={30} /></span>
                    <h2>{labels.endTitle}</h2>
                    <div
                      className="cs-end-bar"
                      role="progressbar"
                      aria-label={labels.progress}
                      aria-valuemin={0}
                      aria-valuemax={total}
                      aria-valuenow={readCount}
                    >
                      <i style={{ width: `${pct}%` }} />
                    </div>
                    <p>{labels.progress}</p>
                    {endExtra}
                    {quizCount ? (
                      <button type="button" className="cs-btn cs-btn-main" onClick={() => onQuiz(null)}>
                        <Target size={17} aria-hidden />{labels.startQuiz}
                      </button>
                    ) : null}
                    {onOlder && labels.older ? (
                      <button type="button" className="cs-btn" onClick={onOlder}>
                        {labels.older}<ArrowRight size={17} aria-hidden />
                      </button>
                    ) : null}
                    <button type="button" className="cs-link" onClick={onClose}>
                      <List size={16} aria-hidden />{labels.seeList}
                    </button>
                  </div>
                </section>
              </>
            )}
          </div>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
