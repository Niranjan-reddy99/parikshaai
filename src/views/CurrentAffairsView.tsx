import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Award, BookOpen, Check, ChevronDown, ChevronRight, Crown, Lightbulb, PenLine, Share2, CalendarDays, ChartColumn, CircleCheck, CircleX, Eye, EyeOff, Flag, Globe,
  HandCoins, IndianRupee, Landmark, Leaf, MapPin, Newspaper, Rocket, Scale, Shield, Target, Trophy,
} from 'lucide-react';
import { type View } from '../types';
import { API_BASE, apiFetch } from '../lib/api';
import { phCapture } from '../lib/posthog';
import { Confetti } from '../components/ui/Confetti';
import '../styles/play/current-affairs.css';

/* Daily current affairs: up to 10 exam-focused cards (English or Telugu) and a
   5-question quiz, published at 6 PM IST. Works without signing in. The owner
   (admin email) also sees days that are built but not yet published, and can
   hide a card. */

type Lang = 'en' | 'te';

interface CardText {
  headline: string;
  summary: string;
  facts: string[];
  key_fact: { label: string; value: string } | null;
  exam_angle: string;
  static_link?: string;
  mains_question?: string;
  /** Background so the news makes sense: what it is, why it matters, linked terms. */
  context?: { what?: string; why?: string; related?: { term: string; meaning: string }[] } | null;
  /** English only: the question-bank subject/topic this news connects to. */
  syllabus?: { subject: string; topic: string; pyqs?: number } | null;
}

interface CaItem {
  id: number;
  rank: number;
  category: string;
  tags: string[];
  en: CardText;
  te: CardText | null;
  hidden?: boolean;
  report_count?: number;
}

interface McqText {
  question: string;
  options: Record<'A' | 'B' | 'C' | 'D', string>;
  explanation: string;
}

interface CaMcq {
  rank: number;
  item_rank: number | null;
  answer: 'A' | 'B' | 'C' | 'D';
  en: McqText;
  te: McqText | null;
}

interface Edition {
  date: string | null;
  status?: string;
  items: CaItem[];
  mcqs: CaMcq[];
  dates: string[];
  next_at: string;
  preview?: boolean;
  stats?: Record<string, unknown>;
  error?: string | null;
}

const CATEGORY: Record<string, { en: string; te: string; icon: ReactNode; tone: string }> = {
  'andhra-pradesh': { en: 'Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్', icon: <MapPin size={14} />, tone: 'teal' },
  telangana: { en: 'Telangana', te: 'తెలంగాణ', icon: <MapPin size={14} />, tone: 'coral' },
  national: { en: 'National', te: 'జాతీయం', icon: <Flag size={14} />, tone: 'sky' },
  polity: { en: 'Polity & Governance', te: 'రాజ్యాంగం & పాలన', icon: <Scale size={14} />, tone: 'violet' },
  schemes: { en: 'Schemes', te: 'పథకాలు', icon: <HandCoins size={14} />, tone: 'green' },
  economy: { en: 'Economy & Banking', te: 'ఆర్థిక వ్యవస్థ', icon: <IndianRupee size={14} />, tone: 'amber' },
  international: { en: 'International', te: 'అంతర్జాతీయం', icon: <Globe size={14} />, tone: 'sky' },
  science: { en: 'Science & Tech', te: 'సైన్స్ & టెక్నాలజీ', icon: <Rocket size={14} />, tone: 'violet' },
  environment: { en: 'Environment', te: 'పర్యావరణం', icon: <Leaf size={14} />, tone: 'green' },
  defence: { en: 'Defence', te: 'రక్షణ', icon: <Shield size={14} />, tone: 'slate' },
  awards: { en: 'Awards & People', te: 'అవార్డులు & వ్యక్తులు', icon: <Award size={14} />, tone: 'amber' },
  sports: { en: 'Sports', te: 'క్రీడలు', icon: <Trophy size={14} />, tone: 'coral' },
  reports: { en: 'Reports & Indices', te: 'నివేదికలు & సూచీలు', icon: <ChartColumn size={14} />, tone: 'teal' },
  days: { en: 'Important Days', te: 'ముఖ్య దినోత్సవాలు', icon: <CalendarDays size={14} />, tone: 'violet' },
};
const FALLBACK_CATEGORY = { en: 'Current affairs', te: 'కరెంట్ అఫైర్స్', icon: <Landmark size={14} />, tone: 'slate' };

