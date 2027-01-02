import type { Article, Author, VideoItem } from '../types/database';
import { isIraqiPopularPoem } from './poetryConfig';

export const DEFAULT_SITE_URL = 'https://almasaha.pages.dev';
export const SITE_NAME_AR = 'مجلة المساحة';
export const SITE_SHORT_NAME = 'المساحة';
export const SITE_NAME_FULL = 'مجلة المساحة | ALMASAHA';
export const FOUNDER_FULL_NAME = 'مصطفى ناظم محمد';
export const FOUNDER_ROLE = 'مؤسس ومطور ومدير تحرير مجلة المساحة';
export const FOUNDER_ATTRIBUTION =
  'تأسيس وتطوير وإدارة: مصطفى ناظم محمد — طالب لغة عربية ومطور ويب';
export const FOUNDER_DESCRIPTION =
  'مصطفى ناظم محمد، مؤسس ومطور ومدير تحرير مجلة المساحة، وطالب بكالوريوس لغة عربية في العراق، يمتلك مهارات في تطوير المواقع والأدب العربي وإدارة المشاريع الثقافية.';
export const FOUNDER_KNOWS_ABOUT = [
  'تطوير المواقع',
  'الأدب العربي',
  'الشعر العربي',
  'إدارة المشاريع الثقافية',
  'اللغة العربية',
];
export const SITE_ALTERNATE_NAMES = [
  SITE_NAME_FULL,
  'مجلة المساحة الثقافية',
  'مجلة المساحة الثقافية العراقية',
  'Al-Masaha Magazine',
  'ALMASAHA',
  SITE_SHORT_NAME,
];
export const DEFAULT_ORG_DESCRIPTION =
  'مجلة ثقافية أدبية عراقية إلكترونية تُعنى بالأدب والشعر والثقافة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';
export const FOUNDER_PROFILE_PATH = '/founder';
export const OFFICIAL_EMAIL = 'fdm42143@gmail.com';
export const DEFAULT_META_DESCRIPTION =
  'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';

