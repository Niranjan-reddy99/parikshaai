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
 * STEP 2 & 3 Enhancements:
 * - Exactly one canonical <h1> per page (no duplicate noscript H1)
 * - Direct-answer summary paragraph right under the H1
 * - Structured exam pattern / pricing / directory tables
 * - Syllabus overviews
 * - 5 to 8 real, factual FAQs per page
 * - Internal cross-links between exam pages with keyword-rich anchor text
 * - Dynamic route-specific JSON-LD (FAQPage, Course, Product, ContactPage, BreadcrumbList)
 * - Dynamic XML sitemap generation with git commit lastmod, priority, changefreq
 * - Syncs robots.txt, llms.txt, and llms-full.txt into dist/
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../src/lib/seoRoutes';
import { SEO_PAGE_CONTENT, type SeoPageContent } from '../src/lib/seoContent';
import { PREMIUM_PLANS } from '../src/lib/pricing';
import {
  POLICE_CONSTABLE_PAPERS, POLICE_SI_PAPER_COUNT, POLICE_SI_PAPER_GROUPS, POLICE_SI_TELUGU_LINE, POLICE_SI_TOPICS,
  paperHref, type PolicePaper,
} from '../src/lib/policeSiPapers';
import { FOOTER_HUBS } from '../src/lib/footerHubs';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const PUBLIC_DIR = join(import.meta.dirname, '..', 'public');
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
      .prerender-related-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        gap: 16px;
      }
      .prerender-related-card {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        padding: 16px;
        background: #f8fafc;
        text-decoration: none;
        display: block;
        transition: border-color 0.15s ease;
      }
      .prerender-related-card:hover {
        border-color: #0f9f8c;
      }
      .prerender-related-card h3 {
        font-size: 15px;
        font-weight: 700;
        color: #0f172a;
        margin: 0 0 6px 0;
      }
      .prerender-related-card p {
        margin: 0;
        color: #475569;
        font-size: 13px;
        line-height: 1.5;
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

function renderPoliceSiPapers(escape: (s: string) => string): string {
  const row = (p: PolicePaper) => `
            <tr>
              <td><a href="${escape(paperHref(p))}">${escape(p.label)}</a></td>
              <td>${p.questions}</td>
              <td>${p.officialKey ? 'Official final key' : 'Our key (unofficial)'}</td>
            </tr>`;
  const table = (papers: PolicePaper[]) => `
          <div class="prerender-table-wrap">
            <table class="prerender-table">
              <thead><tr><th>Paper</th><th>Questions</th><th>Answers</th></tr></thead>
              <tbody>${papers.map(row).join('')}</tbody>
            </table>
          </div>`;
  const groups = POLICE_SI_PAPER_GROUPS.map(g => `
          <h3>${escape(g.title)}</h3>
          <p>${escape(g.note)}</p>${table(g.papers)}`).join('');
  const topics = POLICE_SI_TOPICS.map(t => `<li>${escape(t.subject)}: ${t.questions} questions</li>`).join('');
  return `
        <section class="prerender-section" id="si-papers">
          <h2>TS SI &amp; AP SI Previous Papers: Full List</h2>
          <p lang="te">${escape(POLICE_SI_TELUGU_LINE)}</p>${groups}
          <h3>TS Constable papers</h3>${table(POLICE_CONSTABLE_PAPERS)}
        </section>

        <section class="prerender-section">
          <h2>Most-Asked Subjects in Police SI Papers</h2>
          <p>Questions per subject across the ${POLICE_SI_PAPER_COUNT} SI papers above.</p>
          <ul>${topics}</ul>
        </section>`;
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

  const relatedLinksHtml = content.relatedLinks
    .map(
      (rel) => `
        <a href="${escape(rel.href)}" class="prerender-related-card">
          <h3>${escape(rel.title)} &rarr;</h3>
          <p>${escape(rel.description)}</p>
        </a>`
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
          <a href="/papers">Solved Papers</a>
          <a href="/questions">Topic-wise MCQs</a>
          <a href="/pricing">Pricing</a>
          <a href="/study-material">Study Notes</a>
          <a href="/current-affairs">Current Affairs</a>
          <a href="/about">About</a>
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

        ${path === '/police-si-pyq' ? renderPoliceSiPapers(escape) : ''}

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

        <section class="prerender-section prerender-related-section">
          <h2>Related Examinations &amp; Practice Modules</h2>
          <div class="prerender-related-grid">
            ${relatedLinksHtml}
          </div>
        </section>
      </main>

      <footer class="prerender-footer">
        <div>&copy; 2026 ParikshaGPT. All rights reserved. Sourced from official commission exam papers.</div>
        <div class="prerender-footer-links">
          ${FOOTER_HUBS.map(h => `<a href="${escape(h.href)}">${escape(h.label)} previous papers</a>`).join('\n          ')}
          <a href="/exams">Exams</a>
          <a href="/papers">Solved papers</a>
          <a href="/questions">Topic-wise MCQs</a>
          <a href="/pricing">Pricing</a>
          <a href="/study-material">Study Material</a>
          <a href="/current-affairs">Current Affairs</a>
          <a href="/about">About Us</a>
          <a href="/contact">Contact</a>
          <a href="/legal">Privacy &amp; Terms</a>
        </div>
      </footer>
    </div>
  `;
}

function buildJsonLdForRoute(path: PublicLandingPath): string {
  const content = SEO_PAGE_CONTENT[path];
  const canonicalUrl = `${SITE_URL}${path === '/' ? '' : path}`;
  const p6 = PREMIUM_PLANS.half_yearly.price.replace(/[^\d]/g, '');
  const p6orig = PREMIUM_PLANS.half_yearly.originalPrice.replace(/[^\d]/g, '');
  const p12 = PREMIUM_PLANS.yearly.price.replace(/[^\d]/g, '');
  const p12orig = PREMIUM_PLANS.yearly.originalPrice.replace(/[^\d]/g, '');

  const orgNode = {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: 'ParikshaGPT',
    url: SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_URL}/icon.svg`,
      width: 512,
      height: 512,
    },
    description: 'AI-powered UPSC and State PSC previous year question practice platform for UPSC, APPSC, TSPSC, APSLPRB and TSLPRB',
  };

  const breadcrumbNode =
    path === '/'
      ? null
      : {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Home',
              item: SITE_URL,
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: content.h1,
              item: canonicalUrl,
            },
          ],
        };

  const faqNode = {
    '@type': 'FAQPage',
    mainEntity: content.faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.a,
      },
    })),
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const graph: any[] = [orgNode];
  if (breadcrumbNode) graph.push(breadcrumbNode);

  if (path === '/') {
    graph.push({
      '@type': 'WebSite',
      '@id': `${SITE_URL}/#website`,
      url: SITE_URL,
      name: 'ParikshaGPT',
      description: 'Practice UPSC & State PSC previous year questions with AI explanations. Covers UPSC Prelims, APPSC Group 1, TSPSC Group 1, APSLPRB, and TSLPRB.',
      publisher: { '@id': `${SITE_URL}/#organization` },
      inLanguage: 'en-IN',
    });
    graph.push({
      '@type': 'SoftwareApplication',
      '@id': `${SITE_URL}/#app`,
      name: 'ParikshaGPT',
      applicationCategory: 'EducationApplication',
      operatingSystem: 'Web, Android, iOS',
      url: SITE_URL,
      offers: [
        {
          '@type': 'Offer',
          name: 'Free Trial',
          price: '0',
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: '1 free verified paper per commission with up to 100 bookmarks.',
        },
        {
          '@type': 'Offer',
          name: '6 Months Plan',
          price: p6,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: `First 100 aspirants launch offer: 70% off original Rs.${p6orig} price.`,
        },
        {
          '@type': 'Offer',
          name: '12 Months Plan',
          price: p12,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: `First 100 aspirants launch offer: 70% off original Rs.${p12orig} price.`,
        },
      ],
      publisher: { '@id': `${SITE_URL}/#organization` },
    });
    graph.push(faqNode);
  } else if (path === '/pricing') {
    graph.push({
      '@type': 'Product',
      name: 'ParikshaGPT Premium Subscription',
      description: 'Full access to verified question papers across UPSC, APPSC, TSPSC, APSLPRB, and TSLPRB with AI explanations and timed mocks.',
      brand: { '@id': `${SITE_URL}/#organization` },
      offers: [
        {
          '@type': 'Offer',
          name: 'Free Trial Plan',
          price: '0',
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: '1 free paper per commission, zero payment card required.',
        },
        {
          '@type': 'Offer',
          name: '6 Months Plan',
          price: p6,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: `70% off launch discount: Rs.${p6} for 6 months (was Rs.${p6orig}).`,
        },
        {
          '@type': 'Offer',
          name: '12 Months Plan',
          price: p12,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
          description: `70% off launch discount: Rs.${p12} for 12 months (was Rs.${p12orig}).`,
        },
      ],
    });
    graph.push(faqNode);
  } else if (path === '/contact') {
    graph.push({
      '@type': 'ContactPage',
      name: content.h1,
      url: canonicalUrl,
      description: content.directAnswer,
      mainEntity: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: 'support@parikshagpt.in',
        availableLanguage: ['English', 'Telugu', 'Hindi'],
      },
    });
    graph.push(faqNode);
  } else if (path === '/exams') {
    graph.push({
      '@type': 'CollectionPage',
      name: content.h1,
      url: canonicalUrl,
      description: content.directAnswer,
      hasPart: [
        { '@type': 'Course', name: 'UPSC Civil Services Prelims PYQ Practice', url: `${SITE_URL}/upsc-pyq` },
        { '@type': 'Course', name: 'APPSC Group 1 & 2 PYQ Practice', url: `${SITE_URL}/appsc-pyq` },
        { '@type': 'Course', name: 'TSPSC Group 1 & 2 PYQ Practice', url: `${SITE_URL}/tspsc-pyq` },
        { '@type': 'Course', name: 'Police Sub-Inspector SI PYQ Practice', url: `${SITE_URL}/police-si-pyq` },
      ],
    });
    graph.push(faqNode);
  } else if (path === '/study-material') {
    graph.push({
      '@type': ['CollectionPage', 'LearningResource'],
      name: content.h1,
      url: canonicalUrl,
      description: content.directAnswer,
      learningResourceType: 'Revision Handbooks',
      educationalLevel: 'Competitive Examination',
      isAccessibleForFree: true,
      hasPart: [
        { '@type': 'LearningResource', name: 'Biology Master Revision Notes', educationalLevel: 'All Exams' },
        { '@type': 'LearningResource', name: 'Physics Master Revision Notes', educationalLevel: 'All Exams' },
        { '@type': 'LearningResource', name: 'Chemistry Master Revision Notes', educationalLevel: 'All Exams' },
        { '@type': 'LearningResource', name: 'PIB Current Affairs September Notes', educationalLevel: 'All Exams' },
      ],
    });
    graph.push(faqNode);
  } else if (path === '/about') {
    graph.push({
      '@type': 'AboutPage',
      name: content.h1,
      url: canonicalUrl,
      description: content.directAnswer,
      mainEntity: {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
      },
    });
    graph.push(faqNode);
  } else if (path === '/upsc-pyq' || path === '/appsc-pyq' || path === '/tspsc-pyq' || path === '/police-si-pyq') {
    graph.push({
      '@type': ['Course', 'LearningResource'],
      name: content.h1,
      description: content.directAnswer,
      url: canonicalUrl,
      provider: { '@id': `${SITE_URL}/#organization` },
      educationalLevel: 'Competitive Examination Preparation',
      isAccessibleForFree: true,
      hasCourseInstance: {
        '@type': 'CourseInstance',
        courseMode: 'Online',
        courseWorkload: 'PT120M',
      },
      offers: [
        {
          '@type': 'Offer',
          name: 'Free Sample Paper',
          price: '0',
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
        },
        {
          '@type': 'Offer',
          name: '6 Months Premium Access',
          price: p6,
          priceCurrency: 'INR',
          availability: 'https://schema.org/InStock',
        },
      ],
    });
    if (path === '/police-si-pyq') {
      const papers = POLICE_SI_PAPER_GROUPS.flatMap(g => g.papers);
      graph.push({
        '@type': 'ItemList',
        name: 'TS SI and AP SI previous year question papers',
        numberOfItems: papers.length,
        itemListElement: papers.map((p, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: p.label,
          url: `${SITE_URL}${paperHref(p)}`,
        })),
      });
    }
    graph.push(faqNode);
  } else {
    graph.push({
      '@type': 'WebPage',
      name: content.h1,
      url: canonicalUrl,
      description: content.directAnswer,
    });
    graph.push(faqNode);
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': graph,
  };

  return `    <script type="application/ld+json">\n${JSON.stringify(jsonLd, null, 2)}\n    </script>`;
}

