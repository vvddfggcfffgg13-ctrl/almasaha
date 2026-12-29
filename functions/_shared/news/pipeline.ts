/**
 * Autonomous ALMASAHA NEWS processing pipeline:
 *   RSS Sources -> Geographic & Category Pre-Filter -> Verification -> Deduplication
 *   -> Isolated News Gemini AI Engine -> Strict Post-AI Coverage Check
 *   -> Human Review (sensitive / uncertain) OR Auto-Publish -> Save
 */

import {
  computeArabicSimilarity,
  detectCategoryFromText,
  detectCountryFromText,
  detectIraqGovernorateFromText,
  evaluateNewsCoverage,
  getCountryNameAr,
  getGovernorateNameAr,
  isSourceMatchingCoverage,
  slugifyNewsTitle,
  type NewsItem,
} from '../../../src/lib/newsTypes.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import {
  processNewsItemWithGemini,
  type NewsGeminiCaller,
} from './newsAIService.ts';
import { fetchRssSource } from './rss.ts';
import {
  appendNewsLog,
  readNewsConfig,
  readNewsQueue,
  readPublishedNewsItems,
  resolveNewsGeminiCredential,
  writeNewsConfig,
  writeNewsQueue,
  writePublishedNewsItems,
  type NewsRuntimeEnv,
} from './vault.ts';

async function sha256Short(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.trim().toLowerCase());
  const buf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buf))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface PipelineRunSummary {
  ok: boolean;
  trigger: 'manual' | 'cron';
  sourcesChecked: number;
  itemsFetched: number;
  filteredOut: number;
  duplicatesSkipped: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  errors: number;
  message: string;
}

