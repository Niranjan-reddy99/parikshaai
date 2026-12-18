import { describe, expect, it } from 'vitest';
import { caExamLine, keyFactRepeatsHeadline } from './caExamLine';

describe('caExamLine', () => {
  it('names TGPSC and UPSC papers from the syllabus subject', () => {
    expect(caExamLine({ tags: ['TGPSC', 'UPSC'], category: 'polity', syllabus: { subject: 'Polity', topic: 'Parliament' } }))
      .toBe('TGPSC Gr-I P-III · Gr-II P-II · UPSC GS-II');
  });

  it('lets a topic override its subject', () => {
    expect(caExamLine({ tags: ['TGPSC'], syllabus: { subject: 'History', topic: 'Telangana Movement' } }))
      .toBe('TGPSC Gr-I P-VI · Gr-II P-IV');
  });

  it('falls back to the news category for UPSC and to Prelims without a paper', () => {
    expect(caExamLine({ tags: ['UPSC', 'TGPSC'], category: 'science' })).toBe('TGPSC Prelims · UPSC GS-III');
    expect(caExamLine({ tags: ['UPSC'], category: 'sports' })).toBe('UPSC Prelims');
  });

  it('treats TSPSC as TGPSC and never prints APPSC paper numbers', () => {
    expect(caExamLine({ tags: ['TSPSC', 'APPSC', 'Police'], syllabus: { subject: 'Economy', topic: 'Budget' } }))
      .toBe('TGPSC Gr-I P-IV · Gr-II P-III · APPSC Gr-I & II Mains · Police Prelims');
  });

  it('returns null without exam tags', () => {
    expect(caExamLine({ tags: [] })).toBeNull();
  });
});

describe('keyFactRepeatsHeadline', () => {
  it('spots a value that is only the headline name', () => {
    expect(keyFactRepeatsHeadline('PM Surya Ghar Yojana', 'Centre extends PM Surya Ghar Yojana to 2027')).toBe(true);
    expect(keyFactRepeatsHeadline('Telangana School Education Charitable Trust', 'Telangana Sets Up School Education Charitable Trust to Mobilise CSR Funds')).toBe(true);
  });
  it('keeps short values and new information', () => {
    expect(keyFactRepeatsHeadline('2027', 'Centre extends PM Surya Ghar Yojana to 2027')).toBe(false);
    expect(keyFactRepeatsHeadline('1 crore rooftop homes', 'Centre extends PM Surya Ghar Yojana to 2027')).toBe(false);
  });
});
