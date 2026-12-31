/**
 * Autonomous ALMASAHA NEWSROOM — Strictly Decoupled Two-Phase Pipeline:
 *
 * CONCURRENCY GUARD:
 *   Server-side mutex (`pipelineLock`) with stale-lock safety timeout (5 min)
 *   ensures manual clicks, Express scheduler, and Cron never overlap.
 *
 * PHASE 1 (INGEST — NEVER blocked by Gemini):
 *   Fetch all active RSS sources in parallel (one failing source never stops others)
 *   + Optional real search fallback (GNews / NewsAPI when configured)
 *   -> Strict Iraq (Asia/Baghdad) original publish date/time verification
 *   -> Central deduplication (canonical URL + GUID hash + SHA-256 content fingerprint
 *      + Arabic token Jaccard similarity >= 0.70, merging into additionalSources[] + revisions[])
 *   -> Breaking detection + importance scoring (Iraq priority, source priority, corroboration, recency)
 *   -> Save all eligible items safely into `Gemini Processing Queue` (`status: 'pending_ai'`)
 *
 * PHASE 2 (GEMINI PROCESSING QUEUE — completely independent + Multi-Key Failover):
 *   Reads eligible `pending_ai` items ordered by breaking/Iraq priority & round-robin category balance
 *   -> Sends to Gemini via failover key chain (Primary -> Backup 2 -> Backup 3 -> Env)
 *   -> Records per-key health outcomes (invalid 401/403 vs quota/overload cooldown)
 *   -> Preserves ORIGINAL publishedAt/publishedAtIraq, applies dailyPublishCap & allowedAutoPublishCategories
 *   -> Records revisions[] log on every transition
 */

import {
  computeArabicSimilarity,
  computeNewsImportanceScore,
  detectBreakingNews,
  detectCategoryFromText,
  detectCountryFromText,
  detectIraqGovernorateFromText,
  detectSubcategoryFromText,
  evaluateIraqPublishTime,
  evaluateNewsCoverage,
  getCountryNameAr,
  getGovernorateNameAr,
  getIraqDateKey,
  getIraqNowInfo,
  isSourceMatchingCoverage,
  normalizeArabicText,
  normalizeCanonicalUrl,
  prioritizeNewsQueue,
  resolveCutoffMs,
  slugifyNewsTitle,
  type NewsAdditionalSource,
  type NewsItem,
  type NewsItemRevision,
  type NewsLastRunMetrics,
  type NewsRunHistoryEntry,
} from '../../../src/lib/newsTypes.ts';
import { sanitizeNewsTextAndExtractMedia } from '../../../src/lib/newsMediaSanitizer.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import { getCloudflareAiConfig, readAiRoutingPrefs, recordProviderOutcome } from '../ai/cloudflare.ts';
import { recordAiOperation } from '../ai/usageMonitor.ts';
import { enrichNewsItemFromSource } from './articleEnricher.ts';
import { prepareNewsItemCover } from './autoCover.ts';
import {
  applyFoundMediaToItem,
  findMissingMediaForNewsItem,
  runBatchedMediaBackfill,
  selectItemsForMediaBackfill,
} from './missingMediaFinder.ts';
import {
  NewsGeminiError,
  processNewsItemWithGemini,
  type NewsGeminiCaller,
} from './newsAIService.ts';
import { resolveCredentialChain } from '../ai/vault.ts';
import { maskApiKey } from '../ai/crypto.ts';
import {
  computeBackoffWithJitterMs,
  fetchRssSource,
  fetchSearchFallbackNews,
  validateSafeExternalUrl,
  type ParsedRssItem,
} from './rss.ts';
import {
  acquirePersistentNewsLock,
  appendNewsLog,
  getSearchProviderStatus,
  heartbeatPersistentNewsLock,
  readNewsConfig,
  readNewsCoverTemplates,
  readNewsQueue,
  readPublishedNewsItems,
  recordNewsKeyOutcome,
  releasePersistentNewsLock,
  resolveNewsGeminiCredentialChain,
  writeNewsConfig,
  writeNewsQueue,
  writePublishedNewsItems,
  type NewsRuntimeEnv,
} from './vault.ts';

async function sha256Hex(text: string, len = 16): Promise<string> {
  const bytes = new TextEncoder().encode((text || '').trim().toLowerCase());
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf))
    .slice(0, Math.ceil(len / 2))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, len);
}

// Read-only in-isolate telemetry mirror of an active Durable Object lock (NEVER used to acquire/skip runs)
export const MAX_AI_ATTEMPTS = 8;
export const STALE_LOCK_MS = 2 * 60_000;
let activePipelineLock: { startedAt: number; trigger: string; scope: 'ingest' | 'ai' | 'publish' | 'full'; owner: string; expiresAt: number } | null = null;

export function isNewsPipelineLocked(nowMs = Date.now()): boolean {
  if (!activePipelineLock) return false;
  if (nowMs >= activePipelineLock.expiresAt) {
    activePipelineLock = null;
    return false;
  }
  return true;
}

export function getActivePipelineLockMeta(): { owner: string; scope: 'ingest' | 'ai' | 'publish' | 'full'; expiresAt: string; backend: 'durable_object' } | null {
  if (!isNewsPipelineLocked()) return null;
  return activePipelineLock
    ? {
        owner: activePipelineLock.owner,
        scope: activePipelineLock.scope,
        expiresAt: new Date(activePipelineLock.expiresAt).toISOString(),
        backend: 'durable_object',
      }
    : null;
}

export function classifyNewsQueues(queueItems: NewsItem[], nowMs = Date.now()): {
  pendingFresh: NewsItem[];
  activelyProcessing: NewsItem[];
  stuckJobs: NewsItem[];
  retryQueue: NewsItem[];
  failedJobs: NewsItem[];
  publicationReady: NewsItem[];
  reviewOnly: NewsItem[];
  rejectedOld: NewsItem[];
} {
  const pendingFresh: NewsItem[] = [];
  const activelyProcessing: NewsItem[] = [];
  const stuckJobs: NewsItem[] = [];
  const retryQueue: NewsItem[] = [];
  const failedJobs: NewsItem[] = [];
  const publicationReady: NewsItem[] = [];
  const reviewOnly: NewsItem[] = [];
  const rejectedOld: NewsItem[] = [];

  for (const item of queueItems) {
    if (item.status === 'pending_ai') {
      const procStartMs = item.processingStartedAt ? Date.parse(item.processingStartedAt) : NaN;
      const isActivelyProcessing =
        !item.aiProcessed && Number.isFinite(procStartMs) && nowMs - procStartMs < 3 * 60_000;
      const isStaleLease =
        !item.aiProcessed && Number.isFinite(procStartMs) && nowMs - procStartMs >= 3 * 60_000;
      const aiFailedHard =
        item.aiAttempts >= MAX_AI_ATTEMPTS ||
        Boolean(item.lastError && !item.nextRetryAt && item.aiAttempts > 0 && !item.aiProcessed);
      if (isActivelyProcessing) {
        activelyProcessing.push(item);
      } else if (aiFailedHard) {
        failedJobs.push(item);
      } else if (isStaleLease) {
        stuckJobs.push(item);
      } else if (item.nextRetryAt || item.aiAttempts > 0) {
        retryQueue.push(item);
      } else {
        pendingFresh.push(item);
      }
    } else if (item.status === 'review') {
      const check = isItemCompleteForAutoPublish(item);
      const isReady =
        item.aiProcessed &&
        !item.isSensitive &&
        check.ok &&
        (!item.reviewReason ||
          /حد اليومي|بانتظار اعتماد المحرر|مسودة محفوظة/.test(item.reviewReason));
      if (isReady) {
        publicationReady.push(item);
      } else {
        reviewOnly.push(item);
      }
    } else if (item.status === 'archived') {
      const reason = item.reviewReason || '';
      if (/24|قديم|تاريخ|انتهت|تجاوز|fresh/i.test(reason)) {
        rejectedOld.push(item);
      }
    }
  }

  return {
    pendingFresh,
    activelyProcessing,
    stuckJobs,
    retryQueue,
    failedJobs,
    publicationReady,
    reviewOnly,
    rejectedOld,
  };
}

function setLocalLockMirror(trigger: string, scope: 'ingest' | 'ai' | 'publish' | 'full', owner: string, expiresAtIso: string, nowMs = Date.now()): void {
  const expMs = Date.parse(expiresAtIso);
  activePipelineLock = {
    startedAt: nowMs,
    trigger,
    scope,
    owner,
    expiresAt: Number.isFinite(expMs) ? expMs : nowMs + STALE_LOCK_MS,
  };
}

function releaseLocalLock(owner: string): void {
  if (activePipelineLock && activePipelineLock.owner === owner) {
    activePipelineLock = null;
  }
}

export function appendItemRevision(
  item: NewsItem,
  rev: Omit<NewsItemRevision, 'at'> & { at?: string }
): NewsItemRevision[] {
  const entry: NewsItemRevision = {
    at: rev.at || new Date().toISOString(),
    actor: rev.actor,
    action: rev.action,
    summary: rev.summary.slice(0, 220),
  };
  return [entry, ...(item.revisions ?? [])].slice(0, 30);
}

export interface PipelineRunSummary {
  ok: boolean;
  skippedLocked?: boolean;
  lockUnavailable?: boolean;
  lockBackend?: 'durable_object';
  lockOwner?: string;
  lockScope?: 'ingest' | 'ai' | 'publish' | 'full';
  lockConflictReason?: string | null;
  lockReleased?: boolean;
  lockHeartbeatCount?: number;
  recoveredStaleLock?: boolean;
  durationMs?: number;
  trigger: 'manual' | 'cron' | 'retry_queue' | 'process_ai' | 'ingest_only' | 'publish_ready';
  sourcesChecked: number;
  sourcesSucceeded?: number;
  sourcesFailed?: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  rejectedFuture: number;
  itemsFetched: number;
  filteredOut: number;
  duplicatesSkipped: number;
  queuedForAi: number;
  startedCount?: number;
  processed: number;
  geminiProcessed?: number;
  cloudflareProcessed?: number;
  geminiErrors?: number;
  cloudflareErrors?: number;
  recoveredStuck?: number;
  waitingForProvider?: number;
  coversPrepared: number;
  coverErrors: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  errors: number;
  errorMessages?: string[];
  fullTextFetched: number;
  fullTextFailed: number;
  videosFound: number;
  videosEmbeddable: number;
  imagesAndVideos: number;
  mediaFailed: number;
  backfillChecked: number;
  backfilledImages: number;
  backfilledVideos: number;
  backfillNoMatch: number;
  cutoffDisplay: string;
  iraqNowDisplay: string;
  searchFallbackStatus: string;
  message: string;
}

function isItemCompleteForAutoPublish(item: NewsItem): { ok: boolean; reason?: string } {
  if (!item.title || item.title.trim().length < 8) {
    return { ok: false, reason: 'عنوان الخبر قصير أو فارغ.' };
  }
  if (!item.summary || item.summary.trim().length < 15) {
    return { ok: false, reason: 'ملخص الخبر ناقص.' };
  }
  if (!item.body || item.body.trim().length < 30) {
    return { ok: false, reason: 'متن الخبر ناقص.' };
  }
  if (item.fullTextStatus === 'failed' && item.body.trim().length < 120) {
    return { ok: false, reason: 'تعذّر جلب النص الكامل للخبر من المصدر الأصلي.' };
  }
  if (!item.sourceName || !item.sourceUrl || !/^https?:\/\//i.test(item.sourceUrl)) {
    return { ok: false, reason: 'بيانات المصدر غير مكتملة.' };
  }
  if (!item.publishedAt || Number.isNaN(Date.parse(item.publishedAt))) {
    return { ok: false, reason: 'تاريخ النشر الأصلي غير صالح.' };
  }
  // Cover image is strictly optional: never block auto-publish when a cover is missing or failed.
  return { ok: true };
}

const DEDUP_TITLE_WINDOW_MS = 72 * 3_600_000;

function isProbableTitleAndContentDuplicate(
  existing: { title: string; originalTitle?: string; summary?: string; body?: string; publishedAt?: string | null },
  candTitle: string,
  candBody: string,
  candPublishedAtIso?: string | null
): boolean {
  const existingMs = existing.publishedAt ? Date.parse(existing.publishedAt) : NaN;
  const candMs = candPublishedAtIso ? Date.parse(candPublishedAtIso) : NaN;
  // Never treat news from distant days as duplicates solely by title wording
  if (Number.isFinite(existingMs) && Number.isFinite(candMs)) {
    if (Math.abs(existingMs - candMs) > DEDUP_TITLE_WINDOW_MS) return false;
  }

  const origSim = existing.originalTitle ? computeArabicSimilarity(existing.originalTitle, candTitle) : 0;
  const titleSim = computeArabicSimilarity(existing.title, candTitle);
  const maxTitleSim = Math.max(origSim, titleSim);
  if (maxTitleSim >= 0.9) return true;
  if (maxTitleSim < 0.78) return false;

  const existingSnippet = `${existing.summary || ''} ${(existing.body || '').slice(0, 320)}`.trim();
  const candSnippet = (candBody || '').slice(0, 320).trim();
  if (!existingSnippet || !candSnippet) return false;
  return computeArabicSimilarity(existingSnippet, candSnippet) >= 0.25;
}

function isDuplicateOfPublished(candidate: NewsItem, publishedItems: NewsItem[]): boolean {
  const candUrl = normalizeCanonicalUrl(candidate.sourceUrl || '');
  return publishedItems.some((p) => {
    if (p.id === candidate.id) return true;
    if (candUrl && p.sourceUrl && normalizeCanonicalUrl(p.sourceUrl) === candUrl) return true;
    if (candidate.sourceGuidHash && p.sourceGuidHash === candidate.sourceGuidHash) return true;
    if (candidate.contentFingerprint && p.contentFingerprint === candidate.contentFingerprint) return true;
    return isProbableTitleAndContentDuplicate(
      p,
      candidate.title,
      candidate.summary || candidate.body || '',
      candidate.publishedAt
    );
  });
}

