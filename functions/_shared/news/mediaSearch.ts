/**
 * Independent News Media Search & Safe URL Validation for ALMASAHA NEWSROOM.
 *
 * STRICT INDEPENDENCE & POLICY GUARANTEE:
 *   - NEVER pulls images from the old magazine archive (`/editorial-covers/`).
 *   - NO Pexels and NO Unsplash (explicit editorial policy).
 *   - Uses the official open & licensed Global Image Search Engine (Wikimedia Commons,
 *     Openverse, Library of Congress, Met, Art Institute of Chicago, optional Europeana/Flickr/Google/Bing).
 *   - Guards all external image URL validation against unsafe or non-image responses.
 */

import {
  analyzeContentForVisualSearch,
  runGlobalImageSearch,
  type GlobalMediaRuntimeEnv,
} from '../media/globalSearch.ts';
import { validateSafeExternalUrl } from './rss.ts';
import type { NewsRuntimeEnv } from './vault.ts';

export interface NewsMediaCandidate {
  id: string;
  url: string;
  thumbnailUrl: string;
  alt: string;
  title: string;
  sourceName: string;
  provider: string;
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
    id: string;
    label: string;
    configured: boolean;
    count: number;
    note?: string;
  }>;
  error?: string;
}

export function translateNewsQueryToEnglish(query: string, category?: string): string {
  const analysis = analyzeContentForVisualSearch({
    query,
    title: query,
    contentType: category === 'culture' || category === 'literature' || category === 'art' ? 'article' : 'news',
  });
  return analysis.searchQueries[0] || 'Baghdad Iraq news';
}

export async function searchNewsMedia(opts: {
  query: string;
  category?: string;
  title?: string;
  env: NewsRuntimeEnv & GlobalMediaRuntimeEnv;
  limit?: number;
}): Promise<NewsMediaSearchResult> {
  const limit = Math.max(4, Math.min(20, opts.limit ?? 12));
  const res = await runGlobalImageSearch(
    {
      query: opts.query,
      title: opts.title || opts.query,
      contentType: 'news',
      mode: 'news',
      orientation: 'wide_news',
      sortBy: 'highest_quality',
      limit,
    },
    opts.env
  );

  const candidates: NewsMediaCandidate[] = res.results.map((c) => ({
    id: c.id,
    url: c.url,
    thumbnailUrl: c.thumbUrl,
    alt: opts.title || c.alt,
    title: c.title,
    sourceName: c.sourceName,
    provider: c.provider,
    license: c.license,
    attribution: c.attributionText,
    width: c.width,
    height: c.height,
    isIllustrative: c.rightsCategory !== 'reusable_open' || c.styleHint === 'artistic',
  }));

  return {
    ok: res.ok,
    query: opts.query,
    englishQuery: res.queriesUsed[0] || opts.query,
    candidates,
    providers: res.providers.map((p) => ({
      id: p.id,
      label: p.label,
      configured: p.configured,
      count: p.count ?? 0,
      note: p.configured
        ? p.error
        : p.requiresEnvKeys.length > 0
        ? `اختياري: أضف ${p.requiresEnvKeys.join(' + ')} في بيئة الخادم.`
        : undefined,
    })),
    ...(res.warnings.length > 0 && candidates.length === 0 ? { error: res.warnings.join(' | ') } : {}),
  };
}

export async function validateNewsImageUrl(
  rawUrl: string
): Promise<{ ok: boolean; url?: string; contentType?: string; error?: string }> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'الرابط فارغ.' };
  }
  try {
    validateSafeExternalUrl(trimmed);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'رابط غير آمن أو غير مدعوم.',
    };
  }

  const probe = async (method: 'HEAD' | 'GET'): Promise<Response> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), method === 'HEAD' ? 6000 : 8000);
    try {
      const headers: Record<string, string> = {
        'User-Agent': 'Mozilla/5.0 (compatible; AlmasahaNewsroom/2.2; +https://almasaha.media)',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      };
      if (method === 'GET') {
        headers.Range = 'bytes=0-1023';
      }
      return await fetch(trimmed, {
        method,
        redirect: 'follow',
        signal: ctrl.signal,
        headers,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let res = await probe('HEAD');
    // Many news CDNs and archives reject HEAD with 403/405/501 even though the image loads via GET
    if (!res.ok && (res.status === 403 || res.status === 405 || res.status === 501 || res.status === 400)) {
      res = await probe('GET');
    }
    if (!res.ok && res.status !== 206) {
      return { ok: false, error: `تعذّر الوصول إلى الصورة (HTTP ${res.status}).` };
    }
    // Verify redirected final URL is still safe
    if (res.url && res.url !== trimmed) {
      try {
        validateSafeExternalUrl(res.url);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'رابط التحويل غير آمن.' };
      }
    }
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // Cancel body stream promptly so we don't download full images
    try {
      await res.body?.cancel();
    } catch {
      // ignore stream cancel errors
    }
    const isImageMime = ct.startsWith('image/');
    const looksLikeImagePath = /\.(jpe?g|png|webp|gif|avif|tiff?)(\?|$)/i.test(res.url || trimmed);
    if (ct && !isImageMime && !(ct.includes('octet-stream') && looksLikeImagePath)) {
      return { ok: false, error: `الرابط لا يعيد صورة صالحة (${ct}).` };
    }
    return { ok: true, url: trimmed, contentType: isImageMime ? ct : 'image/*' };
  } catch (err) {
    // Some servers abruptly reset HEAD sockets; try a single GET Range probe before failing
    try {
      const res = await probe('GET');
      if (res.ok || res.status === 206) {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        try {
          await res.body?.cancel();
        } catch {
          // ignore
        }
        if (!ct || ct.startsWith('image/')) {
          return { ok: true, url: trimmed, contentType: ct || 'image/*' };
        }
      }
    } catch {
      // fall through to original error
    }
    return {
      ok: false,
      error: err instanceof Error ? `تعذّر التحقق من الصورة: ${err.message}` : 'تعذّر التحقق من رابط الصورة.',
    };
  }
}
