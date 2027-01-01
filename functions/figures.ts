import {
  buildBreadcrumbLd,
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
  const canonicalUrl = `${origin}/figures`;
  const title = 'موسوعة الشخصيات - مجلة المساحة';
  const description =
    'موسوعة الشخصيات العراقية والعربية والعالمية في مجلة المساحة: سير موثقة للأدباء والمفكرين والعلماء والسياسيين والفنانين والمؤرخين.';

  return rewriteHtmlResponse(context.next, {
    title,
    description,
    canonicalUrl,
    keywords: ['موسوعة الشخصيات', 'شخصيات عراقية', 'شخصيات عربية', 'أدباء', 'مفكرون', 'مجلة المساحة'],
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl,
        inLanguage: 'ar',
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
      },
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'موسوعة الشخصيات', path: '/figures' },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>موسوعة الشخصيات — مجلة المساحة</h1>
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