function extractHostname(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  try {
    return new URL(cleaned).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function resolveSiteUrl(): string {
  const envUrl = (import.meta.env.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');
  const host = extractHostname(envUrl);
  const supabaseHost = extractHostname(import.meta.env.VITE_SUPABASE_URL);
  if (
    envUrl &&
    /^https:\/\//i.test(envUrl) &&
    host &&
    !host.includes('example.com') &&
    !host.includes('localhost') &&
    !host.includes('127.0.0.1') &&
    !host.includes('0.0.0.0') &&
    !host.endsWith('.supabase.co') &&
    !host.endsWith('.supabase.in') &&
    (!supabaseHost || host !== supabaseHost)
  ) {
    return envUrl;
  }
  return DEFAULT_SITE_URL;
}

export const SITE_ORIGIN = resolveSiteUrl();
export const FOUNDER_PROFILE_URL = `${SITE_ORIGIN}${FOUNDER_PROFILE_PATH}`;
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.png`;
export const DEFAULT_TWITTER_IMAGE = `${SITE_ORIGIN}/twitter-card.png`;
export const DEFAULT_LOGO_URL = `${SITE_ORIGIN}/icon-512.png`;

export function buildCanonicalUrl(pathname?: string): string {
  const raw =
    pathname ??
    (typeof window !== 'undefined' ? window.location.pathname : '/');
  const cleanPath = raw.split('?')[0].split('#')[0].trim() || '/';
  const normalized =
    cleanPath === '/' ? '/' : `/${cleanPath.replace(/^\/+|\/+$/g, '')}`;
  return `${SITE_ORIGIN}${normalized}`;
}

export function resolveAbsoluteImageUrl(image?: string | null): string {
  const trimmed = (image ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${SITE_ORIGIN}${trimmed}`;
  return '';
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

/**
 * Generates clean Arabic SEO keywords (with diacritic/hamza-normalized variants
 * strictly for meta keywords & search discovery — never altering displayed literary text).
 */
export function buildArabicSeoKeywords(terms: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (value: string) => {
    const clean = value.replace(/\s+/g, ' ').trim();
    if (clean.length < 2 || clean.length > 80) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const raw of terms) {
    if (!raw) continue;
    const trimmed = String(raw).trim();
    if (!trimmed) continue;
    add(trimmed);
    const stripped = trimmed
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/\u0640/g, '');
    if (stripped !== trimmed) add(stripped);
    const normalizedHamza = stripped
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة\b/g, 'ه')
      .replace(/ى\b/g, 'ي');
    if (normalizedHamza !== stripped && normalizedHamza.length >= 3) add(normalizedHamza);
  }
  return out.slice(0, 20);
}

export function normalizePageTitle(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return `${SITE_NAME_FULL} — مجلة ثقافية فكرية معاصرة`;
  if (trimmed.includes(SITE_NAME_AR) || trimmed.includes(SITE_SHORT_NAME)) {
    return trimmed;
  }
  return `${trimmed} - ${SITE_NAME_AR}`;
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

function upsertJsonLdById(
  id: string,
  data?: Record<string, unknown> | Array<Record<string, unknown>> | null
): void {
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

export function updateSiteJsonLd(description?: string): void {
  if (typeof document === 'undefined') return;
  upsertJsonLdById('almasaha-site-ldjson', buildHomeSchema(description));
}

export interface PageSeoOptions {
  title: string;
  description?: string | null;
  keywords?: string[] | null;
  path?: string;
  type?: 'website' | 'article' | 'profile' | 'video.other';
  image?: string | null;
  robots?: string;
  noindex?: boolean;
  publishedTime?: string | null;
  modifiedTime?: string | null;
  section?: string | null;
  authorName?: string | null;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
  siteJsonLdDescription?: string;
}

export function applyPageSeo(options: PageSeoOptions): void {
  if (typeof document === 'undefined') return;

  const fullTitle = normalizePageTitle(options.title);
  const desc = cleanMetaText(options.description, 160) || DEFAULT_META_DESCRIPTION;
  const canonicalUrl = buildCanonicalUrl(options.path);
  const ogType = options.type ?? 'website';
  const robotsValue =
    options.robots ??
    (options.noindex
      ? 'noindex, nofollow'
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');

  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  document.title = fullTitle;

  upsertMeta('name', 'description', desc);
  const keywordsList = (options.keywords ?? []).map((k) => k.trim()).filter(Boolean);
  if (keywordsList.length > 0) {
    upsertMeta('name', 'keywords', keywordsList.join(', '));
  } else {
    removeMeta('name', 'keywords');
  }
  upsertMeta('name', 'robots', robotsValue);
  upsertLink('canonical', canonicalUrl);
  upsertLink('alternate', canonicalUrl, 'ar');

  upsertMeta('property', 'og:type', ogType);
  upsertMeta('property', 'og:locale', 'ar_IQ');
  upsertMeta('property', 'og:locale:alternate', 'ar_AR');
  upsertMeta('property', 'og:site_name', SITE_NAME_AR);
  upsertMeta('property', 'og:title', fullTitle);
  upsertMeta('property', 'og:description', desc);
  upsertMeta('property', 'og:url', canonicalUrl);

  const customImage = resolveAbsoluteImageUrl(options.image);
  const ogImage = customImage || DEFAULT_OG_IMAGE;
  const twitterImage = customImage || DEFAULT_TWITTER_IMAGE;

  upsertMeta('name', 'twitter:card', 'summary_large_image');
  upsertMeta('name', 'twitter:title', fullTitle);
  upsertMeta('name', 'twitter:description', desc);
  upsertMeta('name', 'twitter:image', twitterImage);
  upsertMeta('name', 'twitter:image:alt', fullTitle);

  upsertMeta('property', 'og:image', ogImage);
  upsertMeta('property', 'og:image:secure_url', ogImage);
  upsertMeta('property', 'og:image:alt', fullTitle);

  if (!customImage) {
    upsertMeta('property', 'og:image:type', 'image/png');
    upsertMeta('property', 'og:image:width', '1200');
    upsertMeta('property', 'og:image:height', '630');
  } else {
    removeMeta('property', 'og:image:type');
    removeMeta('property', 'og:image:width');
    removeMeta('property', 'og:image:height');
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

  // Keep a single unified site-level JSON-LD block (never duplicate on homepage)
  if (options.siteJsonLdDescription !== undefined) {
    updateSiteJsonLd(options.siteJsonLdDescription);
  }

  upsertJsonLdById('almasaha-page-ldjson', options.jsonLd ?? null);
}

/* ==================== Schema.org Builders (No Fake Data) ==================== */

const PUBLISHER_REF = {
  '@id': `${SITE_ORIGIN}/#organization`,
};

const FOUNDER_REF = {
  '@id': `${SITE_ORIGIN}/#founder`,
};

const FOUNDER_PERSON_ENTITY: Record<string, unknown> = {
  '@type': 'Person',
  '@id': `${SITE_ORIGIN}/#founder`,
  name: FOUNDER_FULL_NAME,
  jobTitle: FOUNDER_ROLE,
  url: FOUNDER_PROFILE_URL,
  description: FOUNDER_DESCRIPTION,
  nationality: {
    '@type': 'Country',
    name: 'العراق',
  },
  knowsAbout: FOUNDER_KNOWS_ABOUT,
  worksFor: PUBLISHER_REF,
  affiliation: PUBLISHER_REF,
};

const PUBLISHER_ORG: Record<string, unknown> = {
  '@type': 'NewsMediaOrganization',
  '@id': `${SITE_ORIGIN}/#organization`,
  name: SITE_NAME_AR,
  alternateName: SITE_ALTERNATE_NAMES,
  url: `${SITE_ORIGIN}/`,
  email: OFFICIAL_EMAIL,
  description: DEFAULT_ORG_DESCRIPTION,
  knowsLanguage: 'ar',
  logo: {
    '@type': 'ImageObject',
    '@id': `${SITE_ORIGIN}/#logo`,
    url: DEFAULT_LOGO_URL,
    contentUrl: DEFAULT_LOGO_URL,
    width: 512,
    height: 512,
    caption: SITE_NAME_FULL,
  },
  image: DEFAULT_OG_IMAGE,
  founder: FOUNDER_REF,
  editor: FOUNDER_REF,
};

export function buildAboutSchema(description?: string): Record<string, unknown> {
  const desc = cleanMetaText(description, 220) || DEFAULT_ORG_DESCRIPTION;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'AboutPage',
        '@id': `${SITE_ORIGIN}/about#aboutpage`,
        name: `من نحن - ${SITE_NAME_AR}`,
        description: desc,
        url: `${SITE_ORIGIN}/about`,
        inLanguage: 'ar',
        isPartOf: {
          '@id': `${SITE_ORIGIN}/#website`,
        },
        about: PUBLISHER_REF,
        mainEntity: PUBLISHER_REF,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'من نحن', item: `${SITE_ORIGIN}/about` },
        ],
      },
    ],
  };
}

