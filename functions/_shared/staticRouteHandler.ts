import {
  buildBreadcrumbLd,
  escapeHtml,
  renderNoscriptNav,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from './seoMeta';

export interface StaticRouteSeoConfig {
  path: string;
  heading: string;
  title: string;
  description: string;
  schemaType: 'CollectionPage' | 'WebPage' | 'AboutPage' | 'ContactPage';
  keywords?: string[];
}

export function createStaticRouteHandler(config: StaticRouteSeoConfig) {
  return async function onRequestGet(context: {
    env: SeoEnv;
    next: () => Promise<Response>;
  }): Promise<Response> {
    const origin = resolveOrigin(context.env);
    const canonicalUrl = `${origin}${config.path}`;

    return rewriteHtmlResponse(context.next, {
      title: config.title,
      description: config.description,
      canonicalUrl,
      type: 'website',
      isDefaultImage: true,
      keywords: config.keywords,
      imageUrl: `${origin}/og-image.png`,
      twitterImageUrl: `${origin}/twitter-card.png`,
      imageAlt: config.title,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': config.schemaType,
          name: config.heading,
          description: config.description,
          url: canonicalUrl,
          inLanguage: 'ar',
          isPartOf: { '@id': `${origin}/#website` },
          about: { '@id': `${origin}/#organization` },
        },
        buildBreadcrumbLd(origin, [
          { name: 'الرئيسية', path: '/' },
          { name: config.heading, path: config.path },
        ]),
      ],
      noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(config.heading)} — مجلة المساحة</h1>
  <p>${escapeHtml(config.description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
    });
  };
}
