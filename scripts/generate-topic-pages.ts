/**
 * Runs after generate-paper-pages.ts. Writes one public page per syllabus topic,
 * one per subject, and an index, so students who search by topic find us:
 *
 *   dist/questions.html                     → /questions
 *   dist/questions/<subject>.html           → /questions/<subject>
 *   dist/questions/<subject>/<topic>.html   → /questions/<subject>/<topic>
 *
 * Firebase Hosting has `cleanUrls: true`, so these addresses serve the .html files
 * without rewrites. Like the paper pages they are plain static HTML: fast, and they
 * never load the app.
 *
 * Each topic page shows how often the topic was asked, in which papers and years,
 * its sub-topics, and up to 20 real previous-year questions with answers and
 * explanations, spread across exams. The rest stay in the app.
 *
 * Data: GET /meta/topic-pages (backend/routers/topic_pages.py). If it cannot be
 * reached (for example the backend has not been deployed yet), the script logs a
 * warning and exits without failing the build.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseExamName } from '../src/lib/examUtils';
import { PREMIUM_PLANS } from '../src/lib/pricing';
import { SITE_URL, esc, shell } from './static-page';
import {
  HUB_CSS, SAMPLE_JS, fetchJson, isSample, prettyExamName, renderSample, slugify, type Sample,
} from './question-html';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const DEFAULT_API_URL = 'https://api.parikshagpt.in';
const MAX_SAMPLES = 20;

type Format = 'statement' | 'howMany' | 'match' | 'assertion' | 'direct';

interface TopicSample extends Sample {
  exam_name: string;
  exam_year: number;
}

interface ApiTopic {
  subject: string;
  topic: string;
  total: number;
  first_year: number | null;
  last_year: number | null;
  papers: { exam_name: string; exam_year: number; count: number }[];
  subtopics: { name: string; count: number }[];
  formats: Record<Format, number>;
  samples: TopicSample[];
}

export interface Topic {
  subject: string;
  subjectSlug: string;
  name: string;
  slug: string;
  path: string;
  total: number;
  firstYear: number | null;
  lastYear: number | null;
  papers: { examName: string; year: number; count: number; title: string; href: string | null; board: string }[];
  boards: string[];
  subtopics: { name: string; count: number }[];
  statementLike: number;
  samples: TopicSample[];
}

// ── Pure helpers (tested) ─────────────────────────────────────

const BOARD_LABEL: Record<string, string> = {
  TSPSC: 'TSPSC (TGPSC)', TSLPRB: 'TSLPRB', APPSC: 'APPSC', APSLPRB: 'APSLPRB', UPSC: 'UPSC', AP: 'AP High Court',
};

export function boardOf(examName: string): string {
  const { commission } = parseExamName(examName);
  return commission || 'Other';
}

export function yearsSpan(first: number | null, last: number | null): string {
  if (!first || !last) return '';
  return first === last ? `${first}` : `${first}–${last}`;
}

/** Turns the API list into page data. `paperExists(slug)` says whether /papers/<slug> was written. */
export function toTopics(api: unknown, paperExists: (slug: string) => boolean): Topic[] {
  if (!Array.isArray(api)) return [];
  const topics: Topic[] = [];
  const used = new Set<string>();
  for (const a of api as ApiTopic[]) {
    if (!a || typeof a.subject !== 'string' || typeof a.topic !== 'string' || !(a.total > 0)) continue;
    const samples = (Array.isArray(a.samples) ? a.samples : [])
      .filter((s): s is TopicSample => isSample(s) && typeof s.exam_name === 'string' && Number.isInteger(s.exam_year))
      .slice(0, MAX_SAMPLES);
    if (samples.length === 0) continue;
    const subjectSlug = slugify(a.subject);
    const slug = slugify(a.topic);
    const path = `/questions/${subjectSlug}/${slug}`;
    if (!subjectSlug || !slug || used.has(path)) continue;
    used.add(path);
    const papers = (Array.isArray(a.papers) ? a.papers : [])
      .filter(p => p && typeof p.exam_name === 'string' && Number.isInteger(p.exam_year) && p.count > 0)
      .map(p => {
        const examName = p.exam_name.trim().replace(/\s+/g, ' ');
        const paperSlug = slugify(`${examName} ${p.exam_year}`);
        return {
          examName, year: p.exam_year, count: p.count,
          title: `${prettyExamName(examName)} ${p.exam_year}`,
          href: paperExists(paperSlug) ? `/papers/${paperSlug}` : null,
          board: boardOf(examName),
        };
      });
    const boardCounts = new Map<string, number>();
    for (const p of papers) boardCounts.set(p.board, (boardCounts.get(p.board) ?? 0) + p.count);
    const f = a.formats || ({} as Record<Format, number>);
    topics.push({
      subject: a.subject, subjectSlug, name: a.topic, slug, path,
      total: a.total,
      firstYear: a.first_year ?? null, lastYear: a.last_year ?? null,
      papers,
      boards: [...boardCounts.entries()].sort((x, y) => y[1] - x[1]).map(([b]) => b),
      subtopics: Array.isArray(a.subtopics) ? a.subtopics.filter(s => s && typeof s.name === 'string' && s.count > 0) : [],
      statementLike: (Number(f.statement) || 0) + (Number(f.howMany) || 0) + (Number(f.match) || 0) + (Number(f.assertion) || 0),
      samples,
    });
  }
  return topics.sort((x, y) => x.subject.localeCompare(y.subject) || y.total - x.total || x.name.localeCompare(y.name));
}

