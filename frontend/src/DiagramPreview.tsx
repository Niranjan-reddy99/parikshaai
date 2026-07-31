/**
 * DiagramPreview — renders the same `__DIAGRAM__:{json}` marker used by the
 * main student app (src/lib/DiagramBlock.tsx) as a small inline SVG, so the
 * admin question-bank preview shows a real diagram instead of raw JSON text.
 *
 * Kept intentionally self-contained (no shared imports from the main app) —
 * this admin tool is a separate, standalone codebase.
 */
import React from 'react';

const DIAGRAM_MARKER = '__DIAGRAM__:';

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
  points: string;
  axisX: number;
  variant: 'mirrored' | 'unmirrored' | 'vertical-flip' | 'rotated';
  showAxis?: boolean;
}

type ShapeKind = 'circle' | 'triangle' | 'square' | 'pentagon' | 'hexagon' | 'heptagon';

interface ShapePairBox {
  outer: ShapeKind;
  inner?: ShapeKind | null;
  nested?: boolean;
}

interface ShapePairSpec {
  type: 'shape-pair';
  boxes: [ShapePairBox, ShapePairBox];
}

type DiagramSpec = VennSpec | MirrorSpec | ShapePairSpec;

export function parseDiagramMarker(text: string): { intro: string; spec: DiagramSpec } | null {
  if (!text || !text.includes(DIAGRAM_MARKER)) return null;
  const markerIdx = text.indexOf(DIAGRAM_MARKER);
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

function VennDiagram({ spec, size = 110 }: { spec: VennSpec; size?: number }) {
  const pad = 10;
  const maxExtent = Math.max(...spec.circles.map(c => Math.max(c.cx + c.r, c.cy + c.r)), 1);
  const scale = (size - pad * 2) / maxExtent;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={spec.caption || 'Venn diagram'}>
      {spec.circles.map(c => (
        <circle key={c.id} cx={c.cx * scale + pad} cy={c.cy * scale + pad} r={c.r * scale} fill={`${c.color}22`} stroke={c.color} strokeWidth={1.2} />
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

function MirrorDiagram({ spec, size = 110 }: { spec: MirrorSpec; size?: number }) {
  const shapePts = transformedPoints(spec);
  const xs = shapePts.map(p => p[0]).concat(spec.showAxis ? [spec.axisX] : []);
  const ys = shapePts.map(p => p[1]).concat(spec.showAxis ? [0] : []);
  const pad = 6;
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
        <line x1={spec.axisX} y1={minY} x2={spec.axisX} y2={maxY} stroke="#9ca3af" strokeWidth={1} strokeDasharray="3,3" />
      )}
      <polyline points={pointsAttr} fill="none" stroke="#111827" strokeWidth={1.6} />
    </svg>
  );
}

const SHAPE_SIDES: Record<ShapeKind, number> = { circle: 0, triangle: 3, square: 4, pentagon: 5, hexagon: 6, heptagon: 7 };

function polygonPoints(sides: number, cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  const start = -Math.PI / 2;
  for (let i = 0; i < sides; i++) {
    const a = start + (i * 2 * Math.PI) / sides;
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
  }
  return pts.join(' ');
}

function ShapeGlyph({ kind, cx, cy, r, stroke = '#111827' }: { kind: ShapeKind; cx: number; cy: number; r: number; stroke?: string }) {
  if (kind === 'circle') return <circle cx={cx} cy={cy} r={r} fill="none" stroke={stroke} strokeWidth={1.4} />;
  return <polygon points={polygonPoints(SHAPE_SIDES[kind], cx, cy, r)} fill="none" stroke={stroke} strokeWidth={1.4} />;
}

function ShapePairBoxSVG({ box, cx, cy, boxSize }: { box: ShapePairBox; cx: number; cy: number; boxSize: number }) {
  const outerR = boxSize * 0.36;
  const nested = box.nested !== false;
  return (
    <g>
      <rect x={cx - boxSize / 2} y={cy - boxSize / 2} width={boxSize} height={boxSize} fill="none" stroke="#d1d5db" strokeWidth={1} />
      {nested || !box.inner ? (
        <>
          <ShapeGlyph kind={box.outer} cx={cx} cy={cy} r={outerR} />
          {box.inner && <ShapeGlyph kind={box.inner} cx={cx} cy={cy} r={outerR * 0.5} stroke="#2563eb" />}
        </>
      ) : (
        <>
          <ShapeGlyph kind={box.outer} cx={cx - boxSize * 0.19} cy={cy} r={outerR * 0.6} />
          <ShapeGlyph kind={box.inner} cx={cx + boxSize * 0.19} cy={cy} r={outerR * 0.6} stroke="#2563eb" />
        </>
      )}
    </g>
  );
}

function ShapePairDiagram({ spec, size = 110 }: { spec: ShapePairSpec; size?: number }) {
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

/** Drop-in preview for a question_text/option string that might carry a diagram marker. */
export function DiagramAwareText({ text, style }: { text: string; style?: React.CSSProperties }) {
  const parsed = parseDiagramMarker(text);
  if (!parsed) return <p style={style}>{text}</p>;
  return (
    <div>
      {parsed.intro && <p style={style}>{parsed.intro}</p>}
      <div style={{ marginTop: 4 }}>
        <DiagramSVG spec={parsed.spec} size={110} />
      </div>
    </div>
  );
}
