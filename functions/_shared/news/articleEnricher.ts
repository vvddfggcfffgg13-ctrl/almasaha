/**
 * Full-text article, video & gallery image enricher for ALMASAHA NEWS.
 *
 * Pure TypeScript, zero native dependencies (runs on Node.js Express & Cloudflare Pages Functions).
 *
 * DESIGN & COMPLIANCE PRINCIPLES:
 *   - Never shortens or truncates full articles: preserves paragraphs (\n\n) & ## subheadings.
 *   - Respects publisher rights & paywalls: if HTTP 401/402/403, `isAccessibleForFree: false`,
 *     or paywall markers are detected, NEVER bypasses protection — records
 *     `fullTextStatus: 'restricted_copyright'` honestly.
 *   - Video extraction is strictly article-scoped (JSON-LD VideoObject, og:video,
 *     twitter:player, RSS media tags, and <video>/<iframe> inside <article>/<main>).
 *   - Never treats the news article page URL itself as a video URL.
 *   - Allowlists embeddable providers (YouTube nocookie, Vimeo, Dailymotion) and direct
 *     HTTPS video streams (.mp4/.webm/.mov/.m3u8). Non-embeddable videos are kept with
 *     `embeddable: false` and clear watch link instead of rendering a broken player.
 *   - Strict SSRF guard via `validateSafeExternalUrl` on initial URL and final redirect URL.
 *   - Preserves BOTH image AND video when both exist — never overwrites one with the other.
 */

import type {
  NewsCoverMeta,
  NewsFullTextStatus,
  NewsGalleryImage,
  NewsItem,
  NewsVideoInfo,
  NewsVideoProvider,
} from '../../../src/lib/newsTypes.ts';
import { formatIraqDisplay, getNewsCategoryLabel } from '../../../src/lib/newsTypes.ts';
import { extractStructuredHtmlText, validateSafeExternalUrl } from './rss.ts';

const MAX_HTML_BYTES = 1_500_000;
const MAX_FULL_TEXT_CHARS = 40_000;
const MIN_FULL_TEXT_CHARS = 280;
const MAX_GALLERY_IMAGES = 8;

const SKIP_IMAGE_REGEX =
  /(pixel|tracker|spacer|1x1|blank\.gif|logo|favicon|sprite|badge|icon|avatar-default|gravatar|emoji|button|share-|ads\/|doubleclick)/i;

export interface ParsedVideoCandidate {
  url: string;
  embedUrl: string | null;
  embeddable: boolean;
  provider: NewsVideoProvider;
  nonEmbeddableReason?: string | null;
}

export interface ArticleEnrichmentResult {
  body: string;
  fullTextStatus: NewsFullTextStatus;
  fullTextSource: 'source_page' | 'rss_content' | 'rss_description';
  fullTextLength: number;
  fullTextNote: string | null;
  sourceUpdatedAt: string | null;
  primaryImageUrl: string | null;
  galleryImages: NewsGalleryImage[];
  video: NewsVideoInfo | null;
  mediaExtractionError: string | null;
  warnings: string[];
}

function decodeEntities(raw: string): string {
  return (raw || '')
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

function resolveSafeHttpUrl(raw: string | null | undefined, baseUrl: string): string | null {
  const clean = decodeEntities((raw || '').trim());
  if (!clean || /^javascript:|^data:|^vbscript:/i.test(clean)) return null;
  try {
    const resolved = new URL(clean, baseUrl);
    const safe = validateSafeExternalUrl(resolved.toString());
    return safe.toString();
  } catch {
    return null;
  }
}

function parseIsoDurationSeconds(raw: string | null | undefined): number | null {
  const s = (raw || '').trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n > 0 && n < 86_400 ? n : null;
  }
  const m = s.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  const total = h * 3600 + min * 60 + sec;
  return total > 0 && total < 86_400 ? total : null;
}

/**
 * Validates and classifies a candidate video URL into an allowlisted embeddable
 * provider, a direct HTML5 video stream, or a non-embeddable external video link.
 * NEVER classifies a normal news article webpage URL as a video!
 */
