/**
 * Web Request/Response handlers for ALMASAHA NEWS & SITE CONTROL.
 * Runs identically in Node.js Express (server.ts) and Cloudflare Pages Functions.
 */

import { verifyFounderRequest } from '../ai/auth.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  buildArticlePayloadFromNewsItem,
  sanitizeHttpsOrSafeMediaUrl,
} from '../../../src/lib/draftHandoff.ts';
import { persistRegularDraftToSupabase } from '../draftHandoff.ts';
import type { SavedCoverTemplate } from '../../../src/lib/newsCoverConfig.ts';
import {
  formatIraqDisplay,
  getIraqDateKey,
  getIraqNowInfo,
  NEWS_CATEGORIES,
  prioritizeNewsQueue,
  resolveCutoffMs,
  type NewsAdminOverview,
  type NewsCategoryId,
  type NewsItem,
  type NewsRssSource,
} from '../../../src/lib/newsTypes.ts';
import { buildNewsCoverSvg } from './autoCover.ts';
import {
  applyFoundMediaToItem,
  runBatchedMediaBackfill,
  selectItemsForMediaBackfill,
} from './missingMediaFinder.ts';
import { searchNewsMedia, validateNewsImageUrl } from './mediaSearch.ts';
import {
  processNewsItemWithGemini,
  testNewsGeminiConnection,
  type NewsGeminiCaller,
} from './newsAIService.ts';
import {
  getNewsCategoryLabel,
  type NewsSchedulerTaskId,
} from '../../../src/lib/newsTypes.ts';
import {
  runArchiveMediaRestoreBatch,
  runPublishedImageHealthCheck,
} from './archiveMediaRestore.ts';
import {
  appendItemRevision,
  classifyNewsQueues,
  getActivePipelineLockMeta,
  isNewsPipelineLocked,
  rediscoverRejectedPoliticalNews,
  runNewsPipeline,
} from './pipeline.ts';
import { fetchRssSource, validateSafeExternalUrl } from './rss.ts';
import {
  addNewsAiKey,
  appendNewsLog,
  deleteNewsAiKey,
  deleteNewsAiKeyById,
  getPublicNewsAiConfig,
  getSearchProviderStatus,
  readArchiveRestoreState,
  readNewsConfig,
  readNewsCoverTemplates,
  readNewsQueue,
  readNewsSchedulerState,
  readPersistentNewsLockStatus,
  readPublishedNewsItems,
  readSiteControl,
  recordNewsKeyOutcome,
  reorderNewsAiKeys,
  resolveNewsGeminiCredentialChain,
  saveNewsAiConfig,
  setPrimaryNewsAiKey,
  updateNewsAiKey,
  writeArchiveRestoreState,
  writeNewsConfig,
  writeNewsCoverTemplates,
  writeNewsQueue,
  writeNewsSchedulerState,
  writePublishedNewsItems,
  writeSiteControl,
  type NewsRuntimeEnv,
} from './vault.ts';

