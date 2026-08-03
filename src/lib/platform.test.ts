import { describe, it, expect, afterEach, vi } from 'vitest';
import { checkIsMobileUI } from './platform';

function stubMatchMedia(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }) as unknown as MediaQueryList);
}

function stubInnerWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, writable: true, configurable: true });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('checkIsMobileUI', () => {
  it('is true when the display-mode is standalone, regardless of width', () => {
    stubMatchMedia(true);
    stubInnerWidth(1440);
    expect(checkIsMobileUI()).toBe(true);
  });

  it('is true when the viewport is under 768px wide', () => {
    stubMatchMedia(false);
    stubInnerWidth(375);
    expect(checkIsMobileUI()).toBe(true);
  });

  it('is false for a wide, non-standalone viewport', () => {
    stubMatchMedia(false);
    stubInnerWidth(1440);
    expect(checkIsMobileUI()).toBe(false);
  });

  it('is true exactly at the boundary width - 1 and false at the boundary', () => {
    stubMatchMedia(false);
    stubInnerWidth(767);
    expect(checkIsMobileUI()).toBe(true);
    stubInnerWidth(768);
    expect(checkIsMobileUI()).toBe(false);
  });
});
