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

interface PodcastMetaRow {
  slug: string;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  duration_seconds?: number | null;
  show?: { title?: string | null; slug?: string | null; cover_image_url?: string | null } | null;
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
  const row = await fetchPublicSupabaseRow<PodcastMetaRow>(
    context.env,
    `podcast_episodes?select=slug,title,description,cover_image_url,published_at,duration_seconds,show:podcast_shows(title,slug,cover_image_url)&slug=eq.${encodeURIComponent(slug)}&is_published=eq.true&limit=1`
  );
  if (!row || row.show?.slug === AUDIO_WORKS_SHOW_SLUG) return context.next();

  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url || row.show?.cover_image_url);
  const canonicalUrl = `${origin}/podcast/${encodeURIComponent(row.slug)}`;
  const description =
    cleanText(row.description, 160) || `استمع إلى حلقة «${row.title}» من بودكاست مجلة المساحة.`;

  const episodeLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    name: row.title,
    description,
    inLanguage: 'ar',
    url: canonicalUrl,
    image: coverUrl || `${origin}/og-image.png`,
    publisher: { '@id': `${origin}/#organization` },
    isPartOf: { '@id': `${origin}/#website` },
  };
  if (row.published_at) episodeLd.datePublished = row.published_at;
  if (row.duration_seconds && row.duration_seconds > 0) {
    const mins = Math.floor(row.duration_seconds / 60);
    const secs = Math.floor(row.duration_seconds % 60);
    episodeLd.timeRequired = `PT${mins}M${secs}S`;
  }
  if (row.show?.title) {
    episodeLd.partOfSeries = { '@type': 'PodcastSeries', name: row.show.title, url: `${origin}/podcasts` };
  }

  return rewriteHtmlResponse(context.next, {
    title: `${row.title} | بودكاست المساحة`,
    description,
    canonicalUrl,
    type: 'website',
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
    jsonLd: [
      episodeLd,
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'البودكاست', path: '/podcasts' },
        { name: row.title, path: `/podcast/${encodeURIComponent(row.slug)}` },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(row.title)}</h1>
  <p>${escapeHtml(description)}</p>
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
