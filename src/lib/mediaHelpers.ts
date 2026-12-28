import { getEmbedUrl, sanitizeUrl } from './utils';

export type AudioSourceKind = 'upload' | 'direct' | 'youtube';
export type VideoSourceKind = 'upload' | 'youtube' | 'vimeo' | 'direct';

export const ALLOWED_AUDIO_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/wav',
  'audio/x-wav',
  'audio/ogg',
  'audio/x-m4a',
];

export const ALLOWED_AUDIO_EXTENSIONS = ['mp3', 'm4a', 'wav', 'ogg', 'mp4'];

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
];

export const ALLOWED_VIDEO_EXTENSIONS = ['mp4', 'webm', 'mov'];

export const MAX_PODCAST_AUDIO_BYTES = 100 * 1024 * 1024; // Matches existing Supabase bucket limit (100MB)
export const MAX_VIDEO_FILE_BYTES = 200 * 1024 * 1024; // Matches existing Supabase bucket limit (200MB)
export const MAX_MEDIA_COVER_BYTES = 10 * 1024 * 1024; // Matches existing Supabase bucket limit (10MB)

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 1 : 2)} MB`;
}

export function isYouTubePageUrl(url?: string | null): boolean {
  const safe = sanitizeUrl(url);
  if (!safe) return false;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com' ||
      host === 'www.youtube-nocookie.com'
    );
  } catch {
    return false;
  }
}

export function isVimeoPageUrl(url?: string | null): boolean {
  const safe = sanitizeUrl(url);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    return host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com';
  } catch {
    return false;
  }
}

export function isEmbeddableMediaUrl(url?: string | null): boolean {
  const safe = sanitizeUrl(url);
  if (!safe) return false;
  return Boolean(getEmbedUrl(safe));
}

export function detectAudioSourceKind(url?: string | null): AudioSourceKind {
  if (!url?.trim()) return 'upload';
  if (isYouTubePageUrl(url)) return 'youtube';
  if (url.includes('/storage/v1/object/public/podcast-audio/')) return 'upload';
  return 'direct';
}

export function detectVideoProvider(
  url?: string | null
): 'storage' | 'youtube' | 'vimeo' | 'direct' {
  if (!url?.trim()) return 'storage';
  if (isYouTubePageUrl(url)) return 'youtube';
  if (isVimeoPageUrl(url)) return 'vimeo';
  if (url.includes('/storage/v1/object/public/videos/')) return 'storage';
  return 'direct';
}

export function validateAudioFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();
  const isOk =
    ALLOWED_AUDIO_MIME_TYPES.includes(mime) ||
    mime.startsWith('audio/') ||
    ALLOWED_AUDIO_EXTENSIONS.includes(ext);
  if (!isOk) {
    return 'صيغة الملف الصوتي غير مدعومة. الصيغ المعتمدة في التخزين الحالي: MP3، M4A، WAV، OGG.';
  }
  if (file.size > MAX_PODCAST_AUDIO_BYTES) {
    return 'حجم الملف الصوتي يتجاوز الحد المسموح في التخزين الحالي (100 ميجابايت).';
  }
  return null;
}

export function validateVideoFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = (file.type || '').toLowerCase();
  const isOk =
    ALLOWED_VIDEO_MIME_TYPES.includes(mime) || ALLOWED_VIDEO_EXTENSIONS.includes(ext);
  if (!isOk) {
    return 'صيغة الفيديو غير مدعومة. الصيغ المعتمدة في التخزين الحالي: MP4، WebM، MOV.';
  }
  if (file.size > MAX_VIDEO_FILE_BYTES) {
    return 'حجم ملف الفيديو يتجاوز الحد المسموح في التخزين الحالي (200 ميجابايت).';
  }
  return null;
}

/**
 * Validate a direct external audio URL. Explicitly rejects YouTube/Vimeo HTML watch pages
 * so they are never mistakenly treated as direct MP3 files.
 */
export function validateDirectAudioUrl(url: string): string | null {
  const safe = sanitizeUrl(url);
  if (!safe) {
    return 'رابط الملف الصوتي غير صالح. استخدم رابط https:// أو http://.';
  }
  if (isYouTubePageUrl(safe)) {
    return 'رابط YouTube ليس ملف MP3 مباشراً. اختر خيار «رابط YouTube (تضمين رسمي)» بدلاً من الرابط المباشر.';
  }
  if (isVimeoPageUrl(safe)) {
    return 'رابط Vimeo ليس ملفاً صوتياً مباشراً. أدخل رابط ملف صوتي مباشر (MP3 / M4A / WAV / OGG).';
  }
  return null;
}

/**
 * Validate a YouTube URL and ensure an official embeddable URL can be derived.
 */
export function validateYouTubeEmbedUrl(url: string): string | null {
  const safe = sanitizeUrl(url);
  if (!safe) {
    return 'الرابط غير صالح. الصق رابط فيديو أو حلقة YouTube يبدأ بـ https://.';
  }
  if (!isYouTubePageUrl(safe)) {
    return 'هذا الرابط لا يعود إلى منصة YouTube. يرجى إدخال رابط youtube.com أو youtu.be صالح.';
  }
  const embed = getEmbedUrl(safe, 'youtube');
  if (!embed) {
    return 'تعذّر استخراج معرّف الفيديو من رابط YouTube. تأكد من أنه رابط فيديو/حلقة وليس رابط قناة.';
  }
  return null;
}

/**
 * Detect audio or video duration in seconds using browser metadata.
 * Returns 0 if unavailable.
 */
export function detectMediaDurationSeconds(
  file: File,
  kind: 'audio' | 'video'
): Promise<number> {
  return new Promise((resolve) => {
    try {
      const objectUrl = URL.createObjectURL(file);
      const el = document.createElement(kind);
      el.preload = 'metadata';
      const finish = (val: number) => {
        URL.revokeObjectURL(objectUrl);
        resolve(Number.isFinite(val) && val > 0 ? Math.floor(val) : 0);
      };
      el.onloadedmetadata = () => finish(el.duration);
      el.onerror = () => finish(0);
      el.src = objectUrl;
    } catch {
      resolve(0);
    }
  });
}

export function formatSecondsToTimecode(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '00:00';
  const total = Math.floor(totalSeconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
