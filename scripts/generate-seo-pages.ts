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
 * JS bundle still boots and mounts normally once a user's browser loads it.
 *
 * All public routes, including the root, receive readable HTML and shared
 * structured data. Browsers show the branded boot shell until React mounts;
 * readable HTML stays available without JavaScript or after startup failure.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from '../src/lib/seoRoutes';
import { publicSchema, publicStaticContent, publicLlmsContent } from '../src/lib/publicContent';

const DIST_DIR = join(import.meta.dirname, '..', 'dist');
const SITE_URL = 'https://parikshagpt.in';

function replaceTag(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) {
    throw new Error(`generate-seo-pages: expected tag not found in dist/index.html — pattern: ${pattern}`);
  }
  return html.replace(pattern, replacement);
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

  html = replaceTag(html, /<!-- public-schema -->/, `<script id="public-schema" type="application/ld+json">${JSON.stringify(publicSchema(path)).replace(/</g, '\\u003c')}</script>`);
  const bootShell = baseHtml.match(/<div id="root" translate="no">([\s\S]*?)<\/div>\s*<!-- public-shell:end -->/)?.[1];
  if (!bootShell) throw new Error('generate-seo-pages: initial loading shell not found');
  html = replaceTag(html, /<!-- public-shell:start -->[\s\S]*?<!-- public-shell:end -->/, `<div id="root" class="public-startup-root" translate="no">${bootShell}${publicStaticContent(path)}</div>`);
  // Set the startup marker synchronously in <head>, before the first paint.
  // If JavaScript is disabled this never runs, so readable HTML remains visible.
  const startupScript = `<script id="public-startup-script">(function(){
    var html=document.documentElement;
    html.classList.add('public-booting');
    try { var theme=localStorage.getItem('app-theme')||localStorage.getItem('lp-theme'); if(theme==='light'||theme==='dark')html.setAttribute('data-theme',theme); } catch(error) {}
    var observer;
    function finish(){ html.classList.remove('public-booting'); clearTimeout(timeout); if(observer)observer.disconnect(); }
    var timeout=setTimeout(finish,12000);
    function watch(){
      var root=document.getElementById('root');
      if(!root||!root.querySelector('.seo-static')){finish();return;}
      observer=new MutationObserver(function(){if(!root.querySelector('.seo-static'))finish();});
      observer.observe(root,{childList:true});
    }
    document.addEventListener('DOMContentLoaded',watch,{once:true});
  })();</script>`;
  const startupStyles = `<style id="public-startup-styles">
    #root.public-startup-root:has(.seo-static) .initial-loader-wrapper{display:none}
    #root.public-startup-root .initial-loader-card{max-width:100%;box-sizing:border-box}
    html.public-booting #root.public-startup-root .initial-loader-wrapper{display:grid}
    html.public-booting #root.public-startup-root .seo-static{display:none}
    html[data-theme="dark"] #root.public-startup-root .initial-loader-wrapper{background:#020617;color:#f8fafc}
    html[data-theme="dark"] #root.public-startup-root .initial-loader-card{background:#0f172a;border-color:rgba(255,255,255,.12)}
    html[data-theme="dark"] #root.public-startup-root .initial-text{color:#f8fafc}
    html[data-theme="dark"] #root.public-startup-root .initial-subtext{color:#94a3b8}
    @media(prefers-reduced-motion:reduce){#root.public-startup-root .initial-loader-mark span{animation:none}}
  </style>`;
  html = html.replace('</head>', startupStyles + startupScript + '</head>');
  if (process.env.PUBLIC_PREVIEW_BUILD === 'true') {
    html = replaceTag(html, /<meta name="robots" content=".*?" \/>/, '<meta name="robots" content="noindex, nofollow" />');
  }

  html = html.replace('</head>', `<style>.seo-static{max-width:1000px;margin:auto;padding:24px;font-family:Manrope,system-ui,sans-serif;color:#111827;background:#fff}.seo-static nav{display:flex;gap:16px;flex-wrap:wrap;margin:16px 0}.seo-static main h1{font-size:clamp(28px,5vw,46px);line-height:1.2}.seo-static section{margin:32px 0}.seo-static p,.seo-static li{line-height:1.8}.seo-static details{padding:12px 0;border-bottom:1px solid #e5e7eb}.seo-static a{color:#099d91}.seo-static summary{cursor:pointer}.seo-static *{overflow-wrap:break-word}</style></head>`);
  return html;
}

function main() {
  const indexPath = join(DIST_DIR, 'index.html');
  const baseHtml = readFileSync(indexPath, 'utf-8');

  const routes = Object.keys(PUBLIC_PAGE_CONFIG) as PublicLandingPath[];

  for (const path of routes) {
    const html = buildRouteHtml(baseHtml, path);
    const dir = join(DIST_DIR, path.slice(1)); // '/upsc-pyq' -> dist/upsc-pyq
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'index.html'), html, 'utf-8');
    console.log(`  seo: wrote dist${path === '/' ? '' : path}/index.html (${PUBLIC_PAGE_CONFIG[path].metaTitle})`);
  }

  writeFileSync(join(DIST_DIR, 'llms.txt'), publicLlmsContent(), 'utf-8');
  if (process.env.PUBLIC_PREVIEW_BUILD === 'true') {
    writeFileSync(join(DIST_DIR, 'robots.txt'), 'User-agent: *\nDisallow: /\n', 'utf-8');
  }
  console.log(`generate-seo-pages: ${routes.length} static SEO pages written.`);
}

main();

