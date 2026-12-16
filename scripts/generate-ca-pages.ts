/**
 * Runs after generate-paper-pages.ts. Writes the public current-affairs pages
 * Google can index, from the backend's GET /ca/pages:
 *
 *   dist/current-affairs/<date>/<story>.html  → /current-affairs/2026-12-13/<story>
 *   dist/current-affairs/<yyyy-mm>.html       → /current-affairs/2026-12  (month archive)
 *   dist/current-affairs/archive.html         → /current-affairs/archive  (all months)
 *   dist/ca-latest.json                       → the latest day's headlines, for the
 *                                               website's "Daily current affairs" section
 *
 * Firebase Hosting has `cleanUrls: true`, so these are served without rewrites;
 * /current-affairs and /current-affairs/<date> stay the app's own pages (no file
 * is written at those addresses). Story addresses come from src/lib/caSlug.ts,
 * which the app also uses, so a story page link opened in the app opens the same
 * story, and the app's Share button shares the story page.
 *
 * The production deploy runs once a day after the 6 PM IST edition is published
 * (.github/workflows/firebase-deploy.yml), so each day's stories get pages the
 * same evening. If the backend cannot be reached, the script logs a warning and
 * exits without failing the build.
 *
 * ca-latest.json lets the website show the latest headlines as soon as the page
 * opens, from the website host itself, without waiting for the API server (which
 * can take seconds to wake up). The section still asks the API and shows its copy
 * when it arrives, so an edition published after the build is not missed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORY, FALLBACK_CATEGORY } from '../src/lib/caCategories';
import { caMonthPath, caStoryPath, caStorySlugs } from '../src/lib/caSlug';
import { SITE_URL, esc, shell } from './static-page';

const DEFAULT_API_URL = 'https://api.parikshagpt.in';
const FETCH_TIMEOUT_MS = 60_000;
const EARLIER_DAYS = 6;

// ── Types ─────────────────────────────────────────────────────

type Letter = 'A' | 'B' | 'C' | 'D';
const LETTERS: Letter[] = ['A', 'B', 'C', 'D'];

interface StoryText {
  headline: string;
  summary?: string;
  facts?: string[];
  key_fact?: { label?: string; value?: string } | null;
  exam_angle?: string;
  static_link?: string;
  syllabus?: { subject?: string; topic?: string; pyqs?: number } | null;
  mains_question?: string;
  context?: { what?: string; why?: string; related?: { term?: string; meaning?: string }[] } | null;
}

interface ApiStory {
  rank: number;
  category: string;
  category_label: string;
  tags: string[];
  en: StoryText;
  source_names: string[];
}

interface ApiMcq {
  rank: number;
  item_rank: number;
  answer: Letter;
  en: { question?: string; options?: Partial<Record<Letter, string>>; explanation?: string };
}

interface ApiEdition {
  date: string;
  items: ApiStory[];
  mcqs: ApiMcq[];
}

interface Story extends ApiStory {
  date: string;
  slug: string;
  path: string;
  mcq: ApiMcq | null;
}

interface Day {
  date: string;
  stories: Story[];
  quizCount: number;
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

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

function goodMcq(m: ApiMcq): boolean {
  return !!m && LETTERS.includes(m.answer) && !!m.en && isText(m.en.question) &&
    !!m.en.options && LETTERS.every(l => isText(m.en.options?.[l]));
}

/** Well-formed days only, newest first, so a bad row can never break a page. */
export function toDays(editions: unknown): Day[] {
  if (!Array.isArray(editions)) return [];
  const days: Day[] = [];
  for (const e of editions as ApiEdition[]) {
    if (!e || typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || !Array.isArray(e.items)) continue;
    const items = e.items.filter(i =>
      i && Number.isInteger(i.rank) && i.en && isText(i.en.headline) && typeof i.category === 'string');
    if (!items.length) continue;
    const slugs = caStorySlugs(items);
    const mcqs = (Array.isArray(e.mcqs) ? e.mcqs : []).filter(goodMcq);
    const stories = items
      .sort((a, b) => a.rank - b.rank)
      .map(i => {
        const slug = slugs.get(i.rank)!;
        return {
          ...i,
          tags: Array.isArray(i.tags) ? i.tags.filter(isText) : [],
          source_names: Array.isArray(i.source_names) ? i.source_names.filter(isText) : [],
          date: e.date,
          slug,
          path: caStoryPath(e.date, slug),
          mcq: mcqs.find(m => m.item_rank === i.rank) ?? null,
        };
      });
    days.push({ date: e.date, stories, quizCount: mcqs.length });
  }
  return days.sort((a, b) => b.date.localeCompare(a.date));
}

