/**
 * DiagramBlock — renders figure-based reasoning questions (venn diagrams,
 * mirror-image puzzles, etc.) as crisp inline SVG instead of a raster image
 * or a "see diagram" text placeholder.
 *
 * Convention: a question's `question` text or an option's value string can
 * embed a marker `__DIAGRAM__:{...json...}` (mirrors the existing
 * `__MATCH__:` convention in QuestionText.tsx). Everything before the marker
 * is kept as the visible intro/stem; everything after, up to the matching
 * closing brace, is parsed as a DiagramSpec and rendered as SVG.
 */
import React from 'react';
import { C } from './tokens';

export const DIAGRAM_MARKER = '__DIAGRAM__:';

interface VennCircle {
  id: string;
  label: string;
  cx: number;
  cy: number;
  r: number;
  color: string;
}

interface VennSpec {
  type: 'venn';
  circles: VennCircle[];
  caption?: string;
}

interface MirrorSpec {
  type: 'mirror';
  /** SVG polyline points for the base shape, left of the mirror axis. */
  points: string;
  /** Where the mirror axis sits, as an x-coordinate in the same space as points. */
  axisX: number;
  /** Whether to render the true mirror (flipped) or a distractor variant. */
  variant: 'mirrored' | 'unmirrored' | 'vertical-flip' | 'rotated';
  /** Show the dashed axis line + original shape alongside (question figure only). */
  showAxis?: boolean;
}

type ShapeKind = 'circle' | 'triangle' | 'square' | 'pentagon' | 'hexagon' | 'heptagon';

interface ShapePairBox {
  outer: ShapeKind;
  inner?: ShapeKind | null;
  /** true (default): inner shape drawn centered inside outer. false: drawn beside it, un-nested. */
  nested?: boolean;
}

interface ShapePairSpec {
  type: 'shape-pair';
  boxes: [ShapePairBox, ShapePairBox];
}

export type DiagramSpec = VennSpec | MirrorSpec | ShapePairSpec;

// ── Marker parsing (brace-counting, same technique as parseMatch) ───────────

export function parseDiagramMarker(text: string): { intro: string; spec: DiagramSpec } | null {
  if (!text) return null;
  const markerIdx = text.indexOf(DIAGRAM_MARKER);
  if (markerIdx === -1) return null;
  try {
    const intro = text.slice(0, markerIdx).replace(/\s+$/, '').trim();
    const rest = text.slice(markerIdx + DIAGRAM_MARKER.length).trimStart();
    let depth = 0, end = -1;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '{') depth++;
      else if (rest[i] === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
    }
    const jsonStr = end !== -1 ? rest.slice(0, end) : rest;
    const spec = JSON.parse(jsonStr) as DiagramSpec;
    if (!spec || (spec.type !== 'venn' && spec.type !== 'mirror' && spec.type !== 'shape-pair')) return null;
    return { intro, spec };
  } catch {
    return null;
  }
}

export function isDiagramMarker(value: string): boolean {
  return typeof value === 'string' && value.includes(DIAGRAM_MARKER);
}

/** Short plain-text fallback for contexts that can't render JSX (e.g. template-literal summaries). */
export function diagramPlainLabel(value: string): string {
  const parsed = parseDiagramMarker(value);
  if (!parsed) return value;
  return parsed.intro || '(diagram option — see figure)';
}

// ── Renderers ────────────────────────────────────────────────────────────────

function VennDiagram({ spec, size = 220 }: { spec: VennSpec; size?: number }) {
  const pad = 20;
  const maxExtent = Math.max(
    ...spec.circles.map(c => Math.max(c.cx + c.r, c.cy + c.r)),
    1
  );
  const scale = (size - pad * 2) / maxExtent;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={spec.caption || 'Venn diagram'}
    >
      {spec.circles.map(c => (
        <circle
          key={c.id}
          cx={c.cx * scale + pad}
          cy={c.cy * scale + pad}
          r={c.r * scale}
          fill={`${c.color}22`}
          stroke={c.color}
          strokeWidth={1.5}
        />
      ))}
      {spec.circles.map(c => (
        <text
          key={`${c.id}-label`}
          x={c.cx * scale + pad}
          y={c.cy * scale + pad - c.r * scale - 6}
          fontSize={10}
          fontWeight={700}
          textAnchor="middle"
          fill={c.color}
        >
          {c.label}
        </text>
      ))}
    </svg>
  );
}

type Pt = [number, number];

function parsePoints(points: string): Pt[] {
  return points.trim().split(/\s+/).map(p => {
    const [x, y] = p.split(',').map(Number);
    return [x, y] as Pt;
  });
}

/** Precompute the actual on-canvas coordinates for a variant — no SVG `transform`,
 * so the result's bounding box can be measured directly and the viewBox auto-fit
 * to it (an SVG `transform` inside a fixed-size box silently clips off-canvas). */
function transformedPoints(spec: MirrorSpec): Pt[] {
  const pts = parsePoints(spec.points);
  const maxY = Math.max(...pts.map(([, y]) => y));
  switch (spec.variant) {
    case 'mirrored':
      return pts.map(([x, y]) => [2 * spec.axisX - x, y]);
    case 'vertical-flip':
      return pts.map(([x, y]) => [x, maxY - y]);
    case 'rotated':
      return pts.map(([x, y]) => [2 * spec.axisX - x, maxY - y]);
    case 'unmirrored':
    default:
      return pts;
  }
}

