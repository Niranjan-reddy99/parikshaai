import { describe, expect, it } from 'vitest';
import { POLICE_CONSTABLE_PAPERS, POLICE_SI_PAPER_GROUPS, paperHref, paperSlug } from './policeSiPapers';

// Same rule as slugify() in scripts/generate-paper-pages.ts, which names the /papers/<slug> pages.
const pageSlug = (s: string) =>
  s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

describe('police SI paper links', () => {
  const all = [...POLICE_SI_PAPER_GROUPS.flatMap(g => g.papers), ...POLICE_CONSTABLE_PAPERS];

  it('build the same slug as the paper-page generator', () => {
    for (const p of all) expect(paperSlug(p.examName, p.year)).toBe(pageSlug(`${p.examName} ${p.year}`));
  });

  it('gives known papers their expected address', () => {
    expect(paperHref({ examName: 'TSLPRB SI Mains Arithmetic & Reasoning', year: 2023 }))
      .toBe('/papers/tslprb-si-mains-arithmetic-and-reasoning-2023');
    expect(paperHref({ examName: 'APSLPRB SI PRELIMS GS', year: 2018 })).toBe('/papers/apslprb-si-prelims-gs-2018');
  });

  it('lists each paper once', () => {
    const slugs = all.map(p => paperSlug(p.examName, p.year));
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
