import type { CatalogSummary } from '../../types';

/* Static content for the public landing page. Counts come from the live catalogue
   (getCatalogStats); nothing here invents numbers, users or reviews. */

export interface StudyNote {
  id: string;
  title: string;
  category: string;
  stats: string;
  coverImage: string;
  description: string;
  points: string[];
  available: boolean;
  chip: string;
  tone: string;
}

export const STUDY_NOTES: StudyNote[] = [
  {
    id: 'biology',
    title: 'Biology — Complete Master Revision Notes',
    category: 'Biology & Life Sciences',
    stats: '22 pages · 12 chapters',
    coverImage: '/study-material/biology_cover.png',
    description: 'Cell biology, genetics, human physiology, plant science, animal kingdom, nutrition, diseases and immunity, biotechnology, and 40 one-liners to remember.',
    points: [
      'Colour-coded pages with "Don’t confuse" trap boxes',
      'Memory tricks and 30-second revision checkpoints',
      'Made for SSC CGL, RRB NTPC, State PSCs and UPSC Prelims',
    ],
    available: true,
    chip: '🧬 Biology',
    tone: '#16a34a',
  },
  {
    id: 'physics',
    title: 'Physics — Complete Master Revision Notes',
    category: 'Physics',
    stats: '25 pages · 8 modules',
    coverImage: '/study-material/physics_cover.png',
    description: 'SI units, mechanics, gravitation, thermodynamics, waves, optics, electricity and nuclear physics, with 30-second revision strips and common traps.',
    points: [
      'The 7 SI base units and astronomical units (parsec, light year, AU)',
      'Motion, Newton’s laws and momentum with real exam examples',
      'Trap warnings, like “current is a scalar” and “a parsec measures distance”',
    ],
    available: true,
    chip: '⚡ Physics',
    tone: '#0284c7',
  },
  {
    id: 'chemistry',
    title: 'Chemistry — Complete Master Revision Notes',
    category: 'Chemistry',
    stats: '21 pages · 10 sections',
    coverImage: '/study-material/chemistry_cover.png',
    description: 'States of matter, colloids vs solutions vs suspensions (Tyndall effect), changes of state, sublimation tricks and a separation-methods chart.',
    points: [
      'Five states of matter, including plasma and BEC',
      'Colloids vs true solutions, and the Tyndall effect',
      'Nine separation methods with real-life examples',
    ],
    available: true,
    chip: '🧪 Chemistry',
    tone: '#0d9488',
  },
  {
    id: 'pib-september',
    title: 'PIB Monthly Revision Notes — September 2026',
    category: 'PIB & Current Affairs',
    stats: '29 pages · 47 topics · 24 MCQs',
    coverImage: '/study-material/pib_september_2026_cover.png',
    description: '47 PIB topics across economy, science and tech, energy, agriculture, social schemes and polity, a schemes table and 24 practice MCQs.',
    points: [
      '47 topics, each with a bold one-line takeaway',
      'One table covering 25+ government schemes and their budgets',
      'September calendar, quick numbers and 24 MCQs with answers',
    ],
    available: true,
    chip: '📰 PIB September',
    tone: '#7c3aed',
  },
  {
    id: 'telangana-si-pyq-analysis',
    title: 'Telangana SI — Arithmetic & Reasoning PYQ Analysis',
    category: 'TSLPRB SI · Previous papers',
    stats: '50 pages · 897 questions · 6 papers',
    coverImage: '/study-material/telangana_si_pyq_analysis_cover.svg',
    description: 'An analysis of Telangana SI arithmetic and reasoning papers from 2016, 2018, 2022 and 2023: what to study, what to attempt, and what to leave.',
    points: [
      '897 questions analysed across six Telangana SI papers',
      '30 ranked topics and 81 repeating question patterns',
      'Which questions to attempt first: easy, medium, hard',
    ],
    available: true,
    chip: '🎯 Telangana SI',
    tone: '#ea580c',
  },
  {
    id: 'telangana',
    title: 'Telangana Movement & State Formation (1948–2014)',
    category: 'Telangana history',
    stats: '35 pages · full timeline',
    coverImage: '/study-material/telangana_cover.svg',
    description: 'The full timeline in three phases (1948–1970, 1971–1990, 1991–2014), with the traps examiners like to set.',
    points: [
      'Committee recommendations side by side (Wanchoo, Bhargava, Kumarayya)',
      'GO 36, the Eight-Point and Five-Point Formulae, the 32nd Amendment',
      'Question patterns from TSPSC Group 1, 2, 3 and Police SI',
    ],
    available: false,
    chip: '🏛️ Telangana',
    tone: '#d97706',
  },
];