// Browsers that run JavaScript get the `seo-boot` class before the body is parsed,
// so they show the branded loader instead of flashing the plain semantic page
// while the app bundle downloads. Crawlers and no-JS browsers still get the full
// semantic page.
//
// If the app does not start, the most common cause is an old copy of this HTML
// (a restored or long-open tab) pointing at bundle files that a newer deploy has
// replaced. So when a bundle file fails to load, or the app has not replaced
// #root after 8 seconds, the page reloads itself once to fetch the current HTML.
// Only if that reload also fails is the `seo-boot` class removed, so the plain
// page text becomes visible instead of an endless loader.
const BOOT_HEAD = `
    <style id="seo-boot-styles">
      .seo-boot-loader { display: none; }
      html.seo-boot .seo-boot-loader { display: block; }
      html.seo-boot .prerender-page { display: none; }
    </style>
    <script id="seo-boot-script">
      (function () {
        var root = document.documentElement;
        var KEY = 'pariksha_boot_retry';
        var done = false;
        root.classList.add('seo-boot');
        function notStarted() {
          var app = document.getElementById('root');
          return !!(app && app.querySelector('.prerender-page'));
        }
        function recover() {
          if (done || !notStarted()) return;
          done = true;
          try {
            if (sessionStorage.getItem(KEY) !== location.href) {
              sessionStorage.setItem(KEY, location.href);
              location.reload();
              return;
            }
          } catch (e) { /* storage blocked: show the page text instead */ }
          root.classList.remove('seo-boot');
        }
        window.addEventListener('error', function (event) {
          var el = event.target;
          if (!el || (el.tagName !== 'SCRIPT' && el.tagName !== 'LINK')) return;
          var url = el.src || el.href || '';
          if (url.indexOf('/assets/') !== -1) recover();
        }, true);
        window.setTimeout(recover, 8000);
      })();
    </script>`;

