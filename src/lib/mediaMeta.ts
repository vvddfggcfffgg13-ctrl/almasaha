export type AudioSourceKind = 'storage' | 'direct' | 'youtube' | 'soundcloud' | 'spotify' | 'invalid';
export type VideoProviderKind = 'storage' | 'youtube' | 'vimeo' | 'direct';

export interface MediaExtraMeta {
  subtitle?: string;
  seo_title?: string;
  seo_description?: string;
  seo_keywords?: string;
  cover_alt?: string;
  cover_caption?: string;
  source_file_name?: string;
  source_file_size?: number;
  storage_bucket?: string;
  storage_path?: string;
  cover_storage_bucket?: string;
  cover_storage_path?: string;
  source_name?: string;
  source_url?: string;
}

const META_STORAGE_KEY = 'almasaha-media-extra-meta-v1';

export const AUDIO_MAX_BYTES = 100 * 1024 * 1024; // 100 MB (matches 004_storage.sql)
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024; // 200 MB (matches 004_storage.sql)
export const MEDIA_COVER_MAX_BYTES = 10 * 1024 * 1024; // 10 MB (matches 004_storage.sql)

export const ALLOWED_AUDIO_MIMES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/x-m4a',
  'audio/m4a',
] as const;

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

export const ALLOWED_MEDIA_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export function formatBytes(bytes?: number | null): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function normalizeAudioMime(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (raw === 'audio/mp3' || ext === 'mp3') return 'audio/mpeg';
  if (raw === 'audio/m4a' || raw === 'audio/x-m4a' || ext === 'm4a') return 'audio/x-m4a';
  if (raw === 'audio/x-wav' || ext === 'wav') return 'audio/wav';
  if (ext === 'ogg' || ext === 'oga') return 'audio/ogg';
  if (ext === 'mp4') return 'audio/mp4';
  if (raw) return raw;
  return 'application/octet-stream';
}

export function normalizeVideoMime(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'mp4' || raw === 'video/mp4') return 'video/mp4';
  if (ext === 'webm' || raw === 'video/webm') return 'video/webm';
  if (ext === 'mov' || raw === 'video/quicktime') return 'video/quicktime';
  if (raw) return raw;
  return 'application/octet-stream';
}

export function normalizeCoverMime(file: File): string {
  const raw = (file.type || '').toLowerCase().trim();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (raw === 'image/jpg' || raw === 'image/jpeg' || ext === 'jpg' || ext === 'jpeg') {
    return 'image/jpeg';
  }
  if (raw === 'image/png' || ext === 'png') return 'image/png';
  if (raw === 'image/webp' || ext === 'webp') return 'image/webp';
  return raw || 'application/octet-stream';
}

export function validateAudioFile(file: File): string | null {
  const mime = normalizeAudioMime(file);
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowedExts = new Set(['mp3', 'm4a', 'wav', 'ogg', 'oga', 'mp4']);
  if (!ALLOWED_AUDIO_MIMES.includes(mime as (typeof ALLOWED_AUDIO_MIMES)[number]) && !allowedExts.has(ext)) {
    return 'صيغة الملف الصوتي غير مدعومة. يُفضّل MP3، وتدعم الحاوية أيضاً: M4A، WAV، OGG، MP4.';
  }
  if (file.size <= 0) return 'الملف المحدد فارغ.';
  if (file.size > AUDIO_MAX_BYTES) {
    return `حجم الملف (${formatBytes(file.size)}) يتجاوز الحد الأقصى المسموح في التخزين (100 MB).`;
  }
  return null;
}

export function validateVideoFile(file: File): string | null {
  const mime = normalizeVideoMime(file);
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const allowedExts = new Set(['mp4', 'webm', 'mov']);
  if (!ALLOWED_VIDEO_MIMES.includes(mime as (typeof ALLOWED_VIDEO_MIMES)[number]) && !allowedExts.has(ext)) {
    return 'صيغة الفيديو غير مدعومة في التخزين. الصيغ المسموحة: MP4، WebM، MOV.';
  }
  if (file.size <= 0) return 'الملف المحدد فارغ.';
  if (file.size > VIDEO_MAX_BYTES) {
    return `حجم الفيديو (${formatBytes(file.size)}) يتجاوز الحد الأقصى المسموح في التخزين (200 MB).`;
  }
  return null;
}

