import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditQuestionModal } from './EditQuestionModal';
import { setAdminAuthToken } from '../../lib/adminApi';
import type { Question } from '../../types';

const question = {
  id: 'q1', question: 'Which river is longest in India?', options: { A: 'Ganga', B: 'Godavari', C: 'Krishna', D: 'Yamuna' },
  answer: 'A', subject: 'Geography', topic: 'Rivers', subtopic: '', difficulty: 'easy', concept: '', type: 'mcq', year: 2023, exam: 'TSPSC',
} as Question;

describe('EditQuestionModal: deleting asks inside the popup', () => {
  let confirmSpy: ReturnType<typeof vi.spyOn>;
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    confirmSpy = vi.spyOn(window, 'confirm');
    fetchSpy = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    setAdminAuthToken('test-owner-token');
  });

  afterEach(() => {
    confirmSpy.mockRestore();
    vi.unstubAllGlobals();
    setAdminAuthToken('');
  });

  it('"Keep it" cancels without deleting or using the browser box', () => {
    render(<EditQuestionModal question={question} onClose={vi.fn()} onSaved={vi.fn()} onDeleted={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Question' }));
    expect(screen.getByRole('alertdialog', { name: 'Delete this question forever?' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep it' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it('"Yes, delete" deletes the question', async () => {
    const onDeleted = vi.fn();
    render(<EditQuestionModal question={question} onClose={vi.fn()} onSaved={vi.fn()} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Question' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(question));
    expect(fetchSpy).toHaveBeenCalledWith(expect.stringContaining('/admin/questions/q1'), expect.objectContaining({ method: 'DELETE' }));
    expect(confirmSpy).not.toHaveBeenCalled();
  });
});