export function boardsText(boards: string[], max = 3): string {
  const names = boards.slice(0, max).map(b => (b === 'TSPSC' ? 'TSPSC/TGPSC' : b === 'AP' ? 'AP High Court' : b));
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export function topicTitle(t: Topic): string {
  return `${t.name} MCQs with Answers: ${t.total} Previous Year Questions${t.boards.length ? ` (${boardsText(t.boards, 2)})` : ''}`;
}

const pct = (n: number, total: number) => Math.round((n / Math.max(1, total)) * 100);

// ── HTML ─────────────────────────────────────────────────────

const TOPIC_CSS = `
.sub-list{display:flex;flex-wrap:wrap;gap:8px;list-style:none;margin:0;padding:0}
.sub-list li{padding:6px 12px;border-radius:99px;background:var(--page);border:1px solid var(--line);font-size:14px;font-weight:650}
.sub-list li em{font-style:normal;color:var(--ink-3);font-weight:500;margin-left:6px}
.q-src a{color:var(--ink-3)}
.topic-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;list-style:none;margin:0;padding:0}
.topic-grid a{display:block;height:100%;padding:13px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card);text-decoration:none;color:var(--ink);font-weight:700}
.topic-grid a small{display:block;color:var(--ink-3);font-weight:500;font-size:13px;margin-top:2px}
.subject-block{margin:0 0 22px}
.subject-block h2 a{color:var(--ink);text-decoration:none}
`;

const PRACTISE_LINE = `Sign in free with Google in one tap. Practise topic-wise and as timed papers, with an explanation for every answer. One full paper from each exam board is free; Premium opens everything for ${PREMIUM_PLANS.half_yearly.price} for 6 months.`;

function practiseBox(heading: string, line: string, where: string, href = '/', label = 'Start practising free'): string {
  return `<div class="practise-box" data-where="${where}"><div><b>${esc(heading)}</b><p>${line}</p></div><a class="btn" href="${esc(href)}" data-practise="${where}">${esc(label)}</a></div>`;
}

/** What a topic page says about the rest of the topic: the questions shown are free, all of them come with Premium. */
export function topicOfferLine(shown: number, total: number): string {
  return `The ${shown} questions on this page are free. All ${total}, topic-wise with explanations, come with Premium (${PREMIUM_PLANS.half_yearly.price} for 6 months). Sign in with Google first; that is free.`;
}

/**
 * The topic's practice inside the app. A signed-out visitor is asked to sign in for
 * this topic first; `from` brings them back here if they close sign-in. `total` and
 * `free` (how many questions this page showed for free) let the app tell a free
 * student what Premium adds for this topic (src/lib/paperIntent.ts, topics section).
 */
export function topicPracticeHref(t: Pick<Topic, 'subject' | 'name' | 'path' | 'total'>, free?: number): string {
  const q = new URLSearchParams({ subject: t.subject, topic: t.name, from: t.path, total: String(t.total) });
  if (free && free > 0) q.set('free', String(free));
  return `/practice-topic?${q.toString()}`;
}

function sourceLine(s: TopicSample): string {
  const title = `${prettyExamName(s.exam_name)} ${s.exam_year}`;
  const slug = slugify(`${s.exam_name.trim().replace(/\s+/g, ' ')} ${s.exam_year}`);
  const label = `Asked in ${esc(title)}${s.question_number ? `, Q${s.question_number}` : ''}`;
  return existsSync(join(DIST_DIR, 'papers', `${slug}.html`)) ? `<a href="/papers/${slug}">${label}</a>` : label;
}

function crumbs(items: { name: string; href?: string }[]): { html: string; ld: object } {
  const html = `<nav class="crumbs" aria-label="Breadcrumb">${items
    .map(i => (i.href ? `<a href="${i.href}">${esc(i.name)}</a>` : esc(i.name))).join(' › ')}</nav>`;
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.name, ...(i.href ? { item: `${SITE_URL}${i.href}` } : {}) })),
  };
  return { html, ld };
}

