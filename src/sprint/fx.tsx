import { useEffect, useMemo, useState } from 'react';

/**
 * Small celebration effects for Sprint: confetti, a counting-up number and a
 * midnight countdown. Pure CSS animation, no libraries; all of it is switched off
 * for students who ask their device for reduced motion.
 */

export function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/** A number that counts up from 0 to `target` (eases out, about `ms` long). */
export function useCountUp(target: number, ms = 900): number {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0));
  useEffect(() => {
    if (prefersReducedMotion() || target <= 0) { setValue(target); return undefined; }
    let frame = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / ms);
      setValue(Math.round(target * (1 - (1 - p) ** 3)));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, ms]);
  return value;
}

const CONFETTI_COLOURS = ['#2dd4bf', '#fbbf24', '#60a5fa', '#f472b6', '#34d399', '#a78bfa', '#fb923c'];

/** A short burst of confetti over the page. Renders nothing after it has fallen. */
export function Confetti({ pieces = 36, durationMs = 2600 }: { pieces?: number; durationMs?: number }) {
  const [done, setDone] = useState(() => prefersReducedMotion());
  const bits = useMemo(() => Array.from({ length: pieces }, (_, i) => ({
    left: (i * 37 + 11) % 100,
    delay: (i % 9) * 70,
    drift: ((i * 53) % 120) - 60,
    spin: 360 + ((i * 97) % 540),
    size: 6 + (i % 4) * 2,
    colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
    round: i % 3 === 0,
  })), [pieces]);

  useEffect(() => {
    if (done) return undefined;
    const t = window.setTimeout(() => setDone(true), durationMs + 700);
    return () => window.clearTimeout(t);
  }, [done, durationMs]);

  if (done) return null;
  return (
    <div className="sp-confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i
          key={i}
          style={{
            left: `${b.left}%`,
            width: b.size,
            height: b.round ? b.size : b.size * 1.6,
            borderRadius: b.round ? '50%' : 2,
            background: b.colour,
            animationDelay: `${b.delay}ms`,
            animationDuration: `${durationMs - b.delay}ms`,
            ['--drift' as string]: `${b.drift}px`,
            ['--spin' as string]: `${b.spin}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Milliseconds until the next midnight in India (when a new challenge opens). */
export function msUntilIstMidnight(now = Date.now()): number {
  const day = 24 * 3600e3;
  const ist = now + 5.5 * 3600e3;
  return day - (ist % day);
}

/** "5h 04m 09s" (or "4m 09s" in the last hour). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}h ${mm}m ${ss}s` : `${m}m ${ss}s`;
}

/** A ticking countdown to the next challenge. */
export function useMidnightCountdown(active: boolean): string {
  const [left, setLeft] = useState(() => msUntilIstMidnight());
  useEffect(() => {
    if (!active) return undefined;
    const t = window.setInterval(() => setLeft(msUntilIstMidnight()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return formatCountdown(left);
}

/** Splits an emoji grid ("🟩🟥🟩") into its tiles. */
export function gridTiles(grid: string): string[] {
  return Array.from(grid).filter((ch) => ch.trim() !== '');
}
