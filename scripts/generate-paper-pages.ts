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
import { POLICE_SI_HUB, POLICE_SI_MATCH, familyOf, groupFamilies, type PaperFamily } from './paper-families';
import { PREMIUM_PLANS } from '../src/lib/pricing';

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
  /** Free users may practise the whole paper (true), it needs Premium (false), or unknown (null / absent). */
  free?: boolean | null;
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
  free: boolean | null;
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
      free: typeof a.free === 'boolean' ? a.free : null,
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

/**
 * The paper inside the app. A signed-out visitor is asked to sign in for this
 * paper and lands on it afterwards; `from` brings them back here if they close
 * sign-in (src/lib/paperIntent.ts).
 */
function practiceHref(p: Paper): string {
  return `${appLink(p)}?from=${encodeURIComponent(`/papers/${p.slug}`)}`;
}

const PREMIUM_LINE = `Premium opens every paper for ${PREMIUM_PLANS.half_yearly.price} for 6 months`;

/**
 * What practising `p` costs, said plainly: only one paper per exam board is free
 * (backend/subscriptions.py), and `p.free` says whether this is it. `boardFree` is
 * that board's free paper, when known, so a Premium paper can point to it.
 */
function practiseOffer(p: Paper, boardFree: Paper | undefined): { label: string; line: string } {
  if (p.free === true) {
    return {
      label: 'Practise free',
      line: 'This paper is free to practise in full: a timed test or topic by topic, with an explanation for every answer. Sign in with Google in one tap.',
    };
  }
  if (p.free === false) {
    return {
      label: 'Practise this paper',
      line: `Sign in free with Google. This full paper is part of Premium (${PREMIUM_PLANS.half_yearly.price} for 6 months).` +
        (boardFree ? ` <a href="/papers/${boardFree.slug}">${esc(boardFree.title)}</a> is free to practise.` : ''),
    };
  }
  return {
    label: 'Practise this paper',
    line: `Sign in free with Google in one tap. One full paper from each exam board is free; ${PREMIUM_LINE}.`,
  };
}

function boardFreePaper(p: Paper, all: Paper[]): Paper | undefined {
  return all.find(o => o.free === true && o.commission === p.commission && o.slug !== p.slug);
}

/** The box that asks the reader to practise; also the template shown after a few sample questions. */
// ── Free mock test box (APPSC Group 1 / Group 2 pages) ─────────────────────

interface MockTest { slug: string; series: string; title: string; opens: string; closes: string }

/** The next open or upcoming test per series, read from the backend at build time; set in main(). */
let mockTests = new Map<string, MockTest>();

function mockSeriesFor(examName: string): string | null {
  const name = examName.toUpperCase();
  if (!/APPSC/.test(name)) return null;
  if (/GROUP[\s-]*(1|I)(?![IV0-9])/.test(name)) return 'appsc-group-1';
  if (/GROUP[\s-]*(2|II)(?![IV0-9])/.test(name)) return 'appsc-group-2';
  return null;
}

function istWhen(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  return `${day}, ${time}`;
}

/** The box hides itself once the start window has closed (the page may be older than the test). */
function mockBox(series: string | null): string {
  const t = series ? mockTests.get(series) : undefined;
  if (!t) return '';
  return `<div class="mock-box" data-closes="${esc(t.closes)}"><div><b>Free mock test: ${esc(t.title)}</b><p>${esc(istWhen(t.opens))} · same time for everyone · your rank across Andhra Pradesh · answers explained.</p></div><a class="btn btn-ghost" href="/test-series/${esc(t.slug)}" data-mock="${esc(t.slug)}">Register free</a></div>
<script>(function(){var b=document.currentScript.previousElementSibling;if(b&&Date.parse(b.getAttribute('data-closes'))<Date.now())b.remove();})();</script>`;
}

async function loadMockTests(api: string): Promise<void> {
  try {
    const data = await fetchJson<{ tests?: { slug: string; series: string; title: string; start_opens_at: string; start_closes_at: string; phase: string }[] }>(`${api}/test-series`);
    const next = new Map<string, MockTest>();
    const list = (Array.isArray(data?.tests) ? data.tests : [])
      .filter(t => (t.phase === 'upcoming' || t.phase === 'live') && t.series && t.slug)
      .sort((a, b) => a.start_opens_at.localeCompare(b.start_opens_at));
    for (const t of list) {
      if (!next.has(t.series)) next.set(t.series, { slug: t.slug, series: t.series, title: t.title, opens: t.start_opens_at, closes: t.start_closes_at });
    }
    mockTests = next;
  } catch (error) {
    console.warn(`generate-paper-pages: no mock tests (${(error as Error).message}).`);
  }
}

