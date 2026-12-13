import { describe, expect, it } from 'vitest';
import { caMonthPath, caRankForSlug, caSlug, caStoryPath, caStorySlugs } from './caSlug';

describe('caSlug', () => {
  it('turns a headline into a readable address part', () => {
    expect(caSlug('India and Canada Conclude **CEPA** Talks')).toBe('india-and-canada-conclude-cepa-talks');
    expect(caSlug('HYDRAA Reclaims Land Worth ₹250 Crore')).toBe('hydraa-reclaims-land-worth-rs-250-crore');
    expect(caSlug("India's R&D push: Sagarmala 2.0")).toBe('indias-r-and-d-push-sagarmala-2-0');
    expect(caSlug('')).toBe('story');
    expect(caSlug('తెలుగు')).toBe('story');
  });

  it('keeps long headlines short without cutting a word', () => {
    const slug = caSlug('Union Cabinet approves the National Critical Mineral Mission with an outlay of sixteen thousand crore rupees over seven years');
    expect(slug.length).toBeLessThanOrEqual(80);
    expect(slug.endsWith('-')).toBe(false);
    expect('union-cabinet-approves-the-national-critical-mineral-mission-with-an-outlay-of-sixteen'.startsWith(slug)).toBe(true);
  });

  it('gives every story of a day its own address', () => {
    const items = [
      { rank: 2, en: { headline: 'Nipah watch' } },
      { rank: 1, en: { headline: 'Nipah watch' } },
      { rank: 3, en: { headline: 'ISRO opens START' } },
    ];
    const slugs = caStorySlugs(items);
    expect([...slugs.entries()]).toEqual([[1, 'nipah-watch'], [2, 'nipah-watch-2'], [3, 'isro-opens-start']]);
    expect(caRankForSlug(items, 'nipah-watch-2')).toBe(2);
    expect(caRankForSlug(items, 'missing')).toBeNull();
    expect(caStoryPath('2026-12-13', 'nipah-watch')).toBe('/current-affairs/2026-12-13/nipah-watch');
    expect(caMonthPath('2026-12-13')).toBe('/current-affairs/2026-12');
  });
});
