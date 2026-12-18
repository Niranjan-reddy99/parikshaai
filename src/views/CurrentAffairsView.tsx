import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
  ArrowRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, CircleX,
  Crown, Eye, EyeOff, Flag, GalleryVerticalEnd, LayoutGrid, Lightbulb, ListFilter, Newspaper, PenLine,
  RotateCcw, Share2, Target, type LucideIcon,
} from 'lucide-react';
import { CATEGORY, FALLBACK_CATEGORY } from '../lib/caCategories';
import { caMonthPath, caRankForSlug, caStoryPath, caStorySlugs } from '../lib/caSlug';
import { type View } from '../types';
import { API_BASE, apiFetch } from '../lib/api';
import { clearCaEditionCache, fetchCaEdition, peekCaEdition } from '../lib/caCache';
import { phCapture } from '../lib/posthog';
import { Confetti } from '../components/ui/Confetti';
import { Sheet, SheetContent, SheetTitle } from '../components/ui/sheet';
import { CaShorts, type ShortStory, type ShortsJump } from './currentAffairs/CaShorts';
import { CaNotify } from './currentAffairs/CaNotify';
import { caExamLine, keyFactRepeatsHeadline } from '../lib/caExamLine';
import '../styles/play/ca-news.css';

/* Daily current affairs. On a laptop the day's stories sit in a list beside a
   reading pane (the list stays put; the pane shows the chosen story, then the
   quiz). On a phone each story is a short row that opens the full story under
   it. One bar holds the day (calendar) and the exam; the topic is a small menu
   above the list. On a phone the day opens as a swipe reader (one story per
   screen) unless the student closed it last time; the list stays one tap away.
   Published at 6 PM IST; works without signing in. The owner (admin email) also
   sees unpublished days and can hide a story. */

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
  /** Outlets the card was checked against, e.g. ["PIB", "The Hindu"]. */
  source_names?: string[];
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
    readAgain: 'Read the stories again',
    exams: 'Exam',
    topics: 'Topic',
    allTopics: 'All topics',
    readMore: 'Read full story',
    showLess: 'Show less',
    pyqLinked: (n: number) => `Linked to ${n} past questions`,
    quizCta: (n: number) => `Practise ${n} questions on today’s news`,
    startQuiz: 'Start quiz',
    earlier: 'Earlier days',
    noneForFilter: 'No stories match these filters today.',
    clearFilters: 'Show all stories',
    prevDay: 'Previous day',
    nextDay: 'Next day',
    latest: 'Latest',
    pickDay: 'Pick a day',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    hasNews: 'Days with news',
    subtitle: 'Daily briefing for APPSC, TGPSC and UPSC. New every evening at 6 PM.',
    storyOf: (i: number, n: number) => `Story ${i} of ${n}`,
    prevStory: 'Previous',
    nextStory: 'Next story',
    takeQuiz: 'Take the quiz',
    monthArchive: (month: string) => `All stories from ${month}`,
    source: 'Source',
    quizRow: (n: number) => `${n} questions on today’s news`,
    pickStory: 'Pick a story from the list to read it here.',
    swipeCta: 'Swipe through the stories',
    swipeSub: (n: number) => `${n} ${n === 1 ? 'story' : 'stories'}, one per screen`,
    closeSwipe: 'Close and show the list',
    swipeHint: 'Swipe up for the next story',
    swipeEnd: 'Swipe up to finish',
    endTitle: (d: string) => `That’s all for ${d}`,
    olderDay: (d: string) => `Read ${d}`,
    seeList: 'See all as a list',
    loadingStories: 'Loading stories…',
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
    readAgain: 'అంశాలు మళ్ళీ చదవండి',
    exams: 'పరీక్ష',
    topics: 'అంశం',
    allTopics: 'అన్ని అంశాలు',
    readMore: 'పూర్తిగా చదవండి',
    showLess: 'తక్కువ చూపించు',
    pyqLinked: (n: number) => `${n} గత ప్రశ్నలతో సంబంధం`,
    quizCta: (n: number) => `ఈరోజు వార్తలపై ${n} ప్రశ్నలు ప్రాక్టీస్ చేయండి`,
    startQuiz: 'క్విజ్ ప్రారంభించండి',
    earlier: 'గత రోజులు',
    noneForFilter: 'ఈ ఫిల్టర్లకు ఈరోజు అంశాలు లేవు.',
    clearFilters: 'అన్ని అంశాలు చూపించు',
    prevDay: 'ముందు రోజు',
    nextDay: 'తర్వాతి రోజు',
    latest: 'తాజా',
    pickDay: 'రోజు ఎంచుకోండి',
    prevMonth: 'గత నెల',
    nextMonth: 'తర్వాతి నెల',
    hasNews: 'వార్తలు ఉన్న రోజులు',
    subtitle: 'APPSC, TGPSC, UPSC కోసం రోజువారీ బ్రీఫింగ్. ప్రతి సాయంత్రం 6 గంటలకు కొత్తవి.',
    storyOf: (i: number, n: number) => `${n}లో ${i}వ అంశం`,
    prevStory: 'ముందుది',
    nextStory: 'తర్వాతి అంశం',
    takeQuiz: 'క్విజ్ రాయండి',
    monthArchive: (month: string) => `${month} అన్ని వార్తలు`,
    source: 'మూలం',
    quizRow: (n: number) => `ఈరోజు వార్తలపై ${n} ప్రశ్నలు`,
    pickStory: 'చదవడానికి జాబితా నుంచి ఒక అంశం ఎంచుకోండి.',
    swipeCta: 'స్వైప్ చేస్తూ చదవండి',
    swipeSub: (n: number) => `${n} అంశాలు, ఒక్కో స్క్రీన్‌లో ఒకటి`,
    closeSwipe: 'మూసివేసి జాబితా చూపించు',
    swipeHint: 'తర్వాతి అంశం కోసం పైకి స్వైప్ చేయండి',
    swipeEnd: 'ముగించడానికి పైకి స్వైప్ చేయండి',
    endTitle: (d: string) => `${d} వార్తలు ఇంతే`,
    olderDay: (d: string) => `${d} వార్తలు చదవండి`,
    seeList: 'జాబితాగా చూడండి',
    loadingStories: 'అంశాలు లోడ్ అవుతున్నాయి…',
  },
} as const;

const LANG_KEY = 'pg_ca_lang';
const DATE_KEY = 'pg_ca_date';
const CARD_KEY = 'pg_ca_card';
const SLUG_KEY = 'pg_ca_slug';
const MODE_KEY = 'pg_ca_mode';
const readKey = (date: string) => `pg_ca_read_${date}`;

/** On a phone: the swipe reader ('shorts', the default) or the list. */
type ReadMode = 'shorts' | 'list';

function readMode(): ReadMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'shorts';
  } catch {
    return 'shorts';
  }
}

function saveMode(mode: ReadMode) {
  try { localStorage.setItem(MODE_KEY, mode); } catch { /* storage blocked */ }
}

