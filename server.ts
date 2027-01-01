import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  handleAiConfigBulkImportRequest,
  handleAiConfigRequest,
  handleAiConfigTestAllRequest,
  handleAiConfigTestRequest,
  handleAiModelsVerifyRequest,
  handleAiMonitorRequest,
  handleAiRoutingRequest,
  handleAiStatusRequest,
  handleAskAlmasahaRequest,
  handleCloudflareAiTestRequest,
  handleEditorJobCancelRequest,
  handleEditorJobCreateRequest,
  handleEditorJobGetRequest,
  handleEditorJobRetryRequest,
  handleEditorJobSaveRequest,
  handleEditorJobsListRequest,
  handleEditorJobStepRequest,
  handleEditorMediaSearchRequest,
  handleSmartEditorRequest,
} from './functions/_shared/ai/handlers.ts';
import { advanceEditorJobStep } from './functions/_shared/ai/jobs.ts';
import type { VaultAuthContext } from './functions/_shared/ai/vault.ts';
import { extractGeminiInteractionText } from './functions/_shared/ai/providers.ts';
import type { AiRuntimeEnv, GeminiServerCaller } from './functions/_shared/ai/types.ts';
import {
  handleNewsAdminConfigRequest,
  handleNewsAdminOverviewRequest,
  handleNewsAiConfigRequest,
  handleNewsAiKeyItemRequest,
  handleNewsAiKeyPrimaryRequest,
  handleNewsAiKeyReorderRequest,
  handleNewsAiKeysRequest,
  handleNewsAiTestRequest,
  handleNewsArchiveOldRequest,
  handleNewsArchiveRestoreRequest,
  handleNewsCoverTemplatesRequest,
  handleNewsHealthRequest,
  handleNewsItemActionRequest,
  handleNewsAdminItemGetRequest,
  handleNewsItemHandoffRequest,
  handleNewsCoversScanRequest,
  handleNewsAdminMediaBackfillRequest,
  handleNewsMediaSearchRequest,
  handleNewsMediaValidateRequest,
  handleNewsPipelineCronRequest,
  handleNewsPipelineRediscoverRequest,
  handleNewsPipelineRunRequest,
  handleNewsQueuesRequest,
  handleNewsSchedulersRequest,
  handleNewsSourceTestRequest,
  handlePublicNewsCoverImageRequest,
  handlePublicNewsCoverSvgRequest,
  handlePublicNewsDetailRequest,
  handlePublicNewsListRequest,
  handleSiteControlRequest,
} from './functions/_shared/news/handlers.ts';
import {
  extractHttpStatusFromError,
  isRetryableGeminiStatus,
  NewsGeminiError,
  type NewsGeminiCaller,
} from './functions/_shared/news/newsAIService.ts';
import {
  runArchiveMediaRestoreBatch,
  runPublishedImageHealthCheck,
} from './functions/_shared/news/archiveMediaRestore.ts';
import { isNewsPipelineLocked, runNewsPipeline } from './functions/_shared/news/pipeline.ts';
import {
  getPublicNewsAiConfig,
  readArchiveRestoreState,
  readNewsConfig,
  readNewsSchedulerState,
  writeNewsConfig,
  writeNewsSchedulerState,
  type NewsRuntimeEnv,
} from './functions/_shared/news/vault.ts';
import {
  handleAiImageConfigRequest,
  handleAiImageGenerateRequest,
  handleFounderMediaLibraryItemRequest,
  handleFounderMediaLibraryRequest,
  handleGlobalMediaProvidersRequest,
  handleGlobalMediaSearchRequest,
  handleGlobalMediaTestRequest,
  handleGlobalMediaValidateRequest,
  handleMediaImportRequest,
} from './functions/_shared/media/handlers.ts';
import {
  handlePoemBatchesRequest,
  handlePoemBatchStepRequest,
  handlePoetsBatchesRequest,
  handlePoetsBatchStepRequest,
  handlePoetsManageItemRequest,
  handlePoetsManageListOrCreateRequest,
  handlePoetsPoemPreviewRequest,
  handlePoetsSearchRequest,
  handlePoetsSourceStatusRequest,
  handlePublicPoetDetailRequest,
  handlePublicPoetsListRequest,
  handleRelinkPoemsRequest,
} from './functions/_shared/poets/handlers.ts';
import type { BotRuntimeEnv } from './functions/_shared/bot/auth.ts';
import {
  handleBotHealthRequest,
  handleBotImportRequest,
  handleBotImportValidateRequest,
  handleBotMediaUploadRequest,
  handleBotSettingsRequest,
} from './functions/_shared/bot/handlers.ts';
import {
  handleEncyclopediaDiscoverRequest,
  handleEncyclopediaImportOneRequest,
  handleEncyclopediaJobsRequest,
  handleEncyclopediaJobStepRequest,
  handleEncyclopediaReconcileRequest,
  handleEncyclopediaSearchRequest,
  handleEncyclopediaStatsRequest,
  handleFiguresManageItemRequest,
  handleFiguresManageListOrCreateRequest,
  handlePortraitImportRequest,
  handlePortraitSearchRequest,
  handlePublicFigureDetailRequest,
  handlePublicFiguresListRequest,
} from './functions/_shared/encyclopedia/handlers.ts';
import {
  handleFiguresDiscoverRequest,
  handleFiguresImportOneRequest,
  handleFiguresJobsRequest,
  handleFiguresJobStepRequest,
  handleFiguresSearchRequest,
  handleFiguresStatsRequest,
  handleFiguresWorkItemRequest,
  handleFiguresWorksDiscoverRequest,
  handleFiguresWorksListOrCreateRequest,
  handlePoetsDiscoverRequest,
  handlePoetsJobsRequest,
  handlePoetsJobStepRequest,
  handlePoetsPoemsDiscoverRequest,
  handlePoetsPoemsImportRequest,
  handlePoetsStatsRequest,
  handlePoetsUnifiedSearchRequest,
  handlePoetsWorkItemRequest,
  handlePoetsWorksDiscoverRequest,
  handlePoetsWorksListOrCreateRequest,
  handlePoetrySourcesProbeRequest,
  handlePoetrySourcesRequest,
  handleSourcesStatusRequest,
} from './functions/_shared/encyclopedia/separatedHandlers.ts';
import {
  handleManualSourceProbeRequest,
  handleManualSourcesRequest,
} from './functions/_shared/encyclopedia/manualSourcesHandlers.ts';
import {
  handleEnrichFigureRequest,
  handleEnrichPoetRequest,
  handleFiguresTaxonomyRequest,
  handlePublicWorkDetailRequest,
  handleReviewFigureRequest,
} from './functions/_shared/encyclopedia/enrichmentHandlers.ts';
import {
  handleAutonomousCronRequest,
  handleAutonomousEngineRunRequest,
  handleAutonomousEngineUpdateRequest,
  handleAutonomousMasterToggleRequest,
  handleAutonomousOverviewRequest,
  handleAutonomousReviewActionRequest,
  handleAutonomousReviewQueueRequest,
  handleAutonomousRunControlRequest,
} from './functions/_shared/encyclopedia/autonomousHandlers.ts';
import {
  handleEditorialStudioBatchesRequest,
  handleEditorialStudioBatchItemActionRequest,
  handleEditorialStudioBatchRunRequest,
  handleEditorialStudioConfigRequest,
  handleEditorialStudioDuplicateCheckRequest,
  handleEditorialStudioItemHandoffRequest,
  handleEditorialStudioOverviewRequest,
  handleEditorialStudioSchedulesRequest,
} from './functions/_shared/editorialStudio/handlers.ts';
import { runDueEditorialSchedules } from './functions/_shared/editorialStudio/studio.ts';
import {
  SITEMAP_SEGMENTS,
  handleSitemapIndexResponse,
  handleSitemapSegmentResponse,
  handleUnifiedSitemapResponse,
  headFromGetResponse,
  type SitemapSegment,
} from './functions/_shared/seoSitemaps.ts';
import { onRequestGet as handleRssGet, onRequestHead as handleRssHead } from './functions/rss.xml.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

interface LocalNewsLockRecord {
  owner: string;
  token: string;
  trigger: string;
  scope: 'ingest' | 'ai' | 'publish' | 'full';
  startedAt: string;
  heartbeatAt: string;
  expiresAt: string;
  leaseVersion: number;
}

