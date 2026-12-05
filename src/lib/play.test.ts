import { describe, expect, it } from 'vitest';
import { toPlayQuestion } from './play';

const base = {
  id: 'q1',
  question_text: 'Which dance form comes from Andhra Pradesh?',
  option_a: 'Kathak',
  option_b: 'Bharatanatyam',
  option_c: 'Kuchipudi',
  option_d: 'Mohiniyattam',
  subject: 'History',
  exam_year: 2025,
};

describe('toPlayQuestion', () => {
  it('keeps a normal four-option question', () => {
    expect(toPlayQuestion(base)).toMatchObject({ id: 'q1', options: { C: 'Kuchipudi' }, year: 2025 });
  });

  it('skips a question with a missing option', () => {
    expect(toPlayQuestion({ ...base, option_d: '  ' })).toBeNull();
  });

  it('skips match-the-following questions', () => {
    expect(toPlayQuestion({ ...base, question_text: 'Match the following __MATCH__:{"col1":["a"],"col2":["b"]}' })).toBeNull();
  });

  it('skips diagram and picture questions', () => {
    expect(toPlayQuestion({ ...base, option_a: '__DIAGRAM__:{"type":"venn"}' })).toBeNull();
    expect(toPlayQuestion({ ...base, has_image: true })).toBeNull();
  });
});
