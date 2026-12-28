import {
  DEFAULT_DESCRIPTION,
  escapeHtml,
  FOUNDER_FULL_NAME,
  FOUNDER_ROLE,
  FOUNDER_SEO_DESCRIPTION,
  FOUNDER_SEO_TITLE,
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
  const canonicalUrl = `${origin}/founder`;

  return rewriteHtmlResponse(context.next, {
    title: FOUNDER_SEO_TITLE,
    description: FOUNDER_SEO_DESCRIPTION,
    canonicalUrl,
    type: 'profile',
    isDefaultImage: true,
    imageUrl: `${origin}/og-image.png`,
    twitterImageUrl: `${origin}/twitter-card.png`,
    imageAlt: `${FOUNDER_FULL_NAME} — ${FOUNDER_ROLE}`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        '@id': `${canonicalUrl}#profilepage`,
        url: canonicalUrl,
        name: FOUNDER_SEO_TITLE,
        description: FOUNDER_SEO_DESCRIPTION,
        inLanguage: 'ar',
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
        mainEntity: {
          '@type': 'Person',
          '@id': `${origin}/#founder`,
          name: FOUNDER_FULL_NAME,
          jobTitle: FOUNDER_ROLE,
          url: canonicalUrl,
          description: `${FOUNDER_FULL_NAME}، ${FOUNDER_ROLE}، ${DEFAULT_DESCRIPTION}`,
          worksFor: { '@id': `${origin}/#organization` },
          affiliation: { '@id': `${origin}/#organization` },
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: 'من نحن', item: `${origin}/about` },
          { '@type': 'ListItem', position: 3, name: FOUNDER_FULL_NAME, item: canonicalUrl },
        ],
      },
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(FOUNDER_FULL_NAME)} — ${escapeHtml(FOUNDER_ROLE)}</h1>
  <p>${escapeHtml(FOUNDER_SEO_DESCRIPTION)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
