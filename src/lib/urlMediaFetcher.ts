import {
  extractMediaDurationFromUrl,
  formatBytes,
  getVimeoEmbedUrl,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isSoundCloudUrl,
  isValidHttpUrl,
  isVimeoUrl,
  isYouTubeUrl,
  parseYouTubeVideoId,
} from './mediaMeta';
import { resolveSoundCloudTrack } from './soundcloud';

export type FetchedMediaStatus =
  | 'ok'
  | 'partial'
  | 'invalid_url'
  | 'unsupported'
  | 'unreachable';

export type FetchedProvider = 'youtube' | 'vimeo' | 'direct' | 'soundcloud' | 'unknown';

export interface FetchedMediaInfo {
  status: FetchedMediaStatus;
  provider: FetchedProvider;
  /** Whether the URL can be played directly or embedded legally as-is */
  playable: boolean;
  /** Suggested mode for the editor */
  suggestedMode: 'direct' | 'youtube' | 'vimeo' | 'soundcloud' | null;
  url: string;
  embedUrl?: string;
  title?: string;
  description?: string;
  authorName?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  contentType?: string;
  contentLength?: number;
  sourceName?: string;
  sourceUrl?: string;
  /** Human-readable Arabic summary of what was fetched or why it failed */
  message: string;
  /** Exact list of real fields that were retrieved (never fakes) */
  fetchedFields: string[];
}

function cleanFileNameToTitle(url: URL): string | undefined {
  try {
    const raw = url.pathname.split('/').filter(Boolean).pop() ?? '';
    if (!raw) return undefined;
    const decoded = decodeURIComponent(raw);
    const noExt = decoded.replace(/\.(mp3|m4a|wav|ogg|oga|aac|flac|mp4|webm|mov)$/i, '');
    const cleaned = noExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 2) return undefined;
    return cleaned;
  } catch {
    return undefined;
  }
}

function hasDirectAudioExtension(pathname: string): boolean {
  return /\.(mp3|m4a|wav|ogg|oga|mp4|aac)(\?|$)/i.test(pathname);
}

function hasDirectVideoExtension(pathname: string): boolean {
  return /\.(mp4|webm|mov|m4v)(\?|$)/i.test(pathname);
}

