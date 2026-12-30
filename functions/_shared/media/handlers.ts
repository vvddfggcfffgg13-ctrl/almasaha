/**
 * Founder-only HTTP handlers for ALMASAHA's Global Image Engine,
 * AI Image Generation & Editing Studio, and Media & Rights Library.
 *
 * SECURITY:
 *   EVERY handler calls `verifyFounderRequest(request, env)` first.
 *   Non-founder roles (`editor_in_chief`, `editor`, `contributor`, `reader`)
 *   ALWAYS receive HTTP 403; unauthenticated callers receive HTTP 401.
 */

import { verifyFounderRequest } from '../ai/auth.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import { validateSafeExternalUrl } from '../news/rss.ts';
import {
  getGlobalImageProviderCatalog,
  runGlobalImageSearch,
  testGlobalImageProviders,
  type GlobalMediaRuntimeEnv,
} from './globalSearch.ts';
import {
  generateOrEditAiImages,
  getAiImageConfigStatus,
} from './imageGen.ts';
import {
  addMediaLibraryItem,
  appendMediaLibraryVersion,
  deleteMediaLibraryItem,
  readFounderMediaLibrary,
  updateMediaLibraryItem,
} from './library.ts';
import type {
  AiImageGenerationRequest,
  GlobalImageSearchRequest,
} from '../../../src/lib/mediaStudioTypes.ts';
import {
  runRealMediaImport,
  type MediaImportRequestPayload,
} from './pinterestImport.ts';

function checkSafeExternalUrl(rawUrl: string): { ok: boolean; reason?: string } {
  try {
    validateSafeExternalUrl(rawUrl);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'رابط غير آمن.' };
  }
}

export type MediaStudioEnv = AiRuntimeEnv &
  GlobalMediaRuntimeEnv & {
    NEWS_GEMINI_API_KEY?: string;
  };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function readJsonBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

export async function handleGlobalMediaProvidersRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  return json({
    ok: true,
    providers: getGlobalImageProviderCatalog(env),
  });
}

export async function handleGlobalMediaSearchRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJsonBody<GlobalImageSearchRequest>(request);
  if (!body) return json({ ok: false, error: 'طلب بحث غير صالح.' }, 400);

  const result = await runGlobalImageSearch(body, env);
  return json(result, 200);
}

export async function handleGlobalMediaValidateRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJsonBody<{ url?: string }>(request);
  const rawUrl = (body?.url || '').trim();
  const safety = checkSafeExternalUrl(rawUrl);
  if (!safety.ok) {
    return json({ ok: false, error: safety.reason || 'رابط غير آمن.' }, 400);
  }
  return json({ ok: true, url: rawUrl });
}

export async function handleGlobalMediaTestRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJsonBody<{ query?: string }>(request);
  const query = typeof body?.query === 'string' && body.query.trim() ? body.query.trim().slice(0, 120) : 'Baghdad Iraq';

  const result = await testGlobalImageProviders(env, query);
  return json(result, 200);
}

export async function handleAiImageConfigRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  const status = await getAiImageConfigStatus(env, {
    userId: auth.session.userId,
    accessToken: auth.session.token,
  });
  return json({ ok: true, ...status });
}

export async function handleAiImageGenerateRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJsonBody<AiImageGenerationRequest>(request);
  if (!body) return json({ ok: false, error: 'بيانات توليد الصورة غير صالحة.' }, 400);

  const res = await generateOrEditAiImages(body, env, {
    userId: auth.session.userId,
    accessToken: auth.session.token,
  });
  return json(res, res.ok ? 200 : res.missingKey ? 428 : 502);
}

export async function handleFounderMediaLibraryRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'GET') {
    const items = await readFounderMediaLibrary(env, vaultAuth);
    return json({ ok: true, items });
  }

  if (request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body || typeof body.originalUrl !== 'string' || !body.originalUrl.trim()) {
      return json({ ok: false, error: 'يرجى تحديد رابط أو بيانات الصورة الأصلية.' }, 400);
    }

    const rawUrl = body.originalUrl.trim();
    const isDataUrl = /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawUrl);
    if (!isDataUrl && !rawUrl.startsWith('/') && !checkSafeExternalUrl(rawUrl).ok) {
      return json({ ok: false, error: 'رابط الصورة غير آمن أو غير مدعوم.' }, 400);
    }

    // Prevent excessive payload blobs (> 6MB data URL)
    if (isDataUrl && rawUrl.length > 8_000_000) {
      return json({ ok: false, error: 'حجم الصورة يتجاوز الحد المسموح للحفظ في المكتبة.' }, 413);
    }

    const item = await addMediaLibraryItem(
      env,
      {
        title: String(body.title || 'صورة بدون عنوان').slice(0, 140),
        description: String(body.description || '').slice(0, 400),
        originalUrl: rawUrl,
        thumbUrl: typeof body.thumbUrl === 'string' ? body.thumbUrl.trim() : rawUrl,
        rightsCategory: (body.rightsCategory as never) || 'rights_unclear',
        sourceType: (body.sourceType as never) || 'external_search',
        provider: typeof body.provider === 'string' ? body.provider : undefined,
        sourceName: String(body.sourceName || 'غير محدد').slice(0, 120),
        sourcePageUrl: typeof body.sourcePageUrl === 'string' ? body.sourcePageUrl : undefined,
        photographer: typeof body.photographer === 'string' ? body.photographer : undefined,
        license: String(body.license || 'تحقّق من الرخصة').slice(0, 160),
        attributionText: String(body.attributionText || '').slice(0, 220),
        promptUsed: typeof body.promptUsed === 'string' ? body.promptUsed.slice(0, 1500) : undefined,
        modelUsed: typeof body.modelUsed === 'string' ? body.modelUsed.slice(0, 80) : undefined,
        width: typeof body.width === 'number' ? body.width : undefined,
        height: typeof body.height === 'number' ? body.height : undefined,
        approvalStatus: body.approvalStatus === 'approved' ? 'approved' : 'draft',
        linkedContentId: typeof body.linkedContentId === 'string' ? body.linkedContentId : undefined,
        linkedContentType: typeof body.linkedContentType === 'string' ? (body.linkedContentType as never) : undefined,
        linkedContentTitle: typeof body.linkedContentTitle === 'string' ? body.linkedContentTitle : undefined,
      },
      vaultAuth
    );
    return json({ ok: true, item }, 201);
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleFounderMediaLibraryItemRequest(
  request: Request,
  env: MediaStudioEnv,
  itemId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = { userId: auth.session.userId, accessToken: auth.session.token };

  if (request.method === 'DELETE') {
    const ok = await deleteMediaLibraryItem(env, itemId, vaultAuth);
    return json({ ok }, ok ? 200 : 404);
  }

  if (request.method === 'POST') {
    // Append a new non-destructive edited version
    const body = await readJsonBody<{
      label?: string;
      url?: string;
      width?: number;
      height?: number;
      adjustments?: never;
      approve?: boolean;
    }>(request);
    if (!body?.url) return json({ ok: false, error: 'بيانات النسخة المعدّلة غير مكتملة.' }, 400);
    const updated = await appendMediaLibraryVersion(
      env,
      itemId,
      {
        label: body.label || 'نسخة معدّلة',
        url: body.url,
        width: body.width,
        height: body.height,
        adjustments: body.adjustments,
        approve: Boolean(body.approve),
      },
      vaultAuth
    );
    if (!updated) return json({ ok: false, error: 'الصورة غير موجودة في المكتبة.' }, 404);
    return json({ ok: true, item: updated });
  }

  if (request.method === 'PATCH' || request.method === 'PUT') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body) return json({ ok: false, error: 'طلب غير صالح.' }, 400);
    const updated = await updateMediaLibraryItem(env, itemId, body as never, vaultAuth);
    if (!updated) return json({ ok: false, error: 'الصورة غير موجودة في المكتبة.' }, 404);
    return json({ ok: true, item: updated });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleMediaImportRequest(
  request: Request,
  env: MediaStudioEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  const body = await readJsonBody<MediaImportRequestPayload>(request);
  if (!body || !body.mode) {
    return json({ ok: false, error: 'طلب الاستيراد غير صالح.' }, 400);
  }
  const result = await runRealMediaImport(body, env, {
    userId: auth.session.userId,
    accessToken: auth.session.token,
  });
  if (!result.ok) {
    return json(result, result.statusCode);
  }
  return json(result, 201);
}
