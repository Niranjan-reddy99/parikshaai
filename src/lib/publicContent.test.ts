import { describe, expect, it } from 'vitest';
import { PUBLIC_FAQS, publicLlmsContent, publicSchema, publicStaticContent } from './publicContent';
import { PREMIUM_PLANS } from './pricing';
import { PUBLIC_PAGE_CONFIG, type PublicLandingPath } from './seoRoutes';

describe('crawler-readable public content', () => {
  it('uses actual checkout prices in visible copy, schema and machine-readable guide', () => {
    const schema = publicSchema('/pricing');
    const app = schema['@graph'].find(item => item['@type'] === 'SoftwareApplication');
    expect(app?.offers?.map(offer => offer.price)).toEqual(['0', ...Object.values(PREMIUM_PLANS).map(plan => String(plan.paise / 100))]);
    for (const plan of Object.values(PREMIUM_PLANS)) {
      expect(publicStaticContent('/pricing')).toContain(plan.price);
      expect(publicLlmsContent()).toContain(plan.price);
    }
  });
  it('matches schema answers to visible FAQ answers on every public page', () => {
    for (const path of Object.keys(PUBLIC_PAGE_CONFIG) as PublicLandingPath[]) {
      const schema = publicSchema(path);
      const faq = schema['@graph'].find(item => item['@type'] === 'FAQPage');
      expect(faq?.mainEntity?.map(item => item.acceptedAnswer.text)).toEqual(PUBLIC_FAQS.map(item => item.a));
      expect(publicStaticContent(path).match(/<summary>/g)).toHaveLength(PUBLIC_FAQS.length);
      expect(publicStaticContent(path)).toContain('<main><h1>');
      expect(schema['@graph'].find(item => item['@type'] === 'WebPage')?.url).toBe(`https://parikshagpt.in${path}`);
    }
  });
  it('escapes public copy before inserting it into static HTML', () => {
    const original = PUBLIC_PAGE_CONFIG['/'].panelCopy;
    try {
      PUBLIC_PAGE_CONFIG['/'].panelCopy = '<script>alert("x")</script> & revision';
      const html = publicStaticContent('/');
      expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; revision');
      expect(html).not.toContain('<script>');
    } finally { PUBLIC_PAGE_CONFIG['/'].panelCopy = original; }
  });
});
