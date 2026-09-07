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
 * `/` is skipped — dist/index.html already carries the correct default
 * metadata, and every other public route inherits it as their base.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../src/lib/seoRoutes';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const SITE_URL = 'https://parikshagpt.in';

function replaceTag(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) {
    throw new Error(`generate-seo-pages: expected tag not found in dist/index.html — pattern: ${pattern}`);
  }
  return html.replace(pattern, replacement);
}

function buildBreadcrumbSchema(path: PublicLandingPath): string {
  const items = PUBLIC_PAGE_CONFIG[path].breadcrumbItems;
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.item,
    })),
  };
  return `<script type="application/ld+json">\n${JSON.stringify(schema, null, 2)}\n</script>`;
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

  // Inject BreadcrumbList JSON-LD just before </head>
  const breadcrumbTag = buildBreadcrumbSchema(path);
  html = html.replace('</head>', `  ${breadcrumbTag}\n  </head>`);

  return html;
}

function main() {
  const indexPath = join(DIST_DIR, 'index.html');
  const baseHtml = readFileSync(indexPath, 'utf-8');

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