export function buildFounderSchema(): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        '@id': `${FOUNDER_PROFILE_URL}#profilepage`,
        url: FOUNDER_PROFILE_URL,
        name: `${FOUNDER_FULL_NAME} - ${FOUNDER_ROLE}`,
        description: FOUNDER_DESCRIPTION,
        inLanguage: 'ar',
        isPartOf: {
          '@id': `${SITE_ORIGIN}/#website`,
        },
        about: PUBLISHER_REF,
        mainEntity: FOUNDER_REF,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${SITE_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'من نحن', item: `${SITE_ORIGIN}/about` },
          { '@type': 'ListItem', position: 3, name: FOUNDER_FULL_NAME, item: FOUNDER_PROFILE_URL },
        ],
      },
    ],
  };
}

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
  const desc = cleanMetaText(description, 220) || DEFAULT_ORG_DESCRIPTION;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        ...PUBLISHER_ORG,
        description: desc,
      },
      { ...FOUNDER_PERSON_ENTITY },
      {
        '@type': 'WebSite',
        '@id': `${SITE_ORIGIN}/#website`,
        url: `${SITE_ORIGIN}/`,
        name: SITE_NAME_AR,
        alternateName: SITE_ALTERNATE_NAMES,
        description: desc,
        inLanguage: 'ar',
        publisher: PUBLISHER_REF,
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
        alternateName: ['مجلة المساحة الثقافية', 'مجلة المساحة الثقافية العراقية', 'Al-Masaha Magazine', 'ALMASAHA'],
        url: `${SITE_ORIGIN}/`,
        description: desc,
        inLanguage: 'ar',
        publisher: PUBLISHER_REF,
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
      '@id': `${SITE_ORIGIN}/#website`,
    },
    about: PUBLISHER_REF,
  };
}

