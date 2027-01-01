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
  const canonicalUrl = `${origin}/poets`;
  const title = 'موسوعة الشعراء - مجلة المساحة';
  const description =
    'موسوعة الشعراء العرب والعراقيين في مجلة المساحة: سير أدبية موثقة، عصور شعرية، دواوين، وقصائد فصيحة وشعبية عراقية.';

  return rewriteHtmlResponse(context.next, {
    title,
    description,
    canonicalUrl,
    keywords: ['موسوعة الشعراء', 'شعراء العراق', 'شعراء العرب', 'دواوين شعرية', 'قصائد عربية', 'مجلة المساحة'],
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
        { name: 'موسوعة الشعراء', path: '/poets' },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>موسوعة الشعراء — مجلة المساحة</h1>
  <p>${escapeHtml(description)}</p>
  <p><a href="${escapeHtml(origin)}/poetry">الشعر الفصيح</a> | <a href="${escapeHtml(origin)}/iraqi-poetry">الشعر الشعبي العراقي</a></p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
