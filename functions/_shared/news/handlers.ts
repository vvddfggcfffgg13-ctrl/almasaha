/**
 * Web Request/Response handlers for ALMASAHA NEWS & SITE CONTROL.
 * Runs identically in Node.js Express (server.ts) and Cloudflare Pages Functions.
 */

import { verifyFounderRequest } from '../ai/auth.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  getIraqNowInfo,
  NEWS_CATEGORIES,
  resolveCutoffMs,
  roundRobinBalanceByCategory,
  type NewsAdminOverview,
  type NewsCategoryId,
  type NewsRssSource,
} from '../../../src/lib/newsTypes.ts';
import {
  processNewsItemWithGemini,
  testNewsGeminiConnection,
  type NewsGeminiCaller,
} from './newsAIService.ts';
import { runNewsPipeline } from './pipeline.ts';
import { fetchRssSource, validateSafeExternalUrl } from './rss.ts';
import {
  appendNewsLog,
  deleteNewsAiKey,
  getPublicNewsAiConfig,
  getSearchProviderStatus,
  readNewsConfig,
  readNewsQueue,
  readPublishedNewsItems,
  readSiteControl,
  recordNewsAiTestResult,
  resolveNewsGeminiCredential,
  saveNewsAiConfig,
  writeNewsConfig,
  writeNewsQueue,
  writePublishedNewsItems,
  writeSiteControl,
  type NewsRuntimeEnv,
} from './vault.ts';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function toVaultAuth(session: { userId: string; token: string }): VaultAuthContext {
  return { userId: session.userId, accessToken: session.token };
}

/* ============================================================================
 * PUBLIC SITE CONTROL (GET public, PUT Founder-only)
 * ============================================================================ */
export async function handleSiteControlRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  if (request.method === 'GET') {
    const config = await readSiteControl(env);
    return json({ ok: true, config });
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    let body: { config?: unknown };
    try {
      body = (await request.json()) as { config?: unknown };
    } catch {
      return json({ ok: false, error: 'بيانات غير صالحة.' }, 400);
    }
    const saved = await writeSiteControl(env, body.config ?? body, toVaultAuth(auth.session));
    return json({ ok: true, config: saved });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

/* ============================================================================
 * PUBLIC NEWSROOM (FREE FOR ALL VISITORS, NO LOGIN REQUIRED)
 * ============================================================================ */
export async function handlePublicNewsListRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const url = new URL(request.url);
  const category = (url.searchParams.get('category') || '').trim();
  const country = (url.searchParams.get('country') || '').trim().toUpperCase();
  const gov = (url.searchParams.get('governorate') || '').trim().toLowerCase();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();

  let items = await readPublishedNewsItems(env);
  if (category && category !== 'all') {
    items = items.filter((i) => i.category === category);
  }
  if (country && country !== 'all') {
    items = items.filter((i) => (i.countryCode || '').toUpperCase() === country);
  }
  if (gov && gov !== 'all') {
    items = items.filter((i) => (i.governorateId || '').toLowerCase() === gov);
  }
  if (q) {
    items = items.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.summary.toLowerCase().includes(q) ||
        i.keywords.some((k) => k.toLowerCase().includes(q)) ||
        i.countryNameAr.toLowerCase().includes(q) ||
        (i.governorateNameAr || '').toLowerCase().includes(q) ||
        (i.subcategory || '').toLowerCase().includes(q)
    );
  }

  const config = await readNewsConfig(env);
  if ((!category || category === 'all') && config.autoPublish.editorialBalance) {
    items = roundRobinBalanceByCategory(items);
  }

  const iraqNow = getIraqNowInfo();
  const cutoffInfo = resolveCutoffMs(config.timeFilter);

  return json({
    ok: true,
    items,
    total: items.length,
    enabledCategories: config.coverage.enabledCategories,
    scopes: config.coverage.scopes,
    lastRunAt: config.lastRunAt,
    iraqNowDisplay: iraqNow.display,
    cutoffDisplay: cutoffInfo.cutoffDisplay,
  });
}