const TAGS = ['APPSC', 'TGPSC', 'UPSC', 'Police'] as const;

const UI = {
  en: {
    title: 'Current Affairs',
    updates: (n: number) => `${n} exam-focused update${n === 1 ? '' : 's'}`,
    updatesShort: (n: number) => `${n} update${n === 1 ? '' : 's'}`,
    quizPill: 'Quiz',
    share: 'Share',
    copied: 'Link copied',
    quizCount: (n: number) => `${n}-question quiz`,
    all: 'All',
    keyFact: 'Remember',
    examAngle: 'Exam angle',
    background: 'Background',
    understand: 'Understand the news',
    whatIs: 'What is it?',
    whyMatters: 'Why it matters',
    alsoKnow: 'Also know',
    syllabus: 'Syllabus',
    practisePyqs: (n?: number) => (n ? `Practise ${n} past questions` : 'Practise past questions'),
    mains: 'Mains practice',
    mainsSub: 'Group 1 / UPSC — write 150 words',
    report: 'Report an error',
    reportAsk: 'What is wrong?',
    reasons: ['Wrong fact', 'Outdated', 'Not exam-relevant'],
    reported: 'Thanks — we will check this card.',
    englishOnly: 'Telugu version not ready for this card — showing English.',
    quizTitle: 'Quick quiz',
    quizSub: 'Test yourself on today’s updates.',
    score: (s: number, t: number) => `You got ${s} of ${t} right`,
    retry: 'Try again',
    emptyTitle: 'Today’s current affairs arrive at 6 PM',
    emptySub: 'Every evening: up to 10 updates picked for APPSC, TGPSC and UPSC, checked against official sources, with a short quiz.',
    noneForTag: 'No updates for this exam today.',
    error: 'Couldn’t load current affairs. Please check your internet and try again.',
    tryAgain: 'Try again',
    today: 'Today',
    yesterday: 'Yesterday',
    inThisEdition: 'In this edition',
    howWeBuild: 'Picked for exam relevance using past APPSC, TGPSC and UPSC questions. Every fact is checked against official or two independent sources.',
    signIn: 'Sign in to practise',
  },
  te: {
    title: 'కరెంట్ అఫైర్స్',
    updates: (n: number) => `${n} పరీక్షా అంశాలు`,
    updatesShort: (n: number) => `${n} అంశాలు`,
    quizPill: 'క్విజ్',
    share: 'షేర్',
    copied: 'లింక్ కాపీ అయింది',
    quizCount: (n: number) => `${n} ప్రశ్నల క్విజ్`,
    all: 'అన్నీ',
    keyFact: 'గుర్తుంచుకోండి',
    examAngle: 'పరీక్ష కోణం',
    background: 'నేపథ్యం',
    understand: 'వార్తను అర్థం చేసుకోండి',
    whatIs: 'ఇది ఏమిటి?',
    whyMatters: 'ఎందుకు ముఖ్యం?',
    alsoKnow: 'ఇవి కూడా తెలుసుకోండి',
    syllabus: 'సిలబస్',
    practisePyqs: (n?: number) => (n ? `${n} గత ప్రశ్నలు ప్రాక్టీస్ చేయండి` : 'గత ప్రశ్నలు ప్రాక్టీస్ చేయండి'),
    mains: 'మెయిన్స్ ప్రాక్టీస్',
    mainsSub: 'Group 1 / UPSC — 150 పదాల్లో రాయండి',
    report: 'తప్పు ఉందా? తెలియజేయండి',
    reportAsk: 'ఏం తప్పు?',
    reasons: ['తప్పు సమాచారం', 'పాత సమాచారం', 'పరీక్షకు సంబంధం లేదు'],
    reported: 'ధన్యవాదాలు — ఈ కార్డును పరిశీలిస్తాం.',
    englishOnly: 'ఈ కార్డు తెలుగు అనువాదం సిద్ధంగా లేదు — ఇంగ్లీష్‌లో చూపిస్తున్నాం.',
    quizTitle: 'క్విక్ క్విజ్',
    quizSub: 'ఈరోజు అంశాలపై మిమ్మల్ని మీరు పరీక్షించుకోండి.',
    score: (s: number, t: number) => `${t}లో ${s} సరైనవి`,
    retry: 'మళ్ళీ ప్రయత్నించండి',
    emptyTitle: 'ఈరోజు కరెంట్ అఫైర్స్ సాయంత్రం 6 గంటలకు వస్తాయి',
    emptySub: 'ప్రతి సాయంత్రం: APPSC, TGPSC, UPSC కోసం ఎంపిక చేసిన 10 వరకు అంశాలు, అధికారిక వనరులతో సరిచూసి, చిన్న క్విజ్‌తో.',
    noneForTag: 'ఈ పరీక్షకు ఈరోజు అంశాలు లేవు.',
    error: 'కరెంట్ అఫైర్స్ లోడ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.',
    tryAgain: 'మళ్ళీ ప్రయత్నించండి',
    today: 'ఈరోజు',
    yesterday: 'నిన్న',
    inThisEdition: 'ఈ సంచికలో',
    howWeBuild: 'గత APPSC, TGPSC, UPSC ప్రశ్నల ఆధారంగా ఎంపిక. ప్రతి అంశాన్ని అధికారిక లేదా రెండు స్వతంత్ర వనరులతో సరిచూస్తాం.',
    signIn: 'ప్రాక్టీస్ కోసం సైన్ ఇన్',
  },
} as const;

