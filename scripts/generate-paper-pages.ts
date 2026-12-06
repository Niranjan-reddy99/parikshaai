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
 * Data comes from Supabase with the public (anon) key, which the deploy build
 * already has as VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Row-level security
 * lets that key read active questions and explanations. If the variables are
 * missing or Supabase cannot be reached, the script logs a warning and exits
 * without failing the build: the rest of the site still deploys.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { COMMISSION_FULL_NAMES, parseExamName } from '../src/lib/examUtils';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const SITE_URL = 'https://parikshagpt.in';
const SAMPLE_COUNT = 10;
const MIN_PAPER_QUESTIONS = 20;
const FETCH_TIMEOUT_MS = 25_000;

// ── Types ─────────────────────────────────────────────────────

interface QuestionRow {
  id: string;
  exam_name: string | null;
  exam_year: number | null;
  question_number: number | null;
  question_text: string | null;
  option_a: string | null;
  option_b: string | null;
  option_c: string | null;
  option_d: string | null;
  correct_answer: string | null;
  answer_status: string | null;
  subject: string | null;
  topic: string | null;
  question_type: string | null;
  public_visibility: string | null;
  needs_review: boolean | null;
  has_image: boolean | null;
  passage: string | null;
}

type Format = 'statement' | 'howMany' | 'match' | 'assertion' | 'direct';

interface Sample {
  row: QuestionRow;
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  unofficial: boolean;
}

interface Paper {
  key: string;
  examName: string;
  year: number;
  slug: string;
  title: string;
  commission: string;
  commissionLabel: string;
  examType: string;
  rows: QuestionRow[];
  subjects: { name: string; count: number }[];
  topics: { name: string; subject: string; count: number }[];
  formats: Record<Format, number>;
  samples: Sample[];
}

// ── Supabase (REST, public key) ───────────────────────────────

const QUESTION_COLUMNS = [
  'id', 'exam_name', 'exam_year', 'question_number', 'question_text',
  'option_a', 'option_b', 'option_c', 'option_d', 'correct_answer', 'answer_status',
  'subject', 'topic', 'question_type', 'public_visibility', 'needs_review', 'has_image', 'passage',
].join(',');

