import {
  buildArabicSeoKeywords,
  buildBreadcrumbLd,
  cleanText,
  DEFAULT_DESCRIPTION,
  escapeHtml,
  fetchPublicSupabaseRow,
  renderNoscriptNav,
  resolveAbsoluteImageUrl,
  resolveOrigin,
  rewriteHtmlResponse,
  textToSafeParagraphs,
  type SeoEnv,
} from '../_shared/seoMeta';

interface ArticleMetaRow {
  slug: string;
  title: string;
  kind?: string | null;
  poetry_type?: string | null;
  seo_title?: string | null;
  seo_description?: string | null;
  excerpt?: string | null;
  subtitle?: string | null;
  body_text?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  scheduled_at?: string | null;
  author?: { display_name?: string | null; slug?: string | null } | null;
  category?: { name_ar?: string | null; slug?: string | null } | null;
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
    `articles?select=slug,title,kind,poetry_type,seo_title,seo_description,excerpt,subtitle,body_text,cover_image_url,published_at,updated_at,scheduled_at,author:authors(display_name,slug),category:categories(name_ar,slug)&slug=eq.${encodeURIComponent(slug)}&status=eq.published&is_visible=eq.true&limit=1`
  );

  if (!row) return context.next();
  if (row.scheduled_at) {
    const ms = new Date(row.scheduled_at).getTime();
    if (!Number.isNaN(ms) && ms > Date.now()) return context.next();
  }

  const baseTitle = (row.seo_title || row.title || '').trim();
  const title = baseTitle.includes('المساحة') ? baseTitle : `${baseTitle} - مجلة المساحة`;
  const description =
    cleanText(row.seo_description || row.excerpt || row.subtitle || row.body_text, 160) ||
    DEFAULT_DESCRIPTION;
  const coverUrl = resolveAbsoluteImageUrl(origin, row.cover_image_url);
  const canonicalUrl = `${origin}/article/${encodeURIComponent(row.slug)}`;
  const isPoem = row.kind === 'poem';
  const isNews = row.kind === 'news' || row.category?.slug === 'news';
  const schemaType = isPoem
    ? 'CreativeWork'
    : isNews
    ? 'NewsArticle'
    : row.kind === 'investigation' || row.kind === 'dossier'
    ? 'Article'
    : 'BlogPosting';

  const breadcrumbs: Array<{ name: string; path: string }> = [{ name: 'الرئيسية', path: '/' }];
  if (row.category?.slug && row.category?.name_ar) {
    const catPath =
      row.category.slug === 'poetry'
        ? '/poetry'
        : row.category.slug === 'iraqi-popular-poetry'
        ? '/iraqi-poetry'
        : `/category/${encodeURIComponent(row.category.slug)}`;
    breadcrumbs.push({ name: row.category.name_ar, path: catPath });
  }
  breadcrumbs.push({ name: row.title, path: `/article/${encodeURIComponent(row.slug)}` });

  const articleLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
    [isPoem ? 'name' : 'headline']: row.seo_title || row.title,
    description,
    inLanguage: 'ar',
    url: canonicalUrl,
    image: [coverUrl || `${origin}/og-image.png`],
    publisher: { '@id': `${origin}/#organization` },
    isPartOf: { '@id': `${origin}/#website` },
    author: row.author?.display_name
      ? {
          '@type': 'Person',
          name: row.author.display_name,
          ...(row.author.slug ? { url: `${origin}/author/${encodeURIComponent(row.author.slug)}` } : {}),
        }
      : { '@id': `${origin}/#organization` },
  };
  if (isPoem) {
    articleLd.headline = row.seo_title || row.title;
    articleLd.genre = ['الشعر العربي', row.poetry_type || 'قصيدة'].filter(Boolean);
  }
  if (row.published_at) articleLd.datePublished = row.published_at;
  if (row.updated_at || row.published_at) articleLd.dateModified = row.updated_at || row.published_at;
  if (row.category?.name_ar && !isPoem) articleLd.articleSection = row.category.name_ar;

  const keywords = buildArabicSeoKeywords([
    row.title,
    row.author?.display_name,
    row.category?.name_ar,
    isPoem ? row.poetry_type || 'قصيدة عربية' : null,
    isPoem ? 'شعر عربي' : 'مقالات ثقافية',
  ]);
  if (keywords.length > 0) articleLd.keywords = keywords.join(', ');

  const authorHtml = row.author?.display_name
    ? row.author.slug
      ? `<p>الكاتب: <a href="${escapeHtml(`${origin}/author/${encodeURIComponent(row.author.slug)}`)}">${escapeHtml(row.author.display_name)}</a></p>`
      : `<p>الكاتب: ${escapeHtml(row.author.display_name)}</p>`
    : '';
  const bodyHtml = textToSafeParagraphs(row.body_text, 20);

  return rewriteHtmlResponse(context.next, {
    title,
    description,
    canonicalUrl,
    type: 'article',
    keywords,
    isDefaultImage: !coverUrl,
    imageUrl: coverUrl || `${origin}/og-image.png`,
    imageAlt: row.title,
    publishedTime: row.published_at,
    modifiedTime: row.updated_at || row.published_at,
    section: row.category?.name_ar || null,
    authorName: row.author?.display_name || null,
    jsonLd: [articleLd, buildBreadcrumbLd(origin, breadcrumbs)],
    noscriptHtml: `<article dir="rtl" lang="ar">
  <h1>${escapeHtml(row.title)}</h1>
  ${row.subtitle ? `<p><strong>${escapeHtml(row.subtitle)}</strong></p>` : ''}
  ${authorHtml}
  ${row.published_at ? `<p><time datetime="${escapeHtml(row.published_at)}">${escapeHtml(row.published_at.slice(0, 10))}</time></p>` : ''}
  <p>${escapeHtml(description)}</p>
${bodyHtml}
  ${renderNoscriptNav(origin)}
</article>`,
  });
}
