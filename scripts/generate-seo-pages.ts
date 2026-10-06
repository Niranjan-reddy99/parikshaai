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
 * bakes each public marketing route's real metadata AND pre-rendered semantic
 * body content into its own static `dist/<route>/index.html`, copied from the
 * built SPA shell so the same JS bundle still boots and mounts normally once
 * a user's browser loads it.
 *
 * Pre-rendered content gives crawlers:
 * - Exactly one canonical <h1>
 * - Direct-answer summary paragraph right under the H1
 * - Structured exam pattern / pricing / directory tables
 * - Syllabus overviews
 * - 5 to 8 real, factual FAQs
 *
 * Also reads live pricing from `src/lib/pricing.ts` and synchronizes
 * JSON-LD schema across all static HTML files so pricing never drifts.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../src/lib/seoRoutes';
import { SEO_PAGE_CONTENT } from '../src/lib/seoContent';
import { PREMIUM_PLANS } from '../src/lib/pricing';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const SITE_URL = 'https://parikshagpt.in';

const PRERENDER_CSS = `
    <style id="prerender-styles">
      .prerender-page {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Helvetica Neue", Arial, sans-serif;
        color: #10243e;
        background-color: #ffffff;
        line-height: 1.6;
        max-width: 1080px;
        margin: 0 auto;
        padding: 24px 20px 60px;
      }
      .prerender-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 16px;
        padding-bottom: 20px;
        border-bottom: 1px solid #e2e8f0;
        margin-bottom: 32px;
      }
      .prerender-logo {
        font-size: 22px;
        font-weight: 800;
        color: #10243e;
        text-decoration: none;
        letter-spacing: -0.02em;
      }
      .prerender-logo span { color: #0f9f8c; }
      .prerender-nav {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
        align-items: center;
      }
      .prerender-nav a {
        color: #475569;
        text-decoration: none;
        font-size: 14px;
        font-weight: 500;
      }
      .prerender-nav a:hover { color: #0f9f8c; }
      .prerender-hero {
        margin-bottom: 36px;
      }
      .prerender-badge {
        display: inline-block;
        padding: 4px 12px;
        background: rgba(15, 159, 140, 0.1);
        color: #0f9f8c;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 600;
        margin-bottom: 14px;
      }
      .prerender-h1 {
        font-size: clamp(26px, 4vw, 36px);
        line-height: 1.25;
        font-weight: 800;
        color: #0f172a;
        margin: 0 0 16px 0;
        letter-spacing: -0.02em;
      }
      .prerender-lead {
        font-size: 17px;
        line-height: 1.65;
        color: #334155;
        margin-bottom: 24px;
        max-width: 880px;
      }
      .prerender-cta-row {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        margin-bottom: 28px;
      }
      .prerender-btn-primary {
        display: inline-block;
        background: #0f9f8c;
        color: #ffffff !important;
        padding: 11px 22px;
        border-radius: 8px;
        font-weight: 600;
        text-decoration: none;
        font-size: 15px;
      }
      .prerender-btn-secondary {
        display: inline-block;
        background: #f1f5f9;
        color: #1e293b !important;
        padding: 11px 22px;
        border-radius: 8px;
        font-weight: 600;
        text-decoration: none;
        font-size: 15px;
      }
      .prerender-highlights {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 16px;
        margin: 28px 0 36px;
        padding: 20px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
      }
      .prerender-highlight-item {
        font-size: 14px;
      }
      .prerender-highlight-item strong {
        display: block;
        color: #0f172a;
        font-size: 15px;
        margin-bottom: 4px;
      }
      .prerender-highlight-item span {
        color: #475569;
        font-size: 13.5px;
        line-height: 1.5;
      }
      .prerender-section {
        margin: 40px 0;
      }
      .prerender-section h2 {
        font-size: 22px;
        font-weight: 750;
        color: #0f172a;
        margin-bottom: 18px;
        letter-spacing: -0.01em;
      }
      .prerender-table-wrap {
        overflow-x: auto;
        margin-bottom: 20px;
        border: 1px solid #e2e8f0;
        border-radius: 10px;
      }
      .prerender-table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
        font-size: 14px;
      }
      .prerender-table th {
        background: #f8fafc;
        color: #0f172a;
        padding: 12px 14px;
        font-weight: 700;
        border-bottom: 1px solid #e2e8f0;
      }
      .prerender-table td {
        padding: 12px 14px;
        border-bottom: 1px solid #f1f5f9;
        color: #334155;
        vertical-align: top;
      }
      .prerender-table tr:last-child td {
        border-bottom: none;
      }
      .prerender-syllabus-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
        gap: 18px;
      }
      .prerender-syllabus-card {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 18px;
        background: #ffffff;
      }
      .prerender-syllabus-card h3 {
        font-size: 16px;
        font-weight: 700;
        color: #0f172a;
        margin: 0 0 10px;
      }
      .prerender-syllabus-card ul {
        margin: 0;
        padding-left: 18px;
        color: #475569;
        font-size: 13.5px;
      }
      .prerender-syllabus-card li {
        margin-bottom: 6px;
      }
      .prerender-features-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        gap: 16px;
      }
      .prerender-feature-card {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 18px;
        background: #f8fafc;
      }
      .prerender-feature-card h3 {
        font-size: 15.5px;
        font-weight: 700;
        color: #0f172a;
        margin: 0 0 6px;
      }
      .prerender-feature-card p {
        margin: 0;
        color: #475569;
        font-size: 13.5px;
        line-height: 1.55;
      }
      .prerender-faq-list {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }
      .prerender-faq-item {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 16px 20px;
        background: #ffffff;
      }
      .prerender-faq-item h3 {
        font-size: 15.5px;
        font-weight: 700;
        color: #0f172a;
        margin: 0 0 8px;
      }
      .prerender-faq-item p {
        margin: 0;
        font-size: 14px;
        color: #475569;
        line-height: 1.6;
      }
      .prerender-footer {
        margin-top: 50px;
        padding-top: 24px;
        border-top: 1px solid #e2e8f0;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: center;
        gap: 16px;
        font-size: 13px;
        color: #64748b;
      }
      .prerender-footer-links {
        display: flex;
        flex-wrap: wrap;
        gap: 16px;
      }
      .prerender-footer-links a {
        color: #64748b;
        text-decoration: none;
      }
      .prerender-footer-links a:hover { color: #0f9f8c; }
    </style>
`;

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

