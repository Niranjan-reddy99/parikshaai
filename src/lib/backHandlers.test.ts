import { describe, expect, it, vi } from 'vitest';
import { onBack, runBack } from './backHandlers';

describe('back handlers', () => {
  it('closes the newest layer first and reports when nothing is open', () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = onBack(first);
    const offSecond = onBack(second);
    expect(runBack()).toBe(true);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    offSecond();
    expect(runBack()).toBe(true);
    expect(first).toHaveBeenCalledTimes(1);
    offFirst();
    expect(runBack()).toBe(false);
  });
});
