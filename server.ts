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
import { verifyFounderRequest } from './functions/_shared/ai/auth.ts';
import type { AiRuntimeEnv, GeminiServerCaller } from './functions/_shared/ai/types.ts';
import { handleSiteControlRequest } from './functions/_shared/siteControl.ts';
import {
  handleCorrectionReviewRequest,
  handleCorrectionsListRequest,
  handleCorrectionSubmitRequest,
  handleFollowCreateRequest,
  handleFollowDeleteRequest,
  handleFollowSummaryRequest,
  handleFollowToggleRequest,
  handleMediaPostCreateRequest,
  handleMediaPostDeleteRequest,
  handleMediaPostsListRequest,
  handleMediaPostsReorderRequest,
  handleMediaPostUpdateRequest,
  handleMyFollowsRequest,
  handlePoetApplicationReviewRequest,
  handleQuoteCreateRequest,
  handleQuoteDeleteRequest,
  handleQuotesListRequest,
  handleQuoteUpdateRequest,
  handleVerificationListRequest,
  handleVerificationSetRequest,
} from './functions/_shared/platformUpgrade.ts';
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

type AppRuntimeEnv = AiRuntimeEnv & {
  EUROPEANA_API_KEY?: string;
  SMITHSONIAN_API_KEY?: string;
  DPLA_API_KEY?: string;
  FLICKR_API_KEY?: string;
  GOOGLE_CSE_API_KEY?: string;
  GOOGLE_CSE_CX?: string;
  BING_SEARCH_API_KEY?: string;
  PINTEREST_ACCESS_TOKEN?: string;
  YOUTUBE_API_KEY?: string;
  GOOGLE_BOOKS_API_KEY?: string;
  WORLDCAT_API_KEY?: string;
  ENCYCLOPEDIA_CRON_SECRET?: string;
  SITE_BOT_SECRET?: string;
  BOT_IMPORT_ENABLED?: string;
};

