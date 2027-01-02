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
  title_en?: string | null;
  description?: string | null;
  cover_image_url?: string | null;
  video_url?: string | null;
  embed_provider?: string | null;
  production_year?: number | null;
  published_at?: string | null;
  duration_seconds?: number | null;
  seo_title_ar?: string | null;
  seo_title_en?: string | null;
  seo_description?: string | null;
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
  const encodedSlug = encodeURIComponent(slug);

  let row = await fetchPublicSupabaseRow<VideoMetaRow>(
    context.env,
    `videos?select=slug,title,title_en,description,cover_image_url,video_url,embed_provider,production_year,published_at,duration_seconds,seo_title_ar,seo_title_en,seo_description&slug=eq.${encodedSlug}&is_published=eq.true&status=eq.published&limit=1`
  );
  if (!row) {
    row = await fetchPublicSupabaseRow<VideoMetaRow>(
      context.env,
      `videos?select=slug,title,description,cover_image_url,video_url,embed_provider,published_at,duration_seconds&slug=eq.${encodedSlug}&is_published=eq.true&limit=1`
    );
  }
  if (!row) return context.next();

  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);
  const canonicalUrl = `${origin}/video/${encodeURIComponent(row.slug)}`;
  const seoTitle = (row.seo_title_ar || '').trim() || row.title;
  const description =
    cleanText(row.seo_description || row.description, 160) ||
    `شاهد «${row.title}» على مجلة المساحة.`;

  const videoLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: seoTitle,
    description,
    inLanguage: 'ar',
    url: canonicalUrl,
    thumbnailUrl: [coverUrl || `${origin}/og-image.png`],
    publisher: { '@id': `${origin}/#organization` },
    isPartOf: { '@id': `${origin}/#website` },
  };
  if (row.title_en?.trim()) videoLd.alternateName = row.title_en.trim();
  if (row.production_year && row.production_year >= 1900 && row.production_year <= 2100) {
    videoLd.dateCreated = String(row.production_year);
  }
  if (row.published_at) videoLd.uploadDate = row.published_at;
  if (row.duration_seconds && row.duration_seconds > 0) {
    const mins = Math.floor(row.duration_seconds / 60);
    const secs = Math.floor(row.duration_seconds % 60);
    videoLd.duration = `PT${mins}M${secs}S`;
  }
  if (row.video_url) {
    if (row.embed_provider === 'youtube' || row.embed_provider === 'vimeo') {
      videoLd.embedUrl = row.video_url;
    } else if (/^https?:\/\//i.test(row.video_url)) {
      videoLd.contentUrl = row.video_url;
    }
  }

  return rewriteHtmlResponse(context.next, {
    title: `${seoTitle} - مجلة المساحة`,
    description,
    canonicalUrl,
    type: 'website',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: seoTitle,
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
  ${row.title_en ? `<p dir="ltr">${escapeHtml(row.title_en)}</p>` : ''}
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
