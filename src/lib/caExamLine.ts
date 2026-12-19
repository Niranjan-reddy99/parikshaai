/* The one-line "where this sits in your syllabus" shown on each current affairs
   card, e.g. "TGPSC Gr-I P-III · Gr-II P-II · UPSC GS-II".

   Built from the card's exam tags and its question-bank syllabus area, never
   written by the AI, so a paper number can only be one we have checked:
   - TGPSC Group-I Mains papers and Group-II papers: TGPSC notifications
     02/2024 (Group-I) and 28/2022 (Group-II), scheme of examination.
   - UPSC GS papers: the CSE Mains scheme (GS-I history, geography, society;
     GS-II polity, governance, international relations, welfare; GS-III
     economy, science, environment, security, disaster management).
   - APPSC: paper numbers are not shown until checked against the current
     APPSC notification; the line says "Gr-I & II Mains" only. */

type Papers = { tgG1?: string; tgG2?: string; upsc?: string };

/** By question-bank subject; a topic entry below overrides its subject. */
const BY_SUBJECT: Record<string, Papers> = {
  Polity: { tgG1: 'P-III', tgG2: 'P-II', upsc: 'GS-II' },
  Economy: { tgG1: 'P-IV', tgG2: 'P-III', upsc: 'GS-III' },
  Environment: { tgG1: 'P-IV', upsc: 'GS-III' },
  Geography: { tgG1: 'P-II', upsc: 'GS-I' },
  History: { tgG1: 'P-II', tgG2: 'P-II', upsc: 'GS-I' },
  'Science & Technology': { tgG1: 'P-V', upsc: 'GS-III' },
  'Social Issues': { tgG1: 'P-III', tgG2: 'P-II', upsc: 'GS-II' },
};

const BY_TOPIC: Record<string, Papers> = {
  'Telangana Movement': { tgG1: 'P-VI', tgG2: 'P-IV' },
  'Women & Child Welfare': { tgG1: 'P-III', tgG2: 'P-II', upsc: 'GS-I' },
  'Rural Development': { tgG1: 'P-IV', tgG2: 'P-III', upsc: 'GS-III' },
  'Art, Culture & Heritage': { tgG1: 'P-II', tgG2: 'P-II', upsc: 'GS-I' },
};

/** When the card has no syllabus area, its news category decides the UPSC paper. */
const UPSC_BY_CATEGORY: Record<string, string> = {
  international: 'GS-II',
  polity: 'GS-II',
  schemes: 'GS-II',
  economy: 'GS-III',
  environment: 'GS-III',
  science: 'GS-III',
  defence: 'GS-III',
  reports: 'GS-II',
};

export interface ExamLineInput {
  tags: string[];
  category?: string;
  syllabus?: { subject?: string; topic?: string } | null;
}

export function caExamLine({ tags, category, syllabus }: ExamLineInput): string | null {
  const has = (t: string) => tags.includes(t) || (t === 'TGPSC' && tags.includes('TSPSC'));
  const papers: Papers = {
    ...(syllabus?.subject ? BY_SUBJECT[syllabus.subject] : undefined),
    ...(syllabus?.topic ? BY_TOPIC[syllabus.topic] : undefined),
  };
  if (!papers.upsc && category && UPSC_BY_CATEGORY[category]) papers.upsc = UPSC_BY_CATEGORY[category];

  const parts: string[] = [];
  if (has('TGPSC')) {
    const tg = [papers.tgG1 && `Gr-I ${papers.tgG1}`, papers.tgG2 && `Gr-II ${papers.tgG2}`].filter(Boolean);
    parts.push(tg.length ? `TGPSC ${tg.join(' · ')}` : 'TGPSC Prelims');
  }
  if (has('APPSC')) parts.push('APPSC Gr-I & II Mains');
  if (has('UPSC')) parts.push(papers.upsc ? `UPSC ${papers.upsc}` : 'UPSC Prelims');
  if (has('Police')) parts.push('Police Prelims');
  return parts.length ? parts.join(' · ') : null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** A "Remember" value that only repeats the headline (e.g. the scheme's own name)
    teaches nothing new, so the card leaves it out. Short values such as a year or
    an amount stay even when the headline has them: they are what gets asked. */
export function keyFactRepeatsHeadline(value: string, headline: string): boolean {
  const words = norm(value).split(' ').filter(Boolean);
  if (words.length < 3) return false;
  // Word by word, so "Telangana School Education Charitable Trust" matches
  // "Telangana Sets Up School Education Charitable Trust to ...".
  const inHeadline = new Set(norm(headline).split(' '));
  return words.filter(w => inHeadline.has(w)).length / words.length >= 0.8;
}