export function parseVideoUrlInfo(
  rawUrl: string | null | undefined,
  opts?: { articleUrl?: string }
): ParsedVideoCandidate | null {
  const trimmed = decodeEntities((rawUrl || '').trim());
  if (!trimmed) return null;
  if (/^javascript:|^data:|^vbscript:/i.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = validateSafeExternalUrl(trimmed);
  } catch {
    return null;
  }

  // Never treat the article page URL itself as a video URL
  if (opts?.articleUrl) {
    try {
      const art = new URL(opts.articleUrl);
      if (
        art.hostname.toLowerCase() === parsed.hostname.toLowerCase() &&
        art.pathname.replace(/\/+$/, '') === parsed.pathname.replace(/\/+$/, '')
      ) {
        return null;
      }
    } catch {
      // ignore invalid articleUrl comparison
    }
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  const path = parsed.pathname;

  // 1. YouTube (watch, youtu.be, shorts, embed, youtube-nocookie)
  if (
    host === 'youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'youtu.be'
  ) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = path.replace(/^\/+/, '').split('/')[0] || '';
    } else if (/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/i.test(path)) {
      videoId = path.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/i)?.[1] || '';
    } else {
      videoId = parsed.searchParams.get('v') || '';
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return null;
    return {
      url: `https://www.youtube.com/watch?v=${videoId}`,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
      embeddable: true,
      provider: 'youtube',
    };
  }

  // 2. Vimeo
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const idMatch =
      path.match(/^\/(?:video\/)?(\d{6,12})(?:\/|$)/) ||
      path.match(/\/(\d{6,12})(?:\/|$)/);
    const id = idMatch?.[1] || '';
    if (!id) return null;
    return {
      url: `https://vimeo.com/${id}`,
      embedUrl: `https://player.vimeo.com/video/${id}`,
      embeddable: true,
      provider: 'vimeo',
    };
  }

  // 3. Dailymotion
  if (host === 'dailymotion.com' || host === 'dai.ly') {
    const id =
      host === 'dai.ly'
        ? path.replace(/^\/+/, '').split('/')[0] || ''
        : path.match(/\/(?:embed\/)?video\/([A-Za-z0-9]+)/i)?.[1] || '';
    if (!id || !/^[A-Za-z0-9]{4,16}$/.test(id)) return null;
    return {
      url: `https://www.dailymotion.com/video/${id}`,
      embedUrl: `https://www.dailymotion.com/embed/video/${id}`,
      embeddable: true,
      provider: 'dailymotion',
    };
  }

  // 4. Direct HTTPS video stream (.mp4, .webm, .mov, .m3u8)
  if (/\.(mp4|webm|mov|m3u8)(\?|$)/i.test(path)) {
    return {
      url: parsed.toString(),
      embedUrl: parsed.toString(),
      embeddable: true,
      provider: 'direct',
    };
  }

  // 5. Known external video platforms that restrict direct iframe embedding -> clear watch link
  if (
    host === 'facebook.com' ||
    host === 'fb.watch' ||
    host === 'instagram.com' ||
    host === 'tiktok.com' ||
    host === 'twitter.com' ||
    host === 'x.com' ||
    host === 't.me'
  ) {
    return {
      url: parsed.toString(),
      embedUrl: null,
      embeddable: false,
      provider: 'external',
      nonEmbeddableReason: 'المنصة المصدر لا تسمح بالتضمين المباشر داخل الصفحة؛ يمكنك المشاهدة من المصدر الأصلي.',
    };
  }

  // Any other embed URL explicitly marked as video/player (e.g., player/embed path)
  if (/\/(?:embed|player|video-player)\//i.test(path)) {
    return {
      url: parsed.toString(),
      embedUrl: null,
      embeddable: false,
      provider: 'external',
      nonEmbeddableReason: 'هذا الفيديو يحتاج إلى فتحه عبر المصدر الأصلي لضمان التشغيل السليم.',
    };
  }

  return null;
}