function renderPrerenderBody(path: PublicLandingPath): string {
  const content = SEO_PAGE_CONTENT[path];
  if (!content) return '';

  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const highlightHtml = content.highlights
    .map(
      (h) => `
        <div class="prerender-highlight-item">
          <strong>${escape(h.title)}</strong>
          <span>${escape(h.desc)}</span>
        </div>`
    )
    .join('');

  const tableHeadersHtml = content.tableHeaders
    .map((th) => `<th>${escape(th)}</th>`)
    .join('');

  const tableRowsHtml = content.tableRows
    .map(
      (row) => `
        <tr>
          ${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}
        </tr>`
    )
    .join('');

  const syllabusSectionsHtml = content.syllabusSections
    .map(
      (sec) => `
        <div class="prerender-syllabus-card">
          <h3>${escape(sec.title)}</h3>
          <ul>
            ${sec.items.map((item) => `<li>${escape(item)}</li>`).join('')}
          </ul>
        </div>`
    )
    .join('');

  const featuresHtml = content.features
    .map(
      (f) => `
        <div class="prerender-feature-card">
          <h3>${escape(f.title)}</h3>
          <p>${escape(f.desc)}</p>
        </div>`
    )
    .join('');

  const faqsHtml = content.faqs
    .map(
      (faq) => `
        <div class="prerender-faq-item">
          <h3>${escape(faq.q)}</h3>
          <p>${escape(faq.a)}</p>
        </div>`
    )
    .join('');

  return `
    <div class="prerender-page">
      <header class="prerender-header">
        <a href="/" class="prerender-logo">Pariksha<span>GPT</span></a>
        <nav class="prerender-nav" aria-label="Main Navigation">
          <a href="/upsc-pyq">UPSC PYQ</a>
          <a href="/appsc-pyq">APPSC PYQ</a>
          <a href="/tspsc-pyq">TSPSC PYQ</a>
          <a href="/police-si-pyq">Police SI</a>
          <a href="/exams">All Exams</a>
          <a href="/pricing">Pricing</a>
          <a href="/study-material">Study Notes</a>
          <a href="/contact">Support</a>
        </nav>
      </header>

      <main class="prerender-main">
        <section class="prerender-hero">
          <div class="prerender-badge">${escape(content.badge)}</div>
          <h1 class="prerender-h1">${escape(content.h1)}</h1>
          <p class="prerender-lead">${escape(content.directAnswer)}</p>

          <div class="prerender-cta-row">
            <a href="${escape(content.ctaPrimaryHref)}" class="prerender-btn-primary">${escape(content.ctaPrimaryText)}</a>
            <a href="${escape(content.ctaSecondaryHref)}" class="prerender-btn-secondary">${escape(content.ctaSecondaryText)}</a>
          </div>

          <div class="prerender-highlights">
            ${highlightHtml}
          </div>
        </section>

        <section class="prerender-section prerender-table-section">
          <h2>${escape(content.tableTitle)}</h2>
          <div class="prerender-table-wrap">
            <table class="prerender-table">
              <thead>
                <tr>${tableHeadersHtml}</tr>
              </thead>
              <tbody>
                ${tableRowsHtml}
              </tbody>
            </table>
          </div>
        </section>

        <section class="prerender-section prerender-syllabus-section">
          <h2>${escape(content.syllabusTitle)}</h2>
          <div class="prerender-syllabus-grid">
            ${syllabusSectionsHtml}
          </div>
        </section>

        <section class="prerender-section prerender-features-section">
          <h2>${escape(content.featuresTitle)}</h2>
          <div class="prerender-features-grid">
            ${featuresHtml}
          </div>
        </section>

        <section class="prerender-section prerender-faq-section">
          <h2>Frequently Asked Questions</h2>
          <div class="prerender-faq-list">
            ${faqsHtml}
          </div>
        </section>
      </main>

      <footer class="prerender-footer">
        <div>&copy; 2026 ParikshaGPT. All rights reserved. Sourced from official commission exam papers.</div>
        <div class="prerender-footer-links">
          <a href="/exams">Exams</a>
          <a href="/pricing">Pricing</a>
          <a href="/study-material">Study Material</a>
          <a href="/contact">Contact</a>
          <a href="/legal">Privacy &amp; Terms</a>
        </div>
      </footer>
    </div>
  `;
}

