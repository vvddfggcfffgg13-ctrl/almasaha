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

interface FigureMetaRow {
  slug: string;
  full_name: string;
  english_name?: string | null;
  primary_role?: string | null;
  primary_category?: string | null;
  nationality?: string | null;
  short_bio?: string | null;
  biography?: string | null;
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
  const row = await fetchPublicSupabaseRow<FigureMetaRow>(
    context.env,
    `figures?select=slug,full_name,english_name,primary_role,primary_category,nationality,short_bio,biography,avatar_url,updated_at&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`
  );

  if (!row) return context.next();

  const title = `${row.full_name} — موسوعة الشخصيات | مجلة المساحة`;
  const description =
    cleanText(row.short_bio || row.biography, 160) ||
    `الملف الموسوعي والسيرة الذاتية والأعمال لـ ${row.full_name} في مجلة المساحة.`;
  const avatarUrl = resolveAbsoluteImageUrl(origin, row.avatar_url);
  const canonicalUrl = `${origin}/figure/${encodeURIComponent(row.slug)}`;
  const keywords = buildArabicSeoKeywords([
    row.full_name,
    row.english_name || '',
    row.primary_role || '',
    row.nationality || '',
    'سيرة ذاتية',
    'أعمال',
    'موسوعة الشخصيات',
  ]);

  const personLd: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${canonicalUrl}#person`,
    name: row.full_name,
    ...(row.english_name ? { alternateName: row.english_name } : {}),
    url: canonicalUrl,
    ...(row.primary_role ? { jobTitle: row.primary_role } : {}),
    description,
    ...(avatarUrl ? { image: avatarUrl } : {}),
    ...(row.nationality ? { nationality: { '@type': 'Country', name: row.nationality } } : {}),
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

  const bioHtml = textToSafeParagraphs(row.biography || row.short_bio, 12);
  const metaParts = [row.primary_role, row.nationality].filter(Boolean).join(' • ');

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
        { name: 'موسوعة الشخصيات', path: '/figures' },
        { name: row.full_name, path: `/figure/${encodeURIComponent(row.slug)}` },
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
