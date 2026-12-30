/**
 * Safe RSS 2.0 & Atom XML fetcher and parser + optional real news search fallback
 * for ALMASAHA NEWS.
 *
 * STRICT DATE RULE:
 *   - NEVER defaults missing or unparseable pubDate to new Date().
 *   - Returns pubDate: null when original publish timestamp is absent or invalid.
 *   - Extracts updatedAt separately so republished old news cannot spoof new dates.
 *
 * SECURITY:
 *   - Strict SSRF protection (blocks loopback, private RFC1918, and link-local hosts).
 *   - Timeout handling, HTML entity decoding, and safe topic-linked image extraction.
 */

import { sanitizeNewsImageUrl } from '../../../src/lib/newsMediaSanitizer.ts';
import type { NewsSearchProviderConfig } from '../../../src/lib/newsTypes.ts';

export function computeBackoffWithJitterMs(
  attemptIndex: number,
  baseMs = 500,
  maxMs = 4500
): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, attemptIndex)));
  const jitter = Math.floor(Math.random() * Math.max(100, Math.floor(exp * 0.45)));
  return Math.min(maxMs + jitter, exp + jitter);
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface ParsedRssItem {
  guid: string;
  title: string;
  link: string;
  description: string;
  content: string;
  /** STRICT original publish timestamp (ISO string), or null if absent/invalid. NEVER faked! */
  pubDate: string | null;
  /** Separate updated/modified timestamp if feed supplies it (never used as publishedAt). */
  updatedAt: string | null;
  imageUrl: string | null;
  /** Video URLs or embed URLs declared in RSS media tags/enclosures/content (validated later). */
  videoCandidates?: string[];
  sourceNameOverride?: string;
}

export interface RssFetchResult {
  ok: boolean;
  latencyMs: number;
  items: ParsedRssItem[];
  error: string | null;
  feedTitle: string | null;
  httpStatus?: number;
}

export interface SearchFallbackResult {
  configured: boolean;
  ok: boolean;
  provider: 'none' | 'gnews' | 'newsapi';
  items: ParsedRssItem[];
  error: string | null;
  latencyMs: number;
}

/**
 * Validates that a user/admin-supplied RSS URL uses http(s) and does not point to
 * loopback, private RFC1918 networks, or cloud metadata endpoints.
 */
export function validateSafeExternalUrl(rawUrl: string): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('رابط المصدر فارغ.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('صيغة الرابط غير صالحة.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('يُسمح فقط بروابط http أو https.');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^169\.254\./.test(host)
  ) {
    throw new Error('غير مسموح بالوصول إلى عناوين داخلية أو محلية.');
  }
  return parsed;
}

function decodeXmlEntities(str: string): string {
  return (str || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&amp;/g, '&');
}