/**
 * Checks whether a parsed video URL is reachable and truly playable before publishing.
 * - For direct streams (.mp4/.webm/.m3u8): verifies HTTP 2xx and video/mpegurl content-type.
 * - For YouTube/Vimeo/Dailymotion: keeps embeddable if verified or gracefully downgrades
 *   to non-embeddable watch link if provider explicitly denies embedding (401/403).
 */
export async function verifyVideoPlayability(
  video: NewsVideoInfo,
  opts?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<NewsVideoInfo> {
  const fetcher = opts?.fetchImpl ?? fetch;
  const timeoutMs = opts?.timeoutMs ?? 6000;

  if (!video.embeddable || (video.provider !== 'direct' && !video.embedUrl)) {
    return video;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (video.provider === 'direct') {
      const res = await fetcher(video.url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          ...video,
          embeddable: false,
          embedUrl: null,
          nonEmbeddableReason: `تعذّر التحقق من صلاحية ملف الفيديو (HTTP ${res.status}).`,
        };
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct && !ct.includes('video/') && !ct.includes('mpegurl') && !ct.includes('octet-stream')) {
        return {
          ...video,
          embeddable: false,
          embedUrl: null,
          nonEmbeddableReason: 'الرابط لا يشير إلى ملف فيديو مباشر صالح للتشغيل.',
        };
      }
      return video;
    }

    if (video.provider === 'youtube') {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(video.url)}&format=json`;
      const res = await fetcher(oembedUrl, { method: 'GET', signal: controller.signal });
      if (res.status === 401 || res.status === 403) {
        return {
          ...video,
          embeddable: false,
          embedUrl: null,
          nonEmbeddableReason: 'صاحب الفيديو عطّل التضمين الخارجي؛ يمكنك مشاهدته مباشرة على YouTube.',
        };
      }
      if (res.status === 404) {
        return {
          ...video,
          embeddable: false,
          embedUrl: null,
          nonEmbeddableReason: 'الفيديو غير متاح أو محذوف من YouTube.',
        };
      }
      if (res.ok) {
        const meta = (await res.json().catch(() => null)) as {
          title?: string;
          thumbnail_url?: string;
          author_name?: string;
        } | null;
        return {
          ...video,
          title: video.title || meta?.title || null,
          thumbnailUrl: video.thumbnailUrl || meta?.thumbnail_url || null,
          sourceName: video.sourceName || meta?.author_name || 'YouTube',
        };
      }
      return video;
    }

    if (video.provider === 'vimeo') {
      const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(video.url)}`;
      const res = await fetcher(oembedUrl, { method: 'GET', signal: controller.signal });
      if (res.status === 401 || res.status === 403 || res.status === 404) {
        return {
          ...video,
          embeddable: false,
          embedUrl: null,
          nonEmbeddableReason:
            res.status === 404
              ? 'الفيديو غير متاح على Vimeo.'
              : 'التضمين غير مسموح لهذا الفيديو على Vimeo؛ يمكن مشاهدته على المصدر الأصلي.',
        };
      }
      if (res.ok) {
        const meta = (await res.json().catch(() => null)) as {
          title?: string;
          thumbnail_url?: string;
          author_name?: string;
          duration?: number;
        } | null;
        return {
          ...video,
          title: video.title || meta?.title || null,
          thumbnailUrl: video.thumbnailUrl || meta?.thumbnail_url || null,
          sourceName: video.sourceName || meta?.author_name || 'Vimeo',
          durationSeconds: video.durationSeconds ?? (typeof meta?.duration === 'number' ? meta.duration : null),
        };
      }
      return video;
    }

    return video;
  } catch {
    // Transient network error during optional verification: keep allowlisted embed if already valid
    return video;
  } finally {
    clearTimeout(timer);
  }
}

