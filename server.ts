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
  handleAiStatusRequest,
  handleAskAlmasahaRequest,
  handleSmartEditorRequest,
} from './functions/_shared/ai/handlers.ts';
import { extractGeminiInteractionText } from './functions/_shared/ai/providers.ts';
import type { AiRuntimeEnv, GeminiServerCaller } from './functions/_shared/ai/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

function buildRuntimeEnv(): AiRuntimeEnv {
  return {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_URL: process.env.SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    VITE_SITE_URL: process.env.VITE_SITE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    AI_KEY_ENCRYPTION_SECRET: process.env.AI_KEY_ENCRYPTION_SECRET,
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
  const text = await webRes.text();
  res.send(text);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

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

  // Founder-only Smart Editor generation endpoint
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

  app.listen(PORT, HOST, () => {
    console.log(`ALMASAHA server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
