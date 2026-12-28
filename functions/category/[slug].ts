import {
  buildBreadcrumbLd,
  cleanText,
  escapeHtml,
  fetchPublicSupabaseRow,
  renderNoscriptNav,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from '../_shared/seoMeta';

const FALLBACK_CATEGORIES: Record<string, { name: string; description: string }> = {
  philosophy: { name: 'الفلسفة والفكر', description: 'مقالات ودراسات في الفلسفة المعاصرة والقديمة وأسئلة الإنسان والوعي.' },
  literature: { name: 'الأدب والسرد', description: 'نصوص سردية ودراسات أدبية وقراءات في الرواية والقصة القصيرة.' },
  'literary-criticism': { name: 'النقد الأدبي', description: 'قراءات نقدية ومقاربات جمالية وتحليلية للأعمال الأدبية والشعرية.' },
  opinion: { name: 'المقالات والرأي', description: 'رؤى ومقالات تحليلية مستقلة حول الشأن الثقافي والفكري العام.' },
  society: { name: 'المجتمع والإنسان', description: 'قراءات اجتماعية وإنسانية تتناول التحولات اليومية والذاكرة الجمعية.' },
  'politics-culture': { name: 'السياسة والثقافة', description: 'تحليلات فكرية في التقاطع بين الشأن السياسي والحقل الثقافي.' },
  history: { name: 'التاريخ والذاكرة', description: 'استعادات تاريخية وقراءات في التراث والوثيقة والذاكرة العراقية والعربية.' },
  'culture-arts': { name: 'الثقافة والفنون', description: 'متابعات ومقالات في السينما والمسرح والتشكيل والموسيقى والعمارة.' },
  dialogues: { name: 'الحوارات واللقاءات', description: 'حوارات مفتوحة مع كتّاب وشعراء ومفكرين وفنانين.' },
  reviews: { name: 'المراجعات والقراءات', description: 'مراجعات معمّقة للكتب والإصدارات الثقافية والفكرية الحديثة.' },
  translations: { name: 'الترجمات', description: 'نصوص ومقالات مختارة مترجمة عن لغات وثقافات عالمية.' },
  'special-dossiers': { name: 'الملفات الخاصة', description: 'ملفات تحريرية معمّقة تعالج قضايا ثقافية وفكرية كبرى.' },
  'contemporary-issues': { name: 'قضايا معاصرة', description: 'قراءات في التحولات الرقمية والمعرفية والفكرية الراهنة.' },
  'studies-research': { name: 'الدراسات والبحوث', description: 'بحوث ودراسات مطوّلة وموثّقة في الآداب والإنسانيات.' },
  'iraqi-arab-figures': { name: 'شخصيات عراقية وعربية', description: 'سير ودراسات صحفية وتحليلات موسوعية لشخصيات عراقية وعربية مؤثرة في الأدب والشعر والفكر والسياسة والتاريخ.' },
};

interface CategoryMetaRow {
  slug: string;
  name_ar: string;
  description?: string | null;
}

export async function onRequestGet(context: {
  env: SeoEnv;
  params: { slug?: string | string[] };
  next: () => Promise<Response>;
}): Promise<Response> {
  const rawSlug = Array.isArray(context.params.slug)
    ? context.params.slug[0]
    : context.params.slug;
  const slug = decodeURIComponent((rawSlug ?? '').trim().toLowerCase());
  if (!slug) return context.next();

  const origin = resolveOrigin(context.env);
  const row = await fetchPublicSupabaseRow<CategoryMetaRow>(
    context.env,
    `categories?select=slug,name_ar,description&slug=eq.${encodeURIComponent(slug)}&is_active=eq.true&limit=1`
  );

  const fallback = FALLBACK_CATEGORIES[slug];
  const name = row?.name_ar || fallback?.name;
  if (!name) return context.next();

  const description =
    cleanText(row?.description, 160) ||
    fallback?.description ||
    `مقالات ومواد قسم ${name} في مجلة المساحة.`;
  const canonicalPath = `/category/${encodeURIComponent(slug)}`;
  const canonicalUrl = `${origin}${canonicalPath}`;

  return rewriteHtmlResponse(context.next, {
    title: `${name} | مجلة المساحة`,
    description,
    canonicalUrl,
    type: 'website',
    isDefaultImage: true,
    imageUrl: `${origin}/og-image.png`,
    twitterImageUrl: `${origin}/twitter-card.png`,
    imageAlt: `${name} — مجلة المساحة`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name,
        description,
        url: canonicalUrl,
        inLanguage: 'ar',
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${origin}/#organization` },
      },
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'الأقسام', path: '/categories' },
        { name, path: canonicalPath },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(name)} — مجلة المساحة</h1>
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