function injectPrerenderIntoHtml(html: string, path: PublicLandingPath): string {
  // 1. Inject prerender CSS before </head> if not already present
  if (!html.includes('id="prerender-styles"')) {
    html = html.replace('</head>', `${PRERENDER_CSS}\n  </head>`);
  }

  // 2. Replace root element body with prerendered semantic body
  const bodyHtml = renderPrerenderBody(path);
  const rootPattern = /(<div id="root"[^>]*>)[\s\S]*?(<\/div>\s*(?:<!--[\s\S]*?-->\s*)?<noscript>)/;
  if (!rootPattern.test(html)) {
    throw new Error(`generate-seo-pages: could not find root element and noscript tag in HTML for ${path}`);
  }
  html = html.replace(rootPattern, `$1\n${bodyHtml}\n    $2`);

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

  html = injectPrerenderIntoHtml(html, path);
  return html;
}

function main() {
  const indexPath = join(DIST_DIR, 'index.html');
  let baseHtml = readFileSync(indexPath, 'utf-8');

  // Synchronize JSON-LD pricing from src/lib/pricing.ts into dist/index.html
  baseHtml = syncPricingJsonLd(baseHtml);

  // Pre-render home page into dist/index.html
  const homeHtml = injectPrerenderIntoHtml(baseHtml, '/');
  writeFileSync(indexPath, homeHtml, 'utf-8');
  console.log(`  seo: pre-rendered dist/index.html (/) with semantic body, table, syllabus & FAQs`);

  const routes = (Object.keys(PUBLIC_PAGE_CONFIG) as PublicLandingPath[]).filter((p) => p !== '/');

  for (const path of routes) {
    const html = buildRouteHtml(baseHtml, path);
    const dir = join(DIST_DIR, path.slice(1)); // '/upsc-pyq' -> dist/upsc-pyq
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html, 'utf-8');
    console.log(`  seo: wrote dist${path}/index.html (${PUBLIC_PAGE_CONFIG[path].metaTitle}) with pre-rendered body`);
  }

  console.log(`generate-seo-pages: ${routes.length + 1} static SEO pages written with pre-rendered body content.`);
}

main();
