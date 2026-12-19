import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronLeft, ChevronRight, CloudOff, Grid3x3, Loader2, X } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '../../components/ui/dialog';
import {
  clearLocalAnswers, clockOffset, formatClock, readLocalAnswers, testSeriesApi, writeLocalAnswers,
  type StartResponse,
} from '../../lib/testSeries';
import { phCapture } from '../../lib/posthog';

/* Exam mode. Reading and answering happen on the phone; the server sees the start,
   an autosave every minute (and whenever the app goes to the background), and the
   submit. Answers are also kept in phone storage, so a dropped connection or a
   closed tab loses nothing. The clock is the server's deadline, so changing the
   phone's time changes nothing. */

const AUTOSAVE_MS = 60_000;
const LOW_TIME_MS = 5 * 60_000;

type SaveState = 'saved' | 'saving' | 'offline' | 'idle';

interface Props {
  slug: string;
  onExit: () => void;
  /** Called after a successful submit; `practice` is true for an unranked attempt. */
  onSubmitted: (practice: boolean) => void;
}

export function ExamScreen({ slug, onExit, onSubmitted }: Props) {
  const [paper, setPaper] = useState<StartResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [marked, setMarked] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(() => new Set());
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [reload, setReload] = useState(0);

  const dirty = useRef(false);
  const tabSwitches = useRef(0);
  const latest = useRef({ answers, marked });
  latest.current = { answers, marked };
  const submittedRef = useRef(false);

  // ── Load (start or resume) ──
  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    testSeriesApi.start(slug)
      .then(res => {
        if (cancelled) return;
        const local = readLocalAnswers(slug, res.attempt.deadline_at);
        setPaper(res);
        setOffset(clockOffset(res.attempt.server_now));
        setAnswers(local ? local.answers : res.answers || {});
        setMarked(local ? local.marked : res.marked || []);
        tabSwitches.current = local?.tabSwitches ?? 0;
        dirty.current = Boolean(local);
        if (res.questions[0]) setVisited(new Set([res.questions[0].id]));
        phCapture('test_series_exam_loaded', {
          slug, ranked: res.attempt.ranked, resumed: Object.keys(res.answers || {}).length > 0 || Boolean(local),
        });
      })
      .catch(err => { if (!cancelled) setLoadError(err.message); });
    return () => { cancelled = true; };
  }, [slug, reload]);

  const deadline = paper ? Date.parse(paper.attempt.deadline_at) : 0;
  const remaining = paper ? deadline - (now + offset) : 0;

  useEffect(() => {
    if (!paper) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [paper]);

  // Every change goes to phone storage straight away.
  useEffect(() => {
    if (!paper) return;
    writeLocalAnswers(slug, { deadline: paper.attempt.deadline_at, answers, marked, tabSwitches: tabSwitches.current });
  }, [answers, marked, paper, slug]);

  const body = useCallback(() => ({
    answers: latest.current.answers, marked: latest.current.marked, tab_switches: tabSwitches.current,
  }), []);

  const save = useCallback(async () => {
    if (!paper || submittedRef.current || !dirty.current) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      const res = await testSeriesApi.save(slug, body());
      setSaveState(res.saved ? 'saved' : 'idle');
    } catch {
      dirty.current = true;
      setSaveState('offline');
    }
  }, [paper, slug, body]);

  // Autosave on a timer, when the app goes to the background, and when the internet comes back.
  useEffect(() => {
    if (!paper) return;
    const timer = window.setInterval(() => { void save(); }, AUTOSAVE_MS);
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        tabSwitches.current += 1;
        dirty.current = true;
        void save();
      }
    };
    const onOnline = () => { void save(); };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [paper, save]);

  const submit = useCallback(async (reason: 'student' | 'time_up') => {
    if (!paper || submittedRef.current) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      await testSeriesApi.submit(slug, body());
      submittedRef.current = true;
      clearLocalAnswers(slug);
      phCapture('test_series_submitted', {
        slug, reason, ranked: paper.attempt.ranked,
        answered: Object.keys(latest.current.answers).length, total: paper.questions.length,
      });
      onSubmitted(!paper.attempt.ranked);
    } catch (err) {
      setSubmitting(false);
      setSubmitError(err instanceof Error ? err.message : 'Could not submit. Please try again.');
    }
  }, [paper, slug, body, onSubmitted]);

  // Time up: submit what we have (and keep retrying while offline).
  const timeUpTried = useRef(0);
  useEffect(() => {
    if (!paper || submittedRef.current || submitting || remaining > 0) return;
    if (Date.now() - timeUpTried.current < 8000) return;
    timeUpTried.current = Date.now();
    setConfirmSubmit(false);
    void submit('time_up');
  }, [paper, remaining, submit, submitting]);

  const questions = paper?.questions ?? [];
  const current = questions[index];
  const markedSet = useMemo(() => new Set(marked), [marked]);
  const answeredCount = useMemo(() => questions.filter(q => answers[q.id]).length, [questions, answers]);
  const markedCount = marked.length;

  const goTo = (i: number) => {
    if (i < 0 || i >= questions.length) return;
    setIndex(i);
    setVisited(prev => (prev.has(questions[i].id) ? prev : new Set(prev).add(questions[i].id)));
    setPaletteOpen(false);
    document.querySelector('.ts-exam-body')?.scrollTo?.({ top: 0 });
  };
  const choose = (letter: string) => {
    if (!current) return;
    dirty.current = true;
    setAnswers(prev => {
      const next = { ...prev };
      if (next[current.id] === letter) delete next[current.id];
      else next[current.id] = letter;
      return next;
    });
  };
  const clear = () => {
    if (!current || !answers[current.id]) return;
    dirty.current = true;
    setAnswers(prev => { const next = { ...prev }; delete next[current.id]; return next; });
  };
  const toggleMark = () => {
    if (!current) return;
    dirty.current = true;
    setMarked(prev => (prev.includes(current.id) ? prev.filter(id => id !== current.id) : [...prev, current.id]));
  };
  const exit = async () => {
    dirty.current = true;
    await save();
    onExit();
  };

  if (loadError) {
    return (
      <div className="ts">
        <div className="ts-card ts-error" role="alert">
          <p>{loadError}</p>
          <div className="ts-form-actions">
            <button type="button" className="ts-btn ts-btn-ghost" onClick={onExit}>Back</button>
            <button type="button" className="ts-btn" onClick={() => setReload(n => n + 1)}>Try again</button>
          </div>
        </div>
      </div>
    );
  }
  if (!paper || !current) {
    return (
      <div className="ts ts-exam-loading" aria-busy="true">
        <Loader2 className="ts-spin" size={28} aria-hidden="true" />
        <p>Opening your paper…</p>
      </div>
    );
  }

  const low = remaining <= LOW_TIME_MS;
  const unanswered = questions.length - answeredCount;
  const isLast = index === questions.length - 1;

  return (
    <div className="ts-exam">
      <header className="ts-exam-top">
        <button type="button" className="ts-icon-btn" onClick={() => setConfirmExit(true)} aria-label="Leave the test"><X size={20} /></button>
        <div className="ts-exam-title">
          <strong>{paper.test.title}</strong>
          <span>
            {paper.attempt.ranked ? 'Ranked attempt' : 'Practice'} ·{' '}
            {saveState === 'saving' ? 'Saving…' : saveState === 'offline'
              ? <span className="ts-offline"><CloudOff size={12} aria-hidden="true" /> Saved on phone</span>
              : 'Saved'}
          </span>
        </div>
        <div className="ts-timer" data-low={low || undefined} role="timer" aria-label="Time left">
          {formatClock(remaining)}
        </div>
      </header>

      <div className="ts-exam-progress" aria-hidden="true">
        <span style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
      </div>

      <main className="ts-exam-body">
        <div className="ts-qhead">
          <span className="ts-qnum">Question {index + 1} <small>/ {questions.length}</small></span>
          <span className="ts-qsubject">{current.subject}</span>
        </div>

        {current.passage && <div className="ts-passage">{current.passage}</div>}
        {current.image_url && <img className="ts-qimg" src={current.image_url} alt="Figure for this question" loading="lazy" />}
        <p className="ts-qtext">{current.question}</p>

        <div className="ts-options" role="radiogroup" aria-label={`Options for question ${index + 1}`}>
          {Object.entries(current.options).map(([letter, text]) => {
            const picked = answers[current.id] === letter;
            return (
              <button
                key={letter}
                type="button"
                role="radio"
                aria-checked={picked}
                className="ts-option"
                data-picked={picked || undefined}
                onClick={() => choose(letter)}
              >
                <span className="ts-option-letter">{letter}</span>
                <span className="ts-option-text">{text}</span>
              </button>
            );
          })}
        </div>

        <div className="ts-qtools">
          <button type="button" className="ts-tool" data-on={markedSet.has(current.id) || undefined} aria-pressed={markedSet.has(current.id)} onClick={toggleMark}>
            <Bookmark size={15} aria-hidden="true" fill={markedSet.has(current.id) ? 'currentColor' : 'none'} />
            {markedSet.has(current.id) ? 'Marked for review' : 'Mark for review'}
          </button>
          {answers[current.id] && <button type="button" className="ts-tool" onClick={clear}>Clear answer</button>}
        </div>
      </main>

      <footer className="ts-exam-dock">
        <button type="button" className="ts-dock-btn" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous question">
          <ChevronLeft size={20} />
        </button>
        <button type="button" className="ts-dock-palette" onClick={() => setPaletteOpen(true)}>
          <Grid3x3 size={16} aria-hidden="true" /> {answeredCount}/{questions.length} answered
        </button>
        {isLast ? (
          <button type="button" className="ts-dock-btn ts-dock-submit" onClick={() => setConfirmSubmit(true)}>Submit</button>
        ) : (
          <button type="button" className="ts-dock-btn ts-dock-next" onClick={() => goTo(index + 1)} aria-label="Next question">
            Next <ChevronRight size={18} />
          </button>
        )}
      </footer>

      {paletteOpen && (
        <div className="ts-sheet-wrap" role="dialog" aria-modal="true" aria-label="All questions" onClick={() => setPaletteOpen(false)}>
          <div className="ts-sheet" onClick={e => e.stopPropagation()}>
            <div className="ts-sheet-head">
              <strong>All questions</strong>
              <button type="button" className="ts-icon-btn" onClick={() => setPaletteOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="ts-legend">
              <span><i data-s="answered" />Answered {answeredCount}</span>
              <span><i data-s="marked" />Marked {markedCount}</span>
              <span><i data-s="skipped" />Seen, not answered</span>
              <span><i />Not seen</span>
            </div>
            <div className="ts-palette">
              {questions.map((q, i) => {
                const state = markedSet.has(q.id) ? 'marked' : answers[q.id] ? 'answered' : visited.has(q.id) ? 'skipped' : undefined;
                return (
                  <button
                    key={q.id}
                    type="button"
                    data-s={state}
                    data-current={i === index || undefined}
                    aria-label={`Question ${i + 1}${state ? `, ${state}` : ''}`}
                    onClick={() => goTo(i)}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
            <button type="button" className="ts-btn ts-btn-big" onClick={() => { setPaletteOpen(false); setConfirmSubmit(true); }}>
              Submit test
            </button>
          </div>
        </div>
      )}

      <Dialog open={confirmSubmit || submitting || Boolean(submitError)} onOpenChange={open => { if (!open && !submitting) { setConfirmSubmit(false); setSubmitError(''); } }}>
        <DialogContent showCloseButton={!submitting}>
          <DialogHeader>
            <DialogTitle>{remaining <= 0 ? 'Time is up' : 'Submit the test?'}</DialogTitle>
            <DialogDescription>
              {remaining <= 0
                ? 'Your answers are being submitted.'
                : `${answeredCount} answered · ${unanswered} not answered${markedCount ? ` · ${markedCount} marked for review` : ''}. You cannot change answers after submitting.`}
            </DialogDescription>
          </DialogHeader>
          {submitError && <p className="ts-form-error" role="alert">{submitError} Your answers are kept on this phone.</p>}
          <DialogFooter>
            {remaining > 0 && (
              <button type="button" className="ts-btn ts-btn-ghost" disabled={submitting} onClick={() => { setConfirmSubmit(false); setSubmitError(''); }}>
                Keep writing
              </button>
            )}
            <button type="button" className="ts-btn" disabled={submitting} onClick={() => void submit(remaining <= 0 ? 'time_up' : 'student')}>
              {submitting ? 'Submitting…' : submitError ? 'Try again' : 'Submit'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmExit} onOpenChange={setConfirmExit}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Leave the test?</DialogTitle>
            <DialogDescription>
              Your answers are saved, but the timer keeps running. You can come back and resume until your time ends.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setConfirmExit(false)}>Stay</button>
            <button type="button" className="ts-btn" onClick={() => { setConfirmExit(false); void exit(); }}>Leave</button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