// ── Text helpers ──────────────────────────────────────────────

const plain = (s: string) => s.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
/** Escaped text with the cards' **bold** marks as <strong>. */
const rich = (s: string) => esc(s.trim()).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\*\*/g, '');

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...opts }).format(new Date(`${iso}T00:00:00Z`));
const longDate = (iso: string) => fmt(iso, { day: 'numeric', month: 'long', year: 'numeric' });
const dayName = (iso: string) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const monthName = (iso: string) => fmt(`${iso.slice(0, 7)}-01`, { month: 'long', year: 'numeric' });

function clip(s: string, max: number): string {
  const t = plain(s);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20))}…`;
}

const tone = (category: string) => (CATEGORY[category] ?? FALLBACK_CATEGORY).tone;
const catChip = (s: { category: string; category_label: string }) =>
  `<span class="ca-cat" data-tone="${tone(s.category)}">${esc(s.category_label)}</span>`;
const tagChips = (tags: string[]) => tags.map(t => `<span class="ca-tag">${esc(t)}</span>`).join('');

// ── Styles (added to the shared static page frame) ────────────

const CA_CSS = `
.ca-meta{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0 2px;font-size:12.5px;font-weight:800}
.ca-meta time{margin-left:4px;color:var(--ink-3);font-weight:600;font-size:13px}
.ca-cat{--tone:#0b7d6e;--tone-soft:#e6f7f4;padding:3px 9px;border-radius:99px;background:var(--tone-soft);color:var(--tone);letter-spacing:.03em;text-transform:uppercase;font-size:11.5px;font-weight:900}
.ca-cat[data-tone="coral"]{--tone:#be123c;--tone-soft:#ffe4e6}
.ca-cat[data-tone="sky"]{--tone:#0369a1;--tone-soft:#e0f2fe}
.ca-cat[data-tone="violet"]{--tone:#6d28d9;--tone-soft:#ede9fe}
.ca-cat[data-tone="green"]{--tone:#15803d;--tone-soft:#dcfce7}
.ca-cat[data-tone="amber"]{--tone:#b45309;--tone-soft:#fef3c7}
.ca-cat[data-tone="slate"]{--tone:#43536a;--tone-soft:#eef2f7}
@media (prefers-color-scheme:dark){
.ca-cat{--tone:#5eead4;--tone-soft:#0f2f2c}
.ca-cat[data-tone="coral"]{--tone:#fda4af;--tone-soft:#3a1620}
.ca-cat[data-tone="sky"]{--tone:#7dd3fc;--tone-soft:#0c2a3d}
.ca-cat[data-tone="violet"]{--tone:#c4b5fd;--tone-soft:#251a42}
.ca-cat[data-tone="green"]{--tone:#86efac;--tone-soft:#0f2e1b}
.ca-cat[data-tone="amber"]{--tone:#fcd34d;--tone-soft:#2a210d}
.ca-cat[data-tone="slate"]{--tone:#c3cede;--tone-soft:#1b2638}}
.ca-tag{padding:2px 8px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--ink-2);font-size:11.5px}
.ca-key{display:inline-grid;gap:2px;margin:0 0 20px;padding:12px 16px;border-radius:14px;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--teal)}
.ca-key small{color:var(--ink-3);font-size:12.5px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}
.ca-key b{font-size:20px;line-height:1.3}
.ca-facts{margin:0;padding-left:20px;display:grid;gap:8px}
.ca-syl{margin:12px 0 0;font-size:14px;color:var(--ink-2)}
.card h3{font-size:15.5px;margin:14px 0 4px}
.card h3:first-of-type{margin-top:8px}
.card p{margin:0 0 6px}
.ca-terms{margin:4px 0 0;display:grid;gap:8px}
.ca-terms dt{font-weight:800}
.ca-terms dd{margin:0;color:var(--ink-2)}
.ca-src{font-size:13.5px;color:var(--ink-3);margin:-4px 0 18px}
.ca-day{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.ca-day a{display:grid;gap:4px;padding:11px 10px;margin:0 -10px;border-radius:12px;text-decoration:none;color:var(--ink)}
.ca-day a:hover{background:var(--page)}
.ca-day a > span{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.ca-day b{font-size:15.5px;line-height:1.4}
.ca-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 20px;padding:0;list-style:none}
.ca-chips li{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:var(--ink-2)}
.ca-pager{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:6px 0 18px;font-weight:800}
.ca-pager a{text-decoration:none}
.card .sub a{font-weight:700}
`;

// ── Pages ─────────────────────────────────────────────────────

function crumbsLd(items: [string, string][]): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${SITE_URL}${path}` })),
  };
}

function renderMcq(m: ApiMcq): string {
  const opts = LETTERS.map(l => `<li><b>${l}</b><span>${rich(m.en.options![l]!)}</span></li>`).join('');
  return `<section class="card">
  <h2>Practice question</h2>
  <p class="q-text">${rich(m.en.question!)}</p>
  <ul class="opts">${opts}</ul>
  <details>
    <summary>Show answer</summary>
    <div class="ans">
      <p class="key">Answer: ${m.answer}. ${rich(m.en.options![m.answer]!)}</p>
      ${isText(m.en.explanation) ? `<p>${rich(m.en.explanation)}</p>` : ''}
    </div>
  </details>
</section>`;
}

export function renderStoryPage(s: Story, day: Day, days: Day[]): string {
  const en = s.en;
  const headline = plain(en.headline);
  const facts = (Array.isArray(en.facts) ? en.facts : []).filter(isText);
  const ctx = en.context && typeof en.context === 'object' ? en.context : null;
  const related = (ctx?.related ?? []).filter(r => r && isText(r.term) && isText(r.meaning));
  const syl = en.syllabus && isText(en.syllabus.subject) ? en.syllabus : null;
  const others = day.stories.filter(o => o.rank !== s.rank);
  const earlier = days.filter(d => d.date < day.date).slice(0, EARLIER_DAYS);
  const month = monthName(day.date);

  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/current-affairs">Current affairs</a> › <a href="${caMonthPath(day.date)}">${esc(month)}</a> › <a href="${caMonthPath(day.date)}#d-${day.date}">${esc(longDate(day.date))}</a></nav>
<div class="ca-meta">${catChip(s)}${tagChips(s.tags)}<time datetime="${day.date}">${esc(longDate(day.date))}</time></div>
<h1>${esc(headline)}</h1>
${isText(en.summary) ? `<p class="lead">${rich(en.summary)}</p>` : ''}
${en.key_fact && isText(en.key_fact.label) && isText(en.key_fact.value)
    ? `<div class="ca-key"><small>${esc(plain(en.key_fact.label))}</small><b>${esc(plain(en.key_fact.value))}</b></div>` : ''}
${facts.length ? `<section class="card"><h2>Key points for prelims</h2><ul class="ca-facts">${facts.map(f => `<li>${rich(f)}</li>`).join('')}</ul></section>` : ''}
${isText(en.exam_angle) || syl ? `<section class="card"><h2>Why it matters for your exam</h2>
  ${isText(en.exam_angle) ? `<p>${rich(en.exam_angle)}</p>` : ''}
  ${isText(en.static_link) ? `<p>${rich(en.static_link)}</p>` : ''}
  ${syl ? `<p class="ca-syl">Syllabus: <b>${esc(syl.subject!)}</b>${isText(syl.topic) ? ` › ${esc(syl.topic)}` : ''}${Number(syl.pyqs) > 0 ? ` · ${Number(syl.pyqs)} past exam questions on this topic in ParikshaGPT` : ''}</p>` : ''}
</section>` : ''}
${ctx && (isText(ctx.what) || isText(ctx.why) || related.length) ? `<section class="card"><h2>Background</h2>
  ${isText(ctx.what) ? `<h3>What is it?</h3><p>${rich(ctx.what)}</p>` : ''}
  ${isText(ctx.why) ? `<h3>Why it matters</h3><p>${rich(ctx.why)}</p>` : ''}
  ${related.length ? `<h3>Related terms</h3><dl class="ca-terms">${related.map(r => `<div><dt>${esc(plain(r.term!))}</dt><dd>${rich(r.meaning!)}</dd></div>`).join('')}</dl>` : ''}
</section>` : ''}
${s.mcq ? renderMcq(s.mcq) : ''}
${isText(en.mains_question) ? `<section class="card"><h2>Mains practice question</h2><p>${rich(en.mains_question)}</p></section>` : ''}
${s.source_names.length ? `<p class="ca-src">Checked against: ${esc(s.source_names.join(', '))}</p>` : ''}
<section class="cta">
  <h2>Read all of ${esc(longDate(day.date))} in the app</h2>
  <p>All ${day.stories.length} ${day.stories.length === 1 ? 'story' : 'stories'} of the day${day.quizCount ? `, a ${day.quizCount}-question quiz` : ''} and every story in తెలుగు. Free, no sign-in needed to read.</p>
  <div class="cta-row"><a class="btn" href="/current-affairs/${day.date}#ca-${s.rank}">Open in the app</a><a class="btn btn-ghost" href="/">Practise past papers free</a></div>
</section>
${others.length ? `<section class="card"><h2>More from ${esc(longDate(day.date))}</h2><ul class="links">${others
    .map(o => `<li><a href="${o.path}">${esc(plain(o.en.headline))}<small>${esc(o.category_label)}</small></a></li>`).join('')}</ul></section>` : ''}
${earlier.length ? `<section class="card"><h2>Earlier editions</h2><ul class="links">${earlier
    .map(d => `<li><a href="${caMonthPath(d.date)}#d-${d.date}">${esc(dayName(d.date))}<small>${d.stories.length} ${d.stories.length === 1 ? 'story' : 'stories'}</small></a></li>`).join('')}</ul>
  <p class="sub" style="margin:12px 0 0"><a href="${caMonthPath(day.date)}">All stories from ${esc(month)}</a> · <a href="/current-affairs/archive">All months</a></p></section>` : ''}
`;

  const description = clip(isText(en.summary) ? en.summary : headline, 158);
  const url = `${SITE_URL}${s.path}`;
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      headline: clip(headline, 110),
      description,
      datePublished: `${day.date}T18:00:00+05:30`,
      dateModified: `${day.date}T18:00:00+05:30`,
      inLanguage: 'en-IN',
      isAccessibleForFree: true,
      articleSection: s.category_label,
      keywords: [...s.tags, s.category_label, 'current affairs'].join(', '),
      mainEntityOfPage: url,
      image: [`${SITE_URL}/og-image-1200x630.png`],
      author: { '@type': 'Organization', name: 'ParikshaGPT', url: `${SITE_URL}/` },
      publisher: { '@type': 'Organization', name: 'ParikshaGPT', logo: { '@type': 'ImageObject', url: `${SITE_URL}/apple-touch-icon.png` } },
    },
    crumbsLd([['Home', '/'], ['Current affairs', '/current-affairs'], [month, caMonthPath(day.date)], [clip(headline, 80), s.path]]),
  ];
  return shell({
    kind: 'ca-story',
    path: s.path,
    title: `${clip(headline, 70)} | Current Affairs ${fmt(day.date, { day: 'numeric', month: 'short', year: 'numeric' })}`,
    description,
    body,
    jsonLd,
    css: CA_CSS,
    head: `<meta property="article:published_time" content="${day.date}T18:00:00+05:30" />\n<meta property="article:section" content="${esc(s.category_label)}" />`,
  });
}

export function renderMonthPage(month: string, days: Day[], months: string[]): string {
  const stories = days.reduce((n, d) => n + d.stories.length, 0);
  const quiz = days.reduce((n, d) => n + d.quizCount, 0);
  const counts = new Map<string, { label: string; category: string; n: number }>();
  for (const d of days) for (const s of d.stories) {
    const c = counts.get(s.category) ?? { label: s.category_label, category: s.category, n: 0 };
    c.n += 1;
    counts.set(s.category, c);
  }
  const topics = [...counts.values()].sort((a, b) => b.n - a.n);
  const name = monthName(`${month}-01`);
  const i = months.indexOf(month);
  const newer = i > 0 ? months[i - 1] : null;
  const older = i >= 0 && i < months.length - 1 ? months[i + 1] : null;
  const path = `/current-affairs/${month}`;

  const sections = days.map(d => `<section class="card" id="d-${d.date}">
  <h2>${esc(dayName(d.date))}</h2>
  <p class="sub">${d.stories.length} ${d.stories.length === 1 ? 'story' : 'stories'}${d.quizCount ? ` · ${d.quizCount}-question quiz` : ''} · <a href="/current-affairs/${d.date}">Read this day in the app</a></p>
  <ul class="ca-day">${d.stories.map(s => `<li><a href="${s.path}"><span>${catChip(s)}${tagChips(s.tags)}</span><b>${esc(plain(s.en.headline))}</b></a></li>`).join('')}</ul>
</section>`).join('\n');

  const pager = `<nav class="ca-pager" aria-label="Other months">${older ? `<a href="/current-affairs/${older}">‹ ${esc(monthName(`${older}-01`))}</a>` : '<span></span>'}${newer ? `<a href="/current-affairs/${newer}">${esc(monthName(`${newer}-01`))} ›</a>` : ''}</nav>`;

  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/current-affairs">Current affairs</a> › <a href="/current-affairs/archive">Archive</a> › ${esc(name)}</nav>
<h1>Current affairs ${esc(name)}</h1>
<p class="lead">Daily current affairs for APPSC, TGPSC and UPSC from ${esc(name)}: ${stories} ${stories === 1 ? 'story' : 'stories'} across ${days.length} ${days.length === 1 ? 'edition' : 'editions'}, each with key facts for prelims, the exam angle, background and a practice question. Free to read.</p>
<div class="tiles">
  <div class="tile"><b>${days.length}</b><small>Daily editions</small></div>
  <div class="tile"><b>${stories}</b><small>Stories</small></div>
  <div class="tile"><b>${quiz}</b><small>Quiz questions</small></div>
  <div class="tile"><b>${topics.length}</b><small>Topics</small></div>
</div>
<ul class="ca-chips" aria-label="Stories by topic">${topics.map(t => `<li><span class="ca-cat" data-tone="${tone(t.category)}">${esc(t.label)}</span>${t.n}</li>`).join('')}</ul>
${pager}
${sections}
${pager}
<section class="cta">
  <h2>Get each day's current affairs at 6 PM</h2>
  <p>Up to 10 exam-relevant stories every evening, in English and తెలుగు, with a short quiz. Free to read, no sign-in needed.</p>
  <div class="cta-row"><a class="btn" href="/current-affairs">Read today's current affairs</a><a class="btn btn-ghost" href="/">Practise past papers free</a></div>
</section>
`;
  return shell({
    kind: 'ca-month',
    path,
    title: `Current Affairs ${name}: Daily for APPSC, TGPSC & UPSC | ParikshaGPT`,
    description: clip(`Current affairs ${name} for APPSC, TGPSC and UPSC: ${stories} stories in ${days.length} daily editions with key facts, exam angle, background and practice questions.`, 158),
    body,
    ogType: 'website',
    css: CA_CSS,
    jsonLd: [
      crumbsLd([['Home', '/'], ['Current affairs', '/current-affairs'], ['Archive', '/current-affairs/archive'], [name, path]]),
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: `Current affairs ${name}`,
        url: `${SITE_URL}${path}`,
        inLanguage: 'en-IN',
        isAccessibleForFree: true,
      },
    ],
  });
}

export function renderArchivePage(byMonth: Map<string, Day[]>): string {
  const months = [...byMonth.keys()];
  const total = [...byMonth.values()].reduce((n, ds) => n + ds.reduce((m, d) => m + d.stories.length, 0), 0);
  const body = `
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> › <a href="/current-affairs">Current affairs</a> › Archive</nav>
<h1>Current affairs archive</h1>
<p class="lead">Every daily edition of ParikshaGPT current affairs for APPSC, TGPSC and UPSC, month by month: ${total} ${total === 1 ? 'story' : 'stories'} so far. Each story has key facts for prelims, the exam angle, background and a practice question.</p>
<section class="card"><h2>Months</h2><ul class="links">${months.map(m => {
    const ds = byMonth.get(m)!;
    const n = ds.reduce((k, d) => k + d.stories.length, 0);
    return `<li><a href="/current-affairs/${m}">${esc(monthName(`${m}-01`))}<small>${n} ${n === 1 ? 'story' : 'stories'} · ${ds.length} ${ds.length === 1 ? 'edition' : 'editions'}</small></a></li>`;
  }).join('')}</ul></section>
<section class="cta">
  <h2>Today's current affairs</h2>
  <p>Up to 10 stories every evening at 6 PM, in English and తెలుగు, with a short quiz.</p>
  <div class="cta-row"><a class="btn" href="/current-affairs">Read today's current affairs</a></div>
</section>
`;
  return shell({
    kind: 'ca-archive',
    path: '/current-affairs/archive',
    title: 'Current Affairs Archive for APPSC, TGPSC & UPSC | ParikshaGPT',
    description: clip(`Month-by-month archive of daily current affairs for APPSC, TGPSC and UPSC: ${total} stories with key facts, exam angle and practice questions.`, 158),
    body,
    ogType: 'website',
    css: CA_CSS,
    jsonLd: [crumbsLd([['Home', '/'], ['Current affairs', '/current-affairs'], ['Archive', '/current-affairs/archive']])],
  });
}

export function addToSitemap(distDir: string, days: Day[], months: string[]): void {
  const file = join(distDir, 'sitemap.xml');
  if (!existsSync(file)) {
    console.warn('  ca-pages: dist/sitemap.xml not found; pages not added to the sitemap.');
    return;
  }
  const xml = readFileSync(file, 'utf-8');
  if (xml.includes(`${SITE_URL}/current-affairs/archive</loc>`)) return;
  const url = (loc: string, lastmod: string, freq: string, priority: string) =>
    `  <url>\n    <loc>${SITE_URL}${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${freq}</changefreq>\n    <priority>${priority}</priority>\n  </url>`;
  const latestIn = (m: string) => days.find(d => d.date.startsWith(m))!.date;
  const entries = [
    url('/current-affairs/archive', days[0].date, 'daily', '0.6'),
    ...months.map(m => url(`/current-affairs/${m}`, latestIn(m), 'daily', '0.6')),
    ...days.flatMap(d => d.stories.map(s => url(s.path, d.date, 'monthly', '0.6'))),
  ].join('\n');
  writeFileSync(file, xml.replace('</urlset>', `${entries}\n</urlset>`), 'utf-8');
}

// ── Latest headlines for the website ─────────────────────────

export const LATEST_FILE = 'ca-latest.json';

/** The latest day in the shape the website section reads: headlines and labels only. */
export function latestSnapshot(day: Day): object {
  return {
    date: day.date,
    items: day.stories.map(s => ({ id: s.rank, rank: s.rank, category: s.category, tags: s.tags, en: { headline: s.en.headline } })),
    mcqs: [],
    quiz: day.quizCount,
  };
}

export function writeLatestSnapshot(days: Day[], outDir: string): void {
  if (!days.length) return;
  writeFileSync(join(outDir, LATEST_FILE), JSON.stringify(latestSnapshot(days[0])), 'utf-8');
}

// ── Main ─────────────────────────────────────────────────────

export function writePages(days: Day[], outDir: string): { stories: number; months: string[] } {
  const byMonth = new Map<string, Day[]>();
  for (const d of days) {
    const m = d.date.slice(0, 7);
    if (!byMonth.has(m)) byMonth.set(m, []);
    byMonth.get(m)!.push(d);
  }
  const months = [...byMonth.keys()];
  const base = join(outDir, 'current-affairs');
  let stories = 0;
  for (const d of days) {
    mkdirSync(join(base, d.date), { recursive: true });
    for (const s of d.stories) {
      writeFileSync(join(base, d.date, `${s.slug}.html`), renderStoryPage(s, d, days), 'utf-8');
      stories += 1;
    }
  }
  for (const m of months) writeFileSync(join(base, `${m}.html`), renderMonthPage(m, byMonth.get(m)!, months), 'utf-8');
  writeFileSync(join(base, 'archive.html'), renderArchivePage(byMonth), 'utf-8');
  return { stories, months };
}

async function main(): Promise<void> {
  const DIST_DIR = join(import.meta.dirname, '..', 'dist');
  const api = (process.env.CA_PAGES_API_URL || process.env.PAPER_PAGES_API_URL || process.env.VITE_API_URL || DEFAULT_API_URL)
    .trim().replace(/\/+$/, '');
  if (!existsSync(DIST_DIR)) {
    console.warn('generate-ca-pages: dist/ not found; run vite build first. Skipping.');
    return;
  }
  let data: { editions?: unknown };
  try {
    data = await fetchJson<{ editions?: unknown }>(`${api}/ca/pages`);
  } catch (error) {
    console.warn(`generate-ca-pages: could not read ${api}/ca/pages (${(error as Error).message}); skipping current affairs pages.`);
    return;
  }
  const days = toDays(data?.editions);
  if (!days.length) {
    console.warn('generate-ca-pages: the backend returned no published stories; skipping.');
    return;
  }
  const { stories, months } = writePages(days, DIST_DIR);
  addToSitemap(DIST_DIR, days, months);
  writeLatestSnapshot(days, DIST_DIR);
  console.log(`generate-ca-pages: wrote ${stories} story pages from ${days.length} days, ${months.length} month pages, /current-affairs/archive and ${LATEST_FILE} (${days[0].date}).`);
}

if (!process.env.VITEST) {
  main().catch(error => {
    // Never fail the deploy over these pages.
    console.warn(`generate-ca-pages: unexpected error (${(error as Error).message}); skipping.`);
  });
}
