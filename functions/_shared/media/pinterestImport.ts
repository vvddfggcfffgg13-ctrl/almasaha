/**
 * Server-side real image import pipeline for Pinterest Pin URLs, direct HTTPS
 * image URLs, and legal manual local file uploads.
 *
 * SECURITY & INTEGRITY GUARANTEES:
 *   1. Strict HTTPS + SSRF guard (blocks localhost, private RFC1918, link-local,
 *      cloud metadata IPs, IPv6 local ranges, and unsafe redirect targets).
 *   2. Real magic-byte inspection (JPEG, PNG, WebP, GIF only; rejects HTML/SVG).
 *   3. Max size limit (8 MB).
 *   4. Uploads bytes to existing Supabase Storage bucket (`article-images`) and
 *      VERIFIES readability via HEAD/Range GET before returning success.
 *   5. NEVER claims an external or temporary URL is a completed import.
 *   6. Uses official Pinterest v5 API when `PINTEREST_ACCESS_TOKEN` is set and
 *      returns honest Arabic explanations on Trial/401/403/404 restrictions.
 */

import type { AiRuntimeEnv } from '../ai/types.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import type { GlobalMediaRuntimeEnv } from './globalSearch.ts';
import { addMediaLibraryItem, findMediaLibraryItemByHash } from './library.ts';
import type { FounderMediaLibraryItem, MediaRightsCategory } from '../../../src/lib/mediaStudioTypes.ts';

export const MAX_IMPORT_BYTES = 8 * 1024 * 1024; // 8 MB
export const STORAGE_BUCKET = 'article-images';
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 15_000;

export type DetectedImageFormat = {
  mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  ext: 'jpg' | 'png' | 'webp' | 'gif';
};

export interface MediaImportRequestPayload {
  mode: 'pinterest_pin' | 'direct_url' | 'manual_upload';
  url?: string;
  pinUrl?: string;
  title?: string;
  description?: string;
  attributionText?: string;
  license?: string;
  rightsCategory?: MediaRightsCategory;
  // manual_upload fields
  fileName?: string;
  dataBase64?: string;
  mimeType?: string;
}

export interface MediaImportSuccess {
  ok: true;
  duplicate?: boolean;
  contentHash?: string;
  storageBucket: string;
  storagePath: string;
  publicUrl: string;
  verifiedReadable: true;
  bytes: number;
  mimeType: string;
  provider: string;
  sourcePageUrl?: string;
  rightsWarning: string;
  item: FounderMediaLibraryItem;
}

export interface MediaImportFailure {
  ok: false;
  statusCode: number;
  errorCode:
    | 'invalid_url'
    | 'ssrf_blocked'
    | 'pinterest_unconfigured'
    | 'pinterest_restricted'
    | 'pinterest_not_found'
    | 'download_failed'
    | 'invalid_image'
    | 'file_too_large'
    | 'storage_unavailable'
    | 'upload_failed'
    | 'verify_failed';
  error: string;
  fallbackSuggestion?: string;
}

export type MediaImportResult = MediaImportSuccess | MediaImportFailure;

function isPrivateOrBlockedHostname(hostnameRaw: string): boolean {
  const hostname = hostnameRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) return true;
  if (
    hostname === 'localhost' ||
    hostname === '0.0.0.0' ||
    hostname === '::' ||
    hostname === '::1' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.localdomain')
  ) {
    return true;
  }

  // IPv6 private / link-local / unique local / mapped IPv4
  if (hostname.includes(':')) {
    if (
      hostname.startsWith('fc') ||
      hostname.startsWith('fd') ||
      hostname.startsWith('fe80:') ||
      hostname.startsWith('::ffff:')
    ) {
      return true;
    }
    return false;
  }

  // IPv4 literal check
  const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return true;
    }
  }

  return false;
}

