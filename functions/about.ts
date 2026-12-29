import {
  buildFounderPersonLd,
  buildOrganizationLd,
  DEFAULT_DESCRIPTION,
  escapeHtml,
  FOUNDER_ATTRIBUTION,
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
    title: 'من نحن - مجلة المساحة',
    description: DEFAULT_DESCRIPTION,
    canonicalUrl,
    type: 'website',
    isDefaultImage: true,
    imageUrl: `${origin}/og-image.png`,
    twitterImageUrl: `${origin}/twitter-card.png`,
    imageAlt: 'مجلة المساحة | ALMASAHA — من نحن',
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        buildOrganizationLd(origin),
        buildFounderPersonLd(origin),
        {
          '@type': 'AboutPage',
          '@id': `${canonicalUrl}#aboutpage`,
          name: 'من نحن - مجلة المساحة',
          description: DEFAULT_DESCRIPTION,
          url: canonicalUrl,
          inLanguage: 'ar',
          isPartOf: { '@id': `${origin}/#website` },
          about: { '@id': `${origin}/#organization` },
          mainEntity: { '@id': `${origin}/#organization` },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'من نحن', item: canonicalUrl },
          ],
        },
      ],
    },
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>من نحن — مجلة المساحة</h1>
  <p>${escapeHtml(DEFAULT_DESCRIPTION)}</p>
  <p>${escapeHtml(FOUNDER_ATTRIBUTION)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
