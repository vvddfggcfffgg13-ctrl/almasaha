import {
  buildBreadcrumbLd,
  cleanText,
  escapeHtml,
  fetchPublicSupabaseRow,
  renderNoscriptNav,
  resolveAbsoluteImageUrl,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from '../_shared/seoMeta';

interface VideoMetaRow {
  slug: string;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  duration_seconds?: number | null;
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
  const row = await fetchPublicSupabaseRow<VideoMetaRow>(
    context.env,
    `videos?select=slug,title,description,cover_image_url,published_at,duration_seconds&slug=eq.${encodeURIComponent(slug)}&is_published=eq.true&limit=1`
  );
  if (!row) return context.next();

  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);
  const canonicalUrl = `${origin}/video/${encodeURIComponent(row.slug)}`;
  const description =
    cleanText(row.description, 160) || `شاهد «${row.title}» على مجلة المساحة.`;

  const videoLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: row.title,
    description,
    inLanguage: 'ar',
    url: canonicalUrl,
    thumbnailUrl: [coverUrl || `${origin}/og-image.png`],
    publisher: { '@id': `${origin}/#organization` },
    isPartOf: { '@id': `${origin}/#website` },
  };
  if (row.published_at) videoLd.uploadDate = row.published_at;
  if (row.duration_seconds && row.duration_seconds > 0) {
    const mins = Math.floor(row.duration_seconds / 60);
    const secs = Math.floor(row.duration_seconds % 60);
    videoLd.duration = `PT${mins}M${secs}S`;
  }

  return rewriteHtmlResponse(context.next, {
    title: `${row.title} - مجلة المساحة`,
    description,
    canonicalUrl,
    type: 'website',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
    jsonLd: [
      videoLd,
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'المرئيات', path: '/videos' },
        { name: row.title, path: `/video/${encodeURIComponent(row.slug)}` },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(row.title)}</h1>
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