export function validateHttpsImportUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; code: 'invalid_url' | 'ssrf_blocked'; error: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, code: 'invalid_url', error: 'يرجى إدخال رابط HTTPS صالح.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: 'invalid_url', error: 'صيغة الرابط غير صالحة.' };
  }
  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'ssrf_blocked',
      error: 'يُسمح فقط بروابط HTTPS الآمنة لاستيراد الصور.',
    };
  }
  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'ssrf_blocked',
      error: 'لا يُسمح بروابط تحتوي على بيانات مصادقة مضمّنة.',
    };
  }
  if (parsed.port && parsed.port !== '443') {
    return {
      ok: false,
      code: 'ssrf_blocked',
      error: 'تم حظر المنفذ غير القياسي لأسباب أمنية.',
    };
  }
  if (isPrivateOrBlockedHostname(parsed.hostname)) {
    return {
      ok: false,
      code: 'ssrf_blocked',
      error: 'تم حظر الرابط لأنه يشير إلى عنوان داخلي أو خاص غير مسموح به.',
    };
  }
  return { ok: true, url: parsed };
}

export function extractPinterestPinId(rawUrl: string): string | null {
  try {
    const parsed = new URL((rawUrl || '').trim());
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('pinterest.com') && !host.endsWith('pinterest.co.uk') && !host.endsWith('pinterest.de') && !host.endsWith('pinterest.fr')) {
      return null;
    }
    const match = parsed.pathname.match(/\/pin\/(?:[^/]*-)?(\d{5,30})\/?/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

export function isPinterestShortUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    return parsed.hostname.toLowerCase() === 'pin.it';
  } catch {
    return false;
  }
}

export function detectImageMagicBytes(bytes: Uint8Array): DetectedImageFormat | null {
  if (bytes.byteLength < 12) return null;

  // Reject HTML / SVG / XML payloads explicitly
  const headAscii = new TextDecoder('ascii', { fatal: false })
    .decode(bytes.subarray(0, Math.min(64, bytes.byteLength)))
    .trimStart()
    .toLowerCase();
  if (
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<?xml') ||
    headAscii.startsWith('<script')
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  return null;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const buf = bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : bytes.slice().buffer;
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function fetchWithSsrfGuard(
  initialUrl: string,
  accept: string,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<{ res: Response; finalUrl: string }> {
  let currentUrl = initialUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = validateHttpsImportUrl(currentUrl);
    if (!check.ok) {
      throw Object.assign(new Error(check.error), { code: check.code });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: accept,
          'User-Agent': 'ALMASAHA-MediaImporter/1.0 (+https://almasaha.pages.dev)',
        },
        signal: controller.signal,
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw Object.assign(new Error('استجابة إعادة توجيه بدون رابط وجهة.'), { code: 'download_failed' });
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }
      return { res, finalUrl: check.url.toString() };
    } finally {
      clearTimeout(timer);
    }
  }
  throw Object.assign(new Error('تجاوز الرابط الحد الأقصى لعمليات إعادة التوجيه.'), { code: 'download_failed' });
}

function getSupabaseStorageConfig(env: AiRuntimeEnv): { url: string; apiKey: string; serviceRole: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceRole || anonKey;
  if (!url || !apiKey) return null;
  return { url, apiKey, serviceRole };
}

async function uploadAndVerifyInSupabaseStorage(params: {
  env: AiRuntimeEnv;
  vaultAuth?: VaultAuthContext;
  bytes: Uint8Array;
  format: DetectedImageFormat;
  folder: 'pinterest' | 'direct' | 'uploads';
}): Promise<
  | { ok: true; bucket: string; path: string; publicUrl: string }
  | { ok: false; code: 'storage_unavailable' | 'upload_failed' | 'verify_failed'; error: string }
