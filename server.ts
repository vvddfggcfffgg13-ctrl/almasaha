import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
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
  handleNewsOpenRouterConfigRequest,
  handleNewsOpenRouterModelsRequest,
  handleNewsOpenRouterTestRequest,
  handleNewsArchiveOldRequest,
  handleNewsArchiveRestoreRequest,
  handleNewsCoverTemplatesRequest,
  handleNewsHealthRequest,
  handleNewsItemActionRequest,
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
} from './functions/_shared/media/handlers.ts';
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

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

function buildRuntimeEnv(): NewsRuntimeEnv {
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
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
    CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN,
    AI_KEY_ENCRYPTION_SECRET: process.env.AI_KEY_ENCRYPTION_SECRET,
    NEWS_CRON_SECRET: process.env.NEWS_CRON_SECRET,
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
  const text = await webRes.text();
  res.send(text);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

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

  // Founder-only live model verification (Gemini & OpenRouter)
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
    } catch {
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

  app.all('/api/news/ai/openrouter/config', async (req, res) => {
    try {
      const webRes = await handleNewsOpenRouterConfigRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر حفظ أو قراءة إعدادات OpenRouter.' });
    }
  });

  app.post('/api/news/ai/openrouter/test', async (req, res) => {
    try {
      const webRes = await handleNewsOpenRouterTestRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر اختبار اتصال OpenRouter.' });
    }
  });

  app.get('/api/news/ai/openrouter/models', async (req, res) => {
    try {
      const webRes = await handleNewsOpenRouterModelsRequest(toWebRequest(req), buildRuntimeEnv());
      await sendWebResponse(res, webRes);
    } catch {
      res.status(500).json({ ok: false, error: 'تعذّر جلب قائمة نماذج OpenRouter.' });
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

  // Autonomous, lock-guarded Express background Newsroom scheduler (default: every 15 minutes)
  // Drives independent persisted tasks so fetch, AI processing, retries, publishing,
  // archive image restoration, and image health checks never block one another.
  newsSchedulerActive = true;
  let schedulerBootSynced = false;
  let schedulerTickRunning = false;

  const isTaskDue = (lastRunIso: string | null, intervalMin: number, nowMs: number): boolean => {
    if (!lastRunIso) return true;
    const parsed = Date.parse(lastRunIso);
    if (Number.isNaN(parsed)) return true;
    return nowMs - parsed >= Math.max(5, intervalMin) * 60_000;
  };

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

      const intervalMin = Math.max(5, Math.min(180, cfg.autoPublish.intervalMinutes || 15));
      const intervalMs = intervalMin * 60_000;
      const now = Date.now();
      const nowIso = new Date(now).toISOString();
      let schedulerDirty = false;

      if (!schedulerBootSynced) {
        schedulerBootSynced = true;
        if (cfg.lastRunAt) {
          const parsed = Date.parse(cfg.lastRunAt);
          if (!Number.isNaN(parsed)) {
            lastNewsAutoRunMs = parsed;
            lastNewsAutoRunIso = cfg.lastRunAt;
          }
        }
      }

      // Sync fetch task interval with global newsroom config
      const fetchTask = schedulers.tasks.fetch;
      if (fetchTask.intervalMinutes !== intervalMin) {
        fetchTask.intervalMinutes = intervalMin;
        schedulerDirty = true;
      }

      const markTaskOutcome = (
        taskId: keyof typeof schedulers.tasks,
        ok: boolean,
        errorMsg: string | null,
        autoAction: string | null
      ) => {
        const task = schedulers.tasks[taskId];
        if (!task) return;
        const doneAt = Date.now();
        task.lastRunAt = new Date(doneAt).toISOString();
        task.nextDueAt = new Date(doneAt + Math.max(5, task.intervalMinutes) * 60_000).toISOString();
        if (ok) {
          task.lastSuccessAt = task.lastRunAt;
          task.lastError = null;
          task.consecutiveFailures = 0;
        } else {
          task.lastError = errorMsg;
          task.consecutiveFailures = (task.consecutiveFailures || 0) + 1;
        }
        task.lastAutoAction = autoAction;
        schedulerDirty = true;
      };

      // 1) Primary autonomous fetch + full pipeline
      nextNewsAutoRunIso = new Date((lastNewsAutoRunMs || now) + intervalMs).toISOString();
      const fetchDue = fetchTask.enabled && (lastNewsAutoRunMs === 0 || now - lastNewsAutoRunMs >= intervalMs);
      if (fetchDue) {
        lastNewsAutoRunMs = now;
        lastNewsAutoRunIso = nowIso;
        nextNewsAutoRunIso = new Date(now + intervalMs).toISOString();
        try {
          const summary = await runNewsPipeline({
            env,
            trigger: 'cron',
            mode: 'full',
            geminiCaller: newsGeminiNodeCaller,
          });
          if (!summary.skippedLocked) {
            const allFailed = summary.sourcesChecked > 0 && summary.errors >= summary.sourcesChecked;
            if (!summary.ok || allFailed) {
              consecutiveNewsFailures += 1;
              newsSchedulerAlert =
                consecutiveNewsFailures >= 2
                  ? `تنبيه: تكرر تعثّر دورة الأخبار التلقائية (${consecutiveNewsFailures} مرات متتالية). راجع سجل الأخطاء وحالة المصادر.`
                  : summary.message;
              markTaskOutcome('fetch', false, summary.message, 'ستتم إعادة المحاولة تلقائياً في الدورة القادمة');
            } else {
              consecutiveNewsFailures = 0;
              newsSchedulerAlert = null;
              markTaskOutcome('fetch', true, null, null);
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'خطأ غير متوقع';
          consecutiveNewsFailures += 1;
          newsSchedulerAlert = `تعثرت دورة الجدولة التلقائية (${consecutiveNewsFailures} مرات): ${msg}`;
          markTaskOutcome('fetch', false, msg, 'إعادة المحاولة التلقائية مجدولة');
        }
      }

      // 2) Independent Gemini processing queue task
      const processAiTask = schedulers.tasks.process_ai;
      if (processAiTask.enabled && isTaskDue(processAiTask.lastRunAt, processAiTask.intervalMinutes, Date.now())) {
        try {
          const res = await runNewsPipeline({
            env,
            trigger: 'process_ai',
            mode: 'process_ai',
            geminiCaller: newsGeminiNodeCaller,
          });
          if (!res.skippedLocked) {
            markTaskOutcome('process_ai', res.ok, res.ok ? null : res.message, res.ok ? null : 'بقيت الأخبار في قائمة الانتظار دون فقدان');
          }
        } catch (err) {
          markTaskOutcome('process_ai', false, err instanceof Error ? err.message : 'خطأ في معالجة Gemini', 'تم عزل الخطأ وحفظ الطابور');
        }
      }

      // 3) Independent retry failed queue task
      const retryTask = schedulers.tasks.retry_failed;
      if (retryTask.enabled && isTaskDue(retryTask.lastRunAt, retryTask.intervalMinutes, Date.now())) {
        try {
          const res = await runNewsPipeline({
            env,
            trigger: 'retry_queue',
            mode: 'retry_queue',
            geminiCaller: newsGeminiNodeCaller,
          });
          if (!res.skippedLocked) {
            markTaskOutcome('retry_failed', res.ok, res.ok ? null : res.message, null);
          }
        } catch (err) {
          markTaskOutcome('retry_failed', false, err instanceof Error ? err.message : 'خطأ في إعادة المحاولة', 'سيُعاد الفحص لاحقاً');
        }
      }

      // 4) Independent publish ready task
      const publishTask = schedulers.tasks.publish_ready;
      if (publishTask.enabled && isTaskDue(publishTask.lastRunAt, publishTask.intervalMinutes, Date.now())) {
        try {
          const res = await runNewsPipeline({
            env,
            trigger: 'publish_ready',
            mode: 'publish_ready',
            geminiCaller: newsGeminiNodeCaller,
          });
          if (!res.skippedLocked) {
            markTaskOutcome('publish_ready', res.ok, res.ok ? null : res.message, null);
          }
        } catch (err) {
          markTaskOutcome('publish_ready', false, err instanceof Error ? err.message : 'خطأ في نشر الجاهز', null);
        }
      }

      // 5) Independent resumable archive image restoration task
      const restoreTask = schedulers.tasks.archive_restore;
      if (restoreTask.enabled && isTaskDue(restoreTask.lastRunAt, restoreTask.intervalMinutes, Date.now())) {
        const archiveState = await readArchiveRestoreState(env);
        if (archiveState.autoEnabled && archiveState.status !== 'paused') {
          try {
            const res = await runArchiveMediaRestoreBatch({ env, batchSize: archiveState.batchSize });
            markTaskOutcome(
              'archive_restore',
              res.ok,
              res.ok ? null : res.message || 'تعذرت دفعة الاستعادة',
              res.state.remainingCount === 0 ? 'اكتمل المسح الحالي للأرشيف' : null
            );
          } catch (err) {
            markTaskOutcome('archive_restore', false, err instanceof Error ? err.message : 'خطأ في استعادة صور الأرشيف', 'تم حفظ المؤشر للاستئناف');
          }
        }
      }

      // 6) Independent published image health check task
      const healthTask = schedulers.tasks.image_health;
      if (healthTask.enabled && isTaskDue(healthTask.lastRunAt, healthTask.intervalMinutes, Date.now())) {
        try {
          const res = await runPublishedImageHealthCheck({ env, limit: 12 });
          markTaskOutcome(
            'image_health',
            res.ok,
            null,
            res.broken > 0 ? `تم تحويل ${res.broken} صور تالفة إلى طابور الاستعادة` : null
          );
        } catch (err) {
          markTaskOutcome('image_health', false, err instanceof Error ? err.message : 'تعذّر فحص سلامة الصور', null);
        }
      }

      // 7) Independent source refresh & expired cooldown recovery task
      const sourceRefreshTask = schedulers.tasks.source_refresh;
      if (sourceRefreshTask && sourceRefreshTask.enabled && isTaskDue(sourceRefreshTask.lastRunAt, sourceRefreshTask.intervalMinutes, Date.now())) {
        try {
          const freshCfg = await readNewsConfig(env);
          const nowCheck = Date.now();
          let recovered = 0;
          const nextSources = (freshCfg.sources || []).map((src) => {
            if (src.cooldownUntil && Date.parse(src.cooldownUntil) <= nowCheck) {
              recovered += 1;
              return { ...src, cooldownUntil: null, consecutiveFailures: 0 };
            }
            return src;
          });
          if (recovered > 0) {
            await writeNewsConfig(env, { ...freshCfg, sources: nextSources });
          }
          markTaskOutcome(
            'source_refresh',
            true,
            null,
            recovered > 0 ? `أُعيد تفعيل ${recovered} مصادر بعد انتهاء فترة التهدئة` : 'جميع المصادر ضمن حالة طبيعية'
          );
        } catch (err) {
          markTaskOutcome('source_refresh', false, err instanceof Error ? err.message : 'تعذّر تحديث حالة المصادر', null);
        }
      }

      // 8) Independent service & Gemini key pool monitor task (zero raw key exposure)
      const monitorTask = schedulers.tasks.service_monitor;
      if (monitorTask && monitorTask.enabled && isTaskDue(monitorTask.lastRunAt, monitorTask.intervalMinutes, Date.now())) {
        try {
          const aiInfo = await getPublicNewsAiConfig(env);
          const activeKeys = (aiInfo.keys || []).filter((k) => k.enabled && k.status === 'active').length;
          const envFallbackReady = aiInfo.keySource === 'env_news' || aiInfo.keySource === 'env_gemini';
          const locked = isNewsPipelineLocked();
          const ok = Boolean(aiInfo.hasKey);
          markTaskOutcome(
            'service_monitor',
            ok,
            ok ? null : 'لا يوجد مفتاح Gemini نشط حالياً في الخادم.',
            locked
              ? 'مسار الأخبار يعمل حالياً بقفل منع التداخل'
              : `مفاتيح نشطة: ${activeKeys}${envFallbackReady ? ' + مفتاح البيئة' : ''}`
          );
        } catch (err) {
          markTaskOutcome('service_monitor', false, err instanceof Error ? err.message : 'تعذّر فحص حالة الخدمات', null);
        }
      }

      if (schedulerDirty) {
        await writeNewsSchedulerState(env, schedulers);
      }
    } catch (err) {
      consecutiveNewsFailures += 1;
      newsSchedulerAlert = `تعثرت دورة الجدولة التلقائية (${consecutiveNewsFailures} مرات): ${err instanceof Error ? err.message : 'خطأ غير متوقع'}`;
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