let localNewsLockRecord: LocalNewsLockRecord | null = null;
let localNewsLockLeaseVersion = 0;

function toPublicLocalLock(rec: LocalNewsLockRecord | null) {
  if (!rec) return null;
  return {
    owner: rec.owner,
    trigger: rec.trigger,
    scope: rec.scope,
    backend: 'durable_object' as const,
    startedAt: rec.startedAt,
    heartbeatAt: rec.heartbeatAt,
    expiresAt: rec.expiresAt,
    leaseVersion: rec.leaseVersion,
  };
}

/**
 * In-process NEWS_LOCK binding used ONLY by the single-process Node.js/Express
 * server when NEWS_LOCK_WORKER_URL is not configured (e.g. local preview).
 * Cloudflare Pages/Workers production keeps its authoritative Durable Object
 * binding and strict fail-closed behavior untouched.
 */
const localNewsLockBinding: NonNullable<NewsRuntimeEnv['NEWS_LOCK']> = {
  idFromName: (name: string) => name,
  get: () => ({
    fetch: async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const req = input instanceof Request ? input : new Request(String(input), init);
      const url = new URL(req.url);
      const action = url.pathname.replace(/^\/+/, '');
      const jsonRes = (data: Record<string, unknown>, status = 200) =>
        new Response(JSON.stringify(data), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });

      const body: Record<string, unknown> =
        req.method === 'GET' ? {} : ((await req.json().catch(() => ({}))) as Record<string, unknown>);
      const nowMs =
        typeof body.nowMs === 'number'
          ? body.nowMs
          : Number(url.searchParams.get('nowMs')) || Date.now();
      const nowIso = new Date(nowMs).toISOString();

      if (action === 'status') {
        const expMs = localNewsLockRecord ? Date.parse(localNewsLockRecord.expiresAt) : NaN;
        const expired = Boolean(localNewsLockRecord && Number.isFinite(expMs) && expMs <= nowMs);
        return jsonRes({
          locked: Boolean(localNewsLockRecord && !expired),
          expired,
          lock: toPublicLocalLock(localNewsLockRecord),
        });
      }

      if (action === 'acquire') {
        const owner = typeof body.owner === 'string' ? body.owner : '';
        const trigger = typeof body.trigger === 'string' ? body.trigger : 'manual';
        const scope =
          body.scope === 'ingest' || body.scope === 'ai' || body.scope === 'publish' || body.scope === 'full'
            ? body.scope
            : 'full';
        const ttlMs = typeof body.ttlMs === 'number' && body.ttlMs > 0 ? body.ttlMs : 2 * 60_000;
        const reqToken = typeof body.token === 'string' && body.token ? body.token : crypto.randomUUID();

        let recoveredExpired = false;
        let expiredOwner: string | null = null;
        let expiredAt: string | null = null;

        if (localNewsLockRecord) {
          const expMs = Date.parse(localNewsLockRecord.expiresAt);
          if (Number.isFinite(expMs) && expMs > nowMs) {
            return jsonRes({ acquired: false, lock: toPublicLocalLock(localNewsLockRecord) }, 409);
          }
          recoveredExpired = true;
          expiredOwner = localNewsLockRecord.owner;
          expiredAt = localNewsLockRecord.expiresAt;
        }

        localNewsLockLeaseVersion += 1;
        localNewsLockRecord = {
          owner,
          token: reqToken,
          trigger,
          scope,
          startedAt: nowIso,
          heartbeatAt: nowIso,
          expiresAt: new Date(nowMs + ttlMs).toISOString(),
          leaseVersion: localNewsLockLeaseVersion,
        };
        return jsonRes({
          acquired: true,
          token: reqToken,
          recoveredExpired,
          expiredOwner,
          expiredAt,
          lock: toPublicLocalLock(localNewsLockRecord),
        });
      }

      if (action === 'heartbeat') {
        const owner = typeof body.owner === 'string' ? body.owner : '';
        const token = typeof body.token === 'string' ? body.token : '';
        const ttlMs = typeof body.ttlMs === 'number' && body.ttlMs > 0 ? body.ttlMs : 2 * 60_000;
        if (!localNewsLockRecord) return jsonRes({ renewed: false, reason: 'missing' }, 409);
        const expMs = Date.parse(localNewsLockRecord.expiresAt);
        if (Number.isFinite(expMs) && expMs <= nowMs) {
          return jsonRes({ renewed: false, reason: 'expired' }, 409);
        }
        if (localNewsLockRecord.owner !== owner || localNewsLockRecord.token !== token) {
          return jsonRes({ renewed: false, reason: 'token_mismatch' }, 409);
        }
        localNewsLockRecord.heartbeatAt = nowIso;
        localNewsLockRecord.expiresAt = new Date(nowMs + ttlMs).toISOString();
        return jsonRes({ renewed: true, lock: toPublicLocalLock(localNewsLockRecord) });
      }

      if (action === 'release') {
        const owner = typeof body.owner === 'string' ? body.owner : '';
        const token = typeof body.token === 'string' ? body.token : '';
        if (!localNewsLockRecord) return jsonRes({ released: true, reason: 'already_absent' });
        const expMs = Date.parse(localNewsLockRecord.expiresAt);
        const expired = Number.isFinite(expMs) && expMs <= nowMs;
        if (localNewsLockRecord.owner === owner && localNewsLockRecord.token === token) {
          localNewsLockRecord = null;
          return jsonRes({ released: true, reason: expired ? 'expired_and_cleared' : 'released' });
        }
        if (expired) {
          localNewsLockRecord = null;
          return jsonRes({ released: false, reason: 'owner_mismatch_expired_cleared' }, 409);
        }
        return jsonRes({ released: false, reason: 'token_mismatch' }, 409);
      }

      return jsonRes({ error: `Unknown NEWS_LOCK action: ${action}` }, 404);
    },
  }),
};

function buildRuntimeEnv(): NewsRuntimeEnv {
  const remoteLockUrl = (process.env.NEWS_LOCK_WORKER_URL || '').trim();
  return {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VITE_SITE_URL: process.env.VITE_SITE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    NEWS_GEMINI_API_KEY: process.env.NEWS_GEMINI_API_KEY,
    GNEWS_API_KEY: process.env.GNEWS_API_KEY,
    NEWS_API_KEY: process.env.NEWS_API_KEY,
    EUROPEANA_API_KEY: process.env.EUROPEANA_API_KEY,
    SMITHSONIAN_API_KEY: process.env.SMITHSONIAN_API_KEY,
    DPLA_API_KEY: process.env.DPLA_API_KEY,
    FLICKR_API_KEY: process.env.FLICKR_API_KEY,
    GOOGLE_CSE_API_KEY: process.env.GOOGLE_CSE_API_KEY,
    GOOGLE_CSE_CX: process.env.GOOGLE_CSE_CX,
    BING_SEARCH_API_KEY: process.env.BING_SEARCH_API_KEY,
    PINTEREST_ACCESS_TOKEN: process.env.PINTEREST_ACCESS_TOKEN,
    YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    AI_KEY_ENCRYPTION_SECRET: process.env.AI_KEY_ENCRYPTION_SECRET,
    NEWS_CRON_SECRET: process.env.NEWS_CRON_SECRET,
    NEWS_LOCK_WORKER_URL: remoteLockUrl || undefined,
    ...(remoteLockUrl ? {} : { NEWS_LOCK: localNewsLockBinding }),
  };
}

function buildEncyclopediaRuntimeEnv() {
  return {
    ...buildRuntimeEnv(),
    GOOGLE_BOOKS_API_KEY: process.env.GOOGLE_BOOKS_API_KEY,
    WORLDCAT_API_KEY: process.env.WORLDCAT_API_KEY,
    ENCYCLOPEDIA_CRON_SECRET: process.env.ENCYCLOPEDIA_CRON_SECRET,
  };
}

function buildBotRuntimeEnv(): BotRuntimeEnv {
  return {
    ...buildRuntimeEnv(),
    SITE_BOT_SECRET: process.env.SITE_BOT_SECRET,
    BOT_IMPORT_ENABLED: process.env.BOT_IMPORT_ENABLED,
  };
}