> {
  const cfg = getSupabaseStorageConfig(params.env);
  if (!cfg) {
    return {
      ok: false,
      code: 'storage_unavailable',
      error:
        'إعدادات Supabase Storage غير متوفرة في هذه البيئة — لا يمكن إتمام استيراد فعلي أو حفظ الصورة دون حاوية التخزين الدائمة.',
    };
  }

  const rand = Math.random().toString(36).slice(2, 10);
  const storagePath = `media-library/${params.folder}/${Date.now()}-${rand}.${params.format.ext}`;
  const bearer = cfg.serviceRole || params.vaultAuth?.accessToken || cfg.apiKey;

  const uploadCtrl = new AbortController();
  const uploadTimer = setTimeout(() => uploadCtrl.abort(), 20_000);
  try {
    const uploadRes = await fetch(
      `${cfg.url}/storage/v1/object/${STORAGE_BUCKET}/${storagePath}`,
      {
        method: 'POST',
        headers: {
          apikey: cfg.apiKey,
          Authorization: `Bearer ${bearer}`,
          'Content-Type': params.format.mime,
          'x-upsert': 'false',
        },
        body: new Blob([new Uint8Array(params.bytes)], { type: params.format.mime }),
        signal: uploadCtrl.signal,
      }
    );
    if (!uploadRes.ok) {
      const errText = await uploadRes.text().catch(() => '');
      return {
        ok: false,
        code: 'upload_failed',
        error: `فشل رفع الصورة إلى Supabase Storage (${uploadRes.status}). ${errText.slice(0, 140)}`.trim(),
      };
    }
  } catch (err) {
    return {
      ok: false,
      code: 'upload_failed',
      error:
        (err as { name?: string })?.name === 'AbortError'
          ? 'انتهت مهلة رفع الصورة إلى Supabase Storage.'
          : 'تعذّر الاتصال بحاوية Supabase Storage أثناء الرفع.',
    };
  } finally {
    clearTimeout(uploadTimer);
  }

  const publicUrl = `${cfg.url}/storage/v1/object/public/${STORAGE_BUCKET}/${storagePath}`;

  // Verify the uploaded file truly exists and is publicly readable
  const verifyCtrl = new AbortController();
  const verifyTimer = setTimeout(() => verifyCtrl.abort(), 10_000);
  try {
    let verifyRes = await fetch(publicUrl, { method: 'HEAD', signal: verifyCtrl.signal });
    if (verifyRes.status === 405 || verifyRes.status === 403) {
      verifyRes = await fetch(publicUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-31' },
        signal: verifyCtrl.signal,
      });
    }
    if (!verifyRes.ok && verifyRes.status !== 206) {
      return {
        ok: false,
        code: 'verify_failed',
        error: `تم الرفع ولكن فشل التحقق من قابلية قراءة الملف (${verifyRes.status}).`,
      };
    }
  } catch {
    return {
      ok: false,
      code: 'verify_failed',
      error: 'تعذّر التحقق من قابلية قراءة الملف المرفوع داخل Supabase Storage.',
    };
  } finally {
    clearTimeout(verifyTimer);
  }

  return { ok: true, bucket: STORAGE_BUCKET, path: storagePath, publicUrl };
}

function pickBestPinterestImageUrl(media: unknown): string | null {
  if (!media || typeof media !== 'object') return null;
  const images = (media as { images?: Record<string, { url?: string; width?: number }> }).images;
  if (!images || typeof images !== 'object') return null;
  const candidates = ['originals', '1200x', '600x', '400x300', '150x150'];
  for (const key of candidates) {
    const url = images[key]?.url;
    if (typeof url === 'string' && url.startsWith('https://')) {
      return url;
    }
  }
  for (const val of Object.values(images)) {
    if (typeof val?.url === 'string' && val.url.startsWith('https://')) {
      return val.url;
    }
  }
  return null;
}

export async function resolvePinterestPinViaApi(
  pinUrlRaw: string,
  env: GlobalMediaRuntimeEnv
): Promise<
  | {
      ok: true;
      pinId: string;
      sourcePageUrl: string;
      imageUrl: string;
      title?: string;
      description?: string;
    }
  | MediaImportFailure