function faqBlock(faqs: [string, string][]): { html: string; ld: object } {
  return {
    html: `<section class="card faq"><h2>Common questions</h2>${faqs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>`,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  };
}

export function renderTopicPage(t: Topic, all: Topic[]): string {
  const span = yearsSpan(t.firstYear, t.lastYear);
  const top = t.papers[0];
  const href = topicPracticeHref(t, t.samples.length);
  const offer = topicOfferLine(t.samples.length, t.total);
  const boards = boardsText(t.boards);
  const lead =
    `ParikshaGPT has ${t.total} previous year questions on ${t.name} (${t.subject}), asked in ${t.papers.length} paper${t.papers.length === 1 ? '' : 's'}` +
    (boards ? ` of ${boards}` : '') + (span ? ` between ${span}` : '') + '. ' +
    `Below are ${t.samples.length} of them, free, with answers and explanations, taken from different exams and years.`;

  const c = crumbs([
    { name: 'Home', href: '/' },
    { name: 'Practice questions', href: '/questions' },
    { name: t.subject, href: `/questions/${t.subjectSlug}` },
    { name: t.name },
  ]);

  const subtopics = t.subtopics.length
    ? `<section class="card"><h2>What is asked inside ${esc(t.name)}</h2><p class="sub">Sub-topics with more than one question.</p><ul class="sub-list">${t.subtopics
      .map(s => `<li>${esc(s.name)}<em>${s.count}</em></li>`).join('')}</ul></section>`
    : '';

  const paperRows = t.papers.slice(0, 15).map(p =>
    `<tr><td>${p.href ? `<a href="${p.href}">${esc(p.title)}</a>` : esc(p.title)}<small>${esc(BOARD_LABEL[p.board] ?? p.board)}</small></td><td class="n">${p.count}</td></tr>`).join('');
  const papersCard = `<section class="card"><h2>Which papers asked ${esc(t.name)}</h2><p class="sub">Number of questions on this topic in each paper${t.papers.length > 15 ? ' (top 15 shown)' : ''}.</p><table class="paper-table"><thead><tr><th>Paper</th><th style="text-align:right">Questions</th></tr></thead><tbody>${paperRows}</tbody></table></section>`;

  const samples = t.samples.map((s, i) => renderSample(s, i, sourceLine(s))).join('\n');

  const related = all.filter(o => o.subject === t.subject && o.path !== t.path).slice(0, 12);
  const relatedHtml = related.length
    ? `<section class="card"><h2>More ${esc(t.subject)} topics</h2><ul class="links">${related
      .map(o => `<li><a href="${o.path}">${esc(o.name)}<small>${o.total} questions</small></a></li>`).join('')}</ul></section>`
    : '';

  const faqs: [string, string][] = [
    [`How many ${t.name} questions have been asked in previous exams?`,
      `ParikshaGPT has ${t.total} ${t.name} questions from ${t.papers.length} previous year papers${boards ? ` of ${boards}` : ''}${span ? `, from ${span}` : ''}.`],
    ...(top ? [[`Which exam asked the most ${t.name} questions?`,
      `${top.title} had ${top.count} question${top.count === 1 ? '' : 's'} on ${t.name}.`] as [string, string]] : []),
    ...(t.statementLike > 0 ? [[`How are ${t.name} questions usually framed?`,
      `${pct(t.statementLike, t.total)}% of them are statement-based, match-the-following or assertion-reason questions; the rest ask for one direct answer.`] as [string, string]] : []),
    [`Where can I practise ${t.name} MCQs online?`,
      `The ${t.samples.length} questions on this page are free to solve. All ${t.total} ${t.name} questions, topic-wise with an explanation for each answer, come with ParikshaGPT Premium (${PREMIUM_PLANS.half_yearly.price} for 6 months). Sign-in with Google is free.`],
  ];
  const faq = faqBlock(faqs);

  const body = `
${c.html}
<h1>${esc(t.name)} MCQs with answers: ${t.total} previous year questions</h1>
<p class="lead">${esc(lead)}</p>
<p class="hub-link"><a href="/questions/${t.subjectSlug}">All ${esc(t.subject)} topics →</a></p>
${practiseBox(`Practise all ${t.total} ${t.name} questions`, offer, 'top', href, `Get all ${t.total} questions`)}
<div class="tiles">
  <div class="tile"><b>${t.total}</b><small>Questions on this topic</small></div>
  <div class="tile"><b>${t.papers.length}</b><small>Papers that asked it</small></div>
  <div class="tile"><b>${esc(span || '–')}</b><small>Years</small></div>
  <div class="tile"><b>${pct(t.statementLike, t.total)}%</b><small>Statement, match or assertion</small></div>
</div>
${subtopics}
<section><h2 style="margin:26px 0 4px">${t.samples.length} solved ${esc(t.name)} questions</h2><p class="lead" style="font-size:15px">Real questions from past papers, free to solve. Tap an option to check your answer; the explanation opens below.</p>${samples}</section>
<template id="practise-nudge">${practiseBox(`Practise all ${t.total} ${t.name} questions`, offer, 'nudge', href, `Get all ${t.total} questions`)}</template>
${papersCard}
<section class="cta">
  <h2>Get all ${t.total} ${esc(t.name)} questions</h2>
  <p>${esc(`Premium opens all ${t.total} questions on ${t.name}, topic-wise with explanations, plus every other topic and full timed papers, for ${PREMIUM_PLANS.half_yearly.price} for 6 months. Sign-in with Google is free.`)}</p>
  <div class="cta-row"><a class="btn" href="${esc(href)}" data-practise="bottom">Get all ${t.total} questions</a><a class="btn btn-ghost" href="/papers">Solved papers</a></div>
</section>
${relatedHtml}
${faq.html}
`;

  const description = `${t.total} ${t.name} previous year questions${boards ? ` from ${boards}` : ''} exams${span ? ` (${span})` : ''}, with ${t.samples.length} solved MCQs, answers and explanations. Free practice on ParikshaGPT.`;

  const quiz = {
    '@context': 'https://schema.org',
    '@type': 'Quiz',
    name: `${t.name} previous year questions`,
    about: { '@type': 'Thing', name: t.name },
    educationalLevel: 'Competitive exam',
    inLanguage: 'en',
    hasPart: t.samples.slice(0, 10).map(s => ({
      '@type': 'Question',
      eduQuestionType: 'Multiple choice',
      text: s.question_text.trim(),
      acceptedAnswer: { '@type': 'Answer', text: `${s.answer}. ${s.options[s.answer].trim()}` },
    })),
  };

  return shell({
    path: t.path,
    title: `${topicTitle(t)} | ParikshaGPT`,
    description, body, jsonLd: [c.ld, faq.ld, quiz],
    css: HUB_CSS + TOPIC_CSS, kind: 'topic', start: { href, label: 'Practise' }, script: SAMPLE_JS,
  });
}

