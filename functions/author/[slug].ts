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

interface AuthorMetaRow {
  slug: string;
  display_name: string;
  title?: string | null;
  bio?: string | null;
  literary_biography?: string | null;
  avatar_url?: string | null;
  is_poet?: boolean | null;
  website_url?: string | null;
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
    `authors?select=slug,display_name,title,bio,literary_biography,avatar_url,is_poet,website_url&slug=eq.${encodeURIComponent(slug)}&limit=1`
  );
  if (!row) return context.next();

  const avatarUrl = resolveAbsoluteImageUrl(origin, row.avatar_url);
  const canonicalUrl = `${origin}/author/${encodeURIComponent(row.slug)}`;
  const description =
    cleanText(row.bio || row.literary_biography, 160) ||
    `صفحة الكاتب ${row.display_name} في مجلة المساحة.`;

  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${canonicalUrl}#person`,
    name: row.display_name,
    url: canonicalUrl,
    jobTitle: row.title || (row.is_poet ? 'شاعر مساهم' : 'كاتب مساهم'),
    description,
    worksFor: { '@id': `${origin}/#organization` },
  };
  if (avatarUrl) person.image = avatarUrl;
  if (row.website_url && /^https?:\/\//i.test(row.website_url)) {
    person.sameAs = [row.website_url];
  }

  return rewriteHtmlResponse(context.next, {
    title: `${row.display_name} - مجلة المساحة`,
    description,
    canonicalUrl,
    type: 'profile',
    isDefaultImage: !avatarUrl,
    imageUrl: avatarUrl || `${origin}/og-image.png`,
    imageAlt: row.display_name,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        '@id': canonicalUrl,
        url: canonicalUrl,
        name: `${row.display_name} - مجلة المساحة`,
        description,
        inLanguage: 'ar',
        isPartOf: { '@id': `${origin}/#website` },
        mainEntity: person,
      },
      buildBreadcrumbLd(origin, [
        { name: 'الرئيسية', path: '/' },
        { name: 'الكتّاب', path: '/authors' },
        { name: row.display_name, path: `/author/${encodeURIComponent(row.slug)}` },
      ]),
    ],
    noscriptHtml: `<main dir="rtl" lang="ar">
  <h1>${escapeHtml(row.display_name)}</h1>
  <p>${escapeHtml(description)}</p>
  ${row.literary_biography ? `<p>${escapeHtml(cleanText(row.literary_biography, 600))}</p>` : ''}
  ${renderNoscriptNav(origin)}
</main>`,
  });
}
