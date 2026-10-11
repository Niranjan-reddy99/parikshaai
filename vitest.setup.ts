import '@testing-library/jest-dom/vitest';

// Node 22+ ships a native `localStorage` global (gated behind
// --localstorage-file) that some jsdom versions defer to instead of jsdom's
// own Storage implementation. Without a configured file path it's present
// but non-functional (missing .clear() etc — confirmed by inspecting it
// directly under Node 25 + jsdom 29), which breaks every test that touches
// localStorage in a way that has nothing to do with application code.
// Replacing it with a small in-memory Storage polyfill sidesteps the
// Node/jsdom version interaction entirely and is more portable across
// whatever Node version CI happens to run.
class MemoryStorage implements Storage {
  private store = new Map<string, string>();

  get length() {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

const memoryStorage = new MemoryStorage();
for (const target of [globalThis, (globalThis as any).window].filter(Boolean)) {
  Object.defineProperty(target, 'localStorage', {
    value: memoryStorage,
    writable: true,
    configurable: true,
  });
}

// jsdom does not implement window.matchMedia at all. Default to "no match"
// (matches: false) so any code that queries a media feature at import time
// (e.g. platform.ts's isMobileUI) doesn't crash before a test even starts.
// Individual tests can still override this per-case with
// vi.spyOn(window, 'matchMedia').
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
    writable: true,
    configurable: true,
  });
}

// jsdom lacks native dialog methods. Browser QA verifies actual modal focus,
// Escape dismissal and scrolling; unit tests exercise disclosure/save state.
if (!HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
}
if (!HTMLDialogElement.prototype.close) {
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
}
