import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LATEST_FILE, addToSitemap, renderStoryPage, toDays, writeLatestSnapshot, writePages } from '../../scripts/generate-ca-pages';

const story = (rank: number, headline: string, extra: Record<string, unknown> = {}) => ({
  rank, category: 'polity', category_label: 'Polity & Governance', tags: ['UPSC', 'APPSC'],
  source_names: ['PIB', 'The Hindu'],
  en: {
    headline, summary: `Summary of ${headline}.`, facts: ['Fact with **bold** <b>tag</b>'],
    key_fact: { label: 'Amendment', value: '107th' }, exam_angle: 'GS Paper II.',
    syllabus: { subject: 'Polity', topic: 'Parliament & State Legislature', pyqs: 12 },
    context: { what: 'What it is.', why: 'Why it matters.', related: [{ term: 'Delimitation', meaning: 'Redrawing seats.' }] },
    mains_question: 'Discuss.',
  },
  ...extra,
});

const EDITIONS = [
  {
    date: '2026-12-13',
    items: [story(2, 'Second story'), story(1, 'President assents to the 107th Amendment'), { rank: 3, en: { headline: '' } }],
    mcqs: [
      { rank: 1, item_rank: 1, answer: 'B', en: { question: 'Which amendment?', options: { A: '105th', B: '107th', C: '108th', D: '110th' }, explanation: 'It is the 107th.' } },
      { rank: 2, item_rank: 2, answer: 'Z', en: { question: 'Broken' } },
    ],
  },
  { date: '2026-11-30', items: [story(1, 'November story')], mcqs: [] },
  { date: 'not-a-date', items: [story(1, 'x')], mcqs: [] },
];

let dir = '';
afterEach(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });

describe('generate-ca-pages', () => {
  it('keeps only well-formed days and stories, newest first', () => {
    const days = toDays(EDITIONS);
    expect(days.map(d => d.date)).toEqual(['2026-12-13', '2026-11-30']);
    expect(days[0].stories.map(s => s.slug)).toEqual(['president-assents-to-the-107th-amendment', 'second-story']);
    expect(days[0].stories[0].mcq?.answer).toBe('B');
    expect(days[0].stories[1].mcq).toBeNull();
    expect(days[0].quizCount).toBe(1);
  });

  it('writes a page per story, a page per month and the archive, at the app’s addresses', () => {
    dir = mkdtempSync(join(tmpdir(), 'ca-pages-'));
    const { stories, months } = writePages(toDays(EDITIONS), dir);
    expect(stories).toBe(3);
    expect(months).toEqual(['2026-12', '2026-11']);
    const base = join(dir, 'current-affairs');
    expect(readdirSync(base).sort()).toEqual(['2026-11-30', '2026-11.html', '2026-12-13', '2026-12.html', 'archive.html']);
    const month = readFileSync(join(base, '2026-12.html'), 'utf8');
    expect(month).toContain('href="/current-affairs/2026-12-13/president-assents-to-the-107th-amendment"');
    expect(month).toContain('href="/current-affairs/2026-11"');   // older month link
    expect(readFileSync(join(base, 'archive.html'), 'utf8')).toContain('href="/current-affairs/2026-11"');
  });

  it('renders a story with its facts, background, quiz and app link, escaping the text', () => {
    const days = toDays(EDITIONS);
    const html = renderStoryPage(days[0].stories[0], days[0], days);
    expect(html).toContain('<link rel="canonical" href="https://parikshagpt.in/current-affairs/2026-12-13/president-assents-to-the-107th-amendment" />');
    expect(html).toContain('<h1>President assents to the 107th Amendment</h1>');
    expect(html).toContain('Fact with <strong>bold</strong> &lt;b&gt;tag&lt;/b&gt;');
    expect(html).toContain('Answer: B. 107th');
    expect(html).toContain('href="/current-affairs/2026-12-13#ca-1"');
    expect(html).toContain('href="/current-affairs/2026-12-13/second-story"');
    expect(html).toContain('Checked against: PIB, The Hindu');
    const ld = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    expect(ld[0]['@type']).toBe('NewsArticle');
    expect(ld[0].datePublished).toBe('2026-12-13T18:00:00+05:30');
  });

  it('saves the latest day’s headlines for the website section, and nothing more', () => {
    dir = mkdtempSync(join(tmpdir(), 'ca-latest-'));
    writeLatestSnapshot(toDays(EDITIONS), dir);
    const file = JSON.parse(readFileSync(join(dir, LATEST_FILE), 'utf8'));
    expect(file.date).toBe('2026-12-13');
    expect(file.quiz).toBe(1);
    expect(file.mcqs).toEqual([]);
    expect(file.items).toEqual([
      { id: 1, rank: 1, category: 'polity', tags: ['UPSC', 'APPSC'], en: { headline: 'President assents to the 107th Amendment' } },
      { id: 2, rank: 2, category: 'polity', tags: ['UPSC', 'APPSC'], en: { headline: 'Second story' } },
    ]);
  });

  it('writes no headline file when there are no days', () => {
    dir = mkdtempSync(join(tmpdir(), 'ca-latest-'));
    writeLatestSnapshot([], dir);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('adds the archive, months and stories to the sitemap once', () => {
    dir = mkdtempSync(join(tmpdir(), 'ca-sitemap-'));
    const file = join(dir, 'sitemap.xml');
    writeFileSync(file, '<?xml version="1.0"?>\n<urlset>\n</urlset>\n');
    const days = toDays(EDITIONS);
    addToSitemap(dir, days, ['2026-12', '2026-11']);
    addToSitemap(dir, days, ['2026-12', '2026-11']);
    const xml = readFileSync(file, 'utf8');
    expect(xml.match(/<loc>/g)).toHaveLength(6);
    expect(xml).toContain('<loc>https://parikshagpt.in/current-affairs/2026-12-13/second-story</loc>\n    <lastmod>2026-12-13</lastmod>');
    expect(xml).toContain('<loc>https://parikshagpt.in/current-affairs/2026-11</loc>\n    <lastmod>2026-11-30</lastmod>');
  });
});