export interface RssFetcherFn {
  (url: string, opts?: { maxItems?: number; timeoutMs?: number }): ReturnType<typeof fetchRssSource>;
}

function attachAdditionalSource(
  target: NewsItem,
  extra: NewsAdditionalSource,
  nowIso: string
): boolean {
  const existing = target.additionalSources ?? [];
  const normExtraUrl = normalizeCanonicalUrl(extra.url);
  if (normalizeCanonicalUrl(target.sourceUrl) === normExtraUrl) return false;
  if (existing.some((s) => normalizeCanonicalUrl(s.url) === normExtraUrl || s.name === extra.name)) {
    return false;
  }
  target.additionalSources = [...existing, extra].slice(0, 10);
  target.importanceScore = computeNewsImportanceScore({
    region: target.region,
    isBreaking: target.isBreaking,
    publishedAt: target.publishedAt,
    additionalSourcesCount: target.additionalSources.length,
    category: target.category,
  });
  target.revisions = appendItemRevision(target, {
    at: nowIso,
    actor: 'system',
    action: 'source_merged',
    summary: `دمج مصدر إضافي للحدث نفسه: ${extra.name}`,
  });
  target.updatedAt = nowIso;
  return true;
}

export async function runNewsPipeline(opts: {
  env: NewsRuntimeEnv;
  trigger: 'manual' | 'cron' | 'retry_queue' | 'process_ai' | 'ingest_only' | 'publish_ready';
  mode?: 'full' | 'ingest_only' | 'process_ai' | 'retry_queue' | 'publish_ready';
  geminiCaller?: NewsGeminiCaller;
  rssFetcher?: RssFetcherFn;
  authCtx?: VaultAuthContext;
  nowMs?: number;
  forceRetryAll?: boolean;
  maxRetriesPerModel?: number;
  baseBackoffMs?: number;
  bypassLockForTest?: boolean;
  enricherFn?: typeof enrichNewsItemFromSource;
  mediaFinderFn?: typeof findMissingMediaForNewsItem;
  backfillLimit?: number;
  timeBudgetMs?: number;
}): Promise<PipelineRunSummary> {
  const {
    env,
    trigger,
    mode = trigger === 'retry_queue' ? 'retry_queue' : 'full',
    geminiCaller,
    rssFetcher = fetchRssSource,
    authCtx,
    nowMs = Date.now(),
    forceRetryAll = false,
    maxRetriesPerModel,
    baseBackoffMs,
    bypassLockForTest = false,
    enricherFn = enrichNewsItemFromSource,
    mediaFinderFn = findMissingMediaForNewsItem,
    backfillLimit = 2,
    timeBudgetMs = 0,
  } = opts;

  const runStartedWallMs = Date.now();
  const getRemainingMs = (): number => {
    if (!timeBudgetMs || timeBudgetMs <= 0) return Number.POSITIVE_INFINITY;
    return Math.max(0, timeBudgetMs - (Date.now() - runStartedWallMs));
  };
  const hasTimeLeft = (reserveMs: number): boolean => {
    if (!timeBudgetMs || timeBudgetMs <= 0) return true;
    return getRemainingMs() > reserveMs;
  };

  const iraqNow = getIraqNowInfo(nowMs);
  const config = await readNewsConfig(env);
  const cutoffInfo = resolveCutoffMs(config.timeFilter, nowMs);

  // Fast preflight for background cron runs: never acquire the lock or crawl 100+ RSS feeds
  // if AI processing is enabled yet zero Gemini or Cloudflare Workers AI credentials exist.
  if (
    trigger === 'cron' &&
    config.ai.enabled &&
    (mode === 'full' || mode === 'process_ai' || mode === 'retry_queue')
  ) {
    const [preChain, preUnified] = await Promise.all([
      resolveNewsGeminiCredentialChain(env, authCtx, { nowMs, includeCooldown: true }).catch(() => null),
      resolveCredentialChain(env, authCtx, { taskKey: 'news' }).catch(() => null),
    ]);
    const hasPreGemini =
      (preChain?.keys?.length ?? 0) > 0 ||
      Boolean(preUnified?.chain?.some((c) => c.provider === 'gemini' && c.apiKey?.trim()));
    const preUnifiedCf = preUnified?.chain?.find((c) => c.provider === 'cloudflare' && c.apiKey?.trim());
    const preCfCfg = getCloudflareAiConfig({
      CLOUDFLARE_ACCOUNT_ID: preUnifiedCf?.cloudflareAccountId || env.CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_API_TOKEN: preUnifiedCf?.apiKey || env.CLOUDFLARE_API_TOKEN,
      AI: (env as { AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> } }).AI,
    });
    if (!hasPreGemini && !preCfCfg.configured) {
      return {
        ok: true,
        trigger,
        sourcesChecked: 0,
        discovered: 0,
        timeAccepted: 0,
        rejectedOld: 0,
        rejectedNoDate: 0,
        rejectedFuture: 0,
        itemsFetched: 0,
        filteredOut: 0,
        duplicatesSkipped: 0,
        queuedForAi: 0,
        processed: 0,
        coversPrepared: 0,
        coverErrors: 0,
        published: 0,
        sentToReview: 0,
        pendingAi: 0,
        errors: 0,
        fullTextFetched: 0,
        fullTextFailed: 0,
        videosFound: 0,
        videosEmbeddable: 0,
        imagesAndVideos: 0,
        mediaFailed: 0,
        backfillChecked: 0,
        backfilledImages: 0,
        backfilledVideos: 0,
        backfillNoMatch: 0,
        cutoffDisplay: cutoffInfo.cutoffDisplay,
        iraqNowDisplay: iraqNow.display,
        searchFallbackStatus: 'skipped_no_ai_provider',
        message:
          'تم تأجيل الدورة التلقائية مؤقتاً لعدم توفر مزوّد ذكاء اصطناعي (Gemini أو Cloudflare Workers AI) على الخادم.',
      };
    }
  }

  const lockScope: 'ingest' | 'ai' | 'publish' | 'full' =
    mode === 'ingest_only'
      ? 'ingest'
      : mode === 'publish_ready'
      ? 'publish'
      : mode === 'process_ai' || mode === 'retry_queue'
      ? 'ai'
      : 'full';

  // Sole authoritative distributed lock: Cloudflare Durable Object NEWS_LOCK.
  // No Supabase audit_logs lock, no KV lock, no local JS memory fallback.
  // Fails closed if NEWS_LOCK is missing or unreachable.
  const lockOwner = `run-${lockScope}-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  let lockToken: string | null = null;
  let lockAcquired = false;
  let lockRecovered = false;
  let lockExpired = false;
  let lockHeartbeatCount = 0;
  let lockReleased = false;
  let recoveredStaleLock = false;
  let phaseDurationMs = 0;

  if (!bypassLockForTest) {
    const persistLock = await acquirePersistentNewsLock(env, {
      owner: lockOwner,
      trigger,
      scope: lockScope,
      ttlMs: STALE_LOCK_MS,
      nowMs,
      authCtx,
    });

    if (persistLock.unavailable) {
      const elapsed = Date.now() - runStartedWallMs;
      console.error(
        JSON.stringify({
          event: 'news_pipeline_lock_unavailable',
          lockBackend: 'durable_object',
          transport: persistLock.transport,
          lockOwner,
          lockScope,
          lockAcquired: false,
          lockConflict: false,
          durationMs: elapsed,
          error: persistLock.error ?? 'NEWS_LOCK unreachable',
        })
      );
      return {
        ok: false,
        lockUnavailable: true,
        lockBackend: 'durable_object',
        lockOwner,
        lockScope,
        lockConflictReason: 'lock_unavailable',
        durationMs: elapsed,
        trigger,
        sourcesChecked: 0,
        discovered: 0,
        timeAccepted: 0,
        rejectedOld: 0,
        rejectedNoDate: 0,
        rejectedFuture: 0,
        itemsFetched: 0,
        filteredOut: 0,
        duplicatesSkipped: 0,
        queuedForAi: 0,
        processed: 0,
        coversPrepared: 0,
        coverErrors: 0,
        published: 0,
        sentToReview: 0,
        pendingAi: 0,
        errors: 1,
        errorMessages: [persistLock.error || 'تعذّر الاتصال بقفل Durable Object المركزي (NEWS_LOCK).'],
        fullTextFetched: 0,
        fullTextFailed: 0,
        videosFound: 0,
        videosEmbeddable: 0,
        imagesAndVideos: 0,
        mediaFailed: 0,
        backfillChecked: 0,
        backfilledImages: 0,
        backfilledVideos: 0,
        backfillNoMatch: 0,
        cutoffDisplay: cutoffInfo.cutoffDisplay,
        iraqNowDisplay: iraqNow.display,
        searchFallbackStatus: 'lock_unavailable',
        message: `تم إيقاف التشغيل بأمان لتعذّر الوصول إلى القفل المركزي (Cloudflare Durable Object: NEWS_LOCK). ${persistLock.error || ''}`.trim(),
      };
    }

    if (!persistLock.acquired || !persistLock.token) {
      const elapsed = Date.now() - runStartedWallMs;
      const holderOwner = persistLock.lock?.owner ?? 'unknown';
      const holderScope = persistLock.lock?.scope ?? 'unknown';
      const holderExp = persistLock.lock?.expiresAt ?? 'unknown';
      const reason = `active_lock_held_by_${holderScope}_${holderOwner}`;
      console.warn(
        JSON.stringify({
          event: 'news_pipeline_skipped_locked',
          lockBackend: 'durable_object',
          transport: persistLock.transport,
          lockOwner,
          lockScope,
          lockAcquired: false,
          lockConflict: true,
          skippedLockedReason: reason,
          holderOwner,
          holderScope,
          holderExpiresAt: holderExp,
          durationMs: elapsed,
        })
      );
      return {
        ok: true,
        skippedLocked: true,
        lockBackend: 'durable_object',
        lockOwner,
        lockScope,
        lockConflictReason: reason,
        durationMs: elapsed,
        trigger,
        sourcesChecked: 0,
        discovered: 0,
        timeAccepted: 0,
        rejectedOld: 0,
        rejectedNoDate: 0,
        rejectedFuture: 0,
        itemsFetched: 0,
        filteredOut: 0,
        duplicatesSkipped: 0,
        queuedForAi: 0,
        processed: 0,
        coversPrepared: 0,
        coverErrors: 0,
        published: 0,
        sentToReview: 0,
        pendingAi: 0,
        errors: 0,
        fullTextFetched: 0,
        fullTextFailed: 0,
        videosFound: 0,
        videosEmbeddable: 0,
        imagesAndVideos: 0,
        mediaFailed: 0,
        backfillChecked: 0,
        backfilledImages: 0,
        backfilledVideos: 0,
        backfillNoMatch: 0,
        cutoffDisplay: cutoffInfo.cutoffDisplay,
        iraqNowDisplay: iraqNow.display,
        searchFallbackStatus: 'locked',
        message: `تم تخطي التشغيل لأن القفل المركزي (NEWS_LOCK) مملوك حالياً للمرحلة (${holderScope}) حتى ${holderExp}.`,
      };
    }

    lockToken = persistLock.token;
    lockAcquired = true;
    lockRecovered = persistLock.recoveredStale;
    recoveredStaleLock = persistLock.recoveredStale;
    setLocalLockMirror(
      trigger,
      lockScope,
      lockOwner,
      persistLock.lock?.expiresAt ?? new Date(nowMs + STALE_LOCK_MS).toISOString(),
      nowMs
    );
  }

  let cycleStats: Record<string, unknown> | null = null;
  try {
    const queue = await readNewsQueue(env, authCtx);
    let logs = queue.logs;
    if (recoveredStaleLock) {
      logs = appendNewsLog(logs, {
        level: 'warning',
        stage: 'health',
        message: 'تم رصد قفل قديم منتهي الصلاحية من دورة متوقفة سابقة وتم استئناف التشغيل تلقائياً.',
        autoAction: 'تحرير القفل القديم واستئناف المحرك',
      });
    }

    if (!config.engineEnabled && trigger === 'cron') {
      logs = appendNewsLog(logs, {
        level: 'info',
        stage: 'cron',
        message: 'تم تخطي التشغيل لأن محرك غرفة الأخبار متوقف حالياً من الإعدادات.',
      });
      await writeNewsQueue(env, { ...queue, logs }, authCtx);
      return {
        ok: true,
        trigger,
        sourcesChecked: 0,
        discovered: 0,
        timeAccepted: 0,
        rejectedOld: 0,
        rejectedNoDate: 0,
        rejectedFuture: 0,
        itemsFetched: 0,
        filteredOut: 0,
        duplicatesSkipped: 0,
        queuedForAi: 0,
        processed: 0,
        coversPrepared: 0,
        coverErrors: 0,
        published: 0,
        sentToReview: 0,
        pendingAi: queue.items.filter((i) => i.status === 'pending_ai').length,
        errors: 0,
        fullTextFetched: 0,
        fullTextFailed: 0,
        videosFound: 0,
        videosEmbeddable: 0,
        imagesAndVideos: 0,
        mediaFailed: 0,
        backfillChecked: 0,
        backfilledImages: 0,
        backfilledVideos: 0,
        backfillNoMatch: 0,
        cutoffDisplay: cutoffInfo.cutoffDisplay,
        iraqNowDisplay: iraqNow.display,
        searchFallbackStatus: 'skipped',
        message: 'محرك الأخبار متوقف حالياً.',
      };
    }

    let publishedItems = await readPublishedNewsItems(env);
    let queueItems = [...queue.items];

    let sourcesChecked = 0;
    let sourcesSucceeded = 0;
    let sourcesFailed = 0;
    let discovered = 0;
    let timeAccepted = 0;
    let rejectedOld = 0;
    let rejectedNoDate = 0;
    let rejectedFuture = 0;
    let filteredOut = 0;
    let duplicatesSkipped = 0;
    let queuedForAi = 0;
    let startedCount = 0;
    let processed = 0;
    let geminiProcessed = 0;
    let cloudflareProcessed = 0;
    let geminiErrors = 0;
    let cloudflareErrors = 0;
    let recoveredStuck = 0;
    let coversPrepared = 0;
    let coverErrors = 0;
    let published = 0;
    let sentToReview = 0;
    let errors = 0;
    const processingDurationsMs: number[] = [];
    const publishDurationsMs: number[] = [];
    let fullTextFetched = 0;
    let fullTextFailed = 0;
    let videosFound = 0;
    let videosEmbeddable = 0;
    let imagesAndVideos = 0;
    let mediaFailed = 0;
    let backfillChecked = 0;
    let backfilledImages = 0;
    let backfilledVideos = 0;
    let backfillNoMatch = 0;
    let searchFallbackStatus = 'unconfigured';
    let diagCfConfigured = false;
    let diagGeminiTotal = 0;
    let diagGeminiHealthy = 0;
    let diagGeminiCooling = 0;
    const errorMessages: string[] = [];
    const pushErr = (msg: string) => {
      if (errorMessages.length < 6) errorMessages.push(msg.slice(0, 160));
    };

    // Track daily published count using original publishedAt ONLY (never fetchedAt)
    const todayDateKey = iraqNow.dateKey;
    let publishedTodayCount = publishedItems.filter(
      (i) => i.publishedAt && getIraqDateKey(i.publishedAt) === todayDateKey
    ).length;
    const dailyCap =
      typeof config.autoPublish.dailyPublishCap === 'number' && config.autoPublish.dailyPublishCap > 0
        ? config.autoPublish.dailyPublishCap
        : 0; // 0 = بلا سقف يومي مصطنع

    // Index existing items for central deduplication
    const allKnownItems = (): NewsItem[] => [...publishedItems, ...queueItems];
    const urlIndex = new Map<string, NewsItem>();
    const guidIndex = new Map<string, NewsItem>();
    const fpIndex = new Map<string, NewsItem>();
    for (const existing of allKnownItems()) {
      if (existing.sourceUrl) urlIndex.set(normalizeCanonicalUrl(existing.sourceUrl), existing);
      if (existing.sourceGuidHash) guidIndex.set(existing.sourceGuidHash, existing);
      if (existing.contentFingerprint) fpIndex.set(existing.contentFingerprint, existing);
    }

    const nowIso = new Date(nowMs).toISOString();

    /* ==========================================================================
     * PHASE 1: INDEPENDENT INGESTION (RSS + Atom + Optional Search Fallback)
     * Never depends on Gemini availability! Respects per-source cooldown/backoff.
     * ========================================================================== */
    if (mode === 'full' || mode === 'ingest_only') {
      const coverageMatchingSources = config.sources.filter((s) => isSourceMatchingCoverage(config, s));
      const skippedCoverageCount = Math.max(0, config.sources.filter((s) => s.enabled && !s.excluded).length - coverageMatchingSources.length);
      let skippedCooldownCount = 0;
      const activeSources = coverageMatchingSources
        .filter((s) => {
          if (trigger === 'manual') return true;
          if (!s.cooldownUntil) return true;
          const untilMs = Date.parse(s.cooldownUntil);
          if (!Number.isFinite(untilMs) || untilMs <= nowMs) {
            s.cooldownUntil = null;
            s.lastAutoAction = 'انتهت فترة التهدئة وأُعيد تفعيل المصدر تلقائياً';
            return true;
          }
          skippedCooldownCount += 1;
          return false;
        })
        .sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2));

      if (skippedCoverageCount > 0 || skippedCooldownCount > 0) {
        logs = appendNewsLog(logs, {
          level: 'info',
          stage: 'rss',
          message: `اختيار المصادر: ستُفحص ${activeSources.length} من أصل ${config.sources.length} مصدر (خارج نطاق التغطية: ${skippedCoverageCount} · في فترة تهدئة: ${skippedCooldownCount}).`,
        });
      }

      const fetchResults = await Promise.allSettled(
        activeSources.map(async (source) => {
          const res = await rssFetcher(source.url, { maxItems: 25, timeoutMs: 11_000 });
          return { source, res };
        })
      );

      interface CandidateRaw {
        sourceId: string;
        sourceName: string;
        sourceCountryCode: string;
        sourceRegion: 'iraq' | 'arab' | 'global';
        sourcePriority: number;
        sourceCategories: NewsItem['category'][];
        item: ParsedRssItem;
        onAccepted?: () => void;
      }

      const candidates: CandidateRaw[] = [];

      for (const settled of fetchResults) {
        if (settled.status === 'rejected') {
          errors += 1;
          logs = appendNewsLog(logs, {
            level: 'error',
            stage: 'rss',
            message: `خطأ غير متوقع أثناء جلب أحد المصادر: ${String(settled.reason).slice(0, 140)}`,
            autoAction: 'تجاهل المصدر المتعثر ومتابعة بقية المصادر',
          });
          continue;
        }

        const { source, res } = settled.value;
        sourcesChecked += 1;
        source.lastFetchedAt = nowIso;
        source.lastLatencyMs = res.latencyMs;

        if (!res.ok) {
          source.lastStatus = 'error';
          source.lastError = res.error;
          source.lastAcceptedCount = 0;
          source.consecutiveFailures = (source.consecutiveFailures ?? 0) + 1;
          sourcesFailed += 1;
          let autoAction = 'سيُعاد فحص المصدر في الدورة القادمة';
          if (source.consecutiveFailures >= 3) {
            const expMin = Math.min(180, 15 * Math.pow(2, Math.min(3, source.consecutiveFailures - 3)));
            const jitterMin = Math.floor(Math.random() * 8);
            source.cooldownUntil = new Date(nowMs + (expMin + jitterMin) * 60_000).toISOString();
            autoAction = `تعليق مؤقت للمصدر ${expMin + jitterMin} دقيقة بعد ${source.consecutiveFailures} إخفاقات متتالية ثم إعادة المحاولة تلقائياً`;
          }
          source.lastAutoAction = autoAction;
          errors += 1;
          pushErr(`${source.name}: ${res.error || 'تعذّر الاتصال'}`);
          logs = appendNewsLog(logs, {
            level: 'error',
            stage: 'rss',
            sourceName: source.name,
            httpStatus: res.httpStatus,
            message: res.error || 'تعذّر الاتصال بمصدر RSS.',
            autoAction,
          });
          continue;
        }

        sourcesSucceeded += 1;
        source.lastStatus = 'ok';
        source.lastSuccessAt = nowIso;
        source.lastError = null;
        source.consecutiveFailures = 0;
        source.cooldownUntil = null;
        source.lastAutoAction = null;
        source.lastItemCount = res.items.length;
        source.lastAcceptedCount = 0;
        discovered += res.items.length;

        for (const rawItem of res.items) {
          candidates.push({
            sourceId: source.id,
            sourceName: rawItem.sourceNameOverride || source.name,
            sourceCountryCode: source.countryCode,
            sourceRegion: source.region,
            sourcePriority: source.priority ?? 2,
            sourceCategories: source.categories,
            item: rawItem,
            onAccepted: () => {
              source.lastAcceptedCount = (source.lastAcceptedCount ?? 0) + 1;
            },
          });
        }
      }

      // Optional real search provider fallback
      const searchStatus = getSearchProviderStatus(env, config);
      if (!searchStatus.configured) {
        searchFallbackStatus = 'unconfigured';
        config.searchProvider = {
          ...config.searchProvider,
          configured: false,
          lastStatus: 'unconfigured',
          lastError: searchStatus.lastError,
        };
      } else if (searchStatus.enabled) {
        const sRes = await fetchSearchFallbackNews({
          config: searchStatus,
          gnewsApiKey: env.GNEWS_API_KEY,
          newsApiKey: env.NEWS_API_KEY,
          fromIso: cutoffInfo.cutoffIso,
          maxItems: 10,
        });
        config.searchProvider = {
          ...config.searchProvider,
          provider: sRes.provider,
          configured: sRes.configured,
          lastCheckedAt: nowIso,
          lastStatus: sRes.ok ? 'ok' : 'error',
          lastError: sRes.error,
          lastItemCount: sRes.items.length,
        };
        searchFallbackStatus = sRes.ok ? `ok (${sRes.provider}: ${sRes.items.length})` : `error (${sRes.provider})`;
        if (sRes.ok) {
          discovered += sRes.items.length;
          for (const rawItem of sRes.items) {
            candidates.push({
              sourceId: `search-${sRes.provider}`,
              sourceName: rawItem.sourceNameOverride || sRes.provider.toUpperCase(),
              sourceCountryCode: 'GLOBAL',
              sourceRegion: 'global',
              sourcePriority: 2,
              sourceCategories: ['culture', 'science', 'technology', 'sports', 'economy', 'society'],
              item: rawItem,
            });
          }
        } else if (sRes.error) {
          logs = appendNewsLog(logs, {
            level: 'warning',
            stage: 'search',
            message: sRes.error,
          });
        }
      } else {
        searchFallbackStatus = 'disabled';
      }

      // Validate time, deduplicate, score, filter coverage, and enqueue eligible items
      const rssVideoCandidatesByUrl = new Map<string, string[]>();
      const newlyQueuedItems: NewsItem[] = [];
      for (const cand of candidates) {
        const rawItem = cand.item;

        const timeDecision = evaluateIraqPublishTime(rawItem.pubDate, config.timeFilter, nowMs);
        if (!timeDecision.accepted || !timeDecision.publishedAtIso) {
          if (timeDecision.reasonCode === 'missing_date' || timeDecision.reasonCode === 'invalid_date') {
            rejectedNoDate += 1;
          } else if (timeDecision.reasonCode === 'future_date') {
            rejectedFuture += 1;
          } else {
            rejectedOld += 1;
          }
          continue;
        }

        timeAccepted += 1;

        const canonicalUrl = normalizeCanonicalUrl(rawItem.link);
        const guidHash = await sha256Hex(rawItem.guid || canonicalUrl || rawItem.title, 16);
        const normTitle = normalizeArabicText(rawItem.title);
        const fpInput = `${normTitle}|${normalizeArabicText(rawItem.description || rawItem.content).slice(0, 180)}`;
        const contentFingerprint = await sha256Hex(fpInput, 16);

        const dupTarget =
          urlIndex.get(canonicalUrl) ||
          guidIndex.get(guidHash) ||
          fpIndex.get(contentFingerprint) ||
          allKnownItems().find((t) =>
            isProbableTitleAndContentDuplicate(
              t,
              rawItem.title,
              rawItem.description || rawItem.content || '',
              timeDecision.publishedAtIso
            )
          );

        if (dupTarget) {
          duplicatesSkipped += 1;
          attachAdditionalSource(
            dupTarget,
            {
              name: cand.sourceName,
              url: rawItem.link,
              publishedAt: timeDecision.publishedAtIso,
            },
            nowIso
          );
          continue;
        }

        const combinedText = `${rawItem.title} ${rawItem.description} ${rawItem.content}`;
        const detectedGov = detectIraqGovernorateFromText(combinedText);
        const detectedCountry =
          detectCountryFromText(combinedText, cand.sourceCountryCode) ?? {
            code: cand.sourceCountryCode || 'GLOBAL',
            nameAr: getCountryNameAr(cand.sourceCountryCode || 'GLOBAL'),
            region: cand.sourceRegion || 'global',
          };
        const detectedCategory = detectCategoryFromText(combinedText, cand.sourceCategories);
        const detectedSubcategory = detectSubcategoryFromText(detectedCategory, combinedText);
        const isBreaking = detectBreakingNews(rawItem.title, rawItem.description);

        const preCov = evaluateNewsCoverage(config, {
          countryCode: detectedCountry.code,
          region: detectedCountry.region,
          governorateId: detectedGov?.id ?? null,
          category: detectedCategory,
        });

        if (preCov.decision === 'reject') {
          filteredOut += 1;
          continue;
        }

        cand.onAccepted?.();

        const region = detectedCountry.region;
        const importanceScore = computeNewsImportanceScore(
          {
            region,
            isBreaking,
            publishedAt: timeDecision.publishedAtIso,
            additionalSourcesCount: 0,
            sourcePriority: cand.sourcePriority,
            category: detectedCategory,
          },
          nowMs
        );

        const id = `news-${nowMs.toString(36)}-${guidHash.slice(0, 8)}`;
        const slug = slugifyNewsTitle(rawItem.title, guidHash.slice(0, 6));
        const cleanSummaryRes = sanitizeNewsTextAndExtractMedia(rawItem.description.slice(0, 500) || rawItem.title);
        const cleanBodyRes = sanitizeNewsTextAndExtractMedia(rawItem.content || rawItem.description || rawItem.title);
        const resolvedImg =
          rawItem.imageUrl ||
          cleanBodyRes.extractedImages[0]?.url ||
          cleanSummaryRes.extractedImages[0]?.url ||
          null;
        const newItem: NewsItem = {
          id,
          slug,
          title: rawItem.title,
          summary: cleanSummaryRes.cleanText.slice(0, 320) || rawItem.title,
          body: cleanBodyRes.cleanText || cleanSummaryRes.cleanText || rawItem.title,
          category: detectedCategory,
          subcategory: detectedSubcategory,
          countryCode: detectedCountry?.code ?? null,
          countryNameAr: getCountryNameAr(detectedCountry?.code ?? null),
          region,
          governorateId: detectedGov?.id ?? null,
          governorateNameAr: detectedGov?.nameAr ?? null,
          keywords: [],
          sourceName: cand.sourceName,
          sourceUrl: rawItem.link,
          sourceGuidHash: guidHash,
          contentFingerprint,
          sourceId: cand.sourceId,
          originalTitle: rawItem.title,
          additionalSources: [],
          factAttributions: [],
          imageUrl: resolvedImg,
          imageAlt: rawItem.title,
          imageSourceName: resolvedImg ? cand.sourceName : null,
          imageIsIllustrative: false,
          isBreaking,
          importanceScore,
          status: 'pending_ai',
          reviewReason: null,
          isSensitive: config.coverage.sensitiveCategories.includes(detectedCategory),
          aiProcessed: false,
          aiModel: null,
          aiAttempts: 0,
          lastError: null,
          lastHttpStatus: null,
          nextRetryAt: null,
          publishedAt: timeDecision.publishedAtIso,
          publishedAtIraq: timeDecision.publishedAtIraq,
          sourceUpdatedAt: rawItem.updatedAt,
          fetchedAt: nowIso,
          updatedAt: nowIso,
          revisions: [
            {
              at: nowIso,
              actor: 'system',
              action: 'ingested',
              summary: `تم جلب الخبر من ${cand.sourceName} والتحقق من تاريخ النشر.`,
            },
          ],
        };

        queueItems.unshift(newItem);
        urlIndex.set(canonicalUrl, newItem);
        guidIndex.set(guidHash, newItem);
        fpIndex.set(contentFingerprint, newItem);
        rssVideoCandidatesByUrl.set(canonicalUrl, rawItem.videoCandidates ?? []);
        newlyQueuedItems.push(newItem);
        queuedForAi += 1;
      }

      // Enrich newly queued items with full structured text, gallery images & verified article-linked videos.
      // Strictly bounded per run so ALL accepted items remain saved in pending_ai without triggering Worker timeout.
      const ENRICH_BATCH_SIZE = 4;
      const MAX_ENRICH_ITEMS_PER_RUN = timeBudgetMs > 0 ? 8 : 16;
      const enrichCandidates = newlyQueuedItems.slice(0, MAX_ENRICH_ITEMS_PER_RUN);
      if (newlyQueuedItems.length > enrichCandidates.length) {
        logs = appendNewsLog(logs, {
          level: 'info',
          stage: 'full_text',
          message: `تم حصر إثراء النصوص الكاملة في هذه الدورة بـ ${enrichCandidates.length} خبراً لحماية المهلة الزمنية، وبقيت ${newlyQueuedItems.length - enrichCandidates.length} خبراً محفوظة بأمان في pending_ai (بمقتطف RSS) للمعالجة التدريجية.`,
        });
      }
      for (let i = 0; i < enrichCandidates.length; i += ENRICH_BATCH_SIZE) {
        if (!hasTimeLeft(12_000)) {
          logs = appendNewsLog(logs, {
            level: 'warning',
            stage: 'full_text',
            message: `توقف إثراء النصوص الكاملة مؤقتاً لحماية المهلة الزمنية (${newlyQueuedItems.length - i} خبر محفوظة في pending_ai وستُعالج تدريجياً).`,
          });
          break;
        }
        const batchTimeoutMs =
          timeBudgetMs > 0
            ? Math.max(2_000, Math.min(6_000, getRemainingMs() - 10_000))
            : 6_000;
        const batch = enrichCandidates.slice(i, i + ENRICH_BATCH_SIZE);
        await Promise.allSettled(
          batch.map(async (item) => {
            const rssVideoCandidates =
              rssVideoCandidatesByUrl.get(normalizeCanonicalUrl(item.sourceUrl)) ?? [];
            try {
              const enriched = await enricherFn(item, {
                rssVideoCandidates,
                timeoutMs: batchTimeoutMs,
              });

              item.body = enriched.body || item.body;
              item.fullTextStatus = enriched.fullTextStatus;
              item.fullTextSource = enriched.fullTextSource;
              item.fullTextLength = enriched.fullTextLength;
              item.fullTextNote = enriched.fullTextNote;
              item.sourceUpdatedAt = enriched.sourceUpdatedAt || item.sourceUpdatedAt;
              item.mediaExtractionError = enriched.mediaExtractionError;

              // Preserve BOTH image AND video when both exist — never replace one with the other
              if (enriched.primaryImageUrl) {
                item.imageUrl = enriched.primaryImageUrl;
                item.imageSourceName = item.imageSourceName || item.sourceName;
              }
              if (enriched.galleryImages.length > 0) {
                item.galleryImages = enriched.galleryImages;
              }
              if (enriched.video) {
                item.video = enriched.video;
                videosFound += 1;
                if (enriched.video.embeddable) videosEmbeddable += 1;
                if (item.imageUrl) imagesAndVideos += 1;
                item.revisions = appendItemRevision(item, {
                  actor: 'system',
                  action: 'media_extracted',
                  summary: enriched.video.embeddable
                    ? `استخراج فيديو قابل للتشغيل (${enriched.video.provider})${enriched.galleryImages.length > 0 ? ` ومعرض صور (${enriched.galleryImages.length})` : ''}.`
                    : `رُصد فيديو خارجي غير قابل للتضمين (${enriched.video.provider}) — أُضيف رابط مشاهدة مباشر.`,
                });
                logs = appendNewsLog(logs, {
                  level: enriched.video.embeddable ? 'info' : 'warning',
                  stage: 'video',
                  sourceName: item.sourceName,
                  message: enriched.video.embeddable
                    ? `تم التحقق من فيديو الخبر «${item.title.slice(0, 42)}» (${enriched.video.provider}).`
                    : `فيديو «${item.title.slice(0, 42)}» غير قابل للتضمين: ${enriched.video.nonEmbeddableReason || 'قيود المصدر'}.`,
                });
              }

              if (enriched.fullTextStatus === 'full') {
                fullTextFetched += 1;
                item.revisions = appendItemRevision(item, {
                  actor: 'system',
                  action: 'full_text_fetched',
                  summary: `جلب النص الكامل (${enriched.fullTextLength} حرفاً) مع الحفاظ على الفقرات والعناوين الفرعية.`,
                });
              } else if (
                enriched.fullTextStatus === 'failed' ||
                enriched.fullTextStatus === 'restricted_copyright'
              ) {
                fullTextFailed += 1;
                logs = appendNewsLog(logs, {
                  level: 'warning',
                  stage: 'full_text',
                  sourceName: item.sourceName,
                  message: `«${item.title.slice(0, 42)}»: ${enriched.fullTextNote || 'لم يكتمل النص الكامل.'}`,
                });
              }

              if (enriched.mediaExtractionError) {
                mediaFailed += 1;
                logs = appendNewsLog(logs, {
                  level: 'warning',
                  stage: 'video',
                  sourceName: item.sourceName,
                  message: `«${item.title.slice(0, 42)}»: ${enriched.mediaExtractionError}`,
                });
              }

              // Remote media fallback is executed once in Phase 2.5 (prepareNewsItemCover)
              // to avoid duplicate slow external requests and Cloudflare timeouts.
            } catch (err) {
              mediaFailed += 1;
              fullTextFailed += 1;
              const msg = err instanceof Error ? err.message : 'خطأ غير متوقع أثناء استخراج النص الكامل والوسائط.';
              item.mediaExtractionError = msg;
              logs = appendNewsLog(logs, {
                level: 'warning',
                stage: 'full_text',
                sourceName: item.sourceName,
                message: `«${item.title.slice(0, 42)}»: ${msg}`,
              });
            }
          })
        );
      }

      logs = appendNewsLog(logs, {
        level: 'info',
        stage: 'time',
        message: `المرحلة 1 (الجلب والتحقق): مكتشف ${discovered} · مقبول زمنياً ${timeAccepted} · مرفوض قديم ${rejectedOld} · مرفوض بلا تاريخ ${rejectedNoDate} · مكرر مدموج ${duplicatesSkipped} · أضيف لقائمة Gemini ${queuedForAi} · نصوص كاملة ${fullTextFetched} · فيديوهات ${videosFound}.`,
      });

      // Incremental checkpoint: persist newly discovered/accepted items BEFORE slow Phase 2 AI
      // so a Worker/Pages timeout in Phase 2 can never wipe out Phase 1 progress.
      if (sourcesSucceeded > 0 || queuedForAi > 0) {
        config.lastRunAt = nowIso;
      }
      await writeNewsConfig(env, config, authCtx).catch((e) => {
        console.error('[news-pipeline] Phase 1 config checkpoint failed:', e);
      });
      await writeNewsQueue(
        env,
        { items: queueItems, logs, runHistory: queue.runHistory ?? [], updatedAt: new Date().toISOString() },
        authCtx
      ).catch((e) => {
        console.error('[news-pipeline] Phase 1 queue checkpoint failed:', e);
      });
    }

    // Refresh lock heartbeat before Phase 2/2.8; stop further mutations if lease expired or was lost
    let leaseLost = false;
    if (!bypassLockForTest && lockToken && mode !== 'ingest_only') {
      const hb = await heartbeatPersistentNewsLock(env, lockOwner, lockToken, { ttlMs: STALE_LOCK_MS, authCtx });
      if (hb.renewed) {
        lockHeartbeatCount += 1;
        setLocalLockMirror(trigger, lockScope, lockOwner, new Date(Date.now() + STALE_LOCK_MS).toISOString());
      } else {
        leaseLost = true;
        if (hb.expired) lockExpired = true;
        console.warn(
          `[news-pipeline] lock_heartbeat_failed backend=durable_object owner=${lockOwner} scope=${lockScope} reason=${hb.reason}`
        );
      }
    }

    /* ==========================================================================
     * PHASE 2: GEMINI PROCESSING QUEUE (Multi-Key Failover + Priority Balancing)
     * Runs independently on 'full' | 'process_ai' | 'retry_queue'
     * ========================================================================== */
    if (!leaseLost && (mode === 'full' || mode === 'process_ai' || mode === 'retry_queue')) {
      const chain = config.ai.enabled
        ? await resolveNewsGeminiCredentialChain(env, authCtx, { nowMs, includeCooldown: true }).catch(() => null)
        : null;
      const unifiedChain = config.ai.enabled
        ? await resolveCredentialChain(env, authCtx, { taskKey: 'news' }).catch(() => null)
        : null;
      const mergedGeminiKeys = [...(chain?.keys ?? [])];
      if (unifiedChain?.chain) {
        const seenApiKeys = new Set(mergedGeminiKeys.map((k) => k.apiKey));
        for (const u of unifiedChain.chain) {
          if (u.provider === 'gemini' && u.apiKey?.trim() && !seenApiKeys.has(u.apiKey.trim())) {
            seenApiKeys.add(u.apiKey.trim());
            mergedGeminiKeys.push({
              id: u.keyId || `unified_${mergedGeminiKeys.length + 1}`,
              label: u.label || 'Gemini (خزنة موحدة)',
              apiKey: u.apiKey.trim(),
              maskedKey: maskApiKey(u.apiKey.trim()),
              isPrimary: false,
              keySource: 'vault',
              model: u.model,
              fallbackModels: [],
              enabled: true,
              inCooldown: false,
              cooldownUntil: null,
            });
          }
        }
      }
      const unifiedCfCred = unifiedChain?.chain?.find(
        (c) => c.provider === 'cloudflare' && c.apiKey?.trim()
      );
      const cfEffectiveEnv = {
        CLOUDFLARE_ACCOUNT_ID: unifiedCfCred?.cloudflareAccountId || env.CLOUDFLARE_ACCOUNT_ID,
        CLOUDFLARE_API_TOKEN: unifiedCfCred?.apiKey || env.CLOUDFLARE_API_TOKEN,
        AI: (env as { AI?: { run: (model: string, input: Record<string, unknown>) => Promise<unknown> } }).AI,
      };
      const cfCfg = getCloudflareAiConfig(cfEffectiveEnv);
      const routing = await readAiRoutingPrefs(env).catch(() => null);
      const newsRouteProvider = routing?.taskRoutes?.news?.provider;
      // Newsroom MUST treat Cloudflare Workers AI as PRIMARY unless Founder explicitly overrides to 'gemini'.
      // Gemini acts as FALLBACK when Cloudflare is unavailable, paused, or fails on an item.
      const preferCloudflare = newsRouteProvider !== 'gemini';
      const allowCrossFallback = routing?.autoFallback !== false;
      const hasAnyGeminiKey = mergedGeminiKeys.length > 0;
      const availableGeminiKeys = mergedGeminiKeys.filter((k) => !k.inCooldown);
      const coolingGeminiKeys = mergedGeminiKeys.filter((k) => k.inCooldown);
      const hasHealthyGemini = availableGeminiKeys.length > 0;
      const hasAnyAiProvider = hasAnyGeminiKey || cfCfg.configured;
      diagCfConfigured = cfCfg.configured;
      diagGeminiTotal = mergedGeminiKeys.length;
      diagGeminiHealthy = availableGeminiKeys.length;
      diagGeminiCooling = coolingGeminiKeys.length;

      // Safe stuck-job recovery: restore timed-out, expired, stale-lease, or transiently failed items
      // back into active eligibility WITHOUT resetting aiProcessed items or deleting anything.
      if (config.ai.enabled && (hasHealthyGemini || cfCfg.configured)) {
        for (const qItem of queueItems) {
          if (qItem.status !== 'pending_ai' || qItem.aiProcessed) continue;
          const retryMs = qItem.nextRetryAt ? Date.parse(qItem.nextRetryAt) : NaN;
          const retryExpired = Number.isFinite(retryMs) && retryMs <= nowMs;
          const procStartMs = qItem.processingStartedAt ? Date.parse(qItem.processingStartedAt) : NaN;
          const staleProcessingLease =
            Number.isFinite(procStartMs) && nowMs - procStartMs >= 3 * 60_000;
          const errLower = (qItem.lastError || '').toLowerCase();
          const isTransientStuckError =
            errLower.includes('aborted') ||
            errLower.includes('timeout') ||
            errLower.includes('مهلة') ||
            errLower.includes('429') ||
            errLower.includes('quota') ||
            errLower.includes('502') ||
            errLower.includes('503') ||
            errLower.includes('504') ||
            errLower.includes('fetch') ||
            errLower.includes('network') ||
            errLower.includes('انتظار');
          const stuckNoNextRetry =
            !qItem.nextRetryAt &&
            qItem.aiAttempts > 0 &&
            Boolean(qItem.lastError) &&
            isTransientStuckError &&
            (!qItem.updatedAt || nowMs - Date.parse(qItem.updatedAt) >= 2 * 60_000);
          const stuckTooLong =
            Boolean(qItem.nextRetryAt) &&
            isTransientStuckError &&
            qItem.updatedAt &&
            nowMs - Date.parse(qItem.updatedAt) >= 2 * 60_000;

          if (staleProcessingLease || retryExpired || stuckTooLong || stuckNoNextRetry) {
            qItem.processingStartedAt = null;
            qItem.nextRetryAt = null;
            if (qItem.aiAttempts >= MAX_AI_ATTEMPTS && (isTransientStuckError || staleProcessingLease)) {
              qItem.aiAttempts = Math.max(0, MAX_AI_ATTEMPTS - 1);
            }
            qItem.updatedAt = nowIso;
            recoveredStuck += 1;
          }
        }
        if (recoveredStuck > 0) {
          logs = appendNewsLog(logs, {
            level: 'info',
            stage: 'ai',
            message: `تمت استعادة ${recoveredStuck} خبراً متوقفاً/عالقاً (انتهاء مهلة/إعادة جدولة/حجز قديم) لإعادة معالجتها تلقائياً دون فقدان أي سجل.`,
          });
        }
      }

      const pendingCandidatesRaw = queueItems.filter((i) => {
        if (i.status !== 'pending_ai') return false;
        // Never re-send already AI-processed items to avoid wasting tokens or duplicating work
        if (i.aiProcessed) return false;
        if (forceRetryAll) return true;
        if (mode === 'retry_queue' && i.aiAttempts === 0 && !i.nextRetryAt) return false;
        if (i.nextRetryAt && Date.parse(i.nextRetryAt) > nowMs) return false;
        return i.aiAttempts < MAX_AI_ATTEMPTS;
      });

      const pendingCandidates = prioritizeNewsQueue(
        pendingCandidatesRaw,
        config.autoPublish.iraqPriority !== false,
        config.autoPublish.editorialBalance
      );

      if (!config.ai.enabled) {
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'ai',
          message: 'محرك الذكاء الاصطناعي متوقف من الإعدادات. بقيت الأخبار المؤهلة محفوظة بأمان داخل قائمة الانتظار.',
        });
      } else if (!hasAnyAiProvider && pendingCandidates.some((c) => !c.aiProcessed)) {
        const msg =
          'لا يوجد أي مزوّد ذكاء اصطناعي متاح حالياً (Gemini أو Cloudflare Workers AI). أضف مفتاح GEMINI_API_KEY أو إعدادات Cloudflare Workers AI على الخادم؛ بقيت الأخبار محفوظة بأمان داخل قائمة الانتظار وستُستأنف تلقائياً فور توفر مزوّد.';
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'ai',
          message: msg,
          autoAction: 'إيقاف مؤقت للمعالجة لحين تهيئة مزوّد ذكاء اصطناعي دون احتسابها خطأ تشغيلياً',
        });
      } else if (!hasHealthyGemini && !cfCfg.configured && coolingGeminiKeys.length > 0 && pendingCandidates.some((c) => !c.aiProcessed)) {
        const earliestMs = coolingGeminiKeys
          .map((k) => (k.cooldownUntil ? Date.parse(k.cooldownUntil) : NaN))
          .filter((ms) => Number.isFinite(ms))
          .sort((a, b) => a - b)[0];
        const waitMin = earliestMs ? Math.max(1, Math.ceil((earliestMs - nowMs) / 60_000)) : null;
        const msg = `جميع مفاتيح Gemini (${coolingGeminiKeys.length}) في فترة تهدئة مؤقتة${waitMin ? ` (يعود أقرب مفتاح بعد نحو ${waitMin} دقيقة)` : ''} ولا يتوفر مسار Cloudflare Workers AI حالياً. بقيت الأخبار محفوظة في قائمة الانتظار وستُستأنف تلقائياً.`;
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'ai',
          message: msg,
          autoAction: 'انتظار انتهاء فترة التهدئة ثم استئناف المعالجة تلقائياً',
        });
      } else {
        const budget = Math.max(1, config.autoPublish.maxItemsPerRun || 12);
        const allowedAutoCats = config.autoPublish.allowedAutoPublishCategories;
        const savedCoverTemplates = await readNewsCoverTemplates(env).catch(() => []);
        const workBatch = pendingCandidates.slice(0, budget);
        startedCount = workBatch.length;

        // Shared atomic work queue — guarantees zero duplicate processing across parallel lanes
        const primaryWork: NewsItem[] = [...workBatch];
        const retryForGemini: NewsItem[] = [];
        const retryForCloudflare: NewsItem[] = [];
        const claimedItemIds = new Set<string>();
        const triedLanesById = new Map<string, Set<'gemini' | 'cloudflare'>>();

        let geminiLanePaused = !hasHealthyGemini;
        let cfLanePaused = !cfCfg.configured;
        let geminiConsecutiveFailures = 0;
        let cfConsecutiveFailures = 0;
        let lastHeartbeatMs = Date.now();
        let heartbeatInFlight = false;

        const maybeHeartbeat = async () => {
          if (bypassLockForTest || !lockToken || leaseLost || heartbeatInFlight) return;
          if (Date.now() - lastHeartbeatMs < 15_000) return;
          heartbeatInFlight = true;
          try {
            const hb = await heartbeatPersistentNewsLock(env, lockOwner, lockToken, {
              ttlMs: STALE_LOCK_MS,
              authCtx,
            });
            lastHeartbeatMs = Date.now();
            if (hb.renewed) {
              lockHeartbeatCount += 1;
              setLocalLockMirror(
                trigger,
                lockScope,
                lockOwner,
                new Date(Date.now() + STALE_LOCK_MS).toISOString()
              );
            } else {
              leaseLost = true;
              if (hb.expired) lockExpired = true;
              logs = appendNewsLog(logs, {
                level: 'warning',
                stage: 'health',
                message: `توقفت معالجة الدفعة مؤقتاً بسبب تعذّر تجديد قفل Durable Object (${hb.reason}) — ستستكمل الدورة القادمة ما تبقى في pending_ai.`,
              });
            }
          } finally {
            heartbeatInFlight = false;
          }
        };

        const activeGeminiLane = hasHealthyGemini;
        const activeCfLane = cfCfg.configured;
        const dualLanesActive = activeGeminiLane && activeCfLane;

        const claimNextForLane = (lane: 'gemini' | 'cloudflare'): NewsItem | null => {
          const laneRetry = lane === 'gemini' ? retryForGemini : retryForCloudflare;
          while (laneRetry.length > 0) {
            const next = laneRetry.shift()!;
            if (!queueItems.some((q) => q.id === next.id && q.status === 'pending_ai')) continue;
            return next;
          }
          while (primaryWork.length > 0) {
            const next = primaryWork.shift()!;
            if (claimedItemIds.has(next.id)) continue;
            claimedItemIds.add(next.id);
            return next;
          }
          return null;
        };

        const isLanePaused = (lane: 'gemini' | 'cloudflare') =>
          lane === 'gemini' ? geminiLanePaused : cfLanePaused;

        const markLanePaused = (
          lane: 'gemini' | 'cloudflare',
          httpStatus: number | null,
          reason: string
        ) => {
          if (lane === 'gemini' && !geminiLanePaused) {
            geminiLanePaused = true;
            logs = appendNewsLog(logs, {
              level: 'warning',
              stage: 'ai',
              httpStatus: httpStatus ?? undefined,
              message: `تم إيقاف مسار Gemini مؤقتاً (${reason})${
                !cfLanePaused ? ' — يستمر مسار Cloudflare Workers AI في معالجة بقية الأخبار بالتوازي.' : '.'
              }`,
              autoAction: !cfLanePaused
                ? 'تحويل المعالجة المتبقية إلى Cloudflare Workers AI تلقائياً'
                : 'حُفظت بقية الأخبار دون حذف وستُستأنف فور عودة الخدمة',
            });
          } else if (lane === 'cloudflare' && !cfLanePaused) {
            cfLanePaused = true;
            logs = appendNewsLog(logs, {
              level: 'warning',
              stage: 'ai',
              httpStatus: httpStatus ?? undefined,
              message: `تم إيقاف مسار Cloudflare Workers AI مؤقتاً (${reason})${
                !geminiLanePaused ? ' — يستمر مسار Gemini في معالجة بقية الأخبار.' : '.'
              }`,
              autoAction: !geminiLanePaused
                ? 'تحويل المعالجة المتبقية إلى Gemini تلقائياً'
                : 'حُفظت بقية الأخبار دون حذف وستُستأنف فور عودة الخدمة',
            });
          }
        };

        const processOneItem = async (item: NewsItem, lane: 'gemini' | 'cloudflare') => {
          let triedSet = triedLanesById.get(item.id);
          if (!triedSet) {
            triedSet = new Set();
            triedLanesById.set(item.id, triedSet);
          }
          triedSet.add(lane);
          const itemProcStartMs = Date.now();
          item.processingStartedAt = new Date(itemProcStartMs).toISOString();

          try {
            // Hard server-side 24h freshness check before spending AI tokens or publishing
            const itemTimeCheck = evaluateIraqPublishTime(item.publishedAt, config.timeFilter, nowMs);
            if (!itemTimeCheck.accepted) {
              queueItems = queueItems.filter((q) => q.id !== item.id);
              queueItems.unshift({
                ...item,
                status: 'archived',
                reviewReason: `رُفض تلقائياً قبل المعالجة/النشر: ${itemTimeCheck.reason}`,
                nextRetryAt: null,
                updatedAt: new Date().toISOString(),
                revisions: appendItemRevision(item, {
                  actor: 'system',
                  action: 'archived',
                  summary: `أرشفة تلقائية لعدم استيفاء شرط الـ24 ساعة: ${itemTimeCheck.reason}`,
                }),
              });
              rejectedOld += 1;
              return;
            }

            let updated: NewsItem;
            let draftRequiresReview = false;
            let draftFactualOk = true;
            let draftReviewReason: string | null = null;
            let draftCategory = item.category;
            let postCov = evaluateNewsCoverage(config, {
              countryCode: item.countryCode,
              region: item.region,
              governorateId: item.governorateId,
              category: item.category,
            });
            let itemIsSensitive = Boolean(
              item.isSensitive || config.coverage.sensitiveCategories.includes(item.category)
            );

            if (item.aiProcessed && !item.coverPrepared) {
              updated = { ...item, updatedAt: new Date().toISOString() };
            } else {
              const otherLane: 'gemini' | 'cloudflare' = lane === 'gemini' ? 'cloudflare' : 'gemini';
              const allowInlineFallback = dualLanesActive ? false : allowCrossFallback && !isLanePaused(otherLane);
              const remainingBudgetMs = getRemainingMs();
              const dynamicTimeoutMs = Number.isFinite(remainingBudgetMs)
                ? Math.max(8_000, Math.min(18_000, Math.floor(remainingBudgetMs - 3_000)))
                : 18_000;
              const draft = await processNewsItemWithGemini(
                {
                  keys: lane === 'gemini' ? availableGeminiKeys : mergedGeminiKeys,
                  autoFailover: chain?.autoFailoverEnabled ?? true,
                  model: chain?.model || 'gemini-helium',
                  fallbackModels: chain?.fallbackModels,
                  cloudflareEnv: cfEffectiveEnv,
                  cloudflareTextModel: routing?.cloudflareTextModel,
                  preferCloudflare: lane === 'cloudflare',
                  providerLane: lane,
                  autoFallbackProvider: allowInlineFallback,
                  requestTimeoutMs: dynamicTimeoutMs,
                  sourceName: item.sourceName,
                  sourceUrl: item.sourceUrl,
                  originalTitle: item.originalTitle,
                  originalText: item.body || item.summary || item.originalTitle,
                  sourceCountryCode: item.countryCode || 'GLOBAL',
                  sourceRegion: item.region === 'unknown' ? 'global' : item.region,
                  additionalSources: item.additionalSources,
                  maxRetriesPerModel: lane === 'gemini' ? 0 : maxRetriesPerModel,
                  baseBackoffMs,
                  onKeyOutcome: async (keyId, outcome) => {
                    await recordNewsKeyOutcome(env, keyId, outcome, authCtx).catch(() => undefined);
                  },
                },
                geminiCaller
              );

              const newsAiProvider: 'gemini' | 'cloudflare' =
                draft.usedProvider === 'cloudflare' || draft.usedKeyId === 'env_cloudflare'
                  ? 'cloudflare'
                  : 'gemini';

              if (newsAiProvider === 'cloudflare') {
                cloudflareProcessed += 1;
                cfConsecutiveFailures = 0;
              } else {
                geminiProcessed += 1;
                geminiConsecutiveFailures = 0;
              }
              processed += 1;

              await recordAiOperation(
                env,
                {
                  provider: newsAiProvider,
                  model: draft.usedModel,
                  taskType: 'news',
                  surface: 'newsroom',
                  ok: true,
                  fallbackUsed: draft.fallbackUsed,
                },
                authCtx
              ).catch(() => undefined);
              await recordProviderOutcome(
                env,
                'text',
                {
                  ok: true,
                  at: new Date().toISOString(),
                  provider: newsAiProvider,
                  model: draft.usedModel,
                  fallbackUsed: draft.fallbackUsed,
                },
                authCtx
              ).catch(() => undefined);

              const resolvedRegion =
                draft.region !== 'unknown'
                  ? draft.region
                  : item.region && item.region !== 'unknown'
                  ? item.region
                  : 'unknown';
              const resolvedCountryCode =
                draft.countryCode ||
                (resolvedRegion === item.region && item.countryCode ? item.countryCode : null) ||
                (resolvedRegion === 'global' ? 'GLOBAL' : null);
              const resolvedGovId =
                draft.governorateId || (resolvedRegion === 'iraq' ? item.governorateId : null);

              postCov = evaluateNewsCoverage(config, {
                countryCode: resolvedCountryCode,
                region: resolvedRegion,
                governorateId: resolvedGovId,
                category: draft.category,
              });

              itemIsSensitive =
                draft.isSensitive || config.coverage.sensitiveCategories.includes(draft.category);
              draftRequiresReview = draft.requiresReview;
              draftFactualOk = draft.factualCheckOk;
              draftReviewReason = draft.reviewReason;
              draftCategory = draft.category;
              const isBreaking = Boolean(item.isBreaking || draft.isBreaking);
              const importanceScore = computeNewsImportanceScore(
                {
                  region: resolvedRegion,
                  isBreaking,
                  publishedAt: item.publishedAt,
                  additionalSourcesCount: item.additionalSources?.length ?? 0,
                  category: draft.category,
                },
                nowMs
              );

              const sourceBodyTrimmed = (item.body || '').trim();
              const draftBodyTrimmed = (draft.body || '').trim();
              const aiShortenedLongArticle =
                sourceBodyTrimmed.length >= 600 &&
                draftBodyTrimmed.length < Math.floor(sourceBodyTrimmed.length * 0.65);
              const finalBody = aiShortenedLongArticle ? sourceBodyTrimmed : draftBodyTrimmed;

              const providerLabel =
                newsAiProvider === 'cloudflare'
                  ? 'Cloudflare Workers AI'
                  : 'Gemini';
              const aiRevNote = aiShortenedLongArticle
                ? `معالجة ${providerLabel} عبر ${draft.usedModel} (تم الاحتفاظ بالنص الكامل الأصلي لمنع الاختصار).`
                : draft.keyFailoverUsed
                ? `معالجة ${providerLabel} عبر ${draft.usedModel} (تبديل تلقائي إلى ${draft.usedKeyLabel}).`
                : `معالجة ${providerLabel} عبر ${draft.usedModel}.`;

              updated = {
                ...item,
                title: draft.title,
                summary: draft.summary,
                body: finalBody,
                fullTextLength: finalBody.length,
                slug: slugifyNewsTitle(draft.title, item.sourceGuidHash.slice(0, 6)),
                category: draft.category,
                subcategory: draft.subcategory,
                countryCode: resolvedCountryCode,
                countryNameAr: getCountryNameAr(resolvedCountryCode),
                region: resolvedRegion,
                governorateId: resolvedGovId,
                governorateNameAr: getGovernorateNameAr(resolvedGovId),
                keywords: draft.keywords,
                factAttributions: draft.factAttributions.length > 0 ? draft.factAttributions : item.factAttributions,
                imageAlt: draft.title,
                imageUrl: item.imageUrl,
                video: item.video,
                galleryImages: item.galleryImages,
                fullTextStatus: item.fullTextStatus,
                fullTextSource: item.fullTextSource,
                fullTextNote: item.fullTextNote,
                sourceUpdatedAt: item.sourceUpdatedAt,
                mediaExtractionError: item.mediaExtractionError,
                isBreaking,
                importanceScore,
                isSensitive: itemIsSensitive,
                aiProcessed: true,
                aiProvider: newsAiProvider,
                aiModel: draft.usedModel,
                aiAttempts: item.aiAttempts + 1,
                processingStartedAt: null,
                processingDurationMs: Math.max(1, Date.now() - itemProcStartMs),
                lastError: null,
                lastHttpStatus: 200,
                nextRetryAt: null,
                publishedAt: item.publishedAt,
                publishedAtIraq: item.publishedAtIraq,
                updatedAt: new Date().toISOString(),
                revisions: appendItemRevision(item, {
                  actor: 'ai',
                  action: 'ai_processed',
                  summary: aiRevNote,
                }),
              };
              processingDurationsMs.push(Math.max(1, Date.now() - itemProcStartMs));
            }

            const needsPostCovReject = postCov.decision === 'reject';

            if (needsPostCovReject) {
              queueItems = queueItems.filter((q) => q.id !== item.id);
              updated.status = 'rejected';
              updated.reviewReason = postCov.reason || 'مستبعد وفق قواعد التغطية بعد التحليل.';
              updated.revisions = appendItemRevision(updated, {
                actor: 'system',
                action: 'rejected',
                summary: `استبعاد تلقائي بعد التصنيف: ${updated.reviewReason}`,
              });
              queueItems.unshift(updated);
              filteredOut += 1;
              logs = appendNewsLog(logs, {
                level: 'warning',
                stage: 'config',
                sourceName: updated.sourceName,
                message: `استُبعد الخبر «${updated.title.slice(0, 48)}» بعد التحليل: ${updated.reviewReason}`,
              });
              return;
            }

            // PHASE 2.5: Non-blocking cover handling — NEVER delays publishing on missing/external covers.
            // Items without an image/cover publish immediately using ALMASAHA's default typographic design,
            // and Phase 3 media backfill enriches them in-place afterwards without blocking auto-publish.
            let preparedItem: NewsItem = {
              ...updated,
              processingStartedAt: null,
              lastError: null,
              nextRetryAt: null,
            };
            const canPrepareCoverInline =
              !config.autoPublish.autoPublishNormal ||
              Boolean(updated.imageUrl && updated.imageUrl.trim());
            if (canPrepareCoverInline && hasTimeLeft(12_000)) {
              try {
                const coverRes = await prepareNewsItemCover(updated, env, {
                  savedTemplates: savedCoverTemplates,
                  nowIso: new Date().toISOString(),
                });
                if (!coverRes.ok) {
                  coverErrors += 1;
                  const coverErrMsg = coverRes.error || 'تعذّر تجهيز غلاف الخبر.';
                  preparedItem = {
                    ...coverRes.item,
                    coverPrepared: false,
                    coverError: coverErrMsg,
                    processingStartedAt: null,
                    lastError: null,
                    nextRetryAt: null,
                    updatedAt: new Date().toISOString(),
                  };
                } else {
                  preparedItem = {
                    ...coverRes.item,
                    processingStartedAt: null,
                    lastError: null,
                    nextRetryAt: null,
                  };
                  coversPrepared += 1;
                }
              } catch (coverErr) {
                coverErrors += 1;
                const coverErrMsg =
                  coverErr instanceof Error ? coverErr.message : 'تعذّر الاتصال بمصادر الصور.';
                preparedItem = {
                  ...updated,
                  coverPrepared: false,
                  coverError: coverErrMsg,
                  processingStartedAt: null,
                  lastError: null,
                  nextRetryAt: null,
                  updatedAt: new Date().toISOString(),
                };
              }
            } else {
              preparedItem = {
                ...updated,
                coverPrepared: Boolean(updated.coverUrl),
                processingStartedAt: null,
                lastError: null,
                nextRetryAt: null,
                revisions: appendItemRevision(updated, {
                  actor: 'system',
                  action: 'cover_skipped',
                  summary: 'متابعة النشر الفوري بتصميم المساحة الافتراضي دون حجز النشر على تجهيز الغلاف.',
                }),
              };
            }

            // Synchronous mutation block after awaits to avoid any race between parallel workers
            queueItems = queueItems.filter((q) => q.id !== item.id);

            const capReached = dailyCap > 0 && publishedTodayCount >= dailyCap;
            const catBlockedAuto =
              Array.isArray(allowedAutoCats) &&
              allowedAutoCats.length > 0 &&
              !allowedAutoCats.includes(draftCategory);

            const completeness = isItemCompleteForAutoPublish(preparedItem);
            const prePublishTimeCheck = evaluateIraqPublishTime(
              preparedItem.publishedAt,
              config.timeFilter,
              nowMs
            );

            if (!prePublishTimeCheck.accepted) {
              preparedItem.status = 'archived';
              preparedItem.reviewReason = `مُنع النشر التلقائي: ${prePublishTimeCheck.reason}`;
              preparedItem.revisions = appendItemRevision(preparedItem, {
                actor: 'system',
                action: 'archived',
                summary: `أرشفة تلقائية قبل النشر لعدم استيفاء شرط الـ24 ساعة: ${prePublishTimeCheck.reason}`,
              });
              queueItems.unshift(preparedItem);
              rejectedOld += 1;
              return;
            }

            const needsReview =
              postCov.decision === 'review' ||
              draftRequiresReview ||
              !draftFactualOk ||
              !completeness.ok ||
              (config.autoPublish.requireReviewForSensitive && itemIsSensitive) ||
              !config.autoPublish.autoPublishNormal ||
              capReached ||
              catBlockedAuto;

            if (needsReview) {
              preparedItem.status = 'review';
              preparedItem.reviewReason =
                postCov.reason ||
                draftReviewReason ||
                (!completeness.ok
                  ? `الخبر غير مكتمل للنشر التلقائي: ${completeness.reason}`
                  : !draftFactualOk
                  ? 'لم يؤكد الفحص الآلي مطابقة جميع الوقائع للمصدر الأصلي — أُحيل للمراجعة البشرية.'
                  : draftRequiresReview
                  ? 'أوصى المحرك التحريري بمراجعة الخبر قبل النشر.'
                  : capReached
                  ? `تم بلوغ الحد اليومي للنشر التلقائي (${dailyCap}). أُرسل الخبر للمراجعة اليدوية.`
                  : catBlockedAuto
                  ? 'هذا القسم مضبوط على المراجعة قبل النشر التلقائي.'
                  : itemIsSensitive
                  ? 'خبر حساس (سياسة/أمن) بانتظار المراجعة البشرية.'
                  : !config.autoPublish.autoPublishNormal
                  ? 'وضع النشر اليدوي مفعّل — بانتظار اعتماد المحرر قبل النشر.'
                  : 'بانتظار اعتماد المحرر قبل النشر.');
              queueItems.unshift(preparedItem);
              sentToReview += 1;
            } else if (isDuplicateOfPublished(preparedItem, publishedItems)) {
              duplicatesSkipped += 1;
              logs = appendNewsLog(logs, {
                level: 'info',
                stage: 'dedup',
                sourceName: preparedItem.sourceName,
                message: `منع إعادة نشر خبر مكرر قبل النشر النهائي: «${preparedItem.title.slice(0, 50)}»`,
              });
            } else {
              const pubAtIso = new Date().toISOString();
              preparedItem.status = 'published';
              preparedItem.reviewReason = null;
              preparedItem.magazinePublishedAt = preparedItem.magazinePublishedAt || pubAtIso;
              preparedItem.publishMethod = 'auto';
              preparedItem.revisions = appendItemRevision(preparedItem, {
                at: pubAtIso,
                actor: 'system',
                action: 'published',
                summary:
                  preparedItem.coverUrl || preparedItem.imageUrl
                    ? 'نشر تلقائي بعد اكتمال المعالجة والتحقق من التاريخ والمصدر (ضمن 24 ساعة).'
                    : 'نشر تلقائي بدون صورة غلاف (بتصميم المساحة الافتراضي) — يمكن إضافة الغلاف لاحقاً دون إعادة النشر.',
              });
              publishedItems.unshift(preparedItem);
              published += 1;
              publishedTodayCount += 1;
              const fetchedMs = Date.parse(preparedItem.fetchedAt || '');
              if (Number.isFinite(fetchedMs) && Date.parse(pubAtIso) >= fetchedMs) {
                publishDurationsMs.push(Date.parse(pubAtIso) - fetchedMs);
              }
            }
          } catch (err) {
            item.processingStartedAt = null;
            const httpStatus = err instanceof NewsGeminiError ? err.httpStatus : null;
            const retryable = err instanceof NewsGeminiError ? err.retryable : true;
            const retryAfterMs = err instanceof NewsGeminiError ? err.retryAfterMs : null;
            const errorKind = err instanceof NewsGeminiError ? err.errorKind : 'unknown';
            const errMsg =
              err instanceof Error
                ? err.message
                : lane === 'cloudflare'
                ? 'فشلت معالجة الخبر عبر Cloudflare Workers AI.'
                : 'فشلت معالجة الخبر عبر Gemini.';

            if (lane === 'cloudflare') {
              cloudflareErrors += 1;
              cfConsecutiveFailures += 1;
            } else {
              geminiErrors += 1;
              geminiConsecutiveFailures += 1;
            }

            await recordAiOperation(
              env,
              {
                provider: lane,
                model:
                  lane === 'cloudflare'
                    ? routing?.cloudflareTextModel || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
                    : chain?.model || 'gemini-helium',
                taskType: 'news',
                surface: 'newsroom',
                ok: false,
                httpStatus,
                error: errMsg,
              },
              authCtx
            ).catch(() => undefined);

            const isHardLaneOutage =
              httpStatus === 429 ||
              httpStatus === 401 ||
              httpStatus === 403 ||
              httpStatus === 404 ||
              httpStatus === 503 ||
              errorKind === 'quota_exceeded' ||
              errorKind === 'invalid_key';
            const tooManyConsecutive =
              lane === 'gemini' ? geminiConsecutiveFailures >= 2 : cfConsecutiveFailures >= 2;

            if (isHardLaneOutage || tooManyConsecutive) {
              markLanePaused(
                lane,
                httpStatus,
                httpStatus ? `HTTP ${httpStatus}` : errorKind !== 'unknown' ? errorKind : 'أخطاء متتالية'
              );
            }

            // Cross-lane handoff: if the OTHER provider lane is still healthy & has not tried this item,
            // immediately hand the item off within the SAME cycle instead of stranding it in pending_ai!
            const otherLane: 'gemini' | 'cloudflare' = lane === 'gemini' ? 'cloudflare' : 'gemini';
            const otherTried = triedLanesById.get(item.id)?.has(otherLane);
            if (!isLanePaused(otherLane) && !otherTried) {
              if (otherLane === 'cloudflare') retryForCloudflare.push(item);
              else retryForGemini.push(item);
              logs = appendNewsLog(logs, {
                level: 'info',
                stage: 'ai',
                sourceName: item.sourceName,
                httpStatus: httpStatus ?? undefined,
                message: `تعذّر مسار ${lane === 'gemini' ? 'Gemini' : 'Cloudflare Workers AI'} للخبر «${item.originalTitle.slice(0, 42)}» (${errMsg}) — أُحيل فوراً إلى المسار الموازي (${otherLane === 'gemini' ? 'Gemini' : 'Cloudflare Workers AI'}).`,
              });
              return;
            }

            pushErr(`${lane === 'cloudflare' ? 'Cloudflare' : 'Gemini'} «${item.originalTitle.slice(0, 32)}»: ${errMsg}`);
            item.aiAttempts += 1;
            item.lastHttpStatus = httpStatus;
            item.lastError = errMsg;
            item.updatedAt = new Date().toISOString();

            const isTimeoutOrAbort = errorKind === 'timeout' || errorKind === 'aborted';
            const expBackoffMs = retryAfterMs && retryAfterMs > 0
              ? Math.min(30 * 60_000, retryAfterMs)
              : isTimeoutOrAbort
              ? 60_000
              : computeBackoffWithJitterMs(
                  Math.max(0, item.aiAttempts - 1),
                  60_000,
                  30 * 60_000
                );
            item.nextRetryAt = retryable
              ? new Date(Date.now() + expBackoffMs).toISOString()
              : null;
            errors += 1;

            logs = appendNewsLog(logs, {
              level: 'error',
              stage: 'ai',
              sourceName: item.sourceName,
              httpStatus: httpStatus ?? undefined,
              message: `بقي الخبر «${item.originalTitle.slice(0, 55)}» في قائمة انتظار المعالجة: ${errMsg}`,
              autoAction: retryable
                ? `إعادة جدولة تلقائية بعد ${Math.max(1, Math.round(expBackoffMs / 60_000))} دقيقة (محاولة ${item.aiAttempts}/${MAX_AI_ATTEMPTS})`
                : 'نُقل إلى قائمة المهام المتعثرة للمراجعة اليدوية',
            });
          }
        };

        const runWorkerLane = async (lane: 'gemini' | 'cloudflare') => {
          while (!leaseLost && !isLanePaused(lane)) {
            if (!hasTimeLeft(10_000)) {
              logs = appendNewsLog(logs, {
                level: 'info',
                stage: 'ai',
                message: `توقف مسار ${lane === 'gemini' ? 'Gemini' : 'Cloudflare Workers AI'} مؤقتاً ضمن المهلة الزمنية بعد معالجة ${processed} خبر، وحُفظت بقية العناصر بأمان للدورة القادمة.`,
              });
              break;
            }
            await maybeHeartbeat();
            if (leaseLost) break;
            const nextItem = claimNextForLane(lane);
            if (!nextItem) break;
            await processOneItem(nextItem, lane);
          }
        };

        // Strict priority ordering:
        // When preferCloudflare (default for Newsroom), Cloudflare Workers AI runs FIRST and drains
        // the queue independently; Gemini ONLY acts as fallback when Cloudflare is unavailable,
        // paused, or hands off failed items (so Gemini cooldowns/429s NEVER stall Cloudflare).
        const cfConcurrency = activeCfLane
          ? getRemainingMs() < 24_000
            ? 1
            : Math.min(2, Math.max(1, workBatch.length))
          : 0;
        const geminiConcurrency = activeGeminiLane
          ? Math.min(2, Math.max(1, availableGeminiKeys.length))
          : 0;

        if (preferCloudflare) {
          if (cfConcurrency > 0 && !cfLanePaused) {
            await Promise.all(Array.from({ length: cfConcurrency }, () => runWorkerLane('cloudflare')));
          }
          // Fallback lane: only process items that Cloudflare could not complete or when CF is paused/unconfigured
          if (!leaseLost && hasTimeLeft(5_000) && geminiConcurrency > 0 && !geminiLanePaused) {
            if (retryForGemini.length > 0 || cfLanePaused || cfConcurrency === 0) {
              await Promise.all(Array.from({ length: geminiConcurrency }, () => runWorkerLane('gemini')));
            }
          }
        } else {
          const laneWorkers: Array<Promise<void>> = [];
          for (let w = 0; w < geminiConcurrency; w += 1) laneWorkers.push(runWorkerLane('gemini'));
          for (let w = 0; w < cfConcurrency; w += 1) laneWorkers.push(runWorkerLane('cloudflare'));
          if (laneWorkers.length > 0) await Promise.all(laneWorkers);
          if (!leaseLost && hasTimeLeft(5_000)) {
            if (retryForCloudflare.length > 0 && !cfLanePaused) {
              await runWorkerLane('cloudflare');
            } else if (retryForGemini.length > 0 && !geminiLanePaused) {
              await runWorkerLane('gemini');
            }
          }
        }
      }

      // Persist Phase 2 progress immediately so downstream phases/timeouts never lose completed items
      if (!leaseLost && (processed > 0 || published > 0 || recoveredStuck > 0 || errors > 0)) {
        const midIso = new Date().toISOString();
        await Promise.all([
          writePublishedNewsItems(env, publishedItems, authCtx).catch(() => undefined),
          writeNewsQueue(
            env,
            { items: queueItems, logs, runHistory: queue.runHistory ?? [], updatedAt: midIso },
            authCtx
          ).catch(() => undefined),
        ]);
      }
    }

    /* ==========================================================================
     * PHASE 2.8: PUBLISH READY QUEUE (verified complete non-sensitive items)
     * ========================================================================== */
    if (!leaseLost && (mode === 'publish_ready' || mode === 'full')) {
      const readyItems = queueItems.filter(
        (i) =>
          i.status === 'review' &&
          i.aiProcessed &&
          !i.isSensitive &&
          config.autoPublish.autoPublishNormal &&
          (!i.reviewReason ||
            /حد اليومي|بانتظار اعتماد المحرر|مسودة محفوظة/.test(i.reviewReason)) &&
          isItemCompleteForAutoPublish(i).ok
      );
      for (const rItem of readyItems) {
        if (dailyCap > 0 && publishedTodayCount >= dailyCap) break;
        const freshCheck = evaluateIraqPublishTime(rItem.publishedAt, config.timeFilter, nowMs);
        if (!freshCheck.accepted) {
          queueItems = queueItems.filter((q) => q.id !== rItem.id);
          queueItems.unshift({
            ...rItem,
            status: 'archived',
            reviewReason: `مُنع النشر التلقائي (تجاوز 24 ساعة): ${freshCheck.reason}`,
            updatedAt: new Date().toISOString(),
            revisions: appendItemRevision(rItem, {
              actor: 'system',
              action: 'archived',
              summary: `أرشفة تلقائية من قائمة الجاهز للنشر: ${freshCheck.reason}`,
            }),
          });
          rejectedOld += 1;
          continue;
        }
        if (isDuplicateOfPublished(rItem, publishedItems)) continue;
        queueItems = queueItems.filter((q) => q.id !== rItem.id);
        const pubAtIso = new Date().toISOString();
        const pub: NewsItem = {
          ...rItem,
          status: 'published',
          reviewReason: null,
          magazinePublishedAt: rItem.magazinePublishedAt || pubAtIso,
          publishMethod: 'auto',
          updatedAt: pubAtIso,
          revisions: appendItemRevision(rItem, {
            at: pubAtIso,
            actor: 'system',
            action: 'published',
            summary: 'نشر تلقائي من قائمة الجاهز للنشر بعد التحقق من شرط الـ24 ساعة.',
          }),
        };
        publishedItems.unshift(pub);
        published += 1;
        publishedTodayCount += 1;
      }
    }

    /* ==========================================================================
     * PHASE 3: PERIODIC IN-PLACE MEDIA BACKFILL FOR PUBLISHED ITEMS
     * NEVER re-publishes, NEVER duplicates, NEVER edits text, slug, or original date!
     * ========================================================================== */
    if (!leaseLost && backfillLimit > 0 && publishedItems.length > 0 && hasTimeLeft(12_000)) {
      const candidatesForBackfill = selectItemsForMediaBackfill(publishedItems, {
        limit: backfillLimit,
        nowMs,
      });

      const backfillBatch =
        mediaFinderFn === findMissingMediaForNewsItem
          ? await runBatchedMediaBackfill(candidatesForBackfill, env, {
              nowMs,
              concurrency: 2,
              perItemTimeoutMs: 14_000,
            })
          : await Promise.all(
              candidatesForBackfill.map(async (pubItem) => ({
                pubItem,
                found: await mediaFinderFn(pubItem, env, { nowMs }),
              }))
            );

      for (const { pubItem, found } of backfillBatch) {
        backfillChecked += 1;
        try {
          const applied = applyFoundMediaToItem(pubItem, found, nowMs);

          const idx = publishedItems.findIndex((p) => p.id === pubItem.id);
          if (idx === -1) continue;

          if (applied.imageAdded || applied.videoAdded || applied.galleryAddedCount > 0) {
            if (applied.imageAdded) backfilledImages += 1;
            if (applied.videoAdded) backfilledVideos += 1;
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
            publishedItems[idx] = applied.item;
            logs = appendNewsLog(logs, {
              level: 'info',
              stage: 'media_search',
              sourceName: pubItem.sourceName,
              message: `استكمال وسائط الخبر المنشور «${pubItem.title.slice(0, 44)}»: ${applied.imageAdded ? 'صورة ' : ''}${applied.videoAdded ? 'فيديو ' : ''}(${found.imageMatchReason || found.addedVideos[0]?.matchReason || 'موثّق'}).`,
            });
          } else {
            publishedItems[idx] = applied.item;
            backfillNoMatch += 1;
            if (found.error) {
              logs = appendNewsLog(logs, {
                level: 'warning',
                stage: 'media_search',
                sourceName: pubItem.sourceName,
                message: `تعذّر استكمال وسائط «${pubItem.title.slice(0, 42)}»: ${found.error}`,
              });
            }
          }
        } catch (err) {
          backfillNoMatch += 1;
          logs = appendNewsLog(logs, {
            level: 'warning',
            stage: 'media_search',
            sourceName: pubItem.sourceName,
            message: `خطأ أثناء البحث عن وسائط «${pubItem.title.slice(0, 42)}»: ${err instanceof Error ? err.message : ''}`,
          });
        }
      }
    }

    const pendingAiTotal = queueItems.filter((i) => i.status === 'pending_ai').length;
    const waitingForProviderTotal = queueItems.filter(
      (i) => i.status === 'pending_ai' && !i.aiProcessed && Boolean(i.nextRetryAt)
    ).length;
    const finishedAtIso = new Date().toISOString();
    const summaryMsg = `فحص ${sourcesChecked} مصدر (نجح ${sourcesSucceeded} / تعثّر ${sourcesFailed}) · مكتشف ${discovered} · مقبول زمنياً ${timeAccepted} · مرفوض قديم ${rejectedOld} · بلا تاريخ ${rejectedNoDate} · مكرر ${duplicatesSkipped} · نصوص كاملة ${fullTextFetched} · فيديوهات ${videosFound} · عولج ${processed} (Gemini: ${geminiProcessed} / Cloudflare: ${cloudflareProcessed})${recoveredStuck > 0 ? ` · استعادة عالق ${recoveredStuck}` : ''} · أغلفة مجهّزة ${coversPrepared} · نُشر ${published} · للمراجعة ${sentToReview} · استكمال وسائط (صور ${backfilledImages} / فيديو ${backfilledVideos}) · في الانتظار ${pendingAiTotal}${errors > 0 ? ` · أخطاء ${errors}` : ''}.`;

    logs = appendNewsLog(logs, {
      level: errors > 0 ? 'warning' : 'info',
      stage: trigger === 'cron' ? 'cron' : 'publish',
      message: summaryMsg,
    });

    const metrics: NewsLastRunMetrics = {
      at: nowIso,
      finishedAt: finishedAtIso,
      trigger,
      sourcesChecked,
      sourcesSucceeded,
      sourcesFailed,
      discovered,
      timeAccepted,
      rejectedOld,
      rejectedNoDate,
      rejectedFuture,
      duplicates: duplicatesSkipped,
      filteredOut,
      queuedForAi,
      processed,
      geminiProcessed,
      cloudflareProcessed,
      geminiErrors,
      cloudflareErrors,
      recoveredStuck,
      waitingForProvider: waitingForProviderTotal,
      coversPrepared,
      coverErrors,
      published,
      sentToReview,
      pendingAi: pendingAiTotal,
      errors,
      avgProcessingMs:
        processingDurationsMs.length > 0
          ? Math.round(processingDurationsMs.reduce((a, b) => a + b, 0) / processingDurationsMs.length)
          : undefined,
      avgPublishMs:
        publishDurationsMs.length > 0
          ? Math.round(publishDurationsMs.reduce((a, b) => a + b, 0) / publishDurationsMs.length)
          : undefined,
      fullTextFetched,
      fullTextFailed,
      videosFound,
      videosEmbeddable,
      imagesAndVideos,
      mediaFailed,
      backfillChecked,
      backfilledImages,
      backfilledVideos,
      backfillNoMatch,
      cutoffDisplay: cutoffInfo.cutoffDisplay,
      iraqNowDisplay: iraqNow.display,
      searchFallbackStatus,
      errorMessages,
    };

    const allSourcesFailed =
      (mode === 'full' || mode === 'ingest_only') &&
      sourcesChecked > 0 &&
      sourcesSucceeded === 0 &&
      queuedForAi === 0 &&
      processed === 0 &&
      published === 0;

    const historyEntry: NewsRunHistoryEntry = {
      id: `nr-${nowMs.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso,
      finishedAt: finishedAtIso,
      trigger,
      ok: !allSourcesFailed,
      sourcesChecked,
      sourcesSucceeded,
      sourcesFailed,
      discovered,
      timeAccepted,
      rejectedOld,
      rejectedNoDate,
      rejectedFuture,
      duplicates: duplicatesSkipped,
      queuedForAi,
      processed,
      geminiProcessed,
      cloudflareProcessed,
      geminiErrors,
      cloudflareErrors,
      recoveredStuck,
      waitingForProvider: waitingForProviderTotal,
      coversPrepared,
      coverErrors,
      published,
      sentToReview,
      pendingAi: pendingAiTotal,
      errors,
      avgProcessingMs:
        processingDurationsMs.length > 0
          ? Math.round(processingDurationsMs.reduce((a, b) => a + b, 0) / processingDurationsMs.length)
          : undefined,
      avgPublishMs:
        publishDurationsMs.length > 0
          ? Math.round(publishDurationsMs.reduce((a, b) => a + b, 0) / publishDurationsMs.length)
          : undefined,
      fullTextFetched,
      fullTextFailed,
      videosFound,
      videosEmbeddable,
      imagesAndVideos,
      mediaFailed,
      backfillChecked,
      backfilledImages,
      backfilledVideos,
      backfillNoMatch,
      errorMessages,
      message: summaryMsg,
    };

    const nextRunHistory = [historyEntry, ...(queue.runHistory ?? [])].slice(0, 40);

    const didRealExecution =
      !allSourcesFailed &&
      (mode === 'full' || mode === 'ingest_only'
        ? sourcesSucceeded > 0 || processed > 0 || published > 0 || queuedForAi > 0
        : processed > 0 || published > 0 || discovered > 0);
    if (didRealExecution) {
      config.lastRunAt = nowIso;
    }
    config.lastRunSummary = summaryMsg;
    config.lastRunMetrics = metrics;

    if (leaseLost) {
      console.warn(
        `[news-pipeline] skipping final config/published/queue writes because lock lease was lost owner=${lockOwner} mode=${mode}`
      );
    } else {
      await writeNewsConfig(env, config, authCtx).catch((e) => {
        console.error('[news-pipeline] final config save failed:', e);
      });
      await writePublishedNewsItems(env, publishedItems, authCtx).catch((e) => {
        console.error('[news-pipeline] final published save failed:', e);
      });
      await writeNewsQueue(
        env,
        { items: queueItems, logs, runHistory: nextRunHistory, updatedAt: finishedAtIso },
        authCtx
      ).catch((e) => {
        console.error('[news-pipeline] final queue save failed:', e);
      });
    }

    phaseDurationMs = Date.now() - runStartedWallMs;
    const safeErrorSummary = errorMessages
      .slice(0, 3)
      .map((m) => m.replace(/AIza[0-9A-Za-z_-]{16,}/g, '[REDACTED]').replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]'));
    cycleStats = {
      discovered,
      timeAccepted,
      rejectedOld,
      rejectedNoDate,
      rejectedFuture,
      processed,
      published,
      sentToReview,
      pendingAi: pendingAiTotal,
      errors,
      sourcesFailed,
      aiEnabled: config.ai.enabled,
      cfConfigured: diagCfConfigured,
      geminiKeysTotal: diagGeminiTotal,
      geminiKeysHealthy: diagGeminiHealthy,
      geminiKeysCooling: diagGeminiCooling,
      ...(safeErrorSummary.length > 0 ? { errorSummary: safeErrorSummary } : {}),
    };
    return {
      ok: !allSourcesFailed,
      lockBackend: 'durable_object',
      lockOwner,
      lockScope,
      lockHeartbeatCount,
      durationMs: phaseDurationMs,
      trigger,
      sourcesChecked,
      sourcesSucceeded,
      sourcesFailed,
      discovered,
      timeAccepted,
      rejectedOld,
      rejectedNoDate,
      rejectedFuture,
      itemsFetched: discovered,
      filteredOut,
      duplicatesSkipped,
      queuedForAi,
      startedCount,
      processed,
      geminiProcessed,
      cloudflareProcessed,
      geminiErrors,
      cloudflareErrors,
      recoveredStuck,
      waitingForProvider: waitingForProviderTotal,
      coversPrepared,
      coverErrors,
      published,
      sentToReview,
      pendingAi: pendingAiTotal,
      errors,
      errorMessages,
      fullTextFetched,
      fullTextFailed,
      videosFound,
      videosEmbeddable,
      imagesAndVideos,
      mediaFailed,
      backfillChecked,
      backfilledImages,
      backfilledVideos,
      backfillNoMatch,
      cutoffDisplay: cutoffInfo.cutoffDisplay,
      iraqNowDisplay: iraqNow.display,
      searchFallbackStatus,
      recoveredStaleLock,
      message: summaryMsg,
    };
  } finally {
    if (!bypassLockForTest && lockToken) {
      releaseLocalLock(lockOwner);
      const releaseRes = await releasePersistentNewsLock(env, lockOwner, lockToken, { authCtx }).catch((err) => ({
        released: false,
        unavailable: true,
        reason: 'unavailable' as const,
        backend: 'durable_object' as const,
        error: err instanceof Error ? err.message : String(err),
      }));
      lockReleased = releaseRes.released;
      if (releaseRes.reason === 'expired_and_cleared' || releaseRes.reason === 'owner_mismatch_expired_cleared') {
        lockExpired = true;
      }
      if (!releaseRes.released) {
        console.error(
          JSON.stringify({
            event: 'news_pipeline_lock_release_failed',
            lockBackend: 'durable_object',
            lockOwner,
            lockScope,
            lockAcquired,
            lockHeartbeatCount,
            lockReleased: false,
            lockExpired,
            lockRecovered,
            reason: releaseRes.reason,
            error: releaseRes.error ?? 'unknown',
            durationMs: Date.now() - runStartedWallMs,
          })
        );
      } else {
        const statsObj = (cycleStats ?? {}) as Record<string, unknown>;
        const hadIssues =
          Number(statsObj.errors ?? 0) > 0 ||
          Number(statsObj.sourcesFailed ?? 0) > 0 ||
          lockExpired ||
          lockRecovered;
        if (hadIssues) {
          console.log(
            JSON.stringify({
              event: 'news_pipeline_lock_cycle_complete',
              lockBackend: 'durable_object',
              lockOwner,
              lockScope,
              lockAcquired,
              lockHeartbeatCount,
              lockReleased,
              lockExpired,
              lockRecovered,
              durationMs: Date.now() - runStartedWallMs,
              ...statsObj,
            })
          );
        }
      }
    }
  }
}

