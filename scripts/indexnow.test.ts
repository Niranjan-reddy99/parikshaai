import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newestCaUrls, sitemapUrls } from './indexnow-urls';
import { INDEXNOW_KEY } from './indexnow-key';

const S = 'https://parikshagpt.in';

describe('indexnow', () => {
  it('reads sitemap URLs once each, only for this site', () => {
    const xml = `<urlset><url><loc>${S}/</loc></url><url><loc> ${S}/papers </loc></url><url><loc>${S}/papers</loc></url><url><loc>https://other.example/x</loc></url></urlset>`;
    expect(sitemapUrls(xml)).toEqual([`${S}/`, `${S}/papers`]);
  });

  it('picks the newest day of current affairs plus its month and the hub', () => {
    const urls = [
      `${S}/current-affairs`, `${S}/current-affairs/archive`, `${S}/current-affairs/2026-12`, `${S}/current-affairs/2026-11`,
      `${S}/current-affairs/2026-12-14/a`, `${S}/current-affairs/2026-12-15/b`, `${S}/current-affairs/2026-12-15/c`, `${S}/papers`,
    ];
    expect(newestCaUrls(urls)).toEqual([
      `${S}/current-affairs/2026-12-15/b`, `${S}/current-affairs/2026-12-15/c`, `${S}/current-affairs`, `${S}/current-affairs/2026-12`,
    ]);
  });

  it('has its key file in public/', () => {
    const file = join(import.meta.dirname, '..', 'public', `${INDEXNOW_KEY}.txt`);
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf-8').trim()).toBe(INDEXNOW_KEY);
  });
});
