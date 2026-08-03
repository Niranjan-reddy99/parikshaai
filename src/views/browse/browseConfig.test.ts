import { describe, it, expect } from 'vitest';
import {
  COMMISSION_COLORS,
  CARD_GRADIENTS,
  CATEGORY_MAP,
  COMMISSION_INFO,
  getCommissionQuestionCount,
  getCommissionPaperCount,
} from './browseConfig';
import type { CommissionMap } from '../../types';

describe('commission config tables', () => {
  it('every commission has an entry in every lookup table', () => {
    // A commission missing from one of these tables falls back to a default
    // color/gradient/category silently in the UI instead of failing loudly —
    // this test is the actual guardrail against that drift.
    const commissions = Object.keys(COMMISSION_INFO);
    for (const commission of commissions) {
      expect(COMMISSION_COLORS[commission], `${commission} missing from COMMISSION_COLORS`).toBeTruthy();
      expect(CARD_GRADIENTS[commission], `${commission} missing from CARD_GRADIENTS`).toBeTruthy();
      expect(CATEGORY_MAP[commission], `${commission} missing from CATEGORY_MAP`).toBeTruthy();
    }
  });
});

describe('getCommissionQuestionCount', () => {
  const commissionMap: CommissionMap = {
    UPSC: {
      'CSE Prelims': { years: [2023], count: 150, difficulty: {}, fullName: 'UPSC CSE Prelims' },
      'CSE Mains': { years: [2023], count: 50, difficulty: {}, fullName: 'UPSC CSE Mains' },
    },
  };

  it('sums question counts across all exam types for a commission', () => {
    expect(getCommissionQuestionCount(commissionMap, 'UPSC')).toBe(200);
  });

  it('is zero for an unknown commission', () => {
    expect(getCommissionQuestionCount(commissionMap, 'SSC')).toBe(0);
  });
});

describe('getCommissionPaperCount', () => {
  const commissionMap: CommissionMap = {
    UPSC: {
      'CSE Prelims': { years: [2023], count: 150, difficulty: {}, fullName: 'UPSC CSE Prelims' },
      'CSE Mains': { years: [2023], count: 50, difficulty: {}, fullName: 'UPSC CSE Mains' },
    },
  };

  it('counts the number of distinct exam types for a commission', () => {
    expect(getCommissionPaperCount(commissionMap, 'UPSC')).toBe(2);
  });

  it('is zero for an unknown commission', () => {
    expect(getCommissionPaperCount(commissionMap, 'SSC')).toBe(0);
  });
});