export async function handlePublicNewsDetailRequest(
  _request: Request,
  env: NewsRuntimeEnv,
  slug: string
): Promise<Response> {
  const decoded = decodeURIComponent(slug || '').trim();
  if (!decoded) return json({ ok: false, error: 'الخبر غير موجود.' }, 404);
  const items = await readPublishedNewsItems(env);
  const item = items.find((i) => i.slug === decoded || i.id === decoded);
  if (!item) return json({ ok: false, error: 'الخبر غير موجود أو تم أرشفته.' }, 404);
  const related = items
    .filter((i) => i.id !== item.id && (i.category === item.category || i.countryCode === item.countryCode))
    .slice(0, 4);
  return json({ ok: true, item, related });
}

/* ============================================================================
 * NEWSROOM ADMIN OVERVIEW & CONFIG (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsAdminOverviewRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  const [config, publishedItems, queue] = await Promise.all([
    readNewsConfig(env),
    readPublishedNewsItems(env),
    readNewsQueue(env, vaultAuth),
  ]);

  const iraqNow = getIraqNowInfo();
  const cutoffInfo = resolveCutoffMs(config.timeFilter, iraqNow.ms);
  const m = config.lastRunMetrics;
  const searchProviderStatus = getSearchProviderStatus(env, config);

  const overview: NewsAdminOverview = {
    config,
    stats: {
      published: publishedItems.length,
      review: queue.items.filter((i) => i.status === 'review').length,
      pendingAi: queue.items.filter((i) => i.status === 'pending_ai').length,
      rejected: queue.items.filter((i) => i.status === 'rejected').length,
      archived: queue.items.filter((i) => i.status === 'archived').length,
      totalSources: config.sources.length,
      activeSources: config.sources.filter((s) => s.enabled && !s.excluded).length,
      okSources: config.sources.filter((s) => s.lastStatus === 'ok').length,
      errorSources: config.sources.filter((s) => s.lastStatus === 'error').length,
      discovered: m?.discovered ?? 0,
      timeAccepted: m?.timeAccepted ?? 0,
      rejectedOld: m?.rejectedOld ?? 0,
      rejectedNoDate: m?.rejectedNoDate ?? 0,
      duplicates: m?.duplicates ?? 0,
      processed: m?.processed ?? 0,
      iraqNowIso: iraqNow.iso,
      iraqNowDisplay: iraqNow.display,
      cutoffDisplay: cutoffInfo.cutoffDisplay,
      cutoffIso: cutoffInfo.cutoffIso,
    },
    searchProviderStatus,
    publishedItems,
    queueItems: queue.items,
    logs: queue.logs,
    errorLogs: queue.logs.filter((l) => l.level === 'error' || l.level === 'warning'),
  };

  return json({ ok: true, ...overview });
}

export async function handleNewsAdminConfigRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const config = await readNewsConfig(env);
    return json({ ok: true, config });
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    let body: { config?: Record<string, unknown> };
    try {
      body = (await request.json()) as { config?: Record<string, unknown> };
    } catch {
      return json({ ok: false, error: 'صيغة البيانات غير صالحة.' }, 400);
    }

    const current = await readNewsConfig(env);
    const incoming = (body.config ?? body) as Partial<typeof current>;

    const rawSources = Array.isArray(incoming.sources) ? incoming.sources : current.sources;
    const validSources: NewsRssSource[] = [];
    for (const s of rawSources) {
      if (!s || typeof s.url !== 'string') continue;
      try {
        validateSafeExternalUrl(s.url);
        validSources.push(s);
      } catch (err) {
        return json(
          {
            ok: false,
            error: `رابط المصدر «${s.name || s.url}» غير صالح: ${err instanceof Error ? err.message : ''}`,
          },
          400
        );
      }
    }

    const merged = {
      ...current,
      ...incoming,
      coverage: incoming.coverage ? { ...current.coverage, ...incoming.coverage } : current.coverage,
      timeFilter: incoming.timeFilter
        ? { ...current.timeFilter, ...incoming.timeFilter }
        : current.timeFilter,
      searchProvider: incoming.searchProvider
        ? { ...current.searchProvider, ...incoming.searchProvider }
        : current.searchProvider,
      autoPublish: incoming.autoPublish
        ? { ...current.autoPublish, ...incoming.autoPublish }
        : current.autoPublish,
      sources: validSources,
      ai: current.ai,
    };

    const saved = await writeNewsConfig(env, merged, vaultAuth);
    const queue = await readNewsQueue(env, vaultAuth);
    const logs = appendNewsLog(queue.logs, {
      level: 'info',
      stage: 'config',
      message: 'تم تحديث إعدادات نطاق الأخبار وتوقيت العراق والمصادر.',
    });
    await writeNewsQueue(env, { ...queue, logs }, vaultAuth);

    return json({ ok: true, config: saved });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

/* ============================================================================
 * RSS SOURCE LIVE TEST
 * ============================================================================ */