const PHONE_QUERY = '(max-width: 767px)';

function phoneNow(): boolean {
  try {
    return window.matchMedia(PHONE_QUERY).matches;
  } catch {
    return false;
  }
}

/** True on a phone-sized screen (the swipe reader is for phones only). */
function usePhone(): boolean {
  const [phone, setPhone] = useState(phoneNow);
  useEffect(() => {
    let query: MediaQueryList;
    try {
      query = window.matchMedia(PHONE_QUERY);
    } catch {
      return undefined;
    }
    const update = () => setPhone(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  return phone;
}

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

/** The card a shared link points at, read once: "ca-3" for #ca-3, or "slug:<story>"
    for a story page address (/current-affairs/2026-12-13/<story>) opened in the app. */
function takeSharedCard(): string | null {
  let id: string | null = /^#ca-\d+$/.test(window.location.hash) ? window.location.hash.slice(1) : null;
  let slug: string | null = null;
  try {
    id = id ?? sessionStorage.getItem(CARD_KEY);
    slug = sessionStorage.getItem(SLUG_KEY);
    sessionStorage.removeItem(CARD_KEY);
    sessionStorage.removeItem(SLUG_KEY);
  } catch { /* storage blocked */ }
  if (id && /^ca-\d+$/.test(id)) return id;
  return slug && /^[a-z0-9-]{1,100}$/.test(slug) ? `slug:${slug}` : null;
}

function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function formatMonth(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === 'te' ? 'te-IN' : 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso.slice(0, 7)}-01T00:00:00Z`));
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

const pad2 = (n: number) => String(n).padStart(2, '0');

function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Months counted from year 0, so "the month before" is just minus one. */
function monthOf(iso: string): number {
  return Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1;
}

/** The month as weeks, Sunday first; null fills the days outside the month. */
function monthWeeks(month: number): (string | null)[][] {
  const y = Math.floor(month / 12);
  const m = month % 12;
  const lead = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${y}-${pad2(m + 1)}-${pad2(d)}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

const KEY_STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/**
 * The day picker: a month calendar. Days with news are marked with a dot and can be
 * picked; other days are greyed out. Today has a ring, the day being read is filled.
 * Arrow keys move between days with news (across months), Home/End jump to the oldest
 * and newest, Escape or a tap outside closes it.
 */
export function DayCalendar({ dates, value, today, lang, labels, onPick }: {
  dates: string[];
  value: string;
  today: string;
  lang: Lang;
  labels: { today: string; latest: string; pickDay: string; prevMonth: string; nextMonth: string; hasNews: string };
  onPick: (d: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(value));
  const [focusDay, setFocusDay] = useState(value);
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLTableElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);
  const sorted = useMemo(() => [...dates].sort(), [dates]);
  const available = useMemo(() => new Set(dates), [dates]);
  const canPick = dates.length > 1;
  const locale = lang === 'te' ? 'te-IN' : 'en-IN';
  const latest = sorted[sorted.length - 1] ?? value;
  const firstMonth = Math.min(monthOf(sorted[0] ?? value), monthOf(value));
  const lastMonth = Math.max(monthOf(latest), monthOf(value));

  const weekdays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    const full = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
    // 1 January 2023 was a Sunday.
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(Date.UTC(2023, 0, 1 + i));
      return { short: fmt.format(d), long: full.format(d) };
    });
  }, [locale]);
  const monthTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(Math.floor(month / 12), month % 12, 1)));
  const weeks = useMemo(() => monthWeeks(month), [month]);
  // One day in the shown month takes Tab focus; the arrow keys move between the rest.
  const tabDay = monthOf(focusDay) === month ? focusDay : sorted.find(d => monthOf(d) === month) ?? null;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !moveFocus.current) return;
    moveFocus.current = false;
    grid.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)?.focus();
  }, [open, focusDay, month]);

  const openCalendar = () => {
    setMonth(monthOf(value));
    setFocusDay(value);
    moveFocus.current = true;
    setOpen(true);
  };
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const pick = (d: string) => { close(); if (d !== value) onPick(d); };

  /** The nearest day with news at or past `from + by`, in the direction of travel. */
  const step = (from: string, by: number): string | null => {
    const target = addDays(from, by);
    if (by > 0) return sorted.find(d => d >= target) ?? null;
    for (let i = sorted.length - 1; i >= 0; i--) if (sorted[i] <= target) return sorted[i];
    return null;
  };
  const onGridKey = (e: KeyboardEvent<HTMLTableElement>) => {
    let next: string | null;
    if (e.key in KEY_STEP) next = step(focusDay, KEY_STEP[e.key]);
    else if (e.key === 'Home') next = sorted[0] ?? null;
    else if (e.key === 'End') next = latest;
    else return;
    e.preventDefault();
    if (!next) return;
    moveFocus.current = true;
    setFocusDay(next);
    setMonth(monthOf(next));
  };

  return (
    <div className="cn-day-pick-wrap" ref={box}>
      <button
        type="button"
        ref={trigger}
        className="cn-day-pick"
        aria-haspopup={canPick ? 'dialog' : undefined}
        aria-expanded={canPick ? open : undefined}
        disabled={!canPick}
        onClick={() => (open ? setOpen(false) : openCalendar())}
        onKeyDown={e => { if (e.key === 'ArrowDown' && canPick && !open) { e.preventDefault(); openCalendar(); } }}
      >
        <CalendarDays size={16} aria-hidden />
        <span>
          {value === today ? `${labels.today} · ` : ''}
          <span className="cn-day-long">{formatDate(value, lang, 'long')}</span>
          <span className="cn-day-short">{formatDate(value, lang, value === today ? 'chip' : 'short')}</span>
        </span>
        {canPick ? <ChevronDown size={15} aria-hidden className="cn-day-caret" /> : null}
      </button>
      {open ? (
        <div
          className="cn-cal"
          role="dialog"
          aria-label={labels.pickDay}
          onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); close(); } }}
          onBlur={e => {
            if (e.relatedTarget && box.current && !box.current.contains(e.relatedTarget as Node)) setOpen(false);
          }}
        >
          <div className="cn-cal-head">
            <button
              type="button" className="cn-cal-nav" aria-label={labels.prevMonth}
              disabled={month <= firstMonth} onClick={() => setMonth(m => m - 1)}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <span className="cn-cal-title" aria-live="polite">{monthTitle}</span>
            <button
              type="button" className="cn-cal-nav" aria-label={labels.nextMonth}
              disabled={month >= lastMonth} onClick={() => setMonth(m => m + 1)}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <table className="cn-cal-grid" role="grid" aria-label={monthTitle} ref={grid} onKeyDown={onGridKey}>
            <thead>
              <tr>
                {weekdays.map((w, i) => (
                  <th key={i} scope="col" abbr={w.long}>{w.short}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((week, wi) => (
                <tr key={wi}>
                  {week.map((d, di) => (
                    <td key={di} role="gridcell" aria-selected={d === value ? true : undefined}>
                      {d ? (
                        <button
                          type="button"
                          data-day={d}
                          className={`cn-cal-day${available.has(d) ? ' has-news' : ''}${d === value ? ' is-selected' : ''}${d === today ? ' is-today' : ''}`}
                          disabled={!available.has(d)}
                          tabIndex={d === tabDay ? 0 : -1}
                          aria-current={d === today ? 'date' : undefined}
                          aria-label={`${formatDate(d, lang, 'long')}${d === today ? ` (${labels.today})` : ''}`}
                          onClick={() => pick(d)}
                        >
                          {Number(d.slice(8))}
                        </button>
                      ) : null}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="cn-cal-foot">
            <span className="cn-cal-legend"><span className="cn-cal-dot" aria-hidden />{labels.hasNews}</span>
            <button type="button" className="cn-cal-latest" disabled={value === latest} onClick={() => pick(latest)}>
              {latest === today ? labels.today : labels.latest}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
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

function hasContext(body: CardText) {
  return Boolean(body.context && (body.context.what || body.context.why || body.context.related?.length));
}

function ScoreRing({ score, total }: { score: number; total: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  const share = total ? score / total : 0;
  return (
    <svg className="cn-ring" viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r={r} className="cn-ring-track" />
      <circle
        cx="60" cy="60" r={r}
        className="cn-ring-fill"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - share)}
        transform="rotate(-90 60 60)"
      />
      <text x="60" y="58" textAnchor="middle" className="cn-ring-num">{score}/{total}</text>
      <text x="60" y="78" textAnchor="middle" className="cn-ring-pct">{Math.round(share * 100)}%</text>
    </svg>
  );
}

/** True when the page itself (not the screen) is at least `min` px wide: the app's
 *  side menu takes room on laptops, so the screen width alone would mislead. */
function useWide(ref: RefObject<HTMLElement | null>, min: number): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWide(el.getBoundingClientRect().width >= min);
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, min]);
  return wide;
}

interface TopicOption {
  key: string;
  label: string;
  count: number;
  Icon: LucideIcon;
  tone?: string;
}

/** The topic filter: one button that opens a short menu (topics with their counts),
 *  instead of a second row of chips. Arrow keys, Home/End and Escape work. */
export function TopicMenu({ options, value, allLabel, allCount, label, onPick }: {
  options: TopicOption[];
  value: string;
  allLabel: string;
  allCount: number;
  label: string;
  onPick: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const all: TopicOption = { key: 'all', label: allLabel, count: allCount, Icon: LayoutGrid };
  const choices = [all, ...options];
  const current = options.find(o => o.key === value);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown, { passive: true });
    const selected = list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    (selected ?? list.current?.querySelector<HTMLButtonElement>('button'))?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open]);

  const close = () => { setOpen(false); trigger.current?.focus(); };
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const buttons = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const move = (i: number) => { e.preventDefault(); buttons[Math.max(0, Math.min(buttons.length - 1, i))]?.focus(); };
    if (e.key === 'ArrowDown') move(at + 1);
    else if (e.key === 'ArrowUp') move(at - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(buttons.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') setOpen(false);
  };
  const Shown = current ? current.Icon : ListFilter;

  return (
    <div className="cn-topic" ref={box}>
      <button
        type="button"
        ref={trigger}
        className="cn-topic-btn"
        data-active={current ? '' : undefined}
        data-tone={current?.tone}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current ? current.label : allLabel}`}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}
      >
        <Shown size={15} aria-hidden />
        <span>{current ? current.label : allLabel}</span>
        <ChevronDown size={15} aria-hidden className="cn-topic-caret" />
      </button>
      {open ? (
        <ul className="cn-topic-menu" role="listbox" aria-label={label} ref={list} onKeyDown={onKey}>
          {choices.map(o => (
            <li key={o.key} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={o.key === value}
                className="cn-topic-opt"
                data-tone={o.tone}
                onClick={() => { close(); if (o.key !== value) onPick(o.key); }}
              >
                <span className="cn-topic-ico" aria-hidden><o.Icon size={15} /></span>
                <span className="cn-topic-name">{o.label}</span>
                <span className="cn-topic-count">{o.count}</span>
                <Check size={15} aria-hidden className="cn-topic-check" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface Props {
  setView?: (view: View) => void;
  signedIn: boolean;
  onSignIn?: () => void;
  /** Opens past questions on a syllabus topic (premium; free users see the plans). */
  onPractiseTopic?: (subject: string, topic: string) => void;
  isPremium?: boolean;
  /** The student's exam board, saved with their notification subscription. */
  commission?: string | null;
}

/** From this page width the stories sit in a list beside a reading pane. */
const READER_MIN_WIDTH = 900;

export function CurrentAffairsView({ signedIn, onSignIn, onPractiseTopic, isPremium, commission = null }: Props) {
  const [lang, setLang] = useState<Lang>(readLang);
  const [date, setDate] = useState<string | null>(initialDate);
  // An edition already on this device (fetched by the home page, or saved from
  // the last visit) shows at once; a fresh copy replaces it quietly.
  const [edition, setEdition] = useState<Edition | null>(
    () => (peekCaEdition(date, signedIn)?.data as Edition | undefined) ?? null,
  );
  const [loading, setLoading] = useState(() => !edition);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [tag, setTag] = useState<string>('All');
  const [topic, setTopic] = useState<string>('all');
  // The story being read: the reading pane on laptops, the opened row on phones.
  const [openId, setOpenId] = useState<number | null>(null);
  const [readIds, setReadIds] = useState<number[]>(() => (edition?.date ? loadRead(edition.date) : []));
  const shownDate = useRef<string | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [picked, setPicked] = useState<Record<number, string>>({});
  const [qIndex, setQIndex] = useState(0);
  const [showScore, setShowScore] = useState(false);
  const [reporting, setReporting] = useState<number | null>(null);
  const [reported, setReported] = useState<Record<number, boolean>>({});
  const [hiddenOverride, setHiddenOverride] = useState<Record<number, boolean>>({});
  const [celebrate, setCelebrate] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [sharedCard, setSharedCard] = useState<string | null>(takeSharedCard);
  const root = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLDivElement>(null);
  const wide = useWide(root, READER_MIN_WIDTH);
  const phone = usePhone();
  // Phone swipe reader: open or not, where it scrolls to, and the sheets over it
  // (the full story, the quiz).
  const [shortsOpen, setShortsOpen] = useState(false);
  const [shortsJump, setShortsJump] = useState<ShortsJump | null>(null);
  const [readMoreId, setReadMoreId] = useState<number | null>(null);
  const [readMoreOpen, setReadMoreOpen] = useState(false);
  const [shortsQuiz, setShortsQuiz] = useState(false);
  const shortsChecked = useRef(false);

  const t = UI[lang];

  useEffect(() => {
    let cancelled = false;
    // Show a new day from a clean slate; a refreshed copy of the day already on
    // screen only swaps the data, so an open story or quiz stays as it is.
    const show = (data: Edition) => {
      setEdition(data);
      if (shownDate.current === data.date) return;
      shownDate.current = data.date;
      setOpenId(null);
      setQuizOpen(false);
      setPicked({});
      setQIndex(0);
      setShowScore(false);
      setReporting(null);
      setHiddenOverride({});
      setReadMoreId(null);
      setReadMoreOpen(false);
      setShortsQuiz(false);
      setReadIds(data.date ? loadRead(data.date) : []);
      if (data.date) {
        phCapture('ca_viewed', { date: data.date, lang, cards: data.items.length, preview: Boolean(data.preview) });
      }
    };
    const cached = reloadKey === 0 ? peekCaEdition(date, signedIn) : null;
    setFailed(false);
    if (cached) {
      show(cached.data as Edition);
      if (cached.fresh) {
        setLoading(false);
        return () => { cancelled = true; };
      }
    } else {
      setLoading(true);
    }
    fetchCaEdition(date, signedIn)
      .then(data => { if (!cancelled) show(data as Edition); })
      .catch(() => { if (!cancelled && !cached) setFailed(true); })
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

  const allItems = useMemo(() => edition?.items ?? [], [edition]);
  const mcqs = edition?.mcqs ?? [];

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const i of allItems) for (const x of i.tags) counts[x] = (counts[x] ?? 0) + 1;
    return counts;
  }, [allItems]);

  // Topics in the order of the category list, counted for the chosen exam.
  const topicCounts = useMemo(() => {
    const pool = tag === 'All' ? allItems : allItems.filter(i => i.tags.includes(tag));
    const counts: Record<string, number> = {};
    for (const i of pool) counts[i.category] = (counts[i.category] ?? 0) + 1;
    return counts;
  }, [allItems, tag]);
  const topicKeys = useMemo(() => {
    const known = Object.keys(CATEGORY).filter(k => topicCounts[k]);
    const other = Object.keys(topicCounts).filter(k => !CATEGORY[k]);
    return [...known, ...other];
  }, [topicCounts]);

  const items = useMemo(
    () => allItems.filter(i => (tag === 'All' || i.tags.includes(tag)) && (topic === 'all' || i.category === topic)),
    [allItems, tag, topic],
  );

  const readSet = useMemo(() => new Set(readIds), [readIds]);
  const readCount = allItems.filter(i => readSet.has(i.id)).length;
  const correct = mcqs.filter(m => picked[m.rank] === m.answer).length;

  // On laptops the pane always shows something: the chosen story, else the first in the list.
  const paneItem = wide && !quizOpen ? items.find(i => i.id === openId) ?? items[0] ?? null : null;

  const changeLang = (next: Lang) => {
    if (next === lang) return;
    setLang(next);
    try { localStorage.setItem(LANG_KEY, next); } catch { /* storage blocked */ }
    phCapture('ca_language_changed', { lang: next });
  };

  const markRead = useCallback((item: CaItem) => {
    if (!edition?.date || readSet.has(item.id)) return;
    const next = [...readIds, item.id];
    setReadIds(next);
    saveRead(edition.date, next);
    phCapture('ca_story_read', { date: edition.date, rank: item.rank, lang });
    if (allItems.every(i => next.includes(i.id))) {
      phCapture('ca_all_read', { date: edition.date, cards: allItems.length });
    }
  }, [edition?.date, readSet, readIds, allItems, lang]);

  /** Laptop: shows the story in the pane. Phone: opens it under its row (or closes it). */
  const openStory = useCallback((item: CaItem, scroll = false) => {
    const opening = wide || openId !== item.id;
    setReporting(null);
    if (wide) setQuizOpen(false);
    setOpenId(opening ? item.id : null);
    if (opening) {
      markRead(item);
      phCapture('ca_story_opened', { date: edition?.date, rank: item.rank, lang });
    }
    window.setTimeout(() => {
      if (wide) {
        pane.current?.scrollTo({ top: 0 });
        const top = pane.current?.getBoundingClientRect().top ?? 0;
        if (top < 0) pane.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        return;
      }
      const el = document.getElementById(`ca-${item.rank}`);
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      if (scroll || top < 70) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 30);
  }, [wide, openId, markRead, edition?.date, lang]);

  // A shared link (/current-affairs/2026-12-07#ca-3, or a story page address) opens that story.
  useEffect(() => {
    if (loading || !edition?.date || !sharedCard) return;
    const rank = sharedCard.startsWith('slug:')
      ? caRankForSlug(allItems, sharedCard.slice(5))
      : Number(sharedCard.slice(3));
    const item = allItems.find(i => i.rank === rank);
    setSharedCard(null);
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
    if (phone && readMode() === 'shorts') {
      // On a phone the shared story opens in the swipe reader.
      shortsChecked.current = true;
      if (item) { setTag('All'); setTopic('all'); }
      setShortsOpen(true);
      setShortsJump({ index: item ? allItems.indexOf(item) : 0, key: Date.now(), smooth: false });
      phCapture('ca_shorts_opened', { date: edition.date, auto: true, shared: Boolean(item) });
    } else if (item) {
      setTag('All');
      setTopic('all');
      openStory(item, true);
    }
  }, [loading, edition?.date, sharedCard, allItems, openStory, phone]);

  /* ── Phone swipe reader ─────────────────────────────────────────────── */
  /** Opens at the first story not read yet (else the first). */
  const openShorts = (auto: boolean) => {
    if (!auto) saveMode('shorts');
    setShortsOpen(true);
    setShortsJump({ index: Math.max(0, items.findIndex(i => !readSet.has(i.id))), key: Date.now(), smooth: false });
    phCapture('ca_shorts_opened', { date: edition?.date, auto });
  };

  /** Closes the reader; `remember` keeps the list as the phone's choice next time. */
  const closeShorts = (remember: boolean) => {
    setShortsOpen(false);
    setReadMoreOpen(false);
    setShortsQuiz(false);
    if (remember) {
      saveMode('list');
      phCapture('ca_shorts_closed', { date: edition?.date, read: readCount, cards: allItems.length });
    }
  };

  // On a phone the day opens in the swipe reader, unless the student chose the list.
  useEffect(() => {
    if (shortsChecked.current || loading || sharedCard || !phone || !items.length) return;
    shortsChecked.current = true;
    if (readMode() === 'shorts') openShorts(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, sharedCard, phone, items.length]);

  const seeStory = (id: number) => {
    const item = allItems.find(i => i.id === id);
    if (item) markRead(item);
  };

  const readMore = (id: number) => {
    const item = items.find(i => i.id === id);
    if (!item) return;
    setReadMoreId(id);
    setReadMoreOpen(true);
    setShortsQuiz(false);
    markRead(item);
    phCapture('ca_story_opened', { date: edition?.date, rank: item.rank, lang, from: 'shorts' });
  };

  /** The quiz over the reader, at this story's question when it has one. */
  const openShortsQuiz = (id: number | null) => {
    const item = id === null ? undefined : items.find(i => i.id === id);
    const at = item ? mcqs.findIndex(m => m.item_rank === item.rank) : -1;
    if (at >= 0) {
      setQIndex(at);
      setShowScore(false);
    }
    setReadMoreOpen(false);
    setShortsQuiz(true);
    phCapture('ca_quiz_started', { date: edition?.date, from: 'shorts' });
  };

  /** From the full story: back to the reader, at the next story. */
  const nextShort = (index: number) => {
    setReadMoreOpen(false);
    setShortsJump({ index, key: Date.now(), smooth: true });
  };

  // Sign-in and the plans open over the page, so the reader closes first.
  const signIn = onSignIn ? () => { closeShorts(false); onSignIn(); } : undefined;
  const practise = onPractiseTopic
    ? (subject: string, topicName: string) => { closeShorts(false); onPractiseTopic(subject, topicName); }
    : undefined;

  const openQuiz = () => {
    setQuizOpen(true);
    if (wide) setOpenId(null);
    phCapture('ca_quiz_started', { date: edition?.date });
    window.setTimeout(() => {
      const target = wide ? pane.current : document.getElementById('ca-quiz');
      if (wide) target?.scrollTo({ top: 0 });
      if (target && target.getBoundingClientRect().top < 0) target.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }, 30);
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
      clearCaEditionCache();
    } catch {
      setHiddenOverride(h => ({ ...h, [item.id]: !hidden }));
    }
  };

  const share = async (item: CaItem, body: CardText) => {
    // The story's own public page: readable without the app, and found by Google.
    const slug = edition?.date ? caStorySlugs(allItems).get(item.rank) : undefined;
    const url = edition?.date && slug
      ? `${window.location.origin}${caStoryPath(edition.date, slug)}`
      : `${window.location.origin}/current-affairs#ca-${item.rank}`;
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

  const chooseTag = (x: string) => {
    setTag(x);
    setTopic('all');
    setOpenId(null);
    phCapture('ca_tag_filtered', { tag: x });
  };

  const chooseTopic = (x: string) => {
    setTopic(x);
    setOpenId(null);
    phCapture('ca_topic_filtered', { topic: x });
  };

  const today = istToday();
  const hasItems = Boolean(edition?.date && edition.items.length);
  const minutes = Math.max(2, Math.round(allItems.length * 0.7));

  const dateIndex = edition?.date ? edition.dates.indexOf(edition.date) : -1;
  const olderDate = dateIndex >= 0 ? edition?.dates[dateIndex + 1] : undefined;
  const newerDate = dateIndex > 0 ? edition?.dates[dateIndex - 1] : undefined;
  const goTo = (d: string) => {
    setDate(d);
    setShortsJump(null);
    setTag('All');
    setTopic('all');
    phCapture('ca_date_changed', { date: d });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const textFor = (item: CaItem) => {
    const englishFallback = lang === 'te' && !item.te;
    return { body: (lang === 'te' && item.te) || item.en, englishFallback, cardUi: englishFallback ? UI.en : t };
  };

  /* ── Header: title and language, as on the app's other pages ───────── */
  const header = (
    <header className="cn-head">
      <div className="cn-head-copy">
        <h1>{t.title}</h1>
        <p>{t.subtitle}</p>
      </div>
      <div className="cn-lang" role="group" aria-label="Language">
        <button type="button" aria-pressed={lang === 'en'} aria-label="English" onClick={() => changeLang('en')}>
          <span className="cn-lang-long">English</span><span className="cn-lang-short" aria-hidden>EN</span>
        </button>
        <button type="button" aria-pressed={lang === 'te'} onClick={() => changeLang('te')} lang="te">తెలుగు</button>
      </div>
    </header>
  );

  /* ── One bar: the day, then the exam ────────────────────────────────── */
  const toolbar = edition?.date ? (
    <div className="cn-bar">
      <div className="cn-day">
        <button type="button" className="cn-icon-btn" aria-label={t.prevDay} disabled={!olderDate} onClick={() => olderDate && goTo(olderDate)}>
          <ChevronLeft size={18} />
        </button>
        <DayCalendar
          dates={edition.dates}
          value={edition.date}
          today={today}
          lang={lang}
          labels={{ today: t.today, latest: t.latest, pickDay: t.pickDay, prevMonth: t.prevMonth, nextMonth: t.nextMonth, hasNews: t.hasNews }}
          onPick={goTo}
        />
        <button type="button" className="cn-icon-btn" aria-label={t.nextDay} disabled={!newerDate} onClick={() => newerDate && goTo(newerDate)}>
          <ChevronRight size={18} />
        </button>
      </div>
      {hasItems ? (
        <div className="cn-exams" role="group" aria-label={t.exams}>
          {['All', ...TAGS].map(x => {
            const count = x === 'All' ? allItems.length : tagCounts[x] ?? 0;
            if (x !== 'All' && !count) return null;
            return (
              <button key={x} type="button" aria-pressed={tag === x} onClick={() => chooseTag(x)}>
                {x === 'All' ? t.all : x}<span>{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  ) : null;

  /* ── The story itself: in the pane (laptop), under its row (phone list) or
     in a sheet over the swipe reader (phone) ───────────────────────────── */
  const renderStory = (item: CaItem, mode: 'pane' | 'inline' | 'sheet') => {
    const inPane = mode !== 'inline';
    const { body, englishFallback, cardUi } = textFor(item);
    const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
    const syllabus = item.en.syllabus;
    const ctx = hasContext(body) ? body.context : null;
    const hidden = hiddenOverride[item.id] ?? item.hidden;
    const index = items.findIndex(i => i.id === item.id);
    const prev = index > 0 ? items[index - 1] : null;
    const next = index >= 0 && index + 1 < items.length ? items[index + 1] : null;
    const sources = item.source_names ?? [];
    return (
      <div className="cn-story" data-tone={cat.tone} data-hidden={hidden ? '' : undefined}>
        {inPane ? (
          <>
            <div className="cn-story-meta">
              <span className="cn-cat"><cat.Icon size={14} aria-hidden />{cat[lang]}</span>
              {item.tags.map(x => <span key={x} className="cn-tag">{x}</span>)}
              {index >= 0 ? <span className="cn-story-count">{t.storyOf(index + 1, items.length)}</span> : null}
            </div>
            <h2 className="cn-story-title">{plain(body.headline)}</h2>
          </>
        ) : null}
        <p className="cn-story-summary">{plain(body.summary)}</p>
        {sources.length ? (
          <p className="cn-source"><Newspaper size={14} aria-hidden />{cardUi.source}: {sources.join(', ')}</p>
        ) : null}

        {body.key_fact ? (
          <div className="cn-keyfact">
            <small>{cardUi.keyFact} · {body.key_fact.label}</small>
            <strong>{body.key_fact.value}</strong>
          </div>
        ) : null}

        {body.facts.length ? (
          <section className="cn-sec">
            <h3>{cardUi.tabFacts}</h3>
            <ul className="cn-facts">
              {body.facts.map((f, i) => <li key={i}><Rich text={f} /></li>)}
            </ul>
          </section>
        ) : null}

        {ctx ? (
          <section className="cn-sec">
            <h3><Lightbulb size={15} aria-hidden />{cardUi.tabExplain}</h3>
            {ctx.what ? <p><b>{cardUi.whatIs}</b> {plain(ctx.what)}</p> : null}
            {ctx.why ? <p><b>{cardUi.whyMatters}</b> {plain(ctx.why)}</p> : null}
            {ctx.related?.length ? (
              <dl className="cn-terms">
                {ctx.related.map(r => (
                  <div key={r.term}><dt>{plain(r.term)}</dt><dd>{plain(r.meaning)}</dd></div>
                ))}
              </dl>
            ) : null}
          </section>
        ) : null}

        {body.exam_angle || body.static_link || body.mains_question ? (
          <section className="cn-sec">
            <h3><Target size={15} aria-hidden />{cardUi.tabExam}</h3>
            {body.exam_angle ? <p><b>{cardUi.examAngle}:</b> {plain(body.exam_angle)}</p> : null}
            {body.static_link ? <p><b>{cardUi.background}:</b> {plain(body.static_link)}</p> : null}
            {body.mains_question ? (
              <div className="cn-mains">
                <small><PenLine size={13} aria-hidden />{cardUi.mains} · {cardUi.mainsSub}</small>
                <p>{plain(body.mains_question)}</p>
              </div>
            ) : null}
          </section>
        ) : null}

        {syllabus ? (
          <div className="cn-syllabus">
            <span className="cn-syllabus-path">
              <small>{cardUi.syllabus}</small>
              <span>{syllabus.subject}<ChevronRight size={13} aria-hidden />{syllabus.topic}</span>
            </span>
            {(syllabus.pyqs ?? 0) > 0 && (practise || signIn) ? (
              <button
                type="button"
                className="cn-btn cn-btn-small"
                onClick={() => {
                  phCapture('ca_practise_topic', { subject: syllabus.subject, topic: syllabus.topic, signed_in: signedIn });
                  if (!signedIn || !practise) signIn?.();
                  else practise(syllabus.subject, syllabus.topic);
                }}
              >
                {cardUi.practisePyqs(syllabus.pyqs)}
                {signedIn && !isPremium ? <span className="cn-pro"><Crown size={11} />PRO</span> : <ArrowRight size={15} aria-hidden />}
              </button>
            ) : null}
          </div>
        ) : null}

        {englishFallback ? <p className="cn-note">{UI.te.englishOnly}</p> : null}

        <div className="cn-story-foot">
          <div className="cn-story-actions">
            {reported[item.id] ? (
              <span className="cn-thanks">{t.reported}</span>
            ) : reporting === item.id ? (
              <div className="cn-report">
                <span>{t.reportAsk}</span>
                {t.reasons.map((reason, i) => (
                  <button key={reason} type="button" onClick={() => report(item, UI.en.reasons[i])}>{reason}</button>
                ))}
                <button type="button" className="cn-report-x" aria-label="Cancel" onClick={() => setReporting(null)}><CircleX size={16} /></button>
              </div>
            ) : (
              <>
                <button type="button" className="cn-link" onClick={() => share(item, body)}>
                  {copied === item.id ? <Check size={15} /> : <Share2 size={15} />}{copied === item.id ? t.copied : t.share}
                </button>
                <button type="button" className="cn-link" onClick={() => setReporting(item.id)}>
                  <Flag size={14} />{t.report}
                </button>
              </>
            )}
            {edition?.preview ? (
              <button type="button" className="cn-admin" onClick={() => toggleHidden(item)}>
                {hidden ? <><Eye size={13} />Show card</> : <><EyeOff size={13} />Hide card</>}
                {item.report_count ? ` · ${item.report_count} report${item.report_count === 1 ? '' : 's'}` : ''}
              </button>
            ) : null}
          </div>
          <div className="cn-story-nav">
            {mode === 'pane' && prev ? (
              <button type="button" className="cn-btn cn-btn-ghost cn-btn-small" onClick={() => openStory(prev)}>
                <ChevronLeft size={16} aria-hidden />{t.prevStory}
              </button>
            ) : null}
            {next ? (
              <button
                type="button"
                className="cn-btn cn-btn-small"
                onClick={() => (mode === 'sheet' ? nextShort(index + 1) : openStory(next, true))}
              >
                {t.nextStory}<ChevronRight size={16} aria-hidden />
              </button>
            ) : mcqs.length ? (
              <button type="button" className="cn-btn cn-btn-small" onClick={mode === 'sheet' ? () => openShortsQuiz(null) : openQuiz}>
                {t.takeQuiz}<ArrowRight size={16} aria-hidden />
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  /* ── One row in the list ────────────────────────────────────────────── */
  const renderRow = (item: CaItem) => {
    const { body } = textFor(item);
    const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
    const isRead = readSet.has(item.id);
    const selected = wide ? paneItem?.id === item.id : openId === item.id;
    const hidden = hiddenOverride[item.id] ?? item.hidden;
    return (
      <li key={`${item.id}-${lang}`} id={`ca-${item.rank}`} className="cn-li" data-open={!wide && selected ? '' : undefined}>
        <button
          type="button"
          className="cn-row"
          data-ca-row=""
          data-tone={cat.tone}
          data-hidden={hidden ? '' : undefined}
          aria-current={wide && selected ? 'true' : undefined}
          aria-expanded={wide ? undefined : selected}
          onClick={() => openStory(item)}
        >
          <span className="cn-row-ico" aria-hidden><cat.Icon size={17} /></span>
          <span className="cn-row-body">
            <span className="cn-row-meta">
              <span className="cn-row-cat">{cat[lang]}</span>
              {item.tags.map(x => <span key={x} className="cn-row-tag">{x}</span>)}
              {isRead ? <span className="cn-row-read"><Check size={12} aria-hidden />{t.read}</span> : null}
            </span>
            <span className="cn-row-title">{plain(body.headline)}</span>
          </span>
          {!wide ? <ChevronDown size={18} aria-hidden className="cn-row-chev" /> : null}
        </button>
        {!wide && selected ? <div className="cn-inline">{renderStory(item, 'inline')}</div> : null}
      </li>
    );
  };

  /* ── Quiz: one question at a time ───────────────────────────────────── */
  const quizBody = mcqs.length ? (
    <div className="cn-quiz-body">
      <div className="cn-quiz-dots" aria-hidden>
        {mcqs.map((m, i) => {
          const choice = picked[m.rank];
          const state = choice ? (choice === m.answer ? 'right' : 'wrong') : i === qIndex && !showScore ? 'now' : undefined;
          return <span key={m.rank} data-state={state} />;
        })}
      </div>
      {showScore ? (
        <div className="cn-score">
          <ScoreRing score={correct} total={mcqs.length} />
          <strong>{t.score(correct, mcqs.length)}</strong>
          <p>{correct >= Math.ceil(mcqs.length * 0.8) ? t.scoreGood : t.scoreOk}</p>
          <div className="cn-score-actions">
            <button type="button" className="cn-btn cn-btn-ghost" onClick={retryQuiz}><RotateCcw size={16} />{t.retry}</button>
            {!signedIn && signIn ? <button type="button" className="cn-btn" onClick={signIn}>{t.signIn}</button> : null}
          </div>
        </div>
      ) : (() => {
        const m = mcqs[Math.min(qIndex, mcqs.length - 1)];
        const q = (lang === 'te' && m.te) || m.en;
        const choice = picked[m.rank];
        return (
          <div className="cn-q" key={m.rank}>
            <small className="cn-q-count">{t.questionOf(qIndex + 1, mcqs.length)}</small>
            <p className="cn-q-text">{plain(q.question)}</p>
            <div className="cn-options">
              {(['A', 'B', 'C', 'D'] as const).map(key => {
                const state = !choice ? undefined : key === m.answer ? 'right' : key === choice ? 'wrong' : 'dim';
                return (
                  <button key={key} type="button" className="cn-option" data-state={state} disabled={Boolean(choice)} onClick={() => pick(m, key)}>
                    <span className="cn-option-key">{key}</span>
                    <span className="cn-option-text">{plain(q.options[key])}</span>
                    {state === 'right' ? <CircleCheck size={19} /> : state === 'wrong' ? <CircleX size={19} /> : null}
                  </button>
                );
              })}
            </div>
            {choice ? (
              <>
                {q.explanation ? <p className="cn-explain-ans"><Lightbulb size={15} aria-hidden /><span>{plain(q.explanation)}</span></p> : null}
                <button type="button" className="cn-btn" onClick={nextQuestion}>
                  {qIndex + 1 < mcqs.length ? t.next : t.seeScore}<ArrowRight size={17} />
                </button>
              </>
            ) : null}
          </div>
        );
      })()}
    </div>
  ) : null;

  /** The quiz entry under the list: opens the quiz in the pane (laptop) or below (phone). */
  const quizEntry = mcqs.length ? (
    <section className="cn-quiz" id="ca-quiz" data-open={quizOpen ? '' : undefined} aria-labelledby="cn-quiz-title">
      <div className="cn-quiz-head">
        <span className="cn-quiz-icon" aria-hidden><Target size={19} /></span>
        <div>
          <h2 id="cn-quiz-title">{t.quizTitle}</h2>
          <p>{t.quizRow(mcqs.length)}</p>
        </div>
        {!quizOpen || wide ? (
          <button type="button" className="cn-btn cn-btn-small" aria-pressed={wide ? quizOpen : undefined} onClick={openQuiz}>
            {t.startQuiz}<ArrowRight size={16} />
          </button>
        ) : null}
      </div>
      {!wide && quizOpen ? quizBody : null}
    </section>
  ) : null;

  /* ── The list of the day's stories ──────────────────────────────────── */
  const pct = allItems.length ? Math.round((readCount / allItems.length) * 100) : 0;
  const topicOptions: TopicOption[] = topicKeys.map(k => {
    const cat = CATEGORY[k] ?? FALLBACK_CATEGORY;
    return { key: k, label: cat[lang], count: topicCounts[k], Icon: cat.Icon, tone: cat.tone };
  });
  const listPanel = (
    <section className="cn-panel" aria-label={t.inThisEdition}>
      <div className="cn-panel-head">
        <div className="cn-count">
          <strong>{t.stories(allItems.length)}</strong>
          <span>{t.minRead(minutes)}</span>
        </div>
        {topicKeys.length > 1 ? (
          <TopicMenu
            options={topicOptions}
            value={topic}
            allLabel={t.allTopics}
            allCount={tag === 'All' ? allItems.length : tagCounts[tag] ?? 0}
            label={t.topics}
            onPick={chooseTopic}
          />
        ) : null}
      </div>
      {phone && items.length ? (
        <button type="button" className="cn-swipe" onClick={() => openShorts(false)}>
          <span className="cn-swipe-ico" aria-hidden><GalleryVerticalEnd size={19} /></span>
          <span className="cn-swipe-copy">
            <strong>{t.swipeCta}</strong>
            <small>{t.swipeSub(items.length)}</small>
          </span>
          <ArrowRight size={17} aria-hidden />
        </button>
      ) : null}
      {signedIn && allItems.length ? <CaNotify commission={commission} lang={lang} place="page" /> : null}
      <div className="cn-progress">
        <div
          className="cn-progress-bar"
          role="progressbar"
          aria-label={t.progress(readCount, allItems.length)}
          aria-valuemin={0}
          aria-valuemax={allItems.length}
          aria-valuenow={readCount}
        >
          <i style={{ width: `${pct}%` }} />
        </div>
        <span>{t.progress(readCount, allItems.length)}</span>
      </div>
      {items.length ? (
        <ol className="cn-list">{items.map(renderRow)}</ol>
      ) : (
        <div className="cn-none">
          <p>{t.noneForFilter}</p>
          <button type="button" className="cn-btn cn-btn-ghost cn-btn-small" onClick={() => chooseTag('All')}>{t.clearFilters}</button>
        </div>
      )}
      {!signedIn && edition?.date ? (
        <a className="cn-archive" href={caMonthPath(edition.date)}>
          {t.monthArchive(formatMonth(edition.date, lang))}<ArrowRight size={15} aria-hidden />
        </a>
      ) : null}
    </section>
  );

  /* ── Reading pane (laptop) ──────────────────────────────────────────── */
  const readingPane = wide ? (
    <div className="cn-pane" ref={pane}>
      {quizOpen && mcqs.length ? (
        <div className="cn-story cn-story-quiz">
          <div className="cn-story-meta">
            <span className="cn-cat cn-cat-quiz"><Target size={14} aria-hidden />{t.quizTitle}</span>
          </div>
          <h2 className="cn-story-title">{t.quizSub}</h2>
          {quizBody}
        </div>
      ) : paneItem ? (
        renderStory(paneItem, 'pane')
      ) : (
        <p className="cn-pane-empty">{t.pickStory}</p>
      )}
    </div>
  ) : null;

  /* ── Body ───────────────────────────────────────────────────────────── */
  const body = loading ? (
    <div className="cn-skel" aria-hidden>
      {[0, 1, 2, 3, 4].map(i => <div key={i} className="cn-skel-row" />)}
    </div>
  ) : failed ? (
    <div className="cn-empty">
      <p>{t.error}</p>
      <button type="button" className="cn-btn" onClick={() => setReloadKey(k => k + 1)}>{t.tryAgain}</button>
    </div>
  ) : !hasItems ? (
    <div className="cn-empty">
      <span className="cn-empty-icon" aria-hidden><Newspaper size={26} /></span>
      <h2>{t.emptyTitle}</h2>
      <p>{t.emptySub}</p>
    </div>
  ) : (
    <div className="cn-layout">
      <div className="cn-side">
        {listPanel}
        {quizEntry}
      </div>
      {readingPane}
    </div>
  );

  /* ── Swipe reader (phone) and the sheets over it ────────────────────── */
  const shortStories: ShortStory[] = phone
    ? items.map(item => {
      const { body: text, englishFallback, cardUi } = textFor(item);
      const cat = CATEGORY[item.category] ?? FALLBACK_CATEGORY;
      return {
        id: item.id,
        tone: cat.tone,
        Icon: cat.Icon,
        category: cat[lang],
        headline: plain(text.headline),
        summary: plain(text.summary),
        facts: text.facts,
        // "Remember" that only repeats the headline's own name adds nothing. Judged
        // on the English card so the Telugu card hides the same one.
        keyFact: text.key_fact && !(item.en.key_fact && keyFactRepeatsHeadline(item.en.key_fact.value, item.en.headline))
          ? text.key_fact
          : null,
        examLine: caExamLine({ tags: item.tags, category: item.category, syllabus: item.en.syllabus }),
        examAngle: text.exam_angle ? plain(text.exam_angle) : null,
        pyqs: item.en.syllabus?.pyqs,
        keyFactLabel: cardUi.keyFact,
        sourceLabel: cardUi.source,
        examAngleLabel: cardUi.tabExam,
        tags: item.tags,
        sources: item.source_names ?? [],
        hasQuiz: mcqs.some(m => m.item_rank === item.rank),
        read: readSet.has(item.id),
        english: englishFallback,
      };
    })
    : [];
  const shortsDate = edition?.date
    ? edition.date === today
      ? `${t.today} · ${formatDate(edition.date, lang, 'chip')}`
      : formatDate(edition.date, lang, 'long')
    : '';
  const sheetItem = readMoreId !== null ? items.find(i => i.id === readMoreId) ?? null : null;
  const inSheet = (content: ReactNode) => (
    <div className="cs-sheet-scroll">
      <div className="cn cn-in-sheet" data-lang={lang} lang={lang === 'te' ? 'te' : 'en'}>{content}</div>
    </div>
  );
  const shorts = phone ? (
    <CaShorts
      key={edition?.date ?? 'none'}
      open={shortsOpen}
      onClose={() => closeShorts(true)}
      lang={lang}
      onLang={changeLang}
      dateLabel={shortsDate}
      stories={shortStories}
      loading={loading}
      labels={{
        title: t.title,
        close: t.closeSwipe,
        readFull: t.readMore,
        quiz: t.quizTile,
        pyqs: n => t.practisePyqs(n),
        share: t.share,
        copied: t.copied,
        swipeHint: t.swipeHint,
        swipeEnd: t.swipeEnd,
        storyOf: t.storyOf,
        endTitle: t.endTitle(edition?.date ? formatDate(edition.date, lang, 'short') : ''),
        progress: t.progress(readCount, allItems.length),
        startQuiz: t.takeQuiz,
        older: olderDate ? t.olderDay(formatDate(olderDate, lang, 'short')) : null,
        seeList: t.seeList,
        loading: t.loadingStories,
      }}
      jump={shortsJump}
      copiedId={copied}
      readCount={readCount}
      total={allItems.length}
      quizCount={mcqs.length}
      onSeen={seeStory}
      onReadMore={readMore}
      onQuiz={openShortsQuiz}
      onPyqs={practise || signIn ? id => {
        const syllabus = items.find(i => i.id === id)?.en.syllabus;
        if (!syllabus) return;
        phCapture('ca_practise_topic', { subject: syllabus.subject, topic: syllabus.topic, signed_in: signedIn, place: 'swipe' });
        if (!signedIn || !practise) signIn?.();
        else practise(syllabus.subject, syllabus.topic);
      } : undefined}
      onShare={id => {
        const item = items.find(i => i.id === id);
        if (item) void share(item, textFor(item).body);
      }}
      onOlder={olderDate ? () => goTo(olderDate) : undefined}
      endExtra={signedIn ? <CaNotify commission={commission} lang={lang} place="reader" /> : null}
    >
      <Sheet open={shortsOpen && readMoreOpen && Boolean(sheetItem)} onOpenChange={o => { if (!o) setReadMoreOpen(false); }}>
        <SheetContent side="bottom" className="cs-sheet z-[960]" overlayClassName="z-[960]" aria-describedby={undefined}>
          {sheetItem ? (
            <>
              <SheetTitle className="sr-only">{plain(textFor(sheetItem).body.headline)}</SheetTitle>
              {inSheet(renderStory(sheetItem, 'sheet'))}
            </>
          ) : null}
        </SheetContent>
      </Sheet>
      {mcqs.length ? (
        <Sheet open={shortsOpen && shortsQuiz} onOpenChange={o => { if (!o) setShortsQuiz(false); }}>
          <SheetContent side="bottom" className="cs-sheet z-[960]" overlayClassName="z-[960]" aria-describedby={undefined}>
            {celebrate ? <Confetti onDone={() => setCelebrate(false)} particleCount={110} /> : null}
            {inSheet(
              <div className="cn-story cn-story-quiz">
                <div className="cn-story-meta">
                  <span className="cn-cat cn-cat-quiz"><Target size={14} aria-hidden />{t.quizTitle}</span>
                </div>
                <SheetTitle className="cn-story-title">{t.quizSub}</SheetTitle>
                {quizBody}
              </div>,
            )}
          </SheetContent>
        </Sheet>
      ) : null}
    </CaShorts>
  ) : null;

  /* ── Page ───────────────────────────────────────────────────────────── */
  return (
    <div className="cn" ref={root} data-wide={wide ? '' : undefined} data-lang={lang} lang={lang === 'te' ? 'te' : 'en'}>
      {celebrate && !shortsOpen && <Confetti onDone={() => setCelebrate(false)} particleCount={110} />}

      {header}
      {toolbar}

      {edition?.preview ? (
        <div className="cn-preview">
          <strong>Preview</strong> — only admins see this.
          {edition.status !== 'published' ? ' Not published yet.' : ''}
          {edition.stats && typeof edition.stats === 'object' ? (
            <span className="cn-preview-stats">
              {['candidates', 'shortlisted', 'written', 'cards', 'national_cards', 'state_cards', 'context_cards', 'telugu_cards', 'mcqs', 'cost_inr']
                .filter(k => edition.stats?.[k] !== undefined)
                .map(k => `${k.replace('_', ' ')}: ${String(edition.stats?.[k])}`)
                .join(' · ')}
              {Array.isArray(edition.stats.write_errors) && edition.stats.write_errors.length
                ? ` · writing batches failed: ${edition.stats.write_errors.length}`
                : ''}
            </span>
          ) : null}
          {edition.error ? <span className="cn-preview-stats">Build problem: {edition.error}</span> : null}
        </div>
      ) : null}

      {body}

      {hasItems ? <p className="cn-method">{t.howWeBuild}</p> : null}
      {shorts}
    </div>
  );
}

export default CurrentAffairsView;
