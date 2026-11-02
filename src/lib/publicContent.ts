import { PREMIUM_OFFER, PREMIUM_PLANS } from './pricing';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from './seoRoutes';

export const PUBLIC_FAQS = [
  { q: 'Which exams can I practise on ParikshaGPT?', a: 'ParikshaGPT offers verified previous-year papers from UPSC, APPSC, TSPSC, APSLPRB and TSLPRB. Check the exam catalog for currently available papers; new papers are added after verification.' },
  { q: 'Are the practice questions official or AI-generated?', a: 'The exam-question bank is sourced from published official papers. AI supports explanations and pattern analysis. The interactive questions on the landing page and welcome tour are clearly labelled samples.' },
  { q: 'What is Pattern Intelligence?', a: 'Pattern Intelligence describes a question’s frame, examiner trap and solving skill. Use it with explanations to understand why a question was difficult and what to revise next.' },
  { q: 'Can I try a paper for free?', a: 'Yes. Start with one free paper per available commission. Premium unlocks the full live question bank, saved attempts, bookmarks and revision insights.' },
  { q: 'What do Premium plans cost?', a: `${PREMIUM_PLANS.half_yearly.price} for six months or ${PREMIUM_PLANS.yearly.price} for twelve months under the ${PREMIUM_OFFER.label.toLowerCase()}. Check the pricing page for the current offer before purchasing.` },
  { q: 'What is the difference between practice and exam mode?', a: 'Practice mode supports learning with answers and explanations. Exam mode provides a timed paper followed by scoring and mistake review. Both help you revisit the topics that need work.' },
  { q: 'Can I use ParikshaGPT on mobile and desktop?', a: 'Yes. Use the website in a supported mobile or desktop browser. You can also install the web app where your browser supports installation. Sign-in, new paper loads and account synchronization require an internet connection.' },
  { q: 'Are new papers included in my subscription?', a: 'New official papers added during an active subscription are included without a separate per-paper fee. Availability depends on the verified catalog.' },
];

export const PUBLIC_STUDY_NOTES = [
  { id: 'biology-master-notes', shortTitle: 'Biology', title: 'Biology — Complete Master Revision Notes', cover: '/study-material/biology_cover.png', detail: 'Cell biology, genetics, human physiology, plant science and rapid revision.', status: 'Listed on main site' },
  { id: 'physics-master-notes', shortTitle: 'Physics', title: 'Physics — Complete Master Revision Notes', cover: '/study-material/physics_cover.png', detail: 'Mechanics, heat, waves, optics, electricity and exam traps.', status: 'Listed on main site' },
  { id: 'chemistry-master-notes', shortTitle: 'Chemistry', title: 'Chemistry — Complete Master Revision Notes', cover: '/study-material/chemistry_cover.png', detail: 'States of matter, solutions, phase changes and separation techniques.', status: 'Listed on main site' },
  { id: 'pib-september-2026-notes', shortTitle: 'PIB · September 2026', title: 'PIB Monthly Revision Notes — September 2026', cover: '/study-material/pib_september_2026_cover.png', detail: 'Economy, science, agriculture, schemes and practice MCQs.', status: 'Listed on main site' },
  { id: 'telangana-si-pyq-analysis-2022', shortTitle: 'Telangana SI PYQs', title: 'Telangana SI — Arithmetic & Reasoning PYQ Analysis', cover: '/study-material/telangana_si_pyq_analysis_cover.svg', detail: 'Previous-year topic patterns and an arithmetic and reasoning attempt strategy.', status: 'Listed on main site' },
  { id: 'telangana-movement-notes', shortTitle: 'Telangana Movement', title: 'Telangana Movement & State Formation', cover: '/study-material/telangana_cover.svg', detail: 'A chronological guide to state history and recurring exam themes.', status: 'Coming soon on main site' },
];