function MirrorDiagram({ spec, size = 160 }: { spec: MirrorSpec; size?: number }) {
  const shapePts = transformedPoints(spec);
  const xs = shapePts.map(p => p[0]).concat(spec.showAxis ? [spec.axisX] : []);
  const ys = shapePts.map(p => p[1]).concat(spec.showAxis ? [0] : []);
  const pad = 8;
  const minX = Math.min(...xs) - pad;
  const maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad;
  const maxY = Math.max(...ys) + pad;
  const w = maxX - minX;
  const h = maxY - minY;
  const height = size * (h / w);
  const pointsAttr = shapePts.map(([x, y]) => `${x},${y}`).join(' ');

  return (
    <svg width={size} height={height} viewBox={`${minX} ${minY} ${w} ${h}`} role="img" aria-label="Mirror image figure">
      {spec.showAxis && (
        <line x1={spec.axisX} y1={minY} x2={spec.axisX} y2={maxY} stroke={C.textTert} strokeWidth={1} strokeDasharray="3,3" />
      )}
      <polyline points={pointsAttr} fill="none" stroke={C.text} strokeWidth={2} />
    </svg>
  );
}

const SHAPE_SIDES: Record<ShapeKind, number> = {
  circle: 0, triangle: 3, square: 4, pentagon: 5, hexagon: 6, heptagon: 7,
};

/** Regular n-gon point string, vertex pointing up. */
function polygonPoints(sides: number, cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  const start = -Math.PI / 2;
  for (let i = 0; i < sides; i++) {
    const a = start + (i * 2 * Math.PI) / sides;
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
  }
  return pts.join(' ');
}

function ShapeGlyph({ kind, cx, cy, r, stroke = C.text }: { kind: ShapeKind; cx: number; cy: number; r: number; stroke?: string }) {
  if (kind === 'circle') {
    return <circle cx={cx} cy={cy} r={r} fill="none" stroke={stroke} strokeWidth={2} />;
  }
  return <polygon points={polygonPoints(SHAPE_SIDES[kind], cx, cy, r)} fill="none" stroke={stroke} strokeWidth={2} />;
}

function ShapePairBoxSVG({ box, cx, cy, boxSize }: { box: ShapePairBox; cx: number; cy: number; boxSize: number }) {
  const outerR = boxSize * 0.36;
  const nested = box.nested !== false;
  return (
    <g>
      <rect x={cx - boxSize / 2} y={cy - boxSize / 2} width={boxSize} height={boxSize} fill="none" stroke={C.textTert} strokeWidth={1} />
      {nested || !box.inner ? (
        <>
          <ShapeGlyph kind={box.outer} cx={cx} cy={cy} r={outerR} />
          {box.inner && <ShapeGlyph kind={box.inner} cx={cx} cy={cy} r={outerR * 0.5} stroke={C.blue} />}
        </>
      ) : (
        <>
          <ShapeGlyph kind={box.outer} cx={cx - boxSize * 0.19} cy={cy} r={outerR * 0.6} />
          <ShapeGlyph kind={box.inner} cx={cx + boxSize * 0.19} cy={cy} r={outerR * 0.6} stroke={C.blue} />
        </>
      )}
    </g>
  );
}

function ShapePairDiagram({ spec, size = 160 }: { spec: ShapePairSpec; size?: number }) {
  const boxSize = size * 0.42;
  const gap = size * 0.10;
  const pad = size * 0.04;
  const totalW = boxSize * 2 + gap + pad * 2;
  const totalH = boxSize + pad * 2;
  return (
    <svg width={totalW} height={totalH} viewBox={`0 0 ${totalW} ${totalH}`} role="img" aria-label="Shape-pair figure">
      <ShapePairBoxSVG box={spec.boxes[0]} cx={pad + boxSize / 2} cy={totalH / 2} boxSize={boxSize} />
      <ShapePairBoxSVG box={spec.boxes[1]} cx={pad + boxSize * 1.5 + gap} cy={totalH / 2} boxSize={boxSize} />
    </svg>
  );
}

export function DiagramSVG({ spec, size }: { spec: DiagramSpec; size?: number }) {
  if (spec.type === 'venn') return <VennDiagram spec={spec} size={size} />;
  if (spec.type === 'mirror') return <MirrorDiagram spec={spec} size={size} />;
  if (spec.type === 'shape-pair') return <ShapePairDiagram spec={spec} size={size} />;
  return null;
}

import { MathText } from './MathText';

/** Drop-in replacement for rendering a plain option string that might be a diagram marker. */
export function OptionContent({ value }: { value: string }) {
  const parsed = parseDiagramMarker(value);
  if (!parsed) return <MathText text={value} />;
  return (
    <span style={{ display: 'inline-block' }}>
      {parsed.intro && <span style={{ display: 'block', marginBottom: 4 }}><MathText text={parsed.intro} /></span>}
      <DiagramSVG spec={parsed.spec} size={130} />
    </span>
  );
}

export function DiagramFigureBlock({ text }: { text: string }) {
  const parsed = parseDiagramMarker(text);
  if (!parsed) return null;
  return (
    <div style={{ marginTop: 10 }}>
      <DiagramSVG spec={parsed.spec} size={220} />
      {parsed.spec.type === 'venn' && parsed.spec.caption && (
        <p style={{ fontSize: 11, color: C.textTert, marginTop: 6 }}>{parsed.spec.caption}</p>
      )}
    </div>
  );
}
