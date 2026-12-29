/**
 * Autonomous ALMASAHA NEWSROOM — Strictly Decoupled Two-Phase Pipeline:
 *
 * PHASE 1 (INGEST — NEVER blocked by Gemini):
 *   Fetch all active RSS sources in parallel (one failing source never stops others)
 *   + Optional real search fallback (GNews / NewsAPI when configured)
 *   -> Strict Iraq (Asia/Baghdad) original publish date/time verification
 *      (rejects missing pubDate, previous days, before cutoff, and fake future dates)
 *   -> Central deduplication (canonical URL + GUID hash + SHA-256 content fingerprint
 *      + Arabic token Jaccard similarity >= 0.70, attaching extra sources to additionalSources[])
 *   -> Pre-AI geographic & category coverage check
 *   -> Save all eligible items safely into `Gemini Processing Queue` (`status: 'pending_ai'`)
 *
 * PHASE 2 (GEMINI PROCESSING QUEUE — completely independent):
 *   Reads eligible `pending_ai` items using editorial round-robin balancing
 *   (prevents politics/security from dominating the queue)
 *   -> Sends to Gemini with retry + exponential backoff + automatic model fallback
 *   -> On success: preserves ORIGINAL publishedAt/publishedAtIraq, applies post-AI coverage,
 *      routes to published / review / rejected
 *   -> On transient failure (503/429/5xx): keeps item SAFELY in `pending_ai` with backoff
 *      `nextRetryAt` so it automatically resumes when Gemini recovers without re-fetching!
 */