const LANG_KEY = 'pg_ca_lang';
const DATE_KEY = 'pg_ca_date';
const CARD_KEY = 'pg_ca_card';

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'te' ? 'te' : 'en';
  } catch {
    return 'en';
  }
}

function initialDate(): string | null {
  const fromPath = window.location.pathname.match(/^\/current-affairs\/(\d{4}-\d{2}-\d{2})/);
  if (fromPath) return fromPath[1];
  try {
    const stored = sessionStorage.getItem(DATE_KEY);
    sessionStorage.removeItem(DATE_KEY);
    if (stored && /^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  } catch { /* storage blocked */ }
  return null;
}

/** The card a shared link points at (#ca-3), read once. */
function takeSharedCard(): string | null {
  let id: string | null = /^#ca-\d+$/.test(window.location.hash) ? window.location.hash.slice(1) : null;
  try {
    id = id ?? sessionStorage.getItem(CARD_KEY);
    sessionStorage.removeItem(CARD_KEY);
  } catch { /* storage blocked */ }
  return id && /^ca-\d+$/.test(id) ? id : null;
}

function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDate(iso: string, lang: Lang, style: 'long' | 'short' | 'chip'): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const locale = lang === 'te' ? 'te-IN' : 'en-IN';
  if (style === 'long') {
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d);
  }
  if (style === 'short') {
    return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
}

