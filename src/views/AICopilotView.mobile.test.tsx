import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AICopilotView } from './AICopilotView';
import { apiFetch } from '../lib/api';

vi.mock('../lib/api', () => ({ API_BASE: 'https://api.example.test', apiFetch: vi.fn() }));

let compact: boolean;
let onChange: (() => void) | undefined;
const removeListener = vi.fn();
const oldScrollTo = HTMLElement.prototype.scrollTo;

beforeEach(() => {
  compact = true;
  localStorage.clear();
  HTMLElement.prototype.scrollTo = vi.fn();
  vi.spyOn(window, 'matchMedia').mockImplementation((media) => ({
    get matches() { return compact; },
    media, onchange: null,
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      onChange = listener as () => void;
    },
    removeEventListener: removeListener,
    addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: () => false,
  }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  HTMLElement.prototype.scrollTo = oldScrollTo;
});

describe('AI composer on small-height mobile screens', () => {
  it('keeps typing available while advanced controls start collapsed', () => {
    const { container } = render(<AICopilotView />);
    expect(container.querySelector('details')).not.toHaveAttribute('open');
    expect(screen.getByRole('textbox', { name: 'Ask Pariksha AI' })).toBeEnabled();
  });

  it('retains selected practice mode and draft when input focus collapses options', async () => {
    const { container } = render(<AICopilotView />);
    const options = container.querySelector('details')!;
    act(() => { options.open = true; fireEvent(options, new Event('toggle')); });
    await waitFor(() => expect(options).toHaveAttribute('open'));
    fireEvent.click(screen.getByRole('tab', { name: 'Question Mode' }));
    const input = screen.getByRole('textbox', { name: 'Ask Pariksha AI' });
    fireEvent.change(input, { target: { value: 'Explain the Preamble' } });
    fireEvent.focus(input);
    expect(options).not.toHaveAttribute('open');
    expect(input).toHaveValue('Explain the Preamble');
    expect(input).toHaveAttribute('placeholder', expect.stringContaining('exam questions'));
  });

  it('adapts options to viewport changes without losing the draft and cleans up its listener', () => {
    compact = false;
    const { container, unmount } = render(<AICopilotView />);
    const options = container.querySelector('details')!;
    const input = screen.getByRole('textbox', { name: 'Ask Pariksha AI' });
    fireEvent.change(input, { target: { value: 'A saved draft' } });
    expect(options).toHaveAttribute('open');
    act(() => { compact = true; onChange?.(); });
    expect(options).not.toHaveAttribute('open');
    act(() => { compact = false; onChange?.(); });
    expect(options).toHaveAttribute('open');
    expect(input).toHaveValue('A saved draft');
    unmount();
    expect(removeListener).toHaveBeenCalledWith('change', onChange);
  });
});


describe('study welcome actions', () => {
  it('prepares an editable question prompt without sending a request', () => {
    render(<AICopilotView />);
    fireEvent.click(screen.getByRole('button', { name: 'Practise questions' }));
    const input = screen.getByRole('textbox', { name: 'Ask Pariksha AI' });
    expect(input).toHaveValue('Give me exam questions on Fundamental Rights.');
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('placeholder', expect.stringContaining('exam questions'));
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('switches from practice to revision without resetting the selected exam', async () => {
    const { container } = render(<AICopilotView defaultCommission="APPSC" />);
    fireEvent.click(screen.getByRole('button', { name: 'Practise questions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Revise a topic' }));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toContain('inflation');
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ask a question or choose a topic…');
    expect(container.querySelector('summary')).toHaveTextContent('APPSC · Explain');
    const options = container.querySelector('details')!;
    act(() => { options.open = true; fireEvent(options, new Event('toggle')); });
    await waitFor(() => expect(screen.getByRole('tab', { name: /APPSC/ })).toHaveAttribute('aria-selected', 'true'));
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('uses the existing explanation flow for concept prompts', () => {
    render(<AICopilotView />);
    fireEvent.click(screen.getByRole('button', { name: 'Understand a concept' }));
    expect(screen.getByRole('textbox')).toHaveValue('Explain the Preamble with key facts for my exam.');
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
