/**
 * Persistent, resumable Archive Media Restoration & Image Health Check background job.
 *
 * Guarantees:
 *   - NEVER deletes any news item or alters its original title/date/slug/source/text semantics.
 *   - NEVER replaces an existing valid, reachable image with another image.
 *   - NEVER attaches AI-generated images as real news event photos.
 *   - Prevents duplicate image URLs across unrelated published news items.
 *   - Rescues valid image URLs accidentally stored as raw HTML <img>, JSON, or Markdown.
 *   - Strips raw HTML/JSON/Markdown image syntax/bare long URLs from reader-facing text.
 *   - Persists cursor & counters across server restarts via vault.ts (KV / audit_logs).
 */

import {
  extractImageFromRawString,
  isValidHttpImageUrl,
  sanitizeNewsTextAndExtractMedia,
} from '../../../src/lib/newsMediaSanitizer.ts';
import type { NewsArchiveRestoreState, NewsItem } from '../../../src/lib/newsTypes.ts';
import type { VaultAuthContext } from '../ai/vault.ts';
import { validateNewsImageUrl } from './mediaSearch.ts';
import {
  applyFoundMediaToItem,
  findMissingMediaForNewsItem,
} from './missingMediaFinder.ts';
import {
  appendNewsLog,
  readArchiveRestoreState,
  readNewsQueue,
  readPublishedNewsItems,
  writeArchiveRestoreState,
  writeNewsQueue,
  writePublishedNewsItems,
  type NewsRuntimeEnv,
} from './vault.ts';

function appendRev(
  item: NewsItem,
  action: 'media_backfilled' | 'media_sanitized' | 'health_checked',
  summary: string,
  nowIso: string
) {
  return [
    { at: nowIso, actor: 'system' as const, action, summary: summary.slice(0, 220) },
    ...(item.revisions ?? []),
  ].slice(0, 30);
}

/**
 * Normalizes a news item's imageUrl and strips raw HTML/JSON/Markdown image blobs from text.
 * Returns whether anything changed (image rescued or text cleaned).
 */
export function sanitizeNewsItemMediaFields(
  item: NewsItem,
  nowIso: string
): { item: NewsItem; imageRescued: boolean; textCleaned: boolean } {
  let imageRescued = false;
  let textCleaned = false;
  let nextImageUrl = item.imageUrl;
  let nextImageAlt = item.imageAlt;

  // 1. Check imageUrl itself for raw HTML / JSON / Markdown wrappers
  if (item.imageUrl && item.imageUrl.trim()) {
    const direct = isValidHttpImageUrl(item.imageUrl);
    if (direct) {
      nextImageUrl = direct;
    } else {
      const rescued = extractImageFromRawString(item.imageUrl);
      if (rescued) {
        nextImageUrl = rescued.url;
        if (!nextImageAlt && rescued.alt) nextImageAlt = rescued.alt;
        imageRescued = true;
      } else {
        // Non-image garbage in imageUrl -> clear safely so typographic fallback or restoration can run
        nextImageUrl = null;
        imageRescued = true;
      }
    }
  }

  // 2. Clean summary & body of raw HTML/JSON/Markdown image code (rescuing first image if missing)
  const summaryRes = sanitizeNewsTextAndExtractMedia(item.summary);
  const bodyRes = sanitizeNewsTextAndExtractMedia(item.body);

  if (summaryRes.cleanText && summaryRes.cleanText !== item.summary) {
    textCleaned = true;
  }
  if (bodyRes.cleanText && bodyRes.cleanText !== item.body) {
    textCleaned = true;
  }

  if (!nextImageUrl) {
    const rescued = bodyRes.extractedImages[0] ?? summaryRes.extractedImages[0] ?? null;
    if (rescued) {
      nextImageUrl = rescued.url;
      if (!nextImageAlt && rescued.alt) nextImageAlt = rescued.alt;
      imageRescued = true;
    }
  }

  if (!imageRescued && !textCleaned) {
    return { item, imageRescued: false, textCleaned: false };
  }

  return {
    item: {
      ...item,
      imageUrl: nextImageUrl,
      imageAlt: nextImageAlt,
      summary: summaryRes.cleanText || item.summary,
      body: bodyRes.cleanText || item.body,
      updatedAt: nowIso,
      revisions: appendRev(
        item,
        'media_sanitized',
        imageRescued
          ? 'استخلاص رابط صورة صالح وتنظيف الترميز الخام دون المساس بمضمون الخبر.'
          : 'تنظيف النص من ترميز HTML/JSON/روابط صور خام.',
        nowIso
      ),
    },
    imageRescued,
    textCleaned,
  };
}

