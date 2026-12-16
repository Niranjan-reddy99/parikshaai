// Police SI papers listed on /police-si-pyq, used by both the React page and the
// static prerender (scripts/generate-seo-pages.ts).
//
// Each paper links to its static page, /papers/<slug>. The slug must be made the
// same way scripts/generate-paper-pages.ts makes it: slugify(`${examName} ${year}`),
// with examName exactly as stored in questions.exam_name. If a paper is renamed or
// removed in the database, update this list too, or the link will 404.
//
// Counts and key status were read from the database on 2026-12-16.

import { PREMIUM_PLANS } from './pricing';

export interface PolicePaper {
  /** questions.exam_name, exactly. */
  examName: string;
  year: number;
  /** What the student sees in the table. */
  label: string;
  questions: number;
  /** true when the answers come from the board's final key. */
  officialKey: boolean;
}

export interface PolicePaperGroup {
  id: string;
  title: string;
  note: string;
  papers: PolicePaper[];
}

export const paperSlug = (examName: string, year: number): string =>
  `${examName} ${year}`.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const paperHref = (p: Pick<PolicePaper, 'examName' | 'year'>): string => `/papers/${paperSlug(p.examName, p.year)}`;

export const POLICE_SI_PAPER_GROUPS: PolicePaperGroup[] = [
  {
    id: 'ts-si-prelims',
    title: 'TS SI Prelims (TSLPRB)',
    note: 'Preliminary written test: 200 questions in 3 hours, Arithmetic & Reasoning plus General Studies.',
    papers: [
      { examName: 'TSLPRB SI Prelims General Studies', year: 2022, label: 'TS SI Prelims 2022', questions: 200, officialKey: false },
      { examName: 'TSLPRB SI Prelims Arithmetic & Reasoning', year: 2018, label: 'TS SI Prelims 2018', questions: 199, officialKey: false },
      { examName: 'TSLPRB SI Prelims General Studies', year: 2016, label: 'TS SI Prelims 2016', questions: 200, officialKey: false },
    ],
  },
  {
    id: 'ts-si-mains-arithmetic',
    title: 'TS SI Mains: Arithmetic & Reasoning (TSLPRB)',
    note: 'Final written exam paper on Arithmetic and Test of Reasoning / Mental Ability.',
    papers: [
      { examName: 'TSLPRB SI Mains Arithmetic & Reasoning', year: 2023, label: 'TS SI Mains Arithmetic & Reasoning 2023', questions: 200, officialKey: false },
      { examName: 'TSLPRB SI Mains Arithmetic & Reasoning', year: 2018, label: 'TS SI Mains Arithmetic & Reasoning 2018', questions: 199, officialKey: false },
      { examName: 'TSLPRB SI Mains Arithmetic & Reasoning', year: 2016, label: 'TS SI Mains Arithmetic & Reasoning 2016', questions: 200, officialKey: false },
    ],
  },
  {
    id: 'ts-si-mains-gs',
    title: 'TS SI Mains: General Studies (TSLPRB)',
    note: 'Final written exam paper on General Studies.',
    papers: [
      { examName: 'TSLPRB SI MAINS GS', year: 2023, label: 'TS SI Mains General Studies 2023', questions: 200, officialKey: true },
      { examName: 'TSLPRB SI MAINS GS', year: 2018, label: 'TS SI Mains General Studies 2018', questions: 199, officialKey: true },
      { examName: 'TSLPRB SI MAINS GS', year: 2016, label: 'TS SI Mains General Studies 2016', questions: 198, officialKey: true },
    ],
  },
  {
    id: 'ap-si',
    title: 'AP SI (APSLPRB)',
    note: 'Andhra Pradesh Police Sub-Inspector papers.',
    papers: [
      { examName: 'APSLPRB SI MAINS', year: 2023, label: 'AP SI Mains 2023', questions: 200, officialKey: true },
      { examName: 'APSLPRB SI PRELIMS GS', year: 2018, label: 'AP SI Prelims General Studies 2018', questions: 100, officialKey: true },
    ],
  },
];