export function publicSchema(path: PublicLandingPath) {
  const cfg = PUBLIC_PAGE_CONFIG[path];
  const origin = 'https://parikshagpt.in';
  return {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${origin}/#organization`, name: 'ParikshaGPT', url: origin, logo: `${origin}/icon.svg` },
      { '@type': 'WebSite', '@id': `${origin}/#website`, name: 'ParikshaGPT', url: origin, inLanguage: 'en-IN', publisher: { '@id': `${origin}/#organization` } },
      { '@type': 'WebPage', '@id': `${origin}${path}#webpage`, url: `${origin}${path}`, name: cfg.metaTitle, description: cfg.description, isPartOf: { '@id': `${origin}/#website` }, inLanguage: 'en-IN' },
      { '@type': 'SoftwareApplication', name: 'ParikshaGPT', applicationCategory: 'EducationalApplication', operatingSystem: 'Web, Android', url: origin, offers: [{ '@type': 'Offer', name: 'Free paper', price: '0', priceCurrency: 'INR' }, ...Object.values(PREMIUM_PLANS).map(plan => ({ '@type': 'Offer', name: plan.label, price: String(plan.paise / 100), priceCurrency: 'INR', url: `${origin}/pricing` }))] },
      { '@type': 'FAQPage', mainEntity: PUBLIC_FAQS.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })) },
      { '@type': 'BreadcrumbList', itemListElement: cfg.breadcrumbItems.map((item,index) => ({ '@type': 'ListItem', position: index+1, name: item.name, item: item.item })) },
    ],
  };
}

const escape = (text: string) => text.replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]!));

export function publicStaticContent(path: PublicLandingPath) {
  const cfg = PUBLIC_PAGE_CONFIG[path];
  const links = Object.values(PUBLIC_PAGE_CONFIG).map(page => `<a href="${page.path}">${escape(page.breadcrumbItems.at(-1)?.name || 'Home')}</a>`).join('');
  return `<div class="seo-static"><header><a href="/">ParikshaGPT</a><nav aria-label="Public pages">${links}</nav></header><main><h1>${escape(path === '/' ? 'Real exam papers. A clearer way to prepare.' : cfg.title)}</h1><p>${escape(cfg.description)}</p><section><h2>${escape(cfg.panelTitle)}</h2><p>${escape(cfg.panelCopy)}</p><ul>${cfg.points.map(point=>`<li>${escape(point)}</li>`).join('')}</ul></section><section><h2>Practice, review, revise</h2><p>Choose an official paper, practise by topic or take a timed mock, then review your attempt and revisit weaker topics. Sample questions in the public tour demonstrate the workflow.</p></section><section><h2>Premium pricing</h2><p>${escape(PREMIUM_PLANS.half_yearly.price)} for six months; ${escape(PREMIUM_PLANS.yearly.price)} for twelve months. ${escape(PREMIUM_OFFER.note)}</p><a href="/pricing">View current plans</a></section><section><h2>Study notes from the main library</h2><ul>${PUBLIC_STUDY_NOTES.map(note=>`<li>${escape(note.title)} — ${escape(note.status)}</li>`).join('')}</ul><a href="https://parikshagpt.in/study-material">Visit the main notes library</a></section><section><h2>Frequently asked questions</h2>${PUBLIC_FAQS.map(item=>`<details><summary>${escape(item.q)}</summary><p>${escape(item.a)}</p></details>`).join('')}</section><section><h2>Contact</h2><a href="mailto:support@parikshagpt.in">support@parikshagpt.in</a></section><noscript><p>Enable JavaScript for sign-in and interactive practice. This page remains readable without JavaScript.</p></noscript></main></div>`;
}

/** Optional machine-readable guide; facts use the same source as visible copy. */
export function publicLlmsContent() {
  return `# ParikshaGPT\n\n> Official previous-year paper practice for Indian competitive exams.\n\n## Public pages\n${Object.values(PUBLIC_PAGE_CONFIG).map(page => `- [${page.breadcrumbItems.at(-1)?.name || 'Home'}](https://parikshagpt.in${page.path}): ${page.description}`).join('\n')}\n\n## Questions and answers\n${PUBLIC_FAQS.map(item => `### ${item.q}\n${item.a}`).join('\n\n')}\n\n## Study notes\n${PUBLIC_STUDY_NOTES.map(note => `- ${note.title}: ${note.status}`).join('\n')}\nLibrary: https://parikshagpt.in/study-material\n\n## Citation guidance\nLink to the relevant public exam page. Check the live catalog and pricing page before citing availability or prices.\n`;
}
