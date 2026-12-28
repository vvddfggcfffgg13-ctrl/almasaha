import {
  AUDIO_WORKS_SHOW_SLUG,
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

interface AudioMetaRow {
  slug: string;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  duration_seconds?: number | null;
  show?: { slug?: string | null } | null;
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
  const row = await fetchPublicSupabaseRow<AudioMetaRow>(
    context.env,
    `podcast_episodes?select=slug,title,description,cover_image_url,published_at,duration_seconds,show:podcast_shows(slug)&slug=eq.${encodeURIComponent(slug)}&is_published=eq.true&limit=1`
  );
  if (!row || row.show?.slug !== AUDIO_WORKS_SHOW_SLUG) return context.next();

  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);
  const canonicalUrl = `${origin}/audio/${encodeURIComponent(row.slug)}`;
  const description =
    cleanText(row.description, 160) ||
    `استمع إلى «${row.title}» في قسم الأغاني والشعر الصوتي بمجلة المساحة.`;

  const audioLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'AudioObject',
    name: row.title,
    description,
    inLanguage: 'ar',
    url: canonicalUrl,
    thumbnailUrl: coverUrl || `${origin}/og-image.png`,
    publisher: { '@id': `${origin}/#organization` },
    isPartOf: { '@id': `${origin}/#website` },
  };
  if (row.published_at) audioLd.uploadDate = row.published_at;
  if (row.duration_seconds && row.duration_seconds > 0) {
    const mins = Math.floor(row.duration_seconds / 60);
    const secs = Math.floor(row.duration_seconds % 60);
    audioLd.duration = `PT${mins}M${secs}S`;
  }

  return rewriteHtmlResponse(context.next, {
    title: `${row.title} | الأغاني والشعر الصوتي — مجلة المساحة`,
    description,
    canonicalUrl,
    type: 'website',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
    jsonLd: [
      audioLd,
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'الأغاني والشعر الصوتي', path: '/audio' },
        { name: row.title, path: `/audio/${encodeURIComponent(row.slug)}` },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(row.title)}</h1>
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
