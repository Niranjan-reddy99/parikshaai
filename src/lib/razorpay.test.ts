import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// _scriptLoading is module-level state (dedupes concurrent load calls), so
// each scenario needs a fresh module instance.
beforeEach(() => {
  vi.resetModules();
  delete (window as any).Razorpay;
  document.head.innerHTML = '';
});

afterEach(() => {
  document.head.innerHTML = '';
});

describe('loadRazorpayScript', () => {
  it('resolves immediately when window.Razorpay is already present', async () => {
    (window as any).Razorpay = function FakeRazorpay() {};
    const { loadRazorpayScript } = await import('./razorpay');
    await expect(loadRazorpayScript()).resolves.toBeUndefined();
    expect(document.head.querySelectorAll('script')).toHaveLength(0);
  });

  it('injects a script tag pointing at the Razorpay checkout script', async () => {
    const { loadRazorpayScript } = await import('./razorpay');
    void loadRazorpayScript();
    const script = document.head.querySelector('script');
    expect(script?.src).toBe('https://checkout.razorpay.com/v1/checkout.js');
  });

  it('resolves once the injected script fires its load event', async () => {
    const { loadRazorpayScript } = await import('./razorpay');
    const promise = loadRazorpayScript();
    document.head.querySelector('script')!.dispatchEvent(new Event('load'));
    await expect(promise).resolves.toBeUndefined();
  });

  it('rejects when the injected script fires an error event', async () => {
    const { loadRazorpayScript } = await import('./razorpay');
    const promise = loadRazorpayScript();
    document.head.querySelector('script')!.dispatchEvent(new Event('error'));
    await expect(promise).rejects.toThrow('Failed to load Razorpay checkout script');
  });

  it('dedupes concurrent calls to a single in-flight script load', async () => {
    const { loadRazorpayScript } = await import('./razorpay');
    const first = loadRazorpayScript();
    const second = loadRazorpayScript();
    expect(document.head.querySelectorAll('script')).toHaveLength(1);
    document.head.querySelector('script')!.dispatchEvent(new Event('load'));
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
  });
});

it('can retry checkout after a script download failure', async () => {
  const { loadRazorpayScript } = await import('./razorpay');
  const first = loadRazorpayScript();
  const failedScript = document.head.querySelector('script')!;
  failedScript.dispatchEvent(new Event('error'));
  await expect(first).rejects.toThrow('Failed to load');
  const retry = loadRazorpayScript();
  const retryScript = document.head.querySelector('script')!;
  expect(retryScript).not.toBe(failedScript);
  expect(document.head.querySelectorAll('script')).toHaveLength(1);
  retryScript.dispatchEvent(new Event('load'));
  await expect(retry).resolves.toBeUndefined();
});
