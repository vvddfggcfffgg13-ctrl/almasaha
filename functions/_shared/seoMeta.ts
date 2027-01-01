/**
 * Shared server-side SEO, Open Graph, Twitter Card, Schema.org JSON-LD,
 * and semantic <noscript> HTML injector for Cloudflare Pages Functions.
 *
 * Ensures search engines and AI citation crawlers that do not execute JavaScript
 * (as well as WhatsApp, Telegram, Facebook, X link scrapers) receive accurate
 * page-specific metadata, structured data, and readable semantic HTML.
 *
 * Uses ONLY the public Supabase anon key (never service_role).
 */

export interface SeoEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SITE_URL?: string;
  GOOGLE_SITE_VERIFICATION?: string;
  BING_SITE_VERIFICATION?: string;
  YANDEX_VERIFICATION?: string;
}

export interface PageMetaPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl?: string;
  imageAlt?: string;
  type?: 'website' | 'article' | 'profile';
  isDefaultImage?: boolean;
  robots?: string;
  keywords?: string[];
  publishedTime?: string | null;
  modifiedTime?: string | null;
  section?: string | null;
  authorName?: string | null;
  twitterImageUrl?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
  /** Semantic HTML injected into <noscript id="almasaha-noscript"> for non-JS crawlers */
  noscriptHtml?: string;
}

export const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
export const SITE_NAME_AR = 'مجلة المساحة';
export const SITE_NAME_FULL = 'مجلة المساحة | ALMASAHA';
export const DEFAULT_DESCRIPTION =
  'مجلة ثقافية أدبية عراقية إلكترونية تُعنى بالأدب والشعر والثقافة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';
export const SITE_ALTERNATE_NAMES = [
  SITE_NAME_FULL,
  'مجلة المساحة الثقافية',
  'مجلة المساحة الثقافية العراقية',
  'Al-Masaha Magazine',
  'ALMASAHA',
  'المساحة',
];
export const OFFICIAL_EMAIL = 'fdm42143@gmail.com';
export const FOUNDER_FULL_NAME = 'مصطفى ناظم محمد';
export const FOUNDER_ROLE = 'مؤسس ومطور ومدير تحرير مجلة المساحة';
export const FOUNDER_ATTRIBUTION =
  'تأسيس وتطوير وإدارة: مصطفى ناظم محمد — طالب لغة عربية ومطور ويب';
export const FOUNDER_SEO_TITLE = 'مصطفى ناظم محمد - مؤسس ومطور ومدير تحرير مجلة المساحة';
export const FOUNDER_SEO_DESCRIPTION =
  'مصطفى ناظم محمد، مؤسس ومطور ومدير تحرير مجلة المساحة، وطالب بكالوريوس لغة عربية في العراق، يمتلك مهارات في تطوير المواقع والأدب العربي وإدارة المشاريع الثقافية.';
export const FOUNDER_KNOWS_ABOUT = [
  'تطوير المواقع',
  'الأدب العربي',
  'الشعر العربي',
  'إدارة المشاريع الثقافية',
  'اللغة العربية',
];
export const AUDIO_WORKS_SHOW_SLUG = 'songs-and-audio-poetry';