/**
 * Dedicated Node.js server-side Gemini runner for ALMASAHA NEWS ONLY.
 * Uses the official @google/genai SDK Interactions API independently from Smart Editor.
 */
const newsGeminiNodeCaller: NewsGeminiCaller = async ({
  apiKey,
  model,
  systemInstruction,
  input,
  jsonSchema,
  timeoutMs = 28_000,
}) => {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: timeoutMs,
    },
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const payload = {
      model,
      input,
      store: false,
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      ...(jsonSchema
        ? {
            response_format: {
              type: 'text' as const,
              mime_type: 'application/json' as const,
              schema: jsonSchema,
            },
          }
        : {}),
      stream: false as const,
    };
    const interaction = (await ai.interactions.create(
      payload as Parameters<typeof ai.interactions.create>[0],
      { signal: controller.signal }
    )) as {
      status?: string;
      output_text?: string;
      steps?: Array<{ content?: Array<{ type?: string; text?: string }> }>;
    };
    if (interaction?.status === 'failed' || interaction?.status === 'incomplete') {
      throw new NewsGeminiError(`Google Gemini interaction status: ${interaction.status}.`, {
        httpStatus: 502,
        retryable: true,
        model,
      });
    }
    if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
      return interaction.output_text.trim();
    }
    const text = (interaction?.steps ?? [])
      .flatMap((s) => s.content ?? [])
      .filter((c) => c?.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();
    if (!text) {
      throw new NewsGeminiError('أعاد Google Gemini استجابة فارغة.', {
        httpStatus: 502,
        retryable: true,
        model,
      });
    }
    return text;
  } catch (err) {
    if (err instanceof NewsGeminiError) throw err;
    const rawMsg = err instanceof Error ? err.message : String(err);
    const status = extractHttpStatusFromError(err);
    throw new NewsGeminiError(rawMsg, {
      httpStatus: status,
      retryable: isRetryableGeminiStatus(status, rawMsg),
      model,
    });
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Node.js server-side Gemini runner using the official @google/genai SDK Interactions API.
 */
const geminiNodeCaller: GeminiServerCaller = async ({
  apiKey,
  model,
  systemInstruction,
  input,
  jsonSchema,
  timeoutMs = 28_000,
  thinkingLevel,
}) => {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: timeoutMs,
    },
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const payload = {
      model,
      input,
      store: false,
      ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
      ...(thinkingLevel ? { generation_config: { thinking_level: thinkingLevel } } : {}),
      ...(jsonSchema
        ? {
            response_format: {
              type: 'text' as const,
              mime_type: 'application/json' as const,
              schema: jsonSchema,
            },
          }
        : {}),
      stream: false as const,
    };

    const interaction = (await ai.interactions.create(
      payload as Parameters<typeof ai.interactions.create>[0],
      { signal: controller.signal }
    )) as {
      status?: string;
      output_text?: string;
      steps?: Array<{
        type?: string;
        content?: Array<{ type?: string; text?: string }>;
      }>;
    };

    if (interaction?.status === 'failed' || interaction?.status === 'incomplete') {
      throw new Error(`Google Gemini interaction status: ${interaction.status}.`);
    }

    return extractGeminiInteractionText(interaction);
  } catch (err) {
    if (err instanceof Error && typeof (err as { status?: number }).status === 'number') {
      throw err;
    }
    const status = Number(
      (err as { status?: number; statusCode?: number; response?: { status?: number } })?.status ??
        (err as { statusCode?: number })?.statusCode ??
        (err as { response?: { status?: number } })?.response?.status ??
        0
    );
    const wrapped = new Error(err instanceof Error ? err.message : String(err));
    if (err instanceof Error && err.name) {
      wrapped.name = err.name;
    }
    if (status >= 400 && status < 600) {
      (wrapped as { status?: number }).status = status;
    }
    throw wrapped;
  } finally {
    clearTimeout(timer);
  }
};

function toWebRequest(req: express.Request): Request {
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
  const fullUrl = `${proto}://${host}${req.originalUrl}`;

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    const lk = k.toLowerCase();
    // Skip hop-by-hop / stale length headers when re-serializing JSON body
    if (lk === 'content-length' || lk === 'transfer-encoding' || lk === 'connection' || lk === 'host') {
      continue;
    }
    if (typeof v === 'string') {
      headers.set(k, v);
    } else if (Array.isArray(v)) {
      headers.set(k, v.join(', '));
    }
  }

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const body =
    hasBody && req.body !== undefined && req.body !== null
      ? JSON.stringify(req.body)
      : undefined;

  if (body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  return new Request(fullUrl, {
    method: req.method,
    headers,
    body,
  });
}