import {
  computeArabicSimilarity,
  detectCategoryFromText,
  detectCountryFromText,
  detectIraqGovernorateFromText,
  detectSubcategoryFromText,
  evaluateIraqPublishTime,
  evaluateNewsCoverage,
  getCountryNameAr,
  getGovernorateNameAr,
  getIraqNowInfo,
  isSourceMatchingCoverage,
  normalizeArabicText,
  normalizeCanonicalUrl,
  resolveCutoffMs,
  roundRobinBalanceByCategory,
  slugifyNewsTitle,
  type NewsAdditionalSource,
  type NewsItem,
  type NewsLastRunMetrics,
} from '../../../src/lib/newsTypes.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  NewsGeminiError,
  processNewsItemWithGemini,
  type NewsGeminiCaller,
} from './newsAIService.ts';
import {
  fetchRssSource,
  fetchSearchFallbackNews,
  type ParsedRssItem,
} from './rss.ts';
import {
  appendNewsLog,
  getSearchProviderStatus,
  readNewsConfig,
  readNewsQueue,
  readPublishedNewsItems,
  resolveNewsGeminiCredential,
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

export interface PipelineRunSummary {
  ok: boolean;
  trigger: 'manual' | 'cron' | 'retry_queue';
  sourcesChecked: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  rejectedFuture: number;
  itemsFetched: number;
  filteredOut: number;
  duplicatesSkipped: number;
  queuedForAi: number;
  processed: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  errors: number;
  cutoffDisplay: string;
  iraqNowDisplay: string;
  searchFallbackStatus: string;
  message: string;
}

export interface RssFetcherFn {
  (url: string, opts?: { maxItems?: number; timeoutMs?: number }): ReturnType<typeof fetchRssSource>;
}

function attachAdditionalSource(
  target: NewsItem,
  extra: NewsAdditionalSource
): boolean {
  const existing = target.additionalSources ?? [];
  const normExtraUrl = normalizeCanonicalUrl(extra.url);
  if (normalizeCanonicalUrl(target.sourceUrl) === normExtraUrl) return false;
  if (existing.some((s) => normalizeCanonicalUrl(s.url) === normExtraUrl || s.name === extra.name)) {
    return false;
  }
  target.additionalSources = [...existing, extra].slice(0, 10);
  target.updatedAt = new Date().toISOString();
  return true;
}

export async function runNewsPipeline(opts: {
  env: NewsRuntimeEnv;
  trigger: 'manual' | 'cron' | 'retry_queue';
  mode?: 'full' | 'ingest_only' | 'retry_queue';
  geminiCaller?: NewsGeminiCaller;
  rssFetcher?: RssFetcherFn;
  authCtx?: VaultAuthContext;
  nowMs?: number;
  forceRetryAll?: boolean;
  maxRetriesPerModel?: number;
  baseBackoffMs?: number;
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
  } = opts;

  const config = await readNewsConfig(env);
  const queue = await readNewsQueue(env, authCtx);
  let logs = queue.logs;
  const iraqNow = getIraqNowInfo(nowMs);
  const cutoffInfo = resolveCutoffMs(config.timeFilter, nowMs);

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
      published: 0,
      sentToReview: 0,
      pendingAi: queue.items.filter((i) => i.status === 'pending_ai').length,
      errors: 0,
      cutoffDisplay: cutoffInfo.cutoffDisplay,
      iraqNowDisplay: iraqNow.display,
      searchFallbackStatus: 'skipped',
      message: 'محرك الأخبار متوقف حالياً.',
    };
  }

  let publishedItems = await readPublishedNewsItems(env);
  let queueItems = [...queue.items];

  let sourcesChecked = 0;
  let discovered = 0;
  let timeAccepted = 0;
  let rejectedOld = 0;
  let rejectedNoDate = 0;
  let rejectedFuture = 0;
  let filteredOut = 0;
  let duplicatesSkipped = 0;
  let queuedForAi = 0;
  let processed = 0;
  let published = 0;
  let sentToReview = 0;
  let errors = 0;
  let searchFallbackStatus = 'unconfigured';

  // Index existing items for central deduplication (URL + GUID hash + Content Fingerprint + Title)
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
   * PHASE 1: INDEPENDENT INGESTION (RSS + Optional Search Fallback)
   * Never depends on Gemini availability!
   * ========================================================================== */
  if (mode !== 'retry_queue') {
    const activeSources = config.sources.filter((s) => isSourceMatchingCoverage(config, s));

    // Fetch all active RSS sources safely in parallel (one failure never blocks others)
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
        errors += 1;
        logs = appendNewsLog(logs, {
          level: 'error',
          stage: 'rss',
          sourceName: source.name,
          httpStatus: res.httpStatus,
          message: res.error || 'تعذّر الاتصال بمصدر RSS.',
        });
        continue;
      }

      source.lastStatus = 'ok';
      source.lastSuccessAt = nowIso;
      source.lastError = null;
      source.lastItemCount = res.items.length;
      source.lastAcceptedCount = 0;
      discovered += res.items.length;

      for (const rawItem of res.items) {
        candidates.push({
          sourceId: source.id,
          sourceName: rawItem.sourceNameOverride || source.name,
          sourceCountryCode: source.countryCode,
          sourceRegion: source.region,
          sourceCategories: source.categories,
          item: rawItem,
          onAccepted: () => {
            source.lastAcceptedCount = (source.lastAcceptedCount ?? 0) + 1;
          },
        });
      }
    }

    // Optional real search provider fallback (honestly reports unconfigured if no key)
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

    // Validate time, deduplicate, filter coverage, and enqueue eligible items
    for (const cand of candidates) {
      const rawItem = cand.item;

      // 1. STRICT Iraq (Asia/Baghdad) publish date/time verification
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

      // 2. Central deduplication (URL + GUID hash + Content Fingerprint + Arabic Similarity)
      const canonicalUrl = normalizeCanonicalUrl(rawItem.link);
      const guidHash = await sha256Hex(rawItem.guid || canonicalUrl || rawItem.title, 16);
      const normTitle = normalizeArabicText(rawItem.title);
      const fpInput = `${normTitle}|${normalizeArabicText(rawItem.description || rawItem.content).slice(0, 180)}`;
      const contentFingerprint = await sha256Hex(fpInput, 16);

      const dupTarget =
        urlIndex.get(canonicalUrl) ||
        guidIndex.get(guidHash) ||
        fpIndex.get(contentFingerprint) ||
        allKnownItems().find(
          (t) =>
            computeArabicSimilarity(t.originalTitle, rawItem.title) >= 0.7 ||
            computeArabicSimilarity(t.title, rawItem.title) >= 0.72
        );

      if (dupTarget) {
        duplicatesSkipped += 1;
        attachAdditionalSource(dupTarget, {
          name: cand.sourceName,
          url: rawItem.link,
          publishedAt: timeDecision.publishedAtIso,
        });
        continue;
      }

      // 3. Deterministic category, subcategory & geography pre-classification
      const combinedText = `${rawItem.title} ${rawItem.description} ${rawItem.content}`;
      const detectedGov = detectIraqGovernorateFromText(combinedText);
      const detectedCountry = detectCountryFromText(combinedText, cand.sourceCountryCode);
      const detectedCategory = detectCategoryFromText(combinedText, cand.sourceCategories);
      const detectedSubcategory = detectSubcategoryFromText(detectedCategory, combinedText);

      const preCov = evaluateNewsCoverage(config, {
        countryCode: detectedCountry?.code ?? null,
        region: detectedCountry?.region ?? 'unknown',
        governorateId: detectedGov?.id ?? null,
        category: detectedCategory,
      });

      if (preCov.decision === 'reject') {
        filteredOut += 1;
        continue;
      }

      cand.onAccepted?.();

      const id = `news-${nowMs.toString(36)}-${guidHash.slice(0, 8)}`;
      const slug = slugifyNewsTitle(rawItem.title, guidHash.slice(0, 6));
      const newItem: NewsItem = {
        id,
        slug,
        title: rawItem.title,
        summary: rawItem.description.slice(0, 320) || rawItem.title,
        body: rawItem.content || rawItem.description || rawItem.title,
        category: detectedCategory,
        subcategory: detectedSubcategory,
        countryCode: detectedCountry?.code ?? null,
        countryNameAr: getCountryNameAr(detectedCountry?.code ?? null),
        region: detectedCountry?.region ?? 'unknown',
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
        imageUrl: rawItem.imageUrl,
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
      };

      queueItems.unshift(newItem);
      urlIndex.set(canonicalUrl, newItem);
      guidIndex.set(guidHash, newItem);
      fpIndex.set(contentFingerprint, newItem);
      queuedForAi += 1;
    }

    // Re-verify existing pending_ai queue wasn't polluted
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: 'time',
      message: `المرحلة 1 (الجلب والتحقق): مكتشف ${discovered} · مقبول زمنياً ${timeAccepted} · مرفوض قديم ${rejectedOld} · مرفوض بلا تاريخ ${rejectedNoDate} · مكرر مدموج ${duplicatesSkipped} · أضيف لقائمة Gemini ${queuedForAi}.`,
    });
  }

  /* ==========================================================================
   * PHASE 2: GEMINI PROCESSING QUEUE (Decoupled + Editorial Round-Robin Balance)
   * ========================================================================== */
  if (mode !== 'ingest_only') {
    let geminiCred: Awaited<ReturnType<typeof resolveNewsGeminiCredential>> = null;
    if (config.ai.enabled) {
      try {
        geminiCred = await resolveNewsGeminiCredential(env, authCtx);
      } catch {
        geminiCred = null;
      }
    }

    const pendingCandidatesRaw = queueItems.filter((i) => {
      if (i.status !== 'pending_ai') return false;
      if (forceRetryAll) return true;
      if (i.nextRetryAt && Date.parse(i.nextRetryAt) > nowMs) return false;
      return i.aiAttempts < 8;
    });

    // Apply editorial round-robin balancing so politics never monopolizes the queue
    const pendingCandidates = config.autoPublish.editorialBalance
      ? roundRobinBalanceByCategory(pendingCandidatesRaw)
      : pendingCandidatesRaw;

    if (!config.ai.enabled) {
      logs = appendNewsLog(logs, {
        level: 'warning',
        stage: 'ai',
        message: 'محرك Gemini متوقف من الإعدادات. بقيت الأخبار المؤهلة محفوظة بأمان داخل Gemini Processing Queue.',
      });
    } else if (!geminiCred || !geminiCred.enabled) {
      const msg =
        'لم يُعثر على مفتاح Gemini في خزنة غرفة الأخبار ولا في متغيرات البيئة (NEWS_GEMINI_API_KEY / GEMINI_API_KEY). بقيت الأخبار محفوظة بأمان داخل Gemini Processing Queue.';
      logs = appendNewsLog(logs, { level: 'warning', stage: 'ai', message: msg });
      for (const item of pendingCandidates) {
        if (!item.lastError) {
          item.lastError = msg;
          item.updatedAt = nowIso;
        }
      }
    } else {
      const budget = Math.max(1, config.autoPublish.maxItemsPerRun || 12);
      for (const item of pendingCandidates.slice(0, budget)) {
        try {
          const draft = await processNewsItemWithGemini(
            {
              apiKey: geminiCred.apiKey,
              model: geminiCred.model,
              fallbackModels: geminiCred.fallbackModels,
              sourceName: item.sourceName,
              originalTitle: item.originalTitle,
              originalText: item.body || item.summary || item.originalTitle,
              sourceCountryCode: item.countryCode || 'GLOBAL',
              sourceRegion: item.region === 'unknown' ? 'global' : item.region,
              maxRetriesPerModel,
              baseBackoffMs,
            },
            geminiCaller
          );

          processed += 1;

          const postCov = evaluateNewsCoverage(config, {
            countryCode: draft.countryCode,
            region: draft.region,
            governorateId: draft.governorateId,
            category: draft.category,
          });

          const itemIsSensitive =
            draft.isSensitive || config.coverage.sensitiveCategories.includes(draft.category);

          // CRITICAL: Always preserve ORIGINAL publishedAt & publishedAtIraq!
          const updated: NewsItem = {
            ...item,
            title: draft.title,
            summary: draft.summary,
            body: draft.body,
            slug: slugifyNewsTitle(draft.title, item.sourceGuidHash.slice(0, 6)),
            category: draft.category,
            subcategory: draft.subcategory,
            countryCode: draft.countryCode,
            countryNameAr: getCountryNameAr(draft.countryCode),
            region: draft.region,
            governorateId: draft.governorateId,
            governorateNameAr: getGovernorateNameAr(draft.governorateId),
            keywords: draft.keywords,
            isSensitive: itemIsSensitive,
            aiProcessed: true,
            aiModel: draft.usedModel,
            aiAttempts: item.aiAttempts + 1,
            lastError: null,
            lastHttpStatus: 200,
            nextRetryAt: null,
            publishedAt: item.publishedAt,
            publishedAtIraq: item.publishedAtIraq,
            updatedAt: new Date().toISOString(),
          };

          queueItems = queueItems.filter((q) => q.id !== item.id);

          if (postCov.decision === 'reject') {
            updated.status = 'rejected';
            updated.reviewReason = postCov.reason;
            queueItems.unshift(updated);
            filteredOut += 1;
            continue;
          }

          const needsReview =
            postCov.decision === 'review' ||
            draft.requiresReview ||
            !draft.factualCheckOk ||
            (config.autoPublish.requireReviewForSensitive && itemIsSensitive) ||
            !config.autoPublish.autoPublishNormal;

          if (needsReview) {
            updated.status = 'review';
            updated.reviewReason =
              postCov.reason ||
              draft.reviewReason ||
              (itemIsSensitive
                ? 'خبر حساس (سياسة/أمن) بانتظار المراجعة البشرية.'
                : 'بانتظار اعتماد المحرر قبل النشر.');
            queueItems.unshift(updated);
            sentToReview += 1;
          } else {
            updated.status = 'published';
            updated.reviewReason = null;
            publishedItems.unshift(updated);
            published += 1;
          }
        } catch (err) {
          const httpStatus = err instanceof NewsGeminiError ? err.httpStatus : null;
          const retryable = err instanceof NewsGeminiError ? err.retryable : true;
          const errMsg = err instanceof Error ? err.message : 'فشلت معالجة الخبر عبر Gemini.';
          item.aiAttempts += 1;
          item.lastHttpStatus = httpStatus;
          item.lastError = errMsg;
          item.updatedAt = new Date().toISOString();
          // Exponential backoff schedule before auto-retry (1m, 2m, 5m, 10m...)
          const backoffMinutes = Math.min(30, Math.pow(2, Math.max(0, item.aiAttempts - 1)));
          item.nextRetryAt = retryable
            ? new Date(Date.now() + backoffMinutes * 60_000).toISOString()
            : null;
          errors += 1;

          logs = appendNewsLog(logs, {
            level: 'error',
            stage: 'ai',
            sourceName: item.sourceName,
            httpStatus: httpStatus ?? undefined,
            message: `بقي الخبر «${item.originalTitle.slice(0, 55)}» في قائمة انتظار Gemini: ${errMsg}`,
          });

          // If quota/service unavailable hits globally, stop burning attempts on remaining items this cycle
          if (httpStatus === 503 || httpStatus === 429 || httpStatus === 401 || httpStatus === 403) {
            logs = appendNewsLog(logs, {
              level: 'warning',
              stage: 'ai',
              httpStatus,
              message: `توقفت معالجة بقية قائمة الانتظار مؤقتاً بسبب استجابة Gemini (HTTP ${httpStatus}). ستُستأنف تلقائياً دون إعادة الجلب.`,
            });
            break;
          }
        }
      }
    }
  }

  // Balance public published order lightly while keeping recency priority
  const pendingAiTotal = queueItems.filter((i) => i.status === 'pending_ai').length;
  const summaryMsg = `فحص ${sourcesChecked} مصدر · مكتشف ${discovered} · مقبول زمنياً ${timeAccepted} · مرفوض قديم ${rejectedOld} · بلا تاريخ ${rejectedNoDate} · مكرر ${duplicatesSkipped} · عولج بـ Gemini ${processed} · نُشر ${published} · للمراجعة ${sentToReview} · في الانتظار ${pendingAiTotal}${errors > 0 ? ` · أخطاء ${errors}` : ''}.`;

  logs = appendNewsLog(logs, {
    level: errors > 0 ? 'warning' : 'info',
    stage: trigger === 'cron' ? 'cron' : 'publish',
    message: summaryMsg,
  });

  const metrics: NewsLastRunMetrics = {
    at: nowIso,
    trigger,
    sourcesChecked,
    discovered,
    timeAccepted,
    rejectedOld,
    rejectedNoDate,
    rejectedFuture,
    duplicates: duplicatesSkipped,
    filteredOut,
    queuedForAi,
    processed,
    published,
    sentToReview,
    pendingAi: pendingAiTotal,
    errors,
    cutoffDisplay: cutoffInfo.cutoffDisplay,
    iraqNowDisplay: iraqNow.display,
    searchFallbackStatus,
  };

  config.lastRunAt = nowIso;
  config.lastRunSummary = summaryMsg;
  config.lastRunMetrics = metrics;

  await writeNewsConfig(env, config, authCtx);
  await writePublishedNewsItems(env, publishedItems, authCtx);
  await writeNewsQueue(env, { items: queueItems, logs, updatedAt: nowIso }, authCtx);

  return {
    ok: true,
    trigger,
    sourcesChecked,
    discovered,
    timeAccepted,
    rejectedOld,
    rejectedNoDate,
    rejectedFuture,
    itemsFetched: discovered,
    filteredOut,
    duplicatesSkipped,
    queuedForAi,
    processed,
    published,
    sentToReview,
    pendingAi: pendingAiTotal,
    errors,
    cutoffDisplay: cutoffInfo.cutoffDisplay,
    iraqNowDisplay: iraqNow.display,
    searchFallbackStatus,
    message: summaryMsg,
  };
}