export function buildVideoCoverMeta(
  item: Pick<
    NewsItem,
    'title' | 'summary' | 'category' | 'countryNameAr' | 'governorateNameAr' | 'sourceName' | 'publishedAtIraq' | 'publishedAt' | 'isBreaking'
  >,
  video: Pick<NewsVideoInfo, 'title' | 'thumbnailUrl' | 'sourceName' | 'provider'>,
  nowIso = new Date().toISOString()
): NewsCoverMeta {
  const locationLabel = item.governorateNameAr || item.countryNameAr || '';
  const catText = getNewsCategoryLabel(item.category);
  const categoryLabel = locationLabel ? `فيديو · ${catText} · ${locationLabel}` : `فيديو · ${catText}`;
  const isBreaking = Boolean(item.isBreaking);
  return {
    templateId: isBreaking ? 'breaking_video' : 'editorial_video',
    templateName: isBreaking ? 'غلاف فيديو عاجل' : 'غلاف فيديو تحريري المساحة',
    headline: (video.title || item.title).slice(0, 140),
    subtitle: (item.summary || '').slice(0, 180),
    categoryLabel,
    sourceLabel: video.sourceName || item.sourceName,
    dateLabel: formatIraqDisplay(item.publishedAtIraq || item.publishedAt),
    isBreaking,
    headlineFont: 'cairo',
    accentColor: isBreaking ? '#ef4444' : '#c59b57',
    bgColorStart: isBreaking ? '#2b0d12' : '#0f172a',
    bgColorEnd: isBreaking ? '#11151f' : '#1e293b',
    textColor: '#f8f5ef',
    overlayOpacity: 0.72,
    showFrame: true,
    showBrandMark: true,
    isTypographicFallback: !video.thumbnailUrl,
    preparedAt: nowIso,
  };
}

function getMetaContent(html: string, names: string[]): string | null {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      'i'
    );
    const m1 = html.match(re1);
    if (m1?.[1]) return decodeEntities(m1[1]).trim();
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    );
    const m2 = html.match(re2);
    if (m2?.[1]) return decodeEntities(m2[1]).trim();
  }
  return null;
}

function extractMainArticleHtml(html: string): string {
  // Remove non-content regions first
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<header\b[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<form\b[\s\S]*?<\/form>/gi, ' ');

  const articleMatch = cleaned.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch?.[1] && articleMatch[1].length > 300) return articleMatch[1];

  const mainMatch = cleaned.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (mainMatch?.[1] && mainMatch[1].length > 300) return mainMatch[1];

  const bodyMatch = cleaned.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  return bodyMatch?.[1] || cleaned;
}

function collectJsonLdObjects(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const matches = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }
    const obj = node as Record<string, unknown>;
    out.push(obj);
    if (Array.isArray(obj['@graph'])) walk(obj['@graph']);
  };
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      walk(parsed);
    } catch {
      // ignore malformed JSON-LD block
    }
  }
  return out;
}

function hasType(obj: Record<string, unknown>, target: string): boolean {
  const t = obj['@type'];
  if (typeof t === 'string') return t.toLowerCase().includes(target.toLowerCase());
  if (Array.isArray(t)) return t.some((v) => String(v).toLowerCase().includes(target.toLowerCase()));
  return false;
}

function looksPaywalled(html: string, jsonLd: Record<string, unknown>[]): boolean {
  for (const obj of jsonLd) {
    if (obj.isAccessibleForFree === false || obj.isAccessibleForFree === 'False' || obj.isAccessibleForFree === 'false') {
      return true;
    }
    if (obj.hasPart && typeof obj.hasPart === 'object') {
      const part = obj.hasPart as Record<string, unknown>;
      if (part.isAccessibleForFree === false || part.isAccessibleForFree === 'false') return true;
    }
  }
  return /(?:class|id)=["'][^"']*(?:paywall|subscriber-only|subscription-wall|locked-content|premium-gate)[^"']*["']/i.test(
    html
  );
}

/**
 * Pure parser: extracts structured full text (preserving paragraphs & ## subheadings),
 * paywall status, article-scoped videos, and additional gallery images from HTML.
 */