function json(
  data: unknown,
  status = 200,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const DATA_IMAGE_RE = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i;

/**
 * Projects a published news item for lightweight public list responses.
 * Offloads inline base64 `coverUrl` images to `/api/news/<slug>/cover` and omits
 * heavy detail-only fields (`body`, `revisions`, `previousCoverUrl`, `factAttributions`)
 * so `/api/news` stays fast and well below Cloudflare Pages memory/size limits.
 */
function projectPublicNewsListItem(item: NewsItem): Omit<NewsItem, 'body' | 'revisions' | 'previousCoverUrl' | 'factAttributions'> & { body: string } {
  const {
    body: _body,
    revisions: _revisions,
    previousCoverUrl: _previousCoverUrl,
    factAttributions: _factAttributions,
    coverUrl,
    ...rest
  } = item;

  const trimmedCover = typeof coverUrl === 'string' ? coverUrl.trim() : '';
  const projectedCoverUrl = trimmedCover
    ? DATA_IMAGE_RE.test(trimmedCover)
      ? `/api/news/${encodeURIComponent(item.slug || item.id)}/cover`
      : trimmedCover
    : coverUrl ?? null;

  return {
    ...rest,
    coverUrl: projectedCoverUrl,
    body: '',
  };
}

const MAX_INLINE_UNPUBLISHED_COVER_CHARS = 24_000;

/**
 * Projects a news item for the founder admin overview response.
 * Keeps metadata needed by dashboard lists/cards/filters while offloading
 * inline base64 covers (published items use `/api/news/<slug>/cover`),
 * stripping large unpublished base64 blobs, omitting full article bodies
 * (loaded on demand via GET /api/news/admin/items/:id), and capping revisions.
 * All overview statistics are ALWAYS computed from the full unprojected arrays.
 */
function projectAdminOverviewItem(item: NewsItem, isPublished: boolean): NewsItem {
  const trimmedCover = typeof item.coverUrl === 'string' ? item.coverUrl.trim() : '';
  let projectedCoverUrl: string | null | undefined = item.coverUrl;
  if (trimmedCover && DATA_IMAGE_RE.test(trimmedCover)) {
    if (isPublished) {
      projectedCoverUrl = `/api/news/${encodeURIComponent(item.slug || item.id)}/cover`;
    } else if (trimmedCover.length > MAX_INLINE_UNPUBLISHED_COVER_CHARS) {
      projectedCoverUrl = null;
    }
  } else if (trimmedCover.length > MAX_INLINE_UNPUBLISHED_COVER_CHARS && trimmedCover.startsWith('data:')) {
    projectedCoverUrl = isPublished
      ? `/api/news/${encodeURIComponent(item.slug || item.id)}/cover`
      : null;
  }

  const trimmedPrevCover =
    typeof item.previousCoverUrl === 'string' ? item.previousCoverUrl.trim() : '';
  const projectedPrevCoverUrl =
    trimmedPrevCover &&
    (DATA_IMAGE_RE.test(trimmedPrevCover) ||
      trimmedPrevCover.startsWith('data:') ||
      trimmedPrevCover.length > MAX_INLINE_UNPUBLISHED_COVER_CHARS)
      ? null
      : item.previousCoverUrl;

  const revisions = Array.isArray(item.revisions) ? item.revisions.slice(-3) : undefined;

  return {
    ...item,
    body: '',
    overviewCompact: true,
    coverUrl: projectedCoverUrl,
    previousCoverUrl: projectedPrevCoverUrl,
    ...(revisions ? { revisions } : {}),
  };
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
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
  const section = (url.searchParams.get('section') || '').trim().toLowerCase();
  const category = (url.searchParams.get('category') || '').trim().toLowerCase();
  const country = (url.searchParams.get('country') || '').trim().toUpperCase();
  const gov = (url.searchParams.get('governorate') || '').trim().toLowerCase();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();

  let items = await readPublishedNewsItems(env);

  // Unified section tabs support (12 core views + all)
  if (section && section !== 'all') {
    if (section === 'breaking') {
      items = items.filter((i) => Boolean(i.isBreaking));
    } else if (section === 'iraq') {
      items = items.filter((i) => i.region === 'iraq' || (i.countryCode || '').toUpperCase() === 'IQ');
    } else if (section === 'arab') {
      items = items.filter((i) => i.region === 'arab');
    } else if (section === 'world' || section === 'global') {
      items = items.filter((i) => i.region === 'global');
    } else {
      items = items.filter((i) => i.category === section);
    }
  }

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
  items = prioritizeNewsQueue(
    items,
    config.autoPublish.iraqPriority !== false,
    (!section || section === 'all') && (!category || category === 'all') && config.autoPublish.editorialBalance
  );

  const total = items.length;
  const rawLimit = Number(url.searchParams.get('limit') || '');
  const rawOffset = Number(url.searchParams.get('offset') || '');
  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(200, Math.floor(rawLimit))
      : 150;
  const pagedItems = items.slice(offset, offset + limit);
  const compactItems = pagedItems.map(projectPublicNewsListItem);

  const iraqNow = getIraqNowInfo();
  const cutoffInfo = resolveCutoffMs(config.timeFilter);

  return json(
    {
      ok: true,
      items: compactItems,
      total,
      returned: compactItems.length,
      offset,
      hasMore: offset + compactItems.length < total,
      enabledCategories: config.coverage.enabledCategories,
      scopes: config.coverage.scopes,
      lastRunAt: config.lastRunAt,
      iraqNowDisplay: iraqNow.display,
      cutoffDisplay: cutoffInfo.cutoffDisplay,
    },
    200,
    'public, max-age=30, stale-while-revalidate=60'
  );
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
    .slice(0, 4)
    .map(projectPublicNewsListItem);
  return json(
    { ok: true, item, related },
    200,
    'public, max-age=30, stale-while-revalidate=60'
  );
}

export async function handlePublicNewsCoverImageRequest(
  _request: Request,
  env: NewsRuntimeEnv,
  slug: string
): Promise<Response> {
  const decoded = decodeURIComponent(slug || '').trim();
  if (!decoded) return new Response('Not found', { status: 404 });
  const items = await readPublishedNewsItems(env);
  const item = items.find((i) => i.slug === decoded || i.id === decoded);
  if (!item) return new Response('Not found', { status: 404 });

  const rawCover = (item.coverUrl || '').trim();
  const dataMatch = DATA_IMAGE_RE.exec(rawCover);
  if (dataMatch) {
    const rawMime = dataMatch[1].toLowerCase();
    const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    const bytes = decodeBase64ToBytes(dataMatch[2]);
    return new Response(bytes as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (/^https?:\/\//i.test(rawCover)) {
    return Response.redirect(rawCover, 302);
  }

  const svg = buildNewsCoverSvg(item);
  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function handlePublicNewsCoverSvgRequest(
  _request: Request,
  env: NewsRuntimeEnv,
  slug: string
): Promise<Response> {
  const decoded = decodeURIComponent(slug || '').trim().replace(/\.svg$/i, '');
  if (!decoded) return new Response('Not found', { status: 404 });
  const items = await readPublishedNewsItems(env);
  const item = items.find((i) => i.slug === decoded || i.id === decoded);
  if (!item) return new Response('Not found', { status: 404 });
  const svg = buildNewsCoverSvg(item);
  return new Response(svg, {
    status: 200,
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/* ============================================================================
 * NEWSROOM ADMIN OVERVIEW & CONFIG (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsAdminOverviewRequest(
  request: Request,
  env: NewsRuntimeEnv,
  runtimeMeta?: {
    schedulerRunning?: boolean;
    lastAutoRunAt?: string | null;
    nextScheduledRunAt?: string | null;
    consecutiveFailures?: number;
    schedulerAlert?: string | null;
  }
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const vaultAuth = toVaultAuth(auth.session);

    const [config, publishedItems, queue, archiveRestore, schedulers, aiCfg, persistLockStatus] = await Promise.all([
      readNewsConfig(env),
      readPublishedNewsItems(env),
      readNewsQueue(env, vaultAuth),
      readArchiveRestoreState(env, vaultAuth),
      readNewsSchedulerState(env, vaultAuth),
      getPublicNewsAiConfig(env, vaultAuth).catch((err) => {
        console.warn('[news-admin-overview] ai config read failed:', err instanceof Error ? err.message : String(err));
        return null;
      }),
      readPersistentNewsLockStatus(env).catch((err) => {
        console.warn('[news-admin-overview] lock status read failed:', err instanceof Error ? err.message : String(err));
        return null;
      }),
    ]);

    const safePublished = Array.isArray(publishedItems)
      ? publishedItems.filter((i): i is NewsItem => Boolean(i && typeof i === 'object'))
      : [];
    const safeQueueItems = Array.isArray(queue?.items)
      ? queue.items.filter((i): i is NewsItem => Boolean(i && typeof i === 'object'))
      : [];
    const safeSources = Array.isArray(config?.sources) ? config.sources : [];
    const safeAllLogs = Array.isArray(queue?.logs) ? queue.logs : [];
    const safeAllRunHistory = Array.isArray(queue?.runHistory) ? queue.runHistory : [];

    const persistLock = persistLockStatus?.lock ?? null;
    const queues = classifyNewsQueues(safeQueueItems);
    const nowMs = Date.now();
    const cooldownSources = safeSources.filter(
      (s) => s.cooldownUntil && Date.parse(s.cooldownUntil) > nowMs
    ).length;
    const geminiActiveKeys = (aiCfg?.keys ?? []).filter((k) => k.enabled && k.status === 'active').length;
    const geminiCooldownKeys = (aiCfg?.keys ?? []).filter(
      (k) => k.cooldownUntil && Date.parse(k.cooldownUntil) > nowMs
    ).length;
    const lockMeta = getActivePipelineLockMeta() ?? (
      persistLockStatus?.locked && persistLock
        ? { owner: persistLock.owner, scope: persistLock.scope ?? 'full', expiresAt: persistLock.expiresAt, backend: 'durable_object' as const }
        : null
    );

    const iraqNow = getIraqNowInfo();
    const todayKey = iraqNow.dateKey;
    const cutoffInfo = resolveCutoffMs(config.timeFilter, iraqNow.ms);
    const m = config.lastRunMetrics;
    const searchProviderStatus = getSearchProviderStatus(env, config);

    const allTrackedItems = [...safePublished, ...safeQueueItems];
    const withImagesCount = safePublished.filter((i) => Boolean(i.imageUrl || i.coverUrl)).length;
    const withVideosCount = safePublished.filter((i) => Boolean(i.video?.url)).length;
    const withBothImageAndVideoCount = safePublished.filter(
      (i) => Boolean(i.imageUrl || i.coverUrl) && Boolean(i.video?.url || i.videos?.length)
    ).length;
    const missingImageCount = safePublished.filter((i) => !i.imageUrl || !i.imageUrl.trim()).length;
    const missingVideoCount = safePublished.filter((i) => !i.video?.url && !(i.videos && i.videos.length > 0)).length;
    const mediaCompletedCount = safePublished.filter(
      (i) => Boolean(i.imageUrl && i.imageUrl.trim()) && Boolean(i.video?.url || (i.videos && i.videos.length > 0))
    ).length;
    const mediaUnmatchedCount = safePublished.filter((i) => i.mediaSearch?.status === 'no_match').length;
    const rejectedPoliticalCount = safeQueueItems.filter(
      (i) => i.status === 'rejected' && i.category === 'politics'
    ).length;
    const mediaFailedCount = allTrackedItems.filter((i) => Boolean(i.mediaExtractionError)).length;
    const fullTextIncompleteCount = allTrackedItems.filter(
      (i) =>
        i.fullTextStatus === 'partial' ||
        i.fullTextStatus === 'rss_only' ||
        i.fullTextStatus === 'restricted_copyright' ||
        i.fullTextStatus === 'failed'
    ).length;
    const lastPublishedRun = safeAllRunHistory.find((r) => (r.published ?? 0) > 0);
    const lastPublishAt =
      lastPublishedRun?.finishedAt ??
      lastPublishedRun?.at ??
      (safePublished.length > 0
        ? safePublished.reduce<string | null>((latest, item) => {
            const ts = item.updatedAt || item.fetchedAt || item.publishedAt;
            if (!ts || Number.isNaN(Date.parse(ts))) return latest;
            if (!latest || Date.parse(ts) > Date.parse(latest)) return ts;
            return latest;
          }, null)
        : null);

    const autoPublishedCount = safePublished.filter((i) => {
      if (i.publishMethod === 'auto') return true;
      if (i.publishMethod === 'manual') return false;
      const pubRev = (i.revisions ?? []).find((r) => r.action === 'published');
      return pubRev ? pubRev.actor === 'system' : false;
    }).length;
    const manualPublishedCount = Math.max(0, safePublished.length - autoPublishedCount);

    const intervalMinOverview = Math.max(5, Math.min(180, config.autoPublish.intervalMinutes || 5));
    const stallThresholdMinutes = Math.max(15, intervalMinOverview * 3);
    const persistedLastSuccessAt =
      schedulers.tasks.fetch?.lastSuccessAt ??
      safeAllRunHistory.find((r) => r.ok && !r.skippedLocked)?.finishedAt ??
      config.lastRunAt ??
      m?.at ??
      null;
    const lastReferenceIso = config.lastRunAt ?? m?.at ?? schedulers.tasks.fetch?.lastRunAt ?? null;
    const lastReferenceMs = lastReferenceIso ? Date.parse(lastReferenceIso) : NaN;
    const schedulerStallMinutes =
      Number.isFinite(lastReferenceMs) && nowMs > lastReferenceMs
        ? Math.floor((nowMs - lastReferenceMs) / 60_000)
        : 0;
    const schedulerStalled = Boolean(
      config.engineEnabled &&
        config.autoPublish.serverSchedulerEnabled &&
        (!Number.isFinite(lastReferenceMs) || schedulerStallMinutes >= stallThresholdMinutes)
    );
    const computedConsecutiveFailures = Math.max(
      runtimeMeta?.consecutiveFailures ?? 0,
      schedulers.tasks.fetch?.consecutiveFailures ?? 0
    );
    const computedSchedulerAlert =
      runtimeMeta?.schedulerAlert ??
      (schedulerStalled
        ? Number.isFinite(lastReferenceMs)
          ? `توقّف المجدول التلقائي منذ ${schedulerStallMinutes >= 60 ? `${Math.floor(schedulerStallMinutes / 60)} ساعة و${schedulerStallMinutes % 60} دقيقة` : `${schedulerStallMinutes} دقيقة`} (آخر دورة: ${formatIraqDisplay(lastReferenceMs)} بتوقيت العراق). تحقق من نشر عامل Cloudflare Cron (almasaha-news-cron) ومطابقة سر NEWS_CRON_SECRET.`
          : 'لم تُسجَّل أي دورة جلب مجدولة بعد. تأكد من نشر عامل Cloudflare Cron (almasaha-news-cron) وتفعيل متغير NEWS_CRON_SECRET.'
        : schedulers.tasks.fetch?.lastError
        ? schedulers.tasks.fetch.lastError
        : null);

    const overviewLogs = safeAllLogs.slice(0, 120);
    const overviewRunHistory = safeAllRunHistory.slice(0, 30);

    const overview: NewsAdminOverview = {
      config,
      stats: {
        published: safePublished.length,
        todayPublished: safePublished.filter((i) => Boolean(i.publishedAt) && getIraqDateKey(i.publishedAt) === todayKey).length,
        autoPublishedCount,
        manualPublishedCount,
        failedCount: queues.failedJobs.length,
        review: safeQueueItems.filter((i) => i.status === 'review').length,
        pendingAi: safeQueueItems.filter((i) => i.status === 'pending_ai').length,
        freshPendingCount: queues.pendingFresh.length,
        retryQueueCount: queues.retryQueue.length,
        failedJobsCount: queues.failedJobs.length,
        publicationReadyCount: queues.publicationReady.length,
        reviewOnlyCount: queues.reviewOnly.length,
        mutuallyExclusiveQueueTotal:
          queues.pendingFresh.length +
          queues.retryQueue.length +
          queues.failedJobs.length +
          queues.publicationReady.length +
          queues.reviewOnly.length,
        rejected: safeQueueItems.filter((i) => i.status === 'rejected').length,
        archived: safeQueueItems.filter((i) => i.status === 'archived').length,
        totalSources: safeSources.length,
        activeSources: safeSources.filter((s) => s.enabled && !s.excluded).length,
        okSources: safeSources.filter((s) => s.lastStatus === 'ok').length,
        errorSources: safeSources.filter((s) => s.lastStatus === 'error').length,
        cooldownSources,
        discovered: m?.discovered ?? 0,
        timeAccepted: m?.timeAccepted ?? 0,
        rejectedOld: m?.rejectedOld ?? 0,
        rejectedNoDate: m?.rejectedNoDate ?? 0,
        duplicates: m?.duplicates ?? 0,
        processed: m?.processed ?? 0,
        breakingCount: safePublished.filter((i) => i.isBreaking).length,
        iraqCount: safePublished.filter((i) => i.region === 'iraq').length,
        arabCount: safePublished.filter((i) => i.region === 'arab').length,
        globalCount: safePublished.filter((i) => i.region === 'global').length,
        schedulerRunning: Boolean(runtimeMeta?.schedulerRunning && config.autoPublish.serverSchedulerEnabled && config.engineEnabled),
        schedulerIntervalMinutes: intervalMinOverview,
        lastAutoRunAt: runtimeMeta?.lastAutoRunAt ?? (m?.trigger === 'cron' ? m.at : config.lastRunAt),
        nextScheduledRunAt: runtimeMeta?.nextScheduledRunAt ?? schedulers.tasks.fetch.nextDueAt ?? null,
        coversPreparedLastRun: m?.coversPrepared ?? 0,
        coverErrorsLastRun: m?.coverErrors ?? 0,
        withImagesCount,
        withVideosCount,
        withBothImageAndVideoCount,
        mediaFailedCount,
        fullTextIncompleteCount,
        missingImageCount,
        missingVideoCount,
        backfilledImagesLastRun: m?.backfilledImages ?? 0,
        backfilledVideosLastRun: m?.backfilledVideos ?? 0,
        mediaCompletedCount,
        mediaUnmatchedCount,
        rejectedPoliticalCount,
        consecutiveFailures: computedConsecutiveFailures,
        schedulerAlert: computedSchedulerAlert,
        schedulerStalled,
        schedulerStallMinutes,
        lastSuccessAt: persistedLastSuccessAt,
        lastRunErrorsCount: m?.errors ?? 0,
        lastRunSourcesFailed: m?.sourcesFailed ?? 0,
        lastRunSourcesSucceeded: m?.sourcesSucceeded ?? 0,
        lastFetchAt: config.lastRunAt ?? m?.at ?? null,
        lastPublishAt,
        pipelineLocked: Boolean(isNewsPipelineLocked() || lockMeta),
        lockBackend: 'durable_object',
        lockTransport: persistLockStatus?.transport ?? 'unconfigured',
        lockUnavailable: Boolean(persistLockStatus?.unavailable),
        lockOwner: lockMeta?.owner ?? null,
        lockScope: lockMeta?.scope ?? null,
        lockExpiresAt: lockMeta?.expiresAt ?? null,
        geminiHealthy: Boolean(
          aiCfg?.hasKey &&
            aiCfg.enabled &&
            (aiCfg.lastTestStatus === 'ok' ||
              Boolean(safeAllRunHistory.find((r) => (r.geminiProcessed ?? 0) > 0)?.finishedAt))
        ),
        geminiActiveKeys,
        geminiCooldownKeys,
        newsPrimaryProvider: 'cloudflare',
        cloudflareConfigured: Boolean(
          (env.AI && typeof env.AI.run === 'function') ||
            (env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim())
        ),
        cloudflareProcessedTotal: safeAllRunHistory.reduce((acc, r) => acc + (r.cloudflareProcessed ?? 0), 0),
        geminiProcessedTotal: safeAllRunHistory.reduce((acc, r) => acc + (r.geminiProcessed ?? 0), 0),
        cloudflareLastSuccessAt:
          safeAllRunHistory.find((r) => (r.cloudflareProcessed ?? 0) > 0)?.finishedAt ?? null,
        geminiLastSuccessAt:
          safeAllRunHistory.find((r) => (r.geminiProcessed ?? 0) > 0)?.finishedAt ?? null,
        waitingAiCount: queues.pendingFresh.length + queues.retryQueue.length,
        activelyProcessingCount: queues.activelyProcessing.length,
        recoveredStuckCount: m?.recoveredStuck ?? 0,
        rejectedOldCount: queues.rejectedOld.length,
        avgProcessingMs: m?.avgProcessingMs,
        avgPublishMs: m?.avgPublishMs,
        failureReasons: (() => {
          const map = new Map<string, number>();
          for (const fi of queues.failedJobs) {
            const raw = (fi.lastError || 'خطأ غير محدد').trim().slice(0, 90);
            map.set(raw, (map.get(raw) ?? 0) + 1);
          }
          return Array.from(map.entries())
            .map(([reason, count]) => ({ reason, count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 6);
        })(),
        iraqNowIso: iraqNow.iso,
        iraqNowDisplay: iraqNow.display,
        cutoffDisplay: cutoffInfo.cutoffDisplay,
        cutoffIso: cutoffInfo.cutoffIso,
      },
      archiveRestore: { ...archiveRestore, remainingCount: missingImageCount },
      schedulers,
      searchProviderStatus,
      publishedItems: safePublished.map((i) => projectAdminOverviewItem(i, true)),
      queueItems: safeQueueItems.map((i) => projectAdminOverviewItem(i, false)),
      logs: overviewLogs,
      errorLogs: overviewLogs.filter((l) => l.level === 'error' || l.level === 'warning'),
      runHistory: overviewRunHistory,
    };
    void getNewsCategoryLabel;

    return new Response(JSON.stringify({ ok: true, ...overview }), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Overview-Items': `${safePublished.length}/${safeQueueItems.length}`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[news-admin-overview] failed:', msg.slice(0, 240));
    return json(
      {
        ok: false,
        error: 'تعذّر تحميل بيانات غرفة الأخبار من الخادم (خطأ داخلي أو في الاتصال بقاعدة البيانات).',
      },
      503
    );
  }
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
      if (s.url.startsWith('http')) {
        try {
          validateSafeExternalUrl(s.url);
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
      validSources.push(s);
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
      message: 'تم تحديث إعدادات نطاق الأخبار وتوقيت العراق والجدولة والمصادر.',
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
  if (!targetUrl || !targetUrl.startsWith('http')) {
    return json({ ok: false, error: 'يرجى تحديد رابط RSS صالح للاختبار.' }, 400);
  }

  const result = await fetchRssSource(targetUrl, { maxItems: 5, timeoutMs: 12_000 });
  if (targetSource) {
    const nowIso = new Date().toISOString();
    targetSource.lastFetchedAt = nowIso;
    if (result.ok) {
      targetSource.lastSuccessAt = nowIso;
      targetSource.verificationStatus = 'verified_ok';
    }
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
 * INDEPENDENT NEWS MEDIA SEARCH & SAFE URL VALIDATION (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsMediaSearchRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  let body: { query?: string; category?: string; limit?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'بيانات البحث غير صالحة.' }, 400);
  }

  const res = await searchNewsMedia({
    query: String(body.query || '').trim(),
    category: typeof body.category === 'string' ? body.category : undefined,
    env,
    limit: typeof body.limit === 'number' ? body.limit : 8,
  });
  return json(res);
}

export async function handleNewsMediaValidateRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);

  let body: { url?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'البيانات غير صالحة.' }, 400);
  }
  const url = String(body.url || '').trim();
  if (!url) return json({ ok: false, error: 'أدخل رابط صورة.' }, 400);
  const res = await validateNewsImageUrl(url);
  return json(res, res.ok ? 200 : 400);
}

/* ============================================================================
 * COVER STUDIO SAVED TEMPLATES (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsCoverTemplatesRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const templates = await readNewsCoverTemplates(env);
    return json({ ok: true, templates });
  }

  if (request.method === 'POST') {
    let body: { name?: string; settings?: SavedCoverTemplate['settings'] };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'بيانات القالب غير صالحة.' }, 400);
    }
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name || !body.settings) {
      return json({ ok: false, error: 'اسم القالب وإعداداته مطلوبة.' }, 400);
    }
    const current = await readNewsCoverTemplates(env);
    const tpl: SavedCoverTemplate = {
      id: `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      settings: body.settings,
      createdAt: new Date().toISOString(),
    };
    const saved = await writeNewsCoverTemplates(env, [tpl, ...current], vaultAuth);
    return json({ ok: true, template: tpl, templates: saved });
  }

  if (request.method === 'DELETE') {
    const url = new URL(request.url);
    const id = url.searchParams.get('id') || '';
    if (!id) return json({ ok: false, error: 'معرف القالب مطلوب.' }, 400);
    const current = await readNewsCoverTemplates(env);
    const saved = await writeNewsCoverTemplates(
      env,
      current.filter((t) => t.id !== id),
      vaultAuth
    );
    return json({ ok: true, templates: saved });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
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

  let body: { mode?: 'full' | 'ingest_only' | 'process_ai' | 'retry_queue' | 'publish_ready'; forceRetryAll?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const mode =
    body.mode === 'ingest_only' ||
    body.mode === 'process_ai' ||
    body.mode === 'retry_queue' ||
    body.mode === 'publish_ready'
      ? body.mode
      : 'full';
  const trigger = mode === 'retry_queue' ? 'retry_queue' : mode === 'process_ai' ? 'process_ai' : mode === 'publish_ready' ? 'publish_ready' : 'manual';

  const vaultAuth = toVaultAuth(auth.session);
  const summary = await runNewsPipeline({
    env,
    trigger,
    mode,
    forceRetryAll: Boolean(body.forceRetryAll),
    timeBudgetMs: mode === 'publish_ready' ? undefined : 30_000,
    geminiCaller,
    authCtx: vaultAuth,
  });

  if (!summary.skippedLocked && (mode === 'full' || mode === 'ingest_only')) {
    try {
      const [cfg, schedulers] = await Promise.all([
        readNewsConfig(env),
        readNewsSchedulerState(env, vaultAuth),
      ]);
      const intervalMin = Math.max(5, Math.min(180, cfg.autoPublish.intervalMinutes || 5));
      const nowIso = new Date().toISOString();
      const fetchTask = schedulers.tasks.fetch;
      if (fetchTask) {
        fetchTask.intervalMinutes = intervalMin;
        fetchTask.lastRunAt = nowIso;
        fetchTask.nextDueAt = new Date(Date.now() + intervalMin * 60_000).toISOString();
        if (summary.ok) {
          fetchTask.lastSuccessAt = nowIso;
          fetchTask.lastError = summary.errors > 0 ? summary.errorMessages?.[0] || null : null;
          fetchTask.consecutiveFailures = 0;
          fetchTask.lastAutoAction = `دورة يدوية مكتملة (منشور ${summary.published} / معالج ${summary.processed})`;
        } else {
          fetchTask.consecutiveFailures = (fetchTask.consecutiveFailures ?? 0) + 1;
          fetchTask.lastError = summary.errorMessages?.[0] || summary.message;
          fetchTask.lastAutoAction = 'فشلت الدورة اليدوية — راجع سجل الأخطاء';
        }
        await writeNewsSchedulerState(env, schedulers, vaultAuth);
      }
    } catch (e) {
      console.error('[news-pipeline-run] scheduler state update failed:', e);
    }
  }

  return json(summary, summary.lockUnavailable ? 503 : 200);
}

export async function handleNewsPipelineCronRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const expectedSecret = (env.NEWS_CRON_SECRET ?? '').trim();
  const provided = (
    request.headers.get('x-cron-secret') ||
    (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
  ).trim();

  if (!expectedSecret || !provided || !constantTimeEquals(provided, expectedSecret)) {
    return json({ ok: false, error: 'Unauthorized cron trigger.' }, 401);
  }

  const config = await readNewsConfig(env);
  if (!config.engineEnabled) {
    return json({ ok: true, skipped: true, message: 'محرك غرفة الأخبار متوقف حالياً.' });
  }

  let body: { mode?: string } = {};
  try {
    body = (await request.json()) as { mode?: string };
  } catch {
    body = {};
  }

  if (body.mode === 'archive_restore') {
    const res = await runArchiveMediaRestoreBatch({ env, batchSize: 6 });
    return json(res);
  }
  if (body.mode === 'image_health') {
    const res = await runPublishedImageHealthCheck({ env, limit: 12 });
    return json(res);
  }

  const mode =
    body.mode === 'ingest_only' ||
    body.mode === 'process_ai' ||
    body.mode === 'retry_queue' ||
    body.mode === 'publish_ready'
      ? body.mode
      : 'full';

  // In manual mode (autoPublish.enabled = false or autoPublishNormal = false),
  // fetching and AI processing MUST continue 24/7 so completed items land in Ready to Publish.
  if (mode === 'publish_ready' && (!config.autoPublish.enabled || !config.autoPublish.autoPublishNormal)) {
    return json({
      ok: true,
      skipped: true,
      mode,
      message: 'وضع النشر اليدوي مفعّل — بقيت الأخبار الجاهزة في تبويب «الجاهزة للنشر» بانتظار اعتمادك.',
    });
  }

  const summary = await runNewsPipeline({
    env,
    trigger: 'cron',
    mode,
    timeBudgetMs: mode === 'ingest_only' ? 24_000 : 28_000,
    backfillLimit: mode === 'ingest_only' || mode === 'publish_ready' ? 0 : 2,
    geminiCaller,
  });

  if (!summary.skippedLocked && (mode === 'full' || mode === 'ingest_only' || mode === 'process_ai')) {
    try {
      const schedulers = await readNewsSchedulerState(env);
      const intervalMin = Math.max(5, Math.min(180, config.autoPublish.intervalMinutes || 5));
      const nowIso = new Date().toISOString();
      const fetchTask = schedulers.tasks.fetch;
      if (fetchTask) {
        fetchTask.intervalMinutes = intervalMin;
        fetchTask.lastRunAt = nowIso;
        fetchTask.nextDueAt = new Date(Date.now() + intervalMin * 60_000).toISOString();
        if (summary.ok) {
          fetchTask.lastSuccessAt = nowIso;
          fetchTask.lastError = summary.errors > 0 ? summary.errorMessages?.[0] || null : null;
          fetchTask.consecutiveFailures = 0;
          fetchTask.lastAutoAction = `دورة مجدولة (${mode}): مكتشف ${summary.discovered} · معالج ${summary.processed} · منشور ${summary.published}`;
        } else {
          fetchTask.consecutiveFailures = (fetchTask.consecutiveFailures ?? 0) + 1;
          fetchTask.lastError = summary.errorMessages?.[0] || summary.message;
          fetchTask.lastAutoAction = 'إعادة محاولة تلقائية في الدورة القادمة (5 دقائق)';
        }
        await writeNewsSchedulerState(env, schedulers);
      }
    } catch (e) {
      console.error('[news-cron] scheduler state update failed:', e);
    }
  }

  return json(summary, summary.lockUnavailable ? 503 : 200);
}

/* ============================================================================
 * NEWS ITEM DETAIL (FOUNDER ONLY — FULL UNPROJECTED ITEM FOR EDITOR)
 * ============================================================================ */
export async function handleNewsAdminItemGetRequest(
  request: Request,
  env: NewsRuntimeEnv,
  itemId: string
): Promise<Response> {
  try {
    const auth = await verifyFounderRequest(request, env);
    if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
    const trimmedId = (itemId || '').trim();
    if (!trimmedId) {
      return json({ ok: false, error: 'معرّف الخبر غير صالح.' }, 400);
    }
    const vaultAuth = toVaultAuth(auth.session);
    const [publishedItems, queue] = await Promise.all([
      readPublishedNewsItems(env),
      readNewsQueue(env, vaultAuth),
    ]);
    const safePublished = Array.isArray(publishedItems) ? publishedItems : [];
    const safeQueueItems = Array.isArray(queue?.items) ? queue.items : [];
    const item =
      safePublished.find((i) => i && i.id === trimmedId) ??
      safeQueueItems.find((i) => i && i.id === trimmedId) ??
      null;
    if (!item) {
      return json({ ok: false, error: 'الخبر غير موجود.' }, 404);
    }
    return json({ ok: true, item });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[news-admin-item-get] failed:', msg.slice(0, 240));
    return json(
      { ok: false, error: 'تعذّر تحميل تفاصيل الخبر من الخادم.' },
      503
    );
  }
}

/* ============================================================================
 * NEWS ITEM ACTIONS (publish, unpublish, reject, archive, retry_ai/reprocess, edit, delete)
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
    subtitle?: string | null;
    summary?: string;
    body?: string;
    category?: string;
    subcategory?: string | null;
    keywords?: string[];
    authorName?: string | null;
    sourceName?: string;
    imageUrl?: string | null;
    imageAlt?: string | null;
    imageSourceName?: string | null;
    imageLicense?: string | null;
    imageIsIllustrative?: boolean;
    coverUrl?: string | null;
    coverMeta?: Record<string, unknown> | null;
    restorePreviousCover?: boolean;
    isRestore?: boolean;
    isBreaking?: boolean;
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
    if (!item.title?.trim() || item.title.trim().length < 5) {
      return json({ ok: false, error: 'لا يمكن نشر خبر بعنوان فارغ أو قصير جداً.' }, 400);
    }
    if (!item.body?.trim() || item.body.trim().length < 20) {
      return json({ ok: false, error: 'لا يمكن نشر خبر بمحتوى فارغ أو ناقص.' }, 400);
    }
    if (qIdx >= 0) queueItems.splice(qIdx, 1);
    const updated = {
      ...item,
      status: 'published' as const,
      reviewReason: null,
      publishedAt: item.publishedAt || nowIso,
      magazinePublishedAt: item.magazinePublishedAt || nowIso,
      publishMethod: 'manual' as const,
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'editor',
        action: 'published',
        summary: 'اعتماد ونشر الخبر يدوياً من غرفة الأخبار.',
      }),
    };
    publishedItems = [updated, ...publishedItems.filter((i) => i.id !== item.id)];
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: 'publish',
      message: `تم اعتماد ونشر الخبر يدوياً: «${updated.title.slice(0, 60)}»`,
    });
  } else if (action === 'unpublish') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    const updated = {
      ...item,
      status: 'review' as const,
      reviewReason: 'أُعيد إلى قائمة المراجعة بطلب من المحرر.',
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'editor',
        action: 'unpublished',
        summary: 'إلغاء نشر الخبر وإعادته إلى المراجعة.',
      }),
    };
    queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: 'publish',
      message: `تم إلغاء نشر الخبر وإعادته للمراجعة: «${updated.title.slice(0, 55)}»`,
    });
  } else if (action === 'edit' || action === 'save_draft') {
    const validCat = NEWS_CATEGORIES.some((c) => c.id === body.category)
      ? (body.category as NewsCategoryId)
      : item.category;
    const isCoverOnly =
      action === 'edit' &&
      (body.coverUrl !== undefined || body.restorePreviousCover === true) &&
      body.title === undefined &&
      body.body === undefined;

    let nextCoverUrl = item.coverUrl ?? null;
    let nextPreviousCoverUrl = item.previousCoverUrl ?? null;
    let nextCoverRestoredAt = item.coverRestoredAt ?? null;
    let nextCoverPrepared = item.coverPrepared;
    let nextCoverPreparedAt = item.coverPreparedAt;

    if (body.restorePreviousCover === true) {
      if (!item.previousCoverUrl) {
        return json({ ok: false, error: 'لا توجد نسخة احتياطية سابقة للغلاف لهذا الخبر.' }, 400);
      }
      nextCoverUrl = item.previousCoverUrl;
      nextPreviousCoverUrl = item.coverUrl ?? null;
      nextCoverRestoredAt = nowIso;
      nextCoverPrepared = true;
      nextCoverPreparedAt = nowIso;
    } else if (body.coverUrl !== undefined) {
      if (body.coverUrl === null || String(body.coverUrl).trim() === '') {
        nextPreviousCoverUrl = item.coverUrl ?? nextPreviousCoverUrl;
        nextCoverUrl = null;
        const effectiveImg = body.imageUrl !== undefined ? body.imageUrl : item.imageUrl;
        if (!effectiveImg) {
          nextCoverPrepared = false;
        }
      } else {
        const safeCover = sanitizeHttpsOrSafeMediaUrl(String(body.coverUrl));
        if (!safeCover) {
          return json(
            {
              ok: false,
              error: 'صيغة رابط الغلاف غير صالحة أو حجمه يتجاوز الحد المسموح (يُسمح بـ JPEG/PNG/WebP أو رابط HTTPS).',
            },
            400
          );
        }
        if (item.coverUrl && item.coverUrl !== safeCover) {
          nextPreviousCoverUrl = item.coverUrl;
        }
        nextCoverUrl = safeCover;
        nextCoverPrepared = true;
        nextCoverPreparedAt = nowIso;
        if (body.isRestore === true) {
          nextCoverRestoredAt = nowIso;
        }
      }
    }

    const nextKeywords = Array.isArray(body.keywords)
      ? body.keywords
          .map((k) => String(k || '').trim())
          .filter(Boolean)
          .slice(0, 20)
      : item.keywords;

    const nextCoverMeta =
      body.coverMeta && typeof body.coverMeta === 'object'
        ? ({ ...(item.coverMeta ?? {}), ...body.coverMeta, preparedAt: nowIso } as typeof item.coverMeta)
        : item.coverMeta;

    const updated = {
      ...item,
      title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 220) : item.title,
      subtitle:
        body.subtitle !== undefined
          ? (body.subtitle ? String(body.subtitle).trim().slice(0, 260) : null)
          : item.subtitle,
      summary: typeof body.summary === 'string' && body.summary.trim() ? body.summary.trim().slice(0, 600) : item.summary,
      body: typeof body.body === 'string' && body.body.trim() ? body.body.trim().slice(0, 12000) : item.body,
      category: validCat,
      subcategory: body.subcategory !== undefined ? body.subcategory : item.subcategory,
      keywords: nextKeywords,
      authorName:
        body.authorName !== undefined
          ? (body.authorName ? String(body.authorName).trim().slice(0, 120) : null)
          : item.authorName,
      sourceName:
        typeof body.sourceName === 'string' && body.sourceName.trim()
          ? body.sourceName.trim().slice(0, 120)
          : item.sourceName,
      imageUrl: body.imageUrl !== undefined ? body.imageUrl : item.imageUrl,
      imageAlt: body.imageAlt !== undefined ? body.imageAlt : item.imageAlt,
      imageSourceName: body.imageSourceName !== undefined ? body.imageSourceName : item.imageSourceName,
      imageLicense: body.imageLicense !== undefined ? body.imageLicense : item.imageLicense,
      imageIsIllustrative:
        typeof body.imageIsIllustrative === 'boolean' ? body.imageIsIllustrative : item.imageIsIllustrative,
      coverUrl: nextCoverUrl,
      coverMeta: nextCoverMeta,
      previousCoverUrl: nextPreviousCoverUrl,
      coverRestoredAt: nextCoverRestoredAt,
      coverPrepared: nextCoverPrepared,
      coverPreparedAt: nextCoverPreparedAt,
      coverError: nextCoverUrl ? null : item.coverError,
      isBreaking: typeof body.isBreaking === 'boolean' ? body.isBreaking : item.isBreaking,
      // Always preserve original source publishedAt (never allow backdating/forward-dating as fresh news)
      publishedAt: item.publishedAt,
      publishedAtIraq: item.publishedAtIraq,
      ...(action === 'save_draft'
        ? {
            status: 'review' as const,
            reviewReason: 'مسودة محفوظة بانتظار المراجعة والنشر.',
          }
        : {}),
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'editor',
        action: isCoverOnly ? 'cover_updated' : 'edited',
        summary:
          body.restorePreviousCover === true
            ? 'استعادة النسخة الاحتياطية السابقة للغلاف.'
            : body.isRestore === true
            ? 'إعادة توليد وحفظ الغلاف العربي مع الاحتفاظ بالنسخة السابقة كاحتياط.'
            : isCoverOnly
            ? 'تحديث غلاف الخبر من استوديو الأغلفة مع حفظ نسخة احتياطية.'
            : action === 'save_draft'
            ? 'حفظ تعديلات الخبر كمسودة للمراجعة.'
            : 'تعديل يدوي لمحتوى أو بيانات الخبر.',
      }),
    };

    if (action === 'save_draft') {
      if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
      queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
    } else {
      if (pubIdx >= 0) publishedItems[pubIdx] = updated;
      if (qIdx >= 0) queueItems[qIdx] = updated;
    }

    logs = appendNewsLog(logs, {
      level: 'info',
      stage: isCoverOnly ? 'cover' : 'config',
      message:
        body.restorePreviousCover === true
          ? `تمت استعادة الغلاف السابق للخبر: «${updated.title.slice(0, 50)}»`
          : isCoverOnly
          ? `تم حفظ غلاف جديد للخبر: «${updated.title.slice(0, 50)}»`
          : action === 'save_draft'
          ? `تم حفظ مسودة الخبر: «${updated.title.slice(0, 50)}»`
          : `تم تعديل الخبر يدوياً: «${updated.title.slice(0, 50)}»`,
    });
  } else if (action === 'reject') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    const updated = {
      ...item,
      status: 'rejected' as const,
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'editor',
        action: 'rejected',
        summary: 'رفض الخبر يدوياً.',
      }),
    };
    queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
  } else if (action === 'archive') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    const updated = {
      ...item,
      status: 'archived' as const,
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'editor',
        action: 'archived',
        summary: 'أرشفة الخبر.',
      }),
    };
    queueItems = [updated, ...queueItems.filter((i) => i.id !== item.id)];
  } else if (action === 'delete') {
    if (pubIdx >= 0) publishedItems.splice(pubIdx, 1);
    if (qIdx >= 0) queueItems.splice(qIdx, 1);
  } else if (action === 'retry_ai' || action === 'reprocess') {
    const chain = await resolveNewsGeminiCredentialChain(env, vaultAuth, { includeCooldown: true });
    const cfConfigured = Boolean(
      (env.AI && typeof env.AI.run === 'function') ||
        (env.CLOUDFLARE_ACCOUNT_ID?.trim() && env.CLOUDFLARE_API_TOKEN?.trim())
    );
    if (!cfConfigured && !chain.keys.length) {
      return json(
        {
          ok: false,
          error: 'لا يوجد أي مزوّد ذكاء اصطناعي متاح حالياً (Cloudflare Workers AI أو Gemini).',
        },
        400
      );
    }
    try {
      const draft = await processNewsItemWithGemini(
        {
          keys: chain.keys,
          autoFailover: chain.autoFailoverEnabled,
          model: chain.model,
          fallbackModels: chain.fallbackModels,
          cloudflareEnv: {
            CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID,
            CLOUDFLARE_API_TOKEN: env.CLOUDFLARE_API_TOKEN,
            AI: env.AI,
          },
          preferCloudflare: true,
          providerLane: cfConfigured ? 'cloudflare' : 'gemini',
          autoFallbackProvider: true,
          sourceName: item.sourceName,
          sourceUrl: item.sourceUrl,
          originalTitle: item.originalTitle,
          originalText: item.body || item.summary || item.originalTitle,
          sourceCountryCode: item.countryCode || 'GLOBAL',
          sourceRegion: item.region === 'unknown' ? 'global' : item.region,
          additionalSources: item.additionalSources,
          onKeyOutcome: async (keyId, outcome) => {
            await recordNewsKeyOutcome(env, keyId, outcome, vaultAuth).catch(() => undefined);
          },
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
        factAttributions: draft.factAttributions.length > 0 ? draft.factAttributions : item.factAttributions,
        isBreaking: Boolean(item.isBreaking || draft.isBreaking),
        aiProcessed: true,
        aiModel: draft.usedModel,
        aiAttempts: item.aiAttempts + 1,
        lastError: null,
        lastHttpStatus: 200,
        nextRetryAt: null,
        status: 'review' as const,
        reviewReason: draft.reviewReason || 'أُعيدت صياغته عبر Gemini وبانتظار الاعتماد.',
        updatedAt: nowIso,
        revisions: appendItemRevision(item, {
          at: nowIso,
          actor: 'ai',
          action: 'ai_processed',
          summary: draft.keyFailoverUsed
            ? `إعادة معالجة عبر ${draft.usedModel} (تبديل إلى ${draft.usedKeyLabel}).`
            : `إعادة معالجة عبر ${draft.usedModel}.`,
        }),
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
      return json({ ok: false, error: updated.lastError }, 502);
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
 * ISOLATED NEWSROOM MULTI-KEY GEMINI AI SETTINGS (FOUNDER ONLY)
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
    let body: {
      apiKey?: string;
      label?: string;
      model?: string;
      fallbackModels?: string[];
      enabled?: boolean;
      autoFailoverEnabled?: boolean;
      preferPrimary?: boolean;
    };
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

export async function handleNewsAiKeysRequest(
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

  if (request.method === 'POST') {
    let body: { label?: string; apiKey?: string; makePrimary?: boolean; enabled?: boolean };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'صيغة البيانات المرسلة غير صالحة (JSON).' }, 400);
    }
    const rawKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    try {
      const config = await addNewsAiKey(
        env,
        {
          label: typeof body.label === 'string' ? body.label : undefined,
          apiKey: rawKey,
          makePrimary: body.makePrimary,
          enabled: body.enabled,
        },
        vaultAuth
      );
      return json({ ok: true, config });
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'تعذّر إضافة المفتاح.';
      if (rawKey.length >= 6) {
        msg = msg.split(rawKey).join('[REDACTED]');
      }
      msg = msg.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
      const status = /AI_KEY_ENCRYPTION_SECRET/.test(msg) ? 503 : 400;
      return json({ ok: false, error: msg }, status);
    }
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleNewsAiKeyItemRequest(
  request: Request,
  env: NewsRuntimeEnv,
  keyId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'PUT' || request.method === 'PATCH') {
    let body: { label?: string; enabled?: boolean; apiKey?: string };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'صيغة البيانات غير صالحة.' }, 400);
    }
    try {
      const config = await updateNewsAiKey(env, keyId, body, vaultAuth);
      return json({ ok: true, config });
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : 'تعذّر تحديث المفتاح.' }, 400);
    }
  }

  if (request.method === 'DELETE') {
    try {
      const config = await deleteNewsAiKeyById(env, keyId, vaultAuth);
      return json({ ok: true, config });
    } catch (err) {
      return json({ ok: false, error: err instanceof Error ? err.message : 'تعذّر حذف المفتاح.' }, 400);
    }
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

export async function handleNewsAiKeyPrimaryRequest(
  request: Request,
  env: NewsRuntimeEnv,
  keyId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  try {
    const config = await setPrimaryNewsAiKey(env, keyId, toVaultAuth(auth.session));
    return json({ ok: true, config });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'تعذّر تعيين المفتاح الأساسي.' }, 400);
  }
}

export async function handleNewsAiKeyReorderRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  let body: { orderedIds?: string[] };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'بيانات غير صالحة.' }, 400);
  }
  if (!Array.isArray(body.orderedIds)) {
    return json({ ok: false, error: 'قائمة الترتيب مطلوبة.' }, 400);
  }
  const config = await reorderNewsAiKeys(env, body.orderedIds, toVaultAuth(auth.session));
  return json({ ok: true, config });
}

export async function handleNewsAiTestRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller,
  specificKeyId?: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  const chain = await resolveNewsGeminiCredentialChain(env, vaultAuth, {
    specificKeyId,
    includeCooldown: true,
  });

  if (!chain.keys.length) {
    return json(
      {
        ok: false,
        error: specificKeyId
          ? 'المفتاح المحدد غير موجود أو تعذّر فك تشفيره.'
          : 'لم يُعثر على أي مفتاح Google Gemini مفعّل في الخزنة ولا في متغيرات البيئة (NEWS_GEMINI_API_KEY / GEMINI_API_KEY).',
      },
      400
    );
  }

  const res = await testNewsGeminiConnection(
    {
      keys: chain.keys,
      autoFailover: specificKeyId ? false : chain.autoFailoverEnabled,
      model: chain.model,
      fallbackModels: chain.fallbackModels,
      onKeyOutcome: async (keyId, outcome) => {
        await recordNewsKeyOutcome(env, keyId, { ...outcome, tested: true }, vaultAuth).catch(() => undefined);
      },
    },
    geminiCaller
  );

  const updatedConfig = await getPublicNewsAiConfig(env, vaultAuth);
  return json({
    ...res,
    config: updatedConfig,
  });
}

/* ============================================================================
 * BACKFILL MISSING MEDIA FOR PUBLISHED NEWS ITEMS (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsAdminMediaBackfillRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  let body: { limit?: number; force?: boolean } = {};
  try {
    body = (await request.json()) as { limit?: number; force?: boolean };
  } catch {
    // Optional JSON body
  }

  const limit = Math.max(1, Math.min(15, Number(body.limit || 8)));
  const force = Boolean(body.force);
  const nowMs = Date.now();

  const [publishedItems, queue] = await Promise.all([
    readPublishedNewsItems(env),
    readNewsQueue(env, vaultAuth),
  ]);

  const targets = selectItemsForMediaBackfill(publishedItems, { limit, nowMs, force });
  let logs = queue.logs;
  let checked = 0;
  let imagesAdded = 0;
  let videosAdded = 0;
  let galleryAdded = 0;
  let noMatch = 0;

  const batchResults = await runBatchedMediaBackfill(targets, env, {
    nowMs,
    concurrency: 2,
    perItemTimeoutMs: 14_000,
  });

  for (const { pubItem, found } of batchResults) {
    checked += 1;
    const applied = applyFoundMediaToItem(pubItem, found, nowMs);
    const idx = publishedItems.findIndex((p) => p.id === pubItem.id);
    if (idx === -1) continue;

    if (applied.imageAdded || applied.videoAdded || applied.galleryAddedCount > 0) {
      if (applied.imageAdded) imagesAdded += 1;
      if (applied.videoAdded) videosAdded += 1;
      galleryAdded += applied.galleryAddedCount;
      applied.item.revisions = appendItemRevision(applied.item, {
        actor: 'system',
        action: 'media_backfilled',
        summary: `استكمال وسائط مطابقة للخبر المنشور دون تعديل نصه أو تاريخه: ${[
          applied.imageAdded ? 'صورة' : '',
          applied.videoAdded ? 'فيديو' : '',
          applied.galleryAddedCount > 0 ? `${applied.galleryAddedCount} صور معرض` : '',
        ]
          .filter(Boolean)
          .join(' + ')}.`,
      });
      logs = appendNewsLog(logs, {
        level: 'info',
        stage: 'media_search',
        sourceName: pubItem.sourceName,
        message: `استكمال وسائط «${pubItem.title.slice(0, 44)}»: ${applied.imageAdded ? 'صورة ' : ''}${applied.videoAdded ? 'فيديو' : ''}`,
      });
    } else {
      noMatch += 1;
      if (found.error) {
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'media_search',
          sourceName: pubItem.sourceName,
          message: `تعذّر استكمال وسائط «${pubItem.title.slice(0, 42)}»: ${found.error}`,
        });
      }
    }
    publishedItems[idx] = applied.item;
  }

  await writePublishedNewsItems(env, publishedItems, vaultAuth);
  await writeNewsQueue(env, { ...queue, logs, updatedAt: new Date(nowMs).toISOString() }, vaultAuth);

  return json({
    ok: true,
    checked,
    imagesAdded,
    videosAdded,
    galleryAdded,
    noMatch,
    message:
      checked === 0
        ? 'جميع الأخبار المنشورة حالياً تمتلك وسائطها أو لم يحن موعد إعادة المحاولة.'
        : `تم فحص ${checked} خبر: أُضيفت ${imagesAdded} صور، ${videosAdded} فيديوهات، و${galleryAdded} صور معرض (${noMatch} دون تطابق موثوق).`,
  });
}

/* ============================================================================
 * CONTROLLED REDISCOVERY OF PREVIOUSLY REJECTED POLITICAL NEWS (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsPipelineRediscoverRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);

  let body: { limit?: number } = {};
  try {
    body = (await request.json()) as { limit?: number };
  } catch {
    body = {};
  }

  const summary = await rediscoverRejectedPoliticalNews({
    env,
    authCtx: toVaultAuth(auth.session),
    limit: typeof body.limit === 'number' ? body.limit : 15,
  });
  return json(summary, 200);
}

/* ============================================================================
 * PERSISTENT ARCHIVE MEDIA RESTORATION JOB (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsArchiveRestoreRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const [state, publishedItems] = await Promise.all([
      readArchiveRestoreState(env, vaultAuth),
      readPublishedNewsItems(env),
    ]);
    const remainingCount = publishedItems.filter((i) => !i.imageUrl || !i.imageUrl.trim()).length;
    return json({ ok: true, state: { ...state, remainingCount } });
  }

  if (request.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed' }, 405);
  }

  let body: { action?: string; batchSize?: number; force?: boolean; autoEnabled?: boolean; intervalMinutes?: number } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const action = body.action || 'run';
  const current = await readArchiveRestoreState(env, vaultAuth);

  if (action === 'pause') {
    const saved = await writeArchiveRestoreState(env, { ...current, status: 'paused', autoEnabled: false }, vaultAuth);
    return json({ ok: true, state: saved, message: 'تم إيقاف مهمة استعادة صور الأرشيف مؤقتاً.' });
  }
  if (action === 'resume') {
    const saved = await writeArchiveRestoreState(env, { ...current, status: 'idle', autoEnabled: true }, vaultAuth);
    return json({ ok: true, state: saved, message: 'تم استئناف مهمة استعادة صور الأرشيف التلقائية.' });
  }
  if (action === 'configure') {
    const saved = await writeArchiveRestoreState(
      env,
      {
        ...current,
        autoEnabled: typeof body.autoEnabled === 'boolean' ? body.autoEnabled : current.autoEnabled,
        intervalMinutes:
          typeof body.intervalMinutes === 'number' && body.intervalMinutes >= 10 && body.intervalMinutes <= 360
            ? Math.round(body.intervalMinutes)
            : current.intervalMinutes,
        batchSize:
          typeof body.batchSize === 'number' && body.batchSize >= 1 && body.batchSize <= 15
            ? Math.round(body.batchSize)
            : current.batchSize,
      },
      vaultAuth
    );
    return json({ ok: true, state: saved, message: 'تم حفظ إعدادات مهمة استعادة صور الأرشيف.' });
  }
  if (action === 'reset') {
    const saved = await writeArchiveRestoreState(
      env,
      {
        ...current,
        status: 'idle',
        cursorId: null,
        lastError: null,
      },
      vaultAuth
    );
    return json({ ok: true, state: saved, message: 'تمت إعادة ضبط مؤشر المسح للبدء من جديد دون حذف أي بيانات.' });
  }
  if (action === 'health_check') {
    const res = await runPublishedImageHealthCheck({
      env,
      authCtx: vaultAuth,
      limit: typeof body.batchSize === 'number' ? body.batchSize : 12,
    });
    return json(res);
  }

  const res = await runArchiveMediaRestoreBatch({
    env,
    authCtx: vaultAuth,
    batchSize: typeof body.batchSize === 'number' ? body.batchSize : current.batchSize,
    force: Boolean(body.force),
  });
  return json(res);
}

/* ============================================================================
 * DECOUPLED QUEUES & HEALTH MONITORING (FOUNDER ONLY)
 * ============================================================================ */
export async function handleNewsQueuesRequest(
  request: Request,
  env: NewsRuntimeEnv,
  geminiCaller?: NewsGeminiCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const queue = await readNewsQueue(env, vaultAuth);
    const classified = classifyNewsQueues(queue.items);
    return json({
      ok: true,
      counts: {
        pendingFresh: classified.pendingFresh.length,
        activelyProcessing: classified.activelyProcessing.length,
        stuckJobs: classified.stuckJobs.length,
        retryQueue: classified.retryQueue.length,
        failedJobs: classified.failedJobs.length,
        publicationReady: classified.publicationReady.length,
        rejectedOld: classified.rejectedOld.length,
        review: queue.items.filter((i) => i.status === 'review').length,
      },
      queues: {
        pendingFresh: classified.pendingFresh.slice(0, 30),
        activelyProcessing: classified.activelyProcessing.slice(0, 30),
        stuckJobs: classified.stuckJobs.slice(0, 30),
        retryQueue: classified.retryQueue.slice(0, 30),
        failedJobs: classified.failedJobs.slice(0, 30),
        publicationReady: classified.publicationReady.slice(0, 30),
      },
    });
  }

  if (request.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed' }, 405);
  }

  let body: { action?: string } = {};
  try {
    body = (await request.json()) as { action?: string };
  } catch {
    body = {};
  }

  const action = body.action || '';
  if (action === 'requeue_failed') {
    const queue = await readNewsQueue(env, vaultAuth);
    const classified = classifyNewsQueues(queue.items);
    const failedIds = new Set(classified.failedJobs.map((i) => i.id));
    const nowIso = new Date().toISOString();
    let requeued = 0;
    const nextItems = queue.items.map((item) => {
      if (!failedIds.has(item.id) || item.aiProcessed) return item;
      requeued += 1;
      return {
        ...item,
        aiAttempts: 0,
        processingStartedAt: null,
        nextRetryAt: null,
        lastError: null,
        updatedAt: nowIso,
        revisions: appendItemRevision(item, {
          at: nowIso,
          actor: 'editor',
          action: 'requeued',
          summary: 'إعادة جدولة المهمة المتعثرة للمعالجة الفورية مجدداً.',
        }),
      };
    });
    const logs = appendNewsLog(queue.logs, {
      level: 'info',
      stage: 'queue',
      message: `تمت إعادة جدولة ${requeued} مهام متعثرة إلى قائمة المعالجة الفورية.`,
    });
    await writeNewsQueue(env, { ...queue, items: nextItems, logs, updatedAt: nowIso }, vaultAuth);
    return json({
      ok: true,
      requeued,
      startedCount: requeued,
      processed: 0,
      errors: 0,
      errorMessages: [],
      message:
        requeued > 0
          ? `تمت إعادة ${requeued} مهمة فاشلة إلى قائمة الانتظار الفوري (جاهزة للمعالجة الآن دون حذف أو تكرار).`
          : 'لا توجد مهام فاشلة قابلة لإعادة الجدولة حالياً.',
    });
  }

  if (action === 'recover_stuck') {
    const queue = await readNewsQueue(env, vaultAuth);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let recovered = 0;
    const nextItems = queue.items.map((item) => {
      if (item.status !== 'pending_ai' || item.aiProcessed) return item;
      const procStartMs = item.processingStartedAt ? Date.parse(item.processingStartedAt) : NaN;
      const staleLease = Number.isFinite(procStartMs) && nowMs - procStartMs >= 3 * 60_000;
      const retryMs = item.nextRetryAt ? Date.parse(item.nextRetryAt) : NaN;
      const retryExpiredOrStuck = Number.isFinite(retryMs) && retryMs <= nowMs;
      const hasTransientError = Boolean(
        item.lastError && /aborted|timeout|مهلة|429|quota|502|503|504|fetch|network|انتظار/i.test(item.lastError)
      );
      if (staleLease || retryExpiredOrStuck || (hasTransientError && !item.nextRetryAt)) {
        recovered += 1;
        return {
          ...item,
          processingStartedAt: null,
          nextRetryAt: null,
          aiAttempts: item.aiAttempts >= 4 ? 3 : item.aiAttempts,
          updatedAt: nowIso,
          revisions: appendItemRevision(item, {
            at: nowIso,
            actor: 'editor',
            action: 'requeued',
            summary: 'استعادة مهمة عالقة بأمان لإعادة معالجتها دون حذف أو تكرار نشر.',
          }),
        };
      }
      return item;
    });
    const logs = appendNewsLog(queue.logs, {
      level: 'info',
      stage: 'queue',
      message: `تمت استعادة ${recovered} مهام عالقة لإعادة المعالجة بأمان (دون حذف أي عنصر أو إعادة معالجة المكتمل).`,
    });
    await writeNewsQueue(env, { ...queue, items: nextItems, logs, updatedAt: nowIso }, vaultAuth);
    return json({
      ok: true,
      recovered,
      startedCount: recovered,
      processed: 0,
      errors: 0,
      errorMessages: [],
      message:
        recovered > 0
          ? `تمت استعادة ${recovered} مهمة عالقة بأمان (لم تُحذف أي بيانات أو تُعد معالجة الأخبار المكتملة).`
          : 'لا توجد مهام عالقة تتطلب استعادة حالياً.',
    });
  }

  if (action === 'run_process_ai' || action === 'run_retry_queue' || action === 'publish_ready') {
    const mode = action === 'run_process_ai' ? 'process_ai' : action === 'run_retry_queue' ? 'retry_queue' : 'publish_ready';
    const summary = await runNewsPipeline({
      env,
      trigger: mode,
      mode,
      forceRetryAll: mode === 'retry_queue',
      timeBudgetMs: 22_000,
      backfillLimit: 0,
      geminiCaller,
      authCtx: vaultAuth,
    });
    return json(summary);
  }

  return json({ ok: false, error: 'إجراء قائمة غير معروف.' }, 400);
}

export async function handleNewsHealthRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  const [config, publishedItems, queue, archiveRestore, schedulers, aiCfg, lockStatus] = await Promise.all([
    readNewsConfig(env),
    readPublishedNewsItems(env),
    readNewsQueue(env, vaultAuth),
    readArchiveRestoreState(env, vaultAuth),
    readNewsSchedulerState(env, vaultAuth),
    getPublicNewsAiConfig(env, vaultAuth).catch(() => null),
    readPersistentNewsLockStatus(env).catch(() => null),
  ]);
  const lock = lockStatus?.lock ?? null;
  const queues = classifyNewsQueues(queue.items);
  const nowMs = Date.now();
  const activeSources = config.sources.filter((s) => s.enabled && !s.excluded);
  const okSources = activeSources.filter((s) => s.lastStatus === 'ok').length;
  const errorSources = activeSources.filter((s) => s.lastStatus === 'error').length;
  const cooldownSources = activeSources.filter(
    (s) => s.cooldownUntil && Date.parse(s.cooldownUntil) > nowMs
  ).length;
  const missingImages = publishedItems.filter((i) => !i.imageUrl || !i.imageUrl.trim()).length;

  return json({
    ok: true,
    checkedAt: new Date(nowMs).toISOString(),
    engine: {
      enabled: config.engineEnabled,
      autoPublishEnabled: config.autoPublish.enabled,
      serverSchedulerEnabled: Boolean(config.autoPublish.serverSchedulerEnabled),
      intervalMinutes: config.autoPublish.intervalMinutes,
      locked: Boolean(isNewsPipelineLocked() || lockStatus?.locked),
      lockBackend: 'durable_object',
      lockTransport: lockStatus?.transport ?? 'unconfigured',
      lockUnavailable: Boolean(lockStatus?.unavailable),
      lockError: lockStatus?.error ?? null,
      lock,
      lastRunAt: config.lastRunAt,
    },
    sources: {
      total: config.sources.length,
      active: activeSources.length,
      ok: okSources,
      error: errorSources,
      cooldown: cooldownSources,
    },
    gemini: {
      enabled: Boolean(aiCfg?.enabled),
      hasKey: Boolean(aiCfg?.hasKey),
      storageBackend: aiCfg?.storageBackend ?? 'server_memory',
      lastTestStatus: aiCfg?.lastTestStatus ?? 'untested',
      lastTestError: aiCfg?.lastTestError ?? null,
      activeKeys: (aiCfg?.keys ?? []).filter((k) => k.enabled && k.status === 'active').length,
      invalidKeys: (aiCfg?.keys ?? []).filter((k) => k.status === 'invalid').length,
      cooldownKeys: (aiCfg?.keys ?? []).filter((k) => k.cooldownUntil && Date.parse(k.cooldownUntil) > nowMs).length,
    },
    queues: {
      pendingFresh: classifiedOrZero(queues.pendingFresh.length),
      retryQueue: queues.retryQueue.length,
      failedJobs: queues.failedJobs.length,
      publicationReady: queues.publicationReady.length,
      review: queue.items.filter((i) => i.status === 'review').length,
    },
    archiveRestore: { ...archiveRestore, remainingCount: missingImages },
    schedulers,
  });
}

function classifiedOrZero(n: number): number {
  return Number.isFinite(n) ? n : 0;
}

export async function handleNewsSchedulersRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  const vaultAuth = toVaultAuth(auth.session);

  if (request.method === 'GET') {
    const schedulers = await readNewsSchedulerState(env, vaultAuth);
    return json({ ok: true, schedulers });
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    let body: { taskId?: NewsSchedulerTaskId; enabled?: boolean; intervalMinutes?: number } = {};
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ ok: false, error: 'بيانات الجدولة غير صالحة.' }, 400);
    }
    const schedulers = await readNewsSchedulerState(env, vaultAuth);
    if (!body.taskId || !schedulers.tasks[body.taskId]) {
      return json({ ok: false, error: 'معرف المهمة غير معروف.' }, 400);
    }
    const target = schedulers.tasks[body.taskId];
    if (typeof body.enabled === 'boolean') target.enabled = body.enabled;
    if (typeof body.intervalMinutes === 'number' && body.intervalMinutes >= 5 && body.intervalMinutes <= 360) {
      target.intervalMinutes = Math.round(body.intervalMinutes);
    }
    const saved = await writeNewsSchedulerState(env, schedulers, vaultAuth);
    return json({ ok: true, schedulers: saved });
  }

  return json({ ok: false, error: 'Method not allowed' }, 405);
}

/**
 * Founder-only handoff of a Newsroom item into the magazine's existing regular
 * drafts (`public.articles` + `public.article_blocks`) with ZERO schema changes.
 */
export async function handleNewsItemHandoffRequest(
  request: Request,
  env: NewsRuntimeEnv,
  itemId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'POST') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = toVaultAuth(auth.session);

  const [published, queue] = await Promise.all([
    readPublishedNewsItems(env),
    readNewsQueue(env, vaultAuth),
  ]);

  const pubIdx = published.findIndex((i) => i.id === itemId);
  const qIdx = queue.items.findIndex((i) => i.id === itemId);
  const item = pubIdx >= 0 ? published[pubIdx] : qIdx >= 0 ? queue.items[qIdx] : null;
  if (!item) {
    return json({ ok: false, error: 'الخبر المطلوب غير موجود.' }, 404);
  }

  const bundle = buildArticlePayloadFromNewsItem({
    item,
    createdBy: auth.session.userId,
  });

  const persistRes = await persistRegularDraftToSupabase(env, bundle, vaultAuth);
  if (!persistRes.ok || !persistRes.articleId) {
    return json(
      {
        ok: false,
        retryable: persistRes.retryable,
        error: persistRes.error || 'تعذّر نقل الخبر إلى المسودات الاعتيادية.',
      },
      200
    );
  }

  const nowIso = new Date().toISOString();
  const updated = {
    ...item,
    linkedArticleId: persistRes.articleId,
    linkedArticleSlug: persistRes.slug || item.linkedArticleSlug || null,
    updatedAt: nowIso,
    revisions: appendItemRevision(item, {
      at: nowIso,
      actor: 'editor',
      action: 'edited',
      summary: `نُقل إلى المسودات الاعتيادية للمجلة (${persistRes.articleId}).`,
    }),
  };

  if (pubIdx >= 0) {
    published[pubIdx] = updated;
    await writePublishedNewsItems(env, published, vaultAuth);
  }
  if (qIdx >= 0) {
    queue.items[qIdx] = updated;
    queue.logs = appendNewsLog(queue.logs, {
      level: 'info',
      stage: 'publish',
      sourceName: updated.sourceName,
      message: `تم نقل الخبر إلى المسودات الاعتيادية: «${updated.title.slice(0, 50)}»`,
    });
    await writeNewsQueue(env, queue, vaultAuth);
  }

  return json({
    ok: true,
    item: updated,
    articleId: persistRes.articleId,
    slug: persistRes.slug,
  });
}