function stripHtml(html: string): string {
  return decodeXmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Converts HTML blocks into clean plain text preserving paragraphs (\n\n) and ## subheadings. */
export function extractStructuredHtmlText(html: string): string {
  const decoded = decodeXmlEntities(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<h([2-4])(?:\s[^>]*)?>([\s\S]*?)<\/h\1>/gi, (_m, _lvl, inner) => {
      const clean = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return clean ? `\n\n## ${clean}\n\n` : '\n\n';
    })
    .replace(/<\/?(?:p|div|section|article|blockquote|li|tr|br)\b[^>]*\/?>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');

  return decoded
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0)
    .join('\n\n')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : '';
}

function extractAttr(block: string, tagName: string, attrName: string): string {
  const re = new RegExp(`<${tagName}[^>]*\\s${attrName}=["']([^"']+)["'][^>]*\\/?>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]).trim() : '';
}

function safeImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    // Skip obvious tracking pixels, logos, or audio/video files
    const lower = u.pathname.toLowerCase();
    if (/\.(mp3|mp4|webm|mov|wav|ogg|m3u8|svg|ico)(\?|$)/i.test(lower)) return null;
    if (/(pixel|tracker|spacer|1x1|blank\.gif|avatar-default)/i.test(lower)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function extractAtomAlternateLink(entry: string): string {
  const linkTags = entry.match(/<link\b[^>]*\/?>/gi) ?? [];
  let fallback = '';
  for (const tag of linkTags) {
    const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
    if (!hrefMatch?.[1]) continue;
    const href = decodeXmlEntities(hrefMatch[1]).trim();
    if (!href) continue;
    const relMatch = tag.match(/\brel=["']([^"']+)["']/i);
    const rel = (relMatch?.[1] || '').trim().toLowerCase();
    if (rel === 'alternate') return href;
    if (!rel && !fallback) fallback = href;
    if (
      rel &&
      !['self', 'enclosure', 'hub', 'replies', 'via', 'related', 'edit'].includes(rel) &&
      !fallback
    ) {
      fallback = href;
    }
  }
  return fallback || stripHtml(extractTag(entry, 'link'));
}

function extractImageEnclosureUrl(block: string): string {
  const tags = block.match(/<enclosure\b[^>]*\/?>/gi) ?? [];
  for (const tag of tags) {
    const urlM = tag.match(/\burl=["']([^"']+)["']/i);
    if (!urlM?.[1]) continue;
    const typeM = tag.match(/\btype=["']([^"']+)["']/i);
    const url = decodeXmlEntities(urlM[1]).trim();
    const isImageType = typeM ? /^image\//i.test(typeM[1].trim()) : false;
    const isNonImageType = typeM ? /^(audio|video|application)\//i.test(typeM[1].trim()) : false;
    if (isImageType || (!isNonImageType && /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(url))) {
      return url;
    }
  }
  return '';
}

function extractImageFromItem(block: string, rawDescription: string): string | null {
  const mediaUrl =
    extractAttr(block, 'media:content', 'url') ||
    extractAttr(block, 'media:thumbnail', 'url') ||
    extractImageEnclosureUrl(block);
  const safeMedia = safeImageUrl(sanitizeNewsImageUrl(mediaUrl));
  if (safeMedia) return safeMedia;
  const decoded = decodeXmlEntities(rawDescription);
  const imgMatch = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch?.[1]) {
    const safeImg = safeImageUrl(imgMatch[1]);
    if (safeImg) return safeImg;
  }
  return safeImageUrl(sanitizeNewsImageUrl(decoded));
}

function extractVideoCandidatesFromItem(block: string, rawHtml: string): string[] {
  const out: string[] = [];
  const push = (u: string | null | undefined) => {
    const clean = (u || '').trim();
    if (!clean || !/^https?:\/\//i.test(clean)) return;
    if (!out.includes(clean)) out.push(clean);
  };

  // <media:content url="..." medium="video" | type="video/...">
  const mediaTags = block.match(/<(?:media:content|enclosure)\b[^>]*\/?>/gi) ?? [];
  for (const tag of mediaTags) {
    const urlM = tag.match(/\burl=["']([^"']+)["']/i);
    const typeM = tag.match(/\btype=["']([^"']+)["']/i);
    const mediumM = tag.match(/\bmedium=["']([^"']+)["']/i);
    const cand = urlM ? decodeXmlEntities(urlM[1]) : '';
    const isVideo =
      (typeM && /^video\//i.test(typeM[1])) ||
      (mediumM && /^video$/i.test(mediumM[1])) ||
      /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(cand);
    if (isVideo) push(cand);
  }

  // Embedded <video>/<source>/<iframe> inside RSS content
  const decoded = decodeXmlEntities(rawHtml || '');
  const iframeSrcs = decoded.matchAll(/<iframe[^>]+src=["']([^"']+)["']/gi);
  for (const m of iframeSrcs) push(m[1]);
  const videoSrcs = decoded.matchAll(/<(?:video|source)[^>]+src=["']([^"']+)["']/gi);
  for (const m of videoSrcs) push(m[1]);

  return out.slice(0, 6);
}

function parseStrictIsoDate(raw: string | null | undefined): string | null {
  const clean = (raw || '').trim();
  if (!clean) return null;
  const ms = Date.parse(clean);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function parseRssOrAtomXml(xml: string, maxItems = 30): {
  feedTitle: string | null;
  items: ParsedRssItem[];
} {
  const cleanXml = (xml || '').trim();
  const isAtom = /<feed[\s>]/i.test(cleanXml) && !/<rss[\s>]/i.test(cleanXml);
  const feedTitleRaw = extractTag(cleanXml, 'title');
  const feedTitle = stripHtml(feedTitleRaw) || null;
  const items: ParsedRssItem[] = [];

  if (isAtom) {
    const entryMatches = cleanXml.match(/<entry[\s\S]*?<\/entry>/gi) ?? [];
    for (const entry of entryMatches.slice(0, maxItems)) {
      const title = stripHtml(extractTag(entry, 'title'));
      const link = extractAtomAlternateLink(entry);
      const guid = stripHtml(extractTag(entry, 'id')) || link || title;
      const summaryRaw = extractTag(entry, 'summary');
      const contentRaw = extractTag(entry, 'content');
      // STRICT: only trust <published> as original publish time; keep <updated> separate!
      const rawPublished = stripHtml(extractTag(entry, 'published'));
      const rawUpdated = stripHtml(extractTag(entry, 'updated'));

      if (!title || !link) continue;
      let validLink = '';
      try {
        validLink = validateSafeExternalUrl(link).toString();
      } catch {
        continue;
      }
      items.push({
        guid,
        title,
        link: validLink,
        description: stripHtml(summaryRaw).slice(0, 1200),
        content: extractStructuredHtmlText(contentRaw || summaryRaw).slice(0, 40_000),
        pubDate: parseStrictIsoDate(rawPublished),
        updatedAt: parseStrictIsoDate(rawUpdated),
        imageUrl: extractImageFromItem(entry, contentRaw || summaryRaw),
        videoCandidates: extractVideoCandidatesFromItem(entry, contentRaw || summaryRaw),
      });
    }
    return { feedTitle, items };
  }

  // RSS 2.0
  const itemMatches = cleanXml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  for (const item of itemMatches.slice(0, maxItems)) {
    const title = stripHtml(extractTag(item, 'title'));
    const link =
      stripHtml(extractTag(item, 'link')) || extractAttr(item, 'atom:link', 'href');
    const guid = stripHtml(extractTag(item, 'guid')) || link || title;
    const descRaw = extractTag(item, 'description');
    const contentRaw = extractTag(item, 'content:encoded') || descRaw;
    // STRICT: never default missing pubDate to Date.now()
    const rawPubDate =
      stripHtml(extractTag(item, 'pubDate')) ||
      stripHtml(extractTag(item, 'dc:date')) ||
      stripHtml(extractTag(item, 'published'));
    const rawUpdated =
      stripHtml(extractTag(item, 'atom:updated')) ||
      stripHtml(extractTag(item, 'dc:modified')) ||
      stripHtml(extractTag(item, 'updated'));

    if (!title || !link) continue;
    let validLink = '';
    try {
      validLink = validateSafeExternalUrl(link).toString();
    } catch {
      continue;
    }

    items.push({
      guid,
      title,
      link: validLink,
      description: stripHtml(descRaw).slice(0, 1200),
      content: extractStructuredHtmlText(contentRaw).slice(0, 40_000),
      pubDate: parseStrictIsoDate(rawPubDate),
      updatedAt: parseStrictIsoDate(rawUpdated),
      imageUrl: extractImageFromItem(item, contentRaw),
      videoCandidates: extractVideoCandidatesFromItem(item, contentRaw),
    });
  }

  return { feedTitle, items };
}

export async function fetchRssSource(
  rawUrl: string,
  opts?: { maxItems?: number; timeoutMs?: number; retries?: number; baseBackoffMs?: number }
): Promise<RssFetchResult> {
  const start = Date.now();
  let safeUrl: URL;
  try {
    safeUrl = validateSafeExternalUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      items: [],
      error: err instanceof Error ? err.message : 'رابط المصدر غير صالح.',
      feedTitle: null,
    };
  }

  const maxRetries = Math.max(0, Math.min(2, opts?.retries ?? 1));
  const baseBackoffMs = Math.max(100, opts?.baseBackoffMs ?? 450);
  const timeoutMs = opts?.timeoutMs ?? 12_000;

  let lastResult: RssFetchResult | null = null;

  let relaxedHeaders = false;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(safeUrl.toString(), {
        method: 'GET',
        headers: relaxedHeaders
          ? {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              Accept: '*/*',
            }
          : {
              'User-Agent': 'Mozilla/5.0 (compatible; ALMASAHA-Newsroom/2.3; +https://almasaha.pages.dev/news)',
              Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
              'Accept-Language': 'ar,en;q=0.8',
            },
        redirect: 'follow',
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 406 && !relaxedHeaders) {
          relaxedHeaders = true;
          // Retry immediately with permissive Accept header for strict feeds (e.g. Euronews)
          attempt -= 1;
          continue;
        }
        const retryableHttp = res.status === 429 || res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;
        const hint =
          res.status === 403
            ? ' (قد يكون الموقع محمياً بجدار ناري أو حماية بوت)'
            : res.status === 404
            ? ' (مسار الخلاصة غير موجود أو تغيّر رابط RSS)'
            : res.status === 429
            ? ' (تجاوز مؤقت لحد الطلبات من المصدر)'
            : '';
        lastResult = {
          ok: false,
          latencyMs: Date.now() - start,
          items: [],
          error: `فشل الاتصال بالمصدر (رمز HTTP ${res.status})${hint}.`,
          feedTitle: null,
          httpStatus: res.status,
        };
        if (retryableHttp && attempt < maxRetries) {
          await sleepMs(computeBackoffWithJitterMs(attempt, baseBackoffMs, 2500));
          continue;
        }
        return lastResult;
      }

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const xml = await res.text();
      const trimmedHead = xml.slice(0, 1200).toLowerCase();
      const hasFeedEntries = /<item[\s>]/i.test(xml) || /<entry[\s>]/i.test(xml);

      if (!xml.trim()) {
        return {
          ok: false,
          latencyMs: Date.now() - start,
          items: [],
          error: 'أعاد المصدر استجابة فارغة بدون أي أخبار.',
          feedTitle: null,
          httpStatus: res.status,
        };
      }

      if (!hasFeedEntries) {
        const isBotChallenge =
          /cf-challenge|just a moment|attention required|verify you are human|captcha|ddos-guard/i.test(
            trimmedHead
          );
        const isHtml =
          contentType.includes('text/html') ||
          contentType.includes('application/xhtml+xml') ||
          /^\s*(<!doctype\s+html|<html|<head|<body)/i.test(xml);
        const errorMsg = isBotChallenge
          ? 'المصدر يعيد صفحة حماية بوت/Cloudflare بدلاً من خلاصة RSS — يُنصح باستخدام بديل Google News RSS.'
          : isHtml
          ? 'المصدر يعيد صفحة ويب HTML بدلاً من خلاصة RSS/Atom — تحقق من رابط الخلاصة أو استخدم بديل Google News RSS.'
          : /<rss[\s>]|<feed[\s>]/i.test(xml)
          ? 'خلاصة RSS/Atom صالحة لكنها لا تحتوي على أي مواد منشورة حالياً.'
          : 'الاستجابة لا تحتوي على خلاصة RSS أو Atom صالحة (XML غير مطابق).';
        return {
          ok: false,
          latencyMs: Date.now() - start,
          items: [],
          error: errorMsg,
          feedTitle: null,
          httpStatus: res.status,
        };
      }

      const parsed = parseRssOrAtomXml(xml, opts?.maxItems ?? 30);
      return {
        ok: true,
        latencyMs: Date.now() - start,
        items: parsed.items,
        error: null,
        feedTitle: parsed.feedTitle,
        httpStatus: res.status,
      };
    } catch (err) {
      const isAbort = (err as { name?: string })?.name === 'AbortError';
      lastResult = {
        ok: false,
        latencyMs: Date.now() - start,
        items: [],
        error: isAbort
          ? 'انتهت مهلة الاتصال بمصدر RSS.'
          : 'تعذّر جلب الخلاصة من هذا المصدر حالياً (خطأ شبكة أو شهادة SSL).',
        feedTitle: null,
      };
      if (attempt < maxRetries) {
        await sleepMs(computeBackoffWithJitterMs(attempt, baseBackoffMs, 2500));
        continue;
      }
      return lastResult;
    } finally {
      clearTimeout(timer);
    }
  }

  return (
    lastResult ?? {
      ok: false,
      latencyMs: Date.now() - start,
      items: [],
      error: 'تعذّر جلب الخلاصة من هذا المصدر.',
      feedTitle: null,
    }
  );
}

/**
 * Optional real external news search provider fallback (GNews or NewsAPI).
 * Never fakes results: honestly reports unconfigured when API keys are not set.
 */
export async function fetchSearchFallbackNews(opts: {
  config: NewsSearchProviderConfig;
  gnewsApiKey?: string;
  newsApiKey?: string;
  query?: string;
  fromIso?: string;
  maxItems?: number;
}): Promise<SearchFallbackResult> {
  const start = Date.now();
  const gnewsKey = (opts.gnewsApiKey || '').trim();
  const newsKey = (opts.newsApiKey || '').trim();

  const resolvedProvider: 'none' | 'gnews' | 'newsapi' =
    opts.config.provider === 'gnews' && gnewsKey
      ? 'gnews'
      : opts.config.provider === 'newsapi' && newsKey
      ? 'newsapi'
      : gnewsKey
      ? 'gnews'
      : newsKey
      ? 'newsapi'
      : 'none';

  if (resolvedProvider === 'none') {
    return {
      configured: false,
      ok: false,
      provider: 'none',
      items: [],
      error: 'مزود البحث الاحتياطي غير مهيأ (يتطلب GNEWS_API_KEY أو NEWS_API_KEY في متغيرات الخادم).',
      latencyMs: 0,
    };
  }

  if (!opts.config.enabled) {
    return {
      configured: true,
      ok: false,
      provider: resolvedProvider,
      items: [],
      error: 'مزود البحث الاحتياطي مهيأ لكنه معطّل من الإعدادات.',
      latencyMs: 0,
    };
  }

  const query = (opts.query || 'العراق OR ثقافة OR علوم OR تكنولوجيا OR فن OR رياضة').trim();
  const maxItems = Math.min(20, Math.max(1, opts.maxItems ?? 10));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    if (resolvedProvider === 'gnews') {
      const url = new URL('https://gnews.io/api/v4/search');
      url.searchParams.set('q', query);
      url.searchParams.set('lang', 'ar');
      url.searchParams.set('max', String(maxItems));
      url.searchParams.set('sortby', 'publishedAt');
      if (opts.fromIso) url.searchParams.set('from', new Date(opts.fromIso).toISOString());
      url.searchParams.set('apikey', gnewsKey);

      const res = await fetch(url.toString(), { signal: controller.signal });
      if (!res.ok) {
        return {
          configured: true,
          ok: false,
          provider: 'gnews',
          items: [],
          error: `فشل استدعاء GNews (HTTP ${res.status}).`,
          latencyMs: Date.now() - start,
        };
      }
      const data = (await res.json()) as {
        articles?: Array<{
          title?: string;
          description?: string;
          content?: string;
          url?: string;
          image?: string;
          publishedAt?: string;
          source?: { name?: string };
        }>;
      };
      const items: ParsedRssItem[] = [];
      for (const a of data.articles ?? []) {
        if (!a.title || !a.url) continue;
        items.push({
          guid: a.url,
          title: a.title.trim(),
          link: a.url.trim(),
          description: (a.description || '').slice(0, 1200),
          content: (a.content || a.description || '').slice(0, 4000),
          pubDate: parseStrictIsoDate(a.publishedAt),
          updatedAt: null,
          imageUrl: safeImageUrl(a.image),
          sourceNameOverride: a.source?.name?.trim() || 'GNews',
        });
      }
      return {
        configured: true,
        ok: true,
        provider: 'gnews',
        items,
        error: null,
        latencyMs: Date.now() - start,
      };
    }

    // NewsAPI
    const url = new URL('https://newsapi.org/v2/everything');
    url.searchParams.set('q', query);
    url.searchParams.set('language', 'ar');
    url.searchParams.set('sortBy', 'publishedAt');
    url.searchParams.set('pageSize', String(maxItems));
    if (opts.fromIso) url.searchParams.set('from', new Date(opts.fromIso).toISOString());

    const res = await fetch(url.toString(), {
      headers: { 'X-Api-Key': newsKey },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        provider: 'newsapi',
        items: [],
        error: `فشل استدعاء NewsAPI (HTTP ${res.status}).`,
        latencyMs: Date.now() - start,
      };
    }
    const data = (await res.json()) as {
      articles?: Array<{
        title?: string;
        description?: string;
        content?: string;
        url?: string;
        urlToImage?: string;
        publishedAt?: string;
        source?: { name?: string };
      }>;
    };
    const items: ParsedRssItem[] = [];
    for (const a of data.articles ?? []) {
      if (!a.title || !a.url) continue;
      items.push({
        guid: a.url,
        title: a.title.trim(),
        link: a.url.trim(),
        description: (a.description || '').slice(0, 1200),
        content: (a.content || a.description || '').slice(0, 4000),
        pubDate: parseStrictIsoDate(a.publishedAt),
        updatedAt: null,
        imageUrl: safeImageUrl(a.urlToImage),
        sourceNameOverride: a.source?.name?.trim() || 'NewsAPI',
      });
    }
    return {
      configured: true,
      ok: true,
      provider: 'newsapi',
      items,
      error: null,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const isAbort = (err as { name?: string })?.name === 'AbortError';
    return {
      configured: true,
      ok: false,
      provider: resolvedProvider,
      items: [],
      error: isAbort ? 'انتهت مهلة الاتصال بمزود البحث الاحتياطي.' : 'تعذّر الاتصال بمزود البحث الاحتياطي.',
      latencyMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timer);
  }
}
