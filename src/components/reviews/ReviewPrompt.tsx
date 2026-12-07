import { useEffect, useRef, useState } from 'react';
import { Check, Star, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { phCapture } from '../../lib/posthog';
import {
  REVIEW_EVENT, fetchMyReview, mayAsk, noteAsked, noteDone, submitReview,
  type ReviewMoment, type ReviewTrigger,
} from '../../lib/reviews';
import { Chiluka } from '../mascot/Chiluka';
import { Spinner } from '../ui/Spinner';
import '../../styles/play/reviews.css';

/* A small card that asks a student for a real review at a good moment (a good score,
   a finished mock, a streak). Never blocks the screen. Students who rate 4-5 may tick
   "Show my review on parikshagpt.in"; it goes up only after an admin approves it.
   Lower ratings stay private feedback. Asked at most 3 times, 14 days apart, and never
   again once sent. Class prefix: rv-. */

interface ReviewPromptProps {
  /** Exam the student is preparing for, used to prefill the public label. */
  exam?: string;
  /** Hide while something more important is open (the plan popup, onboarding). */
  blocked?: boolean;
}

type Step = 'rate' | 'write' | 'thanks';

const SHOW_DELAY_MS = 2200;
const LABELS = ['', 'Not helpful', 'Needs work', 'Okay', 'Helpful', 'Very helpful'];

export function ReviewPrompt({ exam = '', blocked = false }: ReviewPromptProps) {
  const { user, getApiToken } = useAuth();
  const uid = user?.uid ?? '';
  const firstName = (user?.displayName || '').trim().split(/\s+/)[0] || '';
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<ReviewTrigger>('good_score');
  const [step, setStep] = useState<Step>('rate');
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [body, setBody] = useState('');
  const [consent, setConsent] = useState(false);
  const [name, setName] = useState(firstName);
  const [examLabel, setExamLabel] = useState(exam);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<number | null>(null);
  const checkedServer = useRef(false);
  const blockedRef = useRef(blocked);
  blockedRef.current = blocked;

  useEffect(() => { setName((n) => n || firstName); }, [firstName]);
  useEffect(() => { setExamLabel((e) => e || exam); }, [exam]);

  useEffect(() => {
    if (!uid) return;
    const onMoment = (e: Event) => {
      const { trigger: t, force } = (e as CustomEvent<ReviewMoment>).detail || { trigger: 'good_score' };
      if (open) return;
      if (!force && !mayAsk(uid)) return;
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(async () => {
        if (blockedRef.current && !force) return;
        if (!checkedServer.current) {
          checkedServer.current = true;
          try {
            const mine = await fetchMyReview(await getApiToken());
            if (mine.submitted && !force) { noteDone(uid); return; }
          } catch { /* offline: ask anyway, the save will tell us */ }
        }
        if (!force) noteAsked(uid);
        setTrigger(t);
        setStep('rate');
        setRating(0);
        setBody('');
        setConsent(false);
        setError('');
        setOpen(true);
        phCapture('review_prompt_shown', { trigger: t });
      }, force ? 0 : SHOW_DELAY_MS);
    };
    window.addEventListener(REVIEW_EVENT, onMoment);
    return () => {
      window.removeEventListener(REVIEW_EVENT, onMoment);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [uid, open, getApiToken]);

  useEffect(() => {
    if (step !== 'thanks') return;
    const t = window.setTimeout(() => setOpen(false), 3200);
    return () => window.clearTimeout(t);
  }, [step]);

  if (!open || !uid) return null;

  const positive = rating >= 4;
  const close = () => {
    if (step !== 'thanks') phCapture('review_prompt_dismissed', { trigger, step, rating });
    setOpen(false);
  };

  const pick = (n: number) => {
    setRating(n);
    setConsent(false);
    setStep('write');
    phCapture('review_rating_picked', { trigger, rating: n });
  };

  const send = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await submitReview(await getApiToken(), {
        rating,
        body: body.trim(),
        consent_public: positive && consent,
        display_name: positive && consent ? name.trim() : undefined,
        exam: positive && consent ? examLabel.trim() : undefined,
        trigger,
      });
      noteDone(uid);
      phCapture('review_submitted', { trigger, rating, consent_public: res.consent_public, has_text: body.trim().length > 0 });
      setStep('thanks');
    } catch {
      setError('Could not send it just now. Your words are still here; please try again.');
    } finally {
      setSaving(false);
    }
  };

  const shown = hover || rating;
  const canShowPublic = positive && body.trim().length >= 10;

  return (
    <aside className="rv" role="dialog" aria-modal="false" aria-labelledby="rv-title">
      <button type="button" className="rv-close" onClick={close} aria-label="Close"><X size={16} /></button>

      {step === 'thanks' ? (
        <div className="rv-thanks">
          <Chiluka mood="cheer" size={64} />
          <div>
            <h2 id="rv-title">Thank you{firstName ? `, ${firstName}` : ''}!</h2>
            <p>{positive && consent
              ? 'We will check it and then show it on parikshagpt.in with your first name and exam.'
              : 'Our team reads every message. It helps us build what you need.'}</p>
          </div>
        </div>
      ) : (
        <>
          <div className="rv-head">
            <Chiluka mood="wave" size={52} className="rv-bird" />
            <div>
              <h2 id="rv-title">How is ParikshaGPT helping your preparation?</h2>
              <p>One tap. It takes 20 seconds.</p>
            </div>
          </div>

          <div className="rv-stars" role="radiogroup" aria-label="Your rating" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} of 5: ${LABELS[n]}`}
                data-on={n <= shown || undefined}
                onMouseEnter={() => setHover(n)}
                onFocus={() => setHover(n)}
                onBlur={() => setHover(0)}
                onClick={() => pick(n)}
              >
                <Star size={28} />
              </button>
            ))}
            <span className="rv-star-label" aria-hidden="true">{shown ? LABELS[shown] : ''}</span>
          </div>

          {step === 'write' && (
            <div className="rv-write">
              <label htmlFor="rv-body">{positive ? 'What helped you most?' : 'What should we fix first?'}</label>
              <textarea
                id="rv-body"
                rows={3}
                maxLength={600}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={positive ? 'For example: practising real APPSC papers with explanations' : 'For example: more Telugu papers, a bug you saw'}
              />
              {positive ? (
                <>
                  <label className="rv-consent" data-disabled={!canShowPublic || undefined}>
                    <input type="checkbox" checked={consent && canShowPublic} disabled={!canShowPublic} onChange={(e) => setConsent(e.target.checked)} />
                    <span className="rv-box" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
                    <span>
                      <b>Show my review on parikshagpt.in</b>
                      <small>{canShowPublic
                        ? 'Only your first name and exam are shown. We check every review before it goes up. You can ask us to remove it any time.'
                        : 'Write a line above to share it on the website.'}</small>
                    </span>
                  </label>
                  {consent && canShowPublic && (
                    <div className="rv-fields">
                      <label>Name shown<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="First name" /></label>
                      <label>Exam<input value={examLabel} maxLength={40} onChange={(e) => setExamLabel(e.target.value)} placeholder="e.g. APPSC Group 2" /></label>
                    </div>
                  )}
                </>
              ) : (
                <p className="rv-private">Only our team reads this. It is not shown on the website.</p>
              )}
              {error && <p className="rv-error" role="alert">{error}</p>}
              <div className="rv-actions">
                <button type="button" className="rv-later" onClick={close}>Not now</button>
                <button type="button" className="rv-send" disabled={saving} onClick={() => void send()}>
                  {saving ? <><Spinner size={14} /> Sending…</> : 'Send'}
                </button>
              </div>
            </div>
          )}

          {step === 'rate' && (
            <button type="button" className="rv-later rv-later-solo" onClick={close}>Not now</button>
          )}
        </>
      )}
    </aside>
  );
}