export function validateCoverImageFile(file: File): string | null {
  const mime = normalizeCoverMime(file);
  if (!ALLOWED_MEDIA_IMAGE_MIMES.includes(mime as (typeof ALLOWED_MEDIA_IMAGE_MIMES)[number])) {
    return 'صيغة صورة الغلاف غير مدعومة. الصيغ المسموحة: JPG، PNG، WebP.';
  }
  if (file.size <= 0) return 'الصورة المحددة فارغة.';
  if (file.size > MEDIA_COVER_MAX_BYTES) {
    return `حجم الصورة (${formatBytes(file.size)}) يتجاوز الحد الأقصى المسموح (10 MB).`;
  }
  return null;
}

export function parseYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live' || p === 'v');
      if (markerIdx >= 0 && parts[markerIdx + 1]) {
        const id = parts[markerIdx + 1];
        return /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function isYouTubeUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host.includes('youtube.com') || host.includes('youtu.be') || host.includes('youtube-nocookie.com');
  } catch {
    return false;
  }
}

export function isVimeoUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const host = new URL(url.trim()).hostname.toLowerCase();
    return host.includes('vimeo.com');
  } catch {
    return false;
  }
}

export function getYouTubeEmbedUrl(
  url?: string | null,
  options?: { autoPlay?: boolean }
): string | null {
  const id = parseYouTubeVideoId(url);
  if (!id) return null;
  const params = new URLSearchParams({ rel: '0' });
  if (options?.autoPlay) params.set('autoplay', '1');
  return `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(url?: string | null): string | null {
  const id = parseYouTubeVideoId(url);
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : null;
}

export function isSoundCloudUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    return (
      host === 'soundcloud.com' ||
      host === 'on.soundcloud.com' ||
      host === 'snd.sc' ||
      host === 'w.soundcloud.com'
    );
  } catch {
    return false;
  }
}

export function extractSoundCloudEmbedUrl(oembedHtml?: string | null): string | null {
  if (!oembedHtml) return null;
  const match = oembedHtml.match(/src=["'](https:\/\/w\.soundcloud\.com\/player\/[^"']+)["']/i);
  if (!match) return null;
  return match[1].replace(/&amp;/g, '&');
}

export function buildSoundCloudWidgetUrl(
  trackOrPageUrl: string,
  options?: { color?: string; autoPlay?: boolean }
): string {
  const params = new URLSearchParams();
  params.set('url', trackOrPageUrl.trim());
  params.set('auto_play', options?.autoPlay ? 'true' : 'false');
  params.set('visual', 'false');
  params.set('show_artwork', 'false');
  params.set('hide_related', 'true');
  params.set('show_comments', 'false');
  params.set('show_user', 'true');
  params.set('show_reposts', 'false');
  params.set('show_teaser', 'false');
  params.set('buying', 'false');
  params.set('liking', 'false');
  params.set('sharing', 'false');
  params.set('download', 'false');
  if (options?.color) {
    params.set('color', options.color.replace('#', ''));
  }
  return `https://w.soundcloud.com/player/?${params.toString()}`;
}

export function getVimeoEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.toLowerCase().includes('vimeo.com')) return null;
    const id = parsed.pathname.split('/').filter(Boolean).pop();
    return id && /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null;
  } catch {
    return null;
  }
}

export function isSpotifyUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host === 'open.spotify.com' || host === 'spotify.link';
  } catch {
    return false;
  }
}

export function getSpotifyEmbedUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.hostname.toLowerCase().replace(/^www\./, '') !== 'open.spotify.com') return null;
    const segments = parsed.pathname.split('/').filter(Boolean);
    // Strip optional locale segment (e.g. /intl-ar/track/...)
    const startIdx = segments[0]?.startsWith('intl-') ? 1 : 0;
    const kind = segments[startIdx];
    const id = segments[startIdx + 1];
    const allowed = new Set(['track', 'album', 'episode', 'show', 'playlist']);
    if (kind === 'embed' && allowed.has(segments[startIdx + 1] ?? '') && segments[startIdx + 2]) {
      return `https://open.spotify.com/embed/${segments[startIdx + 1]}/${segments[startIdx + 2]}`;
    }
    if (allowed.has(kind ?? '') && id && /^[a-zA-Z0-9]{10,40}$/.test(id)) {
      return `https://open.spotify.com/embed/${kind}/${id}`;
    }
    return null;
  } catch {
    return null;
  }
}