async function fetchJson<T>(url: string, key: string, attempt = 1): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url.split('?')[0]}`);
    return (await res.json()) as T;
  } catch (error) {
    if (attempt >= 3) throw error;
    await new Promise(r => setTimeout(r, 1500 * attempt));
    return fetchJson<T>(url, key, attempt + 1);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchAllQuestions(base: string, key: string): Promise<QuestionRow[]> {
  const all: QuestionRow[] = [];
  const page = 1000;
  for (let offset = 0; offset < 100_000; offset += page) {
    const url = `${base}/rest/v1/questions?select=${QUESTION_COLUMNS}&is_active=eq.true&order=id.asc&limit=${page}&offset=${offset}`;
    const rows = await fetchJson<QuestionRow[]>(url, key);
    all.push(...rows);
    if (rows.length < page) break;
  }
  return all;
}

async function fetchExplanations(base: string, key: string, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 60) {
    const chunk = ids.slice(i, i + 60);
    const url = `${base}/rest/v1/explanations?select=question_id,explanation,created_at&question_id=in.(${chunk.join(',')})&order=created_at.desc`;
    const rows = await fetchJson<{ question_id: string; explanation: string | null }[]>(url, key);
    for (const r of rows) {
      // Newest first, so keep the first one seen for each question.
      if (r.explanation && r.explanation.trim() && !out.has(r.question_id)) out.set(r.question_id, r.explanation.trim());
    }
  }
  return out;
}

// ── Helpers ───────────────────────────────────────────────────

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

const isVisible = (r: QuestionRow) => r.public_visibility !== 'hidden_structural' && r.public_visibility !== 'hidden_quality';

function detectFormat(r: QuestionRow): Format {
  const type = (r.question_type || '').toLowerCase();
  const text = r.question_text || '';
  if (type === 'assertionreason' || /\bassertion\b|\(A\)\s*:.*\(R\)\s*:/is.test(text)) return 'assertion';
  if (type === 'match' || /\bmatch the following\b|\bmatch list|\blist[- ]?i\b.*\blist[- ]?ii\b/is.test(text)) return 'match';
  if (/how many of the (above|following|given)/i.test(text)) return 'howMany';
  if (type === 'statement' || /consider the following statements?|which of the (above|following|given) statements?|following statements? (is|are)|statement[- ]?(i|1)\b/i.test(text)) return 'statement';
  return 'direct';
}

const FORMAT_LABELS: Record<Format, string> = {
  statement: 'Statement-based (numbered statements with answer codes)',
  howMany: '“How many of the above” questions',
  match: 'Match the following',
  assertion: 'Assertion and reason',
  direct: 'Direct single-answer questions',
};

// Subjects whose questions often need a figure, table or long working,
// which a short static preview cannot show well.
const SKIP_SAMPLE_SUBJECTS = new Set([
  'Arithmetic & Reasoning', 'Quantitative Aptitude', 'Logical Reasoning', 'English Language', 'General English',
]);

function sampleCandidate(r: QuestionRow, allowAnySubject = false): boolean {
  const text = (r.question_text || '').trim();
  const options = [r.option_a, r.option_b, r.option_c, r.option_d].map(o => (o || '').trim());
  if (!isVisible(r) || r.needs_review || r.has_image || (r.passage && r.passage.trim())) return false;
  if (!/^[ABCD]$/.test((r.correct_answer || '').trim().toUpperCase())) return false;
  if (!['verified', 'unknown'].includes(r.answer_status || '')) return false;
  if (!allowAnySubject && SKIP_SAMPLE_SUBJECTS.has(r.subject || '')) return false;
  if (text.length < 25 || text.length > 700) return false;
  if (/deleted by the commission|figure|diagram|graph|table given|given table|shown below|image/i.test(text)) return false;
  if (options.some(o => !o || o.length > 220)) return false;
  return true;
}

/** Pick questions spread across subjects, in the paper's own order. */
function spreadAcrossSubjects(rows: QuestionRow[], count: number, subjectOrder: string[]): QuestionRow[] {
  const bySubject = new Map<string, QuestionRow[]>();
  for (const r of rows) {
    const s = r.subject || 'Other';
    if (!bySubject.has(s)) bySubject.set(s, []);
    bySubject.get(s)!.push(r);
  }
  for (const list of bySubject.values()) list.sort((a, b) => (a.question_number ?? 9999) - (b.question_number ?? 9999));
  const order = subjectOrder.filter(s => bySubject.has(s)).concat([...bySubject.keys()].filter(s => !subjectOrder.includes(s)));
  const picked: QuestionRow[] = [];
  let round = 0;
  while (picked.length < count) {
    let added = false;
    for (const s of order) {
      const list = bySubject.get(s)!;
      // Take from evenly spaced points in each subject, not just its first questions.
      const idx = Math.floor((round * list.length) / Math.max(1, Math.ceil(count / order.length) + 1));
      const item = list.find((r, i) => i >= idx && !picked.includes(r)) || list.find(r => !picked.includes(r));
      if (item) { picked.push(item); added = true; }
      if (picked.length >= count) break;
    }
    if (!added) break;
    round += 1;
  }
  return picked.sort((a, b) => (a.question_number ?? 9999) - (b.question_number ?? 9999));
}

// ── Build the paper list ─────────────────────────────────────

function buildPapers(all: QuestionRow[]): Paper[] {
  const groups = new Map<string, QuestionRow[]>();
  for (const r of all) {
    if (!r.exam_name || !r.exam_year) continue;
    const key = `${r.exam_name.trim().replace(/\s+/g, ' ')}::${r.exam_year}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(r);
  }

  const papers: Paper[] = [];
  const usedSlugs = new Set<string>();
  for (const [key, rowsAll] of groups) {
    const rows = rowsAll.filter(isVisible);
    if (rows.length < MIN_PAPER_QUESTIONS) continue;
    const examName = rowsAll[0].exam_name!.trim().replace(/\s+/g, ' ');
    const year = rowsAll[0].exam_year!;
    const { commission, examType } = parseExamName(examName);
    let slug = slugify(`${examName} ${year}`);
    while (usedSlugs.has(slug)) slug += '-paper';
    usedSlugs.add(slug);

    const subjectCounts = new Map<string, number>();
    const topicCounts = new Map<string, { subject: string; count: number }>();
    const formats: Record<Format, number> = { statement: 0, howMany: 0, match: 0, assertion: 0, direct: 0 };
    for (const r of rows) {
      const s = (r.subject || 'Other').trim();
      subjectCounts.set(s, (subjectCounts.get(s) || 0) + 1);
      const t = (r.topic || '').trim();
      if (t && t.toLowerCase() !== s.toLowerCase() && !/^(general|other|misc)/i.test(t)) {
        const k = `${t}::${s}`;
        const cur = topicCounts.get(k) || { subject: s, count: 0 };
        cur.count += 1;
        topicCounts.set(k, cur);
      }
      formats[detectFormat(r)] += 1;
    }
    const subjects = [...subjectCounts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    const topics = [...topicCounts.entries()]
      .map(([k, v]) => ({ name: k.split('::')[0], subject: v.subject, count: v.count }))
      .filter(t => t.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    papers.push({
      key, examName, year, slug,
      title: `${prettyExamName(examName)} ${year}`,
      commission,
      commissionLabel: commissionLabel(commission),
      examType,
      rows,
      subjects,
      topics,
      formats,
      samples: [],
    });
  }
  return papers.sort((a, b) => a.commission.localeCompare(b.commission) || b.year - a.year || a.title.localeCompare(b.title));
}

async function attachSamples(papers: Paper[], base: string, key: string): Promise<void> {
  const shortlist = new Map<string, QuestionRow[]>();
  for (const p of papers) {
    // A paper that is mostly maths or reasoning has few general-studies questions,
    // so it falls back to its own reasoning questions (still no figures or tables).
    let candidates = p.rows.filter(r => sampleCandidate(r));
    if (candidates.length < SAMPLE_COUNT * 2) candidates = p.rows.filter(r => sampleCandidate(r, true));
    const verified = candidates.filter(r => r.answer_status === 'verified');
    // Prefer answers checked against a key. Use the others only when a paper has
    // too few checked answers, and label them as from an unofficial source.
    const pool = verified.length >= SAMPLE_COUNT ? verified : candidates;
    shortlist.set(p.key, spreadAcrossSubjects(pool, SAMPLE_COUNT * 3, p.subjects.map(s => s.name)));
  }
  const ids = [...shortlist.values()].flat().map(r => r.id);
  const explanations = await fetchExplanations(base, key, ids);

  for (const p of papers) {
    const withExplanation = (shortlist.get(p.key) || []).filter(r => explanations.has(r.id));
    const chosen = spreadAcrossSubjects(withExplanation, SAMPLE_COUNT, p.subjects.map(s => s.name));
    p.samples = chosen.map(row => ({
      row,
      answer: (row.correct_answer || '').trim().toUpperCase() as Sample['answer'],
      explanation: explanations.get(row.id)!,
      unofficial: row.answer_status !== 'verified',
    }));
  }
}

// ── HTML ─────────────────────────────────────────────────────

const PAGE_CSS = `
:root{--teal:#0f9f8c;--teal-deep:#0b7d6e;--teal-soft:#e6f7f4;--ink:#10243e;--ink-2:#43536a;--ink-3:#6b7a90;--line:#e2e8f0;--page:#f6f8fb;--card:#fff;--amber:#b45309;--amber-soft:#fff7e6;--violet:#7c3aed}
@media (prefers-color-scheme:dark){:root{--teal:#2dd4bf;--teal-deep:#5eead4;--teal-soft:#0f2f2c;--ink:#e8eef6;--ink-2:#c3cede;--ink-3:#8b9bb3;--line:#26344a;--page:#0b1220;--card:#121c2e;--amber:#fbbf24;--amber-soft:#2a210d}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--page);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--teal-deep)}
.wrap{max-width:960px;margin:0 auto;padding:0 16px}
.top{background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;height:60px}
.logo{font-weight:900;font-size:20px;color:var(--ink);text-decoration:none;letter-spacing:-.02em}
.logo span{color:var(--teal)}
.top nav{display:flex;align-items:center;gap:18px;font-size:14px;font-weight:600}
.top nav a{color:var(--ink-2);text-decoration:none}
.top nav a.btn{color:#fff}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 18px;border-radius:12px;background:var(--teal);color:#fff;font-weight:800;text-decoration:none;border:0}
.btn-ghost{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line)}
@media (max-width:640px){.top nav a:not(.btn){display:none}.top .btn{min-height:38px;padding:8px 14px}}
.crumbs{font-size:13px;color:var(--ink-3);margin:20px 0 8px}
.crumbs a{color:var(--ink-3);text-decoration:none}
.crumbs a:hover{text-decoration:underline}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;letter-spacing:-.02em;margin:6px 0 12px}
h2{font-size:22px;letter-spacing:-.01em;margin:0 0 6px}
.lead{font-size:17px;color:var(--ink-2);margin:0 0 20px}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 22px}
@media (max-width:640px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tile{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px}
.tile b{display:block;font-size:22px;line-height:1.2}
.tile small{color:var(--ink-3);font-size:13px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px;margin:0 0 18px}
.card > p.sub{margin:0 0 14px;color:var(--ink-3);font-size:14px}
.bars{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.bars li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;font-size:15px}
.bars li span{font-weight:700}
.bars li em{font-style:normal;color:var(--ink-3);font-size:14px}
.bars li i{grid-column:1/-1;height:8px;border-radius:99px;background:color-mix(in srgb,var(--ink-3) 16%,transparent);overflow:hidden}
.bars li i u{display:block;height:100%;border-radius:99px;background:var(--teal)}
table{width:100%;border-collapse:collapse;font-size:15px}
td,th{padding:9px 6px;border-bottom:1px solid var(--line);text-align:left}
th{font-size:13px;color:var(--ink-3);font-weight:700}
td.n{text-align:right;font-weight:800;white-space:nowrap}
td small{display:block;color:var(--ink-3);font-size:12.5px}
.q{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin:0 0 14px}
.q-head{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;font-size:12.5px;font-weight:700}
.q-head span{padding:3px 9px;border-radius:99px;background:var(--page);color:var(--ink-2);border:1px solid var(--line)}
.q-head span.no{background:var(--ink);color:var(--card);border-color:var(--ink)}
.q-text{white-space:pre-line;font-weight:650;margin:0 0 12px}
.opts{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:8px}
.opts li{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border:1.5px solid var(--line);border-radius:12px}
.opts li b{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--page);font-size:12px}
details{border-radius:12px;background:var(--teal-soft);padding:0}
summary{cursor:pointer;padding:11px 14px;font-weight:800;color:var(--teal-deep);list-style:none}
summary::-webkit-details-marker{display:none}
summary::before{content:"▸ ";}
details[open] summary::before{content:"▾ ";}
.ans{padding:0 14px 12px}
.ans p{margin:6px 0}
.ans .key{font-weight:800}
.note{font-size:13px;color:var(--amber);background:var(--amber-soft);border-radius:8px;padding:6px 10px;display:inline-block;margin:4px 0}
.cta{background:linear-gradient(135deg,var(--teal),#0891b2);color:#fff;border-radius:22px;padding:24px;margin:8px 0 22px}
.cta h2{color:#fff}
.cta p{margin:0 0 16px;opacity:.92}
.cta .btn{background:#fff;color:#0b7d6e}
.cta .btn-ghost{background:transparent;color:#fff;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.6)}
.cta-row{display:flex;flex-wrap:wrap;gap:10px}
.links{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;list-style:none;padding:0;margin:0}
.links a{display:block;padding:11px 13px;border:1px solid var(--line);border-radius:12px;background:var(--card);text-decoration:none;color:var(--ink);font-weight:650;font-size:14.5px}
.links a small{display:block;color:var(--ink-3);font-weight:500;font-size:12.5px}
.faq h3{font-size:16px;margin:14px 0 4px}
.faq p{margin:0;color:var(--ink-2)}
footer{border-top:1px solid var(--line);margin-top:30px;padding:22px 0 40px;color:var(--ink-3);font-size:13px}
footer a{color:var(--ink-3);margin-right:14px}
`;

function shell(opts: {
  path: string; title: string; description: string; body: string; jsonLd: object[];
}): string {
  const url = `${SITE_URL}${opts.path}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}" />
<link rel="canonical" href="${url}" />
<meta name="robots" content="index, follow" />
<meta name="theme-color" content="#0f9f8c" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="ParikshaGPT" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(opts.title)}" />
<meta property="og:description" content="${esc(opts.description)}" />
<meta property="og:image" content="${SITE_URL}/og-image-1200x630.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(opts.title)}" />
<meta name="twitter:description" content="${esc(opts.description)}" />
<meta name="twitter:image" content="${SITE_URL}/og-image-1200x630.png" />
<link rel="icon" type="image/svg+xml" href="/icon.svg" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<style>${PAGE_CSS}</style>
${opts.jsonLd.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="top"><div class="wrap">
  <a class="logo" href="/">Pariksha<span>GPT</span></a>
  <nav aria-label="Main">
    <a href="/papers">Solved papers</a>
    <a href="/exams">Exams</a>
    <a href="/pricing">Pricing</a>
    <a class="btn" href="/">Start free</a>
  </nav>
</div></header>
<main class="wrap">
${opts.body}
</main>
<footer><div class="wrap">
  <p>ParikshaGPT is an independent practice platform and is not affiliated with any recruitment board or commission.</p>
  <p><a href="/">Home</a><a href="/papers">Solved papers</a><a href="/exams">Exams</a><a href="/pricing">Pricing</a><a href="/contact">Contact</a><a href="/legal">Privacy &amp; Terms</a></p>
  <p>&copy; ${new Date().getFullYear()} ParikshaGPT</p>
</div></footer>
</body>
</html>
`;
}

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
  const total = p.rows.length;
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
    const r = s.row;
    const opts = (['A', 'B', 'C', 'D'] as const).map(letter => {
      const value = (r[`option_${letter.toLowerCase()}` as 'option_a'] || '').trim();
      return `<li><b>${letter}</b><span>${esc(value)}</span></li>`;
    }).join('');
    const answerText = (r[`option_${s.answer.toLowerCase()}` as 'option_a'] || '').trim();
    return `<article class="q" id="q${i + 1}">
  <div class="q-head"><span class="no">Q${r.question_number ?? i + 1}</span><span>${esc(r.subject || 'General')}</span>${r.topic ? `<span>${esc(r.topic)}</span>` : ''}</div>
  <p class="q-text">${esc((r.question_text || '').trim())}</p>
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
      .map(o => `<li><a href="/papers/${o.slug}">${esc(o.title)}<small>${o.rows.length} questions</small></a></li>`).join('')}</ul></section>`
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
  const totalQuestions = papers.reduce((n, p) => n + p.rows.length, 0);

  const sections = commissions.map(c => {
    const list = byCommission.get(c)!;
    return `<section class="card" id="${slugify(c)}">
  <h2>${esc(commissionLabel(c))} papers</h2>
  <p class="sub">${esc(commissionLongName(c))} · ${list.length} paper${list.length === 1 ? '' : 's'}</p>
  <ul class="links">${list.map(p => `<li><a href="/papers/${p.slug}">${esc(p.title)}<small>${p.rows.length} questions · ${p.samples.length} solved here</small></a></li>`).join('')}</ul>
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
  const base = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
  if (!base || !key || base.includes('placeholder')) {
    console.warn('generate-paper-pages: no Supabase URL/key in the environment; skipping paper pages.');
    return;
  }
  if (!existsSync(DIST_DIR)) {
    console.warn('generate-paper-pages: dist/ not found; run vite build first. Skipping.');
    return;
  }

  let rows: QuestionRow[];
  try {
    rows = await fetchAllQuestions(base, key);
  } catch (error) {
    console.warn(`generate-paper-pages: could not read questions (${(error as Error).message}); skipping paper pages.`);
    return;
  }

  const papers = buildPapers(rows);
  try {
    await attachSamples(papers, base, key);
  } catch (error) {
    console.warn(`generate-paper-pages: could not read explanations (${(error as Error).message}); pages will have no sample questions.`);
  }

  mkdirSync(join(DIST_DIR, 'papers'), { recursive: true });
  for (const p of papers) {
    writeFileSync(join(DIST_DIR, 'papers', `${p.slug}.html`), renderPaperPage(p, papers), 'utf-8');
  }
  writeFileSync(join(DIST_DIR, 'papers.html'), renderIndexPage(papers), 'utf-8');
  addToSitemap(papers);

  const thin = papers.filter(p => p.samples.length < SAMPLE_COUNT);
  console.log(`generate-paper-pages: wrote ${papers.length} paper pages from ${rows.length} questions, plus /papers.`);
  if (thin.length) console.log(`  ${thin.length} pages have fewer than ${SAMPLE_COUNT} sample questions: ${thin.map(p => `${p.slug} (${p.samples.length})`).join(', ')}`);
}

main().catch(error => {
  // Never fail the deploy over these pages.
  console.warn(`generate-paper-pages: unexpected error (${(error as Error).message}); skipping.`);
});