export async function handleNewsSourceTestRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  let body: { url?: string; sourceId?: string };
  try {
    body = (await request.json()) as { url?: string; sourceId?: string };
  } catch {
    return json({ ok: false, error: 'بيانات الاختبار غير صالحة.' }, 400);
  }

  const config = await readNewsConfig(env);
  const targetSource = body.sourceId
    ? config.sources.find((s) => s.id === body.sourceId)
    : undefined;
  const targetUrl = (body.url || targetSource?.url || '').trim();
  if (!targetUrl) {
    return json({ ok: false, error: 'يرجى تحديد رابط RSS للاختبار.' }, 400);
  }

  const result = await fetchRssSource(targetUrl, { maxItems: 5, timeoutMs: 12_000 });
  if (targetSource) {
    const nowIso = new Date().toISOString();
    targetSource.lastFetchedAt = nowIso;
    if (result.ok) targetSource.lastSuccessAt = nowIso;
    targetSource.lastStatus = result.ok ? 'ok' : 'error';
    targetSource.lastError = result.error;
    targetSource.lastItemCount = result.items.length;
    targetSource.lastLatencyMs = result.latencyMs;
    await writeNewsConfig(env, config, vaultAuth);
  }

  return json({
    ok: result.ok,
    feedTitle: result.feedTitle,
    itemCount: result.items.length,
    latencyMs: result.latencyMs,
    httpStatus: result.httpStatus,
    sampleTitles: result.items.slice(0, 3).map((i) => i.title),
    error: result.error,
  });
}

/* ============================================================================
 * PIPELINE RUN (MANUAL, RETRY QUEUE & CLOUDFLARE CRON TRIGGER)
 * ============================================================================ */
export async function handleNewsPipelineRunRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  let body: { mode?: 'full' | 'ingest_only' | 'retry_queue'; forceRetryAll?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const mode =
    body.mode === 'ingest_only' || body.mode === 'retry_queue' ? body.mode : 'full';
  const trigger = mode === 'retry_queue' ? 'retry_queue' : 'manual';

  const summary = await runNewsPipeline({
    env,
    trigger,
    mode,
    forceRetryAll: Boolean(body.forceRetryAll),
    geminiCaller,
    authCtx: toVaultAuth(auth.session),
  });
  return json(summary);
}

export async function handleNewsPipelineCronRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const expectedSecret = (env.NEWS_CRON_SECRET ?? '').trim();
  const provided =
    request.headers.get('x-cron-secret') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');

  if (!expectedSecret || provided !== expectedSecret) {
    return json({ ok: false, error: 'Unauthorized cron trigger.' }, 401);
  }

  const config = await readNewsConfig(env);
  if (!config.autoPublish.enabled) {
    return json({ ok: true, skipped: true, message: 'النشر التلقائي معطّل في الإعدادات.' });
  }

  const summary = await runNewsPipeline({
    env,
    trigger: 'cron',
    geminiCaller,
  });
  return json(summary);
}

/* ============================================================================
 * NEWS ITEM ACTIONS (publish, reject, archive, retry_ai/reprocess, edit, delete)
 * ============================================================================ */
