/**
 * Independent News Media Search & Safe URL Validation for ALMASAHA NEWSROOM.
 *
 * STRICT INDEPENDENCE GUARANTEE:
 *   - NEVER pulls images from the old magazine archive (`/editorial-covers/`).
 *   - Searches topic-matched photographic media via Wikimedia Commons (always free, real attribution).
 *   - Supports optional Pexels & Unsplash APIs ONLY when server keys exist (PEXELS_API_KEY / UNSPLASH_ACCESS_KEY).
 *   - Guards all external image URL validation against SSRF and invalid non-image responses.
 */

import { validateSafeExternalUrl } from './rss.ts';
import type { NewsRuntimeEnv } from './vault.ts';

export interface NewsMediaCandidate {
  id: string;
  url: string;
  thumbnailUrl: string;
  alt: string;
  title: string;
  sourceName: string;
  provider: 'wikimedia' | 'pexels' | 'unsplash';
  license: string;
  attribution: string;
  width?: number;
  height?: number;
  isIllustrative: boolean;
}

export interface NewsMediaSearchResult {
  ok: boolean;
  query: string;
  englishQuery: string;
  candidates: NewsMediaCandidate[];
  providers: Array<{
    id: 'wikimedia' | 'pexels' | 'unsplash';
    label: string;
    configured: boolean;
    count: number;
    note?: string;
  }>;
  error?: string;
}

const ARABIC_TO_EN_NEWS_TERMS: Array<[string, string]> = [
  ['بغداد', 'Baghdad Iraq'],
  ['البصرة', 'Basra Iraq'],
  ['الموصل', 'Mosul Iraq'],
  ['أربيل', 'Erbil Kurdistan Iraq'],
  ['اربيل', 'Erbil Kurdistan Iraq'],
  ['النجف', 'Najaf Iraq'],
  ['كربلاء', 'Karbala Iraq'],
  ['ديالى', 'Diyala Iraq'],
  ['الأنبار', 'Anbar Iraq'],
  ['كركوك', 'Kirkuk Iraq'],
  ['ذي قار', 'Nasiriyah Ur Iraq'],
  ['العراق', 'Iraq'],
  ['برلمان', 'parliament building chamber'],
  ['حكومة', 'government press conference'],
  ['وزير', 'minister press briefing'],
  ['نفط', 'oil refinery pipeline'],
  ['غاز', 'natural gas energy plant'],
  ['طاقة', 'electrical power grid energy'],
  ['دولار', 'currency banking finance'],
  ['دينار', 'Iraqi dinar bank'],
  ['اقتصاد', 'economy financial district'],
  ['أسواق', 'stock market trading'],
  ['بنك', 'central bank building'],
  ['تجارة', 'cargo port shipping trade'],
  ['شرطة', 'police patrol'],
  ['جيش', 'military security'],
  ['تعليم', 'university campus students'],
  ['جامعة', 'university lecture hall'],
  ['مدرسة', 'school classroom'],
  ['صحة', 'hospital medical'],
  ['مستشفى', 'modern hospital'],
  ['ثقافة', 'cultural museum heritage'],
  ['متحف', 'museum exhibition'],
  ['آثار', 'ancient archaeology ruins'],
  ['كتاب', 'books library reading'],
  ['معرض', 'book fair exhibition'],
  ['شعر', 'Arabic literature books'],
  ['سينما', 'cinema film festival'],
  ['مسرح', 'theater stage'],
  ['كرة القدم', 'football stadium match'],
  ['المنتخب', 'football soccer stadium'],
  ['رياضة', 'sports stadium'],
  ['ذكاء اصطناعي', 'artificial intelligence technology'],
  ['تكنولوجيا', 'technology servers computer'],
  ['إنترنت', 'fiber optic network'],
  ['فضاء', 'space telescope planet'],
  ['علوم', 'science laboratory research'],
  ['طقس', 'weather clouds sky'],
  ['مناخ', 'climate environment river'],
  ['زراعة', 'agriculture farm irrigation'],
  ['أمطار', 'rain city street'],
  ['الأمم المتحدة', 'United Nations assembly'],
  ['فلسطين', 'Palestine'],
  ['غزة', 'Gaza'],
  ['مصر', 'Cairo Egypt'],
  ['السعودية', 'Riyadh Saudi Arabia'],
  ['الإمارات', 'Dubai UAE'],
  ['لبنان', 'Beirut Lebanon'],
  ['سوريا', 'Damascus Syria'],
  ['الأردن', 'Amman Jordan'],
  ['تركيا', 'Istanbul Turkey'],
  ['أوروبا', 'European Parliament Brussels'],
];