let archiveRestoreInFlight = false;

export interface ArchiveRestoreRunResult {
  ok: boolean;
  skipped?: boolean;
  state: NewsArchiveRestoreState;
  checked: number;
  restoredImages: number;
  restoredVideos: number;
  sanitized: number;
  unmatched: number;
  failed: number;
  message: string;
}

export async function runArchiveMediaRestoreBatch(opts: {
  env: NewsRuntimeEnv;
  authCtx?: VaultAuthContext;
  batchSize?: number;
  force?: boolean;
  nowMs?: number;
  mediaFinderFn?: typeof findMissingMediaForNewsItem;
  validateImageFn?: typeof validateNewsImageUrl;
  perItemTimeoutMs?: number;
}): Promise<ArchiveRestoreRunResult> {
  const {
    env,
    authCtx,
    force = false,
    nowMs = Date.now(),
    mediaFinderFn = findMissingMediaForNewsItem,
    validateImageFn = validateNewsImageUrl,
    perItemTimeoutMs = 14_000,
  } = opts;
  const nowIso = new Date(nowMs).toISOString();

  let state = await readArchiveRestoreState(env, authCtx);
  if (archiveRestoreInFlight) {
    return {
      ok: true,
      skipped: true,
      state,
      checked: 0,
      restoredImages: 0,
      restoredVideos: 0,
      sanitized: 0,
      unmatched: 0,
      failed: 0,
      message: 'مهمة استعادة صور الأرشيف قيد التنفيذ حالياً.',
    };
  }
  if (state.status === 'paused' && !force) {
    return {
      ok: true,
      skipped: true,
      state,
      checked: 0,
      restoredImages: 0,
      restoredVideos: 0,
      sanitized: 0,
      unmatched: 0,
      failed: 0,
      message: 'مهمة استعادة صور الأرشيف متوقفة مؤقتاً بطلب من المؤسس.',
    };
  }

  archiveRestoreInFlight = true;
  try {
    const batchSize = Math.max(1, Math.min(15, opts.batchSize ?? state.batchSize ?? 6));
    const [publishedItems, queue] = await Promise.all([
      readPublishedNewsItems(env),
      readNewsQueue(env, authCtx),
    ]);

    let logs = queue.logs;
    let checked = 0;
    let restoredImages = 0;
    let restoredVideos = 0;
    let sanitized = 0;
    let unmatched = 0;
    let failed = 0;

    // First pass: sanitize raw HTML/JSON/Markdown image strings across ALL published items
    const nextPublished = publishedItems.map((item) => {
      const cleaned = sanitizeNewsItemMediaFields(item, nowIso);
      if (cleaned.imageRescued || cleaned.textCleaned) {
        sanitized += 1;
        return cleaned.item;
      }
      return item;
    });

    // Track already-used image URLs across published news to avoid duplicate photos
    const usedImageUrls = new Set<string>();
    for (const item of nextPublished) {
      const valid = isValidHttpImageUrl(item.imageUrl);
      if (valid) usedImageUrls.add(valid);
    }

    // Identify items missing a valid image (respecting cursor for fair resumption across restarts)
    const missingCandidates = nextPublished.filter((item) => {
      const hasValidImg = Boolean(isValidHttpImageUrl(item.imageUrl));
      if (hasValidImg) return false;
      if (force) return true;
      const ms = item.mediaSearch;
      if (ms?.nextRetryAt && Date.parse(ms.nextRetryAt) > nowMs) return false;
      if ((ms?.attempts ?? 0) >= 6 && ms?.status === 'no_match') return false;
      return true;
    });

    // Resume after cursorId if present in candidate list
    let orderedCandidates = missingCandidates;
    if (state.cursorId && !force) {
      const cursorIdx = missingCandidates.findIndex((i) => i.id === state.cursorId);
      if (cursorIdx >= 0 && cursorIdx < missingCandidates.length - 1) {
        orderedCandidates = [
          ...missingCandidates.slice(cursorIdx + 1),
          ...missingCandidates.slice(0, cursorIdx + 1),
        ];
      }
    }

    const batch = orderedCandidates.slice(0, batchSize);
    state = await writeArchiveRestoreState(
      env,
      {
        ...state,
        status: batch.length > 0 ? 'running' : 'completed',
        totalMissing: missingCandidates.length,
        lastRunAt: nowIso,
        lastError: null,
      },
      authCtx
    );

    let lastCursorId: string | null = state.cursorId;
    for (const target of batch) {
      checked += 1;
      lastCursorId = target.id;
      const idx = nextPublished.findIndex((p) => p.id === target.id);
      if (idx === -1) continue;

      try {
        const searchPromise = mediaFinderFn(target, env, { nowMs });
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('انتهت مهلة البحث عن صورة لهذا الخبر.')), perItemTimeoutMs);
        });
        const found = await Promise.race([searchPromise, timeoutPromise]);

        // Prevent duplicate image URLs already assigned to another news item
        if (found.imageUrl) {
          const normUrl = isValidHttpImageUrl(found.imageUrl);
          if (!normUrl || usedImageUrls.has(normUrl)) {
            found.imageUrl = null;
          } else {
            // Double-check live reachability when using real validator
            const v = await validateImageFn(normUrl).catch(() => ({ ok: false, url: normUrl }));
            if (!v.ok) {
              found.imageUrl = null;
            }
          }
        }

        const applied = applyFoundMediaToItem(target, found, nowMs);
        if (applied.imageAdded && applied.item.imageUrl) {
          const valid = isValidHttpImageUrl(applied.item.imageUrl);
          if (valid) usedImageUrls.add(valid);
          restoredImages += 1;
          applied.item.revisions = appendRev(
            applied.item,
            'media_backfilled',
            `استعادة صورة مطابقة من الأرشيف/المصدر الأصلي (${found.imageMatchReason || 'موثّق'}).`,
            nowIso
          );
          logs = appendNewsLog(logs, {
            level: 'info',
            stage: 'archive_restore',
            sourceName: target.sourceName,
            message: `استعادة صورة للخبر «${target.title.slice(0, 44)}».`,
          });
        } else if (applied.videoAdded) {
          restoredVideos += 1;
          applied.item.revisions = appendRev(
            applied.item,
            'media_backfilled',
            'إرفاق فيديو مطابق أثناء استعادة وسائط الأرشيف.',
            nowIso
          );
        } else {
          unmatched += 1;
          // Apply exponential backoff + jitter before retrying this unmatched item
          const attempts = applied.item.mediaSearch?.attempts ?? 1;
          const baseMin = Math.min(360, 20 * Math.pow(2, Math.min(4, attempts - 1)));
          const jitterMin = Math.floor(Math.random() * 10);
          applied.item.mediaSearch = {
            ...(applied.item.mediaSearch ?? {
              lastSearchedAt: nowIso,
              attempts,
              status: 'no_match' as const,
            }),
            nextRetryAt: new Date(nowMs + (baseMin + jitterMin) * 60_000).toISOString(),
          };
        }

        nextPublished[idx] = applied.item;
      } catch (err) {
        failed += 1;
        const errMsg = err instanceof Error ? err.message : 'خطأ أثناء استعادة الصورة.';
        const prevAttempts = target.mediaSearch?.attempts ?? 0;
        const nextAttempts = prevAttempts + 1;
        const backoffMin = Math.min(180, 15 * Math.pow(2, Math.min(3, nextAttempts - 1)));
        const jitterMin = Math.floor(Math.random() * 8);
        nextPublished[idx] = {
          ...target,
          mediaSearch: {
            ...(target.mediaSearch ?? { lastSearchedAt: nowIso, attempts: 0, status: 'error' as const }),
            lastSearchedAt: nowIso,
            attempts: nextAttempts,
            status: 'error',
            lastError: errMsg.slice(0, 200),
            nextRetryAt: new Date(nowMs + (backoffMin + jitterMin) * 60_000).toISOString(),
          },
          updatedAt: nowIso,
        };
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'archive_restore',
          sourceName: target.sourceName,
          message: `تعذّر استعادة صورة «${target.title.slice(0, 42)}»: ${errMsg}`,
          autoAction: `إعادة محاولة تلقائية بعد ${backoffMin + jitterMin} دقيقة`,
        });
      }
    }

    const remainingCount = nextPublished.filter((item) => !isValidHttpImageUrl(item.imageUrl)).length;
    const isCompleted = remainingCount === 0 || (batch.length === 0 && unmatched === 0 && failed === 0);

    const nextState = await writeArchiveRestoreState(
      env,
      {
        ...state,
        status: isCompleted ? 'completed' : 'idle',
        totalScanned: state.totalScanned + checked,
        totalMissing: remainingCount,
        restoredCount: state.restoredCount + restoredImages,
        sanitizedCount: state.sanitizedCount + sanitized,
        unmatchedCount: state.unmatchedCount + unmatched,
        failedCount: state.failedCount + failed,
        remainingCount,
        cursorId: lastCursorId,
        lastRunAt: nowIso,
        lastCompletedAt: isCompleted ? nowIso : state.lastCompletedAt,
        lastError: failed > 0 ? `تعذّرت استعادة ${failed} عناصر في هذه الدفعة وسيُعاد فحصها تلقائياً.` : null,
      },
      authCtx
    );

    await writePublishedNewsItems(env, nextPublished, authCtx);
    await writeNewsQueue(env, { ...queue, logs, updatedAt: nowIso }, authCtx);

    const message =
      checked === 0 && sanitized === 0
        ? remainingCount === 0
          ? 'جميع الأخبار المنشورة تحتوي حالياً على صور صالحة.'
          : `لا توجد عناصر جاهزة حالياً لإعادة المحاولة (بانتظار موعد الإعادة: ${remainingCount}).`
        : `استعادة الأرشيف: فحص ${checked} · استُعيدت ${restoredImages} صور · فيديو ${restoredVideos} · تنظيف ترميز ${sanitized} · دون تطابق ${unmatched} · أخطاء مؤقتة ${failed} · متبقٍ ${remainingCount}.`;

    return {
      ok: true,
      state: nextState,
      checked,
      restoredImages,
      restoredVideos,
      sanitized,
      unmatched,
      failed,
      message,
    };
  } finally {
    archiveRestoreInFlight = false;
  }
}