export function buildArticleSchema(article: Article): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/article/${article.slug}`);
  const isPoem = article.kind === 'poem';
  const isNews = article.category?.slug === 'news';
  const isIraqiPoem = isPoem && isIraqiPopularPoem(article);
  const schemaType = isPoem
    ? 'CreativeWork'
    : isNews
    ? 'NewsArticle'
    : article.kind === 'investigation' || article.kind === 'dossier'
    ? 'Article'
    : 'BlogPosting';

  const desc = cleanMetaText(
    article.seo_description || article.excerpt || article.subtitle || article.body_text,
    200
  );

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    [isPoem ? 'name' : 'headline']: article.seo_title || article.title,
    description: desc || DEFAULT_META_DESCRIPTION,
    inLanguage: 'ar',
    url,
    publisher: PUBLISHER_REF,
    isPartOf: {
      '@id': `${SITE_ORIGIN}/#website`,
    },
    author: article.author
      ? {
          '@type': 'Person',
          name: article.author.display_name,
          url: buildCanonicalUrl(`/author/${article.author.slug}`),
        }
      : PUBLISHER_REF,
  };

  if (isPoem) {
    schema.genre = isIraqiPoem
      ? ['الشعر الشعبي العراقي', article.poetry_type || 'قصيدة شعبية'].filter(Boolean)
      : ['الشعر العربي', article.poetry_type || 'قصيدة'].filter(Boolean);
    schema.headline = article.seo_title || article.title;
  }

  const coverUrl = resolveAbsoluteImageUrl(article.cover_image_url);
  schema.image = [coverUrl || DEFAULT_OG_IMAGE];

  if (article.published_at) schema.datePublished = article.published_at;
  if (article.updated_at || article.published_at) {
    schema.dateModified = article.updated_at || article.published_at;
  }
  if (article.category?.name_ar) {
    if (!isPoem) schema.articleSection = article.category.name_ar;
    else schema.keywords = article.category.name_ar;
  }

  const breadcrumbs: Array<{ name: string; path: string }> = [
    { name: 'الرئيسية', path: '/' },
  ];
  if (isIraqiPoem) {
    breadcrumbs.push({ name: 'الشعر الشعبي العراقي', path: '/iraqi-poetry' });
  } else if (article.category?.slug && article.category?.name_ar) {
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
  const desc = cleanMetaText(author.bio || author.literary_biography, 200);
  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${url}#person`,
    name: author.display_name,
    url,
    jobTitle: author.title || (author.is_poet ? 'شاعر مساهم' : 'كاتب مساهم'),
    description: desc || undefined,
    worksFor: PUBLISHER_REF,
  };
  const avatarUrl = resolveAbsoluteImageUrl(author.avatar_url);
  if (avatarUrl) {
    person.image = avatarUrl;
  }
  if (author.website_url && /^https?:\/\//i.test(author.website_url)) {
    person.sameAs = [author.website_url];
  }

  const profilePage: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': url,
    url,
    name: `${author.display_name} - ${SITE_NAME_AR}`,
    description: desc || `صفحة الكاتب ${author.display_name} في ${SITE_NAME_AR}.`,
    inLanguage: 'ar',
    isPartOf: {
      '@id': `${SITE_ORIGIN}/#website`,
    },
    mainEntity: person,
  };

  return [
    profilePage,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'الكتّاب', path: '/authors' },
      { name: author.display_name, path: `/author/${author.slug}` },
    ]),
  ];
}

