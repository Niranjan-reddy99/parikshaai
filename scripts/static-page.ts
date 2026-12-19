/**
 * The frame shared by the plain static pages the build writes for Google
 * (generate-paper-pages.ts, generate-ca-pages.ts): head tags, top bar, footer
 * and a small stylesheet. These pages do not load the app bundle.
 */

export const SITE_URL = 'https://parikshagpt.in';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const PAGE_CSS = `
:root{--teal:#0f9f8c;--teal-deep:#0b7d6e;--teal-soft:#e6f7f4;--ink:#10243e;--ink-2:#43536a;--ink-3:#6b7a90;--line:#e2e8f0;--page:#f6f8fb;--card:#fff;--amber:#b45309;--amber-soft:#fff7e6;--violet:#7c3aed}
@media (prefers-color-scheme:dark){:root{--teal:#2dd4bf;--teal-deep:#5eead4;--teal-soft:#0f2f2c;--ink:#e8eef6;--ink-2:#c3cede;--ink-3:#8b9bb3;--line:#26344a;--page:#0b1220;--card:#121c2e;--amber:#fbbf24;--amber-soft:#2a210d}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--page);color:var(--ink);font:16px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
a{color:var(--teal-deep)}
.wrap{max-width:960px;margin:0 auto;padding:0 16px}
.top{background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:5}
.top .wrap{display:flex;align-items:center;justify-content:space-between;gap:12px;height:60px}
.logo{font-weight:900;font-size:20px;color:var(--ink);text-decoration:none;letter-spacing:-.02em}
.logo span{color:var(--teal)}
.top nav{display:flex;align-items:center;gap:18px;font-size:14px;font-weight:600}
.top nav a{color:var(--ink-2);text-decoration:none}
.top nav a.btn{color:#fff}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 18px;border-radius:12px;background:var(--teal);color:#fff;font-weight:800;text-decoration:none;border:0}
.btn-ghost{background:transparent;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line)}
@media (max-width:640px){.top nav a:not(.btn){display:none}.top .btn{min-height:38px;padding:8px 14px}}
.crumbs{font-size:13px;color:var(--ink-3);margin:20px 0 8px}
.crumbs a{color:var(--ink-3);text-decoration:none}
.crumbs a:hover{text-decoration:underline}
h1{font-size:clamp(26px,5vw,38px);line-height:1.15;letter-spacing:-.02em;margin:6px 0 12px}
h2{font-size:22px;letter-spacing:-.01em;margin:0 0 6px}
.lead{font-size:17px;color:var(--ink-2);margin:0 0 20px}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0 0 22px}
@media (max-width:640px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
.tile{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px}
.tile b{display:block;font-size:22px;line-height:1.2}
.tile small{color:var(--ink-3);font-size:13px}
.card{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:20px;margin:0 0 18px}
.card > p.sub{margin:0 0 14px;color:var(--ink-3);font-size:14px}
.bars{display:grid;gap:10px;margin:0;padding:0;list-style:none}
.bars li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;font-size:15px}
.bars li span{font-weight:700}
.bars li em{font-style:normal;color:var(--ink-3);font-size:14px}
.bars li i{grid-column:1/-1;height:8px;border-radius:99px;background:color-mix(in srgb,var(--ink-3) 16%,transparent);overflow:hidden}
.bars li i u{display:block;height:100%;border-radius:99px;background:var(--teal)}
table{width:100%;border-collapse:collapse;font-size:15px}
td,th{padding:9px 6px;border-bottom:1px solid var(--line);text-align:left}
th{font-size:13px;color:var(--ink-3);font-weight:700}
td.n{text-align:right;font-weight:800;white-space:nowrap}
td small{display:block;color:var(--ink-3);font-size:12.5px}
.q{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px;margin:0 0 14px}
.q-head{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px;font-size:12.5px;font-weight:700}
.q-head span{padding:3px 9px;border-radius:99px;background:var(--page);color:var(--ink-2);border:1px solid var(--line)}
.q-head span.no{background:var(--ink);color:var(--card);border-color:var(--ink)}
.q-text{white-space:pre-line;font-weight:650;margin:0 0 12px}
.opts{list-style:none;margin:0 0 12px;padding:0;display:grid;gap:8px}
.opts li{display:flex;gap:10px;align-items:flex-start;padding:9px 12px;border:1.5px solid var(--line);border-radius:12px}
.opts li b{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--page);font-size:12px}
details{border-radius:12px;background:var(--teal-soft);padding:0}
summary{cursor:pointer;padding:11px 14px;font-weight:800;color:var(--teal-deep);list-style:none}
summary::-webkit-details-marker{display:none}
summary::before{content:"▸ ";}
details[open] summary::before{content:"▾ ";}
.ans{padding:0 14px 12px}
.ans p{margin:6px 0}
.ans .key{font-weight:800}
.note{font-size:13px;color:var(--amber);background:var(--amber-soft);border-radius:8px;padding:6px 10px;display:inline-block;margin:4px 0}
.cta{background:linear-gradient(135deg,var(--teal),#0891b2);color:#fff;border-radius:22px;padding:24px;margin:8px 0 22px}
.cta h2{color:#fff}
.cta p{margin:0 0 16px;opacity:.92}
.cta .btn{background:#fff;color:#0b7d6e}
.cta .btn-ghost{background:transparent;color:#fff;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.6)}
.cta-row{display:flex;flex-wrap:wrap;gap:10px}
.links{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px;list-style:none;padding:0;margin:0}
.links a{display:block;padding:11px 13px;border:1px solid var(--line);border-radius:12px;background:var(--card);text-decoration:none;color:var(--ink);font-weight:650;font-size:14.5px}
.links a small{display:block;color:var(--ink-3);font-weight:500;font-size:12.5px}
.faq h3{font-size:16px;margin:14px 0 4px}
.faq p{margin:0;color:var(--ink-2)}
footer{border-top:1px solid var(--line);margin-top:30px;padding:22px 0 40px;color:var(--ink-3);font-size:13px}
footer a{color:var(--ink-3);margin-right:14px}
`;

