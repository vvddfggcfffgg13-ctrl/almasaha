import {
  buildBreadcrumbLd,
  DEFAULT_DESCRIPTION,
  escapeHtml,
  renderNoscriptNav,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from './_shared/seoMeta';

export async function onRequestGet(context: {
  env: SeoEnv;
  next: () => Promise<Response>;
}): Promise<Response> {
  const origin = resolveOrigin(context.env);
  const canonicalUrl = `${origin}/about`;

  return rewriteHtmlResponse(context.next, {
    title: 'من نحن | مجلة المساحة',
    description: DEFAULT_DESCRIPTION,
    canonicalUrl,
    type: 'website',
    isDefaultImage: true,
    imageUrl: `${origin}/og-image.png`,
    twitterImageUrl: `${origin}/twitter-card.png`,
    imageAlt: 'مجلة المساحة | ALMASAHA — من نحن',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: 'من نحن | مجلة المساحة',
        description: DEFAULT_DESCRIPTION,
        url: canonicalUrl,
        inLanguage: 'ar',
        isPartOf: { '@id': `${origin}/#website` },
        mainEntity: { '@id': `${origin}/#organization` },
      },
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'من نحن', path: '/about' },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>من نحن — مجلة المساحة</h1>
  <p>${escapeHtml(DEFAULT_DESCRIPTION)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
