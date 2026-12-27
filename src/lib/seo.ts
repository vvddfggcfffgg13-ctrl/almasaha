import type { Article, Author, VideoItem } from '../types/database';

export const DEFAULT_SITE_URL = 'https://almasaha.pages.dev';
export const SITE_NAME_AR = 'المساحة';
export const SITE_NAME_FULL = 'المساحة | ALMASAHA';
export const DEFAULT_META_DESCRIPTION =
  'المساحة مجلة ثقافية وفكرية وأدبية معاصرة مستقلة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات. تُعنى بالأدب والشعر والفلسفة والنقد والحوارات والملفات الخاصة.';

function resolveSiteUrl(): string {
  const envUrl = (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (
    envUrl &&
    /^https:\/\//i.test(envUrl) &&
    !envUrl.includes('example.com') &&
    !envUrl.includes('localhost') &&
    !envUrl.includes('127.0.0.1') &&
    !envUrl.includes('0.0.0.0')
  ) {
    return envUrl;
  }
  return DEFAULT_SITE_URL;
}

export const SITE_ORIGIN = resolveSiteUrl();

export function buildCanonicalUrl(pathname?: string): string {
  const raw =
    pathname ??
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const cleanPath = raw.split('?')[0].split('#')[0].trim() || '/';
  const normalized =
    cleanPath === '/' ? '/' : `/${cleanPath.replace(/^\/+|\/+$/g, '')}`;
  return `${SITE_ORIGIN}${normalized}`;
}

export function cleanMetaText(text?: string | null, maxLength = 160): string {
  if (!text) return '';
  const plain = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[#*_`>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= maxLength) return plain;
  const sliced = plain.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function normalizePageTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return `${SITE_NAME_AR} | مجلة ثقافية وفكرية وأدبية معاصرة`;
  if (trimmed.includes(SITE_NAME_AR)) return trimmed;
  return `${trimmed} | ${SITE_NAME_AR}`;
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMeta(attr: 'name' | 'property', key: string): void {
  const nodes = document.head.querySelectorAll(`meta[${attr}="${key}"]`);
  nodes.forEach((n) => n.remove());
}

function upsertLink(rel: string, href: string, hreflang?: string): void {
  const selector = hreflang
    ? `link[rel="${rel}"][hreflang="${hreflang}"]`
    : `link[rel="${rel}"]:not([hreflang])`;
  let el = document.head.querySelector(selector) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    if (hreflang) el.setAttribute('hreflang', hreflang);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function upsertJsonLd(data?: Record<string, unknown> | Array<Record<string, unknown>> | null): void {
  const id = 'almasaha-page-ldjson';
  const existing = document.getElementById(id);
  if (!data || (Array.isArray(data) && data.length === 0)) {
    existing?.remove();
    return;
  }
  const script = (existing as HTMLScriptElement | null) ?? document.createElement('script');
  script.id = id;
  script.type = 'application/ld+json';
  script.textContent = JSON.stringify(data);
  if (!existing) document.head.appendChild(script);
}

export interface PageSeoOptions {
  title: string;
  description?: string | null;
  path?: string;
  type?: 'website' | 'article' | 'profile';
  image?: string | null;
  robots?: string;
  noindex?: boolean;
  publishedTime?: string | null;
  modifiedTime?: string | null;
  section?: string | null;
  authorName?: string | null;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

export function applyPageSeo(options: PageSeoOptions): void {
  if (typeof document === 'undefined') return;

  const fullTitle = normalizePageTitle(options.title);
  const desc = cleanMetaText(options.description, 160) || DEFAULT_META_DESCRIPTION;
  const canonicalUrl = buildCanonicalUrl(options.path);
  const ogType = options.type ?? 'website';
  const robotsValue =
    options.robots ??
    (options.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');

  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  document.title = fullTitle;

  upsertMeta('name', 'description', desc);
  upsertMeta('name', 'robots', robotsValue);
  upsertLink('canonical', canonicalUrl);
  upsertLink('alternate', canonicalUrl, 'ar');

  upsertMeta('property', 'og:type', ogType);
  upsertMeta('property', 'og:locale', 'ar_IQ');
  upsertMeta('property', 'og:site_name', SITE_NAME_FULL);
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', desc);
  upsertMeta('property', 'og:url', canonicalUrl);

  upsertMeta('name', 'twitter:card', options.image ? 'summary_large_image' : 'summary');
  upsertMeta('name', 'twitter:title', fullTitle);
  upsertMeta('name', 'twitter:description', desc);

  const safeImage = options.image && /^https?:\/\//i.test(options.image.trim()) ? options.image.trim() : '';
  if (safeImage) {
    upsertMeta('property', 'og:image', safeImage);
    upsertMeta('property', 'og:image:alt', fullTitle);
    upsertMeta('name', 'twitter:image', safeImage);
  } else {
    removeMeta('property', 'og:image');
    removeMeta('property', 'og:image:alt');
    removeMeta('name', 'twitter:image');
  }

  // Clean article-specific tags on non-article pages
  removeMeta('property', 'article:published_time');
  removeMeta('property', 'article:modified_time');
  removeMeta('property', 'article:section');
  removeMeta('property', 'article:author');

  if (ogType === 'article') {
    if (options.publishedTime) upsertMeta('property', 'article:published_time', options.publishedTime);
    if (options.modifiedTime) upsertMeta('property', 'article:modified_time', options.modifiedTime);
    if (options.section) upsertMeta('property', 'article:section', options.section);
    if (options.authorName) upsertMeta('property', 'article:author', options.authorName);
  }

  upsertJsonLd(options.jsonLd ?? null);
}

/* ==================== Schema.org Builders (No Fake Data) ==================== */

const PUBLISHER_ORG = {
  '@type': 'Organization',
  name: SITE_NAME_AR,
  alternateName: 'ALMASAHA',
  url: `${SITE_ORIGIN}/`,
  founder: {
    '@type': 'Person',
    name: 'مصطفى ناظم',
  },
};

export function buildBreadcrumbSchema(
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}

export function buildHomeSchema(description?: string): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        ...PUBLISHER_ORG,
        '@id': `${SITE_ORIGIN}/#organization`,
        description: cleanMetaText(description, 220) || DEFAULT_META_DESCRIPTION,
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        url: `${SITE_ORIGIN}/`,
        name: SITE_NAME_FULL,
        inLanguage: 'ar',
        publisher: { '@id': `${SITE_ORIGIN}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_ORIGIN}/search?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'Periodical',
        '@id': `${SITE_ORIGIN}/#periodical`,
        name: SITE_NAME_AR,
        alternateName: 'ALMASAHA',
        url: `${SITE_ORIGIN}/`,
        inLanguage: 'ar',
        publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      },
    ],
  };
}

export function buildCollectionSchema(
  name: string,
  description: string,
  path: string
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name,
    description: cleanMetaText(description, 200) || DEFAULT_META_DESCRIPTION,
    url: buildCanonicalUrl(path),
    inLanguage: 'ar',
    isPartOf: {
      '@type': 'WebSite',
      name: SITE_NAME_FULL,
      url: `${SITE_ORIGIN}/`,
    },
  };
}

export function buildArticleSchema(article: Article): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/article/${article.slug}`);
  const schemaType =
    article.kind === 'investigation' || article.kind === 'dossier'
      ? 'Article'
      : 'BlogPosting';

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    headline: article.seo_title || article.title,
    description: cleanMetaText(article.seo_description || article.excerpt || article.subtitle || article.body_text, 200),
    inLanguage: 'ar',
    url,
    publisher: PUBLISHER_ORG,
    author: article.author
      ? {
          '@type': 'Person',
          name: article.author.display_name,
          url: buildCanonicalUrl(`/author/${article.author.slug}`),
        }
      : PUBLISHER_ORG,
  };

  if (article.cover_image_url && /^https?:\/\//i.test(article.cover_image_url)) {
    schema.image = [article.cover_image_url];
  }
  if (article.published_at) schema.datePublished = article.published_at;
  if (article.updated_at || article.published_at) {
    schema.dateModified = article.updated_at || article.published_at;
  }
  if (article.category?.name_ar) schema.articleSection = article.category.name_ar;

  const breadcrumbs: Array<{ name: string; path: string }> = [
    { name: 'الرئيسية', path: '/' },
  ];
  if (article.category?.slug && article.category?.name_ar) {
    breadcrumbs.push({
      name: article.category.name_ar,
      path: article.category.slug === 'poetry' ? '/poetry' : `/category/${article.category.slug}`,
    });
  }
  breadcrumbs.push({ name: article.title, path: `/article/${article.slug}` });

  return [schema, buildBreadcrumbSchema(breadcrumbs)];
}

export function buildPersonSchema(author: Author): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/author/${author.slug}`);
  const person: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: author.display_name,
    url,
    jobTitle: author.title || 'كاتب مساهم',
    description: cleanMetaText(author.bio || author.literary_biography, 200),
    worksFor: PUBLISHER_ORG,
  };
  if (author.avatar_url && /^https?:\/\//i.test(author.avatar_url)) {
    person.image = author.avatar_url;
  }
  if (author.website_url && /^https?:\/\//i.test(author.website_url)) {
    person.sameAs = [author.website_url];
  }
  return [
    person,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'الكتّاب', path: '/authors' },
      { name: author.display_name, path: `/author/${author.slug}` },
    ]),
  ];
}

export function buildVideoSchema(video: VideoItem): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/video/${video.slug}`);
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: video.title,
    description: cleanMetaText(video.description, 200) || video.title,
    inLanguage: 'ar',
    url,
    publisher: PUBLISHER_ORG,
  };
  if (video.cover_image_url && /^https?:\/\//i.test(video.cover_image_url)) {
    schema.thumbnailUrl = [video.cover_image_url];
  }
  if (video.published_at) schema.uploadDate = video.published_at;
  if (video.duration_seconds && video.duration_seconds > 0) {
    const mins = Math.floor(video.duration_seconds / 60);
    const secs = Math.floor(video.duration_seconds % 60);
    schema.duration = `PT${mins}M${secs}S`;
  }
  return [
    schema,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'المرئيات', path: '/videos' },
      { name: video.title, path: `/video/${video.slug}` },
    ]),
  ];
}
