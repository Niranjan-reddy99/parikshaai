/**
 * Addresses of the public current-affairs story pages:
 *   /current-affairs/2026-12-13/india-and-canada-conclude-negotiations-for-cepa-trade-pact
 *
 * The website build (scripts/generate-ca-pages.ts) writes one page per story at
 * these addresses, and the app reads them to open the same story, so both must use
 * these functions.
 */

const MAX_SLUG = 80;

/** A headline as a lowercase address part: "India & Canada **sign** CEPA" -> "india-and-canada-sign-cepa". */
export function caSlug(headline: string): string {
  const base = (headline || '')
    .replace(/\*\*/g, '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/₹/g, ' rs ')
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!base) return 'story';
  if (base.length <= MAX_SLUG) return base;
  const cut = base.slice(0, MAX_SLUG);
  const lastDash = cut.lastIndexOf('-');
  return (lastDash > 40 ? cut.slice(0, lastDash) : cut).replace(/-+$/, '');
}

/** One address part per story of a day, in rank order; a repeated one gets "-<rank>". */
export function caStorySlugs(items: { rank: number; en: { headline: string } }[]): Map<number, string> {
  const out = new Map<number, string>();
  const used = new Set<string>();
  for (const item of [...items].sort((a, b) => a.rank - b.rank)) {
    let slug = caSlug(item.en?.headline ?? '');
    if (used.has(slug)) slug = `${slug}-${item.rank}`;
    used.add(slug);
    out.set(item.rank, slug);
  }
  return out;
}

export function caStoryPath(date: string, slug: string): string {
  return `/current-affairs/${date}/${slug}`;
}

/** The month archive page: /current-affairs/2026-12 */
export function caMonthPath(date: string): string {
  return `/current-affairs/${date.slice(0, 7)}`;
}

/** The rank of the story whose address part is `slug`, if it is in this day. */
export function caRankForSlug(items: { rank: number; en: { headline: string } }[], slug: string): number | null {
  for (const [rank, s] of caStorySlugs(items)) if (s === slug) return rank;
  return null;
}