export function renderSubjectPage(subject: string, subjectSlug: string, topics: Topic[]): string {
  const total = topics.reduce((n, t) => n + t.total, 0);
  const boards = new Map<string, number>();
  for (const t of topics) for (const p of t.papers) boards.set(p.board, (boards.get(p.board) ?? 0) + p.count);
  const boardList = boardsText([...boards.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b));
  const c = crumbs([{ name: 'Home', href: '/' }, { name: 'Practice questions', href: '/questions' }, { name: subject }]);
  // One question from each of the biggest topics, so the page has real content of its own.
  const picks = topics.slice(0, 6).map(t => ({ s: t.samples[0], t })).filter(x => x.s);
  const samples = picks.map(({ s, t }, i) => renderSample(s, i, `${sourceLine(s)} · <a href="${t.path}">${esc(t.name)}</a>`)).join('\n');
  const faq = faqBlock([
    [`How many ${subject} previous year questions are on ParikshaGPT?`,
      `${total} questions across ${topics.length} topics${boardList ? `, from ${boardList} papers` : ''}.`],
    [`Which ${subject} topic is asked the most?`,
      `${topics[0].name}, with ${topics[0].total} questions, followed by ${topics[1]?.name ?? 'others'}${topics[1] ? ` (${topics[1].total})` : ''}.`],
  ]);
  const body = `
${c.html}
<h1>${esc(subject)} MCQs with answers: previous year questions by topic</h1>
<p class="lead">${esc(`${total} ${subject} questions from real ${boardList || 'exam'} papers, sorted into ${topics.length} topics. Open a topic to see how often it is asked and solve real questions with explanations.`)}</p>
${practiseBox(`Practise ${subject} topic-wise`, PRACTISE_LINE, 'top', topicPracticeHref(topics[0]))}
<section class="card"><h2>${esc(subject)} topics</h2><p class="sub">Most-asked first.</p><ul class="topic-grid">${topics
    .map(t => `<li><a href="${t.path}">${esc(t.name)}<small>${t.total} questions · ${t.papers.length} papers</small></a></li>`).join('')}</ul></section>
${samples ? `<section><h2 style="margin:26px 0 4px">Try ${picks.length} ${esc(subject)} questions</h2><p class="lead" style="font-size:15px">One from each of the most-asked topics.</p>${samples}</section>
<template id="practise-nudge">${practiseBox(`Practise ${subject} topic-wise`, PRACTISE_LINE, 'nudge')}</template>` : ''}
${faq.html}
`;
  return shell({
    path: `/questions/${subjectSlug}`,
    title: `${subject} MCQs with Answers: ${total} Previous Year Questions by Topic | ParikshaGPT`,
    description: `${total} ${subject} previous year questions${boardList ? ` from ${boardList}` : ''} exams, sorted into ${topics.length} topics, with solved MCQs, answers and explanations.`,
    body, jsonLd: [c.ld, faq.ld], css: HUB_CSS + TOPIC_CSS, kind: 'topic-subject', script: SAMPLE_JS,
  });
}

