/* Rank card: a square image (1080 × 1080) a student can share on WhatsApp after
   the results. Drawn on a canvas, so it needs no server. Shared as a file where the
   phone allows it; otherwise downloaded. */

export interface RankCardInput {
  title: string;
  series: string;
  rank: number;
  students: number;
  score: number;
  maxMarks: number;
  percentile: number;
  url: string;
}

const SIZE = 1080;

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = next;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  return lines;
}

export function drawRankCard(input: RankCardInput): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const bg = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  bg.addColorStop(0, '#0b7f7e');
  bg.addColorStop(1, '#0f1b2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.arc(SIZE - 120, 140, 260, 0, Math.PI * 2);
  ctx.fill();

  const font = (weight: number, px: number) => `${weight} ${px}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;

  ctx.fillStyle = '#ccfbf1';
  ctx.font = font(800, 40);
  ctx.fillText('ParikshaGPT · Test Series', 80, 120);

  if (input.series) {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = font(700, 34);
    ctx.fillText(input.series, 80, 190);
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 52);
  wrap(ctx, input.title, SIZE - 160, 2).forEach((line, i) => ctx.fillText(line, 80, 270 + i * 64));

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = font(700, 40);
  ctx.fillText('My rank', 80, 470);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, 200);
  ctx.fillText(`#${input.rank}`, 70, 650);
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = font(700, 40);
  ctx.fillText(`of ${input.students.toLocaleString('en-IN')} students`, 80, 715);

  const box = (x: number, label: string, value: string) => {
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.beginPath();
    ctx.roundRect(x, 780, 440, 150, 28);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = font(700, 32);
    ctx.fillText(label, x + 32, 835);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 56);
    ctx.fillText(value, x + 32, 902);
  };
  box(80, 'Marks', `${fmt(input.score)} / ${fmt(input.maxMarks)}`);
  box(560, 'Percentile', `${Math.round(input.percentile)}`);

  ctx.fillStyle = '#ccfbf1';
  ctx.font = font(700, 32);
  ctx.fillText(input.url.replace(/^https:\/\//, ''), 80, 1010);
  return canvas;
}

export async function shareRankCard(input: RankCardInput): Promise<void> {
  const canvas = drawRankCard(input);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return;
  const file = new File([blob], 'parikshagpt-rank.png', { type: 'image/png' });
  const text = `I got rank #${input.rank} in ${input.title} on ParikshaGPT. Free mock test: ${input.url}`;
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, title: input.title });
      return;
    }
  } catch {
    return; // the student closed the share sheet
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
