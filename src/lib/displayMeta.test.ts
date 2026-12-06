import { describe, it, expect } from 'vitest';
import { getCommissionEmblemSrc, getCommissionMark, getSubjectEmoji, getTopicEmoji } from './displayMeta';

describe('getCommissionEmblemSrc', () => {
  it('returns an emblem path for known commissions', () => {
    expect(getCommissionEmblemSrc('UPSC')).toBe('/assets/commission-emblems/upsc.png');
    expect(getCommissionEmblemSrc('upsc cse')).toBe('/assets/commission-emblems/upsc.png');
  });

  it('returns null for unknown commissions', () => {
    expect(getCommissionEmblemSrc('SSC')).toBeNull();
    expect(getCommissionEmblemSrc('')).toBeNull();
  });
});

describe('getCommissionMark', () => {
  it('extracts the known mark from a longer exam name', () => {
    expect(getCommissionMark('TSLPRB SI Prelims 2023')).toBe('TSLPRB');
  });

  it('handles the AP/TS special cases', () => {
    expect(getCommissionMark('AP')).toBe('AP');
    expect(getCommissionMark('TS')).toBe('TS');
  });

  it('falls back to the first 6 characters for unrecognized input', () => {
    expect(getCommissionMark('RandomCommission')).toBe('RANDOM');
  });

  it('falls back to EXAM for empty input', () => {
    expect(getCommissionMark('')).toBe('EXAM');
  });
});

describe('getSubjectEmoji', () => {
  it('gives Agriculture and Education their own icons', () => {
    expect(getSubjectEmoji('Agriculture')).toBe('🌾');
    expect(getSubjectEmoji('Education & Pedagogy')).toBe('🎓');
    expect(getTopicEmoji('Agricultural Economics & Marketing', 'Agriculture')).toBe('🌾');
  });

  it('returns representative emoji for known subjects', () => {
    expect(getSubjectEmoji('Polity and Governance')).toBe('🏛️');
    expect(getSubjectEmoji('Ancient History')).toBe('📜');
    expect(getSubjectEmoji('Indian Economy')).toBe('💰');
  });

  it('falls back to a books emoji for unknown subjects', () => {
    expect(getSubjectEmoji('Something Unrecognized')).toBe('📚');
  });
});

describe('getTopicEmoji', () => {
  it('matches specific topic patterns before falling back to subject', () => {
    expect(getTopicEmoji('Fundamental Rights', 'Polity')).toBe('🛡️');
    expect(getTopicEmoji('Percentages', 'Reasoning')).toBe('％');
  });

  it('falls back to the subject emoji when neither subject nor topic text matches a topic-specific pattern', () => {
    // "General Studies" matches getSubjectEmoji's own 'general' rule (🧠), and
    // contains no substring that any getTopicEmoji pattern checks for either
    // — a genuine fallback-to-subject case, not a coincidental double-match.
    expect(getTopicEmoji('Something Totally Made Up Xyz123', 'General Studies Paper 4')).toBe('🧠');
  });
});
