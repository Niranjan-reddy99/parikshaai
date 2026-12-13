/**
 * Runs after `vite build` and generate-seo-pages.ts. Writes one public page per
 * previous-year paper, plus an index, so Google can find and rank them:
 *
 *   dist/papers.html          → https://parikshagpt.in/papers
 *   dist/papers/<slug>.html   → https://parikshagpt.in/papers/<slug>
 *
 * Firebase Hosting has `cleanUrls: true`, so `/papers/x` serves `papers/x.html`
 * without a rewrite. These pages are plain static HTML with their own small
 * stylesheet. They do not load the app bundle, so they are fast and can never
 * get stuck on the app's loader.
 *
 * Each paper page shows an analysis of the whole paper (subjects, most-asked
 * topics, question formats) and only 10 sample questions with their answers and
 * explanations. The rest of the paper stays in the app, behind sign-in and the
 * usual free/Premium rules.
 *
 * Data comes from the backend's public endpoint GET /meta/paper-pages
 * (backend/routers/paper_pages.py). The backend reads the database with its own
 * server-side key and returns only the counts plus the 10 sample answers per
 * paper, so the database never has to be readable with the public key. Set
 * PAPER_PAGES_API_URL (or VITE_API_URL) to point at another backend; it defaults
 * to the production API. If the endpoint cannot be reached (for example the
 * backend has not been deployed yet), the script logs a warning and exits without
 * failing the build: the rest of the site still deploys.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMISSION_FULL_NAMES, parseExamName } from '../src/lib/examUtils';
import { SITE_URL, esc, shell } from './static-page';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const DEFAULT_API_URL = 'https://api.parikshagpt.in';
const SAMPLE_COUNT = 10;
// The first call after a backend restart builds the data from the whole question
// bank, which can take a while; later calls are served from the backend's cache.
const FETCH_TIMEOUT_MS = 120_000;

// ── Types ─────────────────────────────────────────────────────

type Format = 'statement' | 'howMany' | 'match' | 'assertion' | 'direct';
type Letter = 'A' | 'B' | 'C' | 'D';

/** One sample question, as GET /meta/paper-pages returns it. */
interface Sample {
  question_number: number | null;
  subject: string | null;
  topic: string | null;
  question_text: string;
  options: Record<Letter, string>;
  answer: Letter;
  explanation: string;
  unofficial: boolean;
}

/** One paper, as GET /meta/paper-pages returns it. */
interface ApiPaper {
  exam_name: string;
  exam_year: number;
  total: number;
  subjects: { name: string; count: number }[];
  topics: { name: string; subject: string; count: number }[];
  formats: Record<Format, number>;
  samples: Sample[];
}

interface Paper {
  examName: string;
  year: number;
  slug: string;
  title: string;
  commission: string;
  commissionLabel: string;
  examType: string;
  total: number;
  subjects: { name: string; count: number }[];
  topics: { name: string; subject: string; count: number }[];
  formats: Record<Format, number>;
  samples: Sample[];
}

// ── Backend ───────────────────────────────────────────────────

async function fetchJson<T>(url: string, attempt = 1): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return (await res.json()) as T;
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(r => setTimeout(r, 3000 * attempt));
    return fetchJson<T>(url, attempt + 1);
  } finally {
    clearTimeout(timer);
  }
}

const LETTERS: Letter[] = ['A', 'B', 'C', 'D'];
const FORMATS: Format[] = ['statement', 'howMany', 'match', 'assertion', 'direct'];

/** Keep only well-formed samples, so a bad row can never break a page. */
function cleanSamples(samples: unknown): Sample[] {
  if (!Array.isArray(samples)) return [];
  return samples.filter((s): s is Sample =>
    !!s && typeof s === 'object' &&
    typeof s.question_text === 'string' && s.question_text.trim() !== '' &&
    LETTERS.includes(s.answer) &&
    typeof s.explanation === 'string' && s.explanation.trim() !== '' &&
    !!s.options && LETTERS.every(l => typeof s.options[l] === 'string' && s.options[l].trim() !== ''),
  ).slice(0, SAMPLE_COUNT);
}

// ── Helpers ───────────────────────────────────────────────────