function extractHostname(raw?: string): string {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return '';
  try {
    return new URL(cleaned).hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function resolveOrigin(env?: SeoEnv): string {
  const supabaseUrl = (env?.SUPABASE_URL ?? env?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const raw = (env?.VITE_SITE_URL ?? '').trim().replace(/\/+$/, '');
  const host = extractHostname(raw);
  const supabaseHost = extractHostname(supabaseUrl);
  if (
    raw &&
    /^https:\/\//i.test(raw) &&
    host &&
    !host.includes('example.com') &&
    !host.includes('localhost') &&
    !host.includes('127.0.0.1') &&
    !host.includes('0.0.0.0') &&
    !host.endsWith('.supabase.co') &&
    !host.endsWith('.supabase.in') &&
    (!supabaseHost || host !== supabaseHost)
  ) {
    return raw;
  }
  return DEFAULT_ORIGIN;
}

export function resolveAbsoluteImageUrl(origin: string, image?: string | null): string {
  const trimmed = (image ?? '').trim();
  if (!trimmed) return '';
  if (/^https:\/\//i.test(trimmed) || /^http:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return '';
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function inferImageMime(url?: string | null): string {
  const clean = (url ?? '').split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  return '';
}

export function cleanText(text?: string | null, maxLength = 160): string {
  if (!text) return '';
  const plain = text
    .replace(/<!--ALMASAHA_AUDIO_META:[\s\S]*?-->/g, ' ')
    .replace(/\|\|\|/g, ' … ')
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
 * Generates clean Arabic SEO keywords (including diacritic/hamza-normalized variants
 * for search discovery ONLY — never modifies displayed literary text or poem verses).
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

export function buildOrganizationLd(origin: string): Record<string, unknown> {
  return {
    '@type': 'NewsMediaOrganization',
    '@id': `${origin}/#organization`,
    name: SITE_NAME_AR,
    alternateName: SITE_ALTERNATE_NAMES,
    url: `${origin}/`,
    email: OFFICIAL_EMAIL,
    description: DEFAULT_DESCRIPTION,
    knowsLanguage: 'ar',
    logo: {
      '@type': 'ImageObject',
      '@id': `${origin}/#logo`,
      url: `${origin}/icon-512.png`,
      contentUrl: `${origin}/icon-512.png`,
      width: 512,
      height: 512,
      caption: SITE_NAME_FULL,
    },
    image: `${origin}/og-image.png`,
    founder: { '@id': `${origin}/#founder` },
    editor: { '@id': `${origin}/#founder` },
  };
}

export function buildFounderPersonLd(origin: string): Record<string, unknown> {
  return {
    '@type': 'Person',
    '@id': `${origin}/#founder`,
    name: FOUNDER_FULL_NAME,
    jobTitle: FOUNDER_ROLE,
    url: `${origin}/founder`,
    description: FOUNDER_SEO_DESCRIPTION,
    nationality: {
      '@type': 'Country',
      name: 'العراق',
    },
    knowsAbout: FOUNDER_KNOWS_ABOUT,
    worksFor: { '@id': `${origin}/#organization` },
    affiliation: { '@id': `${origin}/#organization` },
  };
}

export function buildBreadcrumbLd(
  origin: string,
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.path === '/' ? `${origin}/` : `${origin}${item.path}`,
    })),
  };
}

export function renderNoscriptNav(origin: string): string {
  return `<nav aria-label="روابط مجلة المساحة">
  <a href="${escapeHtml(origin)}/">الرئيسية</a> |
  <a href="${escapeHtml(origin)}/categories">الأقسام</a> |
  <a href="${escapeHtml(origin)}/poetry">الشعر الفصيح</a> |
  <a href="${escapeHtml(origin)}/iraqi-poetry">الشعر الشعبي العراقي</a> |
  <a href="${escapeHtml(origin)}/poets">موسوعة الشعراء</a> |
  <a href="${escapeHtml(origin)}/figures">موسوعة الشخصيات</a> |
  <a href="${escapeHtml(origin)}/videos">المرئيات</a> |
  <a href="${escapeHtml(origin)}/authors">الكتّاب</a> |
  <a href="${escapeHtml(origin)}/about">من نحن</a> |
  <a href="${escapeHtml(origin)}/founder">المؤسس والمدير</a> |
  <a href="${escapeHtml(origin)}/editorial-board">هيئة التحرير</a> |
  <a href="${escapeHtml(origin)}/editorial-policy">سياسة النشر</a> |
  <a href="${escapeHtml(origin)}/submit-poem">تقديم قصيدة</a> |
  <a href="${escapeHtml(origin)}/join">انضم إلى المساحة</a> |
  <a href="${escapeHtml(origin)}/contact">اتصل بنا</a> |
  <a href="${escapeHtml(origin)}/sitemap-index.xml">خريطة الموقع</a> |
  <a href="${escapeHtml(origin)}/rss.xml">RSS</a>
</nav>`;
}

export function textToSafeParagraphs(raw?: string | null, maxParagraphs = 12): string {
  if (!raw) return '';
  return raw
    .replace(/<!--ALMASAHA_AUDIO_META:[\s\S]*?-->/g, '')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\|\|\|/g, ' / ').replace(/<[^>]*>/g, '').trim())
    .filter(Boolean)
    .slice(0, maxParagraphs)
    .map((p) => `  <p>${escapeHtml(p)}</p>`)
    .join('\n');
}