export async function handleNewsItemActionRequest(
  request: Request,
  env: NewsRuntimeEnv,
  itemId: string,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  let body: {
    action?: string;
    title?: string;
    summary?: string;
    category?: string;
    subcategory?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'بيانات الإجراء غير صالحة.' }, 400);
  }

  const action = body.action || '';
  let publishedItems = await readPublishedNewsItems(env);
  const queue = await readNewsQueue(env, vaultAuth);
  let queueItems = [...queue.items];
  let logs = queue.logs;

  const pubIdx = publishedItems.findIndex((i) => i.id === itemId);
  const qIdx = queueItems.findIndex((i) => i.id === itemId);
  const item = pubIdx >= 0 ? publishedItems[pubIdx] : qIdx >= 0 ? queueItems[qIdx] : null;
  if (!item) {
    return json({ ok: false, error: 'الخبر غير موجود.' }, 404);
  }

  const nowIso = new Date().toISOString();

  if (action === 'publish') {
    if (qIdx >= 0) queueItems.splice(qIdx, 1);
    const updated = {
      ...item,
      status: 'published' as const,
      reviewReason: null,
      publishedAt: item.publishedAt || nowIso,
      updatedAt: nowIso,
    };
    publishedItems = [updated, ...publishedItems.filter((i) => i.id !== item.id)];
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: 'publish',
      message: `تم اعتماد ونشر الخبر: «${updated.title.slice(0, 60)}»`,
    });
  } else if (action === 'edit') {
    const validCat = NEWS_CATEGORIES.some((c) => c.id === body.category)
      ? (body.category as NewsCategoryId)
      : item.category;
    const updated = {
      ...item,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 220) : item.title,
      summary: typeof body.summary === 'string' && body.summary.trim() ? body.summary.trim().slice(0, 500) : item.summary,
      category: validCat,
      subcategory: body.subcategory !== undefined ? body.subcategory : item.subcategory,
      updatedAt: nowIso,
    };
    if (pubIdx >= 0) publishedItems[pubIdx] = updated;
    if (qIdx >= 0) queueItems[qIdx] = updated;
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: 'config',
      message: `تم تعديل تصنيف/بيانات الخبر يدوياً: «${updated.title.slice(0, 50)}»`,
    });
  } else if (action === 'reject') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    const updated = { ...item, status: 'rejected' as const, updatedAt: nowIso };
    queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
  } else if (action === 'archive') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    const updated = { ...item, status: 'archived' as const, updatedAt: nowIso };
    queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
  } else if (action === 'delete') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    if (qIdx >= 0) queueItems.splice(qIdx, 1);
  } else if (action === 'retry_ai' || action === 'reprocess') {
    const cred = await resolveNewsGeminiCredential(env, vaultAuth);
    if (!cred) {
      return json(
        {
          ok: false,
          error: 'لم يُعثر على مفتاح Gemini في خزنة غرفة الأخبار ولا في متغيرات البيئة (NEWS_GEMINI_API_KEY / GEMINI_API_KEY).',
        },
        400
      );
    }
    try {
      const draft = await processNewsItemWithGemini(
        {
          apiKey: cred.apiKey,
          model: cred.model,
          fallbackModels: cred.fallbackModels,
          sourceName: item.sourceName,
          originalTitle: item.originalTitle,
          originalText: item.body || item.summary || item.originalTitle,
          sourceCountryCode: item.countryCode || 'GLOBAL',
          sourceRegion: item.region === 'unknown' ? 'global' : item.region,
        },
        geminiCaller
      );
      const updated = {
        ...item,
        title: draft.title,
        summary: draft.summary,
        body: draft.body,
        category: draft.category,
        subcategory: draft.subcategory,
        keywords: draft.keywords,
        aiProcessed: true,
        aiModel: draft.usedModel,
        aiAttempts: item.aiAttempts + 1,
        lastError: null,
        lastHttpStatus: 200,
        nextRetryAt: null,
        status: 'review' as const,
        reviewReason: draft.reviewReason || 'أُعيدت صياغته عبر Gemini وبانتظار الاعتماد.',
        updatedAt: nowIso,
      };
      if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
      queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
    } catch (err) {
      const updated = {
        ...item,
        aiAttempts: item.aiAttempts + 1,
        lastError: err instanceof Error ? err.message : 'تعذّرت إعادة المعالجة.',
        updatedAt: nowIso,
      };
      if (qIdx >= 0) queueItems[qIdx] = updated;
      await writeNewsQueue(env, { items: queueItems, logs, updatedAt: nowIso }, vaultAuth);
      return json(
        { ok: false, error: updated.lastError },
        502
      );
    }
  } else {
    return json({ ok: false, error: 'إجراء غير معروف.' }, 400);
  }

  await writePublishedNewsItems(env, publishedItems, vaultAuth);
  await writeNewsQueue(env, { items: queueItems, logs, updatedAt: nowIso }, vaultAuth);
  return json({ ok: true });
}

