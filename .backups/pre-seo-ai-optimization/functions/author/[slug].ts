import {
  cleanText,
  fetchPublicSupabaseRow,
  resolveAbsoluteImageUrl,
  resolveOrigin,
  rewriteHtmlResponse,
  type SeoEnv,
} from '../_shared/seoMeta';

interface AuthorMetaRow {
  slug: string;
  display_name: string;
  bio?: string | null;
  literary_biography?: string | null;
  avatar_url?: string | null;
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
  const row = await fetchPublicSupabaseRow<AuthorMetaRow>(
    context.env,
    `authors?select=slug,display_name,bio,literary_biography,avatar_url&slug=eq.${encodeURIComponent(slug)}&limit=1`
  );
  if (!row) return context.next();

  const avatarUrl = resolveAbsoluteImageUrl(origin, row.avatar_url);
  const description =
    cleanText(row.bio || row.literary_biography, 160) ||
    `صفحة الكاتب ${row.display_name} في مجلة المساحة.`;

  return rewriteHtmlResponse(context.next, {
    title: `${row.display_name} | مجلة المساحة`,
    description,
    canonicalUrl: `${origin}/author/${encodeURIComponent(row.slug)}`,
    type: 'profile',
    isDefaultImage: !avatarUrl,
    imageUrl: avatarUrl || `${origin}/og-image.png`,
    imageAlt: row.display_name,
  });
}
