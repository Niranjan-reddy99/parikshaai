import { describe, it, expect, vi } from 'vitest';

vi.mock('../supabase', () => ({
  supabase: { auth: { getSession: vi.fn(), onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })) } },
}));
vi.mock('../lib/posthog', () => ({ phCapture: vi.fn(), phIdentify: vi.fn(), phReset: vi.fn() }));

import { pickDisplayName } from './AuthContext';

describe('pickDisplayName', () => {
  it('keeps a name the student chose themselves', () => {
    expect(pickDisplayName('Ravi K', 'ravikumar1047@gmail.com', 'Ravi Kumar')).toBe('Ravi K');
  });

  it('uses the Google name when the stored name is only the email handle', () => {
    expect(pickDisplayName('ravikumar1047', 'ravikumar1047@gmail.com', 'Ravi Kumar')).toBe('Ravi Kumar');
    expect(pickDisplayName('RaviKumar1047', 'ravikumar1047@gmail.com', 'Ravi Kumar')).toBe('Ravi Kumar');
  });

  it('uses the Google name when nothing is stored yet', () => {
    expect(pickDisplayName(null, 'ravikumar1047@gmail.com', 'Ravi Kumar')).toBe('Ravi Kumar');
  });

  it('falls back to the email handle when there is no Google name', () => {
    expect(pickDisplayName(null, 'ravikumar1047@gmail.com', null)).toBe('ravikumar1047');
    expect(pickDisplayName('', null, '  ')).toBeNull();
  });
});