const CATEGORY_FALLBACK_QUERIES: Record<string, string> = {
  politics: 'parliament press conference',
  economy: 'financial market shipping port',
  security: 'city skyline emergency response',
  society: 'urban street community',
  education: 'university campus library',
  culture: 'museum cultural exhibition',
  literature: 'library books desk',
  art: 'art gallery painting',
  technology: 'technology data center',
  science: 'science research laboratory',
  health: 'hospital medical research',
  sports: 'football stadium match',
  environment: 'river landscape renewable energy',
  lifestyle: 'modern architecture cafe',
};

export function translateNewsQueryToEnglish(query: string, category?: string): string {
  const cleaned = (query || '').trim();
  if (/^[A-Za-z0-9\s,'"-]{3,}$/.test(cleaned)) {
    return cleaned.slice(0, 80);
  }
  const hits: string[] = [];
  for (const [ar, en] of ARABIC_TO_EN_NEWS_TERMS) {
    if (cleaned.includes(ar)) {
      hits.push(en);
      if (hits.length >= 2) break;
    }
  }
  if (hits.length > 0) return Array.from(new Set(hits)).join(' ').slice(0, 80);
  if (category && CATEGORY_FALLBACK_QUERIES[category]) {
    return CATEGORY_FALLBACK_QUERIES[category];
  }
  return 'Baghdad city news';
}

function isBadMediaFilename(title: string): boolean {
  return /(logo|icon|flag|coat_of_arms|map|diagram|chart|signature|stamp|coin|emblem|seal|portrait_silhouette|pdf|djvu|svg|tif|webm|ogv)/i.test(
    title
  );
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikimediaNewsMedia(
  englishQuery: string,
  altFallback: string,
  limit: number
): Promise<NewsMediaCandidate[]> {
  const endpoint =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
    '&generator=search&gsrnamespace=6&gsrlimit=18' +
    `&gsrsearch=${encodeURIComponent(`${englishQuery} filetype:bitmap`)}` +
    '&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280';

  const res = await fetchWithTimeout(
    endpoint,
    {
      headers: {
        'User-Agent': 'AlmasahaNewsroom/1.0 (https://almasaha.press)',
        Accept: 'application/json',
      },
    },
    8500
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            width?: number;
            height?: number;
            mime?: string;
            extmetadata?: {
              LicenseShortName?: { value?: string };
              Artist?: { value?: string };
              ImageDescription?: { value?: string };
            };
          }>;
        }
      >;
    };
  };

  const pages = Object.values(data.query?.pages ?? {});
  const out: NewsMediaCandidate[] = [];

  for (const page of pages) {
    const info = page.imageinfo?.[0];
    if (!info || !info.mime || !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
    const rawTitle = page.title || '';
    if (isBadMediaFilename(rawTitle)) continue;
    const w = info.width ?? 0;
    const h = info.height ?? 0;
    // Prefer landscape journalistic photographs
    if (w < 640 || h < 360 || w / Math.max(1, h) < 1.1) continue;
    const finalUrl = info.thumburl || info.url;
    if (!finalUrl) continue;

    const stripHtml = (s?: string) => (s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const artist = stripHtml(info.extmetadata?.Artist?.value).slice(0, 80);
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value).slice(0, 50) || 'Wikimedia Commons';
    const desc = stripHtml(info.extmetadata?.ImageDescription?.value).slice(0, 140);

    out.push({
      id: `wm-${page.pageid ?? Math.random().toString(36).slice(2, 8)}`,
      url: finalUrl,
      thumbnailUrl: info.thumburl || finalUrl,
      alt: desc || altFallback || rawTitle.replace(/^File:/i, '').replace(/[_-]+/g, ' '),
      title: rawTitle.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '),
      sourceName: 'Wikimedia Commons',
      provider: 'wikimedia',
      license,
      attribution: artist ? `${artist} · Wikimedia Commons (${license})` : `Wikimedia Commons (${license})`,
      width: w,
      height: h,
      isIllustrative: true,
    });
    if (out.length >= limit) break;
  }

  return out;
}