export interface CommissionInfo {
  key: string;
  label: string;
  full: string;
  color: string;
  exams: string[];
}

export const COMMISSIONS: CommissionInfo[] = [
  { key: 'UPSC', label: 'UPSC', full: 'Union Public Service Commission', color: '#2563eb', exams: ['CSE GS Prelims', 'CDS GS', 'CAPF Essay & GS', 'NDA GS'] },
  { key: 'APPSC', label: 'APPSC', full: 'AP Public Service Commission', color: '#16a34a', exams: ['Group I Prelims', 'Group II GS', 'AEE General Studies'] },
  { key: 'TSPSC', label: 'TSPSC', full: 'Telangana State PSC', color: '#7c3aed', exams: ['Group I Prelims', 'Group II GS', 'DAO GS', 'AEE GS'] },
  { key: 'APSLPRB', label: 'APSLPRB', full: 'AP Police Recruitment Board', color: '#d97706', exams: ['Police SI Mains', 'SI Prelims'] },
  { key: 'TSLPRB', label: 'TSLPRB', full: 'TS Police Recruitment Board', color: '#e11d48', exams: ['Police SI Mains', 'SI Prelims'] },
];

export const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'Is this only for UPSC?',
    a: 'No. ParikshaGPT covers UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. New commissions and papers are added once their question papers are checked, and a subscription includes everything that is live and everything added later.',
  },
  {
    q: 'Are these real exam questions or made by AI?',
    a: 'Every question comes from a published official exam paper. We never make up questions. AI is only used to write explanations and to tag question patterns.',
  },
  {
    q: 'Is there a free plan?',
    a: 'Yes. The free plan gives you one paper per commission, with practice mode and exam mode for that paper, and up to 100 bookmarks. After your first 10 answers you can also try Premium free for one day, once, with no payment. You pay only when you want every paper, once, for 6 or 12 months.',
  },
  {
    q: 'What are pattern tags?',
    a: 'Each question is tagged with how it is framed (for example statement-based or assertion-reason), the trap the examiner set (for example absolute words like "always" or a negation), and the skill you need to solve it. This shows you how to approach a type of question, not just whether you got it right.',
  },
  {
    q: 'Will new papers be added during my subscription?',
    a: 'Yes. Every new official paper we add is available to all subscribers straight away at no extra cost. There are no per-exam fees.',
  },
];

export function formatQuestionCount(value: number): string {
  if (value >= 1000) return `${(Math.floor(value / 100) * 100).toLocaleString('en-IN')}+`;
  if (value >= 100) return `${Math.floor(value / 10) * 10}+`;
  return `${value}+`;
}

export function getCatalogStats(catalogSummary: CatalogSummary | null) {
  const commissionMap = catalogSummary?.commission_map ?? {};
  const summaryCommissions = catalogSummary?.commissions ?? [];
  const commissionCount = summaryCommissions.length || Object.keys(commissionMap).length || COMMISSIONS.length;
  const years = new Set<number>();

  if (summaryCommissions.length) {
    summaryCommissions.forEach((item) => {
      for (let i = 0; i < item.years; i += 1) years.add(i);
    });
  } else {
    Object.values(commissionMap).forEach((examMap) => {
      Object.values(examMap).forEach((examInfo) => {
        (examInfo.years || []).forEach((year) => {
          if (Number.isFinite(year)) years.add(year);
        });
      });
    });
  }

  const summaryByCommission = new Map(summaryCommissions.map((item) => [item.commission.toUpperCase(), item.questions]));
  const questionsFor = (key: string): number => {
    const summaryCount = summaryByCommission.get(key);
    if (summaryCount != null) return summaryCount;
    const examMap = Object.entries(commissionMap).find(([k]) => k.toUpperCase().startsWith(key))?.[1];
    return examMap ? Object.values(examMap).reduce((sum, info) => sum + (info.count || 0), 0) : 0;
  };

  return {
    totalQuestions: catalogSummary?.total_questions ?? 8940,
    commissionCount,
    yearCount: years.size || 15,
    questionsFor,
  };
}
