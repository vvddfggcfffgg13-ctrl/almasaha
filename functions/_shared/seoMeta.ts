/**
 * Shared server-side SEO & Open Graph / Twitter Card HTML injector
 * for Cloudflare Pages Functions.
 *
 * Ensures non-JS link preview scrapers (WhatsApp, Telegram, Facebook, X)
 * receive exact page-specific title, description, canonical URL, and image
 * (article/poem cover, author avatar, video cover, or official magazine card).
 *
 * Uses ONLY the public Supabase anon key (never service_role).
 */

export interface SeoEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SITE_URL?: string;
}

export interface PageMetaPayload {
  title: string;
  description: string;
  canonicalUrl: string;
  imageUrl?: string;
  imageAlt?: string;
  type?: 'website' | 'article' | 'profile';
  isDefaultImage?: boolean;
  publishedTime?: string | null;
  modifiedTime?: string | null;
  authorName?: string | null;
  twitterImageUrl?: string;
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>> | null;
}

export const DEFAULT_ORIGIN = 'https://almasaha.pages.dev';
export const SITE_NAME_FULL = 'مجلة المساحة | ALMASAHA';
export const DEFAULT_DESCRIPTION =
  'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';
export const FOUNDER_FULL_NAME = 'مصطفى ناظم محمد';
export const FOUNDER_ROLE = 'مؤسس ومدير مجلة المساحة الثقافية';
export const FOUNDER_SEO_TITLE = 'مصطفى ناظم محمد | مؤسس ومدير مجلة المساحة';
export const FOUNDER_SEO_DESCRIPTION =
  'مصطفى ناظم محمد، مؤسس ومدير مجلة المساحة الثقافية، مجلة ثقافية فكرية معاصرة عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';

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
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (/^http:\/\//i.test(trimmed)) return trimmed;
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
  return html.replace('</head>', `  ${tag}\n  </head>`);
}

export function removeMetaTag(html: string, attr: 'name' | 'property', key: string): string {
  const regex = new RegExp(
    `\\s*<meta\\s+[^>]*${attr}=["']${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`,
    'gi'
  );
  return html.replace(regex, '');
}

export function injectSeoMeta(html: string, meta: PageMetaPayload): string {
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
  const twitterImage = meta.twitterImageUrl || (meta.isDefaultImage !== false && !meta.imageUrl
    ? `${origin}/twitter-card.png`
    : ogImage);
  const imageAlt = meta.imageAlt || meta.title;
  const ogType = meta.type || 'website';

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = replaceOrInsertMeta(out, 'name', 'description', meta.description);

  const canonicalTag = `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(out)) {
    out = out.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, canonicalTag);
  } else {
    out = out.replace('</head>', `  ${canonicalTag}\n  </head>`);
  }

  const alternateTag = `<link rel="alternate" hreflang="ar" href="${escapeHtml(meta.canonicalUrl)}" />`;
  if (/<link\s+[^>]*rel=["']alternate["'][^>]*hreflang=["']ar["'][^>]*>/i.test(out)) {
    out = out.replace(/<link\s+[^>]*rel=["']alternate["'][^>]*hreflang=["']ar["'][^>]*>/i, alternateTag);
  }

  out = replaceOrInsertMeta(out, 'property', 'og:type', ogType);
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
    if (meta.authorName) {
      out = replaceOrInsertMeta(out, 'property', 'article:author', meta.authorName);
    }
  }

  out = replaceOrInsertMeta(out, 'name', 'twitter:card', 'summary_large_image');
  out = replaceOrInsertMeta(out, 'name', 'twitter:title', meta.title);
  out = replaceOrInsertMeta(out, 'name', 'twitter:description', meta.description);
  out = replaceOrInsertMeta(out, 'name', 'twitter:image', twitterImage);
  out = replaceOrInsertMeta(out, 'name', 'twitter:image:alt', imageAlt);

  if (meta.jsonLd) {
    const safeJson = JSON.stringify(meta.jsonLd).replace(/</g, '\\u003c');
    const scriptTag = `<script id="almasaha-page-ldjson" type="application/ld+json">${safeJson}</script>`;
    out = out.replace('</head>', `    ${scriptTag}\n  </head>`);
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
  meta: PageMetaPayload
): Promise<Response> {
  const res = await next();
  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('text/html')) {
    return res;
  }
  const html = await res.text();
  const updated = injectSeoMeta(html, meta);
  const headers = new Headers(res.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  return new Response(updated, {
    status: res.status,
    headers,
  });
}
