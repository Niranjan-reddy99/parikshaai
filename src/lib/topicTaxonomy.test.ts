import { describe, it, expect } from 'vitest';
import { cleanBucketLabel, normalizeLooseLabel, canonicalSubjectFamily, canonicalConceptFamily } from './topicTaxonomy';

describe('cleanBucketLabel', () => {
  it('returns the fallback for empty/whitespace input', () => {
    expect(cleanBucketLabel('', 'Fallback')).toBe('Fallback');
    expect(cleanBucketLabel('   ', 'Fallback')).toBe('Fallback');
    expect(cleanBucketLabel(undefined, 'Fallback')).toBe('Fallback');
  });

  it('returns the fallback for known placeholder labels, case-insensitively', () => {
    expect(cleanBucketLabel('General', 'Fallback')).toBe('Fallback');
    expect(cleanBucketLabel('UNCLASSIFIED', 'Fallback')).toBe('Fallback');
    expect(cleanBucketLabel('Mixed', 'Fallback')).toBe('Fallback');
  });

  it('returns the trimmed value unchanged when it is a real label', () => {
    expect(cleanBucketLabel('  Fundamental Rights  ', 'Fallback')).toBe('Fundamental Rights');
  });
});

describe('normalizeLooseLabel', () => {
  it('collapses repeated whitespace', () => {
    expect(normalizeLooseLabel('Fundamental   Rights')).toBe('Fundamental Rights');
  });

  it('strips parenthetical asides', () => {
    expect(normalizeLooseLabel('Fundamental Rights (Part III)')).toBe('Fundamental Rights');
  });

  it('title-cases the "state specific" and "telangana specific" phrases', () => {
    expect(normalizeLooseLabel('some state specific topic')).toBe('some State Specific topic');
    expect(normalizeLooseLabel('a telangana specific issue')).toBe('a Telangana Specific issue');
  });
});

describe('canonicalSubjectFamily', () => {
  it('recognizes History-family keywords', () => {
    expect(canonicalSubjectFamily('Ancient India', 'Indus Valley', '')).toBe('History');
    expect(canonicalSubjectFamily('History', 'Mughal Empire', '')).toBe('History');
  });

  it('recognizes Economy-family keywords', () => {
    expect(canonicalSubjectFamily('Economy', 'Industrial Policy', '')).toBe('Economy');
  });

  it('recognizes Geography-family keywords', () => {
    expect(canonicalSubjectFamily('Geography', 'River Systems', '')).toBe('Geography');
  });

  it('recognizes Environment-family keywords', () => {
    expect(canonicalSubjectFamily('Science', 'Biodiversity', '')).toBe('Environment');
  });

  it('recognizes Polity-family keywords', () => {
    expect(canonicalSubjectFamily('Polity', 'Parliament', '')).toBe('Polity');
  });

  it('falls back to a cleaned subject label when nothing matches', () => {
    expect(canonicalSubjectFamily('Quantitative Aptitude', 'Percentages', '')).toBe('Quantitative Aptitude');
  });

  it('falls back to General Knowledge for a placeholder subject', () => {
    expect(canonicalSubjectFamily('General', 'Something', '')).toBe('General Knowledge');
  });
});

describe('canonicalConceptFamily', () => {
  it('maps Mauryan Empire topics correctly', () => {
    // Regression test: this rule's regex used to contain a stray Devanagari
    // character (likely an IME artifact — "\bमौर?yan" instead of
    // "\bmauryan?"), so it silently never matched real "mauryan"/"maurya"
    // text and always fell through to a generic label instead. Confirmed by
    // testing the original regex directly before touching the fix.
    expect(canonicalConceptFamily('History', 'Mauryan Empire', '')).toBe('Mauryan Empire');
    expect(canonicalConceptFamily('History', 'Maurya Dynasty', '')).toBe('Mauryan Empire');
    expect(canonicalConceptFamily('History', 'Ashoka the Great', '')).toBe('Mauryan Empire');
  });

  it('maps other well-known era/topic keywords', () => {
    expect(canonicalConceptFamily('History', 'Mughal Administration', '')).toBe('Mughal Empire');
    expect(canonicalConceptFamily('History', 'Gupta Golden Age', '')).toBe('Gupta Empire');
    expect(canonicalConceptFamily('Polity', 'Fundamental Rights', '')).toBe('Fundamental Rights');
    expect(canonicalConceptFamily('Polity', 'The Preamble', '')).toBe('Preamble');
  });

  it('matches quantitative aptitude concept families', () => {
    expect(canonicalConceptFamily('Aptitude', 'Percentages', '')).toBe('Percentages');
    expect(canonicalConceptFamily('Aptitude', 'Profit and Loss', '')).toBe('Profit and Loss');
    expect(canonicalConceptFamily('Aptitude', 'Simple Interest', '')).toBe('Interest');
  });

  it('collapses a subtopic that is the same as (or a prefix of) the topic', () => {
    expect(canonicalConceptFamily('History', 'Freedom Struggle', 'Freedom Struggle')).toBe('Freedom Struggle');
  });

  it('collapses a generic subtopic (e.g. "Introduction") down to the topic', () => {
    expect(canonicalConceptFamily('History', 'Some Niche Topic', 'Introduction')).toBe('Some Niche Topic');
  });

  it('falls back to a normalized topic label when nothing else matches', () => {
    expect(canonicalConceptFamily('History', 'Some   Unmatched   Topic', 'A Distinct Subtopic')).toBe('Some Unmatched Topic');
  });
});