/**
 * PostHog page-view tracking for the static pages, so visits from Google to
 * these pages (and the sign-ups and payments that follow) show up next to the
 * app's own events. Same project key and host as the app (VITE_POSTHOG_KEY,
 * VITE_POSTHOG_HOST, set in the deploy build). Same site, so the visitor keeps
 * one PostHog id when they move on into the app. Empty when no key is set, as in
 * local builds. The loader is PostHog's standard snippet; it downloads the
 * library after the page has loaded.
 */
export function analyticsSnippet(kind: string): string {
  const key = (process.env.VITE_POSTHOG_KEY || '').trim();
  if (!key) return '';
  const host = (process.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com').trim().replace(/\/+$/, '');
  const config = JSON.stringify({
    api_host: host,
    autocapture: true,
    capture_pageview: true,
    capture_pageleave: true,
    person_profiles: 'identified_only',
  }).replace(/</g, '\\u003c');
  return `<script>
!function(t,e){var o,n,p,r;e.__SV||(window.posthog=e,e._i=[],e.init=function(i,s,a){function g(t,e){var o=e.split(".");2==o.length&&(t=t[o[0]],e=o[1]),t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}}(p=t.createElement("script")).type="text/javascript",p.crossOrigin="anonymous",p.async=!0,p.src=s.api_host.replace(".i.posthog.com","-assets.i.posthog.com")+"/static/array.js",(r=t.getElementsByTagName("script")[0]).parentNode.insertBefore(p,r);var u=e;for(void 0!==a?u=e[a]=[]:a="posthog",u.people=u.people||[],u.toString=function(t){var e="posthog";return"posthog"!==a&&(e+="."+a),t||(e+=" (stub)"),e},u.people.toString=function(){return u.toString(1)+".people (stub)"},o="capture identify alias people.set people.set_once set_config register register_once unregister opt_out_capturing has_opted_out_capturing opt_in_capturing reset isFeatureEnabled onFeatureFlags getFeatureFlag getFeatureFlagPayload reloadFeatureFlags group onSessionId".split(" "),n=0;n<o.length;n++)g(u,o[n]);e._i.push([i,s,a])},e.__SV=1)}(document,window.posthog||[]);
posthog.init(${JSON.stringify(key)},${config});
posthog.register({static_page:${JSON.stringify(kind)}});
</script>`;
}

export function shell(opts: {
  path: string; title: string; description: string; body: string; jsonLd: object[];
  /** Extra styles for this kind of page. */
  css?: string;
  /** og:type; "article" unless set. */
  ogType?: string;
  /** Extra <head> tags (already escaped). */
  head?: string;
  /** What kind of static page this is, sent with PostHog events ("paper", "exam-hub", ...). */
  kind?: string;
  /** The top bar's button; "Start free" to the home page unless set (a paper page sends it to that paper). */
  start?: { href: string; label: string };
  /** An inline <script> for this kind of page, placed at the end of <body>. */
  script?: string;
}): string {
  const url = `${SITE_URL}${opts.path}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(opts.title)}</title>
<meta name="description" content="${esc(opts.description)}" />
<link rel="canonical" href="${url}" />
<meta name="robots" content="index, follow" />
<meta name="theme-color" content="#0f9f8c" />
<meta property="og:type" content="${opts.ogType ?? 'article'}" />
<meta property="og:site_name" content="ParikshaGPT" />
<meta property="og:url" content="${url}" />
<meta property="og:title" content="${esc(opts.title)}" />
<meta property="og:description" content="${esc(opts.description)}" />
<meta property="og:image" content="${SITE_URL}/og-image-1200x630.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(opts.title)}" />
<meta name="twitter:description" content="${esc(opts.description)}" />
<meta name="twitter:image" content="${SITE_URL}/og-image-1200x630.png" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
${opts.head ?? ''}
<style>${PAGE_CSS}${opts.css ?? ''}</style>
${opts.jsonLd.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header class="top"><div class="wrap">
  <a class="logo" href="/">Pariksha<span>GPT</span></a>
  <nav aria-label="Main">
    <a href="/papers">Solved papers</a>
    <a href="/questions">Topic-wise MCQs</a>
    <a href="/current-affairs">Current affairs</a>
    <a href="/exams">Exams</a>
    <a href="/pricing">Pricing</a>
    <a class="btn" href="${esc(opts.start?.href ?? '/')}"${opts.start ? ' data-practise="header"' : ''}>${esc(opts.start?.label ?? 'Start free')}</a>
  </nav>
</div></header>
<main class="wrap">
${opts.body}
</main>
<footer><div class="wrap">
  <p>ParikshaGPT is an independent practice platform and is not affiliated with any recruitment board or commission.</p>
  <p><a href="/">Home</a><a href="/papers">Solved papers</a><a href="/questions">Topic-wise MCQs</a><a href="/current-affairs">Current affairs</a><a href="/exams">Exams</a><a href="/pricing">Pricing</a><a href="/contact">Contact</a><a href="/legal">Privacy &amp; Terms</a></p>
  <p>&copy; ${new Date().getFullYear()} ParikshaGPT</p>
</div></footer>
${analyticsSnippet(opts.kind ?? 'static')}
${opts.script ?? ''}
</body>
</html>
`;
}
