import {
  buildBreadcrumbLd,
  buildArabicSeoKeywords,
  cleanText,
  escapeHtml,
  fetchPublicSupabaseRow,
  renderNoscriptNav,
  resolveAbsoluteImageUrl,
  resolveOrigin,
  rewriteHtmlResponse,
  textToSafeParagraphs,
  type SeoEnv,
} from '../_shared/seoMeta';

interface PoetMetaRow {
  slug: string;
  full_name: string;
  english_name?: string | null;
  country?: string | null;
  era?: string | null;
  poetic_school?: string | null;
  short_bio?: string | null;
  literary_biography?: string | null;
  avatar_url?: string | null;
  updated_at?: string | null;
}

export async function onRequestGet(context: {
  env: SeoEnv;
  params: { slug?: string | string[] };
  next: () => Promise<Response>;
}): Promise<Response> {
  const rawSlug = Array.isArray(context.params.slug)
    ? context.params.slug[0]
    : context.params.slug;
  const slug = decodeURIComponent((rawSlug ?? '').trim());
  if (!slug) return context.next();

  const origin = resolveOrigin(context.env);
  const row = await fetchPublicSupabaseRow<PoetMetaRow>(
    context.env,
    `poets?select=slug,full_name,english_name,country,era,poetic_school,short_bio,literary_biography,avatar_url,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`
  );

  if (!row) return context.next();

  const title = `${row.full_name} — موسوعة الشعراء | مجلة المساحة`;
  const description =
    cleanText(row.short_bio || row.literary_biography, 160) ||
    `السيرة الأدبية والدواوين والقصائد للشاعر ${row.full_name} في موسوعة الشعراء بمجلة المساحة.`;
  const avatarUrl = resolveAbsoluteImageUrl(origin, row.avatar_url);
  const canonicalUrl = `${origin}/poet/${encodeURIComponent(row.slug)}`;
  const keywords = buildArabicSeoKeywords([
    row.full_name,
    row.english_name || '',
    row.era || '',
    row.country || '',
    row.poetic_school || '',
    'قصائد',
    'ديوان',
    'سيرة الشاعر',
    'موسوعة الشعراء',
  ]);

  const personLd: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${canonicalUrl}#person`,
    name: row.full_name,
    ...(row.english_name ? { alternateName: row.english_name } : {}),
    url: canonicalUrl,
    jobTitle: 'شاعر',
    description,
    ...(avatarUrl ? { image: avatarUrl } : {}),
    ...(row.country ? { nationality: { '@type': 'Country', name: row.country } } : {}),
    ...(row.era || row.poetic_school
      ? { knowsAbout: [row.era, row.poetic_school, 'الشعر العربي'].filter(Boolean) }
      : {}),
  };

  const profilePageLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': canonicalUrl,
    url: canonicalUrl,
    name: title,
    description,
    inLanguage: 'ar',
    isPartOf: { '@id': `${origin}/#website` },
    ...(row.updated_at ? { dateModified: row.updated_at } : {}),
    mainEntity: personLd,
  };

  const bioHtml = textToSafeParagraphs(row.literary_biography || row.short_bio, 12);
  const metaParts = [row.era, row.country, row.poetic_school].filter(Boolean).join(' • ');

  return rewriteHtmlResponse(context.next, {
    title,
    description,
    canonicalUrl,
    type: 'profile',
    keywords,
    isDefaultImage: !avatarUrl,
    imageUrl: avatarUrl || `${origin}/og-image.png`,
    imageAlt: row.full_name,
    modifiedTime: row.updated_at,
    jsonLd: [
      profilePageLd,
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'موسوعة الشعراء', path: '/poets' },
        { name: row.full_name, path: `/poet/${encodeURIComponent(row.slug)}` },
      ]),
    ],
    noscriptHtml: `<article dir="rtl" lang="ar">
  <h1>${escapeHtml(row.full_name)}</h1>
  ${metaParts ? `<p>${escapeHtml(metaParts)}</p>` : ''}
  <p>${escapeHtml(description)}</p>
${bioHtml}
  ${renderNoscriptNav(origin)}
</article>`,
  });
}