const slugify = (s: string) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const KEEP_UPPER = new Set([
  'APPSC', 'TSPSC', 'UPSC', 'TSLPRB', 'APSLPRB', 'AP', 'SI', 'GS', 'AEE', 'EEE', 'ME', 'AO', 'CDPO', 'DAO',
  'FBO', 'FSO', 'FRO', 'EO', 'TPBO', 'CDS', 'CAPF', 'CISF', 'LDCE', 'EPFO', 'APFC', 'CSE', 'NTR', 'A.P',
  'I', 'II', 'III', 'IV', 'V', 'GS-1', 'AC(EXE)',
]);

function prettyWord(word: string): string {
  const upper = word.toUpperCase();
  if (!word) return word;
  if (KEEP_UPPER.has(upper)) return upper;
  if (/^[IVX]+$/i.test(word) && word.length <= 4) return upper; // roman numerals
  if (/\d/.test(word) && /^[A-Z0-9]+$/i.test(word) && word.length <= 4) return upper;
  if (['in', 'of', 'and', 'the'].includes(word.toLowerCase())) return word.toLowerCase();
  if (!/[a-z]/i.test(word)) return word;
  // Capitalise the first letter even after an opening bracket: "(technical" -> "(Technical".
  return word.toLowerCase().replace(/[a-z]/, c => c.toUpperCase());
}

function prettyExamName(name: string): string {
  return name
    .trim()
    .replace(/\s+-\s*(\d)/g, ' $1') // "Paper - 3" / "Paper -2" -> "Paper 3" / "Paper 2"
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(word => (KEEP_UPPER.has(word.toUpperCase()) ? word.toUpperCase() : word.split('-').map(prettyWord).join('-')))
    .join(' ');
}

function commissionLabel(commission: string): string {
  if (commission === 'TSPSC') return 'TSPSC (TGPSC)';
  if (commission === 'AP') return 'AP High Court';
  return commission;
}

function commissionLongName(commission: string): string {
  if (commission === 'AP') return 'High Court of Andhra Pradesh';
  if (commission === 'TSLPRB') return 'Telangana State Level Police Recruitment Board';
  if (commission === 'APSLPRB') return 'Andhra Pradesh State Level Police Recruitment Board';
  if (commission === 'TSPSC') return 'Telangana State Public Service Commission (now TGPSC)';
  if (commission === 'APPSC') return 'Andhra Pradesh Public Service Commission';
  return COMMISSION_FULL_NAMES[commission] || commission;
}

const FORMAT_LABELS: Record<Format, string> = {
  statement: 'Statement-based (numbered statements with answer codes)',
  howMany: '“How many of the above” questions',
  match: 'Match the following',
  assertion: 'Assertion and reason',
  direct: 'Direct single-answer questions',
};

// ── Build the paper list ─────────────────────────────────────

function toPapers(api: ApiPaper[]): Paper[] {
  const papers: Paper[] = [];
  const usedSlugs = new Set<string>();
  for (const a of api) {
    if (!a || typeof a.exam_name !== 'string' || !Number.isInteger(a.exam_year)) continue;
    if (!Array.isArray(a.subjects) || a.subjects.length === 0 || !(a.total > 0)) continue;
    const examName = a.exam_name.trim().replace(/\s+/g, ' ');
    const year = a.exam_year;
    const { commission, examType } = parseExamName(examName);
    let slug = slugify(`${examName} ${year}`);
    while (usedSlugs.has(slug)) slug += '-paper';
    usedSlugs.add(slug);
    papers.push({
      examName, year, slug,
      title: `${prettyExamName(examName)} ${year}`,
      commission,
      commissionLabel: commissionLabel(commission),
      examType,
      total: a.total,
      subjects: a.subjects,
      topics: Array.isArray(a.topics) ? a.topics : [],
      formats: Object.fromEntries(FORMATS.map(f => [f, Number(a.formats?.[f]) || 0])) as Record<Format, number>,
      samples: cleanSamples(a.samples),
    });
  }
  return papers.sort((a, b) => a.commission.localeCompare(b.commission) || b.year - a.year || a.title.localeCompare(b.title));
}

// ── HTML ─────────────────────────────────────────────────────