async function searchPexelsNewsMedia(
  englishQuery: string,
  apiKey: string,
  altFallback: string,
  limit: number
): Promise<NewsMediaCandidate[]> {
  const res = await fetchWithTimeout(
    `https://api.pexels.com/v1/search?query=${encodeURIComponent(englishQuery)}&orientation=landscape&per_page=${Math.min(10, limit)}`,
    { headers: { Authorization: apiKey } },
    8000
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    photos?: Array<{
      id: number;
      width: number;
      height: number;
      alt?: string;
      photographer?: string;
      src?: { large2x?: string; large?: string; medium?: string };
    }>;
  };
  return (data.photos ?? [])
    .filter((p) => p.src?.large || p.src?.large2x)
    .map((p) => ({
      id: `px-${p.id}`,
      url: p.src?.large2x || p.src?.large || '',
      thumbnailUrl: p.src?.medium || p.src?.large || '',
      alt: p.alt || altFallback,
      title: p.alt || englishQuery,
      sourceName: 'Pexels',
      provider: 'pexels' as const,
      license: 'Pexels License',
      attribution: `${p.photographer || 'Photographer'} · Pexels`,
      width: p.width,
      height: p.height,
      isIllustrative: true,
    }));
}

async function searchUnsplashNewsMedia(
  englishQuery: string,
  accessKey: string,
  altFallback: string,
  limit: number
): Promise<NewsMediaCandidate[]> {
  const res = await fetchWithTimeout(
    `https://api.unsplash.com/search/photos?query=${encodeURIComponent(englishQuery)}&orientation=landscape&per_page=${Math.min(10, limit)}`,
    { headers: { Authorization: `Client-ID ${accessKey}` } },
    8000
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    results?: Array<{
      id: string;
      width: number;
      height: number;
      alt_description?: string;
      user?: { name?: string };
      urls?: { regular?: string; small?: string };
    }>;
  };
  return (data.results ?? [])
    .filter((p) => p.urls?.regular)
    .map((p) => ({
      id: `us-${p.id}`,
      url: p.urls?.regular || '',
      thumbnailUrl: p.urls?.small || p.urls?.regular || '',
      alt: p.alt_description || altFallback,
      title: p.alt_description || englishQuery,
      sourceName: 'Unsplash',
      provider: 'unsplash' as const,
      license: 'Unsplash License',
      attribution: `${p.user?.name || 'Photographer'} · Unsplash`,
      width: p.width,
      height: p.height,
      isIllustrative: true,
    }));
}

