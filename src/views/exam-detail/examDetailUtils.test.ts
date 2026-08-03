import { describe, it, expect } from 'vitest';
import {
  getExamInfo,
  getAvailableYears,
  getExamDurationLabel,
  getAvailablePapers,
  getPaperDisplayLabel,
  getSelectedPaperLabel,
} from './examDetailUtils';
import type { CommissionMap, ExamPaperManifest, ExamPaperManifestItem } from '../../types';

const COMMISSION_MAP: CommissionMap = {
  UPSC: {
    'CSE Prelims': { years: [2023, 2022], count: 200, difficulty: {}, fullName: 'UPSC CSE Prelims' },
  },
};

describe('getExamInfo', () => {
  it('looks up exam info by commission + exam type', () => {
    expect(getExamInfo(COMMISSION_MAP, 'UPSC', 'CSE Prelims')?.count).toBe(200);
  });

  it('returns undefined for an unknown commission or exam type', () => {
    expect(getExamInfo(COMMISSION_MAP, 'SSC', 'CGL')).toBeUndefined();
    expect(getExamInfo(COMMISSION_MAP, 'UPSC', 'Mains')).toBeUndefined();
  });
});

describe('getAvailableYears', () => {
  it('uses the provided year options when present', () => {
    expect(getAvailableYears(2023, [2021, 2023, 2022])).toEqual([2021, 2023, 2022]);
  });

  it('falls back to the selected year alone, sorted descending, when no options given', () => {
    expect(getAvailableYears(2023)).toEqual([2023]);
  });

  it('filters out a falsy selected year in the fallback case', () => {
    expect(getAvailableYears(0)).toEqual([]);
  });
});

describe('getExamDurationLabel', () => {
  it('estimates 72 seconds per question and formats accordingly', () => {
    expect(getExamDurationLabel(50)).toBe('1:00:00'); // 50 * 72s = 3600s = 1h exactly
    expect(getExamDurationLabel(10)).toBe('12:00'); // 10 * 72s = 720s = 12m
  });

  it('is zero for zero questions', () => {
    expect(getExamDurationLabel(0)).toBe('00:00');
  });
});

describe('getAvailablePapers', () => {
  it('returns the manifest papers list', () => {
    const manifest: ExamPaperManifest = {
      exam_name: 'UPSC CSE', exam_year: 2023, total_count: 100,
      papers: [{ paper_id: 'p1', shift_label: null, question_count: 100, first_question_number: 1, last_question_number: 100 }],
    };
    expect(getAvailablePapers(manifest)).toHaveLength(1);
  });

  it('returns an empty array for a null manifest', () => {
    expect(getAvailablePapers(null)).toEqual([]);
  });
});

describe('getPaperDisplayLabel', () => {
  it('returns "Main Paper" for a missing paper', () => {
    expect(getPaperDisplayLabel(null)).toBe('Main Paper');
  });

  it('uses the shift label when present', () => {
    const paper: ExamPaperManifestItem = { paper_id: 'p1', shift_label: 'Shift 2', question_count: 1, first_question_number: 1, last_question_number: 1 };
    expect(getPaperDisplayLabel(paper)).toBe('Shift 2');
  });

  it('falls back to a 1-indexed "Paper N" label when there is no shift label', () => {
    const paper: ExamPaperManifestItem = { paper_id: 'p1', shift_label: null, question_count: 1, first_question_number: 1, last_question_number: 1 };
    expect(getPaperDisplayLabel(paper, 2)).toBe('Paper 3');
  });
});

describe('getSelectedPaperLabel', () => {
  const papers: ExamPaperManifestItem[] = [
    { paper_id: 'p1', shift_label: 'Shift 1', question_count: 50, first_question_number: 1, last_question_number: 50 },
    { paper_id: 'p2', shift_label: 'Shift 2', question_count: 50, first_question_number: 51, last_question_number: 100 },
  ];

  it('returns the matching paper label when both paper_id and shift_label match', () => {
    expect(getSelectedPaperLabel(papers, 'Shift 2', 'p2')).toBe('Shift 2');
  });

  it('falls back to the raw shift label when no exact paper match is found', () => {
    expect(getSelectedPaperLabel(papers, 'Shift 3', 'p3')).toBe('Shift 3');
  });

  it('falls back to the single paper label when there is exactly one paper and no match', () => {
    const singlePaper: ExamPaperManifestItem[] = [{ paper_id: 'only', shift_label: null, question_count: 10, first_question_number: 1, last_question_number: 10 }];
    expect(getSelectedPaperLabel(singlePaper, null, 'different-id')).toBe('Paper 1');
  });

  it('defaults to "Main Paper" when nothing matches and there is more than one paper', () => {
    expect(getSelectedPaperLabel(papers, null, null)).toBe('Main Paper');
  });
});