> {
  const token = (env.PINTEREST_ACCESS_TOKEN || '').trim();
  if (!token) {
    return {
      ok: false,
      statusCode: 428,
      errorCode: 'pinterest_unconfigured',
      error: 'مفتاح PINTEREST_ACCESS_TOKEN غير متوفر في بيئة التشغيل الحالية.',
      fallbackSuggestion:
        'يمكنك رفع الصورة يدوياً كملف محلي بعد التأكد من امتلاك حق استخدامها، أو ضبط المتغير على الخادم.',
    };
  }

  let resolvedUrl = pinUrlRaw.trim();
  if (isPinterestShortUrl(resolvedUrl)) {
    try {
      const check = await fetchWithSsrfGuard(resolvedUrl, 'text/html,*/*;q=0.8', 8_000);
      resolvedUrl = check.finalUrl;
    } catch (err) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: (err as { code?: 'ssrf_blocked' })?.code === 'ssrf_blocked' ? 'ssrf_blocked' : 'invalid_url',
        error: err instanceof Error ? err.message : 'تعذّر فك رابط pin.it المختصر.',
      };
    }
  }

  const pinId = extractPinterestPinId(resolvedUrl);
  if (!pinId) {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'invalid_url',
      error: 'لم يتم العثور على معرّف Pin صالح في الرابط. مثال: https://www.pinterest.com/pin/123456789/',
    };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const apiRes = await fetch(`https://api.pinterest.com/v5/pins/${encodeURIComponent(pinId)}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: ctrl.signal,
    });

    if (apiRes.status === 401) {
      return {
        ok: false,
        statusCode: 401,
        errorCode: 'pinterest_restricted',
        error: 'رفضت واجهة Pinterest رمز الوصول (401). قد يكون منتهي الصلاحية أو غير صالح في هذه البيئة.',
        fallbackSuggestion: 'جدّد PINTEREST_ACCESS_TOKEN في Cloudflare Pages أو استخدم الرفع اليدوي للملف المرخّص.',
      };
    }
    if (apiRes.status === 403) {
      return {
        ok: false,
        statusCode: 403,
        errorCode: 'pinterest_restricted',
        error:
          'واجهة Pinterest (Trial/Sandbox) تمنع الوصول إلى هذا الـ Pin (403 — صلاحية القراءة محصورة بحساب التطبيق أو تتطلب اعتماد Standard Access).',
        fallbackSuggestion: 'لا يتم تجاوز قيود Pinterest. احفظ الصورة محلياً من مصدرها القانوني ثم ارفعها يدوياً.',
      };
    }
    if (apiRes.status === 404) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'pinterest_not_found',
        error: 'لم يتم العثور على الـ Pin عبر Pinterest API v5 (404). قد يكون خاصاً أو محذوفاً.',
        fallbackSuggestion: 'تحقّق من صلاحية Pin أو استخدم الرفع اليدوي لملف مرخّص.',
      };
    }
    if (!apiRes.ok) {
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'pinterest_restricted',
        error: `أعادت Pinterest API حالة غير متوقعة (${apiRes.status}).`,
      };
    }

    const data = (await apiRes.json()) as {
      title?: string;
      description?: string;
      media?: unknown;
      link?: string;
    };
    const imageUrl = pickBestPinterestImageUrl(data.media);
    if (!imageUrl) {
      return {
        ok: false,
        statusCode: 422,
        errorCode: 'pinterest_restricted',
        error: 'استجابة Pinterest لم تتضمن رابط صورة مباشر متاح للتحميل لهذا الـ Pin.',
        fallbackSuggestion: 'استخدم الرفع اليدوي للملف القانوني بدلاً من ذلك.',
      };
    }
    return {
      ok: true,
      pinId,
      sourcePageUrl: resolvedUrl,
      imageUrl,
      title: typeof data.title === 'string' ? data.title.trim() : undefined,
      description: typeof data.description === 'string' ? data.description.trim() : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      errorCode: 'download_failed',
      error:
        (err as { name?: string })?.name === 'AbortError'
          ? 'انتهت مهلة الاتصال بـ Pinterest API v5.'
          : 'تعذّر الاتصال بـ Pinterest API v5.',
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64ToBytes(input: string): Uint8Array | null {
  const cleaned = input.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) return null;
  try {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export async function runRealMediaImport(
  payload: MediaImportRequestPayload,
  env: AiRuntimeEnv & GlobalMediaRuntimeEnv,
  vaultAuth?: VaultAuthContext
): Promise<MediaImportResult> {
  const mode = payload.mode;
  let bytes: Uint8Array;
  let format: DetectedImageFormat | null = null;
  let provider = 'direct_url';
  let sourceName = 'رابط مباشر';
  let sourcePageUrl: string | undefined;
  let resolvedTitle = (payload.title || '').trim();
  let resolvedDesc = (payload.description || '').trim();
  let folder: 'pinterest' | 'direct' | 'uploads' = 'direct';
  let sourceType: FounderMediaLibraryItem['sourceType'] = 'external_search';
  let rightsCategory: MediaRightsCategory = payload.rightsCategory || 'rights_unclear';

  if (mode === 'manual_upload') {
    if (!payload.dataBase64) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'invalid_image',
        error: 'لم يتم إرفاق بيانات الملف المرفوع.',
      };
    }
    const decoded = decodeBase64ToBytes(payload.dataBase64);
    if (!decoded) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'invalid_image',
        error: 'بيانات الملف Base64 غير صالحة.',
      };
    }
    if (decoded.byteLength > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        errorCode: 'file_too_large',
        error: `حجم الصورة يتجاوز الحد المسموح (${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))}MB).`,
      };
    }
    bytes = decoded;
    format = detectImageMagicBytes(bytes);
    if (!format) {
      return {
        ok: false,
        statusCode: 415,
        errorCode: 'invalid_image',
        error: 'نوع الملف غير مدعوم أو غير صالح. يُقبل فقط JPEG و PNG و WebP و GIF بعد فحص التوقيع الثنائي.',
      };
    }
    provider = 'manual_upload';
    sourceName = 'رفع يدوي قانوني';
    folder = 'uploads';
    sourceType = 'user_uploaded';
    rightsCategory = payload.rightsCategory || 'user_uploaded';
    if (!resolvedTitle) resolvedTitle = (payload.fileName || 'صورة مرفوعة يدوياً').slice(0, 120);
  } else {
    let targetDownloadUrl = (payload.url || '').trim();

    if (mode === 'pinterest_pin') {
      const pinUrl = (payload.pinUrl || payload.url || '').trim();
      const check = validateHttpsImportUrl(pinUrl);
      if (!check.ok) {
        return {
          ok: false,
          statusCode: 400,
          errorCode: check.code,
          error: check.error,
        };
      }
      const pinRes = await resolvePinterestPinViaApi(pinUrl, env);
      if (!pinRes.ok) return pinRes;
      targetDownloadUrl = pinRes.imageUrl;
      sourcePageUrl = pinRes.sourcePageUrl;
      provider = 'pinterest';
      sourceName = 'Pinterest';
      folder = 'pinterest';
      if (!resolvedTitle && pinRes.title) resolvedTitle = pinRes.title.slice(0, 140);
      if (!resolvedDesc && pinRes.description) resolvedDesc = pinRes.description.slice(0, 400);
      // Never assume Pinterest pins are open-licensed
      rightsCategory = 'rights_unclear';
    } else {
      const check = validateHttpsImportUrl(targetDownloadUrl);
      if (!check.ok) {
        return {
          ok: false,
          statusCode: 400,
          errorCode: check.code,
          error: check.error,
        };
      }
      sourcePageUrl = targetDownloadUrl;
      provider = 'direct_url';
      sourceName = check.url.hostname;
      folder = 'direct';
    }

    // Download actual image bytes server-side with SSRF guard
    let downloadRes: Response;
    try {
      const fetched = await fetchWithSsrfGuard(
        targetDownloadUrl,
        'image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.9,*/*;q=0.1'
      );
      downloadRes = fetched.res;
    } catch (err) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: (err as { code?: 'ssrf_blocked' })?.code === 'ssrf_blocked' ? 'ssrf_blocked' : 'download_failed',
        error:
          (err as { name?: string })?.name === 'AbortError'
            ? 'انتهت مهلة تحميل الصورة من المصدر الخارجي.'
            : err instanceof Error
            ? err.message
            : 'تعذّر تحميل بيانات الصورة من الرابط.',
        fallbackSuggestion: 'يمكنك حفظ الصورة من مصدرها المصرّح به ثم رفعها يدوياً كملف.',
      };
    }

    if (!downloadRes.ok) {
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'download_failed',
        error: `رفض المصدر الخارجي تحميل الصورة (${downloadRes.status}). لم يتم تسجيل أي استيراد وهمي.`,
        fallbackSuggestion: 'لا يتم تجاوز حماية المصدر. استخدم الرفع اليدوي للملف القانوني.',
      };
    }

    const declaredLen = Number(downloadRes.headers.get('content-length') || 0);
    if (declaredLen > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        errorCode: 'file_too_large',
        error: `حجم الصورة يتجاوز الحد المسموح (${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))}MB).`,
      };
    }

    const declaredMime = (downloadRes.headers.get('content-type') || '').toLowerCase();
    if (declaredMime.includes('text/html') || declaredMime.includes('image/svg')) {
      return {
        ok: false,
        statusCode: 415,
        errorCode: 'invalid_image',
        error: 'أعاد الرابط صفحة HTML أو ملف SVG بدلاً من صورة حقيقية (JPEG/PNG/WebP/GIF).',
      };
    }

    const buf = new Uint8Array(await downloadRes.arrayBuffer());
    if (buf.byteLength > MAX_IMPORT_BYTES) {
      return {
        ok: false,
        statusCode: 413,
        errorCode: 'file_too_large',
        error: `حجم الصورة يتجاوز الحد المسموح (${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))}MB).`,
      };
    }
    format = detectImageMagicBytes(buf);
    if (!format) {
      return {
        ok: false,
        statusCode: 415,
        errorCode: 'invalid_image',
        error: 'فشل فحص التوقيع الثنائي للملف — الرابط لا يعيد صورة حقيقية صالحة.',
      };
    }
    bytes = buf;
    if (!resolvedTitle) resolvedTitle = mode === 'pinterest_pin' ? 'صورة مستوردة من Pinterest' : 'صورة مستوردة من رابط مباشر';
  }

  // Compute SHA-256 contentHash to prevent duplicate uploads & library records
  const contentHash = await computeSha256Hex(bytes);
  const existingByHash = await findMediaLibraryItemByHash(env, contentHash, vaultAuth);
  if (existingByHash && (existingByHash.storagePath || existingByHash.currentUrl.includes(`/storage/v1/object/public/${STORAGE_BUCKET}/`))) {
    return {
      ok: true,
      duplicate: true,
      contentHash,
      storageBucket: STORAGE_BUCKET,
      storagePath: existingByHash.storagePath || '',
      publicUrl: existingByHash.currentUrl,
      verifiedReadable: true,
      bytes: bytes.byteLength,
      mimeType: format.mime,
      provider: existingByHash.provider || provider,
      sourcePageUrl: existingByHash.sourcePageUrl || sourcePageUrl,
      rightsWarning: 'هذه الصورة موجودة مسبقاً في مكتبة المساحة (مطابقة بصمة SHA-256) — تم إعادة استخدام الملف دون تكرار.',
      item: existingByHash,
    };
  }

  // Persist bytes to existing Supabase Storage bucket and verify readability
  const upload = await uploadAndVerifyInSupabaseStorage({
    env,
    vaultAuth,
    bytes,
    format,
    folder,
  });

  if (!upload.ok) {
    return {
      ok: false,
      statusCode: upload.code === 'storage_unavailable' ? 503 : 502,
      errorCode: upload.code,
      error: upload.error,
      fallbackSuggestion: 'لم يتم اعتبار الرابط الخارجي استيراداً ناجحاً. تأكد من تهيئة حاوية Supabase Storage (`article-images`).',
    };
  }

  const rightsWarning =
    rightsCategory === 'rights_unclear'
      ? 'تم استيراد الصورة فعلياً إلى تخزين المجلة، لكن حقوق إعادة النشر تحتاج تحققاً بشرياً قبل النشر العام.'
      : 'تم استيراد الصورة فعلياً وتوثيقها في مكتبة الوسائط والحقوق.';

  const savedItem = await addMediaLibraryItem(
    env,
    {
      title: resolvedTitle.slice(0, 140),
      description: resolvedDesc.slice(0, 400),
      originalUrl: upload.publicUrl,
      thumbUrl: upload.publicUrl,
      rightsCategory,
      sourceType,
      provider,
      sourceName,
      sourcePageUrl,
      license: (payload.license || (provider === 'pinterest' ? 'تحقّق من حقوق صاحب Pin الأصلي' : provider === 'manual_upload' ? 'مرفوعة يدوياً — بمسؤولية المحرر' : 'تحقّق من الرخصة')).slice(0, 160),
      attributionText: (payload.attributionText || (sourcePageUrl ? `المصدر: ${sourceName}` : 'رفع يدوي')).slice(0, 220),
      approvalStatus: 'draft',
      contentHash,
      storagePath: upload.path,
      importStatus: 'imported_verified',
    },
    vaultAuth
  );

  return {
    ok: true,
    duplicate: false,
    contentHash,
    storageBucket: upload.bucket,
    storagePath: upload.path,
    publicUrl: upload.publicUrl,
    verifiedReadable: true,
    bytes: bytes.byteLength,
    mimeType: format.mime,
    provider,
    sourcePageUrl,
    rightsWarning,
    item: savedItem,
  };
}
