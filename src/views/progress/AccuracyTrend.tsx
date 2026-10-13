import { useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, TrendingUp } from "lucide-react";
import type { RecentAttempt } from "../../lib/stats";

export function answerTrend(attempts: RecentAttempt[]) {
  const ordered = [...attempts].reverse();
  return ordered.map((_, index) => {
    const window = ordered.slice(Math.max(0, index - 4), index + 1);
    const correct = window.filter((row) => row.correct).length;
    return {
      correct,
      count: window.length,
      accuracy: Math.round((correct / window.length) * 100),
    };
  });
}

export function AccuracyTrend({ attempts }: { attempts: RecentAttempt[] }) {
  const points = answerTrend(attempts);
  const chartRef = useRef<HTMLDivElement>(null);
  const [plotWidth, setPlotWidth] = useState(340);
  useEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const measure = () =>
      setPlotWidth(
        Math.max(250, Math.round(node.getBoundingClientRect().width || 340)),
      );
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [points.length]);
  const [selected, setSelected] = useState<number | null>(null);
  const gradient = useId().replace(/:/g, "");
  if (points.length < 2)
    return (
      <div className="pg-trend-empty">
        <TrendingUp size={27} aria-hidden="true" />
        <strong>Your next answers will tell the story.</strong>
        <p>Answer a few more questions to build a recent accuracy trend.</p>
      </div>
    );
  const index = Math.min(selected ?? points.length - 1, points.length - 1);
  const current = points[index];
  const x = (i: number) => 30 + (i / (points.length - 1)) * (plotWidth - 46);
  const y = (accuracy: number) => 151 - (accuracy / 100) * 128;
  const coordinates = points
    .map((point, i) => `${x(i)},${y(point.accuracy)}`)
    .join(" ");
  return (
    <div className="pg-trend">
      <div
        className="pg-trend-chart"
        ref={chartRef}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const value =
            (((event.clientX - rect.left) / rect.width) * plotWidth - 30) /
            (plotWidth - 46);
          setSelected(
            Math.min(
              points.length - 1,
              Math.max(0, Math.round(value * (points.length - 1))),
            ),
          );
        }}
      >
        <svg
          viewBox={`0 0 ${plotWidth} 180`}
          role="img"
          aria-label={`Recent accuracy trend across ${points.length} answers, in answer order. Each point uses up to five answers.`}
        >
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--green)" stopOpacity=".2" />
              <stop offset="100%" stopColor="var(--green)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 50, 100].map((value) => (
            <g key={value}>
              <line
                x1="30"
                x2={plotWidth - 16}
                y1={y(value)}
                y2={y(value)}
                className="pg-chart-grid"
              />
              <text x="2" y={y(value) + 3} className="pg-chart-label">
                {value}
              </text>
            </g>
          ))}
          <polygon
            points={`30,151 ${coordinates} ${plotWidth - 16},151`}
            fill={`url(#${gradient})`}
          />
          <polyline points={coordinates} className="pg-chart-line" />
          <line
            x1={x(index)}
            x2={x(index)}
            y1="18"
            y2="151"
            className="pg-chart-cursor"
          />
          <circle
            cx={x(index)}
            cy={y(current.accuracy)}
            r="4"
            className="pg-chart-dot"
          />
          <text x="30" y="174" className="pg-chart-label">
            Earlier answers
          </text>
          <text
            x={plotWidth - 16}
            y="174"
            textAnchor="end"
            className="pg-chart-label"
          >
            Latest answer
          </text>
        </svg>
      </div>
      <div className="pg-trend-readout">
        <div>
          <strong>{current.accuracy}%</strong>
          <span>
            {current.correct} / {current.count} correct · point {index + 1} of{" "}
            {points.length}
          </span>
        </div>
        <div className="pg-chart-controls">
          <button
            aria-label="Previous trend point"
            disabled={index === 0}
            onClick={() => setSelected(index - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            aria-label="Next trend point"
            disabled={index === points.length - 1}
            onClick={() => setSelected(index + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
