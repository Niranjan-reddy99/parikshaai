import { afterEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.fn();
vi.mock('./api', () => ({ API_BASE: 'https://api.test', apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import { fetchExplanation, toPlayQuestion } from './play';

afterEach(() => apiFetch.mockReset());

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

describe('fetchExplanation', () => {
  it('returns the trimmed explanation text', async () => {
    apiFetch.mockResolvedValue({ ok: true, json: async () => ({ explanation: '  B is right because…  ' }) });
    await expect(fetchExplanation('q 1')).resolves.toBe('B is right because…');
    expect(apiFetch.mock.calls[0][0]).toBe('https://api.test/explanation/q%201');
  });

  it('returns null for an error response, an empty explanation or a network failure', async () => {
    apiFetch.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    await expect(fetchExplanation('q1')).resolves.toBeNull();
    apiFetch.mockResolvedValueOnce({ ok: true, json: async () => ({ explanation: '   ' }) });
    await expect(fetchExplanation('q1')).resolves.toBeNull();
    apiFetch.mockRejectedValueOnce(new Error('offline'));
    await expect(fetchExplanation('q1')).resolves.toBeNull();
  });
});