/** Renders **bold** markers as <strong>, everything else as plain text. */
function Rich({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

function plain(text: string) {
  return text.replace(/\*\*/g, '');
}

interface Props {
  setView?: (view: View) => void;
  signedIn: boolean;
  onSignIn?: () => void;
  /** Opens past questions on a syllabus topic (premium; free users see the plans). */
  onPractiseTopic?: (subject: string, topic: string) => void;
  isPremium?: boolean;
}

export function CurrentAffairsView({ setView, signedIn, onSignIn, onPractiseTopic, isPremium }: Props) {
  const [lang, setLang] = useState<Lang>(readLang);
  const [date, setDate] = useState<string | null>(initialDate);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [tag, setTag] = useState<string>('All');
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [reporting, setReporting] = useState<number | null>(null);
  const [reported, setReported] = useState<Record<number, boolean>>({});
  const [hiddenOverride, setHiddenOverride] = useState<Record<number, boolean>>({});
  const [celebrate, setCelebrate] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const t = UI[lang];

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setFailed(false);
    const params = new URLSearchParams();
    if (date) params.set('date', date);
    if (signedIn) params.set('preview', '1');
    apiFetch(`${API_BASE}/ca/edition?${params.toString()}`)
      .then(async res => {
        if (res.status === 404) return { date: null, items: [], mcqs: [], dates: [], next_at: '' } as Edition;
        if (!res.ok) throw new Error(String(res.status));
        return (await res.json()) as Edition;
      })
      .then(data => {
        if (cancelled) return;
        setEdition(data);
        setPicked({});
        setReporting(null);
        setHiddenOverride({});
        if (data.date) {
          phCapture('ca_viewed', { date: data.date, lang, cards: data.items.length, preview: Boolean(data.preview) });
        }
      })
      .catch(() => { if (!cancelled) setFailed(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, signedIn, reloadKey]);

  // Keep the address shareable: /current-affairs/2026-12-07
  useEffect(() => {
    if (!edition?.date) return;
    const path = `/current-affairs/${edition.date}`;
    if (window.location.pathname !== path) {
      window.history.replaceState(window.history.state, '', path);
    }
  }, [edition?.date]);

  // A shared link (/current-affairs/2026-12-07#ca-3) opens at that card.
  const [sharedCard, setSharedCard] = useState<string | null>(takeSharedCard);
  useEffect(() => {
    if (loading || !edition?.date || !sharedCard) return;
    const timer = window.setTimeout(() => {
      document.getElementById(sharedCard)?.scrollIntoView({ block: 'start' });
      setSharedCard(null);
      if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loading, edition?.date, sharedCard]);

  const changeLang = (next: Lang) => {
    if (next === lang) return;
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* storage blocked */ }
    phCapture('ca_language_changed', { lang: next });
  };

  const items = useMemo(() => {
    const all = edition?.items ?? [];
    return tag === 'All' ? all : all.filter(i => i.tags.includes(tag));
  }, [edition, tag]);

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of edition?.items ?? []) for (const x of i.tags) counts[x] = (counts[x] ?? 0) + 1;
    return counts;
  }, [edition]);

  const mcqs = edition?.mcqs ?? [];
  const answered = Object.keys(picked).length;
  const correct = mcqs.filter(m => picked[m.rank] === m.answer).length;
  const quizDone = mcqs.length > 0 && answered === mcqs.length;

  const pick = (m: CaMcq, option: string) => {
    if (picked[m.rank]) return;
    const next = { ...picked, [m.rank]: option };
    setPicked(next);
    phCapture('ca_quiz_answered', { date: edition?.date, rank: m.rank, correct: option === m.answer });
    if (Object.keys(next).length === mcqs.length) {
      const score = mcqs.filter(q => next[q.rank] === q.answer).length;
      phCapture('ca_quiz_completed', { date: edition?.date, score, total: mcqs.length });
      if (score >= Math.ceil(mcqs.length * 0.8)) setCelebrate(true);
    }
  };

  const report = async (item: CaItem, reason: string) => {
    setReported(r => ({ ...r, [item.id]: true }));
    setReporting(null);
    phCapture('ca_card_reported', { date: edition?.date, rank: item.rank, reason });
    try {
      await apiFetch(`${API_BASE}/ca/items/${item.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
    } catch { /* the thank-you stays; a lost report is not worth an error */ }
  };

  const toggleHidden = async (item: CaItem) => {
    const hidden = !(hiddenOverride[item.id] ?? item.hidden);
    setHiddenOverride(h => ({ ...h, [item.id]: hidden }));
    try {
      const res = await apiFetch(`${API_BASE}/ca/items/${item.id}/hidden`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hidden }),
      });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setHiddenOverride(h => ({ ...h, [item.id]: !hidden }));
    }
  };

  const share = async (item: CaItem, body: CardText) => {
    const url = `${window.location.origin}/current-affairs/${edition?.date ?? ''}#ca-${item.rank}`;
    const kf = body.key_fact ? ` — ${body.key_fact.label}: ${body.key_fact.value}` : '';
    const text = `${plain(body.headline)}${kf}`;
    phCapture('ca_card_shared', { date: edition?.date, rank: item.rank, lang });
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: plain(body.headline), text, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(item.id);
      window.setTimeout(() => setCopied(c => (c === item.id ? null : c)), 2200);
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
    }
  };

  const jump = (id: string) => {
    if (id.startsWith('ca-') && id !== 'ca-quiz') setTag('All');
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };

  const today = istToday();
  const chipLabel = (d: string) => (d === today ? t.today : d === shiftDay(today, -1) ? t.yesterday : formatDate(d, lang, 'chip'));
  const isToday = edition?.date === today;
  const hasItems = Boolean(edition?.date && edition.items.length);

  const header = (
    <header className="ca-top">
      {setView && signedIn ? (
        <button type="button" className="ca-back" aria-label="Back" onClick={() => setView('home')}>
          <ArrowLeft size={18} />
        </button>
      ) : null}
      <div className="ca-title">
        <span className="ca-title-icon" aria-hidden><Newspaper size={20} /></span>
        <div>
          <h1>{t.title}</h1>
          {edition?.date ? (
            <p>
              {isToday ? <span className="ca-live-dot" aria-hidden /> : null}
              <span className="ca-date-long">{formatDate(edition.date, lang, 'long')}</span>
              <span className="ca-date-short">{formatDate(edition.date, lang, 'short')}</span>
              {edition.items.length ? <span className="ca-title-count">· {t.updatesShort(edition.items.length)}</span> : null}
            </p>
          ) : null}
        </div>
      </div>
      <div className="ca-lang" role="group" aria-label="Language">
        <button type="button" aria-pressed={lang === 'en'} onClick={() => changeLang('en')}>EN</button>
        <button type="button" aria-pressed={lang === 'te'} onClick={() => changeLang('te')} lang="te">తెలుగు</button>
      </div>
    </header>
  );

  return (
    <div className="ca" data-lang={lang} lang={lang === 'te' ? 'te' : 'en'}>
      {celebrate && <Confetti onDone={() => setCelebrate(false)} particleCount={110} />}
      {header}

      {edition?.preview ? (
        <div className="ca-preview">
          <strong>Preview</strong> — only admins see this.
          {edition.status !== 'published' ? ' Not published yet.' : ''}
          {edition.stats && typeof edition.stats === 'object' ? (
            <span className="ca-preview-stats">
              {['candidates', 'shortlisted', 'written', 'cards', 'context_cards', 'telugu_cards', 'mcqs']
                .filter(k => edition.stats?.[k] !== undefined)
                .map(k => `${k.replace('_', ' ')}: ${String(edition.stats?.[k])}`)
                .join(' · ')}
            </span>
          ) : null}
        </div>
      ) : null}

      {edition && edition.dates.length > 1 ? (
        <nav className="ca-dates" aria-label="Choose a day">
          {edition.dates.map(d => (
            <button
              key={d}
              type="button"
              className="ca-date"
              aria-current={d === edition.date ? 'date' : undefined}
              onClick={() => { setDate(d); setTag('All'); phCapture('ca_date_changed', { date: d }); }}
            >
              {chipLabel(d)}
            </button>
          ))}
        </nav>
      ) : null}

      {loading ? (
        <div className="ca-grid">
          <div className="ca-list">
            {[0, 1, 2].map(i => <div key={i} className="ca-card ca-skeleton" aria-hidden />)}
          </div>
        </div>
      ) : failed ? (
        <div className="ca-empty">
          <p>{t.error}</p>
          <button type="button" className="ca-btn" onClick={() => setReloadKey(k => k + 1)}>{t.tryAgain}</button>
        </div>
      ) : !hasItems ? (
        <div className="ca-empty">
          <span className="ca-empty-icon" aria-hidden><Newspaper size={26} /></span>
          <h2>{t.emptyTitle}</h2>
          <p>{t.emptySub}</p>
        </div>
      ) : (
        <div className="ca-grid">
          <div className="ca-main">
            <div className="ca-toolbar">
            <div className="ca-tags" role="group" aria-label="Filter by exam">
              {['All', ...TAGS].map(x => {
                const count = x === 'All' ? edition!.items.length : tagCounts[x] ?? 0;
                if (x !== 'All' && !count) return null;
                return (
                  <button
                    key={x}
                    type="button"
                    className="ca-tag-filter"
                    aria-pressed={tag === x}
                    onClick={() => { setTag(x); phCapture('ca_tag_filtered', { tag: x }); }}
                  >
                    {x === 'All' ? t.all : x} <span>{count}</span>
                  </button>
                );
              })}
            </div>
              {mcqs.length ? (
                <button
                  type="button"
                  className="ca-quiz-pill"
                  aria-label={t.quizCount(mcqs.length)}
                  onClick={() => jump('ca-quiz')}
                >
                  <Target size={14} aria-hidden />{t.quizPill}<span>{answered}/{mcqs.length}</span>
                </button>
              ) : null}
            </div>

            <div className="ca-list">
              {items.length === 0 ? <p className="ca-none">{t.noneForTag}</p> : null}
              {items.map((item, index) => {
                const body = (lang === 'te' && item.te) || item.en;
                const englishFallback = lang === 'te' && !item.te;
                const cardUi = englishFallback ? UI.en : t;
                const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
                const hidden = hiddenOverride[item.id] ?? item.hidden;
                return (
                  <article
                    key={item.id}
                    id={`ca-${item.rank}`}
                    className="ca-card ph-rise"
                    data-tone={cat.tone}
                    data-hidden={hidden ? '' : undefined}
                    style={{ animationDelay: `${Math.min(index, 6) * 50}ms` }}
                  >
                    <div className="ca-card-head">
                      <span className="ca-rank">{item.rank}</span>
                      <span className="ca-cat">{cat.icon}{cat[lang]}</span>
                      <span className="ca-card-tags">
                        {item.tags.map(x => <span key={x} className="ca-chip" data-tag={x}>{x}</span>)}
                      </span>
                    </div>

                    <h2 className="ca-headline">{plain(body.headline)}</h2>
                    <p className="ca-lede">{plain(body.summary)}</p>

                    {body.key_fact ? (
                      <div className="ca-keyfact">
                        <span>{cardUi.keyFact} · {body.key_fact.label}</span>
                        <strong>{body.key_fact.value}</strong>
                      </div>
                    ) : null}

                    <ul className="ca-facts">
                      {body.facts.map((f, i) => <li key={i}><Rich text={f} /></li>)}
                    </ul>

                    {body.context && (body.context.what || body.context.why || body.context.related?.length) ? (
                      <section className="ca-context" aria-label={cardUi.understand}>
                        <h3 className="ca-context-title"><Lightbulb size={15} aria-hidden />{cardUi.understand}</h3>
                        {body.context.what ? (
                          <div className="ca-context-row">
                            <span className="ca-context-label">{cardUi.whatIs}</span>
                            <p>{plain(body.context.what)}</p>
                          </div>
                        ) : null}
                        {body.context.why ? (
                          <div className="ca-context-row">
                            <span className="ca-context-label">{cardUi.whyMatters}</span>
                            <p>{plain(body.context.why)}</p>
                          </div>
                        ) : null}
                        {body.context.related?.length ? (
                          <div className="ca-context-row">
                            <span className="ca-context-label">{cardUi.alsoKnow}</span>
                            <ul className="ca-related">
                              {body.context.related.map(r => (
                                <li key={r.term}><b>{plain(r.term)}</b><span>{plain(r.meaning)}</span></li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </section>
                    ) : null}

                    {body.exam_angle ? (
                      <div className="ca-angle">
                        <span className="ca-angle-label"><Target size={14} />{cardUi.examAngle}</span>
                        <p>{plain(body.exam_angle)}</p>
                      </div>
                    ) : null}

                    {body.static_link ? (
                      <p className="ca-static"><BookOpen size={14} /><span><b>{cardUi.background}:</b> {plain(body.static_link)}</span></p>
                    ) : null}

                    {body.mains_question ? (
                      <details
                        className="ca-mains"
                        onToggle={e => {
                          if ((e.currentTarget as HTMLDetailsElement).open) phCapture('ca_mains_opened', { date: edition?.date, rank: item.rank });
                        }}
                      >
                        <summary>
                          <PenLine size={14} aria-hidden />
                          <span className="ca-mains-label">{cardUi.mains}<em>{cardUi.mainsSub}</em></span>
                          <ChevronDown size={16} className="ca-mains-chev" aria-hidden />
                        </summary>
                        <p>{plain(body.mains_question)}</p>
                      </details>
                    ) : null}

                    {item.en.syllabus ? (
                      <div className="ca-syllabus">
                        <span className="ca-syllabus-path">
                          <b>{cardUi.syllabus}</b>
                          {item.en.syllabus.subject}<ChevronRight size={13} aria-hidden />{item.en.syllabus.topic}
                        </span>
                        {(item.en.syllabus.pyqs ?? 0) > 0 && (onPractiseTopic || onSignIn) ? (
                          <button
                            type="button"
                            className="ca-practise"
                            onClick={() => {
                              const syl = item.en.syllabus!;
                              phCapture('ca_practise_topic', { subject: syl.subject, topic: syl.topic, signed_in: signedIn });
                              if (!signedIn || !onPractiseTopic) onSignIn?.();
                              else onPractiseTopic(syl.subject, syl.topic);
                            }}
                          >
                            {cardUi.practisePyqs(item.en.syllabus.pyqs)}
                            {signedIn && !isPremium ? <span className="ca-pro"><Crown size={11} />PRO</span> : <ChevronRight size={15} aria-hidden />}
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    {englishFallback ? <p className="ca-note">{UI.te.englishOnly}</p> : null}

                    <div className="ca-card-foot">
                      {reported[item.id] ? (
                        <span className="ca-thanks">{t.reported}</span>
                      ) : reporting === item.id ? (
                        <div className="ca-report">
                          <span>{t.reportAsk}</span>
                          {t.reasons.map((reason, i) => (
                            <button key={reason} type="button" onClick={() => report(item, UI.en.reasons[i])}>{reason}</button>
                          ))}
                        </div>
                      ) : (
                        <>
                          <button type="button" className="ca-share" onClick={() => share(item, body)}>
                            {copied === item.id ? <><Check size={15} />{t.copied}</> : <><Share2 size={15} />{t.share}</>}
                          </button>
                          <button type="button" className="ca-link" onClick={() => setReporting(item.id)}>
                            <Flag size={13} />{t.report}
                          </button>
                        </>
                      )}
                      {edition?.preview ? (
                        <button type="button" className="ca-admin" onClick={() => toggleHidden(item)}>
                          {hidden ? <><Eye size={13} />Show card</> : <><EyeOff size={13} />Hide card</>}
                          {item.report_count ? ` · ${item.report_count} report${item.report_count === 1 ? '' : 's'}` : ''}
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>

            {mcqs.length ? (
              <section className="ca-quiz" id="ca-quiz" aria-labelledby="ca-quiz-title">
                <div className="ca-quiz-head">
                  <div>
                    <h2 id="ca-quiz-title">{t.quizTitle}</h2>
                    <p>{t.quizSub}</p>
                  </div>
                  <span className="ca-quiz-progress">{answered}/{mcqs.length}</span>
                </div>
                {mcqs.map(m => {
                  const q = (lang === 'te' && m.te) || m.en;
                  const choice = picked[m.rank];
                  return (
                    <div key={m.rank} className="ca-q">
                      <p className="ca-q-text"><span>{m.rank}.</span>{plain(q.question)}</p>
                      <div className="ca-options">
                        {(['A', 'B', 'C', 'D'] as const).map(key => {
                          const state = !choice ? undefined : key === m.answer ? 'right' : key === choice ? 'wrong' : 'dim';
                          return (
                            <button
                              key={key}
                              type="button"
                              className="ca-option"
                              data-state={state}
                              disabled={Boolean(choice)}
                              onClick={() => pick(m, key)}
                            >
                              <span className="ca-option-key">{key}</span>
                              <span>{plain(q.options[key])}</span>
                              {state === 'right' ? <CircleCheck size={18} /> : state === 'wrong' ? <CircleX size={18} /> : null}
                            </button>
                          );
                        })}
                      </div>
                      {choice && q.explanation ? <p className="ca-explain">{plain(q.explanation)}</p> : null}
                    </div>
                  );
                })}
                {quizDone ? (
                  <div className="ca-score">
                    <strong>{t.score(correct, mcqs.length)}</strong>
                    <div className="ca-score-actions">
                      <button type="button" className="ca-btn ca-btn-ghost" onClick={() => setPicked({})}>{t.retry}</button>
                      {!signedIn && onSignIn ? <button type="button" className="ca-btn" onClick={onSignIn}>{t.signIn}</button> : null}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>

          <aside className="ca-side">
            <div className="ca-side-card">
              <h3>{t.inThisEdition}</h3>
              <ol>
                {edition!.items.map(item => {
                  const body = (lang === 'te' && item.te) || item.en;
                  const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
                  return (
                    <li key={item.id} data-tone={cat.tone}>
                      <button type="button" onClick={() => jump(`ca-${item.rank}`)}>{plain(body.headline)}</button>
                    </li>
                  );
                })}
              </ol>
            </div>
            <p className="ca-method">{t.howWeBuild}</p>
          </aside>
        </div>
      )}
    </div>
  );
}

export default CurrentAffairsView;