export function renderIndexPage(bySubject: { subject: string; slug: string; topics: Topic[] }[]): string {
  const total = bySubject.reduce((n, s) => n + s.topics.reduce((m, t) => m + t.total, 0), 0);
  const topicCount = bySubject.reduce((n, s) => n + s.topics.length, 0);
  const c = crumbs([{ name: 'Home', href: '/' }, { name: 'Practice questions' }]);
  const body = `
${c.html}
<h1>Previous year questions by subject and topic</h1>
<p class="lead">${esc(`${total} real questions from APPSC, TSPSC (TGPSC), police SI and constable, and UPSC papers, sorted into ${topicCount} syllabus topics. Each topic page shows how often it was asked and real questions with answers and explanations.`)}</p>
${practiseBox('Practise any topic', PRACTISE_LINE, 'top')}
${bySubject.map(s => `<section class="subject-block"><h2><a href="/questions/${s.slug}">${esc(s.subject)}</a></h2><ul class="topic-grid">${s.topics
    .map(t => `<li><a href="${t.path}">${esc(t.name)}<small>${t.total} questions</small></a></li>`).join('')}</ul></section>`).join('\n')}
`;
  return shell({
    path: '/questions',
    title: 'Previous Year Questions by Topic: APPSC, TSPSC, Police SI | ParikshaGPT',
    description: `${total} previous year questions from APPSC, TSPSC, police and UPSC papers, sorted into ${topicCount} topics, with solved MCQs, answers and explanations.`,
    body, jsonLd: [c.ld], css: HUB_CSS + TOPIC_CSS, kind: 'topic-index',
  });
}

// ── Sitemap, llms.txt and links from the paper pages ─────────

function addToSitemap(paths: string[]): void {
  const file = join(DIST_DIR, 'sitemap.xml');
  if (!existsSync(file)) return;
  const xml = readFileSync(file, 'utf-8');
  if (xml.includes(`${SITE_URL}/questions</loc>`)) return;
  const today = new Date().toISOString().slice(0, 10);
  const entries = paths.map(p =>
    `  <url>\n    <loc>${SITE_URL}${p}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${p.split('/').length > 3 ? '0.7' : '0.8'}</priority>\n  </url>`).join('\n');
  writeFileSync(file, xml.replace('</urlset>', `${entries}\n</urlset>`), 'utf-8');
}