function renderExplanation(text: string): string {
  return text
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      // Lines look like "📌 **Core Concept / Rule:** text". Drop the leading emoji.
      const cleaned = line.replace(/^[^\p{L}\p{N}*(]+/u, '');
      const html = esc(cleaned).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
      return `<p>${html}</p>`;
    })
    .join('');
}

const pct = (n: number, total: number) => Math.round((n / Math.max(1, total)) * 100);

function appLink(p: Paper): string {
  const enc = encodeURIComponent;
  return `/exam-detail/${enc(p.commission)}/${enc(p.examName)}/${p.year}/${enc(p.examType)}`;
}

function renderPaperPage(p: Paper, all: Paper[]): string {
  const total = p.total;
  const top = p.subjects[0];
  const statementLike = p.formats.statement + p.formats.howMany + p.formats.match + p.formats.assertion;
  const path = `/papers/${p.slug}`;
  const longName = commissionLongName(p.commission);

  const summary =
    `ParikshaGPT has ${total} questions from the ${p.title} paper conducted by the ${longName}. ` +
    `${top.name} had the most questions (${top.count}, ${pct(top.count, total)}%)` +
    (p.subjects[1] ? `, followed by ${p.subjects[1].name} (${p.subjects[1].count})` : '') + '. ' +
    (statementLike > 0
      ? `${statementLike} questions (${pct(statementLike, total)}%) were statement-based, match-the-following or assertion-reason. `
      : '') +
    (p.samples.length ? `Below are ${p.samples.length} solved questions from this paper with answers and explanations.` : '');

  const subjectRows = p.subjects.map(s =>
    `<li><span>${esc(s.name)}</span><em>${s.count} · ${pct(s.count, total)}%</em><i><u style="width:${pct(s.count, p.subjects[0].count)}%"></u></i></li>`,
  ).join('');

  const formatRows = (Object.keys(FORMAT_LABELS) as Format[])
    .filter(f => p.formats[f] > 0)
    .sort((a, b) => p.formats[b] - p.formats[a])
    .map(f => `<tr><td>${FORMAT_LABELS[f]}</td><td class="n">${p.formats[f]} <small>${pct(p.formats[f], total)}%</small></td></tr>`)
    .join('');

  const topicRows = p.topics.map((t, i) =>
    `<tr><td><b>${i + 1}. ${esc(t.name)}</b><small>${esc(t.subject)}</small></td><td class="n">${t.count} questions</td></tr>`,
  ).join('');

  const sampleHtml = p.samples.map((s, i) => {
    const opts = LETTERS.map(letter => `<li><b>${letter}</b><span>${esc(s.options[letter].trim())}</span></li>`).join('');
    const answerText = s.options[s.answer].trim();
    return `<article class="q" id="q${i + 1}">
  <div class="q-head"><span class="no">Q${s.question_number ?? i + 1}</span><span>${esc(s.subject || 'General')}</span>${s.topic ? `<span>${esc(s.topic)}</span>` : ''}</div>
  <p class="q-text">${esc(s.question_text.trim())}</p>
  <ul class="opts">${opts}</ul>
  <details>
    <summary>Show answer and explanation</summary>
    <div class="ans">
      <p class="key">Answer: ${s.answer}. ${esc(answerText)}</p>
      ${s.unofficial ? '<span class="note">This answer comes from an unofficial answer key.</span>' : ''}
      ${renderExplanation(s.explanation)}
    </div>
  </details>
</article>`;
  }).join('\n');

  const sameCommission = all.filter(o => o.commission === p.commission && o.slug !== p.slug);
  const sameExam = sameCommission.filter(o => o.examName.toUpperCase() === p.examName.toUpperCase());
  const related = [...sameExam, ...sameCommission.filter(o => !sameExam.includes(o))].slice(0, 12);
  const relatedHtml = related.length
    ? `<section class="card"><h2>More ${esc(p.commissionLabel)} papers</h2><p class="sub">Solved questions and analysis for other papers.</p><ul class="links">${related
      .map(o => `<li><a href="/papers/${o.slug}">${esc(o.title)}<small>${o.total} questions</small></a></li>`).join('')}</ul></section>`
    : '';

  const faqs: [string, string][] = [
    [`How many questions were in the ${p.title} paper?`,
      `ParikshaGPT has ${total} questions from this paper, across ${p.subjects.length} subject${p.subjects.length === 1 ? '' : 's'}.`],
    [`Which subject had the most questions in ${p.title}?`,
      `${top.name}, with ${top.count} of the ${total} questions (${pct(top.count, total)}%).`],
    [`Where can I practise the full ${p.title} paper?`,
      `Sign in to ParikshaGPT for free to practise all ${total} questions, as a timed test with negative marking or topic by topic, with an explanation for each answer.`],
  ];

  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/papers">Solved papers</a> › <a href="/papers#${slugify(p.commission)}">${esc(p.commissionLabel)}</a> › ${esc(p.title)}</nav>
<h1>${esc(p.title)}: question paper analysis and solved questions</h1>
<p class="lead">${esc(summary)}</p>
<div class="tiles">
  <div class="tile"><b>${total}</b><small>Questions</small></div>
  <div class="tile"><b>${p.subjects.length}</b><small>Subjects</small></div>
  <div class="tile"><b>${esc(top.name)}</b><small>Most questions (${pct(top.count, total)}%)</small></div>
  <div class="tile"><b>${pct(statementLike, total)}%</b><small>Statement, match or assertion</small></div>
</div>
<section class="card">
  <h2>Subject-wise questions</h2>
  <p class="sub">How the ${total} questions were spread across subjects.</p>
  <ul class="bars">${subjectRows}</ul>
</section>
${topicRows ? `<section class="card"><h2>Most-asked topics</h2><p class="sub">Topics with more than one question in this paper.</p><table><tbody>${topicRows}</tbody></table></section>` : ''}
${formatRows ? `<section class="card"><h2>How the questions were framed</h2><p class="sub">Each question sorted by its wording.</p><table><thead><tr><th>Format</th><th style="text-align:right">Questions</th></tr></thead><tbody>${formatRows}</tbody></table></section>` : ''}
${p.samples.length ? `<section><h2 style="margin:26px 0 4px">${p.samples.length} solved questions from ${esc(p.title)}</h2><p class="lead" style="font-size:15px">Try each one, then open the answer. The other ${Math.max(0, total - p.samples.length)} questions are in the app.</p>${sampleHtml}</section>` : ''}
<section class="cta">
  <h2>Practise all ${total} questions</h2>
  <p>Take the full ${esc(p.title)} paper as a timed test, or practise it topic by topic. Every answer comes with an explanation. Free to start.</p>
  <div class="cta-row"><a class="btn" href="${appLink(p)}">Practise the full paper</a><a class="btn btn-ghost" href="/">See how ParikshaGPT works</a></div>
</section>
${relatedHtml}
<section class="card faq"><h2>Questions about this paper</h2>${faqs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>
`;

  const description = `${p.title} question paper analysis: ${total} questions, subject-wise split (${top.name} ${pct(top.count, total)}%), most-asked topics and ${p.samples.length} solved questions with answers and explanations.`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Solved papers', item: `${SITE_URL}/papers` },
        { '@type': 'ListItem', position: 3, name: p.title, item: `${SITE_URL}${path}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  return shell({ path, title: `${p.title} Question Paper with Answers & Analysis | ParikshaGPT`, description, body, jsonLd });
}

function renderIndexPage(papers: Paper[]): string {
  const byCommission = new Map<string, Paper[]>();
  for (const p of papers) {
    if (!byCommission.has(p.commission)) byCommission.set(p.commission, []);
    byCommission.get(p.commission)!.push(p);
  }
  const order = ['TSPSC', 'APPSC', 'TSLPRB', 'APSLPRB', 'UPSC', 'AP'];
  const commissions = [...byCommission.keys()].sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });
  const totalQuestions = papers.reduce((n, p) => n + p.total, 0);

  const sections = commissions.map(c => {
    const list = byCommission.get(c)!;
    return `<section class="card" id="${slugify(c)}">
  <h2>${esc(commissionLabel(c))} papers</h2>
  <p class="sub">${esc(commissionLongName(c))} · ${list.length} paper${list.length === 1 ? '' : 's'}</p>
  <ul class="links">${list.map(p => `<li><a href="/papers/${p.slug}">${esc(p.title)}<small>${p.total} questions · ${p.samples.length} solved here</small></a></li>`).join('')}</ul>
</section>`;
  }).join('\n');

  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › Solved papers</nav>