function practiseBox(heading: string, line: string, href: string, label: string, where: string): string {
  return `<div class="practise-box" data-where="${where}"><div><b>${esc(heading)}</b><p>${line}</p></div><a class="btn" href="${href}" data-practise="${where}">${esc(label)}</a></div>`;
}

/**
 * Sample questions work like a quiz: tap an option to see right or wrong and the
 * explanation. After the third question the reader is asked to practise the full
 * paper (the #practise-nudge template). Without JavaScript the options are plain
 * text and "Show answer" still works.
 */
const SAMPLE_JS = `<script>
(function(){
  var done=0,nudged=false;
  function track(n,p){try{if(window.posthog&&posthog.capture)posthog.capture(n,p||{})}catch(e){}}
  function nudge(q){
    if(nudged)return;var t=document.getElementById('practise-nudge');if(!t||!t.content)return;
    nudged=true;q.parentNode.insertBefore(t.content.cloneNode(true),q.nextSibling);
    track('paper_nudge_shown',{after:done});
  }
  function count(q){if(q.getAttribute('data-done'))return;q.setAttribute('data-done','1');done++;if(done>=3)nudge(q);}
  var qs=document.querySelectorAll('.q[data-answer]');
  for(var i=0;i<qs.length;i++)(function(q){
    var ans=q.getAttribute('data-answer'),d=q.querySelector('details'),v=q.querySelector('.verdict');
    var opts=q.querySelectorAll('.opt');
    for(var j=0;j<opts.length;j++)(function(b){
      b.disabled=false;
      b.addEventListener('click',function(){
        if(q.getAttribute('data-picked'))return;
        var ok=b.getAttribute('data-l')===ans;q.setAttribute('data-picked',b.getAttribute('data-l'));
        b.className+=ok?' right':' wrong';b.setAttribute('aria-pressed','true');
        if(!ok){var r=q.querySelector('.opt[data-l="'+ans+'"]');if(r)r.className+=' right';}
        for(var k=0;k<opts.length;k++)opts[k].disabled=true;
        if(v){v.textContent=ok?'Correct!':'Not quite. The answer is '+ans+'.';v.className='verdict '+(ok?'ok':'no');}
        if(d)d.open=true;
        track('paper_sample_answered',{correct:ok});
        count(q);
      });
    })(opts[j]);
    if(d)d.addEventListener('toggle',function(){if(d.open)count(q);});
  })(qs[i]);
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest?e.target.closest('[data-practise]'):null;
    if(a)track('paper_practise_clicked',{where:a.getAttribute('data-practise')});
  });
})();
</script>`;

function renderSample(s: Sample, i: number, source?: string): string {
  // Buttons start disabled and are switched on by SAMPLE_JS, so they never look tappable without it.
  const opts = LETTERS.map(letter =>
    `<li><button type="button" class="opt" data-l="${letter}" disabled><b>${letter}</b><span>${esc(s.options[letter].trim())}</span></button></li>`).join('');
  const answerText = s.options[s.answer].trim();
  return `<article class="q" id="q${i + 1}" data-answer="${s.answer}">
<div class="q-head"><span class="no">Q${s.question_number ?? i + 1}</span><span>${esc(s.subject || 'General')}</span>${s.topic ? `<span>${esc(s.topic)}</span>` : ''}</div>
${source ? `<p class="q-src">${source}</p>` : ''}
<p class="q-text">${esc(s.question_text.trim())}</p>
<ul class="opts">${opts}</ul>
<p class="verdict" aria-live="polite"></p>
<details>
  <summary>Show answer and explanation</summary>
  <div class="ans">
    <p class="key">Answer: ${s.answer}. ${esc(answerText)}</p>
    ${s.unofficial ? '<span class="note">This answer comes from an unofficial answer key.</span>' : ''}
    ${renderExplanation(s.explanation)}
  </div>
</details>
</article>`;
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

  const sampleHtml = p.samples.map((s, i) => renderSample(s, i)).join('\n');
  const offer = practiseOffer(p, boardFreePaper(p, all));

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
      `Sign in to ParikshaGPT to practise all ${total} questions, as a timed test or topic by topic, with an explanation for each answer. One full paper from each exam board is free; Premium opens every paper for ${PREMIUM_PLANS.half_yearly.price} for 6 months.`],
  ];

  const hub = hubFor(p.examName);
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/papers">Solved papers</a> › ${hub
    ? `<a href="${hub.href}">${esc(hub.name)}</a>`
    : `<a href="/papers#${slugify(p.commission)}">${esc(p.commissionLabel)}</a>`} › ${esc(p.title)}</nav>