function injectPrerenderIntoHtml(html: string, path: PublicLandingPath): string {
  // 1. Inject prerender CSS and the boot switch before </head> if not already present
  if (!html.includes('id="prerender-styles"')) {
    // The boot switch goes first in <head> so its error listener is in place
    // before the bundle's <script>/<link> tags start loading.
    html = html.replace(/<head>/, `<head>${BOOT_HEAD}`);
    html = html.replace('</head>', `${PRERENDER_CSS}\n  </head>`);
  }

  // 2. Replace root element body with the original boot loader (shown to JS browsers)
  //    plus the prerendered semantic body (shown to crawlers and no-JS browsers)
  const bodyHtml = renderPrerenderBody(path);
  const rootPattern = /(<div id="root"[^>]*>)([\s\S]*?)(<\/div>\s*(?:<!--[\s\S]*?-->\s*)?<noscript>)/;
  const rootMatch = html.match(rootPattern);
  if (!rootMatch) {
    throw new Error(`generate-seo-pages: could not find root element and noscript tag in HTML for ${path}`);
  }
  if (!rootMatch[2].includes('initial-loader-wrapper')) {
    throw new Error(`generate-seo-pages: boot loader markup missing from #root in HTML for ${path}`);
  }
  html = html.replace(
    rootPattern,
    (_m, open: string, loader: string, close: string) =>
      `${open}\n    <div class="seo-boot-loader">${loader}</div>\n${bodyHtml}\n    ${close}`,
  );

  // 3. Inject route-specific JSON-LD schema
  const routeJsonLd = buildJsonLdForRoute(path);
  const jsonLdPattern = /<script type="application\/ld\+json">[\s\S]*?<\/script>/;
  if (jsonLdPattern.test(html)) {
    html = html.replace(jsonLdPattern, routeJsonLd.trim());
  } else {
    html = html.replace('</head>', `${routeJsonLd}\n  </head>`);
  }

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

function generateSitemapXml(): void {
  let lastmod = new Date().toISOString().slice(0, 10);
  try {
    const gitDate = execSync('git log -1 --format=%cs', { encoding: 'utf-8' }).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(gitDate)) {
      lastmod = gitDate;
    }
  } catch {
    // fallback to current date
  }

  const routeMeta: Record<PublicLandingPath, { changefreq: string; priority: string }> = {
    '/': { changefreq: 'weekly', priority: '1.0' },
    '/upsc-pyq': { changefreq: 'weekly', priority: '0.9' },
    '/appsc-pyq': { changefreq: 'weekly', priority: '0.85' },
    '/tspsc-pyq': { changefreq: 'weekly', priority: '0.85' },
    '/police-si-pyq': { changefreq: 'weekly', priority: '0.8' },
    '/exams': { changefreq: 'weekly', priority: '0.8' },
    '/pricing': { changefreq: 'weekly', priority: '0.8' },
    '/study-material': { changefreq: 'weekly', priority: '0.8' },
    '/contact': { changefreq: 'monthly', priority: '0.5' },
    '/about': { changefreq: 'monthly', priority: '0.7' },
    '/legal': { changefreq: 'monthly', priority: '0.4' },
  };

  const routes = Object.keys(routeMeta) as PublicLandingPath[];

  const urlEntries = routes
    .map((r) => {
      const loc = `${SITE_URL}${r === '/' ? '/' : r}`;
      const { changefreq, priority } = routeMeta[r];
      return `  <url>
    <loc>${loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
    <xhtml:link rel="alternate" hreflang="en-IN" href="${loc}"/>
  </url>`;
    })
    .join('\n');

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries}
</urlset>
`;

  const publicSitemapPath = join(PUBLIC_DIR, 'sitemap.xml');
  const distSitemapPath = join(DIST_DIR, 'sitemap.xml');
  writeFileSync(publicSitemapPath, sitemapXml, 'utf-8');
  writeFileSync(distSitemapPath, sitemapXml, 'utf-8');
  console.log(`  sitemap: generated sitemap.xml with ${routes.length} URLs (lastmod: ${lastmod}) in public/ and dist/`);
}

function syncPublicFilesToDist(): void {
  const filesToSync = ['robots.txt', 'llms.txt', 'llms-full.txt'];
  for (const file of filesToSync) {
    const src = join(PUBLIC_DIR, file);
    const dest = join(DIST_DIR, file);
    if (existsSync(src)) {
      copyFileSync(src, dest);
      console.log(`  sync: copied ${file} to dist/${file}`);
    }
  }
}

function main() {
  const indexPath = join(DIST_DIR, 'index.html');
  const baseHtml = readFileSync(indexPath, 'utf-8');

  // 1. Pre-render home page into dist/index.html with route-specific JSON-LD and semantic body
  const homeHtml = injectPrerenderIntoHtml(baseHtml, '/');
  writeFileSync(indexPath, homeHtml, 'utf-8');
  console.log(`  seo: pre-rendered dist/index.html (/) with semantic body, table, syllabus, cross-links & JSON-LD`);

  // 2. Generate sub-routes
  const routes = (Object.keys(PUBLIC_PAGE_CONFIG) as PublicLandingPath[]).filter((p) => p !== '/');

  for (const path of routes) {
    const html = buildRouteHtml(baseHtml, path);
    const dir = join(DIST_DIR, path.slice(1)); // '/upsc-pyq' -> dist/upsc-pyq
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html, 'utf-8');
    console.log(`  seo: wrote dist${path}/index.html (${PUBLIC_PAGE_CONFIG[path].metaTitle}) with pre-rendered body & tailored JSON-LD`);
  }

  // 3. Generate dynamic XML sitemap
  generateSitemapXml();

  // 4. Sync robots.txt, llms.txt, and llms-full.txt to dist/
  syncPublicFilesToDist();

  console.log(`generate-seo-pages: ${routes.length + 1} static SEO pages written with full Step 2 & 3 enhancements.`);
}

main();
