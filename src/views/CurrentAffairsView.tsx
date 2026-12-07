import { Fragment, useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowLeft, ArrowRight, Award, BookOpen, CalendarDays, ChartColumn, Check, ChevronRight, CircleCheck, CircleQuestionMark, CircleX,
  Clock, Crown, Eye, EyeOff, Flag, Globe, HandCoins, IndianRupee, Landmark, Leaf, Lightbulb, MapPin, Newspaper, PenLine,
  Rocket, RotateCcw, Scale, Share2, Shield, Sparkles, Target, TrendingUp, Trophy, type LucideIcon,
} from 'lucide-react';
import { type View } from '../types';
import { API_BASE, apiFetch } from '../lib/api';
import { phCapture } from '../lib/posthog';
import { Confetti } from '../components/ui/Confetti';
import '../styles/play/ca-brief.css';

/* Daily current affairs as a "daily briefing": a hero with reading progress,
   a swipeable story rail (phone) or a sticky contents list (laptop), story
   cards with Key facts / Explained / For the exam tabs, and a one-question-
   at-a-time quiz. Published at 6 PM IST; works without signing in. The owner
   (admin email) also sees unpublished days and can hide a card. */

type Lang = 'en' | 'te';
type Tab = 'facts' | 'explain' | 'exam';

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

const CATEGORY: Record<string, { en: string; te: string; Icon: LucideIcon; tone: string }> = {
  'andhra-pradesh': { en: 'Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్', Icon: MapPin, tone: 'teal' },
  telangana: { en: 'Telangana', te: 'తెలంగాణ', Icon: MapPin, tone: 'coral' },
  national: { en: 'National', te: 'జాతీయం', Icon: Flag, tone: 'sky' },
  polity: { en: 'Polity & Governance', te: 'రాజ్యాంగం & పాలన', Icon: Scale, tone: 'violet' },
  schemes: { en: 'Schemes', te: 'పథకాలు', Icon: HandCoins, tone: 'green' },
  economy: { en: 'Economy & Banking', te: 'ఆర్థిక వ్యవస్థ', Icon: IndianRupee, tone: 'amber' },
  international: { en: 'International', te: 'అంతర్జాతీయం', Icon: Globe, tone: 'sky' },
  science: { en: 'Science & Tech', te: 'సైన్స్ & టెక్నాలజీ', Icon: Rocket, tone: 'violet' },
  environment: { en: 'Environment', te: 'పర్యావరణం', Icon: Leaf, tone: 'green' },
  defence: { en: 'Defence', te: 'రక్షణ', Icon: Shield, tone: 'slate' },
  awards: { en: 'Awards & People', te: 'అవార్డులు & వ్యక్తులు', Icon: Award, tone: 'amber' },
  sports: { en: 'Sports', te: 'క్రీడలు', Icon: Trophy, tone: 'coral' },
  reports: { en: 'Reports & Indices', te: 'నివేదికలు & సూచీలు', Icon: ChartColumn, tone: 'teal' },
  days: { en: 'Important Days', te: 'ముఖ్య దినోత్సవాలు', Icon: CalendarDays, tone: 'violet' },
};
const FALLBACK_CATEGORY = { en: 'Current affairs', te: 'కరెంట్ అఫైర్స్', Icon: Landmark, tone: 'slate' };

const TAGS = ['APPSC', 'TGPSC', 'UPSC', 'Police'] as const;

