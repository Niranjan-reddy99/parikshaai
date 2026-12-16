/** URL picking for scripts/indexnow.ts, kept apart so tests can import it. */
import { SITE_URL } from './static-page';

/** URLs from a sitemap, in order, without duplicates. */
export function sitemapUrls(xml: string): string[] {
  const urls = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'));
  return [...new Set(urls)].filter(u => u.startsWith(SITE_URL));
}

/** The current-affairs URLs of the newest day in the list (story pages carry their date). */
export function newestCaUrls(urls: string[]): string[] {
  const dated = urls
    .map(u => ({ u, date: u.match(/\/current-affairs\/(\d{4}-\d{2}-\d{2})(?:\/|$)/)?.[1] }))
    .filter((x): x is { u: string; date: string } => !!x.date);
  if (dated.length === 0) return [];
  const newest = dated.reduce((d, x) => (x.date > d ? x.date : d), dated[0].date);
  const month = newest.slice(0, 7);
  const extra = urls.filter(u => u === `${SITE_URL}/current-affairs` || u.endsWith(`/current-affairs/${month}`));
  return [...dated.filter(x => x.date === newest).map(x => x.u), ...extra];
}