<h1>${esc(p.title)}: question paper analysis and solved questions</h1>
<p class="lead">${esc(summary)}</p>
${hub ? `<p class="hub-link"><a href="${hub.href}">All ${esc(hub.name)} previous year papers →</a></p>` : ''}
${practiseBox(`Practise all ${total} questions`, offer.line, practiceHref(p), offer.label, 'top')}
${mockBox(mockSeriesFor(p.examName))}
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
${p.samples.length ? `<section><h2 style="margin:26px 0 4px">${p.samples.length} solved questions from ${esc(p.title)}</h2><p class="lead" style="font-size:15px">Tap an option to check your answer. The other ${Math.max(0, total - p.samples.length)} questions are in the app.</p>${sampleHtml}</section>
<template id="practise-nudge">${practiseBox(`Practise all ${total} questions of ${p.title}`, offer.line, practiceHref(p), offer.label, 'nudge')}</template>` : ''}
<section class="cta">
  <h2>Practise all ${total} questions</h2>
  <p>Take the full ${esc(p.title)} paper as a timed test, or practise it topic by topic. Every answer comes with an explanation.</p>
  <p class="cta-note">${offer.line}</p>
  <div class="cta-row"><a class="btn" href="${practiceHref(p)}" data-practise="bottom">${esc(offer.label)}</a><a class="btn btn-ghost" href="/">See how ParikshaGPT works</a></div>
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
        ...(hub ? [{ '@type': 'ListItem', position: 3, name: hub.name, item: `${SITE_URL}${hub.href}` }] : []),
        { '@type': 'ListItem', position: hub ? 4 : 3, name: p.title, item: `${SITE_URL}${path}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  return shell({
    path, title: `${p.title} Previous Year Question Paper with Answers | ParikshaGPT`, description, body, jsonLd,
    css: HUB_CSS, kind: 'paper', start: { href: practiceHref(p), label: 'Practise' }, script: SAMPLE_JS,
  });
}

// ── Exam hub pages ───────────────────────────────────────────

interface HubLink { href: string; name: string }

/** Hubs written in this build, keyed by family slug; set in main(). */
let activeHubs = new Set<string>();

function hubFor(examName: string): HubLink | undefined {
  if (POLICE_SI_MATCH.test(examName)) return { href: POLICE_SI_HUB, name: 'TS SI & AP SI' };
  const family = familyOf(examName);
  return family && activeHubs.has(family.slug) ? { href: `/papers/${family.slug}`, name: family.name } : undefined;
}

const HUB_CSS = `
.hub-link{margin:-8px 0 20px;font-weight:700}
.practise-box{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 18px;background:var(--teal-soft);border:1.5px solid color-mix(in srgb,var(--teal) 40%,transparent);border-radius:18px;padding:16px 18px;margin:0 0 22px}
.practise-box > div{flex:1 1 260px;min-width:0}
.practise-box b{display:block;font-size:17px}
.practise-box p{margin:4px 0 0;font-size:14px;color:var(--ink-2)}
.practise-box .btn{flex:none}
@media (max-width:640px){.practise-box .btn{width:100%}}
.q + .practise-box{margin:0 0 14px}
.mock-box{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 18px;border:2px dashed var(--teal);border-radius:18px;padding:14px 18px;margin:-8px 0 22px}
.mock-box > div{flex:1 1 260px;min-width:0}
.mock-box b{display:block;font-size:16px}
.mock-box p{margin:4px 0 0;font-size:14px;color:var(--ink-2)}
@media (max-width:640px){.mock-box .btn{width:100%}}
.cta .cta-note{font-size:14px;margin:-6px 0 16px}
.cta .cta-note a{color:#fff}
.opts li{display:block;padding:0;border:0}
.opt{all:unset;box-sizing:border-box;display:flex;gap:10px;align-items:flex-start;width:100%;padding:9px 12px;border:1.5px solid var(--line);border-radius:12px;color:var(--ink);font:inherit}
.opt:not(:disabled){cursor:pointer}
.opt:not(:disabled):hover,.opt:focus-visible{border-color:var(--teal)}
.opt b{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--page);font-size:12px}
.opt.right{border-color:#16a34a;background:color-mix(in srgb,#16a34a 12%,transparent)}
.opt.right b{background:#16a34a;color:#fff}
.opt.wrong{border-color:#dc2626;background:color-mix(in srgb,#dc2626 10%,transparent)}
.opt.wrong b{background:#dc2626;color:#fff}
.verdict{margin:-4px 0 10px;font-weight:800;min-height:0}
.verdict:empty{display:none}
.verdict.ok{color:#15803d}
.verdict.no{color:#b91c1c}
.free-tag{display:inline-block;margin-left:6px;padding:1px 8px;border-radius:99px;background:var(--teal-soft);color:var(--teal-deep);font-size:12px;font-weight:800}
.paper-table td.acts{text-align:right;white-space:nowrap}
.paper-table td.acts a{display:inline-block;margin-left:12px}
@media (max-width:640px){.paper-table td.acts a{display:block;margin:0 0 4px}}
.hub-link a{text-decoration:none}
.paper-table td a{font-weight:700;text-decoration:none}
.paper-table td.n{font-weight:600}
.q-src{margin:0 0 8px;font-size:13px;color:var(--ink-3)}
`;

function yearsText(years: number[]): string {
  const ys = [...new Set(years)].sort((a, b) => a - b);
  if (ys.length === 1) return `${ys[0]}`;
  if (ys.length === 2) return `${ys[0]} and ${ys[1]}`;
  return `${ys.slice(0, -1).join(', ')} and ${ys[ys.length - 1]}`;
}

function mergeCounts(items: { name: string; count: number; subject?: string }[]): { name: string; count: number; subject?: string }[] {
  const map = new Map<string, { name: string; count: number; subject?: string }>();
  for (const it of items) {
    const key = `${it.subject ?? ''}|${it.name}`.toLowerCase();
    const cur = map.get(key);
    if (cur) cur.count += it.count;
    else map.set(key, { ...it });
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Up to `max` samples, taken in turn from each paper so every paper is shown. */
function pickHubSamples(papers: Paper[], max: number): { sample: Sample; paper: Paper }[] {
  const out: { sample: Sample; paper: Paper }[] = [];
  for (let round = 0; out.length < max; round++) {
    let added = false;
    for (const paper of papers) {
      const sample = paper.samples[round];
      if (sample && out.length < max) { out.push({ sample, paper }); added = true; }
    }
    if (!added) break;
  }
  return out;
}

/**
 * Where "Practise" on an exam page leads, and what it costs: the family's free
 * paper when it has one, otherwise its newest paper. When the free paper of the
 * board sits in another exam, the line names it.
 */
function hubOffer(family: PaperFamily, list: Paper[], all: Paper[]): { href: string; label: string; line: string } {
  const freeHere = list.find(p => p.free === true);
  if (freeHere) {
    return {
      href: practiceHref(freeHere),
      label: `Practise ${freeHere.title} free`,
      line: `${esc(freeHere.title)} is free to practise in full. Sign in with Google in one tap. The other ${esc(family.name)} papers are in Premium (${PREMIUM_PLANS.half_yearly.price} for 6 months).`,
    };
  }
  const newest = list[0];
  const boardFree = all.find(p => p.free === true && p.commission === newest.commission);
  const known = list.some(p => p.free === false);
  return {
    href: practiceHref(newest),
    label: `Practise ${newest.title}`,
    line: known
      ? `Sign in free with Google. ${esc(family.name)} papers are in Premium (${PREMIUM_PLANS.half_yearly.price} for 6 months).` +
        (boardFree ? ` <a href="/papers/${boardFree.slug}">${esc(boardFree.title)}</a> is free to practise.` : '')
      : `Sign in free with Google in one tap. One full paper from each exam board is free; ${PREMIUM_LINE}.`,
  };
}

function renderHubPage(family: PaperFamily, papers: Paper[], allHubs: { family: PaperFamily; papers: Paper[] }[], all: Paper[]): string {
  const list = [...papers].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title, 'en', { numeric: true }));
  const path = `/papers/${family.slug}`;
  const totalQ = list.reduce((n, p) => n + p.total, 0);
  const years = yearsText(list.map(p => p.year));
  const subjects = mergeCounts(list.flatMap(p => p.subjects));
  const topics = mergeCounts(list.flatMap(p => p.topics)).filter(t => t.count > 1).slice(0, 12);
  const top = subjects[0];
  const samples = pickHubSamples(list, 6);
  const heading = `${family.name} Previous Year Question Papers with Answers`;

  const lead =
    `ParikshaGPT has ${list.length} ${family.name} papers from ${years}, with ${totalQ.toLocaleString('en-IN')} questions in all. ` +
    `${family.about} Open a paper for its subject-wise analysis and solved questions, or practise the full paper in the app.`;

  const offer = hubOffer(family, list, all);
  const paperRows = list.map(p =>
    `<tr><td><a href="/papers/${p.slug}">${esc(p.title)}</a>${p.free === true ? ' <span class="free-tag">Free</span>' : ''}</td><td class="n">${p.year}</td><td class="n">${p.total}</td>` +
    `<td class="acts"><a href="/papers/${p.slug}">Open</a><a href="${practiceHref(p)}" data-practise="row">Practise</a></td></tr>`,
  ).join('');

  const subjectRows = subjects.slice(0, 12).map(s =>
    `<li><span>${esc(s.name)}</span><em>${s.count} · ${pct(s.count, totalQ)}%</em><i><u style="width:${pct(s.count, top.count)}%"></u></i></li>`,
  ).join('');

  const topicRows = topics.map((t, i) =>
    `<tr><td><b>${i + 1}. ${esc(t.name)}</b>${t.subject ? `<small>${esc(t.subject)}</small>` : ''}</td><td class="n">${t.count} questions</td></tr>`,
  ).join('');

  const sampleHtml = samples.map(({ sample, paper }, i) =>
    renderSample(sample, i, `From <a href="/papers/${paper.slug}">${esc(paper.title)}</a>`)).join('\n');

  const otherHubs = allHubs.filter(h => h.family.slug !== family.slug);
  const sameBoard = otherHubs.filter(h => h.family.commission === family.commission);
  const relatedHubs = [...sameBoard, ...otherHubs.filter(h => !sameBoard.includes(h))].slice(0, 9);
  const relatedHtml = relatedHubs.length
    ? `<section class="card"><h2>Previous papers for other exams</h2><p class="sub">Every paper with analysis and solved questions.</p><ul class="links">${relatedHubs
      .map(h => `<li><a href="/papers/${h.family.slug}">${esc(h.family.name)}<small>${h.papers.length} papers</small></a></li>`).join('')}</ul></section>`
    : '';

  const faqs: [string, string][] = [
    [`How many ${family.name} previous year papers are on ParikshaGPT?`,
      `${list.length} papers: ${list.map(p => p.title).join('; ')}. Together they have ${totalQ.toLocaleString('en-IN')} questions.`],
    [`Which subject has the most questions in ${family.name} papers?`,
      `${top.name}, with ${top.count} of the ${totalQ.toLocaleString('en-IN')} questions (${pct(top.count, totalQ)}%)` +
      (subjects[1] ? `, followed by ${subjects[1].name} (${subjects[1].count})` : '') + '.'],
    [`Do the ${family.name} papers come with answers?`,
      'Yes. Every question has an answer and an explanation. Answers that come from an unofficial key are marked as unofficial.'],
    [`Can I download the ${family.name} previous papers as a PDF?`,
      'No. The papers are for practice online: answer each question, check it and read the explanation. You can take a full paper as a timed test or practise topic by topic.'],
    [`Are the ${family.name} previous papers free?`,
      `Each paper has a free page with solved sample questions. One full paper from each exam board is free to practise after you sign in, and Premium opens every paper for ${PREMIUM_PLANS.half_yearly.price} for 6 months.`],
  ];

  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/papers">Solved papers</a> › ${esc(family.name)}</nav>
<h1>${esc(heading)}</h1>
<p class="lead">${esc(lead)}</p>
${practiseBox(`Practise ${family.name} papers`, offer.line, offer.href, offer.label, 'top')}
${mockBox(mockSeriesFor(family.name))}
<div class="tiles">
  <div class="tile"><b>${list.length}</b><small>Papers</small></div>
  <div class="tile"><b>${totalQ.toLocaleString('en-IN')}</b><small>Questions</small></div>
  <div class="tile"><b>${esc(years)}</b><small>Years</small></div>
  <div class="tile"><b>${esc(top.name)}</b><small>Most questions (${pct(top.count, totalQ)}%)</small></div>
</div>
<section class="card">
  <h2>All ${esc(family.name)} papers</h2>
  <p class="sub">Open a paper for its analysis and solved questions, or practise it in the app.</p>
  <table class="paper-table"><thead><tr><th>Paper</th><th style="text-align:right">Year</th><th style="text-align:right">Questions</th><th><span hidden>Open or practise</span></th></tr></thead><tbody>${paperRows}</tbody></table>
</section>
<section class="card">
  <h2>Subject-wise questions across all papers</h2>
  <p class="sub">How the ${totalQ.toLocaleString('en-IN')} questions are spread across subjects.</p>
  <ul class="bars">${subjectRows}</ul>
</section>
${topicRows ? `<section class="card"><h2>Most-asked ${esc(family.name)} topics</h2><p class="sub">Topics that came most often across these papers.</p><table><tbody>${topicRows}</tbody></table></section>` : ''}
${sampleHtml ? `<section><h2 style="margin:26px 0 4px">Solved ${esc(family.name)} questions</h2><p class="lead" style="font-size:15px">Tap an option to check your answer.</p>${sampleHtml}</section>
<template id="practise-nudge">${practiseBox(`Practise full ${family.name} papers`, offer.line, offer.href, offer.label, 'nudge')}</template>` : ''}
<section class="cta">
  <h2>Practise every ${esc(family.name)} paper</h2>
  <p>Take a full paper as a timed test, or practise one topic across all years. Every answer comes with an explanation.</p>
  <p class="cta-note">${offer.line}</p>
  <div class="cta-row"><a class="btn" href="${offer.href}" data-practise="bottom">${esc(offer.label)}</a><a class="btn btn-ghost" href="/papers">All solved papers</a></div>
</section>
${relatedHtml}
<section class="card faq"><h2>Questions about ${esc(family.name)} previous papers</h2>${faqs.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>
`;

  const description =
    `${list.length} ${family.name} previous year question papers (${years}) with answers: ${totalQ.toLocaleString('en-IN')} questions, ` +
    `subject-wise analysis, most-asked topics and solved questions with explanations.`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Solved papers', item: `${SITE_URL}/papers` },
        { '@type': 'ListItem', position: 3, name: family.name, item: `${SITE_URL}${path}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: heading,
      numberOfItems: list.length,
      itemListElement: list.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.title, url: `${SITE_URL}/papers/${p.slug}` })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ];

  return shell({
    path, title: `${heading} | ParikshaGPT`, description, body, jsonLd,
    css: HUB_CSS, kind: 'exam-hub', start: { href: offer.href, label: 'Practise' }, script: SAMPLE_JS,
  });
}

function renderIndexPage(papers: Paper[], hubs: { family: PaperFamily; papers: Paper[] }[]): string {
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
${hubs.length ? `<section class="card" id="by-exam">
  <h2>Previous papers by exam</h2>
  <p class="sub">Every paper of one exam on one page.</p>
  <ul class="links"><li><a href="${POLICE_SI_HUB}">TS SI &amp; AP SI<small>Police Sub-Inspector papers</small></a></li>${hubs.map(h => `<li><a href="/papers/${h.family.slug}">${esc(h.family.name)}<small>${h.papers.length} papers</small></a></li>`).join('')}</ul>
</section>` : ''}
${sections}
<section class="cta">
  <h2>Practise full papers, timed like the real exam</h2>
  <p>Every question with an explanation, a score after each test and a clear next step.</p>
  <div class="cta-row"><a class="btn" href="/">Start free</a></div>
</section>
`;
  return shell({
    kind: 'papers-index',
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

function addToSitemap(papers: Paper[], hubs: { family: PaperFamily }[]): void {
  const file = join(DIST_DIR, 'sitemap.xml');
  if (!existsSync(file)) {
    console.warn('  paper-pages: dist/sitemap.xml not found; pages not added to the sitemap.');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const entries = [
    `  <url>\n    <loc>${SITE_URL}/papers</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`,
    ...hubs.map(h => `  <url>\n    <loc>${SITE_URL}/papers/${h.family.slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`),
    ...papers.map(p => `  <url>\n    <loc>${SITE_URL}/papers/${p.slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`),
  ].join('\n');
  const xml = readFileSync(file, 'utf-8');
  if (xml.includes(`${SITE_URL}/papers</loc>`)) return;
  writeFileSync(file, xml.replace('</urlset>', `${entries}\n</urlset>`), 'utf-8');
}

/** Lists the hubs and papers in dist/llms.txt, so AI answer engines can find them. */
function addToLlmsTxt(papers: Paper[], hubs: { family: PaperFamily; papers: Paper[] }[]): void {
  const file = join(DIST_DIR, 'llms.txt');
  if (!existsSync(file)) return;
  const txt = readFileSync(file, 'utf-8');
  if (txt.includes('## Previous year papers by exam')) return;
  const hubLines = [
    `- [TS SI & AP SI previous year question papers](${SITE_URL}${POLICE_SI_HUB}): Police Sub-Inspector papers from TSLPRB and APSLPRB with answers.`,
    ...hubs.map(h => `- [${h.family.name} previous year question papers](${SITE_URL}/papers/${h.family.slug}): ${h.papers.length} papers (${yearsText(h.papers.map(p => p.year))}), ${h.papers.reduce((n, p) => n + p.total, 0)} questions, with answers and explanations.`),
  ];
  const paperLines = papers.map(p => `- [${p.title} question paper](${SITE_URL}/papers/${p.slug}): ${p.total} questions with subject-wise analysis and solved sample questions.`);
  const extra = `\n## Previous year papers by exam\n\n${hubLines.join('\n')}\n\n## Every solved paper\n\n${paperLines.join('\n')}\n`;
  writeFileSync(file, txt.replace(/\s*$/, '\n') + extra, 'utf-8');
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

  await loadMockTests(api);
  const hubs = groupFamilies(papers);
  activeHubs = new Set(hubs.map(h => h.family.slug));
  const slugs = new Set(papers.map(p => p.slug));
  for (const h of hubs) {
    if (slugs.has(h.family.slug)) throw new Error(`hub slug ${h.family.slug} clashes with a paper page`);
  }

  mkdirSync(join(DIST_DIR, 'papers'), { recursive: true });
  for (const p of papers) {
    writeFileSync(join(DIST_DIR, 'papers', `${p.slug}.html`), renderPaperPage(p, papers), 'utf-8');
  }
  for (const h of hubs) {
    writeFileSync(join(DIST_DIR, 'papers', `${h.family.slug}.html`), renderHubPage(h.family, h.papers, hubs, papers), 'utf-8');
  }
  writeFileSync(join(DIST_DIR, 'papers.html'), renderIndexPage(papers, hubs), 'utf-8');
  addToSitemap(papers, hubs);
  addToLlmsTxt(papers, hubs);
  console.log(`generate-paper-pages: wrote ${hubs.length} exam hub pages: ${hubs.map(h => h.family.slug).join(', ')}`);

  const questions = papers.reduce((n, p) => n + p.total, 0);
  const thin = papers.filter(p => p.samples.length < SAMPLE_COUNT);
  console.log(`generate-paper-pages: wrote ${papers.length} paper pages covering ${questions} questions, plus /papers.`);
  if (thin.length) console.log(`  ${thin.length} pages have fewer than ${SAMPLE_COUNT} sample questions: ${thin.map(p => `${p.slug} (${p.samples.length})`).join(', ')}`);
}

main().catch(error => {
  // Never fail the deploy over these pages.
  console.warn(`generate-paper-pages: unexpected error (${(error as Error).message}); skipping.`);
});