export interface PoliticalRediscoverySummary {
  ok: boolean;
  checked: number;
  rediscovered: number;
  queuedPendingAi: number;
  queuedReview: number;
  alreadyPublished: number;
  expired: number;
  blockedByCoverage: number;
  unreachable: number;
  message: string;
}

async function verifySourceUrlAlive(rawUrl: string, fetcher: typeof fetch): Promise<boolean> {
  try {
    validateSafeExternalUrl(rawUrl);
  } catch {
    return false;
  }
  const probe = async (method: 'HEAD' | 'GET') => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
      return await fetcher(rawUrl, {
        method,
        redirect: 'follow',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AlmasahaNewsroom/2.2)',
          ...(method === 'GET' ? { Range: 'bytes=0-512' } : {}),
        },
      });
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    let res = await probe('HEAD');
    if (!res.ok && (res.status === 403 || res.status === 405 || res.status === 501)) {
      res = await probe('GET');
    }
    try {
      await res.body?.cancel();
    } catch {
      // ignore
    }
    return res.ok || res.status === 206;
  } catch {
    return false;
  }
}

/**
 * Controlled rediscovery of previously rejected political news items.
 * - NEVER deletes rejection logs or bypasses editorial review rules.
 * - Re-checks freshness against current Iraq cutoff, current coverage settings,
 *   absence from publishedItems, and live reachability of the original source URL.
 * - Already-processed items return to `review` (respecting sensitive-news review);
 *   unprocessed items return to `pending_ai` for standard editorial processing.
 */
