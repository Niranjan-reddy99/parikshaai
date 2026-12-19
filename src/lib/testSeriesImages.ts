/* Pictures for the Test Series, drawn on a canvas (no server, no extra library):
   - hall ticket   after a student registers (1080 × 1350), to keep and to share
   - poster        for the owner to post on Telegram / WhatsApp / Instagram,
                   square (1080 × 1080) or story (1080 × 1920)
   Self-contained on purpose: the admin app imports this file too. */

const FONT = '"Plus Jakarta Sans", "Inter", "Noto Sans Telugu", system-ui, sans-serif';
const font = (weight: number, px: number) => `${weight} ${px}px ${FONT}`;
const IST = 'Asia/Kolkata';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) return lines;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

export function istDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { timeZone: IST, weekday: 'long', day: 'numeric', month: 'long' });
}

export function istTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit', hour12: true })
    .replace(/\s?(am|pm)$/i, m => m.toUpperCase());
}

function canvasOf(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

// ── Hall ticket ──────────────────────────────────────────────────────────────

export interface HallTicketInput {
  title: string;
  seriesLabel: string;
  seriesTe: string;
  rollNo: string;
  name: string;
  district: string;
  medium: 'en' | 'te';
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  questionCount: number;
  url: string;
}

export function drawHallTicket(input: HallTicketInput): HTMLCanvasElement {
  const W = 1080;
  const H = 1350;
  const [canvas, ctx] = canvasOf(W, H);
  if (!ctx) return canvas;

  ctx.fillStyle = '#eef6f5';
  ctx.fillRect(0, 0, W, H);

  // Ticket body with a dashed border.
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, 60, 60, W - 120, H - 120, 40);
  ctx.fill();
  ctx.setLineDash([18, 14]);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#0f766e';
  roundRect(ctx, 60, 60, W - 120, H - 120, 40);
  ctx.stroke();
  ctx.setLineDash([]);

  // Header band.
  const band = ctx.createLinearGradient(60, 60, W - 60, 260);
  band.addColorStop(0, '#10243e');
  band.addColorStop(1, '#0f766e');
  ctx.fillStyle = band;
  roundRect(ctx, 60, 60, W - 120, 210, 40);
  ctx.fill();
  ctx.fillRect(60, 200, W - 120, 70);

  ctx.fillStyle = '#ccfbf1';
  ctx.font = font(800, 36);
  ctx.fillText('ParikshaGPT · Test Series', 110, 135);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, 64);
  ctx.fillText('HALL TICKET', 110, 222);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fde68a';
  ctx.font = font(800, 34);
  ctx.fillText('FREE', W - 110, 135);
  ctx.textAlign = 'left';

  ctx.fillStyle = '#10243e';
  ctx.font = font(800, 54);
  const titleLines = wrap(ctx, input.title, W - 220, 2);
  titleLines.forEach((line, i) => ctx.fillText(line, 110, 360 + i * 66));
  let y = 360 + titleLines.length * 66;
  ctx.fillStyle = '#64748b';
  ctx.font = font(700, 34);
  ctx.fillText([input.seriesLabel, input.seriesTe].filter(Boolean).join(' · '), 110, y + 4);
  y += 70;

  const row = (label: string, value: string) => {
    ctx.fillStyle = '#64748b';
    ctx.font = font(700, 32);
    ctx.fillText(label, 110, y);
    ctx.fillStyle = '#10243e';
    ctx.font = font(800, 40);
    const lines = wrap(ctx, value || '—', W - 520, 2);
    lines.forEach((line, i) => ctx.fillText(line, 430, y + i * 48));
    y += 34 + lines.length * 48;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(110, y - 30);
    ctx.lineTo(W - 110, y - 30);
    ctx.stroke();
  };
  row('Roll no', input.rollNo);
  row('Name', input.name);
  row('District', input.district);
  row('Date', istDay(input.opensAt));
  row('Start between', `${istTime(input.opensAt)} – ${istTime(input.closesAt)}`);
  row('Test', [input.questionCount ? `${input.questionCount} questions` : '', `${input.durationMinutes} minutes`].filter(Boolean).join(' · '));
  row('Explanations', input.medium === 'te' ? 'తెలుగు' : 'English');

  ctx.fillStyle = '#0f766e';
  ctx.font = font(700, 30);
  wrap(ctx, 'Open the link at the start time, sign in with the same Google account, and tap Start.', W - 220, 2)
    .forEach((line, i) => ctx.fillText(line, 110, H - 200 + i * 40));
  ctx.fillStyle = '#10243e';
  ctx.font = font(800, 34);
  ctx.fillText(input.url.replace(/^https:\/\//, ''), 110, H - 100);
  return canvas;
}

// ── Poster ───────────────────────────────────────────────────────────────────

export interface PosterInput {
  title: string;
  seriesLabel: string;
  seriesTe: string;
  opensAt: string;
  closesAt: string;
  durationMinutes: number;
  questionCount: number;
  url: string;
}

export function drawPoster(input: PosterInput, shape: 'square' | 'story'): HTMLCanvasElement {
  const W = 1080;
  const H = shape === 'story' ? 1920 : 1080;
  const [canvas, ctx] = canvasOf(W, H);
  if (!ctx) return canvas;
  const s = shape === 'story' ? 1.15 : 1;      // a little bigger on the tall poster
  let y = shape === 'story' ? 260 : 110;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#10243e');
  bg.addColorStop(1, '#0f766e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath();
  ctx.arc(W - 80, 120, 300, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = font(800, 34 * s);
  ctx.fillText('P A R I K S H A G P T', W / 2, y);
  y += 80 * s;

  ctx.fillStyle = '#dcfce7';
  roundRect(ctx, W / 2 - 150 * s, y - 46 * s, 300 * s, 64 * s, 32 * s);
  ctx.fill();
  ctx.fillStyle = '#166534';
  ctx.font = font(900, 32 * s);
  ctx.fillText('FREE · ఉచితం', W / 2, y - 3 * s);
  y += 100 * s;

  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, 72 * s);
  const lines = wrap(ctx, input.title, W - 140, 3);
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + i * 84 * s));
  y += lines.length * 84 * s + 6 * s;
  if (input.seriesTe || input.seriesLabel) {
    ctx.fillStyle = '#fde68a';
    ctx.font = font(800, 44 * s);
    ctx.fillText([input.seriesTe, 'మాక్ టెస్ట్'].filter(Boolean).join(' '), W / 2, y);
    y += 60 * s;
  }

  const boxH = 250 * s;
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  roundRect(ctx, 90, y, W - 180, boxH, 36);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 40 * s);
  const facts = [
    istDay(input.opensAt),
    `Start ${istTime(input.opensAt)} – ${istTime(input.closesAt)}`,
    [input.questionCount ? `${input.questionCount} Qs` : '', `${input.durationMinutes} min`, 'English / తెలుగు'].filter(Boolean).join(' · '),
    'Rank across AP + your district',
  ];
  facts.forEach((fact, i) => ctx.fillText(fact, W / 2, y + 62 * s + i * 54 * s));
  y += boxH + 90 * s;

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = font(700, 36 * s);
  ctx.fillText('Register free:', W / 2, y);
  y += 66 * s;
  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, 50 * s);
  ctx.fillText(input.url.replace(/^https:\/\//, ''), W / 2, y);
  if (shape === 'story') {
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = font(700, 36);
    ctx.fillText('Results + answers the same evening', W / 2, H - 200);
  }
  ctx.textAlign = 'left';
  return canvas;
}

// ── Share or download ────────────────────────────────────────────────────────

export async function shareCanvas(canvas: HTMLCanvasElement, fileName: string, text: string, title: string): Promise<void> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const file = new File([blob], fileName, { type: 'image/png' });
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title });
      return;
    }
  } catch {
    return; // closed the share sheet
  }
  downloadBlob(blob, fileName);
}

export async function downloadCanvas(canvas: HTMLCanvasElement, fileName: string): Promise<void> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (blob) downloadBlob(blob, fileName);
}

function downloadBlob(blob: Blob, fileName: string): void {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
