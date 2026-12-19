import { describe, it, expect, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { ExamSession } from '../types';

const requestExamPage = vi.fn();
vi.mock('./ExamContext', () => ({
  useExam: () => ({
    requestExamPage,
    loadMoreExamQuestions: vi.fn(),
    buildQuestionSetKey: vi.fn(),
    getExamPageEntry: vi.fn(),
  }),
}));

import { MockProvider, useMock } from './MockContext';

const wrapper = ({ children }: { children: ReactNode }) => <MockProvider>{children}</MockProvider>;

function session(): ExamSession {
  return {
    questions: [], currentIndex: 0, answers: {}, startTime: 1, duration: 60,
    isFinished: false, examName: 'TSLPRB Constable Prelims', year: 2022,
    hasMore: true, nextCursor: '20', totalCount: 200,
  } as ExamSession;
}

describe('loadMoreMockQuestions', () => {
  it('catches a dropped connection: keeps the session, stops loading, and records the error', async () => {
    requestExamPage.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { result } = renderHook(() => useMock(), { wrapper });
    act(() => result.current.setExamSession(session()));
    await act(async () => { await result.current.loadMoreMockQuestions(); });
    expect(result.current.mockBatchLoading).toBe(false);
    expect(result.current.mockLoadMoreError).toBe('Failed to fetch');
    expect(result.current.examSession?.hasMore).toBe(true);
  });

  it('clears the error when a retry succeeds', async () => {
    requestExamPage.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    requestExamPage.mockResolvedValueOnce({ rows: [], totalCount: 200, hasMore: false, nextCursor: null });
    const { result } = renderHook(() => useMock(), { wrapper });
    act(() => result.current.setExamSession(session()));
    await act(async () => { await result.current.loadMoreMockQuestions(); });
    await act(async () => { await result.current.loadMoreMockQuestions(); });
    expect(result.current.mockLoadMoreError).toBeNull();
    expect(result.current.examSession?.hasMore).toBe(false);
  });
});
