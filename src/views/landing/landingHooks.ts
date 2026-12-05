import { useEffect, useRef, useState } from 'react';

/** Counts from 0 up to `target` once `active` turns true. Returns the target straight away when motion is reduced. */
export function useCountUp(target: number, active: boolean, duration = 1200, reduce = false): number {
  const [value, setValue] = useState(reduce ? target : 0);
  useEffect(() => {
    if (!active) return;
    if (reduce || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      setValue(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const from = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, active, duration, reduce]);
  return value;
}

/** Smoothly moves a shown number to a new value whenever `target` changes. */
export function useTween(target: number, duration = 700, reduce = false): number {
  const [value, setValue] = useState(target);
  const current = useRef(target);
  useEffect(() => {
    if (reduce || typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      current.current = target;
      setValue(target);
      return;
    }
    let frame = 0;
    const from = current.current;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (target - from) * eased);
      current.current = next;
      setValue(next);
      if (t < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [target, duration, reduce]);
  return value;
}

/** True while the browser tab is visible, so looping demos can rest in the background. */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  return visible;
}
