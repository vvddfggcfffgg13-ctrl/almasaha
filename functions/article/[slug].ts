import {
  cleanText,
  DEFAULT_DESCRIPTION,
  fetchPublicSupabaseRow,
  resolveAbsoluteImageUrl,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from '../_shared/seoMeta';

interface ArticleMetaRow {
  slug: string;
  title: string;
  seo_title?: string | null;
  seo_description?: string | null;
  excerpt?: string | null;
  subtitle?: string | null;
  body_text?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  scheduled_at?: string | null;
  author?: { display_name?: string | null } | null;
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
  const row = await fetchPublicSupabaseRow<ArticleMetaRow>(
    context.env,
    `articles?select=slug,title,seo_title,seo_description,excerpt,subtitle,body_text,cover_image_url,published_at,updated_at,scheduled_at,author:authors(display_name)&slug=eq.${encodeURIComponent(slug)}&status=eq.published&is_visible=eq.true&limit=1`
  );

  if (!row) return context.next();
  if (row.scheduled_at) {
    const ms = new Date(row.scheduled_at).getTime();
    if (!Number.isNaN(ms) && ms > Date.now()) return context.next();
  }

  const baseTitle = (row.seo_title || row.title || '').trim();
  const title = baseTitle.includes('المساحة') ? baseTitle : `${baseTitle} | مجلة المساحة`;
  const description =
    cleanText(row.seo_description || row.excerpt || row.subtitle || row.body_text, 160) ||
    DEFAULT_DESCRIPTION;
  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);

  return rewriteHtmlResponse(context.next, {
    title,
    description,
    canonicalUrl: `${origin}/article/${encodeURIComponent(row.slug)}`,
    type: 'article',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
    publishedTime: row.published_at,
    modifiedTime: row.updated_at || row.published_at,
    authorName: row.author?.display_name || null,
  });
}
