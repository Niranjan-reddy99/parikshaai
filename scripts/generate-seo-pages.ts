/**
 * Runs after `vite build`. Firebase Hosting (see firebase.json) serves
 * `dist/` as plain static files with a catch-all rewrite of unmatched paths
 * to `/index.html` — there is no per-request server in production, so a
 * single generic <head> can't carry route-specific title/description/OG tags.
 *
 * Search engines that execute JS eventually see the client-side swap in
 * LandingPage.tsx, but social-preview bots (WhatsApp, X, LinkedIn, Slack)
 * and a crawler's first HTML-only pass never run that JS — they only ever
 * see whatever is baked into the file at the URL they fetch. This script
 * bakes each public marketing route's real metadata into its own static
 * `dist/<route>/index.html`, copied from the built SPA shell so the same
 * JS bundle still boots and hydrates normally once a user's browser loads it.
 *
 * Also reads live pricing from `src/lib/pricing.ts` and synchronizes
 * JSON-LD schema across all static HTML files so pricing never drifts.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../src/lib/seoRoutes';
import { PREMIUM_PLANS } from '../src/lib/pricing';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const SITE_URL = 'https://parikshagpt.in';

function replaceTag(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) {
    throw new Error(`generate-seo-pages: expected tag not found in dist/index.html — pattern: ${pattern}`);
  }
  return html.replace(pattern, replacement);
}

function syncPricingJsonLd(html: string): string {
  const p6 = PREMIUM_PLANS.half_yearly.price.replace(/[^\d]/g, '');
  const p6orig = PREMIUM_PLANS.half_yearly.originalPrice.replace(/[^\d]/g, '');
  const p12 = PREMIUM_PLANS.yearly.price.replace(/[^\d]/g, '');
  const p12orig = PREMIUM_PLANS.yearly.originalPrice.replace(/[^\d]/g, '');

  // Update offer 6 months
  html = html.replace(
    /"name":\s*"6 Months Plan",\s*"price":\s*"\d+",\s*"priceCurrency":\s*"INR",\s*"availability":\s*"[^"]*",\s*"description":\s*"[^"]*"/,
    `"name": "6 Months Plan",\n              "price": "${p6}",\n              "priceCurrency": "INR",\n              "availability": "https://schema.org/InStock",\n              "description": "First 100 aspirants launch offer: 70% off the original Rs.${p6orig} price."`
  );

  // Update offer 12 months
  html = html.replace(
    /"name":\s*"12 Months Plan",\s*"price":\s*"\d+",\s*"priceCurrency":\s*"INR",\s*"availability":\s*"[^"]*",\s*"description":\s*"[^"]*"/,
    `"name": "12 Months Plan",\n              "price": "${p12}",\n              "priceCurrency": "INR",\n              "availability": "https://schema.org/InStock",\n              "description": "First 100 aspirants launch offer: 70% off the original Rs.${p12orig} price."`
  );

  // Update FAQ pricing answer
  html = html.replace(
    /("name":\s*"How much does ParikshaGPT cost\?",\s*"acceptedAnswer":\s*\{\s*"@type":\s*"Answer",\s*"text":\s*")[^"]*(")/,
    `$1ParikshaGPT offers a free trial with no payment details required. For the first 100 aspirants, Premium is 70% off: Rs.${p6} for 6 months instead of Rs.${p6orig}, and Rs.${p12} for 12 months instead of Rs.${p12orig}. There are no per-exam fees — every new paper added during your subscription is included at no extra charge.$2`
  );

  return html;
}

function buildRouteHtml(baseHtml: string, path: PublicLandingPath): string {
  const cfg = PUBLIC_PAGE_CONFIG[path];
  const canonicalUrl = `${SITE_URL}${path === '/' ? '' : path}`;
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  let html = baseHtml;
  html = replaceTag(html, /<title>.*?<\/title>/s, `<title>${escape(cfg.metaTitle)}</title>`);
  html = replaceTag(html, /<meta name="description" content=".*?" \/>/, `<meta name="description" content="${escape(cfg.description)}" />`);
  html = replaceTag(html, /<link rel="canonical" href=".*?" \/>/, `<link rel="canonical" href="${escape(canonicalUrl)}" />`);
  html = replaceTag(html, /<meta property="og:url" content=".*?" \/>/, `<meta property="og:url" content="${escape(canonicalUrl)}" />`);
  html = replaceTag(html, /<meta property="og:title" content=".*?" \/>/, `<meta property="og:title" content="${escape(cfg.ogTitle)}" />`);
  html = replaceTag(html, /<meta property="og:description" content=".*?" \/>/, `<meta property="og:description" content="${escape(cfg.ogDescription)}" />`);
  html = replaceTag(html, /<meta name="twitter:title" content=".*?" \/>/, `<meta name="twitter:title" content="${escape(cfg.ogTitle)}" />`);
  html = replaceTag(html, /<meta name="twitter:description" content=".*?" \/>/, `<meta name="twitter:description" content="${escape(cfg.ogDescription)}" />`);
  return html;
}

function main() {
  const indexPath = join(DIST_DIR, 'index.html');
  let baseHtml = readFileSync(indexPath, 'utf-8');

  // Synchronize JSON-LD pricing from src/lib/pricing.ts into dist/index.html
  baseHtml = syncPricingJsonLd(baseHtml);
  writeFileSync(indexPath, baseHtml, 'utf-8');
  console.log(`  seo: synchronized live pricing (Rs. ${PREMIUM_PLANS.half_yearly.price} / Rs. ${PREMIUM_PLANS.yearly.price}) to dist/index.html`);

  const routes = (Object.keys(PUBLIC_PAGE_CONFIG) as PublicLandingPath[]).filter((p) => p !== '/');

  for (const path of routes) {
    const html = buildRouteHtml(baseHtml, path);
    const dir = join(DIST_DIR, path.slice(1)); // '/upsc-pyq' -> dist/upsc-pyq
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html, 'utf-8');
    console.log(`  seo: wrote dist${path}/index.html (${PUBLIC_PAGE_CONFIG[path].metaTitle})`);
  }

  console.log(`generate-seo-pages: ${routes.length} static SEO pages written.`);
}

main();
