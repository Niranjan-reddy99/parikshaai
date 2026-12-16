import { describe, expect, it } from 'vitest';
import { PAPER_FAMILIES, POLICE_SI_HUB, POLICE_SI_MATCH, familyOf, groupFamilies } from './paper-families';
import { FOOTER_HUBS } from '../src/lib/footerHubs';

const fam = (name: string) => familyOf(name)?.name;

describe('exam families', () => {
  it('puts real exam names in the right family', () => {
    expect(fam('TSPSC GROUP 2 PAPER 4')).toBe('TSPSC Group 2');
    expect(fam('TSPSC GROUP 1 PRELIMS')).toBe('TSPSC Group 1 Prelims');
    expect(fam('APPSC Group II Mains Paper I')).toBe('APPSC Group 2');
    expect(fam('APPSC GROUP 2 PRELIMS')).toBe('APPSC Group 2');
    expect(fam('APPSC Group-IV Services Paper 1')).toBe('APPSC Group 4');
    expect(fam('APPSC Assistant Tribal Welfare Officer PAPER -2')).toBe('APPSC Assistant Tribal Welfare Officer');
    expect(fam('APPSC EO GRADE 3 PAPER 1')).toBe('APPSC Endowments Officer Grade 3');
    expect(fam('APPSC Junior Assistant in Dr. NTR University of Health Sciences Paper 2')).toBe('APPSC Junior Assistant (Dr. NTR University of Health Sciences)');
    expect(fam('AP HIGH COURT EXAM SHIFT 13')).toBe('AP High Court');
    expect(fam('UPSC PRELIMS GS PAPER 1')).toBe('UPSC Civil Services Prelims');
    expect(fam('UPSC CSE GS 1')).toBe('UPSC Civil Services Prelims');
    expect(fam('TSLPRB Constable Mains')).toBe('TS Police Constable');
  });

  it('does not mix up Group 2 and Group 3, or claim unrelated exams', () => {
    expect(fam('TSPSC GROUP 3 PAPER 1')).toBe('TSPSC Group 3');
    expect(fam('APPSC GROUP 1 PRELIMS')).toBe('APPSC Group 1 Prelims');
    expect(fam('TSPSC DAO GS')).toBeUndefined();
    expect(fam('TSLPRB SI MAINS GS')).toBeUndefined();
    expect(POLICE_SI_MATCH.test('TSLPRB SI MAINS GS')).toBe(true);
    expect(POLICE_SI_MATCH.test('TSLPRB Constable Mains')).toBe(false);
  });

  it('makes a hub only for families with two or more papers', () => {
    const papers = [{ examName: 'TSPSC GROUP 2 PAPER 1' }, { examName: 'TSPSC GROUP 2 PAPER 2' }, { examName: 'TSPSC GROUP 4 PAPER 1' }];
    expect(groupFamilies(papers).map(h => h.family.name)).toEqual(['TSPSC Group 2']);
  });

  it('has unique hub addresses', () => {
    const slugs = PAPER_FAMILIES.map(f => f.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9-]+-previous-year-question-papers$/);
  });

  it('links the footer only to known exam pages', () => {
    const known = new Set([POLICE_SI_HUB, ...PAPER_FAMILIES.map(f => `/papers/${f.slug}`)]);
    for (const h of FOOTER_HUBS) expect(known.has(h.href)).toBe(true);
  });
});
