/**
 * Tells Bing (and the other IndexNow search engines: Yandex, Seznam, Naver)
 * which pages are new or changed, right after a deploy, instead of waiting for
 * them to crawl the sitemap. ChatGPT search and Copilot draw on Bing's index.
 * Google does not take part in IndexNow; it reads sitemap.xml.
 *
 * Run by .github/workflows/firebase-deploy.yml after the site is released:
 *   - on a push to main: every URL in dist/sitemap.xml
 *   - on the evening schedule: only the newest day's current-affairs pages
 *
 * The key is not a secret: IndexNow checks that https://parikshagpt.in/<key>.txt
 * holds it, which proves we own the site. Never fails the deploy.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SITE_URL } from './static-page';
import { newestCaUrls, sitemapUrls } from './indexnow-urls';
import { INDEXNOW_KEY } from './indexnow-key';

const ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10_000;

async function main(): Promise<void> {
  const file = join(import.meta.dirname, '..', 'dist', 'sitemap.xml');
  if (!existsSync(file)) {
    console.warn('indexnow: dist/sitemap.xml not found; nothing sent.');
    return;
  }
  const all = sitemapUrls(readFileSync(file, 'utf-8'));
  const scheduled = process.env.GITHUB_EVENT_NAME === 'schedule';
  const urlList = (scheduled ? newestCaUrls(all) : all).slice(0, MAX_URLS);
  if (urlList.length === 0) {
    console.log('indexnow: no URLs to send.');
    return;
  }
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host: new URL(SITE_URL).host,
      key: INDEXNOW_KEY,
      keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`,
      urlList,
    }),
    signal: AbortSignal.timeout(30_000),
  });
  // 200 and 202 both mean accepted.
  console.log(`indexnow: sent ${urlList.length} URLs${scheduled ? ' (newest current affairs)' : ''}: HTTP ${res.status}`);
}

main().catch(error => console.warn(`indexnow: not sent (${(error as Error).message}).`));