export async function rediscoverRejectedPoliticalNews(opts: {
  env: NewsRuntimeEnv;
  authCtx?: VaultAuthContext;
  limit?: number;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<PoliticalRediscoverySummary> {
  const { env, authCtx, nowMs = Date.now(), fetchImpl = fetch } = opts;
  const limit = Math.max(1, Math.min(30, opts.limit ?? 15));
  const nowIso = new Date(nowMs).toISOString();

  const [config, publishedItems, queue] = await Promise.all([
    readNewsConfig(env),
    readPublishedNewsItems(env),
    readNewsQueue(env, authCtx),
  ]);

  const queueItems = [...queue.items];
  let logs = queue.logs;

  const rejectedPolitical = queueItems
    .filter((item) => item.status === 'rejected' && item.category === 'politics')
    .sort((a, b) => Date.parse(b.publishedAt || b.fetchedAt) - Date.parse(a.publishedAt || a.fetchedAt))
    .slice(0, limit);

  let checked = 0;
  let rediscovered = 0;
  let queuedPendingAi = 0;
  let queuedReview = 0;
  let alreadyPublished = 0;
  let expired = 0;
  let blockedByCoverage = 0;
  let unreachable = 0;

  for (const item of rejectedPolitical) {
    checked += 1;

    if (isDuplicateOfPublished(item, publishedItems)) {
      alreadyPublished += 1;
      continue;
    }

    const timeDecision = evaluateIraqPublishTime(item.publishedAt, config.timeFilter, nowMs);
    if (!timeDecision.accepted) {
      expired += 1;
      continue;
    }

    const covDecision = evaluateNewsCoverage(config, {
      countryCode: item.countryCode,
      region: item.region,
      governorateId: item.governorateId,
      category: item.category,
    });
    if (covDecision.decision === 'reject') {
      blockedByCoverage += 1;
      continue;
    }

    const alive = await verifySourceUrlAlive(item.sourceUrl, fetchImpl);
    if (!alive) {
      unreachable += 1;
      continue;
    }

    const idx = queueItems.findIndex((q) => q.id === item.id);
    if (idx === -1) continue;

    // Keep prior rejection revisions untouched; append a new 'rediscovered' entry
    const sendToReview = Boolean(item.aiProcessed || config.autoPublish.requireReviewForSensitive || covDecision.decision === 'review');
    queueItems[idx] = {
      ...item,
      status: sendToReview ? 'review' : 'pending_ai',
      reviewReason: sendToReview
        ? 'أُعيد اكتشاف الخبر السياسي المرفوض سابقاً بعد التحقق من حداثته وتوفّر رابط المصدر الأصلي وبانتظار المراجعة التحريرية.'
        : null,
      lastError: null,
      nextRetryAt: null,
      updatedAt: nowIso,
      revisions: appendItemRevision(item, {
        at: nowIso,
        actor: 'system',
        action: 'rediscovered',
        summary: `إعادة اكتشاف خبر سياسي مرفوض سابقاً (${sendToReview ? 'أُرسل للمراجعة' : 'أُعيد لقائمة المعالجة'}) مع الاحتفاظ بسجل الرفض السابق.`,
      }),
    };

    rediscovered += 1;
    if (sendToReview) queuedReview += 1;
    else queuedPendingAi += 1;
  }

  const message =
    checked === 0
      ? 'لا توجد أخبار سياسية مرفوضة حالياً ضمن قائمة الانتظار.'
      : `فُحص ${checked} خبر سياسي مرفوض سابقاً: أُعيد اكتشاف ${rediscovered} (${queuedReview} للمراجعة · ${queuedPendingAi} للمعالجة) · منشور مسبقاً ${alreadyPublished} · خارج النطاق الزمني ${expired} · مرفوض من التغطية ${blockedByCoverage} · رابط غير متاح ${unreachable}.`;

  logs = appendNewsLog(logs, {
    level: rediscovered > 0 ? 'info' : 'warning',
    stage: 'config',
    message,
  });

  await writeNewsQueue(env, { ...queue, items: queueItems, logs, updatedAt: nowIso }, authCtx);

  return {
    ok: true,
    checked,
    rediscovered,
    queuedPendingAi,
    queuedReview,
    alreadyPublished,
    expired,
    blockedByCoverage,
    unreachable,
    message,
  };
}