export function getExternalPlatformLabel(kind: AudioSourceKind): string {
  switch (kind) {
    case 'soundcloud':
      return 'SoundCloud';
    case 'spotify':
      return 'Spotify';
    case 'youtube':
      return 'YouTube';
    case 'storage':
      return 'تخزين المجلة';
    case 'direct':
      return 'رابط صوتي مباشر';
    default:
      return 'غير محدد';
  }
}

export function classifyAudioUrl(url?: string | null): AudioSourceKind {
  if (!url) return 'invalid';
  const trimmed = url.trim();
  if (!trimmed) return 'invalid';
  if (isYouTubeUrl(trimmed)) return parseYouTubeVideoId(trimmed) ? 'youtube' : 'invalid';
  if (isSoundCloudUrl(trimmed)) return 'soundcloud';
  if (isSpotifyUrl(trimmed)) return 'spotify';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'invalid';
    if (parsed.pathname.includes('/storage/v1/object/public/podcast-audio/')) {
      return 'storage';
    }
    return 'direct';
  } catch {
    return 'invalid';
  }
}

export function detectVideoProvider(url?: string | null): VideoProviderKind {
  if (!url) return 'direct';
  const trimmed = url.trim();
  if (isYouTubeUrl(trimmed)) return 'youtube';
  if (isVimeoUrl(trimmed)) return 'vimeo';
  if (trimmed.includes('/storage/v1/object/public/videos/')) return 'storage';
  return 'direct';
}

export function isValidHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function extractMediaDurationFromFile(
  file: File,
  kind: 'audio' | 'video'
): Promise<number | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    return await extractMediaDurationFromUrl(objectUrl, kind);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function extractMediaDurationFromUrl(
  url: string,
  kind: 'audio' | 'video',
  timeoutMs = 8000
): Promise<number | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined' || !url) {
      resolve(null);
      return;
    }
    const el = document.createElement(kind);
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      el.onloadedmetadata = null;
      el.onerror = null;
      el.removeAttribute('src');
      el.load();
    };

    const done = (val: number | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const timer = window.setTimeout(() => done(null), timeoutMs);

    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const dur = el.duration;
      if (Number.isFinite(dur) && dur > 0) {
        done(Math.round(dur));
      } else {
        done(null);
      }
    };
    el.onerror = () => done(null);
    el.src = url;
  });
}

export function toDatetimeLocalValue(iso?: string | null): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDatetimeLocalValue(val: string): string {
  if (!val) return new Date().toISOString();
  const parsed = new Date(val);
  if (Number.isNaN(parsed.getTime())) return new Date().toISOString();
  return parsed.toISOString();
}

export function parseKeywords(raw?: string): string[] | undefined {
  if (!raw) return undefined;
  const arr = raw
    .split(/[,،]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return arr.length > 0 ? arr : undefined;
}

/* ==================== Optional Client-Side SEO & Cover Metadata ====================
 * Stored strictly in localStorage without modifying Supabase schema/SQL.
 * Core content fields (title, description, slug, cover_image_url, media url, duration,
 * category_id/show_id, published_at, is_published) are saved directly in Supabase.
 */

function readMetaStore(): Record<string, MediaExtraMeta> {
  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, MediaExtraMeta>) : {};
  } catch {
    return {};
  }
}

export function getMediaExtraMeta(
  kind: 'episode' | 'video',
  slugOrId?: string | null
): MediaExtraMeta {
  if (!slugOrId) return {};
  const store = readMetaStore();
  return store[`${kind}:${slugOrId}`] ?? {};
}

export function saveMediaExtraMeta(
  kind: 'episode' | 'video',
  keys: Array<string | null | undefined>,
  meta: MediaExtraMeta
): void {
  const cleanKeys = Array.from(new Set(keys.filter((k): k is string => Boolean(k && k.trim()))));
  if (cleanKeys.length === 0) return;
  try {
    const store = readMetaStore();
    for (const k of cleanKeys) {
      store[`${kind}:${k.trim()}`] = { ...meta };
    }
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}