export async function searchNewsMedia(opts: {
  query: string;
  category?: string;
  env: NewsRuntimeEnv;
  limit?: number;
}): Promise<NewsMediaSearchResult> {
  const limit = Math.max(1, Math.min(16, opts.limit ?? 8));
  const query = (opts.query || '').trim();
  const englishQuery = translateNewsQueryToEnglish(query, opts.category);
  const pexelsKey = (opts.env.PEXELS_API_KEY ?? '').trim();
  const unsplashKey = (opts.env.UNSPLASH_ACCESS_KEY ?? '').trim();

  const tasks: Promise<NewsMediaCandidate[]>[] = [
    searchWikimediaNewsMedia(englishQuery, query || englishQuery, limit).catch(() => []),
  ];
  if (pexelsKey) {
    tasks.push(searchPexelsNewsMedia(englishQuery, pexelsKey, query || englishQuery, limit).catch(() => []));
  }
  if (unsplashKey) {
    tasks.push(searchUnsplashNewsMedia(englishQuery, unsplashKey, query || englishQuery, limit).catch(() => []));
  }

  const results = await Promise.all(tasks);
  const wm = results[0] ?? [];
  const px = pexelsKey ? (results[1] ?? []) : [];
  const us = unsplashKey ? (results[pexelsKey ? 2 : 1] ?? []) : [];

  const combined = [...px, ...us, ...wm].slice(0, limit);

  return {
    ok: true,
    query,
    englishQuery,
    candidates: combined,
    providers: [
      {
        id: 'wikimedia',
        label: 'Wikimedia Commons',
        configured: true,
        count: wm.length,
      },
      {
        id: 'pexels',
        label: 'Pexels',
        configured: Boolean(pexelsKey),
        count: px.length,
        note: pexelsKey ? undefined : 'أضف PEXELS_API_KEY في متغيرات الخادم لتفعيل بحث Pexels.',
      },
      {
        id: 'unsplash',
        label: 'Unsplash',
        configured: Boolean(unsplashKey),
        count: us.length,
        note: unsplashKey ? undefined : 'أضف UNSPLASH_ACCESS_KEY في متغيرات الخادم لتفعيل بحث Unsplash.',
      },
    ],
  };
}

/**
 * SSRF-guarded external image URL validator.
 */
export async function validateNewsImageUrl(
  rawUrl: string,
  timeoutMs = 7000
): Promise<{
  ok: boolean;
  url: string;
  contentType: string | null;
  contentLength: number | null;
  error: string | null;
}> {
  let cleanUrl: string;
  try {
    cleanUrl = validateSafeExternalUrl(rawUrl).toString();
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      contentType: null,
      contentLength: null,
      error: err instanceof Error ? err.message : 'رابط الصورة غير آمن.',
    };
  }

  try {
    let res = await fetchWithTimeout(
      cleanUrl,
      { method: 'HEAD', headers: { 'User-Agent': 'AlmasahaNewsroom/1.0' } },
      timeoutMs
    );
    if (!res.ok || res.status === 405 || res.status === 403) {
      res = await fetchWithTimeout(
        cleanUrl,
        {
          method: 'GET',
          headers: { 'User-Agent': 'AlmasahaNewsroom/1.0', Range: 'bytes=0-1024' },
        },
        timeoutMs
      );
    }
    const contentType = res.headers.get('content-type');
    const lenRaw = res.headers.get('content-length');
    const contentLength = lenRaw && /^\d+$/.test(lenRaw) ? Number(lenRaw) : null;
    if (!res.ok) {
      return {
        ok: false,
        url: cleanUrl,
        contentType,
        contentLength,
        error: `تعذّر الوصول إلى الصورة (HTTP ${res.status}).`,
      };
    }
    if (!contentType || !/^image\//i.test(contentType)) {
      return {
        ok: false,
        url: cleanUrl,
        contentType,
        contentLength,
        error: 'الرابط لا يعود بصورة صالحة.',
      };
    }
    return {
      ok: true,
      url: cleanUrl,
      contentType,
      contentLength,
      error: null,
    };
  } catch (err) {
    return {
      ok: false,
      url: cleanUrl,
      contentType: null,
      contentLength: null,
      error: err instanceof Error ? `تعذّر فحص الصورة: ${err.message.slice(0, 120)}` : 'فشل التحقق من رابط الصورة.',
    };
  }
}