/**
 * Checks live HTTP reachability of existing published news images (bounded batch).
 * If a previously working image breaks (404/gone), clears `imageUrl` so the archive
 * restoration job finds a real replacement — NEVER deletes the news item or its text!
 */
export async function runPublishedImageHealthCheck(opts: {
  env: NewsRuntimeEnv;
  authCtx?: VaultAuthContext;
  limit?: number;
  nowMs?: number;
  validateImageFn?: typeof validateNewsImageUrl;
}): Promise<{
  ok: boolean;
  checked: number;
  healthy: number;
  broken: number;
  message: string;
}> {
  const { env, authCtx, limit = 12, nowMs = Date.now(), validateImageFn = validateNewsImageUrl } = opts;
  const nowIso = new Date(nowMs).toISOString();

  const [publishedItems, queue] = await Promise.all([
    readPublishedNewsItems(env),
    readNewsQueue(env, authCtx),
  ]);

  let checked = 0;
  let healthy = 0;
  let broken = 0;
  let logs = queue.logs;

  const candidates = publishedItems
    .filter((i) => Boolean(isValidHttpImageUrl(i.imageUrl)))
    .slice(0, Math.max(1, Math.min(30, limit)));

  const nextPublished = [...publishedItems];
  for (const item of candidates) {
    checked += 1;
    const url = isValidHttpImageUrl(item.imageUrl);
    if (!url) continue;
    const res = await validateImageFn(url).catch(() => ({ ok: false, url, error: 'network' }));
    if (res.ok) {
      healthy += 1;
    } else {
      broken += 1;
      const idx = nextPublished.findIndex((p) => p.id === item.id);
      if (idx >= 0) {
        nextPublished[idx] = {
          ...nextPublished[idx],
          imageUrl: null,
          mediaSearch: {
            ...(nextPublished[idx].mediaSearch ?? {
              lastSearchedAt: nowIso,
              attempts: 0,
              status: 'pending' as const,
            }),
            status: 'pending',
            nextRetryAt: nowIso,
            lastError: 'الصورة السابقة لم تعد متاحة — أُحيل الخبر لمهمة استعادة الصور.',
          },
          updatedAt: nowIso,
          revisions: appendRev(
            nextPublished[idx],
            'health_checked',
            'رصد رابط صورة معطّل وإحالة الخبر لمهمة استعادة صور الأرشيف تلقائياً.',
            nowIso
          ),
        };
        logs = appendNewsLog(logs, {
          level: 'warning',
          stage: 'health',
          sourceName: item.sourceName,
          message: `صورة معطّلة في «${item.title.slice(0, 42)}»`,
          autoAction: 'أُحيل الخبر تلقائياً لمهمة استعادة صور الأرشيف',
        });
      }
    }
  }

  if (broken > 0) {
    await writePublishedNewsItems(env, nextPublished, authCtx);
    await writeNewsQueue(env, { ...queue, logs, updatedAt: nowIso }, authCtx);
  }

  return {
    ok: true,
    checked,
    healthy,
    broken,
    message: `فحص سلامة الصور: فُحص ${checked} · سليمة ${healthy} · معطّلة (أُحيلت للاستعادة) ${broken}.`,
  };
}