const UI = {
  en: {
    title: 'Current Affairs',
    kicker: 'Daily briefing',
    stories: (n: number) => `${n} ${n === 1 ? 'story' : 'stories'}`,
    minRead: (n: number) => `${n} min read`,
    questions: (n: number) => `${n}-question quiz`,
    progress: (r: number, t: number) => `${r} of ${t} read`,
    allRead: 'All read — now test yourself',
    yourProgress: 'Your progress',
    inThisEdition: 'In this edition',
    share: 'Share',
    copied: 'Link copied',
    all: 'All',
    keyFact: 'Remember',
    tabFacts: 'Key facts',
    tabExplain: 'Explained',
    tabExam: 'For the exam',
    examAngle: 'What the exam can ask',
    background: 'Background',
    whatIs: 'What is it?',
    whyMatters: 'Why it matters',
    alsoKnow: 'Also know',
    syllabus: 'Syllabus',
    practisePyqs: (n?: number) => (n ? `Practise ${n} past questions` : 'Practise past questions'),
    mains: 'Mains practice',
    mainsSub: 'Group 1 / UPSC · write 150 words',
    markRead: 'Mark as read',
    read: 'Read',
    report: 'Report an error',
    reportAsk: 'What is wrong?',
    reasons: ['Wrong fact', 'Outdated', 'Not exam-relevant'],
    reported: 'Thanks — we will check this card.',
    englishOnly: 'Telugu version not ready for this card — showing English.',
    quizTitle: 'Quick quiz',
    quizSub: 'Test yourself on today’s stories.',
    quizTile: 'Quiz',
    questionOf: (i: number, n: number) => `Question ${i} of ${n}`,
    next: 'Next question',
    seeScore: 'See my score',
    score: (s: number, t: number) => `You got ${s} of ${t} right`,
    scoreGood: 'Brilliant! You are exam-ready on today’s news.',
    scoreOk: 'Good effort — revise the stories you missed.',
    retry: 'Try again',
    emptyTitle: 'Today’s current affairs arrive at 6 PM',
    emptySub: 'Every evening: up to 10 updates picked for APPSC, TGPSC and UPSC, checked against official sources, with a short quiz.',
    noneForTag: 'No stories for this exam today.',
    error: 'Couldn’t load current affairs. Please check your internet and try again.',
    tryAgain: 'Try again',
    today: 'Today',
    yesterday: 'Yesterday',
    howWeBuild: 'Picked for exam relevance using past APPSC, TGPSC and UPSC questions. Every fact is checked against official or two independent sources.',
    signIn: 'Sign in to practise',
  },
  te: {
    title: 'కరెంట్ అఫైర్స్',
    kicker: 'రోజువారీ బ్రీఫింగ్',
    stories: (n: number) => `${n} అంశాలు`,
    minRead: (n: number) => `${n} నిమిషాలు`,
    questions: (n: number) => `${n} ప్రశ్నల క్విజ్`,
    progress: (r: number, t: number) => `${t}లో ${r} చదివారు`,
    allRead: 'అన్నీ చదివారు — ఇప్పుడు పరీక్షించుకోండి',
    yourProgress: 'మీ ప్రగతి',
    inThisEdition: 'ఈ సంచికలో',
    share: 'షేర్',
    copied: 'లింక్ కాపీ అయింది',
    all: 'అన్నీ',
    keyFact: 'గుర్తుంచుకోండి',
    tabFacts: 'ముఖ్యాంశాలు',
    tabExplain: 'వివరణ',
    tabExam: 'పరీక్ష కోసం',
    examAngle: 'పరీక్షలో ఏం అడగొచ్చు',
    background: 'నేపథ్యం',
    whatIs: 'ఇది ఏమిటి?',
    whyMatters: 'ఎందుకు ముఖ్యం?',
    alsoKnow: 'ఇవి కూడా తెలుసుకోండి',
    syllabus: 'సిలబస్',
    practisePyqs: (n?: number) => (n ? `${n} గత ప్రశ్నలు ప్రాక్టీస్ చేయండి` : 'గత ప్రశ్నలు ప్రాక్టీస్ చేయండి'),
    mains: 'మెయిన్స్ ప్రాక్టీస్',
    mainsSub: 'Group 1 / UPSC · 150 పదాల్లో రాయండి',
    markRead: 'చదివాను',
    read: 'చదివారు',
    report: 'తప్పు ఉందా? తెలియజేయండి',
    reportAsk: 'ఏం తప్పు?',
    reasons: ['తప్పు సమాచారం', 'పాత సమాచారం', 'పరీక్షకు సంబంధం లేదు'],
    reported: 'ధన్యవాదాలు — ఈ కార్డును పరిశీలిస్తాం.',
    englishOnly: 'ఈ కార్డు తెలుగు అనువాదం సిద్ధంగా లేదు — ఇంగ్లీష్‌లో చూపిస్తున్నాం.',
    quizTitle: 'క్విక్ క్విజ్',
    quizSub: 'ఈరోజు అంశాలపై మిమ్మల్ని మీరు పరీక్షించుకోండి.',
    quizTile: 'క్విజ్',
    questionOf: (i: number, n: number) => `ప్రశ్న ${i}/${n}`,
    next: 'తర్వాతి ప్రశ్న',
    seeScore: 'నా స్కోరు చూడండి',
    score: (s: number, t: number) => `${t}లో ${s} సరైనవి`,
    scoreGood: 'అద్భుతం! ఈరోజు వార్తలపై మీరు సిద్ధం.',
    scoreOk: 'మంచి ప్రయత్నం — తప్పిన అంశాలను మళ్ళీ చదవండి.',
    retry: 'మళ్ళీ ప్రయత్నించండి',
    emptyTitle: 'ఈరోజు కరెంట్ అఫైర్స్ సాయంత్రం 6 గంటలకు వస్తాయి',
    emptySub: 'ప్రతి సాయంత్రం: APPSC, TGPSC, UPSC కోసం ఎంపిక చేసిన 10 వరకు అంశాలు, అధికారిక వనరులతో సరిచూసి, చిన్న క్విజ్‌తో.',
    noneForTag: 'ఈ పరీక్షకు ఈరోజు అంశాలు లేవు.',
    error: 'కరెంట్ అఫైర్స్ లోడ్ కాలేదు. ఇంటర్నెట్ చూసి మళ్ళీ ప్రయత్నించండి.',
    tryAgain: 'మళ్ళీ ప్రయత్నించండి',
    today: 'ఈరోజు',
    yesterday: 'నిన్న',
    howWeBuild: 'గత APPSC, TGPSC, UPSC ప్రశ్నల ఆధారంగా ఎంపిక. ప్రతి అంశాన్ని అధికారిక లేదా రెండు స్వతంత్ర వనరులతో సరిచూస్తాం.',
    signIn: 'ప్రాక్టీస్ కోసం సైన్ ఇన్',
  },
} as const;