export async function handleNewsArchiveOldRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  let body: { olderThanDays?: number };
  try {
    body = (await request.json()) as { olderThanDays?: number };
  } catch {
    body = {};
  }
  const days = typeof body.olderThanDays === 'number' && body.olderThanDays >= 0 ? body.olderThanDays : 30;
  const cutoffMs = Date.now() - days * 86_400_000;

  const publishedItems = await readPublishedNewsItems(env);
  const queue = await readNewsQueue(env, vaultAuth);
  const keep: typeof publishedItems = [];
  const toArchive: typeof publishedItems = [];

  for (const item of publishedItems) {
    const ts = Date.parse(item.publishedAt || item.fetchedAt) || Date.now();
    if (ts < cutoffMs) {
      toArchive.push({ ...item, status: 'archived', updatedAt: new Date().toISOString() });
    } else {
      keep.push(item);
    }
  }

  if (toArchive.length > 0) {
    await writePublishedNewsItems(env, keep, vaultAuth);
    const logs = appendNewsLog(queue.logs, {
      level: 'info',
      stage: 'config',
      message: `تم أرشفة ${toArchive.length} خبر قديم (أقدم من ${days} يوماً) بطلب يدوي.`,
    });
    await writeNewsQueue(
      env,
      { items: [...toArchive, ...queue.items], logs, updatedAt: new Date().toISOString() },
      vaultAuth
    );
  }

  return json({ ok: true, archivedCount: toArchive.length });
}

/* ============================================================================
 * ISOLATED NEWSROOM GEMINI AI SETTINGS (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsAiConfigRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const config = await getPublicNewsAiConfig(env, vaultAuth);
    return json({ ok: true, config });
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    let body: { apiKey?: string; model?: string; fallbackModels?: string[]; enabled?: boolean };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'صيغة البيانات غير صالحة.' }, 400);
    }
    try {
      const config = await saveNewsAiConfig(env, body, vaultAuth);
      return json({ ok: true, config });
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : 'تعذّر حفظ الإعدادات.' }, 400);
    }
  }

  if (request.method === 'DELETE') {
    const config = await deleteNewsAiKey(env, vaultAuth);
    return json({ ok: true, config });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleNewsAiTestRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  let cred: Awaited<ReturnType<typeof resolveNewsGeminiCredential>> = null;
  try {
    cred = await resolveNewsGeminiCredential(env, vaultAuth);
  } catch {
    return json({ ok: false, error: 'تعذّر فك تشفير مفتاح Gemini المحفوظ. أعد إدخاله أو أضف NEWS_GEMINI_API_KEY.' }, 400);
  }
  if (!cred) {
    return json(
      {
        ok: false,
        error: 'لم يُعثر على مفتاح Google Gemini في خزنة غرفة الأخبار ولا في متغيرات البيئة (NEWS_GEMINI_API_KEY / GEMINI_API_KEY).',
      },
      400
    );
  }

  const res = await testNewsGeminiConnection(
    { apiKey: cred.apiKey, model: cred.model, fallbackModels: cred.fallbackModels },
    geminiCaller
  );
  await recordNewsAiTestResult(env, res.ok ? 'ok' : 'error', res.error, vaultAuth, res.model);
  return json({
    ok: res.ok,
    latencyMs: res.latencyMs,
    model: res.model,
    requestedModel: res.requestedModel,
    fallbackUsed: res.fallbackUsed,
    attempts: res.attempts,
    httpStatus: res.httpStatus,
    keySource: cred.keySource,
    error: res.error,
  });
}