<h1>Solved previous year papers for TSPSC, APPSC, Police and UPSC exams</h1>
<p class="lead">Paper-by-paper analysis of ${papers.length} previous year papers (${totalQuestions.toLocaleString('en-IN')} questions): which subjects came most, the most-asked topics, how questions were framed, and solved sample questions with explanations. Practise every full paper free on ParikshaGPT.</p>
${sections}
<section class="cta">
  <h2>Practise full papers, timed like the real exam</h2>
  <p>Every question with an explanation, a score after each test and a clear next step.</p>
  <div class="cta-row"><a class="btn" href="/">Start free</a></div>
</section>
`;
  return shell({
    path: '/papers',
    title: 'Solved Previous Year Papers: TSPSC, APPSC, Police SI, UPSC | ParikshaGPT',
    description: `Analysis and solved questions for ${papers.length} previous year papers from TSPSC (TGPSC), APPSC, TSLPRB, APSLPRB and UPSC exams.`,
    body,
    jsonLd: [{
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Solved papers', item: `${SITE_URL}/papers` },
      ],
    }],
  });
}

function addToSitemap(papers: Paper[]): void {
  const file = join(DIST_DIR, 'sitemap.xml');
  if (!existsSync(file)) {
    console.warn('  paper-pages: dist/sitemap.xml not found; pages not added to the sitemap.');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const entries = [
    `  <url>\n    <loc>${SITE_URL}/papers</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
    ...papers.map(p => `  <url>\n    <loc>${SITE_URL}/papers/${p.slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`),
  ].join('\n');
  const xml = readFileSync(file, 'utf-8');
  if (xml.includes(`${SITE_URL}/papers</loc>`)) return;
  writeFileSync(file, xml.replace('</urlset>', `${entries}\n</urlset>`), 'utf-8');
}

