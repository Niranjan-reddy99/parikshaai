import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowLeft, CalendarClock, CheckCircle2, Clock3, FileDown, FileText, Hourglass, Medal, Play, Share2, Trophy, Users,
} from 'lucide-react';
import {
  AP_DISTRICTS, SERIES, clockOffset, forgetCachedList, formatCountdown, formatDuration, formatMarks, formatTime, formatWhen,
  seriesLabel, testSeriesApi, testUrl, type TestDetail,
} from '../../lib/testSeries';
import { phCapture } from '../../lib/posthog';
import { HallTicketCard } from './HallTicketCard';

interface Props {
  slug: string;
  signedIn: boolean;
  onSignIn: () => void;
  onBack: () => void;
  onStart: () => void;
  onResult: () => void;
}

export function TestDetailScreen({ slug, signedIn, onSignIn, onBack, onStart, onResult }: Props) {
  const [test, setTest] = useState<TestDetail | null>(null);
  const [error, setError] = useState('');
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [reload, setReload] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError('');
    testSeriesApi.detail(slug)
      .then(res => {
        if (cancelled) return;
        setTest(res);
        setOffset(clockOffset(res.server_now));
        phCapture('test_series_detail_viewed', { slug, phase: res.phase, signed_in: signedIn });
      })
      .catch(err => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [slug, signedIn, reload]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // The phase changes on the clock (upcoming → live → closed): reload when a boundary passes.
  const serverNow = now + offset;
  useEffect(() => {
    if (!test) return;
    const edges = [test.start_opens_at, test.start_closes_at, test.results_at].map(Date.parse);
    const passed = edges.some(t => t <= serverNow && t > serverNow - 1000);
    if (passed) window.setTimeout(() => setReload(n => n + 1), 1500);
  }, [serverNow, test]);

  if (error) {
    return (
      <div className="ts">
        <TopBar onBack={onBack} title="Test Series" />
        <div className="ts-card ts-error" role="alert">
          <p>{error}</p>
          <button type="button" className="ts-btn ts-btn-ghost" onClick={() => setReload(n => n + 1)}>Try again</button>
        </div>
      </div>
    );
  }
  if (!test) {
    return (
      <div className="ts">
        <TopBar onBack={onBack} title="Test Series" />
        <div className="ts-card ts-skeleton ts-skeleton-tall" aria-busy="true" />
      </div>
    );
  }

  const me = test.me;
  const attempt = me?.attempt ?? null;
  const opensIn = Date.parse(test.start_opens_at) - serverNow;
  const closesIn = Date.parse(test.start_closes_at) - serverNow;
  const resultsIn = Date.parse(test.results_at) - serverNow;
  const attemptLeft = attempt ? Date.parse(attempt.deadline_at) - serverNow : 0;

  const askRegister = () => {
    if (!signedIn) { phCapture('test_series_signin_prompted', { slug }); onSignIn(); return; }
    setShowForm(true);
    window.setTimeout(() => document.getElementById('ts-form-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };
  const seriesTe = SERIES.find(s => s.key === test.series)?.te ?? '';
  const needsRegister = test.phase === 'upcoming' && !me?.registered && !showForm;

  const share = async () => {
    const url = testUrl(test.slug);
    const text = `${test.title}: free mock with a state rank on ParikshaGPT. ${formatWhen(test.start_opens_at)}.`;
    phCapture('test_series_shared', { slug: test.slug });
    try {
      if (navigator.share) { await navigator.share({ title: test.title, text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { /* closed the share sheet */ }
  };

  let action: ReactNode;
  if (test.phase === 'upcoming') {
    action = me?.registered ? (
      <>
        <div className="ts-countdown"><span>Opens in</span><strong>{formatCountdown(opensIn)}</strong></div>
        <div className="ts-state ts-state-good">
          <CheckCircle2 size={20} aria-hidden="true" />
          <div>
            <strong>You're registered</strong>
            <p>Your hall ticket is below. Come back at {formatTime(test.start_opens_at)} and tap Start.</p>
          </div>
        </div>
      </>
    ) : (
      <>
        <div className="ts-countdown"><span>Opens in</span><strong>{formatCountdown(opensIn)}</strong></div>
        <button type="button" className="ts-btn ts-btn-big" onClick={askRegister}>
          Register free
        </button>
        <p className="ts-note">{signedIn ? 'Free. No payment.' : 'Sign in with Google to register. It takes one tap. No payment.'}</p>
      </>
    );
  } else if (test.phase === 'live') {
    if (attempt?.status === 'in_progress' && attemptLeft > 0) {
      action = (
        <>
          <div className="ts-countdown ts-countdown-live"><span>Your time left</span><strong>{formatCountdown(attemptLeft)}</strong></div>
          <button type="button" className="ts-btn ts-btn-big" onClick={onStart}><Play size={17} fill="currentColor" /> Resume test</button>
        </>
      );
    } else if (attempt) {
      action = <Submitted resultsAt={test.results_at} resultsIn={resultsIn} />;
    } else {
      action = (
        <>
          <div className="ts-countdown ts-countdown-live"><span>Start window closes in</span><strong>{formatCountdown(closesIn)}</strong></div>
          <button
            type="button"
            className="ts-btn ts-btn-big"
            onClick={() => { if (!signedIn) { onSignIn(); return; } phCapture('test_series_start_tapped', { slug }); onStart(); }}
          >
            <Play size={17} fill="currentColor" /> Start test
          </button>
          <p className="ts-note">You get the full {formatDuration(test.duration_minutes)} from when you start. Answers save as you go.</p>
        </>
      );
    }
  } else if (test.phase === 'closed') {
    if (attempt?.status === 'in_progress' && attemptLeft > 0) {
      action = (
        <>
          <div className="ts-countdown ts-countdown-live"><span>Your time left</span><strong>{formatCountdown(attemptLeft)}</strong></div>
          <button type="button" className="ts-btn ts-btn-big" onClick={onStart}><Play size={17} fill="currentColor" /> Resume test</button>
        </>
      );
    } else if (attempt) {
      action = <Submitted resultsAt={test.results_at} resultsIn={resultsIn} />;
    } else {
      action = (
        <div className="ts-state">
          <Hourglass size={20} aria-hidden="true" />
          <div>
            <strong>The start window has closed</strong>
            <p>Results come at {formatTime(test.results_at)}. After that you can write this paper as practice.</p>
          </div>
        </div>
      );
    }
  } else {
    action = attempt && !(attempt.status === 'in_progress' && attemptLeft > 0) ? (
      <button type="button" className="ts-btn ts-btn-big" onClick={onResult}><Medal size={18} /> {attempt.ranked ? 'See your result' : 'See practice result'}</button>
    ) : attempt ? (
      <>
        <div className="ts-countdown"><span>Practice time left</span><strong>{formatCountdown(attemptLeft)}</strong></div>
        <button type="button" className="ts-btn ts-btn-big" onClick={onStart}><Play size={17} fill="currentColor" /> Resume practice</button>
      </>
    ) : (
      <>
        <button
          type="button"
          className="ts-btn ts-btn-big"
          onClick={() => { if (!signedIn) { onSignIn(); return; } phCapture('test_series_practice_started', { slug }); onStart(); }}
        >
          <Play size={17} fill="currentColor" /> Write as practice
        </button>
        <p className="ts-note">Results are out. Your practice score is shown straight away; it does not change the ranks.</p>
      </>
    );
  }

  return (
    <div className={`ts${needsRegister ? ' ts-has-sticky' : ''}`}>
      <TopBar onBack={onBack} title="Test Series" onShare={share} />
      {copied && <div className="ts-toast" role="status">Link copied</div>}

      <section className="ts-card ts-detail ph-rise" style={{ '--i': 0 } as CSSProperties}>
        <div className="ts-test-head">
          {test.series && <span className="ts-series-tag">{seriesLabel(test.series)}</span>}
          <span className="ts-chip" data-tone={test.phase === 'live' ? 'live' : test.phase === 'results' ? 'done' : 'open'}>
            {test.phase === 'live' ? 'Live now' : test.phase === 'upcoming' ? 'Free · open to all' : test.phase === 'closed' ? 'Scoring' : 'Results out'}
          </span>
        </div>
        <h1 className="ts-detail-title">{test.title}</h1>
        <p className="ts-detail-exam">{test.exam_name}{seriesTe ? <> · <span lang="te">{seriesTe}</span></> : null}</p>

        <div className="ts-action">{action}</div>

        {test.registered_count != null && test.registered_count > 0 && (
          <p className="ts-registered"><Users size={15} aria-hidden="true" /> {test.registered_count.toLocaleString('en-IN')} registered</p>
        )}
      </section>

      {showForm && (
        <RegisterForm
          slug={test.slug}
          onDone={() => { setShowForm(false); forgetCachedList(); setReload(n => n + 1); }}
          onCancel={() => setShowForm(false)}
        />
      )}

      {me?.registered && me.registration && (test.phase === 'upcoming' || test.phase === 'live') && (
        <HallTicketCard test={test} reg={me.registration} />
      )}

      {needsRegister && (
        <div className="ts-sticky" role="region" aria-label="Register">
          <button type="button" className="ts-btn ts-btn-big" onClick={askRegister}>Register free</button>
          <small>{signedIn ? 'Free · no payment' : 'Google sign-in · free · no payment'}</small>
        </div>
      )}

      <section className="ts-card ph-rise" style={{ '--i': 1 } as CSSProperties} aria-labelledby="ts-facts">
        <h2 id="ts-facts" className="ts-h2">Test details</h2>
        <dl className="ts-facts">
          <div><dt><CalendarClock size={15} aria-hidden="true" />Date</dt><dd>{formatWhen(test.start_opens_at).split(' · ')[0]}</dd></div>
          <div><dt><Clock3 size={15} aria-hidden="true" />Start between</dt><dd>{formatTime(test.start_opens_at)} – {formatTime(test.start_closes_at)}</dd></div>
          <div><dt><Hourglass size={15} aria-hidden="true" />Time</dt><dd>{formatDuration(test.duration_minutes)}</dd></div>
          {test.question_count > 0 && <div><dt><FileText size={15} aria-hidden="true" />Questions</dt><dd>{test.question_count}</dd></div>}
          <div>
            <dt><CheckCircle2 size={15} aria-hidden="true" />Marking</dt>
            <dd>+{formatMarks(test.marking.correct)} right{test.marking.wrong ? `, −${formatMarks(test.marking.wrong)} wrong` : ', no minus marks'}</dd>
          </div>
          <div><dt><Trophy size={15} aria-hidden="true" />Results</dt><dd>{formatWhen(test.results_at)}</dd></div>
        </dl>
        {test.description && <p className="ts-desc">{test.description}</p>}
        {(test.pdf_url || test.pdf_url_te) && (
          <div className="ts-pdfs">
            {test.pdf_url && <a className="ts-btn ts-btn-ghost" href={test.pdf_url} target="_blank" rel="noreferrer"><FileDown size={16} /> Solutions PDF</a>}
            {test.pdf_url_te && <a className="ts-btn ts-btn-ghost" href={test.pdf_url_te} target="_blank" rel="noreferrer"><FileDown size={16} /> తెలుగు PDF</a>}
          </div>
        )}
      </section>

      <section className="ts-card ph-rise" style={{ '--i': 2 } as CSSProperties} aria-labelledby="ts-rules">
        <h2 id="ts-rules" className="ts-h2">Rules</h2>
        <ul className="ts-rules">
          <li>One ranked attempt per student. Start any time in the start window; the full time runs from your start.</li>
          <li>Answers save on your phone and on our server as you go. If the internet drops, keep writing and they are sent when it's back.</li>
          <li>When your time ends, the test is submitted with the answers saved so far.</li>
          <li>Ranks: higher marks first, then fewer wrong answers, then less time taken.</li>
          <li>The rank list shows your first name and district. You can hide your name when you register.</li>
        </ul>
      </section>
    </div>
  );
}

function TopBar({ onBack, title, onShare }: { onBack: () => void; title: string; onShare?: () => void }) {
  return (
    <div className="ts-top">
      <button type="button" className="ts-back" onClick={onBack} aria-label="Back to all tests"><ArrowLeft size={18} /></button>
      <h1>{title}</h1>
      {onShare && <button type="button" className="ts-back" onClick={onShare} aria-label="Share this test"><Share2 size={17} /></button>}
    </div>
  );
}

function Submitted({ resultsAt, resultsIn }: { resultsAt: string; resultsIn: number }) {
  return (
    <div className="ts-state ts-state-good">
      <CheckCircle2 size={20} aria-hidden="true" />
      <div>
        <strong>Submitted</strong>
        <p>
          Your result, rank and the full review come at <b>{formatTime(resultsAt)}</b>
          {resultsIn > 0 ? <> (in {formatCountdown(resultsIn)})</> : null}. We'll send a notification.
        </p>
      </div>
    </div>
  );
}

function RegisterForm({ slug, onDone, onCancel }: { slug: string; onDone: () => void; onCancel: () => void }) {
  const [district, setDistrict] = useState('');
  const [medium, setMedium] = useState<'en' | 'te'>('en');
  const [showName, setShowName] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setBusy(true);
    setError('');
    try {
      await testSeriesApi.register(slug, { district: district.trim(), medium, show_on_leaderboard: showName });
      phCapture('test_series_registered', { slug, medium, show_name: showName, has_district: Boolean(district.trim()) });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not register. Please try again.');
      setBusy(false);
    }
  };

  return (
    <section className="ts-card ts-form ph-rise" aria-labelledby="ts-form-title">
      <h2 id="ts-form-title" className="ts-h2">Register for this test <span className="ts-te">· రిజిస్టర్</span></h2>
      <label className="ts-field">
        <span>Your district <small>(for your district rank; shown on the rank list)</small></span>
        <input
          value={district}
          onChange={e => setDistrict(e.target.value)}
          maxLength={60}
          placeholder="e.g. Guntur"
          autoComplete="address-level2"
          list="ts-districts"
        />
        <datalist id="ts-districts">
          {AP_DISTRICTS.map(d => <option key={d} value={d} />)}
        </datalist>
      </label>
      <fieldset className="ts-field">
        <legend>Explanations in</legend>
        <div className="ts-seg">
          <button type="button" data-active={medium === 'en' || undefined} aria-pressed={medium === 'en'} onClick={() => setMedium('en')}>English</button>
          <button type="button" data-active={medium === 'te' || undefined} aria-pressed={medium === 'te'} onClick={() => setMedium('te')}>తెలుగు</button>
        </div>
      </fieldset>
      <label className="ts-check">
        <input type="checkbox" checked={showName} onChange={e => setShowName(e.target.checked)} />
        <span>Show my first name on the rank list</span>
      </label>
      {error && <p className="ts-form-error" role="alert">{error}</p>}
      <div className="ts-form-actions">
        <button type="button" className="ts-btn ts-btn-ghost" onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className="ts-btn" onClick={() => void submit()} disabled={busy}>{busy ? 'Registering…' : 'Register'}</button>
      </div>
    </section>
  );
}