export function replaceOrInsertMeta(
  html: string,
  attr: 'name' | 'property',
  key: string,
  content: string
): string {
  const safeContent = escapeHtml(content);
  const regex = new RegExp(
    `<meta\\s+[^>]*${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'i'
  );
  const tag = `<meta ${attr}="${key}" content="${safeContent}" />`;
  if (regex.test(html)) {
    return html.replace(regex, tag);
  }
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

export function removeMetaTag(html: string, attr: 'name' | 'property', key: string): string {
  const regex = new RegExp(
    `\\s*<meta\\s+[^>]*${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'gi'
  );
  return html.replace(regex, '');
}

export function injectSeoMeta(html: string, meta: PageMetaPayload, env?: SeoEnv): string {
  let out = html;
  const safeTitle = escapeHtml(meta.title);
  const origin = (() => {
    try {
      return new URL(meta.canonicalUrl).origin;
    } catch {
      return DEFAULT_ORIGIN;
    }
  })();

  const ogImage = meta.imageUrl || `${origin}/og-image.png`;
  const secureOgImage = ogImage.replace(/^http:\/\//i, 'https://');
  const twitterImage =
    meta.twitterImageUrl ||
    (meta.isDefaultImage !== false && !meta.imageUrl ? `${origin}/twitter-card.png` : ogImage);
  const imageAlt = meta.imageAlt || meta.title;
  const ogType = meta.type || 'website';

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = replaceOrInsertMeta(out, 'name', 'description', meta.description);

  if (meta.keywords && meta.keywords.length > 0) {
    out = replaceOrInsertMeta(out, 'name', 'keywords', meta.keywords.join(', '));
  }

  out = replaceOrInsertMeta(
    out,
    'name',
    'robots',
    meta.robots || 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
  );

  // Optional search engine verification meta tags (emitted ONLY when real env values exist)
  const googleVerify = (env?.GOOGLE_SITE_VERIFICATION ?? '').trim();
  const bingVerify = (env?.BING_SITE_VERIFICATION ?? '').trim();
  const yandexVerify = (env?.YANDEX_VERIFICATION ?? '').trim();
  if (googleVerify) {
    out = replaceOrInsertMeta(out, 'name', 'google-site-verification', googleVerify);
  }
  if (bingVerify) {
    out = replaceOrInsertMeta(out, 'name', 'msvalidate.01', bingVerify);
  }
  if (yandexVerify) {
    out = replaceOrInsertMeta(out, 'name', 'yandex-verification', yandexVerify);
  }

  const canonicalTag = `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(out)) {
    out = out.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, canonicalTag);
  } else {
    out = out.replace('</head>', `    ${canonicalTag}\n  </head>`);
  }

  const alternateTag = `<link rel="alternate" hreflang="ar" href="${escapeHtml(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']alternate["'][^>]*hreflang=["']ar["'][^>]*>/i.test(out)) {
    out = out.replace(
      /<link\s+[^>]*rel=["']alternate["'][^>]*hreflang=["']ar["'][^>]*>/i,
      alternateTag
    );
  }

  out = replaceOrInsertMeta(out, 'property', 'og:type', ogType);
  out = replaceOrInsertMeta(out, 'property', 'og:locale', 'ar_IQ');
  out = replaceOrInsertMeta(out, 'property', 'og:locale:alternate', 'ar_AR');
  out = replaceOrInsertMeta(out, 'property', 'og:site_name', SITE_NAME_AR);
  out = replaceOrInsertMeta(out, 'property', 'og:title', meta.title);
  out = replaceOrInsertMeta(out, 'property', 'og:description', meta.description);
  out = replaceOrInsertMeta(out, 'property', 'og:url', meta.canonicalUrl);
  out = replaceOrInsertMeta(out, 'property', 'og:image', ogImage);
  out = replaceOrInsertMeta(out, 'property', 'og:image:secure_url', secureOgImage);
  out = replaceOrInsertMeta(out, 'property', 'og:image:alt', imageAlt);

  if (meta.imageUrl && meta.isDefaultImage === false) {
    out = removeMetaTag(out, 'property', 'og:image:width');
    out = removeMetaTag(out, 'property', 'og:image:height');
    const inferredMime = inferImageMime(meta.imageUrl);
    if (inferredMime) {
      out = replaceOrInsertMeta(out, 'property', 'og:image:type', inferredMime);
    } else {
      out = removeMetaTag(out, 'property', 'og:image:type');
    }
  } else {
    out = replaceOrInsertMeta(out, 'property', 'og:image:type', 'image/png');
    out = replaceOrInsertMeta(out, 'property', 'og:image:width', '1200');
    out = replaceOrInsertMeta(out, 'property', 'og:image:height', '630');
  }

  if (ogType === 'article') {
    if (meta.publishedTime) {
      out = replaceOrInsertMeta(out, 'property', 'article:published_time', meta.publishedTime);
    }
    if (meta.modifiedTime) {
      out = replaceOrInsertMeta(out, 'property', 'article:modified_time', meta.modifiedTime);
    }
    if (meta.section) {
      out = replaceOrInsertMeta(out, 'property', 'article:section', meta.section);
    }
    if (meta.authorName) {
      out = replaceOrInsertMeta(out, 'property', 'article:author', meta.authorName);
    }
  }

  out = replaceOrInsertMeta(out, 'name', 'twitter:card', 'summary_large_image');
  out = replaceOrInsertMeta(out, 'name', 'twitter:title', meta.title);
  out = replaceOrInsertMeta(out, 'name', 'twitter:description', meta.description);
  out = replaceOrInsertMeta(out, 'name', 'twitter:image', twitterImage);
  out = replaceOrInsertMeta(out, 'name', 'twitter:image:alt', imageAlt);

  // Replace existing page JSON-LD cleanly instead of duplicating
  out = out.replace(/<script\s+id=["']almasaha-page-ldjson["'][^>]*>[\s\S]*?<\/script>/i, '');
  if (meta.jsonLd) {
    const safeJson = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');
    const scriptTag = `<script id="almasaha-page-ldjson" type="application/ld+json">${safeJson}</script>`;
    out = out.replace('</head>', `    ${scriptTag}\n  </head>`);
  }

  // Sync the single pre-hydration semantic <h1> inside #root (replaced on React mount)
  const noscriptH1Match = meta.noscriptHtml?.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const safePreRenderHeading = noscriptH1Match
    ? noscriptH1Match[1].replace(/<[^>]*>/g, '').trim()
    : escapeHtml(meta.title);
  if (/<h1\s+id=["']almasaha-prerender-h1["'][^>]*>[\s\S]*?<\/h1>/i.test(out)) {
    out = out.replace(
      /<h1\s+id=["']almasaha-prerender-h1["'][^>]*>[\s\S]*?<\/h1>/i,
      `<h1 id="almasaha-prerender-h1" class="sr-only" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;">${safePreRenderHeading}</h1>`
    );
  }

  // Inject page-specific semantic <noscript> content for non-JS search/AI crawlers
  // Convert any inner <h1> to <h2> to guarantee a single <h1> in the entire HTML document
  if (meta.noscriptHtml) {
    const normalizedNoscript = meta.noscriptHtml
      .replace(/<h1(\s[^>]*)?>/gi, '<h2$1>')
      .replace(/<\/h1>/gi, '</h2>');
    const block = `<noscript id="almasaha-noscript">\n${normalizedNoscript}\n    </noscript>`;
    if (/<noscript\s+id=["']almasaha-noscript["']>[\s\S]*?<\/noscript>/i.test(out)) {
      out = out.replace(/<noscript\s+id=["']almasaha-noscript["']>[\s\S]*?<\/noscript>/i, block);
    } else {
      out = out.replace('</body>', `    ${block}\n  </body>`);
    }
  }

  return out;
}

export async function fetchPublicSupabaseRow<T>(
  env: SeoEnv,
  pathAndQuery: string
): Promise<T | null> {
  const supabaseUrl = (env?.SUPABASE_URL ?? env?.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (env?.SUPABASE_ANON_KEY ?? env?.VITE_SUPABASE_ANON_KEY ?? '').trim();
  if (
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes('YOUR_PROJECT_ID') ||
    supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY')
  ) {
    return null;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${supabaseUrl}/rest/v1/${pathAndQuery}`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows.length > 0 ? (rows[0] as T) : null;
  } catch {
    return null;
  }
}

export async function rewriteHtmlResponse(
  next: () => Promise<Response>,
  meta: PageMetaPayload,
  env?: SeoEnv
): Promise<Response> {
  const res = await next();
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('text/html')) {
    return res;
  }
  const html = await res.text();
  const updated = injectSeoMeta(html, meta, env);
  const headers = new Headers(res.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(updated, {
    status: res.status,
    headers,
  });
}
