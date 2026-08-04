import { useEffect, useRef } from 'react';

interface ConfettiProps {
  onDone?: () => void;
  durationMs?: number;
  particleCount?: number;
}

const COLORS = ['#14b8a6', '#2563eb', '#f59e0b', '#ef4444', '#8b5cf6', '#10b981'];

interface Particle {
  spawnDelay: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  tilt: number;
  tiltSpeed: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  shape: 'rect' | 'circle';
  opacity: number;
}

const GRAVITY = 0.045;
const TERMINAL_VY = 2.6;
const VX_DRAG = 0.985;

export function Confetti({ onDone, durationMs = 4200, particleCount = 160 }: ConfettiProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDoneRef.current?.();
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    // Two cannons from the lower corners, firing up and inward — the classic
    // "party popper" burst — rather than everything just dropping from the
    // top, which reads as clutter instead of a celebration.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const origins = [
      { x: w * 0.08, y: h * 0.92, dir: 1 },
      { x: w * 0.92, y: h * 0.92, dir: -1 },
    ];

    const particles: Particle[] = Array.from({ length: particleCount }).map((_, i) => {
      const origin = origins[i % origins.length];
      const spread = Math.random();
      const angle = (-70 + spread * 55) * origin.dir * (Math.PI / 180);
      const speed = 9 + Math.random() * 7;
      return {
        spawnDelay: Math.random() * 550,
        x: origin.x,
        y: origin.y,
        vx: Math.sin(angle) * speed * origin.dir,
        vy: -Math.abs(Math.cos(angle) * speed),
        size: 6 + Math.random() * 6,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 8,
        tilt: Math.random() * Math.PI * 2,
        tiltSpeed: 0.08 + Math.random() * 0.12,
        swayAmp: 0.4 + Math.random() * 0.8,
        swayFreq: 0.0025 + Math.random() * 0.002,
        swayPhase: Math.random() * Math.PI * 2,
        shape: Math.random() > 0.45 ? 'rect' : 'circle',
        opacity: 1,
      };
    });

    const fadeStart = durationMs - 900;
    let start: number | null = null;
    let raf = 0;

    function frame(ts: number) {
      if (start === null) start = ts;
      const elapsed = ts - start;
      ctx!.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (const p of particles) {
        const age = elapsed - p.spawnDelay;
        if (age < 0) continue;

        p.vy = Math.min(p.vy + GRAVITY, TERMINAL_VY);
        p.vx *= VX_DRAG;
        p.x += p.vx + Math.sin(age * p.swayFreq + p.swayPhase) * p.swayAmp;
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.tilt += p.tiltSpeed;

        if (elapsed > fadeStart) {
          p.opacity = Math.max(0, 1 - (elapsed - fadeStart) / 900);
        }
        if (p.opacity <= 0) continue;

        ctx!.save();
        ctx!.translate(p.x, p.y);
        ctx!.rotate((p.rotation * Math.PI) / 180);
        ctx!.scale(Math.cos(p.tilt), 1);
        ctx!.globalAlpha = p.opacity;
        ctx!.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx!.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        } else {
          ctx!.beginPath();
          ctx!.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx!.fill();
        }
        ctx!.restore();
      }

      if (elapsed < durationMs) {
        raf = requestAnimationFrame(frame);
      } else {
        onDoneRef.current?.();
      }
    }
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [durationMs, particleCount]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, zIndex: 2000, pointerEvents: 'none' }}
    />
  );
}