function addToLlmsTxt(bySubject: { subject: string; slug: string; topics: Topic[] }[]): void {
  const file = join(DIST_DIR, 'llms.txt');
  if (!existsSync(file)) return;
  const txt = readFileSync(file, 'utf-8');
  if (txt.includes('## Previous year questions by topic')) return;
  const lines = bySubject.flatMap(s => [
    `- [${s.subject} previous year questions](${SITE_URL}/questions/${s.slug}): ${s.topics.length} topics.`,
    ...s.topics.map(t => `  - [${t.name} MCQs](${SITE_URL}${t.path}): ${t.total} questions${t.boards.length ? ` from ${boardsText(t.boards)}` : ''}, with solved examples.`),
  ]);
  writeFileSync(file, `${txt.replace(/\s*$/, '\n')}\n## Previous year questions by topic\n\n${lines.join('\n')}\n`, 'utf-8');
}

/** Adds a "Practise by topic" card to the /papers index, so the topic pages are linked from the site. */
function linkFromPapersIndex(bySubject: { subject: string; slug: string; topics: Topic[] }[]): void {
  const file = join(DIST_DIR, 'papers.html');
  if (!existsSync(file)) return;
  const html = readFileSync(file, 'utf-8');
  if (html.includes('data-topic-links')) return;
  const card = `<section class="card" data-topic-links><h2>Practise by subject and topic</h2><p class="sub">Every question sorted by syllabus topic, with solved examples.</p><ul class="links">${bySubject
    .map(s => `<li><a href="/questions/${s.slug}">${esc(s.subject)}<small>${s.topics.length} topics</small></a></li>`).join('')}</ul></section>`;
  writeFileSync(file, html.replace('</main>', `${card}\n</main>`), 'utf-8');
}

// ── Main ─────────────────────────────────────────────────────

async function main(): Promise<void> {
  const api = (process.env.TOPIC_PAGES_API_URL || process.env.PAPER_PAGES_API_URL || process.env.VITE_API_URL || DEFAULT_API_URL)
    .trim().replace(/\/+$/, '');
  if (!existsSync(DIST_DIR)) {
    console.warn('generate-topic-pages: dist/ not found; run vite build first. Skipping.');
    return;
  }
  let data: { topics?: unknown } | null = null;
  try {
    data = process.env.TOPIC_PAGES_JSON
      ? JSON.parse(readFileSync(process.env.TOPIC_PAGES_JSON, 'utf-8'))
      : await fetchJson<{ topics?: unknown }>(`${api}/meta/topic-pages`);
  } catch (error) {
    console.warn(`generate-topic-pages: could not load topic data (${(error as Error).message}); skipping topic pages.`);
    return;
  }
  const topics = toTopics(data?.topics, slug => existsSync(join(DIST_DIR, 'papers', `${slug}.html`)));
  if (topics.length === 0) {
    console.warn('generate-topic-pages: no topics returned; skipping topic pages.');
    return;
  }

  const bySubject: { subject: string; slug: string; topics: Topic[] }[] = [];
  for (const t of topics) {
    let s = bySubject.find(x => x.slug === t.subjectSlug);
    if (!s) bySubject.push((s = { subject: t.subject, slug: t.subjectSlug, topics: [] }));
    s.topics.push(t);
  }
  bySubject.sort((a, b) => b.topics.reduce((n, t) => n + t.total, 0) - a.topics.reduce((n, t) => n + t.total, 0));

  for (const s of bySubject) {
    mkdirSync(join(DIST_DIR, 'questions', s.slug), { recursive: true });
    writeFileSync(join(DIST_DIR, 'questions', `${s.slug}.html`), renderSubjectPage(s.subject, s.slug, s.topics), 'utf-8');
    for (const t of s.topics) {
      writeFileSync(join(DIST_DIR, 'questions', s.slug, `${t.slug}.html`), renderTopicPage(t, topics), 'utf-8');
    }
  }
  writeFileSync(join(DIST_DIR, 'questions.html'), renderIndexPage(bySubject), 'utf-8');
  addToSitemap(['/questions', ...bySubject.map(s => `/questions/${s.slug}`), ...topics.map(t => t.path)]);
  addToLlmsTxt(bySubject);
  linkFromPapersIndex(bySubject);
  const solved = topics.reduce((n, t) => n + t.samples.length, 0);
  console.log(`generate-topic-pages: wrote ${topics.length} topic pages in ${bySubject.length} subjects (${solved} solved questions), plus /questions.`);
}

if (process.argv[1] && /generate-topic-pages\.ts$/.test(process.argv[1])) {
  main().catch(error => {
    // Never fail the deploy over these pages.
    console.warn(`generate-topic-pages: unexpected error (${(error as Error).message}); skipping.`);
  });
}