async function fetchJsonWithTimeout(endpoint: string, timeoutMs = 8000): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function probeDirectHeaders(
  url: string,
  timeoutMs = 7000
): Promise<{ ok: boolean; contentType?: string; contentLength?: number; blockedByCors?: boolean }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (!res.ok) {
      return { ok: false };
    }
    const contentType = res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() || undefined;
    const lenRaw = res.headers.get('content-length');
    const contentLength = lenRaw && /^\d+$/.test(lenRaw) ? Number(lenRaw) : undefined;
    return { ok: true, contentType, contentLength };
  } catch {
    return { ok: false, blockedByCors: true };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches real, publicly accessible metadata from supported URLs using official
 * oEmbed APIs (YouTube, Vimeo, SoundCloud) and direct HEAD/HTML5 media metadata probing.
 *
 * - Never bypasses DRM/site protections or converts YouTube to MP3.
 * - Never invents fake metadata or claims success when nothing was actually retrieved.
 */
export async function fetchMediaInfoFromUrl(
  rawUrl: string,
  expectedKind: 'audio' | 'video'
): Promise<FetchedMediaInfo> {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed || !isValidHttpUrl(trimmed)) {
    return {
      status: 'invalid_url',
      provider: 'unknown',
      playable: false,
      suggestedMode: null,
      url: trimmed,
      message: 'الرابط غير صالح. يرجى التأكد من أن الرابط يبدأ بـ https:// أو http://',
      fetchedFields: [],
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      status: 'invalid_url',
      provider: 'unknown',
      playable: false,
      suggestedMode: null,
      url: trimmed,
      message: 'تعذّر قراءة الرابط المدخل. تحقق من صحة الصيغة.',
      fetchedFields: [],
    };
  }

  // 1) YouTube (official oEmbed + nocookie embed; NEVER extracts MP3)
  if (isYouTubeUrl(trimmed)) {
    const id = parseYouTubeVideoId(trimmed);
    if (!id) {
      return {
        status: 'invalid_url',
        provider: 'youtube',
        playable: false,
        suggestedMode: null,
        url: trimmed,
        sourceName: 'YouTube',
        sourceUrl: trimmed,
        message: 'رابط YouTube غير صالح أو لا يحتوي معرّف فيديو واضح.',
        fetchedFields: [],
      };
    }

    const embedUrl = getYouTubeEmbedUrl(trimmed) ?? undefined;
    const fallbackThumb = getYouTubeThumbnailUrl(trimmed) ?? undefined;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${id}`
    )}&format=json`;
    const data = await fetchJsonWithTimeout(oembedUrl);

    const title = typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
    const authorName =
      typeof data?.author_name === 'string' && data.author_name.trim()
        ? data.author_name.trim()
        : undefined;
    const thumbnailUrl =
      (typeof data?.thumbnail_url === 'string' && data.thumbnail_url.trim()
        ? data.thumbnail_url.trim()
        : undefined) || fallbackThumb;

    const fetchedFields: string[] = [];
    if (title) fetchedFields.push('العنوان');
    if (authorName) fetchedFields.push(expectedKind === 'audio' ? 'القناة/المؤدي' : 'القناة');
    if (thumbnailUrl) fetchedFields.push('الصورة المصغّرة');
    if (embedUrl) fetchedFields.push('التضمين الرسمي');

    if (data && title) {
      return {
        status: 'ok',
        provider: 'youtube',
        playable: true,
        suggestedMode: 'youtube',
        url: trimmed,
        embedUrl,
        title,
        authorName,
        thumbnailUrl,
        sourceName: 'YouTube',
        sourceUrl: `https://www.youtube.com/watch?v=${id}`,
        fetchedFields,
        message:
          expectedKind === 'audio'
            ? `تم جلب بيانات YouTube بنجاح (${fetchedFields.join('، ')}). سيُعرض عبر التضمين الرسمي دون استخراج MP3.`
            : `تم جلب بيانات الفيديو من YouTube بنجاح (${fetchedFields.join('، ')}).`,
      };
    }

    return {
      status: 'partial',
      provider: 'youtube',
      playable: true,
      suggestedMode: 'youtube',
      url: trimmed,
      embedUrl,
      thumbnailUrl,
      sourceName: 'YouTube',
      sourceUrl: `https://www.youtube.com/watch?v=${id}`,
      fetchedFields,
      message:
        'تعذّر قراءة عنوان الفيديو من YouTube (قد يكون خاصاً أو يمنع القراءة الآلية). تم تجهيز التضمين الرسمي والصورة المصغّرة، ويمكنك إدخال العنوان والوصف يدوياً.',
    };
  }

  // 2) Vimeo (official oEmbed)
  if (isVimeoUrl(trimmed)) {
    const embedUrl = getVimeoEmbedUrl(trimmed) ?? undefined;
    if (!embedUrl) {
      return {
        status: 'invalid_url',
        provider: 'vimeo',
        playable: false,
        suggestedMode: null,
        url: trimmed,
        sourceName: 'Vimeo',
        sourceUrl: trimmed,
        message: 'رابط Vimeo غير صالح. استخدم رابط فيديو مثل https://vimeo.com/123456789',
        fetchedFields: [],
      };
    }

    const data = await fetchJsonWithTimeout(
      `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(trimmed)}`
    );

    const title = typeof data?.title === 'string' && data.title.trim() ? data.title.trim() : undefined;
    const description =
      typeof data?.description === 'string' && data.description.trim()
        ? data.description.trim()
        : undefined;
    const authorName =
      typeof data?.author_name === 'string' && data.author_name.trim()
        ? data.author_name.trim()
        : undefined;
    const thumbnailUrl =
      typeof data?.thumbnail_url === 'string' && data.thumbnail_url.trim()
        ? data.thumbnail_url.trim()
        : undefined;
    const durationSeconds =
      typeof data?.duration === 'number' && Number.isFinite(data.duration) && data.duration > 0
        ? Math.round(data.duration)
        : undefined;

    const fetchedFields: string[] = [];
    if (title) fetchedFields.push('العنوان');
    if (authorName) fetchedFields.push('صاحب العمل');
    if (description) fetchedFields.push('الوصف');
    if (durationSeconds) fetchedFields.push('المدة');
    if (thumbnailUrl) fetchedFields.push('الصورة المصغّرة');

    if (expectedKind === 'audio') {
      return {
        status: 'unsupported',
        provider: 'vimeo',
        playable: false,
        suggestedMode: null,
        url: trimmed,
        embedUrl,
        title,
        description,
        authorName,
        thumbnailUrl,
        durationSeconds,
        sourceName: 'Vimeo',
        sourceUrl: trimmed,
        fetchedFields,
        message:
          'روابط Vimeo مخصّصة لقسم المرئيات والفيديو ولا تعمل كملف صوت MP3 مباشر. يمكنك إضافتها في قسم المرئيات أو رفع ملف صوتي مرخّص من جهازك.',
      };
    }

    if (data && (title || thumbnailUrl || durationSeconds)) {
      return {
        status: 'ok',
        provider: 'vimeo',
        playable: true,
        suggestedMode: 'vimeo',
        url: trimmed,
        embedUrl,
        title,
        description,
        authorName,
        thumbnailUrl,
        durationSeconds,
        sourceName: 'Vimeo',
        sourceUrl: trimmed,
        fetchedFields,
        message: `تم جلب بيانات الفيديو من Vimeo بنجاح (${fetchedFields.join('، ')}).`,
      };
    }

    return {
      status: 'partial',
      provider: 'vimeo',
      playable: true,
      suggestedMode: 'vimeo',
      url: trimmed,
      embedUrl,
      sourceName: 'Vimeo',
      sourceUrl: trimmed,
      fetchedFields: ['التضمين الرسمي'],
      message:
        'تعذّر جلب بيانات Vimeo الكاملة (قد يكون الفيديو خاصاً أو محمياً). تم تجهيز التضمين الرسمي، ويمكنك إكمال العنوان والوصف يدوياً.',
    };
  }

  // 3) SoundCloud (supports short on.soundcloud.com links via official oEmbed + Widget API)
  if (isSoundCloudUrl(trimmed) || parsed.hostname.toLowerCase().includes('soundcloud.com')) {
    const resolved = await resolveSoundCloudTrack(trimmed, { skipCache: true });

    const fetchedFields: string[] = [];
    if (resolved.title) fetchedFields.push('العنوان');
    if (resolved.authorName) fetchedFields.push('المؤدي');
    if (resolved.description) fetchedFields.push('الوصف');
    if (resolved.thumbnailUrl) fetchedFields.push('صورة الغلاف');
    if (resolved.widgetUrl) fetchedFields.push('مشغّل SoundCloud الرسمي');

    if (expectedKind === 'video') {
      return {
        status: 'unsupported',
        provider: 'soundcloud',
        playable: false,
        suggestedMode: null,
        url: trimmed,
        title: resolved.title,
        authorName: resolved.authorName,
        description: resolved.description,
        thumbnailUrl: resolved.thumbnailUrl,
        sourceName: 'SoundCloud',
        sourceUrl: trimmed,
        fetchedFields,
        message:
          'روابط SoundCloud مخصّصة للمحتوى الصوتي (الأغاني والشعر الصوتي والبودكاست) ولا تعمل كمصدر فيديو.',
      };
    }

    if (resolved.ok && resolved.playable && resolved.widgetUrl) {
      return {
        status: 'ok',
        provider: 'soundcloud',
        playable: true,
        suggestedMode: 'soundcloud',
        url: trimmed,
        embedUrl: resolved.widgetUrl,
        title: resolved.title,
        authorName: resolved.authorName,
        description: resolved.description,
        thumbnailUrl: resolved.thumbnailUrl,
        sourceName: 'SoundCloud',
        sourceUrl: trimmed,
        fetchedFields,
        message: `تم التحقق من رابط SoundCloud وجلب البيانات (${fetchedFields.join('، ')}). سيُشغّل عبر مشغّل SoundCloud الرسمي داخل مشغّل المساحة المركزي دون استخراج ملفات غير مصرح بها.`,
      };
    }

    return {
      status: 'unsupported',
      provider: 'soundcloud',
      playable: false,
      suggestedMode: null,
      url: trimmed,
      title: resolved.title,
      authorName: resolved.authorName,
      description: resolved.description,
      thumbnailUrl: resolved.thumbnailUrl,
      sourceName: 'SoundCloud',
      sourceUrl: trimmed,
      fetchedFields,
      message:
        resolved.error ||
        'لا يمكن تشغيل هذا الرابط من SoundCloud خارج المنصة حالياً. تحقق من صلاحية الرابط أو افتح المصدر الأصلي.',
    };
  }

  // 4) Direct audio/video file probing (HEAD headers + HTML5 metadata duration)
  const looksDirect =
    expectedKind === 'audio'
      ? hasDirectAudioExtension(parsed.pathname)
      : hasDirectVideoExtension(parsed.pathname);

  const [head, durationSeconds] = await Promise.all([
    probeDirectHeaders(trimmed),
    extractMediaDurationFromUrl(trimmed, expectedKind, 7000),
  ]);

  const mimeMatches =
    head.contentType !== undefined &&
    (expectedKind === 'audio'
      ? head.contentType.startsWith('audio/') || head.contentType === 'application/ogg'
      : head.contentType.startsWith('video/'));

  const fetchedFields: string[] = [];
  if (durationSeconds && durationSeconds > 0) fetchedFields.push('المدة');
  if (head.contentLength && head.contentLength > 0) fetchedFields.push(`الحجم (${formatBytes(head.contentLength)})`);
  if (head.contentType && mimeMatches) fetchedFields.push(`الصيغة (${head.contentType})`);

  const isPlayableDirect = mimeMatches || (durationSeconds !== null && durationSeconds > 0) || looksDirect;

  if (durationSeconds && durationSeconds > 0) {
    return {
      status: 'ok',
      provider: 'direct',
      playable: true,
      suggestedMode: 'direct',
      url: trimmed,
      durationSeconds,
      contentType: head.contentType,
      contentLength: head.contentLength,
      sourceName: parsed.hostname.replace(/^www\./, ''),
      sourceUrl: trimmed,
      title: undefined, // Never pretend a filename is an official editorial title — we leave title to user or let them type it
      fetchedFields,
      message: `تم التحقق من صلاحية الرابط المباشر وجلب البيانات (${fetchedFields.join('، ')}). يمكنك الآن استكمال العنوان والوصف والغلاف اختيارياً.`,
    };
  }

  if (mimeMatches && head.ok) {
    return {
      status: 'partial',
      provider: 'direct',
      playable: true,
      suggestedMode: 'direct',
      url: trimmed,
      contentType: head.contentType,
      contentLength: head.contentLength,
      sourceName: parsed.hostname.replace(/^www\./, ''),
      sourceUrl: trimmed,
      fetchedFields,
      message: `الرابط يشير إلى ملف ${expectedKind === 'audio' ? 'صوتي' : 'فيديو'} مباشر صالح (${fetchedFields.join('، ')}). تعذّر قراءة المدة تلقائياً؛ يمكنك إدخالها يدوياً.`,
    };
  }

  if (head.ok && head.contentType && !mimeMatches && head.contentType.includes('text/html')) {
    return {
      status: 'unsupported',
      provider: 'unknown',
      playable: false,
      suggestedMode: null,
      url: trimmed,
      contentType: head.contentType,
      sourceName: parsed.hostname.replace(/^www\./, ''),
      sourceUrl: trimmed,
      fetchedFields: [],
      message:
        'هذا الرابط يفتح صفحة ويب وليس ملف وسائط مباشراً ولا مصدراً يدعم التضمين الرسمي. استخدم رابط MP3/MP4 مباشراً، أو YouTube/Vimeo رسمياً، أو ارفع الملف من جهازك.',
    };
  }

  if (looksDirect) {
    const fileHint = cleanFileNameToTitle(parsed);
    return {
      status: 'partial',
      provider: 'direct',
      playable: isPlayableDirect,
      suggestedMode: 'direct',
      url: trimmed,
      sourceName: parsed.hostname.replace(/^www\./, ''),
      sourceUrl: trimmed,
      fetchedFields: fileHint ? ['امتداد الملف'] : [],
      message:
        'يبدو الرابط ملفاً مباشراً لكن الخادم الخارجي منع قراءة البيانات الوصفية أو لم يستجب ضمن المهلة (CORS/الشبكة). يمكنك تجربته في المعاينة أو رفع الملف مباشرة من جهازك.',
    };
  }

  return {
    status: head.blockedByCors ? 'unreachable' : 'unsupported',
    provider: 'unknown',
    playable: false,
    suggestedMode: null,
    url: trimmed,
    sourceName: parsed.hostname.replace(/^www\./, ''),
    sourceUrl: trimmed,
    fetchedFields: [],
    message:
      'المصدر لا يدعم التشغيل المباشر أو التضمين الرسمي أو تعذّر الوصول إلى الملف. استخدم رابطاً مباشراً (MP3/MP4)، أو رابط YouTube/Vimeo رسمياً، أو ارفع الملف من جهازك.',
  };
}