/**
 * Founder-only scanner identifying old, missing, damaged, or SVG-only covers
 * so editors can preview & safely restore baked Arabic covers with backup.
 */
export async function handleNewsCoversScanRequest(
  request: Request,
  env: NewsRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return json({ ok: false, error: auth.error }, auth.status);
  if (request.method !== 'GET') return json({ ok: false, error: 'Method not allowed' }, 405);
  const vaultAuth = toVaultAuth(auth.session);

  const [published, queue] = await Promise.all([
    readPublishedNewsItems(env),
    readNewsQueue(env, vaultAuth),
  ]);

  const seen = new Set<string>();
  const allItems = [...published, ...queue.items].filter((it) => {
    if (seen.has(it.id)) return false;
    seen.add(it.id);
    return it.status !== 'rejected';
  });

  const affected: Array<{
    id: string;
    title: string;
    category: NewsCategoryId;
    status: string;
    reason: string;
    coverUrl: string | null;
    previousCoverUrl: string | null;
    imageUrl: string | null;
    coverPrepared: boolean;
    coverRestoredAt: string | null;
  }> = [];

  for (const it of allItems) {
    const cover = String(it.coverUrl || '').trim();
    let reason: string | null = null;
    if (!cover) {
      reason = 'غلاف مفقود';
    } else if (/\.svg(\?|$)/i.test(cover) || /^\/api\/news\/[^/]+\/cover\.svg/i.test(cover) || /^data:image\/svg\+xml/i.test(cover)) {
      reason = 'غلاف SVG ديناميكي (قد يختفي النص العربي في بعض المتصفحات)';
    } else if (it.coverError) {
      reason = `خطأ في الغلاف: ${it.coverError}`;
    } else if (!/^https?:\/\//i.test(cover) && !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(cover)) {
      reason = 'صيغة غلاف غير مدعومة أو تالفة';
    }

    if (reason) {
      affected.push({
        id: it.id,
        title: it.title,
        category: it.category,
        status: it.status,
        reason,
        coverUrl: it.coverUrl ?? null,
        previousCoverUrl: it.previousCoverUrl ?? null,
        imageUrl: it.imageUrl ?? null,
        coverPrepared: Boolean(it.coverPrepared),
        coverRestoredAt: it.coverRestoredAt ?? null,
      });
    }
  }

  return json({
    ok: true,
    totalScanned: allItems.length,
    affectedCount: affected.length,
    items: affected,
  });
}