export function buildVideoSchema(video: VideoItem): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/video/${video.slug}`);
  const displayName = video.seo_title_ar?.trim() || video.title;
  const description =
    cleanMetaText(video.seo_description || video.description, 200) || displayName;
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: displayName,
    description,
    inLanguage: 'ar',
    url,
    publisher: PUBLISHER_REF,
    isPartOf: {
      '@id': `${SITE_ORIGIN}/#website`,
    },
  };
  if (video.title_en?.trim()) {
    schema.alternateName = video.title_en.trim();
  }
  if (video.video_section?.name_ar?.trim()) {
    schema.genre = video.video_section.name_ar.trim();
  }
  if (video.production_year && video.production_year >= 1900 && video.production_year <= 2100) {
    schema.dateCreated = String(video.production_year);
  }
  const thumbUrl = resolveAbsoluteImageUrl(video.cover_image_url);
  schema.thumbnailUrl = [thumbUrl || DEFAULT_OG_IMAGE];
  if (video.published_at) schema.uploadDate = video.published_at;
  if (video.duration_seconds && video.duration_seconds > 0) {
    const mins = Math.floor(video.duration_seconds / 60);
    const secs = Math.floor(video.duration_seconds % 60);
    schema.duration = `PT${mins}M${secs}S`;
  }
  if (video.video_url) {
    if (video.embed_provider === 'youtube' || video.embed_provider === 'vimeo') {
      schema.embedUrl = video.video_url;
    } else if (/^https?:\/\//i.test(video.video_url)) {
      schema.contentUrl = video.video_url;
    }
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

export function buildPodcastEpisodeSchema(episode: {
  slug: string;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  duration_seconds?: number | null;
  show?: { title?: string | null; cover_image_url?: string | null } | null;
}): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/podcast/${episode.slug}`);
  const imgUrl = resolveAbsoluteImageUrl(episode.cover_image_url || episode.show?.cover_image_url);
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'PodcastEpisode',
    name: episode.title,
    description:
      cleanMetaText(episode.description, 200) ||
      `استمع إلى حلقة «${episode.title}» من بودكاست ${SITE_NAME_AR}.`,
    inLanguage: 'ar',
    url,
    image: imgUrl || DEFAULT_OG_IMAGE,
    publisher: PUBLISHER_REF,
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
  };
  if (episode.published_at) schema.datePublished = episode.published_at;
  if (episode.duration_seconds && episode.duration_seconds > 0) {
    const mins = Math.floor(episode.duration_seconds / 60);
    const secs = Math.floor(episode.duration_seconds % 60);
    schema.timeRequired = `PT${mins}M${secs}S`;
  }
  if (episode.show?.title) {
    schema.partOfSeries = {
      '@type': 'PodcastSeries',
      name: episode.show.title,
      url: buildCanonicalUrl('/podcasts'),
    };
  }
  return [
    schema,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'البودكاست', path: '/podcasts' },
      { name: episode.title, path: `/podcast/${episode.slug}` },
    ]),
  ];
}

export function buildAudioWorkSchema(work: {
  slug: string;
  title: string;
  description?: string | null;
  cover_image_url?: string | null;
  published_at?: string | null;
  duration_seconds?: number | null;
  performer_name?: string | null;
  poet_name?: string | null;
}): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/audio/${work.slug}`);
  const imgUrl = resolveAbsoluteImageUrl(work.cover_image_url);
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'AudioObject',
    name: work.title,
    description:
      cleanMetaText(work.description, 200) ||
      `استمع إلى «${work.title}» في قسم الأغاني والشعر الصوتي ب${SITE_NAME_AR}.`,
    inLanguage: 'ar',
    url,
    thumbnailUrl: imgUrl || DEFAULT_OG_IMAGE,
    publisher: PUBLISHER_REF,
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
  };
  if (work.published_at) schema.uploadDate = work.published_at;
  if (work.duration_seconds && work.duration_seconds > 0) {
    const mins = Math.floor(work.duration_seconds / 60);
    const secs = Math.floor(work.duration_seconds % 60);
    schema.duration = `PT${mins}M${secs}S`;
  }
  const creatorName = work.performer_name?.trim() || work.poet_name?.trim();
  if (creatorName) {
    schema.author = { '@type': 'Person', name: creatorName };
  }
  return [
    schema,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'الأغاني والشعر الصوتي', path: '/audio' },
      { name: work.title, path: `/audio/${work.slug}` },
    ]),
  ];
}