async function sendWebResponse(res: express.Response, webRes: Response): Promise<void> {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => {
    res.setHeader(key, value);
  });
  if (
    webRes.status === 204 ||
    webRes.status === 304 ||
    (webRes.status >= 300 && webRes.status < 400)
  ) {
    res.end();
    return;
  }
  const contentType = (webRes.headers.get('content-type') || '').toLowerCase();
  const isBinary =
    (contentType.startsWith('image/') && !contentType.includes('svg')) ||
    contentType.startsWith('application/octet-stream') ||
    contentType.startsWith('audio/') ||
    contentType.startsWith('video/');
  if (isBinary) {
    const buf = Buffer.from(await webRes.arrayBuffer());
    res.send(buf);
    return;
  }
  const text = await webRes.text();
  res.send(text);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '12mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public AI display & visitor assistant status (returns ONLY two booleans)
  app.get('/api/ai/status', async (req, res) => {
    try {
      const webRes = await handleAiStatusRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر قراءة حالة المساعد حالياً.' });
    }
  });

  // Public reader assistant endpoint (published content ONLY, blocked server-side when disabled)
  app.post('/api/ai/ask', async (req, res) => {
    try {
      const webRes = await handleAskAlmasahaRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'حدث خطأ غير متوقع في خدمة اسأل المساحة.' });
    }
  });

  // Founder-only AI key & provider settings vault
  app.all('/api/ai/config', async (req, res) => {
    try {
      const webRes = await handleAiConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'حدث خطأ غير متوقع في إعدادات الذكاء الاصطناعي.' });
    }
  });

  // Founder-only Gemini bulk key import (sequential testing + masked summary)
  app.post('/api/ai/config/bulk-import', async (req, res) => {
    try {
      const webRes = await handleAiConfigBulkImportRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر تنفيذ الاستيراد الجماعي لمفاتيح Gemini.' });
    }
  });

  // Founder-only connection test
  app.post('/api/ai/config/test', async (req, res) => {
    try {
      const webRes = await handleAiConfigTestRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إتمام اختبار الاتصال.' });
    }
  });

  // Founder-only test all enabled providers independently
  app.post('/api/ai/config/test-all', async (req, res) => {
    try {
      const webRes = await handleAiConfigTestAllRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إتمام اختبار جميع المزودات.' });
    }
  });

  // Founder-only live model verification (Gemini & Cloudflare Workers AI)
  app.post('/api/ai/models', async (req, res) => {
    try {
      const webRes = await handleAiModelsVerifyRequest(
        toWebRequest(req),
        buildRuntimeEnv()
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر التحقق من النماذج المتاحة حالياً.' });
    }
  });

  // Founder-only unified AI routing preferences (Cloudflare Workers AI + Gemini)
  app.all('/api/ai/routing', async (req, res) => {
    try {
      const webRes = await handleAiRoutingRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر قراءة أو تحديث تفضيلات توجيه الذكاء الاصطناعي.' });
    }
  });

  // Founder-only Cloudflare Workers AI live connection test
  app.post('/api/ai/cloudflare/test', async (req, res) => {
    try {
      const webRes = await handleCloudflareAiTestRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إتمام اختبار Cloudflare Workers AI.' });
    }
  });

  // Founder-only AI usage, quota, cost monitor & alerts
  app.all('/api/ai/monitor', async (req, res) => {
    try {
      const webRes = await handleAiMonitorRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر قراءة أو تحديث بيانات مراقبة استهلاك الذكاء الاصطناعي.' });
    }
  });

  // Founder-only Smart Editor generation endpoint (kept for backward compatibility)
  app.post('/api/ai/editor', async (req, res) => {
    try {
      const webRes = await handleSmartEditorRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر توليد المسودة حالياً.' });
    }
  });

  // Founder-only topic-matched editorial media search (Wikimedia Commons + ALMASAHA archive)
  app.post('/api/ai/editor/media', async (req, res) => {
    try {
      const webRes = await handleEditorMediaSearchRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({
        ok: false,
        mode: 'inline',
        queriesUsed: [],
        results: [],
        archiveSuggestions: [],
        externalServiceError: 'تعذّر إتمام البحث عن الصور حالياً.',
      });
    }
  });

  // Genuine Node.js autonomous background job loop (returns 202 immediately without blocking browser)
  const activeNodeJobLoops = new Set<string>();
  const scheduleNodeJobLoop = (ctx: {
    jobId: string;
    ownerUserId: string;
    vaultAuth: VaultAuthContext;
  }) => {
    if (activeNodeJobLoops.has(ctx.jobId)) return;
    activeNodeJobLoops.add(ctx.jobId);
    setImmediate(async () => {
      try {
        const env = buildRuntimeEnv();
        for (let iter = 0; iter < 12; iter++) {
          const step = await advanceEditorJobStep({
            env,
            jobId: ctx.jobId,
            ownerUserId: ctx.ownerUserId,
            vaultAuth: ctx.vaultAuth,
            geminiCaller: geminiNodeCaller,
            executionMode: 'node_background',
          });
          if (!step.shouldContinue || step.leaseActive || !step.job) break;
        }
      } catch (err) {
        console.error('Smart Editor background job loop error:', err);
      } finally {
        activeNodeJobLoops.delete(ctx.jobId);
      }
    });
  };

  app.get('/api/ai/editor/jobs', async (req, res) => {
    try {
      const webRes = await handleEditorJobsListRequest(toWebRequest(req), buildRuntimeEnv(), {
        serverDrivenExecution: true,
      });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر تحميل مهام المحرر الذكي.' });
    }
  });

  app.post('/api/ai/editor/jobs', async (req, res) => {
    try {
      const webRes = await handleEditorJobCreateRequest(toWebRequest(req), buildRuntimeEnv(), {
        serverDrivenExecution: true,
        onJobCreated: scheduleNodeJobLoop,
      });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إنشاء مهمة التوليد حالياً.' });
    }
  });

  app.get('/api/ai/editor/jobs/:id', async (req, res) => {
    try {
      const webRes = await handleEditorJobGetRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        { serverDrivenExecution: true }
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر قراءة حالة المهمة.' });
    }
  });

  app.post('/api/ai/editor/jobs/:id/step', async (req, res) => {
    try {
      const webRes = await handleEditorJobStepRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        geminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر تنفيذ خطوة المهمة.' });
    }
  });

  app.post('/api/ai/editor/jobs/:id/save', async (req, res) => {
    try {
      const webRes = await handleEditorJobSaveRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر حفظ المسودة تلقائياً.' });
    }
  });

  app.post('/api/ai/editor/jobs/:id/retry', async (req, res) => {
    try {
      const webRes = await handleEditorJobRetryRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        {
          serverDrivenExecution: true,
          onJobResumed: scheduleNodeJobLoop,
        }
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إعادة محاولة المهمة.' });
    }
  });

  app.post('/api/ai/editor/jobs/:id/cancel', async (req, res) => {
    try {
      const webRes = await handleEditorJobCancelRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ error: 'تعذّر إلغاء المهمة.' });
    }
  });

  /* ==========================================================================
   * SITE CONTROL (GET public, PUT Founder-only)
   * ========================================================================== */
  app.all('/api/site-control', async (req, res) => {
    try {
      const webRes = await handleSiteControlRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر قراءة أو حفظ إعدادات إدارة الأزرار والأقسام.' });
    }
  });

  /* ==========================================================================
   * ALMASAHA NEWSROOM (COMPLETELY INDEPENDENT FROM MAGAZINE & SMART EDITOR)
   * ========================================================================== */
  app.get('/api/news', async (req, res) => {
    try {
      const webRes = await handlePublicNewsListRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل الأخبار حالياً.' });
    }
  });

  let newsSchedulerActive = false;
  let lastNewsAutoRunMs = 0;
  let lastNewsAutoRunIso: string | null = null;
  let nextNewsAutoRunIso: string | null = null;
  let consecutiveNewsFailures = 0;
  let newsSchedulerAlert: string | null = null;

  app.get('/api/news/admin/overview', async (req, res) => {
    try {
      const webRes = await handleNewsAdminOverviewRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        {
          schedulerRunning: newsSchedulerActive,
          lastAutoRunAt: lastNewsAutoRunIso,
          nextScheduledRunAt: nextNewsAutoRunIso,
          consecutiveFailures: consecutiveNewsFailures,
          schedulerAlert: newsSchedulerAlert,
        }
      );
      await sendWebResponse(res, webRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[express] /api/news/admin/overview failed:', msg.slice(0, 240));
      res.status(500).json({ ok: false, error: 'تعذّر تحميل لوحة غرفة الأخبار.' });
    }
  });

  app.all('/api/news/admin/config', async (req, res) => {
    try {
      const webRes = await handleNewsAdminConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث إعدادات غرفة الأخبار.' });
    }
  });

  app.post('/api/news/admin/sources/test', async (req, res) => {
    try {
      const webRes = await handleNewsSourceTestRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اختبار مصدر RSS.' });
    }
  });

  app.post('/api/news/admin/pipeline/run', async (req, res) => {
    try {
      const webRes = await handleNewsPipelineRunRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        newsGeminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تشغيل دورة جلب ومعالجة الأخبار.' });
    }
  });

  app.post('/api/news/admin/pipeline/cron', async (req, res) => {
    try {
      const webRes = await handleNewsPipelineCronRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        newsGeminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تشغيل الجدولة التلقائية لغرفة الأخبار.' });
    }
  });

  app.post('/api/news/admin/pipeline/rediscover', async (req, res) => {
    try {
      const webRes = await handleNewsPipelineRediscoverRequest(
        toWebRequest(req),
        buildRuntimeEnv()
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إعادة اكتشاف الأخبار السياسية المرفوضة سابقاً.' });
    }
  });

  app.post('/api/news/admin/archive-old', async (req, res) => {
    try {
      const webRes = await handleNewsArchiveOldRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت أرشفة الأخبار القديمة.' });
    }
  });

  app.get('/api/news/admin/items/:id', async (req, res) => {
    try {
      const webRes = await handleNewsAdminItemGetRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[express] /api/news/admin/items/:id failed:', msg.slice(0, 240));
      res.status(500).json({ ok: false, error: 'تعذّر تحميل تفاصيل الخبر.' });
    }
  });

  app.post('/api/news/admin/items/:id/action', async (req, res) => {
    try {
      const webRes = await handleNewsItemActionRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        newsGeminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ الإجراء على الخبر.' });
    }
  });

  app.post('/api/news/admin/media/search', async (req, res) => {
    try {
      const webRes = await handleNewsMediaSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث عن صور الأخبار حالياً.' });
    }
  });

  app.post('/api/news/admin/media/validate', async (req, res) => {
    try {
      const webRes = await handleNewsMediaValidateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر التحقق من رابط الصورة.' });
    }
  });

  app.post('/api/news/admin/media/backfill', async (req, res) => {
    try {
      const webRes = await handleNewsAdminMediaBackfillRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استكمال الوسائط الناقصة للأخبار المنشورة.' });
    }
  });

  app.all('/api/news/admin/media/restore-archive', async (req, res) => {
    try {
      const webRes = await handleNewsArchiveRestoreRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مهمة استعادة صور الأرشيف.' });
    }
  });

  app.all('/api/news/admin/queues', async (req, res) => {
    try {
      const webRes = await handleNewsQueuesRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        newsGeminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت قراءة أو إدارة طوابير غرفة الأخبار.' });
    }
  });

  app.get('/api/news/admin/health', async (req, res) => {
    try {
      const webRes = await handleNewsHealthRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص صحة غرفة الأخبار.' });
    }
  });

  app.all('/api/news/admin/schedulers', async (req, res) => {
    try {
      const webRes = await handleNewsSchedulersRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة الجداول المستقلة لغرفة الأخبار.' });
    }
  });

  app.all('/api/news/admin/covers/templates', async (req, res) => {
    try {
      const webRes = await handleNewsCoverTemplatesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة قوالب استوديو الأغلفة.' });
    }
  });

  app.all('/api/news/ai/config', async (req, res) => {
    try {
      const webRes = await handleNewsAiConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر قراءة أو حفظ إعدادات Gemini للأخبار.' });
    }
  });

  app.all('/api/news/ai/keys', async (req, res) => {
    try {
      const webRes = await handleNewsAiKeysRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مفاتيح Gemini للأخبار.' });
    }
  });

  app.all('/api/news/ai/keys/order', async (req, res) => {
    try {
      const webRes = await handleNewsAiKeyReorderRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر إعادة ترتيب المفاتيح.' });
    }
  });

  app.post('/api/news/ai/keys/:id/primary', async (req, res) => {
    try {
      const webRes = await handleNewsAiKeyPrimaryRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تعيين المفتاح الأساسي.' });
    }
  });

  app.post('/api/news/ai/keys/:id/test', async (req, res) => {
    try {
      const webRes = await handleNewsAiTestRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        newsGeminiNodeCaller,
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اختبار المفتاح المحدد.' });
    }
  });

  app.all('/api/news/ai/keys/:id', async (req, res) => {
    try {
      const webRes = await handleNewsAiKeyItemRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث أو حذف المفتاح.' });
    }
  });

  app.post('/api/news/ai/test', async (req, res) => {
    try {
      const webRes = await handleNewsAiTestRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        newsGeminiNodeCaller
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اختبار اتصال Gemini للأخبار.' });
    }
  });

  // Public binary raster cover endpoint (must stay BEFORE /api/news/:slug)
  app.get('/api/news/:slug/cover', async (req, res) => {
    try {
      const webRes = await handlePublicNewsCoverImageRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.slug
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(503).type('text/plain; charset=utf-8').send('Cover temporarily unavailable');
    }
  });

  // Public branded typographic cover SVG for social cards & previews (must stay BEFORE /api/news/:slug)
  app.get('/api/news/:slug/cover.svg', async (req, res) => {
    try {
      const webRes = await handlePublicNewsCoverSvgRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.slug
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).send('Cover generation failed');
    }
  });

  // Public single news item (must stay AFTER /api/news/admin/* and /api/news/ai/*)
  app.get('/api/news/:slug', async (req, res) => {
    try {
      const webRes = await handlePublicNewsDetailRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.slug
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل تفاصيل الخبر.' });
    }
  });

  /* ==========================================================================
   * FOUNDER-ONLY GLOBAL IMAGE ENGINE, AI IMAGE STUDIO & MEDIA RIGHTS LIBRARY
   * ========================================================================== */
  app.get('/api/media/global/providers', async (req, res) => {
    try {
      const webRes = await handleGlobalMediaProvidersRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر قراءة مصادر الصور العالمية.' });
    }
  });

  app.post('/api/media/global/search', async (req, res) => {
    try {
      const webRes = await handleGlobalMediaSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ البحث العالمي عن الصور.' });
    }
  });

  app.post('/api/media/global/validate', async (req, res) => {
    try {
      const webRes = await handleGlobalMediaValidateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر التحقق من رابط الصورة.' });
    }
  });

  app.post('/api/media/global/test', async (req, res) => {
    try {
      const webRes = await handleGlobalMediaTestRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اختبار مصادر الصور العالمية.' });
    }
  });

  app.get('/api/media/ai/config', async (req, res) => {
    try {
      const webRes = await handleAiImageConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت قراءة إعدادات توليد الصور.' });
    }
  });

  app.post('/api/media/ai/generate', async (req, res) => {
    try {
      const webRes = await handleAiImageGenerateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر توليد الصورة حالياً.' });
    }
  });

  app.all('/api/media/library', async (req, res) => {
    try {
      const webRes = await handleFounderMediaLibraryRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت قراءة أو حفظ مكتبة الصور.' });
    }
  });

  app.all('/api/media/library/:id', async (req, res) => {
    try {
      const webRes = await handleFounderMediaLibraryItemRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث أو حذف عنصر المكتبة.' });
    }
  });

  // Founder-only verified real image import (Pinterest API v5 / direct HTTPS / manual upload)
  app.post('/api/media/import', async (req, res) => {
    try {
      const webRes = await handleMediaImportRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ الاستيراد الفعلي للصورة.' });
    }
  });

  /* ==========================================================================
   * INDEPENDENT POETS ENCYCLOPEDIA (الشعراء) — SEPARATE FROM FIGURES SECTION
   * ========================================================================== */
  app.get('/api/poets', async (req, res) => {
    try {
      const webRes = await handlePublicPoetsListRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل موسوعة الشعراء.' });
    }
  });

  app.get('/api/poets/status', async (req, res) => {
    try {
      const webRes = await handlePoetsSourceStatusRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص حالة مصادر الشعراء.' });
    }
  });

  app.post('/api/poets/search', async (req, res) => {
    try {
      const webRes = await handlePoetsSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث عن الشعراء.' });
    }
  });

  app.post('/api/poets/poems/preview', async (req, res) => {
    try {
      const webRes = await handlePoetsPoemPreviewRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت معاينة القصيدة.' });
    }
  });

  app.all('/api/poets/manage', async (req, res) => {
    try {
      const webRes = await handlePoetsManageListOrCreateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة ملفات الشعراء.' });
    }
  });

  app.all('/api/poets/manage/:id', async (req, res) => {
    try {
      const webRes = await handlePoetsManageItemRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث أو حذف ملف الشاعر.' });
    }
  });

  app.all('/api/poets/batches', async (req, res) => {
    try {
      const webRes = await handlePoetsBatchesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة دفعات استيراد الشعراء.' });
    }
  });

  app.post('/api/poets/batches/:id/step', async (req, res) => {
    try {
      const webRes = await handlePoetsBatchStepRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت متابعة دفعة الاستيراد.' });
    }
  });

  app.all('/api/poets/poem-batches', async (req, res) => {
    try {
      const webRes = await handlePoemBatchesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة دفعات استيراد القصائد.' });
    }
  });

  app.post('/api/poets/poem-batches/:id/step', async (req, res) => {
    try {
      const webRes = await handlePoemBatchStepRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت متابعة دفعة استيراد القصائد.' });
    }
  });

  app.get('/api/poets/stats', async (req, res) => {
    try {
      const webRes = await handlePoetsStatsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حساب إحصاءات موسوعة الشعراء.' });
    }
  });

  app.post('/api/poets/discover', async (req, res) => {
    try {
      const webRes = await handlePoetsDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اكتشاف الشعراء.' });
    }
  });

  app.all('/api/poets/sources', async (req, res) => {
    try {
      const webRes = await handlePoetrySourcesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مصادر الشعر.' });
    }
  });

  app.post('/api/poets/sources/probe', async (req, res) => {
    try {
      const webRes = await handlePoetrySourcesProbeRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص اتصال مصادر الشعر.' });
    }
  });

  app.all('/api/sources/manual', async (req, res) => {
    try {
      const webRes = await handleManualSourcesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة المصادر اليدوية.' });
    }
  });

  app.post('/api/sources/manual/probe', async (req, res) => {
    try {
      const webRes = await handleManualSourceProbeRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص رابط المصدر اليدوي.' });
    }
  });

  app.post('/api/poets/search-unified', async (req, res) => {
    try {
      const webRes = await handlePoetsUnifiedSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث الموحّد عن الشاعر.' });
    }
  });

  app.post('/api/poets/poems/discover', async (req, res) => {
    try {
      const webRes = await handlePoetsPoemsDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اكتشاف القصائد.' });
    }
  });

  app.post('/api/poets/poems/import', async (req, res) => {
    try {
      const webRes = await handlePoetsPoemsImportRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استيراد القصيدة.' });
    }
  });

  app.post('/api/poets/works/discover', async (req, res) => {
    try {
      const webRes = await handlePoetsWorksDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اكتشاف أعمال ودواوين الشاعر.' });
    }
  });

  app.all('/api/poets/works', async (req, res) => {
    try {
      const webRes = await handlePoetsWorksListOrCreateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة دواوين وأعمال الشعراء.' });
    }
  });

  app.all('/api/poets/works/:id', async (req, res) => {
    try {
      const webRes = await handlePoetsWorkItemRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تعديل أو حذف عمل الشاعر.' });
    }
  });

  app.all('/api/poets/jobs', async (req, res) => {
    try {
      const webRes = await handlePoetsJobsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مهام موسوعة الشعراء.' });
    }
  });

  app.post('/api/poets/jobs/:id/step', async (req, res) => {
    try {
      const webRes = await handlePoetsJobStepRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت متابعة مهمة الشعراء.' });
    }
  });

  app.post('/api/poets/relink-poems', async (req, res) => {
    try {
      const webRes = await handleRelinkPoemsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Server error' });
    }
  });

  // Public single poet detail (must remain AFTER all static /api/poets/* routes)
  app.get('/api/poets/:slug', async (req, res) => {
    try {
      const webRes = await handlePublicPoetDetailRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.slug
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل صفحة الشاعر.' });
    }
  });

  /* ==========================================================================
   * UNIFIED FIGURES ENCYCLOPEDIA (الشخصيات), DISCOVERY & SMART PORTRAIT ENGINE
   * ========================================================================== */
  app.get('/api/figures', async (req, res) => {
    try {
      const webRes = await handlePublicFiguresListRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل موسوعة الشخصيات.' });
    }
  });

  app.all('/api/figures/manage', async (req, res) => {
    try {
      const webRes = await handleFiguresManageListOrCreateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة ملفات الشخصيات.' });
    }
  });

  app.all('/api/figures/manage/:id', async (req, res) => {
    try {
      const webRes = await handleFiguresManageItemRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث أو حذف ملف الشخصية.' });
    }
  });

  app.get('/api/figures/taxonomy', async (req, res) => {
    try {
      const webRes = await handleFiguresTaxonomyRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل تصنيفات موسوعة الشخصيات.' });
    }
  });

  app.post('/api/figures/:id/enrich', async (req, res) => {
    try {
      const webRes = await handleEnrichFigureRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استكمال بيانات الشخصية.' });
    }
  });

  app.patch('/api/figures/:id/review', async (req, res) => {
    try {
      const webRes = await handleReviewFigureRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث مراجعة الشخصية.' });
    }
  });

  app.post('/api/poets/:id/enrich', async (req, res) => {
    try {
      const webRes = await handleEnrichPoetRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استكمال بيانات الشاعر.' });
    }
  });

  app.get('/api/works/:ownerType/:id', async (req, res) => {
    try {
      const webRes = await handlePublicWorkDetailRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.ownerType,
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل ملف العمل.' });
    }
  });

  // Autonomous Discovery Center & Explicit Manual Publish Approval Routes
  app.get('/api/encyclopedia/autonomous/overview', async (req, res) => {
    try {
      const webRes = await handleAutonomousOverviewRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل مركز الاكتشاف التلقائي.' });
    }
  });

  app.patch('/api/encyclopedia/autonomous/master', async (req, res) => {
    try {
      const webRes = await handleAutonomousMasterToggleRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث المفتاح الرئيسي.' });
    }
  });

  app.patch('/api/encyclopedia/autonomous/engines/:engineId', async (req, res) => {
    try {
      const webRes = await handleAutonomousEngineUpdateRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.engineId
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث إعدادات المحرك.' });
    }
  });

  app.post('/api/encyclopedia/autonomous/engines/:engineId/run', async (req, res) => {
    try {
      const webRes = await handleAutonomousEngineRunRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.engineId
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تشغيل المحرك يدوياً.' });
    }
  });

  app.post('/api/encyclopedia/autonomous/runs/:runId/control', async (req, res) => {
    try {
      const webRes = await handleAutonomousRunControlRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.runId
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر التحكم بالمهمة.' });
    }
  });

  app.get('/api/encyclopedia/autonomous/review-queue', async (req, res) => {
    try {
      const webRes = await handleAutonomousReviewQueueRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل قائمة المراجعة.' });
    }
  });

  app.post('/api/encyclopedia/autonomous/review-action', async (req, res) => {
    try {
      const webRes = await handleAutonomousReviewActionRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ إجراء المراجعة.' });
    }
  });

  app.post('/api/encyclopedia/autonomous/cron', async (req, res) => {
    try {
      const webRes = await handleAutonomousCronRequest(toWebRequest(req), buildEncyclopediaRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ دورة الاكتشاف المجدولة.' });
    }
  });

  app.get('/api/figures/stats', async (req, res) => {
    try {
      const webRes = await handleFiguresStatsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حساب إحصاءات موسوعة الشخصيات.' });
    }
  });

  app.post('/api/figures/discover', async (req, res) => {
    try {
      const webRes = await handleFiguresDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اكتشاف الشخصيات.' });
    }
  });

  app.post('/api/figures/search', async (req, res) => {
    try {
      const webRes = await handleFiguresSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث عن الشخصية.' });
    }
  });

  app.post('/api/figures/import-one', async (req, res) => {
    try {
      const webRes = await handleFiguresImportOneRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استيراد الشخصية.' });
    }
  });

  app.post('/api/figures/works/discover', async (req, res) => {
    try {
      const webRes = await handleFiguresWorksDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اكتشاف أعمال الشخصية.' });
    }
  });

  app.all('/api/figures/works', async (req, res) => {
    try {
      const webRes = await handleFiguresWorksListOrCreateRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة أعمال الشخصيات.' });
    }
  });

  app.all('/api/figures/works/:id', async (req, res) => {
    try {
      const webRes = await handleFiguresWorkItemRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تعديل أو حذف عمل الشخصية.' });
    }
  });

  app.all('/api/figures/jobs', async (req, res) => {
    try {
      const webRes = await handleFiguresJobsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مهام موسوعة الشخصيات.' });
    }
  });

  app.post('/api/figures/jobs/:id/step', async (req, res) => {
    try {
      const webRes = await handleFiguresJobStepRequest(toWebRequest(req), buildRuntimeEnv(), req.params.id);
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت متابعة مهمة الشخصيات.' });
    }
  });

  // Public single figure detail (must remain AFTER /api/figures/manage* and all static routes)
  app.get('/api/figures/:slug', async (req, res) => {
    try {
      const webRes = await handlePublicFigureDetailRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.slug
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل صفحة الشخصية.' });
    }
  });

  app.get('/api/encyclopedia/stats', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaStatsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حساب إحصاءات الموسوعة.' });
    }
  });

  app.post('/api/encyclopedia/discover', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaDiscoverRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ الاكتشاف التلقائي.' });
    }
  });

  app.post('/api/encyclopedia/search', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث في الموسوعة.' });
    }
  });

  app.post('/api/encyclopedia/import-one', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaImportOneRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استيراد الملف.' });
    }
  });

  app.all('/api/encyclopedia/jobs', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaJobsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة مهام الاستيراد الجماعي.' });
    }
  });

  app.post('/api/encyclopedia/jobs/:id/step', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaJobStepRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت متابعة مهمة الاستيراد.' });
    }
  });

  app.post('/api/encyclopedia/portrait/search', async (req, res) => {
    try {
      const webRes = await handlePortraitSearchRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر البحث التلقائي عن الصورة.' });
    }
  });

  app.post('/api/encyclopedia/portrait/import', async (req, res) => {
    try {
      const webRes = await handlePortraitImportRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر استيراد الصورة وربطها بالملف.' });
    }
  });

  app.get('/api/encyclopedia/sources-status', async (req, res) => {
    try {
      const webRes = await handleSourcesStatusRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص حالة المصادر.' });
    }
  });

  app.post('/api/encyclopedia/reconcile', async (req, res) => {
    try {
      const webRes = await handleEncyclopediaReconcileRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تم إلغاء ميزة مطابقة وربط الموسوعتين.' });
    }
  });

  /* ==========================================================================
   * FOUNDER-ONLY ALMASAHA AI EDITORIAL PRODUCTION STUDIO
   * ========================================================================== */
  let editorialSchedulerActive = false;

  app.get('/api/editorial-studio/overview', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioOverviewRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        { schedulerRunning: editorialSchedulerActive }
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحميل استوديو الإنتاج التحريري.' });
    }
  });

  app.all('/api/editorial-studio/config', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حفظ إعدادات استوديو الإنتاج.' });
    }
  });

  app.post('/api/editorial-studio/check-duplicates', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioDuplicateCheckRequest(
        toWebRequest(req),
        buildRuntimeEnv()
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص التكرار الدلالي.' });
    }
  });

  app.all('/api/editorial-studio/batches', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioBatchesRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة دفعات الإنتاج.' });
    }
  });

  app.post('/api/editorial-studio/batches/:id/run', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioBatchRunRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تشغيل دفعة الإنتاج.' });
    }
  });

  app.post('/api/editorial-studio/batches/:id/items/:itemId/action', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioBatchItemActionRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        req.params.itemId
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ الإجراء على المادة.' });
    }
  });

  app.post('/api/editorial-studio/batches/:id/items/:itemId/handoff', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioItemHandoffRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id,
        req.params.itemId
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر نقل المقال إلى المسودات الاعتيادية.' });
    }
  });

  app.post('/api/news/admin/items/:id/handoff', async (req, res) => {
    try {
      const webRes = await handleNewsItemHandoffRequest(
        toWebRequest(req),
        buildRuntimeEnv(),
        req.params.id
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر نقل الخبر إلى المسودات الاعتيادية.' });
    }
  });

  app.get('/api/news/admin/covers/scan', async (req, res) => {
    try {
      const webRes = await handleNewsCoversScanRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر فحص أغلفة الأخبار القديمة.' });
    }
  });

  app.all('/api/editorial-studio/schedules', async (req, res) => {
    try {
      const webRes = await handleEditorialStudioSchedulesRequest(
        toWebRequest(req),
        buildRuntimeEnv()
      );
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت إدارة جداول الإنتاج.' });
    }
  });

  /* ==========================================================================
   * ALMASAHA Poetry Bot Integration API (`/api/bot/v1/*`)
   * Isolated from browser sessions; protected by SITE_BOT_SECRET.
   * ========================================================================== */
  app.get('/api/bot/v1/health', async (req, res) => {
    try {
      const webRes = await handleBotHealthRequest(toWebRequest(req), buildBotRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ success: false, error: 'تعذّر فحص حالة اتصال البوت.' });
    }
  });

  app.post('/api/bot/v1/import/validate', async (req, res) => {
    try {
      const webRes = await handleBotImportValidateRequest(toWebRequest(req), buildBotRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ success: false, error: 'تعذّر فحص ملف الاستيراد.' });
    }
  });

  app.post('/api/bot/v1/import', async (req, res) => {
    try {
      const webRes = await handleBotImportRequest(toWebRequest(req), buildBotRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ success: false, error: 'تعذّر تنفيذ استيراد البوت.' });
    }
  });

  app.post(
    '/api/bot/v1/media/upload',
    express.raw({ type: ['multipart/form-data', 'multipart/*'], limit: '12mb' }),
    async (req, res) => {
      try {
        const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
        const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
        const fullUrl = `${proto}://${host}${req.originalUrl}`;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          const lk = k.toLowerCase();
          if (lk === 'content-length' || lk === 'transfer-encoding' || lk === 'connection' || lk === 'host') continue;
          if (typeof v === 'string') headers.set(k, v);
          else if (Array.isArray(v)) headers.set(k, v.join(', '));
        }
        const rawBody = Buffer.isBuffer(req.body) ? new Uint8Array(req.body) : undefined;
        const webReq = new Request(fullUrl, { method: 'POST', headers, body: rawBody });
        const webRes = await handleBotMediaUploadRequest(webReq, buildBotRuntimeEnv());
        await sendWebResponse(res, webRes);
      } catch {
        res.status(500).json({ success: false, error: 'تعذّر رفع الصورة عبر واجهة البوت.' });
      }
    }
  );

  app.all('/api/bot/v1/settings', async (req, res) => {
    try {
      const webRes = await handleBotSettingsRequest(toWebRequest(req), buildBotRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ success: false, error: 'تعذّرت إدارة إعدادات البوت.' });
    }
  });

  // Dynamic SEO endpoints: sitemap-index.xml, sitemap.xml, split sitemaps, and rss.xml
  const hasLiveSeoSupabase = () => {
    const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
    const key = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
    return (
      Boolean(url && key) &&
      !url.includes('YOUR_PROJECT_ID') &&
      !key.includes('YOUR_SUPABASE_ANON_KEY')
    );
  };

  const serveStaticSeoFile = (
    res: express.Response,
    filename: string,
    contentType: string,
    isHead: boolean
  ): boolean => {
    const candidates = isProd
      ? [path.resolve(__dirname, 'dist', filename), path.resolve(__dirname, 'public', filename)]
      : [path.resolve(__dirname, 'public', filename), path.resolve(__dirname, 'dist', filename)];
    const target = candidates.find((p) => fs.existsSync(p));
    if (!target) return false;
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=600');
    res.setHeader('X-Robots-Tag', 'all');
    if (isHead) {
      res.status(200).end();
      return true;
    }
    res.status(200).send(fs.readFileSync(target, 'utf8'));
    return true;
  };

  app.get('/sitemap-index.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'sitemap-index.xml', 'application/xml; charset=utf-8', false)) {
        return;
      }
      const webRes = await handleSitemapIndexResponse(buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).type('text/plain; charset=utf-8').send('Failed to generate sitemap index');
    }
  });
  app.head('/sitemap-index.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'sitemap-index.xml', 'application/xml; charset=utf-8', true)) {
        return;
      }
      const webRes = headFromGetResponse(await handleSitemapIndexResponse(buildRuntimeEnv()));
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).end();
    }
  });

  app.get('/sitemap.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'sitemap.xml', 'application/xml; charset=utf-8', false)) {
        return;
      }
      const webRes = await handleUnifiedSitemapResponse(buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).type('text/plain; charset=utf-8').send('Failed to generate sitemap');
    }
  });
  app.head('/sitemap.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'sitemap.xml', 'application/xml; charset=utf-8', true)) {
        return;
      }
      const webRes = headFromGetResponse(await handleUnifiedSitemapResponse(buildRuntimeEnv()));
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).end();
    }
  });

  for (const segment of SITEMAP_SEGMENTS) {
    const filename = `sitemap-${segment}.xml`;
    app.get(`/${filename}`, async (_req, res) => {
      try {
        if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, filename, 'application/xml; charset=utf-8', false)) {
          return;
        }
        const webRes = await handleSitemapSegmentResponse(buildRuntimeEnv(), segment as SitemapSegment);
        await sendWebResponse(res, webRes);
      } catch {
        res.status(500).type('text/plain; charset=utf-8').send('Failed to generate sitemap segment');
      }
    });
    app.head(`/${filename}`, async (_req, res) => {
      try {
        if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, filename, 'application/xml; charset=utf-8', true)) {
          return;
        }
        const webRes = headFromGetResponse(
          await handleSitemapSegmentResponse(buildRuntimeEnv(), segment as SitemapSegment)
        );
        await sendWebResponse(res, webRes);
      } catch {
        res.status(500).end();
      }
    });
  }

  app.get('/rss.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'rss.xml', 'application/rss+xml; charset=utf-8', false)) {
        return;
      }
      const webRes = await handleRssGet({ env: buildRuntimeEnv() });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).type('text/plain; charset=utf-8').send('Failed to generate RSS feed');
    }
  });
  app.head('/rss.xml', async (_req, res) => {
    try {
      if (!hasLiveSeoSupabase() && serveStaticSeoFile(res, 'rss.xml', 'application/rss+xml; charset=utf-8', true)) {
        return;
      }
      const webRes = await handleRssHead({ env: buildRuntimeEnv() });
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).end();
    }
  });

  // Mount Vite middleware in development, static dist in production
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.use((req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Autonomous, lock-guarded Express background Newsroom scheduler.
  // Runs ONE clean `full` cycle periodically (no colliding sub-tasks, no browser needed),
  // retries after 3 minutes on transient failure, and only advances lastNewsAutoRunMs
  // when a cycle actually executed (never when skipped due to an active lock).
  newsSchedulerActive = true;
  let schedulerBootSynced = false;
  let schedulerTickRunning = false;
  let lastTransientRetryMs = 0;

  const RETRY_AFTER_FAILURE_MS = 3 * 60_000;
  const MAINTENANCE_INTERVAL_MS = 6 * 60 * 60_000;
  let lastImageHealthMs = 0;

  const runNewsSchedulerTick = async () => {
    if (schedulerTickRunning) return;
    schedulerTickRunning = true;
    try {
      const env = buildRuntimeEnv();
      const [cfg, schedulers] = await Promise.all([
        readNewsConfig(env),
        readNewsSchedulerState(env),
      ]);
      if (!cfg.engineEnabled || !cfg.autoPublish.serverSchedulerEnabled) {
        nextNewsAutoRunIso = null;
        return;
      }

      const hasEnvAiProvider = Boolean(
        (env.GEMINI_API_KEY || '').trim() ||
        (env.NEWS_GEMINI_API_KEY || '').trim() ||
        ((env.CLOUDFLARE_ACCOUNT_ID || '').trim() && (env.CLOUDFLARE_API_TOKEN || '').trim())
      );
      const hasSupabaseVault = Boolean(
        (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim() &&
        (env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim()
      );
      if (cfg.ai.enabled && !hasEnvAiProvider && !hasSupabaseVault) {
        nextNewsAutoRunIso = null;
        newsSchedulerAlert =
          'بانتظار تهيئة مزوّد ذكاء اصطناعي (GEMINI_API_KEY أو Cloudflare Workers AI) على الخادم قبل تشغيل دورة الأخبار.';
        return;
      }

      const intervalMin = Math.max(5, Math.min(180, cfg.autoPublish.intervalMinutes || 5));
      const intervalMs = intervalMin * 60_000;
      const now = Date.now();
      const nowIso = new Date(now).toISOString();

      if (!schedulerBootSynced) {
        schedulerBootSynced = true;
        if (cfg.lastRunAt) {
          const parsed = Date.parse(cfg.lastRunAt);
          if (!Number.isNaN(parsed)) {
            lastNewsAutoRunMs = parsed;
            lastNewsAutoRunIso = cfg.lastRunAt;
          }
        }
        const healthLast = schedulers.tasks.image_health?.lastRunAt;
        if (healthLast && !Number.isNaN(Date.parse(healthLast))) {
          lastImageHealthMs = Date.parse(healthLast);
        }
      }

      const dueByInterval = lastNewsAutoRunMs === 0 || now - lastNewsAutoRunMs >= intervalMs;
      const dueByRetry =
        lastTransientRetryMs > 0 && now >= lastTransientRetryMs;
      nextNewsAutoRunIso = new Date(
        lastTransientRetryMs > now
          ? lastTransientRetryMs
          : (lastNewsAutoRunMs || now) + intervalMs
      ).toISOString();

      if (dueByInterval || dueByRetry) {
        try {
          const summary = await runNewsPipeline({
            env,
            trigger: 'cron',
            mode: 'full',
            geminiCaller: newsGeminiNodeCaller,
          });
          if (summary.skippedLocked) {
            return;
          }
          const doneMs = Date.now();
          const doneIso = new Date(doneMs).toISOString();
          lastNewsAutoRunMs = doneMs;
          lastNewsAutoRunIso = doneIso;

          const allSourcesFailed =
            summary.sourcesChecked > 0 &&
            (summary.sourcesSucceeded ?? summary.sourcesChecked - summary.errors) <= 0 &&
            summary.processed === 0 &&
            summary.published === 0;

          const fetchTask = schedulers.tasks.fetch;
          if (!summary.ok || allSourcesFailed) {
            consecutiveNewsFailures += 1;
            lastTransientRetryMs = doneMs + RETRY_AFTER_FAILURE_MS;
            nextNewsAutoRunIso = new Date(lastTransientRetryMs).toISOString();
            newsSchedulerAlert =
              consecutiveNewsFailures >= 2
                ? `تعذّر جلب الأخبار في ${consecutiveNewsFailures} محاولات متتالية. ستُعاد المحاولة تلقائياً.`
                : summary.errorMessages?.[0] || summary.message;
            if (fetchTask) {
              fetchTask.lastRunAt = doneIso;
              fetchTask.nextDueAt = nextNewsAutoRunIso;
              fetchTask.lastError = newsSchedulerAlert;
              fetchTask.consecutiveFailures = consecutiveNewsFailures;
              fetchTask.lastAutoAction = 'إعادة محاولة تلقائية بعد 3 دقائق';
            }
          } else {
            consecutiveNewsFailures = 0;
            lastTransientRetryMs = 0;
            nextNewsAutoRunIso = new Date(doneMs + intervalMs).toISOString();
            newsSchedulerAlert = null;
            if (fetchTask) {
              fetchTask.intervalMinutes = intervalMin;
              fetchTask.lastRunAt = doneIso;
              fetchTask.lastSuccessAt = doneIso;
              fetchTask.nextDueAt = nextNewsAutoRunIso;
              fetchTask.lastError = null;
              fetchTask.consecutiveFailures = 0;
              fetchTask.lastAutoAction = null;
            }
          }
          await writeNewsSchedulerState(env, schedulers);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          const failMs = Date.now();
          consecutiveNewsFailures += 1;
          lastTransientRetryMs = failMs + RETRY_AFTER_FAILURE_MS;
          nextNewsAutoRunIso = new Date(lastTransientRetryMs).toISOString();
          newsSchedulerAlert = `تعثّرت دورة الأخبار التلقائية: ${msg}`;
          const fetchTask = schedulers.tasks.fetch;
          if (fetchTask) {
            fetchTask.lastRunAt = new Date(failMs).toISOString();
            fetchTask.nextDueAt = nextNewsAutoRunIso;
            fetchTask.lastError = msg;
            fetchTask.consecutiveFailures = consecutiveNewsFailures;
            fetchTask.lastAutoAction = 'إعادة محاولة تلقائية بعد 3 دقائق';
            await writeNewsSchedulerState(env, schedulers).catch(() => undefined);
          }
        }
        return;
      }

      // Lightweight periodic image health check (every 6 hours, only when idle)
      if (!isNewsPipelineLocked() && now - lastImageHealthMs >= MAINTENANCE_INTERVAL_MS) {
        lastImageHealthMs = now;
        try {
          const res = await runPublishedImageHealthCheck({ env, limit: 12 });
          const healthTask = schedulers.tasks.image_health;
          if (healthTask) {
            healthTask.lastRunAt = new Date().toISOString();
            healthTask.lastSuccessAt = healthTask.lastRunAt;
            healthTask.nextDueAt = new Date(Date.now() + MAINTENANCE_INTERVAL_MS).toISOString();
            healthTask.lastError = null;
            healthTask.consecutiveFailures = 0;
            healthTask.lastAutoAction =
              res.broken > 0 ? `تم رصد ${res.broken} صور بحاجة لاستبدال` : null;
            await writeNewsSchedulerState(env, schedulers).catch(() => undefined);
          }
        } catch {
          // Non-critical background maintenance; ignore silently until next 6h window
        }
      }
    } catch (err) {
      consecutiveNewsFailures += 1;
      newsSchedulerAlert = `تعثّرت دورة الجدولة التلقائية: ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`;
      console.error('Newsroom background scheduler tick error:', err);
    } finally {
      schedulerTickRunning = false;
    }
  };

  setTimeout(() => {
    void runNewsSchedulerTick();
  }, 15_000).unref();

  setInterval(() => {
    void runNewsSchedulerTick();
  }, 60_000).unref();

  // Toggleable, lock-guarded Express background Editorial Production Studio scheduler
  editorialSchedulerActive = true;
  setInterval(async () => {
    try {
      await runDueEditorialSchedules(buildRuntimeEnv());
    } catch (err) {
      console.error('Editorial Studio scheduler tick error:', err);
    }
  }, 60_000).unref();

  app.listen(PORT, HOST, () => {
    console.log(`ALMASAHA server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
