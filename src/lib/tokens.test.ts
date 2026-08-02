import { describe, it, expect } from 'vitest';
import { accuracyColor, diffColor, diffBg } from './tokens';

describe('accuracyColor', () => {
  it('returns green at and above 75', () => {
    expect(accuracyColor(75)).toBe('#00af9b');
    expect(accuracyColor(100)).toBe('#00af9b');
  });

  it('returns amber between 50 and 74', () => {
    expect(accuracyColor(50)).toBe('#ffa116');
    expect(accuracyColor(74)).toBe('#ffa116');
  });

  it('returns red below 50', () => {
    expect(accuracyColor(49)).toBe('#ef4444');
    expect(accuracyColor(0)).toBe('#ef4444');
  });
});

describe('difficulty color maps', () => {
  it('cover all three difficulty levels', () => {
    for (const level of ['Easy', 'Medium', 'Hard']) {
      expect(diffColor[level]).toBeTruthy();
      expect(diffBg[level]).toBeTruthy();
    }
  });
});
