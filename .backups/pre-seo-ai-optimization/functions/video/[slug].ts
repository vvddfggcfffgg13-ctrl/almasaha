import {
  cleanText,
  fetchPublicSupabaseRow,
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
    `videos?select=slug,title,description,cover_image_url&slug=eq.${encodeURIComponent(slug)}&is_published=eq.true&limit=1`
  );
  if (!row) return context.next();

  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);
  const description =
    cleanText(row.description, 160) || `شاهد «${row.title}» على مجلة المساحة.`;

  return rewriteHtmlResponse(context.next, {
    title: `${row.title} | مجلة المساحة`,
    description,
    canonicalUrl: `${origin}/video/${encodeURIComponent(row.slug)}`,
    type: 'website',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
  });
}