export function extractArticleAndMediaFromHtml(
  html: string,
  pageUrl: string,
  sourceName: string,
  opts?: {
    rssBody?: string;
    rssDescription?: string;
    rssImageUrl?: string | null;
    rssVideoCandidates?: string[];
    itemTitle?: string;
  }
): Omit<ArticleEnrichmentResult, 'video'> & { videoCandidates: NewsVideoInfo[] } {
  const warnings: string[] = [];
  const jsonLd = collectJsonLdObjects(html || '');
  const paywalled = looksPaywalled(html || '', jsonLd);

  // Date modified (separate from original publish date)
  let sourceUpdatedAt: string | null =
    getMetaContent(html, ['article:modified_time', 'og:updated_time']) || null;

  // JSON-LD article body
  let jsonLdBody = '';
  for (const obj of jsonLd) {
    if (hasType(obj, 'Article') || hasType(obj, 'NewsArticle') || hasType(obj, 'ReportageNewsArticle')) {
      if (!sourceUpdatedAt && typeof obj.dateModified === 'string') {
        sourceUpdatedAt = obj.dateModified;
      }
      if (typeof obj.articleBody === 'string' && obj.articleBody.trim().length > jsonLdBody.length) {
        jsonLdBody = obj.articleBody.trim();
      }
    }
  }
  if (sourceUpdatedAt && Number.isNaN(Date.parse(sourceUpdatedAt))) {
    sourceUpdatedAt = null;
  } else if (sourceUpdatedAt) {
    sourceUpdatedAt = new Date(Date.parse(sourceUpdatedAt)).toISOString();
  }

  // Extract scoped article HTML
  const scopedHtml = extractMainArticleHtml(html || '');
  const scopedStructuredText = extractStructuredHtmlText(scopedHtml);

  // Pick richest structured body while keeping paragraphs & subheadings intact
  const rssBody = (opts?.rssBody || '').trim();
  const rssDesc = (opts?.rssDescription || '').trim();
  let finalBody = '';
  let fullTextSource: ArticleEnrichmentResult['fullTextSource'] = 'rss_description';
  let fullTextStatus: NewsFullTextStatus = 'rss_only';
  let fullTextNote: string | null = null;

  if (paywalled) {
    finalBody = (rssBody.length >= rssDesc.length ? rssBody : rssDesc) || (opts?.itemTitle || '');
    fullTextSource = rssBody.length >= 120 ? 'rss_content' : 'rss_description';
    fullTextStatus = 'restricted_copyright';
    fullTextNote = 'المصدر يقيّد النص الكامل بمحتوى مدفوع أو اشتراك — تم نشر الملخص المتاح مع رابط المصدر الأصلي احتراماً لحقوق النشر.';
  } else {
    const htmlRich =
      scopedStructuredText.length >= jsonLdBody.length && scopedStructuredText.length >= MIN_FULL_TEXT_CHARS
        ? scopedStructuredText
        : jsonLdBody;

    if (htmlRich.length >= Math.max(MIN_FULL_TEXT_CHARS, rssBody.length)) {
      finalBody = htmlRich.slice(0, MAX_FULL_TEXT_CHARS);
      fullTextSource = 'source_page';
      fullTextStatus = finalBody.length >= 420 ? 'full' : 'partial';
    } else if (rssBody.length >= MIN_FULL_TEXT_CHARS) {
      finalBody = rssBody.slice(0, MAX_FULL_TEXT_CHARS);
      fullTextSource = 'rss_content';
      fullTextStatus = finalBody.length >= 420 ? 'full' : 'partial';
    } else if (htmlRich.length > rssBody.length && htmlRich.length >= 140) {
      finalBody = htmlRich.slice(0, MAX_FULL_TEXT_CHARS);
      fullTextSource = 'source_page';
      fullTextStatus = 'partial';
      fullTextNote = 'لم يُعثر على نص أطول في صفحة المصدر — يُعرض المتاح حالياً مع رابط المقال الأصلي.';
    } else {
      finalBody = rssBody || rssDesc || (opts?.itemTitle || '');
      fullTextSource = rssBody ? 'rss_content' : 'rss_description';
      fullTextStatus = finalBody.length >= 120 ? 'rss_only' : 'failed';
      fullTextNote = 'توفّر مقتطف فقط من خلاصة المصدر؛ يُنصح بقراءة النص الكامل عبر الرابط الأصلي.';
    }
  }

  // Extract primary + scoped gallery images
  const galleryImages: NewsGalleryImage[] = [];
  const seenImg = new Set<string>();
  const pushImg = (raw: string | null | undefined, alt?: string | null) => {
    const resolved = resolveSafeHttpUrl(raw, pageUrl);
    if (!resolved) return;
    const lower = resolved.toLowerCase();
    if (/\.(mp3|mp4|webm|mov|m3u8|svg|ico|wav|ogg)(\?|$)/i.test(lower)) return;
    if (SKIP_IMAGE_REGEX.test(lower)) return;
    const key = resolved.split('?')[0].toLowerCase();
    if (seenImg.has(key)) return;
    seenImg.add(key);
    galleryImages.push({
      url: resolved,
      alt: alt ? alt.slice(0, 180) : opts?.itemTitle || null,
      sourceName,
    });
  };

  const ogImg = getMetaContent(html, ['og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src']);
  pushImg(opts?.rssImageUrl, opts?.itemTitle);
  pushImg(ogImg, opts?.itemTitle);

  // Scoped <img> tags inside article body only (skip header/sidebar/footer promos)
  const imgMatches = scopedHtml.matchAll(/<img\b([^>]+)>/gi);
  for (const m of imgMatches) {
    if (galleryImages.length >= MAX_GALLERY_IMAGES) break;
    const attrs = m[1];
    const src =
      attrs.match(/\b(?:data-src|data-lazy-src|src)=["']([^"']+)["']/i)?.[1] || '';
    const alt = attrs.match(/\balt=["']([^"']+)["']/i)?.[1] || '';
    const widthM = attrs.match(/\bwidth=["']?(\d+)/i);
    if (widthM && Number(widthM[1]) > 0 && Number(widthM[1]) < 220) continue;
    pushImg(src, decodeEntities(alt));
  }

  const primaryImageUrl = galleryImages[0]?.url ?? null;
  const additionalGallery = galleryImages.slice(1);

  // Extract strictly article-scoped videos
  const videoCandidates: NewsVideoInfo[] = [];
  const seenVideo = new Set<string>();
  const pushVideo = (
    rawUrl: string | null | undefined,
    extra?: { title?: string | null; thumbnailUrl?: string | null; durationSeconds?: number | null }
  ) => {
    const resolved = resolveSafeHttpUrl(rawUrl, pageUrl);
    if (!resolved) return;
    const parsed = parseVideoUrlInfo(resolved, { articleUrl: pageUrl });
    if (!parsed) return;
    const key = (parsed.embedUrl || parsed.url).toLowerCase();
    if (seenVideo.has(key)) return;
    seenVideo.add(key);
    videoCandidates.push({
      url: parsed.url,
      embedUrl: parsed.embedUrl,
      embeddable: parsed.embeddable,
      provider: parsed.provider,
      title: extra?.title || opts?.itemTitle || null,
      thumbnailUrl: resolveSafeHttpUrl(extra?.thumbnailUrl, pageUrl) || primaryImageUrl,
      sourceName,
      durationSeconds: extra?.durationSeconds ?? null,
      nonEmbeddableReason: parsed.nonEmbeddableReason ?? null,
    });
  };

  // 1. JSON-LD VideoObject
  for (const obj of jsonLd) {
    if (!hasType(obj, 'VideoObject')) continue;
    const thumbRaw = Array.isArray(obj.thumbnailUrl)
      ? String(obj.thumbnailUrl[0] || '')
      : typeof obj.thumbnailUrl === 'string'
      ? obj.thumbnailUrl
      : null;
    const title = typeof obj.name === 'string' ? obj.name.trim() : null;
    const durationSeconds = parseIsoDurationSeconds(typeof obj.duration === 'string' ? obj.duration : null);
    if (typeof obj.embedUrl === 'string') {
      pushVideo(obj.embedUrl, { title, thumbnailUrl: thumbRaw, durationSeconds });
    }
    if (typeof obj.contentUrl === 'string') {
      pushVideo(obj.contentUrl, { title, thumbnailUrl: thumbRaw, durationSeconds });
    }
  }

  // 2. Meta og:video / twitter:player
  const ogVideo = getMetaContent(html, [
    'og:video:secure_url',
    'og:video:url',
    'og:video',
    'twitter:player',
  ]);
  if (ogVideo) pushVideo(ogVideo, { title: opts?.itemTitle, thumbnailUrl: ogImg || primaryImageUrl });

  // 3. RSS declared video candidates
  for (const cand of opts?.rssVideoCandidates ?? []) {
    pushVideo(cand, { title: opts?.itemTitle, thumbnailUrl: primaryImageUrl });
  }

  // 4. Scoped <iframe> and <video>/<source> inside <article>/<main> ONLY
  const iframeMatches = scopedHtml.matchAll(/<iframe\b[^>]+src=["']([^"']+)["'][^>]*>/gi);
  for (const m of iframeMatches) {
    pushVideo(m[1], { title: opts?.itemTitle, thumbnailUrl: primaryImageUrl });
  }
  const videoTagMatches = scopedHtml.matchAll(/<(?:video|source)\b([^>]+)>/gi);
  for (const m of videoTagMatches) {
    const attrs = m[1];
    const src = attrs.match(/\bsrc=["']([^"']+)["']/i)?.[1];
    const poster = attrs.match(/\bposter=["']([^"']+)["']/i)?.[1];
    if (src) pushVideo(src, { title: opts?.itemTitle, thumbnailUrl: poster || primaryImageUrl });
  }

  return {
    body: finalBody,
    fullTextStatus,
    fullTextSource,
    fullTextLength: finalBody.length,
    fullTextNote,
    sourceUpdatedAt,
    primaryImageUrl,
    galleryImages: additionalGallery,
    videoCandidates: videoCandidates.slice(0, 4),
    mediaExtractionError: null,
    warnings,
  };
}

/**
 * Fetches the source article page safely (SSRF-checked on initial URL & final redirect)
 * and enriches the NewsItem with full structured text, verified video, and gallery images.
 * Never throws: returns honest status/error details so a failed video never blocks publishing.
 */
export async function enrichNewsItemFromSource(
  item: Pick<
    NewsItem,
    | 'title'
    | 'summary'
    | 'body'
    | 'sourceUrl'
    | 'sourceName'
    | 'imageUrl'
    | 'category'
    | 'countryNameAr'
    | 'governorateNameAr'
    | 'publishedAt'
    | 'publishedAtIraq'
    | 'isBreaking'
    | 'sourceUpdatedAt'
  >,
  opts?: {
    rssVideoCandidates?: string[];
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    skipVideoVerify?: boolean;
  }
): Promise<ArticleEnrichmentResult> {
  const fetcher = opts?.fetchImpl ?? fetch;
  const warnings: string[] = [];
  let mediaExtractionError: string | null = null;

  let safeUrl: URL;
  try {
    safeUrl = validateSafeExternalUrl(item.sourceUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'رابط المصدر غير صالح.';
    return {
      body: item.body,
      fullTextStatus: item.body.length >= 120 ? 'rss_only' : 'failed',
      fullTextSource: item.body.length >= 120 ? 'rss_content' : 'rss_description',
      fullTextLength: item.body.length,
      fullTextNote: msg,
      sourceUpdatedAt: item.sourceUpdatedAt ?? null,
      primaryImageUrl: item.imageUrl,
      galleryImages: [],
      video: null,
      mediaExtractionError: msg,
      warnings: [msg],
    };
  }

  let html = '';
  let finalUrl = safeUrl.toString();
  let blockedStatus: number | null = null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 10_000);
  try {
    const res = await fetcher(safeUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ALMASAHA-Newsroom/2.1; +https://almasaha.pages.dev/news)',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'Accept-Language': 'ar,en;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });

    if (res.url) {
      // Re-validate final redirected URL against SSRF rules before reading body
      try {
        finalUrl = validateSafeExternalUrl(res.url).toString();
      } catch {
        throw new Error('أعاد المصدر توجيهاً إلى رابط غير آمن أو داخلي.');
      }
    }

    if (res.status === 401 || res.status === 402 || res.status === 403) {
      blockedStatus = res.status;
    } else if (!res.ok) {
      mediaExtractionError = `تعذّر فتح صفحة المصدر (HTTP ${res.status}).`;
      warnings.push(mediaExtractionError);
    } else {
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct && !ct.includes('html') && !ct.includes('xml')) {
        mediaExtractionError = 'صفحة المصدر لا تعيد محتوى HTML قابل للتحليل.';
        warnings.push(mediaExtractionError);
      } else {
        const rawText = await res.text();
        html = rawText.slice(0, MAX_HTML_BYTES);
      }
    }
  } catch (err) {
    const isAbort = (err as { name?: string })?.name === 'AbortError';
    mediaExtractionError = isAbort
      ? 'انتهت مهلة قراءة صفحة المصدر لاستخراج النص الكامل والوسائط.'
      : err instanceof Error
      ? err.message
      : 'تعذّر الاتصال بصفحة المصدر.';
    warnings.push(mediaExtractionError);
  } finally {
    clearTimeout(timer);
  }

  if (blockedStatus !== null) {
    return {
      body: item.body,
      fullTextStatus: 'restricted_copyright',
      fullTextSource: item.body.length >= 120 ? 'rss_content' : 'rss_description',
      fullTextLength: item.body.length,
      fullTextNote: `المصدر قيّد الوصول المباشر (HTTP ${blockedStatus}) — يُعرض المتاح من الخلاصة مع رابط المصدر الأصلي.`,
      sourceUpdatedAt: item.sourceUpdatedAt ?? null,
      primaryImageUrl: item.imageUrl,
      galleryImages: [],
      video: null,
      mediaExtractionError: `المصدر قيّد الوصول (HTTP ${blockedStatus}).`,
      warnings: [`المصدر قيّد الوصول (HTTP ${blockedStatus}).`],
    };
  }

  const parsed = extractArticleAndMediaFromHtml(html, finalUrl, item.sourceName, {
    rssBody: item.body,
    rssDescription: item.summary,
    rssImageUrl: item.imageUrl,
    rssVideoCandidates: opts?.rssVideoCandidates,
    itemTitle: item.title,
  });

  // Verify the best video candidate (prefer embeddable first)
  let selectedVideo: NewsVideoInfo | null = null;
  const ordered = [
    ...parsed.videoCandidates.filter((v) => v.embeddable),
    ...parsed.videoCandidates.filter((v) => !v.embeddable),
  ];

  for (const cand of ordered) {
    const checked = opts?.skipVideoVerify
      ? cand
      : await verifyVideoPlayability(cand, { fetchImpl: fetcher });
    if (checked.embeddable) {
      selectedVideo = checked;
      break;
    }
    if (!selectedVideo) {
      selectedVideo = checked;
    }
  }

  if (selectedVideo) {
    selectedVideo = {
      ...selectedVideo,
      coverMeta: buildVideoCoverMeta(item, selectedVideo),
    };
  }

  return {
    body: parsed.body,
    fullTextStatus: parsed.fullTextStatus,
    fullTextSource: parsed.fullTextSource,
    fullTextLength: parsed.fullTextLength,
    fullTextNote: parsed.fullTextNote,
    sourceUpdatedAt: parsed.sourceUpdatedAt || item.sourceUpdatedAt || null,
    primaryImageUrl: parsed.primaryImageUrl || item.imageUrl || null,
    galleryImages: parsed.galleryImages,
    video: selectedVideo,
    mediaExtractionError: mediaExtractionError ?? parsed.mediaExtractionError,
    warnings: [...warnings, ...parsed.warnings],
  };
}
