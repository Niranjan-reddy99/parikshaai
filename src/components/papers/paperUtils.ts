/* Small helpers shared by the Papers pages (exam list and exam page). */

/** Short forms that stay in capitals when a paper name is tidied. */
const KEEP_CAPS = new Set([
  'UPSC', 'APPSC', 'TSPSC', 'TGPSC', 'TSLPRB', 'TGLPRB', 'APSLPRB', 'APHC', 'TSHC', 'SSC', 'IBPS', 'RRB',
  'CSE', 'CSAT', 'GS', 'FSO', 'AO', 'AEE', 'AE', 'SI', 'PC', 'ASI', 'DEO', 'VRO', 'VRA', 'TET', 'DSC',
  'CGL', 'CHSL', 'NCERT', 'SCERT', 'ICAR', 'ISRO', 'DRDO', 'BHEL', 'ONGC', 'IAS', 'IPS', 'IFS', 'ITI', 'MBBS', 'MTS', 'NTPC', 'PO', 'IT', 'AP', 'TS', 'TG', 'II', 'III', 'IV', 'VI', 'GR', 'HWO', 'ACF', 'FRO',
]);
const SMALL_WORDS = new Set(['of', 'and', 'in', 'the', 'for', 'to', 'on', 'at', 'by', 'a', 'an', 'or']);

function tidyWord(word: string, first: boolean): string {
  // keep punctuation around the word (e.g. "(TECHNICAL", "GRADE-II")
  return word.replace(/[A-Za-z]+/g, (part) => {
    const upper = part.toUpperCase();
    if (KEEP_CAPS.has(upper)) return upper;
    const lower = part.toLowerCase();
    if (!first && SMALL_WORDS.has(lower)) return lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

/**
 * Paper names often arrive in capitals ("APPSC AGRICULTURE OFFICER EXAM").
 * When a name is mostly capitals, show it in title case and keep known short
 * forms as they are ("APPSC Agriculture Officer Exam"). In names that already
 * mix cases, only stray capital words are softened ("Officer PAPER - 3" → "Officer Paper 3").
 */
export function displayPaperName(name: string): string {
  const text = (name || '').trim().replace(/\s+/g, ' ').replace(/\s+-\s*(\d+)\b/g, ' $1');
  const letters = text.replace(/[^A-Za-z]/g, '');
  if (!letters) return text;
  const capitals = letters.replace(/[^A-Z]/g, '').length;
  if (capitals / letters.length >= 0.7) {
    return text.split(' ').map((word, i) => tidyWord(word, i === 0)).join(' ');
  }
  // mixed names: only soften stray all-capital words like "PAPER"
  return text.replace(/\b[A-Z]{4,}\b/g, (word) => (KEEP_CAPS.has(word) || !/[AEIOU]/.test(word) ? word : word.charAt(0) + word.slice(1).toLowerCase()));
}

/** Two letters for the paper badge, skipping the board's own name ("APPSC FSO PRELIMS" → "FP"). */
export function paperBadge(examType: string, commission: string): string {
  const words = (examType || '').split(/\s+/).filter(Boolean);
  const meaningful = words.filter(word => word.toUpperCase() !== commission.toUpperCase() && /[A-Za-z0-9]/.test(word));
  const source = meaningful.length ? meaningful : words;
  return source.map(word => word.replace(/[^A-Za-z0-9]/g, '').charAt(0)).join('').slice(0, 2).toUpperCase() || '·';
}

/** Easy / medium / hard as whole percentages that add up to 100. */
export function difficultyShares(difficulty: Record<string, number> | undefined, total: number) {
  if (!difficulty || total <= 0) return null;
  const easy = Math.round(((difficulty.Easy || 0) / total) * 100);
  const hard = Math.round(((difficulty.Hard || 0) / total) * 100);
  const medium = Math.max(0, 100 - easy - hard);
  return { easy, medium, hard };
}

/** "1h 30m" style label for a timed attempt. */
export function durationLabel(seconds: number): string {
  if (!seconds || seconds <= 0) return '';
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
