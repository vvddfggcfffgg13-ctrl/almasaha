/**
 * Safe RSS 2.0 & Atom XML fetcher and parser for ALMASAHA NEWS.
 * Includes strict SSRF protection (blocks loopback, private, and link-local hosts),
 * timeout handling, HTML entity decoding, and safe image extraction.
 */

export interface ParsedRssItem {
  guid: string;
  title: string;
  link: string;
  description: string;
  content: string;
  pubDate: string;
  imageUrl: string | null;
}

export interface RssFetchResult {
  ok: boolean;
  latencyMs: number;
  items: ParsedRssItem[];
  error: string | null;
  feedTitle: string | null;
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
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function extractImageFromItem(block: string, rawDescription: string): string | null {
  const mediaUrl =
    extractAttr(block, 'media:content', 'url') ||
    extractAttr(block, 'media:thumbnail', 'url') ||
    extractAttr(block, 'enclosure', 'url');
  const safeMedia = safeImageUrl(mediaUrl);
  if (safeMedia && !/\.(mp3|mp4|wav|ogg)(\?|$)/i.test(safeMedia)) {
    return safeMedia;
  }
  const imgMatch = decodeXmlEntities(rawDescription).match(/<img[^>]+src=["']([^"']+)["']/i);
  return safeImageUrl(imgMatch?.[1] ?? null);
}

export function parseRssOrAtomXml(xml: string, maxItems = 25): {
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
      const link =
        extractAttr(entry, 'link', 'href') || stripHtml(extractTag(entry, 'link'));
      const guid = stripHtml(extractTag(entry, 'id')) || link || title;
      const summaryRaw = extractTag(entry, 'summary');
      const contentRaw = extractTag(entry, 'content');
      const pubDate =
        stripHtml(extractTag(entry, 'published')) ||
        stripHtml(extractTag(entry, 'updated')) ||
        new Date().toISOString();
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
        content: stripHtml(contentRaw || summaryRaw).slice(0, 4000),
        pubDate: Number.isNaN(Date.parse(pubDate)) ? new Date().toISOString() : new Date(pubDate).toISOString(),
        imageUrl: extractImageFromItem(entry, contentRaw || summaryRaw),
      });
    }
    return { feedTitle, items };
  }

  // RSS 2.0
  const itemMatches = cleanXml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? [];
  for (const item of itemMatches.slice(0, maxItems)) {
    const title = stripHtml(extractTag(item, 'title'));
    const link = stripHtml(extractTag(item, 'link'));
    const guid = stripHtml(extractTag(item, 'guid')) || link || title;
    const descRaw = extractTag(item, 'description');
    const contentRaw = extractTag(item, 'content:encoded') || descRaw;
    const pubDate =
      stripHtml(extractTag(item, 'pubDate')) ||
      stripHtml(extractTag(item, 'dc:date')) ||
      new Date().toISOString();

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
      content: stripHtml(contentRaw).slice(0, 4000),
      pubDate: Number.isNaN(Date.parse(pubDate)) ? new Date().toISOString() : new Date(pubDate).toISOString(),
      imageUrl: extractImageFromItem(item, contentRaw),
    });
  }

  return { feedTitle, items };
}

export async function fetchRssSource(
  rawUrl: string,
  opts?: { maxItems?: number; timeoutMs?: number }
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

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 12_000);
  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'ALMASAHA-Newsroom-RSS/1.0 (+https://almasaha.pages.dev/news)',
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        items: [],
        error: `فشل الاتصال بالمصدر (رمز HTTP ${res.status}).`,
        feedTitle: null,
      };
    }

    const xml = await res.text();
    if (!xml || (!/<item[\s>]/i.test(xml) && !/<entry[\s>]/i.test(xml))) {
      return {
        ok: false,
        latencyMs: Date.now() - start,
        items: [],
        error: 'الاستجابة لا تحتوي على خلاصة RSS أو Atom صالحة.',
        feedTitle: null,
      };
    }

    const parsed = parseRssOrAtomXml(xml, opts?.maxItems ?? 20);
    return {
      ok: true,
      latencyMs: Date.now() - start,
      items: parsed.items,
      error: null,
      feedTitle: parsed.feedTitle,
    };
  } catch (err) {
    const isAbort = (err as { name?: string })?.name === 'AbortError';
    return {
      ok: false,
      latencyMs: Date.now() - start,
      items: [],
      error: isAbort
        ? 'انتهت مهلة الاتصال بمصدر RSS.'
        : 'تعذّر جلب الخلاصة من هذا المصدر حالياً.',
      feedTitle: null,
    };
  } finally {
    clearTimeout(timer);
  }
}