function buildRuntimeEnv(): AppRuntimeEnv {
  return {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VITE_SITE_URL: process.env.VITE_SITE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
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
   * EDITORIAL PLATFORM UPGRADE: QUOTES, FOLLOWS, VERIFICATION, CORRECTIONS, MEDIA POSTS
   * ========================================================================== */
  app.get('/api/quotes', async (req, res) => {
    try {
      await sendWebResponse(res, await handleQuotesListRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب الاقتباسات.' });
    }
  });
  app.post('/api/quotes', async (req, res) => {
    try {
      await sendWebResponse(res, await handleQuoteCreateRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حفظ الاقتباس.' });
    }
  });
  app.put('/api/quotes/:id', async (req, res) => {
    try {
      await sendWebResponse(res, await handleQuoteUpdateRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id)));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث الاقتباس.' });
    }
  });
  app.delete('/api/quotes/:id', async (req, res) => {
    try {
      await sendWebResponse(res, await handleQuoteDeleteRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id)));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حذف الاقتباس.' });
    }
  });

  app.get('/api/follows/summary', async (req, res) => {
    try {
      await sendWebResponse(res, await handleFollowSummaryRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب إحصاءات المتابعة.' });
    }
  });
  app.get('/api/follows/mine', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMyFollowsRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب قائمة المتابعة.' });
    }
  });
  app.post('/api/follows', async (req, res) => {
    try {
      await sendWebResponse(res, await handleFollowCreateRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تسجيل المتابعة.' });
    }
  });
  app.delete('/api/follows', async (req, res) => {
    try {
      await sendWebResponse(res, await handleFollowDeleteRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر إلغاء المتابعة.' });
    }
  });
  app.post('/api/follows/toggle', async (req, res) => {
    try {
      await sendWebResponse(res, await handleFollowToggleRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث حالة المتابعة.' });
    }
  });
  app.delete('/api/follows/toggle', async (req, res) => {
    try {
      await sendWebResponse(res, await handleFollowDeleteRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر إلغاء المتابعة.' });
    }
  });

  app.post('/api/submissions/:id/review-poet', async (req, res) => {
    try {
      await sendWebResponse(
        res,
        await handlePoetApplicationReviewRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id))
      );
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّرت مراجعة طلب الشاعر.' });
    }
  });

  app.get('/api/verification', async (req, res) => {
    try {
      await sendWebResponse(res, await handleVerificationListRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب شارات التوثيق.' });
    }
  });
  app.post('/api/verification/set', async (req, res) => {
    try {
      await sendWebResponse(res, await handleVerificationSetRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث شارة التوثيق.' });
    }
  });

  // Founder-only atomic revoke of role, verification badge, and active sessions (preserves account & posts)
  app.post('/api/admin/users/:id/revoke-role-verification', async (req, res) => {
    try {
      const env = buildRuntimeEnv();
      const auth = await verifyFounderRequest(toWebRequest(req), env);
      if (!auth.ok) {
        res.status(auth.status).json({ ok: false, error: auth.error });
        return;
      }

      const targetUserId = String(req.params.id || '').trim();
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidPattern.test(targetUserId)) {
        res.status(400).json({ ok: false, error: 'معرّف المستخدم غير صالح.' });
        return;
      }
      if (targetUserId === auth.session.userId) {
        res.status(400).json({ ok: false, error: 'لا يمكن سحب الدور أو التوثيق من حساب المسؤول الأعلى الشخصي.' });
        return;
      }

      const supabaseUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
      const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
      if (!supabaseUrl || !anonKey) {
        res.status(503).json({ ok: false, error: 'إعدادات قاعدة البيانات غير متوفرة على الخادم.' });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
      const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/revoke_user_role_and_verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: anonKey,
          Authorization: `Bearer ${auth.session.token}`,
        },
        body: JSON.stringify({
          target_user_id: targetUserId,
          p_reason: reason || null,
        }),
      });

      const rpcText = await rpcRes.text();
      let rpcData: Record<string, unknown> | null = null;
      try {
        rpcData = rpcText ? (JSON.parse(rpcText) as Record<string, unknown>) : null;
      } catch {
        rpcData = null;
      }

      if (!rpcRes.ok) {
        const msg = String(rpcData?.message || rpcData?.error || '');
        const code = String(rpcData?.code || '');
        if (
          code === 'PGRST202' ||
          code === '42883' ||
          msg.toLowerCase().includes('could not find the function')
        ) {
          res.status(503).json({
            ok: false,
            error:
              'الدالة الآمنة revoke_user_role_and_verification غير متاحة بعد. يرجى تطبيق ترحيل 024_rbac_editor_ownership_revoke_role.sql.',
          });
          return;
        }
        res.status(rpcRes.status >= 400 && rpcRes.status < 600 ? rpcRes.status : 502).json({
          ok: false,
          error: msg || 'تعذّر تنفيذ سحب الدور والتوثيق.',
        });
        return;
      }

      res.json({ ok: true, result: rpcData });
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تنفيذ سحب الدور والتوثيق حالياً.' });
    }
  });

  app.post('/api/corrections', async (req, res) => {
    try {
      await sendWebResponse(res, await handleCorrectionSubmitRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر إرسال اقتراح التصحيح.' });
    }
  });
  app.get('/api/corrections', async (req, res) => {
    try {
      await sendWebResponse(res, await handleCorrectionsListRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب طلبات التصحيح.' });
    }
  });
  app.post('/api/corrections/:id/review', async (req, res) => {
    try {
      await sendWebResponse(res, await handleCorrectionReviewRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id)));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر مراجعة طلب التصحيح.' });
    }
  });

  app.get('/api/media-posts', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMediaPostsListRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب منشورات الوسائط.' });
    }
  });
  app.post('/api/media-posts', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMediaPostCreateRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حفظ منشور الوسائط.' });
    }
  });
  app.post('/api/media-posts/reorder', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMediaPostsReorderRequest(toWebRequest(req), buildRuntimeEnv()));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر إعادة ترتيب الوسائط.' });
    }
  });
  app.put('/api/media-posts/:id', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMediaPostUpdateRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id)));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر تحديث منشور الوسائط.' });
    }
  });
  app.delete('/api/media-posts/:id', async (req, res) => {
    try {
      await sendWebResponse(res, await handleMediaPostDeleteRequest(toWebRequest(req), buildRuntimeEnv(), String(req.params.id)));
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حذف منشور الوسائط.' });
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