const LANG_KEY = 'pg_ca_lang';
const DATE_KEY = 'pg_ca_date';
const CARD_KEY = 'pg_ca_card';
const readKey = (date: string) => `pg_ca_read_${date}`;

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === 'te' ? 'te' : 'en';
  } catch {
    return 'en';
  }
}

function loadRead(date: string): number[] {
  try {
    const value = JSON.parse(localStorage.getItem(readKey(date)) || '[]');
    return Array.isArray(value) ? value.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

function saveRead(date: string, ids: number[]) {
  try { localStorage.setItem(readKey(date), JSON.stringify(ids)); } catch { /* storage blocked */ }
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
    return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(d);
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

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function hasContext(body: CardText) {
  return Boolean(body.context && (body.context.what || body.context.why || body.context.related?.length));
}

function ScoreRing({ score, total }: { score: number; total: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const share = total ? score / total : 0;
  return (
    <svg className="cb-ring" viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r={r} className="cb-ring-track" />
      <circle
        cx="60" cy="60" r={r}
        className="cb-ring-fill"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - share)}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="58" textAnchor="middle" className="cb-ring-num">{score}/{total}</text>
      <text x="60" y="78" textAnchor="middle" className="cb-ring-pct">{Math.round(share * 100)}%</text>
    </svg>
  );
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
  const [tabs, setTabs] = useState<Record<number, Tab>>({});
  const [readIds, setReadIds] = useState<number[]>([]);
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [qIndex, setQIndex] = useState(0);
  const [showScore, setShowScore] = useState(false);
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
        setQIndex(0);
        setShowScore(false);
        setTabs({});
        setReporting(null);
        setHiddenOverride({});
        setReadIds(data.date ? loadRead(data.date) : []);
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

  const allItems = edition?.items ?? [];
  const items = useMemo(() => (tag === 'All' ? allItems : allItems.filter(i => i.tags.includes(tag))), [allItems, tag]);

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of allItems) for (const x of i.tags) counts[x] = (counts[x] ?? 0) + 1;
    return counts;
  }, [allItems]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const readCount = allItems.filter(i => readSet.has(i.id)).length;
  const allRead = allItems.length > 0 && readCount === allItems.length;

  const mcqs = edition?.mcqs ?? [];
  const correct = mcqs.filter(m => picked[m.rank] === m.answer).length;

  const toggleRead = (item: CaItem) => {
    if (!edition?.date) return;
    const isRead = readSet.has(item.id);
    const next = isRead ? readIds.filter(id => id !== item.id) : [...readIds, item.id];
    setReadIds(next);
    saveRead(edition.date, next);
    if (!isRead) {
      phCapture('ca_story_read', { date: edition.date, rank: item.rank, lang });
      const nowAll = allItems.every(i => i.id === item.id || readSet.has(i.id));
      if (nowAll) {
        setCelebrate(true);
        phCapture('ca_all_read', { date: edition.date, cards: allItems.length });
      }
    }
  };

  const pick = (m: CaMcq, option: string) => {
    if (picked[m.rank]) return;
    const next = { ...picked, [m.rank]: option };
    setPicked(next);
    phCapture('ca_quiz_answered', { date: edition?.date, rank: m.rank, correct: option === m.answer });
    if (Object.keys(next).length === mcqs.length) {
      const score = mcqs.filter(q => next[q.rank] === q.answer).length;
      phCapture('ca_quiz_completed', { date: edition?.date, score, total: mcqs.length });
    }
  };

  const nextQuestion = () => {
    if (qIndex + 1 < mcqs.length) {
      setQIndex(qIndex + 1);
      return;
    }
    setShowScore(true);
    if (correct >= Math.ceil(mcqs.length * 0.8)) setCelebrate(true);
  };

  const retryQuiz = () => {
    setPicked({});
    setQIndex(0);
    setShowScore(false);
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

  const setTab = (item: CaItem, tab: Tab) => {
    setTabs(prev => ({ ...prev, [item.id]: tab }));
    phCapture('ca_tab_opened', { date: edition?.date, rank: item.rank, tab });
  };

  const today = istToday();
  const chipLabel = (d: string) => (d === today ? t.today : d === shiftDay(today, -1) ? t.yesterday : formatDate(d, lang, 'chip'));
  const isToday = edition?.date === today;
  const hasItems = Boolean(edition?.date && edition.items.length);
  const minutes = Math.max(2, Math.round(allItems.length * 0.7));

  /* ── Hero ───────────────────────────────────────────────────────────── */
  const hero = (
    <header className="cb-hero">
      <span className="cb-hero-glow" aria-hidden />
      <div className="cb-hero-top">
        {setView && signedIn ? (
          <button type="button" className="cb-glass-btn" aria-label="Back" onClick={() => setView('home')}>
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <span className="cb-kicker">
          {isToday ? <span className="cb-live" aria-hidden /> : <Newspaper size={13} aria-hidden />}
          {t.kicker}
        </span>
        <div className="cb-lang" role="group" aria-label="Language">
          <button type="button" aria-pressed={lang === 'en'} onClick={() => changeLang('en')}>EN</button>
          <button type="button" aria-pressed={lang === 'te'} onClick={() => changeLang('te')} lang="te">తెలుగు</button>
        </div>
      </div>

      <h1 className="cb-title">{t.title}</h1>
      {edition?.date ? (
        <p className="cb-date">
          <span className="cb-date-long">{formatDate(edition.date, lang, 'long')}</span>
          <span className="cb-date-short">{formatDate(edition.date, lang, 'short')}</span>
        </p>
      ) : null}

      {hasItems ? (
        <>
          <div className="cb-meta">
            <span><Newspaper size={14} aria-hidden />{t.stories(allItems.length)}</span>
            <span><Clock size={14} aria-hidden />{t.minRead(minutes)}</span>
            {mcqs.length ? (
              <button type="button" onClick={() => jump('ca-quiz')}><Target size={14} aria-hidden />{t.questions(mcqs.length)}</button>
            ) : null}
          </div>

          <div className="cb-progress">
            <div className="cb-progress-label">
              <span>{t.yourProgress}</span>
              <b>{allRead ? t.allRead : t.progress(readCount, allItems.length)}</b>
            </div>
            <div className="cb-segments" role="progressbar" aria-valuemin={0} aria-valuemax={allItems.length} aria-valuenow={readCount}>
              {allItems.map(item => {
                const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
                return <span key={item.id} data-tone={cat.tone} data-done={readSet.has(item.id) ? '' : undefined} />;
              })}
            </div>
          </div>
        </>
      ) : null}

      {edition && edition.dates.length > 1 ? (
        <nav className="cb-days" aria-label="Choose a day">
          {edition.dates.map(d => (
            <button
              key={d}
              type="button"
              aria-current={d === edition.date ? 'date' : undefined}
              onClick={() => { setDate(d); setTag('All'); phCapture('ca_date_changed', { date: d }); }}
            >
              {chipLabel(d)}
            </button>
          ))}
        </nav>
      ) : null}
    </header>
  );

  /* ── One story ──────────────────────────────────────────────────────── */
  const renderStory = (item: CaItem, index: number) => {
    const body = (lang === 'te' && item.te) || item.en;
    const englishFallback = lang === 'te' && !item.te;
    const cardUi = englishFallback ? UI.en : t;
    const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
    const hidden = hiddenOverride[item.id] ?? item.hidden;
    const isRead = readSet.has(item.id);
    const withContext = hasContext(body);
    const syllabus = item.en.syllabus;
    const withExam = Boolean(body.exam_angle || body.static_link || body.mains_question || syllabus);
    const available: Tab[] = ['facts', ...(withContext ? ['explain' as Tab] : []), ...(withExam ? ['exam' as Tab] : [])];
    const tab = available.includes(tabs[item.id]) ? tabs[item.id] : 'facts';
    const tabLabel: Record<Tab, string> = { facts: cardUi.tabFacts, explain: cardUi.tabExplain, exam: cardUi.tabExam };
    const TabIcon: Record<Tab, LucideIcon> = { facts: Sparkles, explain: Lightbulb, exam: Target };

    return (
      <article
        key={item.id}
        id={`ca-${item.rank}`}
        className="cb-story ph-rise"
        data-tone={cat.tone}
        data-hidden={hidden ? '' : undefined}
        data-read={isRead ? '' : undefined}
        style={{ '--i': Math.min(index, 6) } as CSSProperties}
      >
        <div className="cb-story-head">
          <span className="cb-num" aria-hidden>{pad(item.rank)}</span>
          <span className="cb-cat-icon" aria-hidden><cat.Icon size={18} /></span>
          <span className="cb-cat">
            <b>{cat[lang]}</b>
            <span className="cb-exams">{item.tags.join(' · ')}</span>
          </span>
          {isRead ? <span className="cb-read-badge"><Check size={13} />{cardUi.read}</span> : null}
        </div>

        <div className="cb-story-body">
          <h2 className="cb-headline">{plain(body.headline)}</h2>
          <p className="cb-lede">{plain(body.summary)}</p>

          {body.key_fact ? (
            <div className="cb-stat">
              <span className="cb-stat-icon" aria-hidden><Lightbulb size={18} /></span>
              <span className="cb-stat-text">
                <small>{cardUi.keyFact} · {body.key_fact.label}</small>
                <strong>{body.key_fact.value}</strong>
              </span>
            </div>
          ) : null}

          {available.length > 1 ? (
            <div className="cb-tabs" role="tablist" aria-label={plain(body.headline)}>
              {available.map(x => {
                const Icon = TabIcon[x];
                return (
                  <button
                    key={x}
                    type="button"
                    role="tab"
                    aria-selected={tab === x}
                    onClick={() => setTab(item, x)}
                  >
                    <Icon size={14} aria-hidden />{tabLabel[x]}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="cb-panel" role="tabpanel">
            {tab === 'facts' ? (
              <ol className="cb-facts">
                {body.facts.map((f, i) => <li key={i}><span className="cb-fact-n">{i + 1}</span><span><Rich text={f} /></span></li>)}
              </ol>
            ) : null}

            {tab === 'explain' && body.context ? (
              <div className="cb-explain">
                {body.context.what ? (
                  <div className="cb-explain-block">
                    <h3><CircleQuestionMark size={16} aria-hidden />{cardUi.whatIs}</h3>
                    <p>{plain(body.context.what)}</p>
                  </div>
                ) : null}
                {body.context.why ? (
                  <div className="cb-explain-block">
                    <h3><TrendingUp size={16} aria-hidden />{cardUi.whyMatters}</h3>
                    <p>{plain(body.context.why)}</p>
                  </div>
                ) : null}
                {body.context.related?.length ? (
                  <div className="cb-explain-block">
                    <h3><BookOpen size={16} aria-hidden />{cardUi.alsoKnow}</h3>
                    <ul className="cb-terms">
                      {body.context.related.map(r => (
                        <li key={r.term}><b>{plain(r.term)}</b><span>{plain(r.meaning)}</span></li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            {tab === 'exam' ? (
              <div className="cb-exam">
                {body.exam_angle ? (
                  <div className="cb-angle">
                    <h3><Target size={15} aria-hidden />{cardUi.examAngle}</h3>
                    <p>{plain(body.exam_angle)}</p>
                  </div>
                ) : null}
                {body.static_link ? (
                  <p className="cb-background"><BookOpen size={15} aria-hidden /><span><b>{cardUi.background}:</b> {plain(body.static_link)}</span></p>
                ) : null}
                {body.mains_question ? (
                  <div className="cb-mains">
                    <h3><PenLine size={15} aria-hidden />{cardUi.mains}<em>{cardUi.mainsSub}</em></h3>
                    <p>{plain(body.mains_question)}</p>
                  </div>
                ) : null}
                {syllabus ? (
                  <div className="cb-syllabus">
                    <span className="cb-syllabus-path">
                      <small>{cardUi.syllabus}</small>
                      <span>{syllabus.subject}<ChevronRight size={13} aria-hidden />{syllabus.topic}</span>
                    </span>
                    {(syllabus.pyqs ?? 0) > 0 && (onPractiseTopic || onSignIn) ? (
                      <button
                        type="button"
                        className="cb-practise"
                        onClick={() => {
                          phCapture('ca_practise_topic', { subject: syllabus.subject, topic: syllabus.topic, signed_in: signedIn });
                          if (!signedIn || !onPractiseTopic) onSignIn?.();
                          else onPractiseTopic(syllabus.subject, syllabus.topic);
                        }}
                      >
                        {cardUi.practisePyqs(syllabus.pyqs)}
                        {signedIn && !isPremium ? <span className="cb-pro"><Crown size={11} />PRO</span> : <ArrowRight size={16} aria-hidden />}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>

          {englishFallback ? <p className="cb-note">{UI.te.englishOnly}</p> : null}
        </div>

        <div className="cb-story-foot">
          {reported[item.id] ? (
            <span className="cb-thanks">{t.reported}</span>
          ) : reporting === item.id ? (
            <div className="cb-report">
              <span>{t.reportAsk}</span>
              {t.reasons.map((reason, i) => (
                <button key={reason} type="button" onClick={() => report(item, UI.en.reasons[i])}>{reason}</button>
              ))}
              <button type="button" className="cb-report-x" aria-label="Cancel" onClick={() => setReporting(null)}><CircleX size={16} /></button>
            </div>
          ) : (
            <>
              <button type="button" className="cb-read-btn" aria-pressed={isRead} onClick={() => toggleRead(item)}>
                {isRead ? <><CircleCheck size={17} />{t.read}</> : <><Check size={17} />{t.markRead}</>}
              </button>
              <span className="cb-foot-spacer" />
              <button type="button" className="cb-icon-btn" onClick={() => share(item, body)} aria-label={t.share}>
                {copied === item.id ? <Check size={17} /> : <Share2 size={17} />}
                <span className="cb-icon-label">{copied === item.id ? t.copied : t.share}</span>
              </button>
              <button type="button" className="cb-icon-btn cb-icon-only" onClick={() => setReporting(item.id)} aria-label={t.report} title={t.report}>
                <Flag size={16} />
              </button>
            </>
          )}
          {edition?.preview ? (
            <button type="button" className="cb-admin" onClick={() => toggleHidden(item)}>
              {hidden ? <><Eye size={13} />Show card</> : <><EyeOff size={13} />Hide card</>}
              {item.report_count ? ` · ${item.report_count} report${item.report_count === 1 ? '' : 's'}` : ''}
            </button>
          ) : null}
        </div>
      </article>
    );
  };

  /* ── Quiz: one question at a time ───────────────────────────────────── */
  const quiz = mcqs.length ? (
    <section className="cb-quiz" id="ca-quiz" aria-labelledby="cb-quiz-title">
      <div className="cb-quiz-head">
        <span className="cb-quiz-icon" aria-hidden><Target size={20} /></span>
        <div>
          <h2 id="cb-quiz-title">{t.quizTitle}</h2>
          <p>{showScore ? t.quizSub : t.questionOf(qIndex + 1, mcqs.length)}</p>
        </div>
        <div className="cb-quiz-dots" aria-hidden>
          {mcqs.map((m, i) => {
            const choice = picked[m.rank];
            const state = choice ? (choice === m.answer ? 'right' : 'wrong') : i === qIndex && !showScore ? 'now' : undefined;
            return <span key={m.rank} data-state={state} />;
          })}
        </div>
      </div>

      {showScore ? (
        <div className="cb-score">
          <ScoreRing score={correct} total={mcqs.length} />
          <strong>{t.score(correct, mcqs.length)}</strong>
          <p>{correct >= Math.ceil(mcqs.length * 0.8) ? t.scoreGood : t.scoreOk}</p>
          <div className="cb-score-actions">
            <button type="button" className="cb-btn cb-btn-ghost" onClick={retryQuiz}><RotateCcw size={16} />{t.retry}</button>
            {!signedIn && onSignIn ? <button type="button" className="cb-btn" onClick={onSignIn}>{t.signIn}</button> : null}
          </div>
        </div>
      ) : (() => {
        const m = mcqs[Math.min(qIndex, mcqs.length - 1)];
        const q = (lang === 'te' && m.te) || m.en;
        const choice = picked[m.rank];
        return (
          <div className="cb-q" key={m.rank}>
            <p className="cb-q-text">{plain(q.question)}</p>
            <div className="cb-options">
              {(['A', 'B', 'C', 'D'] as const).map(key => {
                const state = !choice ? undefined : key === m.answer ? 'right' : key === choice ? 'wrong' : 'dim';
                return (
                  <button
                    key={key}
                    type="button"
                    className="cb-option"
                    data-state={state}
                    disabled={Boolean(choice)}
                    onClick={() => pick(m, key)}
                  >
                    <span className="cb-option-key">{key}</span>
                    <span className="cb-option-text">{plain(q.options[key])}</span>
                    {state === 'right' ? <CircleCheck size={20} /> : state === 'wrong' ? <CircleX size={20} /> : null}
                  </button>
                );
              })}
            </div>
            {choice ? (
              <>
                {q.explanation ? <p className="cb-explain-ans"><Lightbulb size={15} aria-hidden />{plain(q.explanation)}</p> : null}
                <button type="button" className="cb-btn cb-next" onClick={nextQuestion}>
                  {qIndex + 1 < mcqs.length ? t.next : t.seeScore}<ArrowRight size={17} />
                </button>
              </>
            ) : null}
          </div>
        );
      })()}
    </section>
  ) : null;

  /* ── Page ───────────────────────────────────────────────────────────── */
  return (
    <div className="cb" data-lang={lang} lang={lang === 'te' ? 'te' : 'en'}>
      {celebrate && <Confetti onDone={() => setCelebrate(false)} particleCount={110} />}
      {hero}

      {edition?.preview ? (
        <div className="cb-preview">
          <strong>Preview</strong> — only admins see this.
          {edition.status !== 'published' ? ' Not published yet.' : ''}
          {edition.stats && typeof edition.stats === 'object' ? (
            <span className="cb-preview-stats">
              {['candidates', 'shortlisted', 'written', 'cards', 'context_cards', 'telugu_cards', 'mcqs']
                .filter(k => edition.stats?.[k] !== undefined)
                .map(k => `${k.replace('_', ' ')}: ${String(edition.stats?.[k])}`)
                .join(' · ')}
            </span>
          ) : null}
        </div>
      ) : null}

      {loading ? (
        <div className="cb-loading" aria-hidden>
          <div className="cb-skel cb-skel-rail" />
          {[0, 1].map(i => <div key={i} className="cb-skel cb-skel-card" />)}
        </div>
      ) : failed ? (
        <div className="cb-empty">
          <p>{t.error}</p>
          <button type="button" className="cb-btn" onClick={() => setReloadKey(k => k + 1)}>{t.tryAgain}</button>
        </div>
      ) : !hasItems ? (
        <div className="cb-empty">
          <span className="cb-empty-icon" aria-hidden><Newspaper size={28} /></span>
          <h2>{t.emptyTitle}</h2>
          <p>{t.emptySub}</p>
        </div>
      ) : (
        <div className="cb-layout">
          <aside className="cb-toc" aria-label={t.inThisEdition}>
            <div className="cb-toc-card">
              <h3>{t.inThisEdition}</h3>
              <ol>
                {allItems.map(item => {
                  const body = (lang === 'te' && item.te) || item.en;
                  const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
                  const done = readSet.has(item.id);
                  return (
                    <li key={item.id} data-tone={cat.tone}>
                      <button type="button" onClick={() => jump(`ca-${item.rank}`)} data-done={done ? '' : undefined}>
                        <span className="cb-toc-n">{done ? <Check size={13} /> : pad(item.rank)}</span>
                        <span className="cb-toc-text">
                          <small>{cat[lang]}</small>
                          {plain(body.headline)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              {mcqs.length ? (
                <button type="button" className="cb-toc-quiz" onClick={() => jump('ca-quiz')}>
                  <Target size={16} />{t.quizTitle}<span>{t.questions(mcqs.length)}</span><ArrowRight size={16} />
                </button>
              ) : null}
            </div>
            <p className="cb-method">{t.howWeBuild}</p>
          </aside>

          <div className="cb-main">
            <nav className="cb-rail" aria-label={t.inThisEdition}>
              {allItems.map(item => {
                const body = (lang === 'te' && item.te) || item.en;
                const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
                const done = readSet.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="cb-tile"
                    data-tone={cat.tone}
                    data-done={done ? '' : undefined}
                    onClick={() => jump(`ca-${item.rank}`)}
                  >
                    <span className="cb-tile-top">
                      <span className="cb-tile-icon" aria-hidden><cat.Icon size={16} /></span>
                      <span className="cb-tile-n">{done ? <Check size={15} /> : pad(item.rank)}</span>
                    </span>
                    <small>{cat[lang]}</small>
                    <span className="cb-tile-head">{plain(body.headline)}</span>
                  </button>
                );
              })}
              {mcqs.length ? (
                <button type="button" className="cb-tile cb-tile-quiz" onClick={() => jump('ca-quiz')}>
                  <span className="cb-tile-top">
                    <span className="cb-tile-icon" aria-hidden><Target size={16} /></span>
                  </span>
                  <small>{t.quizTile}</small>
                  <span className="cb-tile-head">{t.questions(mcqs.length)}</span>
                </button>
              ) : null}
            </nav>

            <div className="cb-filter" role="group" aria-label="Filter by exam">
              {['All', ...TAGS].map(x => {
                const count = x === 'All' ? allItems.length : tagCounts[x] ?? 0;
                if (x !== 'All' && !count) return null;
                return (
                  <button
                    key={x}
                    type="button"
                    aria-pressed={tag === x}
                    onClick={() => { setTag(x); phCapture('ca_tag_filtered', { tag: x }); }}
                  >
                    {x === 'All' ? t.all : x}<span>{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="cb-list">
              {items.length === 0 ? <p className="cb-none">{t.noneForTag}</p> : null}
              {items.map(renderStory)}
            </div>

            {allRead && mcqs.length && !showScore ? (
              <button type="button" className="cb-nudge" onClick={() => jump('ca-quiz')}>
                <Trophy size={20} aria-hidden />
                <span>{t.allRead}</span>
                <ArrowRight size={18} aria-hidden />
              </button>
            ) : null}

            {quiz}

            <p className="cb-method cb-method-phone">{t.howWeBuild}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export default CurrentAffairsView;