// ── Main ─────────────────────────────────────────────────────

async function main(): Promise<void> {
  const api = (process.env.PAPER_PAGES_API_URL || process.env.VITE_API_URL || DEFAULT_API_URL).trim().replace(/\/+$/, '');
  if (!existsSync(DIST_DIR)) {
    console.warn('generate-paper-pages: dist/ not found; run vite build first. Skipping.');
    return;
  }

  let data: { papers?: ApiPaper[] };
  try {
    data = await fetchJson<{ papers?: ApiPaper[] }>(`${api}/meta/paper-pages`);
  } catch (error) {
    console.warn(`generate-paper-pages: could not read ${api}/meta/paper-pages (${(error as Error).message}); skipping paper pages.`);
    return;
  }

  const papers = toPapers(Array.isArray(data?.papers) ? data.papers : []);
  if (papers.length === 0) {
    console.warn('generate-paper-pages: the backend returned no papers; skipping paper pages.');
    return;
  }

  mkdirSync(join(DIST_DIR, 'papers'), { recursive: true });
  for (const p of papers) {
    writeFileSync(join(DIST_DIR, 'papers', `${p.slug}.html`), renderPaperPage(p, papers), 'utf-8');
  }
  writeFileSync(join(DIST_DIR, 'papers.html'), renderIndexPage(papers), 'utf-8');
  addToSitemap(papers);

  const questions = papers.reduce((n, p) => n + p.total, 0);
  const thin = papers.filter(p => p.samples.length < SAMPLE_COUNT);
  console.log(`generate-paper-pages: wrote ${papers.length} paper pages covering ${questions} questions, plus /papers.`);
  if (thin.length) console.log(`  ${thin.length} pages have fewer than ${SAMPLE_COUNT} sample questions: ${thin.map(p => `${p.slug} (${p.samples.length})`).join(', ')}`);
}

main().catch(error => {
  // Never fail the deploy over these pages.
  console.warn(`generate-paper-pages: unexpected error (${(error as Error).message}); skipping.`);
});