/** Constable papers: linked from the SI page for students writing both. */
export const POLICE_CONSTABLE_PAPERS: PolicePaper[] = [
  { examName: 'TSLPRB Constable Prelims', year: 2022, label: 'TS Constable Prelims 2022', questions: 200, officialKey: false },
  { examName: 'TSLPRB Constable Prelims', year: 2018, label: 'TS Constable Prelims 2018', questions: 200, officialKey: false },
  { examName: 'TSLPRB Constable Mains', year: 2022, label: 'TS Constable Mains 2022', questions: 200, officialKey: false },
  { examName: 'TSLPRB Constable Mains', year: 2018, label: 'TS Constable Mains 2018', questions: 184, officialKey: false },
];

export const POLICE_SI_PAPER_COUNT = POLICE_SI_PAPER_GROUPS.reduce((n, g) => n + g.papers.length, 0);
export const POLICE_SI_QUESTION_COUNT = POLICE_SI_PAPER_GROUPS.reduce(
  (n, g) => n + g.papers.reduce((m, p) => m + p.questions, 0),
  0,
);

/** Questions per subject across all SI papers above (database, 2026-12-16). */
export const POLICE_SI_TOPICS: { subject: string; questions: number }[] = [
  { subject: 'Quantitative Aptitude (Arithmetic)', questions: 497 },
  { subject: 'Logical Reasoning', questions: 384 },
  { subject: 'History', questions: 312 },
  { subject: 'Geography', questions: 185 },
  { subject: 'Science & Technology', questions: 152 },
  { subject: 'Current Affairs', questions: 143 },
  { subject: 'Polity', questions: 128 },
  { subject: 'Economy', questions: 97 },
];

export const POLICE_SI_TELUGU_LINE = 'తెలంగాణ, ఏపీ ఎస్ఐ పాత ప్రశ్నపత్రాలు సమాధానాలు, వివరణలతో. ఉచితంగా ప్రాక్టీస్ మొదలుపెట్టండి.';

export const POLICE_SI_FAQS: { q: string; a: string }[] = [
  {
    q: 'Which TS SI and AP SI previous papers can I practise here?',
    a: 'TS SI Prelims 2016, 2018 and 2022; TS SI Mains Arithmetic & Reasoning 2016, 2018 and 2023; TS SI Mains General Studies 2016, 2018 and 2023; AP SI Prelims General Studies 2018 and AP SI Mains 2023. TS Constable Prelims and Mains (2018 and 2022) are also available.',
  },
  {
    q: 'Do the papers come with answers?',
    a: 'Yes. Every question has an answer and an explanation. For TS SI Mains General Studies (2016, 2018, 2023) and both AP SI papers, the answers follow the board’s final key. For the other papers we worked out the key ourselves, and the app marks those answers as unofficial. Questions the board deleted are marked as deleted and not scored.',
  },
  {
    q: 'Can I download the TS SI previous papers as a PDF?',
    a: 'No. The papers are for practice online: answer each question, see if you were right, and read why. You can practise topic by topic or take a full paper in timed exam mode.',
  },
  {
    q: 'Is the TS SI previous paper free?',
    a: `Each paper has a free page with sample solved questions. One full TSLPRB paper and one full APSLPRB paper are free to practise after you sign in. Premium opens every paper for ${PREMIUM_PLANS.half_yearly.price} for 6 months.`,
  },
  {
    q: 'Are the questions in Telugu?',
    a: 'Not yet. The questions and explanations are in English.',
  },
  {
    q: 'Which subjects come most often in Police SI papers?',
    a: 'Across the SI papers here, Arithmetic and Reasoning together make up about 4 in 10 questions. In General Studies, History comes most often, followed by Geography, Science & Technology, Current Affairs and Polity.',
  },
  {
    q: 'Can I practise on my phone?',
    a: 'Yes. The website works on phones, and there is an Android app.',
  },
];