export async function runNewsPipeline(opts: {
  env: NewsRuntimeEnv;
  trigger: 'manual' | 'cron';
  geminiCaller?: NewsGeminiCaller;
  authCtx?: VaultAuthContext;
}): Promise<PipelineRunSummary> {
  const { env, trigger, geminiCaller, authCtx } = opts;
  const config = await readNewsConfig(env);
  const queue = await readNewsQueue(env, authCtx);
  let logs = queue.logs;

  if (!config.engineEnabled) {
    logs = appendNewsLog(logs, {
      level: 'info',
      stage: trigger === 'cron' ? 'cron' : 'rss',
      message: 'تم تخطي التشغيل لأن محرك غرفة الأخبار متوقف حالياً من الإعدادات.',
    });
    await writeNewsQueue(env, { ...queue, logs }, authCtx);
    return {
      ok: true,
      trigger,
      sourcesChecked: 0,
      itemsFetched: 0,
      filteredOut: 0,
      duplicatesSkipped: 0,
      published: 0,
      sentToReview: 0,
      pendingAi: 0,
      errors: 0,
      message: 'محرك الأخبار متوقف حالياً.',
    };
  }

  let publishedItems = await readPublishedNewsItems(env);
  let queueItems = [...queue.items];

  const activeSources = config.sources
    .filter((s) => isSourceMatchingCoverage(config, s))
    .sort((a, b) => {
      // Always prioritize Iraq sources when Iraq is in scope
      if (a.region === 'iraq' && b.region !== 'iraq') return -1;
      if (a.region !== 'iraq' && b.region === 'iraq') return 1;
      return 0;
    });

  let geminiCred: { apiKey: string; model: string; enabled: boolean } | null = null;
  if (config.ai.enabled) {
    try {
      geminiCred = await resolveNewsGeminiCredential(env, authCtx);
    } catch {
      geminiCred = null;
    }
  }

  const existingHashes = new Set<string>([
    ...publishedItems.map((i) => i.sourceGuidHash),
    ...queueItems.map((i) => i.sourceGuidHash),
  ]);
  const existingTitles = [
    ...publishedItems.map((i) => i.title),
    ...publishedItems.map((i) => i.originalTitle),
    ...queueItems.map((i) => i.originalTitle),
  ];

  let sourcesChecked = 0;
  let itemsFetched = 0;
  let filteredOut = 0;
  let duplicatesSkipped = 0;
  let published = 0;
  let sentToReview = 0;
  let pendingAi = 0;
  let errors = 0;
  let processedBudget = config.autoPublish.maxItemsPerRun || 10;

  // Retry previously pending_ai items first when Gemini is ready
  if (geminiCred && geminiCred.enabled && config.autoPublish.retryOnAiFailure) {
    const retryCandidates = queueItems.filter((i) => i.status === 'pending_ai' && i.aiAttempts < 3);
    for (const item of retryCandidates) {
      if (processedBudget <= 0) break;
      processedBudget -= 1;
      try {
        const draft = await processNewsItemWithGemini(
          {
            apiKey: geminiCred.apiKey,
            model: geminiCred.model,
            sourceName: item.sourceName,
            originalTitle: item.originalTitle,
            originalText: item.body || item.summary || item.originalTitle,
            sourceCountryCode: item.countryCode || 'GLOBAL',
            sourceRegion: item.region === 'unknown' ? 'global' : item.region,
          },
          geminiCaller
        );

        const cov = evaluateNewsCoverage(config, {
          countryCode: draft.countryCode,
          region: draft.region,
          governorateId: draft.governorateId,
          category: draft.category,
        });

        const updated: NewsItem = {
          ...item,
          title: draft.title,
          summary: draft.summary,
          body: draft.body,
          category: draft.category,
          countryCode: draft.countryCode,
          countryNameAr: getCountryNameAr(draft.countryCode),
          region: draft.region,
          governorateId: draft.governorateId,
          governorateNameAr: getGovernorateNameAr(draft.governorateId),
          keywords: draft.keywords,
          isSensitive: draft.isSensitive || config.coverage.sensitiveCategories.includes(draft.category),
          aiProcessed: true,
          aiModel: geminiCred.model,
          aiAttempts: item.aiAttempts + 1,
          lastError: null,
          updatedAt: new Date().toISOString(),
        };

        queueItems = queueItems.filter((q) => q.id !== item.id);
        if (cov.decision === 'reject') {
          updated.status = 'rejected';
          updated.reviewReason = cov.reason;
          queueItems.unshift(updated);
          filteredOut += 1;
        } else {
          const needsReview =
            cov.decision === 'review' ||
            draft.requiresReview ||
            !draft.factualCheckOk ||
            (config.autoPublish.requireReviewForSensitive && updated.isSensitive) ||
            !config.autoPublish.autoPublishNormal;
          if (needsReview) {
            updated.status = 'review';
            updated.reviewReason = cov.reason || draft.reviewReason || 'يحتاج مراجعة بشرية قبل النشر.';
            queueItems.unshift(updated);
            sentToReview += 1;
          } else {
            updated.status = 'published';
            updated.reviewReason = null;
            updated.publishedAt = new Date().toISOString();
            publishedItems.unshift(updated);
            published += 1;
          }
        }
      } catch (err) {
        item.aiAttempts += 1;
        item.lastError = err instanceof Error ? err.message : 'فشل معالجة الخبر عبر Gemini.';
        item.updatedAt = new Date().toISOString();
        errors += 1;
        logs = appendNewsLog(logs, {
          level: 'error',
          stage: 'ai',
          sourceName: item.sourceName,
          message: `فشلت إعادة معالجة «${item.originalTitle.slice(0, 60)}»: ${item.lastError}`,
        });
      }
    }
  }

  // Fetch active RSS sources matching coverage
  for (const source of activeSources) {
    sourcesChecked += 1;
    const res = await fetchRssSource(source.url, { maxItems: 12, timeoutMs: 11_000 });
    const nowIso = new Date().toISOString();
    source.lastFetchedAt = nowIso;
    source.lastLatencyMs = res.latencyMs;

    if (!res.ok) {
      source.lastStatus = 'error';
      source.lastError = res.error;
      errors += 1;
      logs = appendNewsLog(logs, {
        level: 'error',
        stage: 'rss',
        sourceName: source.name,
        message: res.error || 'تعذّر الاتصال بمصدر RSS.',
      });
      continue;
    }

    source.lastStatus = 'ok';
    source.lastError = null;
    source.lastItemCount = res.items.length;
    itemsFetched += res.items.length;

    for (const rawItem of res.items) {
      if (processedBudget <= 0) break;

      const guidHash = await sha256Short(rawItem.guid || rawItem.link || rawItem.title);
      if (existingHashes.has(guidHash)) {
        duplicatesSkipped += 1;
        continue;
      }

      // Title similarity deduplication (>= 0.72 Arabic Jaccard)
      const isDuplicateTitle = existingTitles.some(
        (t) => computeArabicSimilarity(t, rawItem.title) >= 0.72
      );
      if (isDuplicateTitle) {
        duplicatesSkipped += 1;
        existingHashes.add(guidHash);
        continue;
      }

      const combinedText = `${rawItem.title} ${rawItem.description} ${rawItem.content}`;
      const detectedGov = detectIraqGovernorateFromText(combinedText);
      const detectedCountry = detectCountryFromText(combinedText, source.countryCode);
      const detectedCategory = detectCategoryFromText(combinedText, source.categories);

      // Strict pre-AI filter to save API quota and prevent out-of-scope news from ever entering
      const preCov = evaluateNewsCoverage(config, {
        countryCode: detectedCountry?.code ?? null,
        region: detectedCountry?.region ?? 'unknown',
        governorateId: detectedGov?.id ?? null,
        category: detectedCategory,
      });

      if (preCov.decision === 'reject') {
        filteredOut += 1;
        existingHashes.add(guidHash);
        continue;
      }

      existingHashes.add(guidHash);
      existingTitles.push(rawItem.title);
      processedBudget -= 1;

      const id = `news-${Date.now().toString(36)}-${guidHash.slice(0, 6)}`;
      const slug = slugifyNewsTitle(rawItem.title, guidHash.slice(0, 6));
      const baseItem: NewsItem = {
        id,
        slug,
        title: rawItem.title,
        summary: rawItem.description.slice(0, 320) || rawItem.title,
        body: rawItem.content || rawItem.description || rawItem.title,
        category: detectedCategory,
        countryCode: detectedCountry?.code ?? null,
        countryNameAr: getCountryNameAr(detectedCountry?.code ?? null),
        region: detectedCountry?.region ?? 'unknown',
        governorateId: detectedGov?.id ?? null,
        governorateNameAr: detectedGov?.nameAr ?? null,
        keywords: [],
        sourceName: source.name,
        sourceUrl: rawItem.link,
        sourceGuidHash: guidHash,
        sourceId: source.id,
        originalTitle: rawItem.title,
        imageUrl: rawItem.imageUrl,
        status: 'pending_ai',
        reviewReason: null,
        isSensitive: config.coverage.sensitiveCategories.includes(detectedCategory),
        aiProcessed: false,
        aiModel: null,
        aiAttempts: 0,
        lastError: null,
        publishedAt: rawItem.pubDate,
        fetchedAt: nowIso,
        updatedAt: nowIso,
      };

      // If Gemini is disabled or missing key, NEVER publish incomplete raw copy!
      if (!config.ai.enabled || !geminiCred || !geminiCred.enabled) {
        baseItem.status = 'pending_ai';
        baseItem.lastError = !config.ai.enabled
          ? 'محرك Gemini للأخبار متوقف من الإعدادات.'
          : 'مفتاح Gemini للأخبار غير مضاف بعد.';
        queueItems.unshift(baseItem);
        pendingAi += 1;
        continue;
      }

      try {
        const draft = await processNewsItemWithGemini(
          {
            apiKey: geminiCred.apiKey,
            model: geminiCred.model,
            sourceName: source.name,
            originalTitle: rawItem.title,
            originalText: rawItem.content || rawItem.description || rawItem.title,
            sourceCountryCode: source.countryCode,
            sourceRegion: source.region,
          },
          geminiCaller
        );

        const postCov = evaluateNewsCoverage(config, {
          countryCode: draft.countryCode,
          region: draft.region,
          governorateId: draft.governorateId,
          category: draft.category,
        });

        const itemIsSensitive =
          draft.isSensitive || config.coverage.sensitiveCategories.includes(draft.category);

        const processed: NewsItem = {
          ...baseItem,
          title: draft.title,
          summary: draft.summary,
          body: draft.body,
          slug: slugifyNewsTitle(draft.title, guidHash.slice(0, 6)),
          category: draft.category,
          countryCode: draft.countryCode,
          countryNameAr: getCountryNameAr(draft.countryCode),
          region: draft.region,
          governorateId: draft.governorateId,
          governorateNameAr: getGovernorateNameAr(draft.governorateId),
          keywords: draft.keywords,
          isSensitive: itemIsSensitive,
          aiProcessed: true,
          aiModel: geminiCred.model,
          aiAttempts: 1,
          lastError: null,
          updatedAt: new Date().toISOString(),
        };

        if (postCov.decision === 'reject') {
          processed.status = 'rejected';
          processed.reviewReason = postCov.reason;
          queueItems.unshift(processed);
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
          processed.status = 'review';
          processed.reviewReason =
            postCov.reason ||
            draft.reviewReason ||
            (itemIsSensitive
              ? 'خبر حساس (سياسة/أمن) بانتظار المراجعة البشرية.'
              : 'بانتظار اعتماد المحرر قبل النشر.');
          queueItems.unshift(processed);
          sentToReview += 1;
        } else {
          processed.status = 'published';
          processed.reviewReason = null;
          processed.publishedAt = new Date().toISOString();
          publishedItems.unshift(processed);
          published += 1;
        }
      } catch (err) {
        baseItem.status = 'pending_ai';
        baseItem.aiAttempts = 1;
        baseItem.lastError = err instanceof Error ? err.message : 'فشلت معالجة الخبر عبر Gemini.';
        queueItems.unshift(baseItem);
        pendingAi += 1;
        errors += 1;
        logs = appendNewsLog(logs, {
          level: 'error',
          stage: 'ai',
          sourceName: source.name,
          message: `فشلت معالجة «${rawItem.title.slice(0, 60)}» وتم حفظه في انتظار المعالجة: ${baseItem.lastError}`,
        });
      }
    }
  }

  const summaryMsg = `تم فحص ${sourcesChecked} مصدر (${itemsFetched} مادة) · نُشر ${published} · للمراجعة ${sentToReview} · انتظار الذكاء ${pendingAi} · مستبعد ${filteredOut} · مكرر ${duplicatesSkipped}${errors > 0 ? ` · أخطاء ${errors}` : ''}.`;
  logs = appendNewsLog(logs, {
    level: errors > 0 ? 'warning' : 'info',
    stage: trigger === 'cron' ? 'cron' : 'publish',
    message: summaryMsg,
  });

  config.lastRunAt = new Date().toISOString();
  config.lastRunSummary = summaryMsg;

  await writeNewsConfig(env, config, authCtx);
  await writePublishedNewsItems(env, publishedItems, authCtx);
  await writeNewsQueue(env, { items: queueItems, logs, updatedAt: new Date().toISOString() }, authCtx);

  return {
    ok: true,
    trigger,
    sourcesChecked,
    itemsFetched,
    filteredOut,
    duplicatesSkipped,
    published,
    sentToReview,
    pendingAi,
    errors,
    message: summaryMsg,
  };
}
