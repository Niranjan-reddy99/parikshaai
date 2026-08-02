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