export function buildPoetSchema(poet: {
  slug: string;
  full_name: string;
  english_name?: string | null;
  country?: string | null;
  era?: string | null;
  poetic_school?: string | null;
  short_bio?: string | null;
  literary_biography?: string | null;
  avatar_url?: string | null;
  updated_at?: string | null;
}): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/poet/${poet.slug}`);
  const desc =
    cleanMetaText(poet.short_bio || poet.literary_biography, 200) ||
    `السيرة الأدبية والدواوين والقصائد للشاعر ${poet.full_name} في موسوعة الشعراء بمجلة المساحة.`;
  const avatarUrl = resolveAbsoluteImageUrl(poet.avatar_url);
  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${url}#person`,
    name: poet.full_name,
    url,
    jobTitle: 'شاعر',
    description: desc,
  };
  if (poet.english_name) person.alternateName = poet.english_name;
  if (avatarUrl) person.image = avatarUrl;
  if (poet.country) person.nationality = { '@type': 'Country', name: poet.country };
  const knows = [poet.era, poet.poetic_school, 'الشعر العربي'].filter(Boolean);
  if (knows.length > 0) person.knowsAbout = knows;

  const profilePage: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': url,
    url,
    name: `${poet.full_name} — موسوعة الشعراء | ${SITE_NAME_AR}`,
    description: desc,
    inLanguage: 'ar',
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    mainEntity: person,
  };
  if (poet.updated_at) profilePage.dateModified = poet.updated_at;

  return [
    profilePage,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'موسوعة الشعراء', path: '/poets' },
      { name: poet.full_name, path: `/poet/${poet.slug}` },
    ]),
  ];
}

export function buildFigureSchema(figure: {
  slug: string;
  full_name: string;
  english_name?: string | null;
  primary_role?: string | null;
  nationality?: string | null;
  short_bio?: string | null;
  biography?: string | null;
  avatar_url?: string | null;
  updated_at?: string | null;
}): Array<Record<string, unknown>> {
  const url = buildCanonicalUrl(`/figure/${figure.slug}`);
  const desc =
    cleanMetaText(figure.short_bio || figure.biography, 200) ||
    `الملف الموسوعي والسيرة الذاتية والأعمال لـ ${figure.full_name} في مجلة المساحة.`;
  const avatarUrl = resolveAbsoluteImageUrl(figure.avatar_url);
  const person: Record<string, unknown> = {
    '@type': 'Person',
    '@id': `${url}#person`,
    name: figure.full_name,
    url,
    description: desc,
  };
  if (figure.english_name) person.alternateName = figure.english_name;
  if (figure.primary_role) person.jobTitle = figure.primary_role;
  if (avatarUrl) person.image = avatarUrl;
  if (figure.nationality) person.nationality = { '@type': 'Country', name: figure.nationality };

  const profilePage: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': url,
    url,
    name: `${figure.full_name} — موسوعة الشخصيات | ${SITE_NAME_AR}`,
    description: desc,
    inLanguage: 'ar',
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    mainEntity: person,
  };
  if (figure.updated_at) profilePage.dateModified = figure.updated_at;

  return [
    profilePage,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: 'موسوعة الشخصيات', path: '/figures' },
      { name: figure.full_name, path: `/figure/${figure.slug}` },
    ]),
  ];
}

export function buildWorkSchema(
  work: {
    id: string;
    title: string;
    short_description?: string | null;
    work_type?: string | null;
    release_year?: string | number | null;
  },
  owner: { slug?: string | null; full_name?: string | null } | null,
  ownerType: 'poet' | 'figure'
): Array<Record<string, unknown>> {
  const isPoet = ownerType === 'poet';
  const path = isPoet ? `/poets/work/${work.id}` : `/figures/work/${work.id}`;
  const url = buildCanonicalUrl(path);
  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    '@id': url,
    name: work.title,
    description:
      cleanMetaText(work.short_description, 200) ||
      `بطاقة عمل «${work.title}» ضمن ${isPoet ? 'موسوعة الشعراء' : 'موسوعة الشخصيات'} في ${SITE_NAME_AR}.`,
    url,
    inLanguage: 'ar',
    isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
    publisher: PUBLISHER_REF,
  };
  if (work.work_type) schema.genre = work.work_type;
  if (work.release_year) schema.datePublished = String(work.release_year);
  if (owner?.full_name) {
    schema.author = {
      '@type': 'Person',
      name: owner.full_name,
      ...(owner.slug ? { url: buildCanonicalUrl(`/${isPoet ? 'poet' : 'figure'}/${owner.slug}`) } : {}),
    };
  }
  return [
    schema,
    buildBreadcrumbSchema([
      { name: 'الرئيسية', path: '/' },
      { name: isPoet ? 'موسوعة الشعراء' : 'موسوعة الشخصيات', path: isPoet ? '/poets' : '/figures' },
      ...(owner?.full_name && owner.slug
        ? [{ name: owner.full_name, path: `/${isPoet ? 'poet' : 'figure'}/${owner.slug}` }]
        : []),
      { name: work.title, path },
    ]),
  ];
}


