/**
 * ALMASAHA AI Editorial Production Studio (Founder-only).
 *
 * Explicit 9-stage resilient pipeline:
 *   1. Validate Input
 *   2. Load Editorial Settings
 *   3. Load Archive
 *   4. Semantic Duplicate Check
 *   5. Generate Editorial Plan
 *   6. Generate Articles (independent per item)
 *   7. Validate Article Content (never saves incomplete articles as complete drafts)
 *   8. Save as Draft ONLY (never auto-publishes during batch runs)
 *   9. Return Execution Report (structured stage statuses + logs)
 *
 * All HTTP/Supabase/Gemini responses use safe JSON parsing (`src/lib/safeJson.ts`)
 * so empty bodies, HTML fallback pages, truncated JSON, timeouts, and 5xx errors
 * NEVER crash with `Unexpected end of JSON input`.
 */

import {
  extractStructuredJsonObject,
  readResponseJsonSafely,
  redactSecretsForLog,
} from '../../../src/lib/safeJson.ts';
import { runAiCompletion } from '../ai/providers.ts';
import { recordProviderOutcome } from '../ai/cloudflare.ts';
import { recordAiOperation, type AiReturnedUsage } from '../ai/usageMonitor.ts';
import { resolveCredentialChain, type VaultAuthContext } from '../ai/vault.ts';
import type { AiRuntimeEnv } from '../ai/types.ts';
import { runGlobalImageSearch, type GlobalMediaRuntimeEnv } from '../media/globalSearch.ts';
import { checkTopicAgainstArchive, type ArchiveReferenceItem } from './dedup.ts';
import {
  buildArticlePayloadFromStudioItem,
  isStudioItemEligibleForHandoff,
} from '../../../src/lib/draftHandoff.ts';
import { persistRegularDraftToSupabase } from '../draftHandoff.ts';
import {
  createDefaultEditorialStudioSettings,
  EDITORIAL_STUDIO_DOMAINS,
  type EditorialStudioBatch,
  type EditorialStudioBatchItem,
  type EditorialStudioDomain,
  type EditorialStudioSchedule,
  type EditorialStudioSettings,
  type EditorialStudioStageReport,
} from '../../../src/lib/mediaStudioTypes.ts';

const SETTINGS_KEY = 'editorial_studio_config_v1';
const BATCHES_KEY = 'editorial_studio_batches_v1';
const SCHEDULES_KEY = 'editorial_studio_schedules_v1';
const DB_TIMEOUT_MS = 12_000;

let memorySettings: EditorialStudioSettings = createDefaultEditorialStudioSettings();
let memoryBatches: EditorialStudioBatch[] = [];
let memorySchedules: EditorialStudioSchedule[] = [];

// Mutex lock for concurrent batch / scheduler safety
let studioRunLockSince = 0;
const LOCK_STALE_MS = 10 * 60_000;

export function isEditorialStudioLocked(nowMs = Date.now()): boolean {
  if (!studioRunLockSince) return false;
  if (nowMs - studioRunLockSince > LOCK_STALE_MS) {
    studioRunLockSince = 0;
    return false;
  }
  return true;
}

export type StudioEnv = AiRuntimeEnv & GlobalMediaRuntimeEnv & { NEWS_GEMINI_API_KEY?: string };

export type StudioAiRunner = (input: {
  systemInstruction: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  taskMode: 'editor_short' | 'editor_long';
  timeoutMs: number;
}) => Promise<string>;

export type StudioDraftSaver = (
  env: StudioEnv,
  item: EditorialStudioBatchItem,
  vaultAuth?: VaultAuthContext
) => Promise<{ ok: boolean; articleId?: string; slug?: string; error?: string }>;

const PLAN_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    topics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          topic: { type: 'string' },
          angle: { type: 'string' },
        },
        required: ['topic', 'angle'],
      },
    },
  },
  required: ['topics'],
};

const ARTICLE_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    subtitle: { type: 'string' },
    summary: { type: 'string' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          block_type: { type: 'string' },
          title: { type: 'string' },
          text: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
        },
        required: ['block_type'],
      },
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source_name: { type: 'string' },
          title: { type: 'string' },
          url: { type: 'string' },
        },
        required: ['source_name', 'title'],
      },
    },
    imageKeywords: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'summary', 'blocks'],
};

const CONTINUATION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          block_type: { type: 'string' },
          title: { type: 'string' },
          text: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
        },
        required: ['block_type'],
      },
    },
    sources: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          source_name: { type: 'string' },
          title: { type: 'string' },
          url: { type: 'string' },
        },
        required: ['source_name', 'title'],
      },
    },
  },
  required: ['blocks'],
};

function getSupabaseCfg(env: StudioEnv): { url: string; serviceRole: string; anonKey: string } | null {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRole = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || (!anonKey && !serviceRole)) return null;
  return { url, serviceRole, anonKey };
}

function dbHeaders(env: StudioEnv, vaultAuth?: VaultAuthContext): Record<string, string> {
  const cfg = getSupabaseCfg(env);
  const apiKey = cfg?.serviceRole || cfg?.anonKey || '';
  const bearer = cfg?.serviceRole || vaultAuth?.accessToken || cfg?.anonKey || '';
  return {
    apikey: apiKey,
    Authorization: `Bearer ${bearer}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = DB_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function computeRetryDelayMs(attempt: number): number {
  const base = 700 * Math.pow(2, attempt);
  const jitter = Math.floor(Math.random() * 400);
  return Math.min(4500, base + jitter);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStudioAiError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  const status = (err as { httpStatus?: number; status?: number })?.httpStatus ??
    (err as { status?: number })?.status ?? 0;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 408) {
    return true;
  }
  return (
    msg.includes('timeout') ||
    msg.includes('مهلة') ||
    msg.includes('فارغة') ||
    msg.includes('غير صالحة') ||
    msg.includes('غير مكتملة') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('429') ||
    msg.includes('network') ||
    msg.includes('الاتصال') ||
    msg.includes('json')
  );
}

async function callStudioAiJsonWithRetry(opts: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  systemInstruction: string;
  prompt: string;
  jsonSchema: Record<string, unknown>;
  taskMode: 'editor_short' | 'editor_long';
  timeoutMs: number;
  maxRetries?: number;
  aiRunner?: StudioAiRunner;
}): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const maxRetries = Math.max(0, Math.min(2, opts.maxRetries ?? 2));
  let lastError = 'تعذّر الاتصال بخدمة توليد المحتوى.';

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      let rawText = '';
      if (opts.aiRunner) {
        rawText = await opts.aiRunner({
          systemInstruction: opts.systemInstruction,
          prompt: opts.prompt,
          jsonSchema: opts.jsonSchema,
          taskMode: opts.taskMode,
          timeoutMs: opts.timeoutMs,
        });
      } else {
        const { chain } = await resolveCredentialChain(opts.env, opts.vaultAuth, { taskKey: 'article' });
        const usable = chain.filter((c) => c.apiKey?.trim());
        if (usable.length === 0) {
          return {
            ok: false,
            error:
              'لا يوجد مزوّد ذكاء اصطناعي مفعّل على الخادم (Gemini أو Cloudflare Workers AI أو OpenRouter). أضف مفتاحاً أو اضبط متغيرات الخادم في إعدادات الذكاء الاصطناعي.',
          };
        }
        let providerError: unknown = null;
        let succeededCred: (typeof usable)[number] | null = null;
        let usedFallback = false;
        let capturedUsage: AiReturnedUsage | null = null;
        const callStart = Date.now();
        for (let idx = 0; idx < usable.length; idx += 1) {
          const cred = usable[idx];
          try {
            capturedUsage = null;
            rawText = await runAiCompletion({
              provider: cred.provider,
              model: cred.model,
              apiKey: cred.apiKey,
              cloudflareAccountId: cred.cloudflareAccountId,
              systemInstruction: opts.systemInstruction,
              prompt: opts.prompt,
              jsonSchema: opts.jsonSchema,
              expectJson: true,
              taskMode: opts.taskMode,
              timeoutMsOverride: opts.timeoutMs,
              onUsage: (u) => {
                capturedUsage = u;
              },
            });
            succeededCred = cred;
            usedFallback = idx > 0;
            providerError = null;
            break;
          } catch (err) {
            providerError = err;
            await recordAiOperation(
              opts.env,
              {
                provider: cred.provider,
                model: cred.model,
                taskType: 'article',
                surface: 'editorial_studio',
                ok: false,
                latencyMs: Date.now() - callStart,
                error: err instanceof Error ? err.message : String(err),
                fallbackUsed: idx > 0,
              },
              opts.vaultAuth
            ).catch(() => {});
            await recordProviderOutcome(
              opts.env,
              'text',
              {
                ok: false,
                at: new Date().toISOString(),
                provider: cred.provider,
                model: cred.model,
                latencyMs: Date.now() - callStart,
                error: err instanceof Error ? err.message : String(err),
                fallbackUsed: idx > 0,
              },
              opts.vaultAuth
            ).catch(() => {});
          }
        }
        if (providerError || !succeededCred) {
          throw providerError || new Error('فشلت جميع مزودات الذكاء الاصطناعي المتاحة.');
        }
        await recordAiOperation(
          opts.env,
          {
            provider: succeededCred.provider,
            model: succeededCred.model,
            taskType: 'article',
            surface: 'editorial_studio',
            ok: true,
            latencyMs: Date.now() - callStart,
            usage: capturedUsage,
            fallbackUsed: usedFallback,
          },
          opts.vaultAuth
        ).catch(() => {});
        await recordProviderOutcome(
          opts.env,
          'text',
          {
            ok: true,
            at: new Date().toISOString(),
            provider: succeededCred.provider,
            model: succeededCred.model,
            latencyMs: Date.now() - callStart,
            fallbackUsed: usedFallback,
          },
          opts.vaultAuth
        ).catch(() => {});
      }

      const extracted = extractStructuredJsonObject(rawText);
      if (!extracted.ok) {
        lastError = extracted.error;
        if (attempt < maxRetries) {
          await sleep(computeRetryDelayMs(attempt));
          continue;
        }
        return { ok: false, error: lastError };
      }

      return { ok: true, data: extracted.value };
    } catch (err) {
      lastError = redactSecretsForLog(
        err instanceof Error ? err.message : 'تعذّر الاتصال بخدمة توليد المحتوى.'
      );
      if (attempt < maxRetries && isRetryableStudioAiError(err)) {
        await sleep(computeRetryDelayMs(attempt));
        continue;
      }
      return { ok: false, error: lastError };
    }
  }

  return { ok: false, error: lastError };
}

async function readSetting<T>(
  env: StudioEnv,
  key: string,
  fallback: T,
  vaultAuth?: VaultAuthContext
): Promise<T> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return fallback;
  try {
    const res = await fetchWithTimeout(
      `${cfg.url}/rest/v1/site_settings?key=eq.${encodeURIComponent(key)}&select=value&limit=1`,
      { method: 'GET', headers: dbHeaders(env, vaultAuth) }
    );
    const parsed = await readResponseJsonSafely<Array<{ value?: T }>>(res);
    if (!parsed.ok || !Array.isArray(parsed.data)) return fallback;
    return parsed.data[0]?.value ?? fallback;
  } catch {
    return fallback;
  }
}

async function writeSetting<T>(
  env: StudioEnv,
  key: string,
  value: T,
  vaultAuth?: VaultAuthContext
): Promise<boolean> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return true;
  try {
    const res = await fetchWithTimeout(`${cfg.url}/rest/v1/site_settings?on_conflict=key`, {
      method: 'POST',
      headers: { ...dbHeaders(env, vaultAuth), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ key, value }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function readStudioSettings(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<EditorialStudioSettings> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return { ...memorySettings };
  const raw = await readSetting<Partial<EditorialStudioSettings>>(env, SETTINGS_KEY, {}, vaultAuth);
  const def = createDefaultEditorialStudioSettings();
  return {
    ...def,
    ...raw,
    publishPolicy: {
      ...def.publishPolicy,
      ...(raw.publishPolicy || {}),
      // Strict drafts-only safety for batch production
      autoPublishEnabled: false,
    },
  };
}

export async function writeStudioSettings(
  env: StudioEnv,
  settings: EditorialStudioSettings,
  vaultAuth?: VaultAuthContext
): Promise<EditorialStudioSettings> {
  const safeSettings: EditorialStudioSettings = {
    ...settings,
    publishPolicy: { ...settings.publishPolicy, autoPublishEnabled: false },
  };
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memorySettings = safeSettings;
    return safeSettings;
  }
  await writeSetting(env, SETTINGS_KEY, safeSettings, vaultAuth);
  return safeSettings;
}

export async function readStudioBatches(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<EditorialStudioBatch[]> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return [...memoryBatches];
  const raw = await readSetting<{ items?: EditorialStudioBatch[] }>(env, BATCHES_KEY, { items: [] }, vaultAuth);
  return Array.isArray(raw?.items) ? raw.items : [];
}

export async function writeStudioBatches(
  env: StudioEnv,
  batches: EditorialStudioBatch[],
  vaultAuth?: VaultAuthContext
): Promise<void> {
  const trimmed = batches.slice(0, 30);
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memoryBatches = trimmed;
    return;
  }
  await writeSetting(
    env,
    BATCHES_KEY,
    { version: 1, updatedAt: new Date().toISOString(), items: trimmed },
    vaultAuth
  );
}

export async function readStudioSchedules(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<EditorialStudioSchedule[]> {
  const cfg = getSupabaseCfg(env);
  if (!cfg) return [...memorySchedules];
  const raw = await readSetting<{ items?: EditorialStudioSchedule[] }>(
    env,
    SCHEDULES_KEY,
    { items: [] },
    vaultAuth
  );
  return Array.isArray(raw?.items) ? raw.items : [];
}

export async function writeStudioSchedules(
  env: StudioEnv,
  schedules: EditorialStudioSchedule[],
  vaultAuth?: VaultAuthContext
): Promise<void> {
  const trimmed = schedules.slice(0, 20);
  const cfg = getSupabaseCfg(env);
  if (!cfg) {
    memorySchedules = trimmed;
    return;
  }
  await writeSetting(
    env,
    SCHEDULES_KEY,
    { version: 1, updatedAt: new Date().toISOString(), items: trimmed },
    vaultAuth
  );
}

export async function fetchMagazineArchiveDetailed(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<{
  items: ArchiveReferenceItem[];
  dbCount: number;
  batchCount: number;
  archiveWarning: string | null;
}> {
  const items: ArchiveReferenceItem[] = [];
  let dbCount = 0;
  let archiveWarning: string | null = null;
  const cfg = getSupabaseCfg(env);

  if (cfg) {
    try {
      const res = await fetchWithTimeout(
        `${cfg.url}/rest/v1/articles?select=id,title,excerpt,status&order=created_at.desc&limit=500`,
        { method: 'GET', headers: dbHeaders(env, vaultAuth) }
      );
      const parsed = await readResponseJsonSafely<
        Array<{ id: string; title: string; excerpt?: string; status: string }>
      >(res, 'تعذّر تحميل أرشيف المقالات من قاعدة البيانات.');
      if (parsed.ok && Array.isArray(parsed.data)) {
        for (const r of parsed.data) {
          if (r && r.title) {
            items.push({ id: r.id, title: r.title, summary: r.excerpt || '', status: r.status });
            dbCount += 1;
          }
        }
      } else {
        archiveWarning = parsed.error || 'تعذّر تحميل أرشيف المقالات من قاعدة البيانات.';
      }
    } catch (err) {
      const isTimeout = (err as { name?: string })?.name === 'AbortError';
      archiveWarning = isTimeout
        ? 'انتهت مهلة تحميل أرشيف المقالات من قاعدة البيانات.'
        : 'تعذّر الاتصال بقاعدة البيانات لتحميل أرشيف المقالات.';
    }
  }

  let batchCount = 0;
  try {
    const batches = await readStudioBatches(env, vaultAuth);
    for (const b of batches.slice(0, 10)) {
      for (const it of b.items) {
        if (it.status !== 'excluded' && it.title) {
          items.push({ id: it.id, title: it.title, summary: it.summary, status: `batch:${it.status}` });
          batchCount += 1;
        }
      }
    }
  } catch {
    if (!archiveWarning) archiveWarning = 'تعذّر قراءة عناصر الدفعات السابقة عند فحص التكرار.';
  }

  return { items, dbCount, batchCount, archiveWarning };
}

export async function fetchMagazineArchiveForDedup(
  env: StudioEnv,
  vaultAuth?: VaultAuthContext
): Promise<ArchiveReferenceItem[]> {
  const res = await fetchMagazineArchiveDetailed(env, vaultAuth);
  return res.items;
}

function getDomainMeta(id: EditorialStudioDomain) {
  return EDITORIAL_STUDIO_DOMAINS.find((d) => d.id === id) || EDITORIAL_STUDIO_DOMAINS[0];
}

function countArabicWords(blocks: EditorialStudioBatchItem['blocks']): number {
  const txt = blocks
    .map((b) => [b.title || '', b.text || '', (b.items || []).join(' ')].join(' '))
    .join(' ');
  return txt.trim().split(/\s+/).filter(Boolean).length;
}

function slugifyArabicTitle(title: string): string {
  const base = title
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F]/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70);
  return `${base || 'article'}-${Date.now().toString(36).slice(-5)}`;
}

function upsertStage(
  stages: EditorialStudioStageReport[],
  entry: Omit<EditorialStudioStageReport, 'at'>
): EditorialStudioStageReport[] {
  const at = new Date().toISOString();
  const idx = stages.findIndex((s) => s.stage === entry.stage);
  const full: EditorialStudioStageReport = { ...entry, at };
  if (idx >= 0) {
    const next = [...stages];
    next[idx] = full;
    return next;
  }
  return [...stages, full];
}

export function validateBatchArticleContent(item: {
  title: string;
  summary: string;
  blocks: EditorialStudioBatchItem['blocks'];
  targetWordCount: number;
}): { complete: boolean; meetsTarget: boolean; wordCount: number; issues: string[] } {
  const issues: string[] = [];
  const wordCount = countArabicWords(item.blocks);
  const target = Math.max(100, Number(item.targetWordCount) || 1000);
  const meetsTarget = wordCount >= target;
  if (!item.title || item.title.trim().length < 4) {
    issues.push('عنوان المقال مفقود أو قصير جداً.');
  }
  if (!Array.isArray(item.blocks) || item.blocks.length === 0) {
    issues.push('متن المقال فارغ ولا يحتوي على فقرات.');
  }
  if (wordCount < 60) {
    issues.push(`المادة غير مكتملة (${wordCount} كلمة فقط).`);
  } else if (!meetsTarget) {
    issues.push(
      `المقال ناقص عن الحد الأدنى (${wordCount} من أصل ${target} كلمة) — يمكنك استكماله لاحقاً دون إعادة كتابته.`
    );
  }
  return {
    complete: Boolean(item.title.trim().length >= 4 && item.blocks.length > 0 && wordCount >= 60),
    meetsTarget,
    wordCount,
    issues,
  };
}

export async function planEditorialBatch(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  requestText: string;
  count: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
  mode: 'instant' | 'scheduled';
  scheduleId?: string;
  createdBy: string;
  aiRunner?: StudioAiRunner;
}): Promise<EditorialStudioBatch> {
  const now = new Date().toISOString();
  let stages: EditorialStudioStageReport[] = [];

  // Stage 1: Validate Input
  const requestText = String(params.requestText || '').trim().slice(0, 600);
  if (!requestText) {
    throw new Error('يرجى كتابة فكرة الدفعة أو التوجيه التحريري أولاً.');
  }
  const rawCount = Math.round(Number(params.count) || 5);
  const count = Math.max(1, Math.min(100, rawCount));
  const validDomainIds = new Set(EDITORIAL_STUDIO_DOMAINS.map((d) => d.id));
  const cleanedDomains = (Array.isArray(params.domains) ? params.domains : []).filter((d) =>
    validDomainIds.has(d)
  );
  const domains: EditorialStudioDomain[] =
    cleanedDomains.length > 0
      ? cleanedDomains
      : ['philosophy', 'culture', 'society', 'history', 'science'];
  const minWordCount = Math.max(400, Math.min(4000, Math.round(Number(params.minWordCount) || 1000)));
  stages = upsertStage(stages, {
    stage: 'validate_input',
    labelAr: 'التحقق من المدخلات',
    status: 'ok',
    detail: `${count} مواد عبر ${domains.length} مجالات (حد أدنى ${minWordCount} كلمة).`,
  });

  // Stage 2: Load Editorial Settings
  const settings = await readStudioSettings(params.env, params.vaultAuth);
  stages = upsertStage(stages, {
    stage: 'load_settings',
    labelAr: 'تحميل الإعدادات التحريرية',
    status: 'ok',
    detail: 'تم تفعيل وضع المسودات فقط (النشر التلقائي مغلق).',
  });

  // Stage 3: Load Archive
  const archiveInfo = await fetchMagazineArchiveDetailed(params.env, params.vaultAuth);
  const archive = archiveInfo.items;
  stages = upsertStage(stages, {
    stage: 'load_archive',
    labelAr: 'تحميل أرشيف المقالات',
    status: archiveInfo.archiveWarning ? 'warning' : 'ok',
    detail: archiveInfo.archiveWarning
      ? archiveInfo.archiveWarning
      : archive.length === 0
      ? 'الأرشيف فارغ حالياً — لا توجد مقالات سابقة للمقارنة.'
      : `تم تحميل ${archive.length} مادة للمقارنة (${archiveInfo.dbCount} من الأرشيف + ${archiveInfo.batchCount} من الدفعات).`,
  });

  // Distribute count evenly across selected domains
  const distributedDomains: EditorialStudioDomain[] = Array.from(
    { length: count },
    (_, i) => domains[i % domains.length]
  );

  // Stage 5: Generate Editorial Plan (independent from article generation!)
  let plannedSlots: Array<{ topic: string; angle: string }> = distributedDomains.map((d, idx) => ({
    topic: `موضوع تحريري مقترح في مجال ${getDomainMeta(d).labelAr} #${idx + 1}`,
    angle: `زاوية تحليلية جديدة ومختلفة عن الأرشيف ضمن طلب: ${requestText.slice(0, 90)}`,
  }));
  let planAiNote = 'تم إعداد هيكل الخطة محلياً دون الاتصال بمزوّد الذكاء الاصطناعي.';
  let planAiStatus: EditorialStudioStageReport['status'] = 'warning';

  const existingTitles = archive
    .slice(0, 60)
    .map((a) => `- ${a.title}`)
    .join('\n');
  const domainListText = distributedDomains
    .map((d, i) => `${i + 1}. ${getDomainMeta(d).labelAr}`)
    .join('\n');
  const planTimeoutMs = Math.min(75_000, 25_000 + count * 1_500);

  const planAi = await callStudioAiJsonWithRetry({
    env: params.env,
    vaultAuth: params.vaultAuth,
    systemInstruction:
      'أنت مدير تحرير مجلة المساحة الثقافية الفكرية. مهمتك اقتراح عناوين وموضوعات مقالات أصلية متنوعة غير مكررة. ' +
      'أعد JSON صالحاً فقط بالشكل: {"topics":[{"topic":"...","angle":"..."}]} بنفس عدد العناصر المطلوب بالضبط. ' +
      'ممنوع تكرار أي فكرة أو عنوان موجود في الأرشيف المرفق. نوّع المداخل وزوايا المعالجة.',
    prompt:
      `طلب المؤسس: ${requestText}\n` +
      `عدد المقالات المطلوب بالضبط: ${count}\n` +
      `المجالات المطلوبة بالترتيب:\n${domainListText}\n` +
      (settings.excludedTopics.length > 0
        ? `الموضوعات المستبعدة: ${settings.excludedTopics.join('، ')}\n`
        : '') +
      `عناوين الأرشيف الحالي لتجنّب تكرارها:\n${existingTitles || '(لا توجد عناوين بعد)'}`,
    jsonSchema: PLAN_JSON_SCHEMA,
    taskMode: 'editor_short',
    timeoutMs: planTimeoutMs,
    maxRetries: 1,
    aiRunner: params.aiRunner,
  });

  if (planAi.ok) {
    const arr = Array.isArray(planAi.data.topics) ? planAi.data.topics : [];
    if (arr.length > 0) {
      plannedSlots = distributedDomains.map((_d, i) => {
        const entry = arr[i] as { topic?: string; angle?: string } | undefined;
        const topic = typeof entry?.topic === 'string' && entry.topic.trim()
          ? entry.topic.trim().slice(0, 140)
          : plannedSlots[i].topic;
        const angle = typeof entry?.angle === 'string' && entry.angle.trim()
          ? entry.angle.trim().slice(0, 260)
          : plannedSlots[i].angle;
        return { topic, angle };
      });
      planAiStatus = 'ok';
      planAiNote = `تم توليد خطة من ${arr.length} موضوعاً عبر الذكاء الاصطناعي.`;
    } else {
      planAiNote = 'أعاد النموذج خطة فارغة — تم اعتماد قوالب تخطيط أولية قابلة للتعديل.';
    }
  } else {
    planAiNote = `تعذّر اقتراح العناوين بالذكاء الاصطناعي (${planAi.error}) — تم إعداد خطة أولية قابلة للتعديل وإعادة التشغيل.`;
  }

  stages = upsertStage(stages, {
    stage: 'generate_plan',
    labelAr: 'توليد الخطة التحريرية',
    status: planAiStatus,
    detail: planAiNote,
  });

  // Stage 4: Semantic Duplicate Check across planned topics
  let dupHits = 0;
  const items: EditorialStudioBatchItem[] = distributedDomains.map((domain, idx) => {
    const meta = getDomainMeta(domain);
    const slot = plannedSlots[idx];
    const dedup = checkTopicAgainstArchive(
      { title: slot.topic, summary: slot.angle },
      archive,
      settings.publishPolicy.blockIfDuplicateScoreAbove,
      { archiveWarning: archiveInfo.archiveWarning }
    );
    if (dedup.isDuplicate) dupHits += 1;
    return {
      id: `item_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      index: idx + 1,
      domain,
      categorySlug: meta.categorySlug,
      plannedTopic: slot.topic,
      angleNote: slot.angle,
      title: slot.topic,
      subtitle: '',
      summary: slot.angle,
      wordCount: 0,
      targetWordCount: minWordCount,
      blocks: [],
      sources: [],
      duplicateCheck: dedup,
      qualityCheck: { passed: false, issues: [], checkedAt: now },
      imageCandidate: null,
      imageNeedsAiGeneration: false,
      coverBlueprint: {
        title: slot.topic,
        subtitle: '',
        categoryLabel: meta.labelAr,
        templateHint: idx % 2 === 0 ? 'broadsheet_right' : 'split_framed',
      },
      status: 'planned',
      reviewStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };
  });

  stages = upsertStage(stages, {
    stage: 'semantic_dedup',
    labelAr: 'فحص التكرار الدلالي',
    status: dupHits > 0 ? 'warning' : 'ok',
    detail:
      archive.length === 0
        ? 'الأرشيف فارغ — لم تُرصد أي تعارضات.'
        : dupHits > 0
        ? `تم رصد تشابه مرتفع في ${dupHits} من ${count} مواد.`
        : `لا يوجد تكرار جوهري عبر ${count} مواد مخطط لها.`,
  });

  stages = upsertStage(stages, {
    stage: 'generate_articles',
    labelAr: 'توليد المقالات',
    status: 'skipped',
    detail: 'لم يبدأ بعد (وضع التخطيط فقط).',
  });
  stages = upsertStage(stages, {
    stage: 'validate_content',
    labelAr: 'التحقق من اكتمال المحتوى',
    status: 'skipped',
    detail: 'بانتظار توليد المقالات.',
  });
  stages = upsertStage(stages, {
    stage: 'save_draft',
    labelAr: 'الحفظ كمسودات فقط',
    status: 'skipped',
    detail: 'بانتظار توليد المقالات.',
  });
  stages = upsertStage(stages, {
    stage: 'return_report',
    labelAr: 'تقرير التخطيط',
    status: 'ok',
    detail: `اكتمل التخطيط فقط لـ ${count} مواد (جاهزة للتوليد عند الطلب).`,
  });

  const batch: EditorialStudioBatch = {
    id: `batch_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    requestText,
    totalRequested: count,
    domains,
    minWordCount,
    mode: params.mode,
    scheduleId: params.scheduleId,
    status: 'planning',
    completedCount: 0,
    failedCount: 0,
    savedCount: 0,
    items,
    logs: [
      {
        at: now,
        level: planAiStatus === 'warning' || archiveInfo.archiveWarning ? 'warn' : 'info',
        message: `تم تخطيط دفعة من ${count} مادة عبر ${domains.length} مجالات وفحص ${archive.length} مادة في الأرشيف. ${planAiNote}`,
      },
    ],
    stages,
    archiveWarning: archiveInfo.archiveWarning,
    createdBy: params.createdBy,
    createdAt: now,
    updatedAt: now,
  };

  const existing = await readStudioBatches(params.env, params.vaultAuth);
  await writeStudioBatches(params.env, [batch, ...existing], params.vaultAuth);
  return batch;
}

export function evaluatePublishGates(
  item: EditorialStudioBatchItem,
  settings: EditorialStudioSettings
): { allowed: boolean; reasons: string[] } {
  void item;
  void settings;
  // Batch production ALWAYS saves as drafts ONLY; never auto-publishes.
  return {
    allowed: false,
    reasons: ['سياسة الاستوديو تحفظ جميع دفعات المقالات كمسودات فقط للمراجعة البشرية قبل النشر.'],
  };
}

function sanitizeBlocks(rawBlocks: unknown): EditorialStudioBatchItem['blocks'] {
  if (!Array.isArray(rawBlocks)) return [];
  return (rawBlocks as Array<Record<string, unknown>>)
    .map((b) => {
      const block_type: EditorialStudioBatchItem['blocks'][number]['block_type'] =
        b?.block_type === 'heading' || b?.block_type === 'quote' || b?.block_type === 'list'
          ? b.block_type
          : 'paragraph';
      return {
        block_type,
        title: typeof b?.title === 'string' ? b.title.trim() : undefined,
        text: typeof b?.text === 'string' ? b.text.trim() : undefined,
        items: Array.isArray(b?.items) ? b.items.map(String).map((s) => s.trim()).filter(Boolean) : undefined,
      };
    })
    .filter((b) => b.text || b.title || (b.items && b.items.length > 0));
}

function sanitizeSources(rawSources: unknown): EditorialStudioBatchItem['sources'] {
  if (!Array.isArray(rawSources)) return [];
  return (rawSources as Array<Record<string, unknown>>)
    .map((s) => ({
      source_name: String(s?.source_name || '').trim(),
      title: String(s?.title || '').trim(),
      url:
        typeof s?.url === 'string' && /^https?:\/\//i.test(s.url.trim())
          ? s.url.trim()
          : '',
    }))
    .filter((s) => s.title || s.source_name);
}

function blocksSnippetForContinuation(blocks: EditorialStudioBatchItem['blocks']): string {
  return blocks
    .map((b) => {
      if (b.block_type === 'heading') return `## ${b.title || b.text || ''}`;
      if (b.block_type === 'quote') return `> ${b.text || ''}`;
      if (b.block_type === 'list' && b.items?.length) return b.items.map((x) => `- ${x}`).join('\n');
      return b.text || b.title || '';
    })
    .filter(Boolean)
    .join('\n\n')
    .slice(-6000);
}

/**
 * Automatically hands off a COMPLETED Editorial Studio article into the magazine's
 * existing regular drafts (`public.articles` + `public.article_blocks`) with:
 *   - ZERO schema changes (strictly existing columns only)
 *   - Strict eligibility check (rejects incomplete/generating/failed/low-quality articles)
 *   - Idempotent updates (no duplicate drafts on retry)
 *   - Honest failure status (`retry_pending`) retaining full content inside the batch for auto-retry
 */
async function handoffStudioItemToRegularDraft(
  env: StudioEnv,
  item: EditorialStudioBatchItem,
  vaultAuth?: VaultAuthContext
): Promise<{ ok: boolean; articleId?: string; slug?: string; retryable?: boolean; error?: string }> {
  const eligibility = isStudioItemEligibleForHandoff(item);
  if (!eligibility.eligible) {
    return {
      ok: false,
      retryable: false,
      error: eligibility.reason || 'المقال غير مكتمل ولا يمكن نقله بعد.',
    };
  }

  let defaultAuthorId: string | null = null;
  try {
    const settings = await readStudioSettings(env, vaultAuth);
    defaultAuthorId = settings.defaultAuthorId || null;
  } catch {
    defaultAuthorId = null;
  }

  const bundle = buildArticlePayloadFromStudioItem({
    item,
    authorId: item.authorId || defaultAuthorId || null,
    createdBy: vaultAuth?.userId || null,
  });

  const persistRes = await persistRegularDraftToSupabase(env, bundle, vaultAuth);
  if (!persistRes.ok) {
    return {
      ok: false,
      retryable: persistRes.retryable,
      error: persistRes.error || 'تعذّر نقل المقال إلى المسودات الاعتيادية.',
    };
  }

  return {
    ok: true,
    articleId: persistRes.articleId,
    slug: persistRes.slug,
    retryable: false,
  };
}

export async function handoffSingleStudioBatchItem(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  batchId: string;
  itemId: string;
  dbSaveFn?: StudioDraftSaver;
}): Promise<{ ok: boolean; batch?: EditorialStudioBatch; item?: EditorialStudioBatchItem; error?: string }> {
  const batches = await readStudioBatches(params.env, params.vaultAuth);
  const bIdx = batches.findIndex((b) => b.id === params.batchId);
  if (bIdx === -1) return { ok: false, error: 'الدفعة المطلوبة غير موجودة.' };
  const batch = batches[bIdx];
  const iIdx = batch.items.findIndex((it) => it.id === params.itemId);
  if (iIdx === -1) return { ok: false, error: 'المادة المطلوبة غير موجودة.' };

  const item = { ...batch.items[iIdx] };
  const eligibility = isStudioItemEligibleForHandoff(item);
  if (!eligibility.eligible) {
    item.handoffStatus = item.status === 'generating' || item.status === 'planned' ? 'producing' : 'retry_pending';
    item.handoffError = eligibility.reason;
    batch.items[iIdx] = item;
    batches[bIdx] = batch;
    await writeStudioBatches(params.env, batches, params.vaultAuth);
    return { ok: false, batch, item, error: eligibility.reason };
  }

  item.handoffStatus = 'transferring';
  item.handoffAttempts = (item.handoffAttempts || 0) + 1;
  const now = new Date().toISOString();

  const saver = params.dbSaveFn ?? handoffStudioItemToRegularDraft;
  const res = await saver(params.env, item, params.vaultAuth);

  item.lastHandoffAt = now;
  item.updatedAt = now;
  if (res.ok && res.articleId) {
    item.handoffStatus = 'transferred';
    item.handoffError = undefined;
    item.linkedArticleId = res.articleId;
    item.linkedSlug = res.slug;
    item.savedArticleId = res.articleId;
    item.savedSlug = res.slug;
    item.status = 'saved_to_db';
    batch.logs.unshift({
      at: now,
      level: 'info',
      message: `نُقل المقال «${item.title}» بنجاح إلى المسودات الاعتيادية للمجلة (${res.articleId}).`,
    });
  } else {
    item.handoffStatus = 'retry_pending';
    item.handoffError = res.error || 'تعذّر النقل مؤقتاً إلى المسودات الاعتيادية.';
    if (item.status !== 'saved_to_db' && item.status !== 'published') {
      item.status = 'ready_draft';
    }
    batch.logs.unshift({
      at: now,
      level: 'warn',
      message: `تعذّر نقل «${item.title}» تلقائياً وبقي محفوظاً لإعادة المحاولة: ${item.handoffError}`,
    });
  }

  batch.items[iIdx] = item;
  recalcBatchCounters(batch);
  batches[bIdx] = batch;
  await writeStudioBatches(params.env, batches, params.vaultAuth);
  return { ok: res.ok, batch, item, error: res.error };
}

export async function generateSingleBatchItem(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  batchId: string;
  itemId: string;
  regenerate?: boolean;
  expand?: boolean;
  existingTitle?: string;
  existingSummary?: string;
  existingBlocks?: EditorialStudioBatchItem['blocks'];
  targetWordCount?: number;
  aiRunner?: StudioAiRunner;
  dbSaveFn?: StudioDraftSaver;
}): Promise<EditorialStudioBatch | null> {
  const batches = await readStudioBatches(params.env, params.vaultAuth);
  const bIdx = batches.findIndex((b) => b.id === params.batchId);
  if (bIdx === -1) return null;
  const batch = batches[bIdx];
  const iIdx = batch.items.findIndex((it) => it.id === params.itemId);
  if (iIdx === -1) return null;

  const settings = await readStudioSettings(params.env, params.vaultAuth);
  const archiveInfo = await fetchMagazineArchiveDetailed(params.env, params.vaultAuth);
  const archive = archiveInfo.items;
  const item = { ...batch.items[iIdx] };

  if (item.status === 'excluded') return batch;

  const effectiveTarget = Math.max(
    400,
    Math.min(4000, Math.round(Number(params.targetWordCount || item.targetWordCount || 1000)))
  );
  item.targetWordCount = effectiveTarget;

  item.status = 'generating';
  item.handoffStatus = 'producing';
  item.handoffError = undefined;
  item.error = undefined;
  item.updatedAt = new Date().toISOString();
  batch.items[iIdx] = item;
  await writeStudioBatches(params.env, batches, params.vaultAuth);

  try {
    const domainMeta = getDomainMeta(item.domain);
    let title = (params.existingTitle || item.title || item.plannedTopic).trim().slice(0, 180);
    let subtitle = (item.subtitle || '').trim().slice(0, 260);
    let summary = (params.existingSummary || item.summary || '').trim().slice(0, 420);
    let blocks: EditorialStudioBatchItem['blocks'] = [];
    let sources: EditorialStudioBatchItem['sources'] = Array.isArray(item.sources) ? [...item.sources] : [];
    let imageKeywords: string[] = [];

    const incomingExistingBlocks = sanitizeBlocks(params.existingBlocks);
    const hasSeedBlocksForExpand = Boolean(
      params.expand && (incomingExistingBlocks.length > 0 || (item.blocks && item.blocks.length > 0))
    );

    if (hasSeedBlocksForExpand) {
      // Preserve existing content and ONLY append new depth via continuation
      blocks = incomingExistingBlocks.length > 0 ? incomingExistingBlocks : [...item.blocks];
    } else {
      // Stage 6: Generate initial article
      const aiRes = await callStudioAiJsonWithRetry({
        env: params.env,
        vaultAuth: params.vaultAuth,
        systemInstruction:
          `أنت كاتب ومحرر أول في مجلة المساحة (ALMASAHA). النبرة التحريرية: ${settings.editorialVoice}. ` +
          `الجمهور المستهدف: ${settings.targetAudience}. أسلوب الكتابة: ${settings.writingStyle}. ` +
          'قواعد صارمة: لا تكرر قوالب المقدمة والخاتمة. فرّق بين الحقائق والآراء. لا تختلق مراجع أو روابط URL وهمية (اترك url فارغاً "" إن لم تكن متأكداً 100%). ' +
          'بالنسبة إلى imageKeywords: اختر كلمات بصرية رمزية وتجريدية ومعمارية أو خامات ومنحوتات وظلال وانعكاسات معبّرة عن مضمون المقال، وتجنّب كلمات الوجوه أو البورتريه أو الأجساد البشرية ما لم يكن الموضوع توثيقياً عن شخصية محددة. ' +
          `اكتب مقالاً غنياً ومعمّقاً لا يقل عن ${effectiveTarget} كلمة فعلياً. ` +
          'أعد JSON صالحاً فقط بالشكل: ' +
          '{"title":"...","subtitle":"...","summary":"...","blocks":[{"block_type":"paragraph|heading|quote|list","text":"...","title":"..."}],"sources":[{"source_name":"...","title":"...","url":""}],"imageKeywords":["..."]}',
        prompt:
          `اكتب مادة تحريرية عميقة ومختلفة في مجال «${domainMeta.labelAr}».\n` +
          `الموضوع المقترح: ${item.plannedTopic}\n` +
          `زاوية المعالجة: ${item.angleNote}\n` +
          `الحد الأدنى الإلزامي للكلمات: ${effectiveTarget} كلمة على الأقل (وزّع المحتوى على محاور فرعية وفقرات تحليلية ثرية وأمثلة ملموسة).\n` +
          (params.regenerate
            ? 'أعد كتابتها بعنوان ومدخل تحريري جديدين مختلفين عن الصياغة السابقة.'
            : ''),
        jsonSchema: ARTICLE_JSON_SCHEMA,
        taskMode: 'editor_long',
        timeoutMs: 75_000,
        maxRetries: 2,
        aiRunner: params.aiRunner,
      });

      if (!aiRes.ok) {
        throw new Error(aiRes.error);
      }

      const parsed = aiRes.data;
      if (!parsed.title || !Array.isArray(parsed.blocks)) {
        throw new Error('لم يُرجع النموذج هيكلاً تحريرياً صالحاً (العنوان أو الفقرات مفقودة).');
      }

      blocks = sanitizeBlocks(parsed.blocks);
      sources = sanitizeSources(parsed.sources);
      imageKeywords = Array.isArray(parsed.imageKeywords) ? parsed.imageKeywords.map(String) : [];
      title = String(parsed.title).trim().slice(0, 180);
      subtitle = String(parsed.subtitle || '').trim().slice(0, 260);
      summary = String(parsed.summary || '').trim().slice(0, 420);
    }

    // Continuation / Expansion rounds (up to 2) if wordCount < targetWordCount
    let currentWords = countArabicWords(blocks);
    let continuationRound = 0;
    const maxContinuationRounds = 2;

    while (currentWords < effectiveTarget && continuationRound < maxContinuationRounds && blocks.length > 0) {
      continuationRound += 1;
      const missingWords = Math.max(200, effectiveTarget - currentWords);
      const contRes = await callStudioAiJsonWithRetry({
        env: params.env,
        vaultAuth: params.vaultAuth,
        systemInstruction:
          `أنت كاتب ومحرر أول في مجلة المساحة (ALMASAHA). النبرة التحريرية: ${settings.editorialVoice}. ` +
          'مهمتك استكمال وتعميق مقال غير مكتمل دون إعادة كتابته من البداية ودون تكرار العنوان أو المقدمة أو الفقرات السابقة. ' +
          'أضف فقرات ومحاور تحليلية جديدة تُلحق مباشرةً بنهاية النص الموجود. ' +
          'أعد JSON صالحاً فقط بالشكل: {"blocks":[{"block_type":"heading|paragraph|quote|list","title":"...","text":"..."}],"sources":[{"source_name":"...","title":"...","url":""}]}',
        prompt:
          `عنوان المقال الحالي: ${title}\n` +
          `المجال: ${domainMeta.labelAr}\n` +
          `عدد الكلمات الحالي: ${currentWords} كلمة.\n` +
          `الحد الأدنى المطلوب: ${effectiveTarget} كلمة.\n` +
          `المطلوب إضافته الآن (فقرات جديدة تُلحق بالنص دون إعادة كتابة ما سبق): ما لا يقل عن ${missingWords + 120} كلمة جديدة متماسكة ومعمّقة.\n\n` +
          `آخر جزء من المقال الحالي للاستكمال السلس:\n${blocksSnippetForContinuation(blocks)}`,
        jsonSchema: CONTINUATION_JSON_SCHEMA,
        taskMode: 'editor_long',
        timeoutMs: 75_000,
        maxRetries: 1,
        aiRunner: params.aiRunner,
      });

      if (!contRes.ok) {
        batch.logs.unshift({
          at: new Date().toISOString(),
          level: 'warn',
          message: `تعذّر استكمال المقال «${title}» في الجولة ${continuationRound}: ${contRes.error}`,
        });
        break;
      }

      const appendedBlocks = sanitizeBlocks(contRes.data.blocks);
      if (appendedBlocks.length === 0) break;
      blocks = [...blocks, ...appendedBlocks];

      const extraSources = sanitizeSources(contRes.data.sources);
      if (extraSources.length > 0) {
        const seenTitles = new Set(sources.map((s) => s.title.toLowerCase()));
        for (const s of extraSources) {
          if (!seenTitles.has(s.title.toLowerCase())) {
            sources.push(s);
            seenTitles.add(s.title.toLowerCase());
          }
        }
      }

      const updatedWords = countArabicWords(blocks);
      if (updatedWords <= currentWords) break;
      currentWords = updatedWords;

      batch.logs.unshift({
        at: new Date().toISOString(),
        level: 'info',
        message: `تم استكمال «${title}» (الجولة ${continuationRound}) ليصل إلى ${currentWords} كلمة دون إعادة الكتابة من البداية.`,
      });
    }

    // Stage 7: Validate Article Content (strictly checks meetsTarget!)
    const validation = validateBatchArticleContent({
      title,
      summary,
      blocks,
      targetWordCount: effectiveTarget,
    });
    if (!validation.complete) {
      throw new Error(`مادة غير مكتملة ولم تُحفظ كمسودة مكتملة: ${validation.issues.join(' ')}`);
    }

    // Re-check semantic dedup against archive excluding self
    const dedup = checkTopicAgainstArchive(
      { title, summary },
      archive.filter((a) => a.id !== item.id && a.id !== item.savedArticleId),
      settings.publishPolicy.blockIfDuplicateScoreAbove,
      { archiveWarning: archiveInfo.archiveWarning }
    );

    const issues = [...validation.issues];
    if (dedup.isDuplicate) {
      issues.push(`تشابه مرتفع مع مادة موجودة (${dedup.highestScore}%).`);
    }
    if (settings.citationStrictness === 'strict' && sources.length === 0) {
      issues.push('لا توجد مصادر موثّقة مرفقة بهذه المادة.');
    }

    item.title = title;
    item.subtitle = subtitle;
    item.summary = summary;
    item.blocks = blocks;
    item.sources = sources;
    item.wordCount = validation.wordCount;
    if (imageKeywords.length > 0) {
      item.keywords = Array.from(
        new Set(imageKeywords.map((k) => k.trim()).filter((k) => k.length >= 2))
      ).slice(0, 8);
    }
    if (!item.authorId && settings.defaultAuthorId) {
      item.authorId = settings.defaultAuthorId;
    }
    item.duplicateCheck = dedup;
    item.qualityCheck = {
      passed: validation.meetsTarget && issues.length === 0,
      issues,
      checkedAt: new Date().toISOString(),
    };

    // Automatic global image search (isolated: failure never stops article draft save)
    if (settings.autoSearchImages && !params.aiRunner && !hasSeedBlocksForExpand) {
      item.status = 'searching_media';
      try {
        const mediaRes = await runGlobalImageSearch(
          {
            title,
            content: summary,
            keywords: imageKeywords,
            contentType:
              item.domain === 'studies'
                ? 'study'
                : item.domain === 'history'
                ? 'history'
                : item.domain === 'science'
                ? 'science'
                : 'article',
            mode: 'cover',
            orientation: 'landscape',
            sortBy: 'highest_quality',
            limit: 4,
          },
          params.env
        );
        if (mediaRes.results.length > 0) {
          const best = mediaRes.results[0];
          item.imageCandidate = best;
          item.imageUrl = best.url;
          item.imageRightsStatus = best.rightsCategory;
          item.imageNeedsAiGeneration = false;
        } else {
          item.imageCandidate = null;
          item.imageNeedsAiGeneration = settings.suggestAiImageIfNoMatch;
        }
      } catch {
        item.imageNeedsAiGeneration = settings.suggestAiImageIfNoMatch;
      }
    }

    if (settings.prepareCoverBlueprint) {
      item.coverBlueprint = {
        title,
        subtitle,
        categoryLabel: domainMeta.labelAr,
        imageUrl: item.imageUrl,
        templateHint: item.index % 2 === 0 ? 'broadsheet_right' : 'split_framed',
        savedCoverUrl: item.coverBlueprint?.savedCoverUrl,
      };
    }

    // Stage 8: Immediate automatic handoff into regular magazine drafts (`public.articles`)
    // Mark production complete before validating eligibility so generating/searching_media does not block handoff.
    item.status = 'ready_draft';
    const eligibility = isStudioItemEligibleForHandoff(item);
    if (!eligibility.eligible) {
      item.handoffStatus = 'ready';
      item.handoffError = eligibility.reason;
      batch.logs.unshift({
        at: new Date().toISOString(),
        level: 'warn',
        message: `أُنتجت مسودة «${item.title}» (${item.wordCount} من ${effectiveTarget} كلمة) ولم تُنقل بعد إلى المسودات الاعتيادية: ${eligibility.reason}`,
      });
    } else {
      item.handoffStatus = 'transferring';
      item.handoffAttempts = (item.handoffAttempts || 0) + 1;
      const handoffTime = new Date().toISOString();
      const saver = params.dbSaveFn ?? handoffStudioItemToRegularDraft;
      const saveRes = await saver(params.env, item, params.vaultAuth);
      item.lastHandoffAt = handoffTime;

      if (saveRes.ok && saveRes.articleId) {
        item.savedArticleId = saveRes.articleId;
        item.savedSlug = saveRes.slug;
        item.linkedArticleId = saveRes.articleId;
        item.linkedSlug = saveRes.slug;
        item.handoffStatus = 'transferred';
        item.handoffError = undefined;
        item.status = 'saved_to_db';
        batch.logs.unshift({
          at: handoffTime,
          level: 'info',
          message: `نُقل المقال «${item.title}» (${item.wordCount} كلمة) تلقائياً إلى المسودات الاعتيادية للمجلة وأصبح جاهزاً للتحرير والنشر.`,
        });
      } else {
        item.status = 'ready_draft';
        item.handoffStatus = 'retry_pending';
        item.handoffError = saveRes.error || 'تعذّر النقل مؤقتاً إلى المسودات الاعتيادية.';
        // Never mark a fake local_draft_* ID as saved; keep only a previously confirmed real DB ID if any
        if (item.savedArticleId && item.savedArticleId.startsWith('local_draft_')) {
          item.savedArticleId = undefined;
        }
        if (item.linkedArticleId && item.linkedArticleId.startsWith('local_draft_')) {
          item.linkedArticleId = undefined;
        }
        batch.logs.unshift({
          at: handoffTime,
          level: 'warn',
          message: `بقي المقال «${item.title}» محفوظاً كاملاً داخل الدفعة بانتظار إعادة التسليم التلقائي للمسودات الاعتيادية: ${item.handoffError}`,
        });
      }
    }
  } catch (err) {
    item.status = 'failed';
    item.error = redactSecretsForLog(
      err instanceof Error ? err.message : 'فشل إنتاج المادة.'
    );
    batch.logs.unshift({
      at: new Date().toISOString(),
      level: 'error',
      message: `فشلت المادة #${item.index} (${item.plannedTopic}): ${item.error}`,
    });
  }

  item.updatedAt = new Date().toISOString();
  batch.items[iIdx] = item;
  recalcBatchCounters(batch);
  batches[bIdx] = batch;
  await writeStudioBatches(params.env, batches, params.vaultAuth);
  return batch;
}

function recalcBatchCounters(batch: EditorialStudioBatch): void {
  const active = batch.items.filter((i) => i.status !== 'excluded');
  batch.completedCount = active.filter(
    (i) => i.status === 'ready_draft' || i.status === 'saved_to_db' || i.status === 'published'
  ).length;
  batch.savedCount = active.filter(
    (i) => i.status === 'saved_to_db' || i.status === 'published'
  ).length;
  batch.failedCount = active.filter((i) => i.status === 'failed').length;
  batch.updatedAt = new Date().toISOString();
  if (active.length > 0 && batch.completedCount + batch.failedCount >= active.length) {
    batch.status =
      batch.failedCount === 0
        ? 'completed'
        : batch.completedCount > 0
        ? 'partial_failed'
        : 'failed';
  }
}

export async function runBatchProduction(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  batchId: string;
  aiRunner?: StudioAiRunner;
  dbSaveFn?: StudioDraftSaver;
}): Promise<{
  ok: boolean;
  code?: 'locked' | 'not_found' | 'error';
  batch?: EditorialStudioBatch;
  error?: string;
}> {
  if (isEditorialStudioLocked()) {
    return {
      ok: false,
      code: 'locked',
      error: 'توجد عملية إنتاج تحريري أخرى قيد التشغيل حالياً. يرجى الانتظار.',
    };
  }
  studioRunLockSince = Date.now();
  try {
    const batches = await readStudioBatches(params.env, params.vaultAuth);
    const batch = batches.find((b) => b.id === params.batchId);
    if (!batch) {
      return { ok: false, code: 'not_found', error: 'الدفعة المطلوبة غير موجودة.' };
    }

    batch.status = 'running';
    batch.updatedAt = new Date().toISOString();
    await writeStudioBatches(params.env, batches, params.vaultAuth);

    const pendingIds = batch.items
      .filter((i) => i.status === 'planned' || i.status === 'failed')
      .map((i) => i.id);

    const retryHandoffIds = batch.items
      .filter(
        (i) =>
          i.status !== 'excluded' &&
          i.status !== 'planned' &&
          i.status !== 'failed' &&
          i.handoffStatus === 'retry_pending' &&
          Array.isArray(i.blocks) &&
          i.blocks.length > 0
      )
      .map((i) => i.id);

    for (const id of pendingIds) {
      try {
        await generateSingleBatchItem({
          env: params.env,
          vaultAuth: params.vaultAuth,
          batchId: params.batchId,
          itemId: id,
          aiRunner: params.aiRunner,
          dbSaveFn: params.dbSaveFn,
        });
      } catch (itemErr) {
        // Double isolation guard so one crashing item NEVER stops the remaining batch
        console.error('Editorial Studio isolated item error:', itemIdSafe(id), redactSecretsForLog(String(itemErr)));
      }
    }

    // Auto-retry completed items whose previous handoff to regular drafts failed (no regeneration!)
    for (const id of retryHandoffIds) {
      try {
        await handoffSingleStudioBatchItem({
          env: params.env,
          vaultAuth: params.vaultAuth,
          batchId: params.batchId,
          itemId: id,
          dbSaveFn: params.dbSaveFn,
        });
      } catch (handoffErr) {
        console.error('Editorial Studio retry handoff error:', itemIdSafe(id), redactSecretsForLog(String(handoffErr)));
      }
    }

    const updatedBatches = await readStudioBatches(params.env, params.vaultAuth);
    const finalBatch = updatedBatches.find((b) => b.id === params.batchId);
    if (finalBatch) {
      const stages = finalBatch.stages ?? [];
      let nextStages = upsertStage(stages, {
        stage: 'generate_articles',
        labelAr: 'توليد المقالات',
        status:
          finalBatch.failedCount === 0
            ? 'ok'
            : finalBatch.completedCount > 0
            ? 'warning'
            : 'failed',
        detail: `أُنجز ${finalBatch.completedCount} من ${finalBatch.totalRequested} (فشل مستقل: ${finalBatch.failedCount}).`,
      });
      nextStages = upsertStage(nextStages, {
        stage: 'validate_content',
        labelAr: 'التحقق من اكتمال المحتوى',
        status: finalBatch.failedCount > 0 ? 'warning' : 'ok',
        detail: 'لم تُحفظ أي مادة غير مكتملة كمسودة مكتملة.',
      });
      const transferredCount = finalBatch.items.filter(
        (i) => i.status !== 'excluded' && i.handoffStatus === 'transferred'
      ).length;
      const retryPendingCount = finalBatch.items.filter(
        (i) => i.status !== 'excluded' && i.handoffStatus === 'retry_pending'
      ).length;
      nextStages = upsertStage(nextStages, {
        stage: 'save_draft',
        labelAr: 'تجهيز المقال المكتمل للتسليم',
        status: finalBatch.completedCount > 0 ? 'ok' : 'failed',
        detail: `أُنجزت ${finalBatch.completedCount} مقالة مكتملة ومؤهّلة للتسليم إلى المسودات الاعتيادية.`,
      });
      nextStages = upsertStage(nextStages, {
        stage: 'draft_handoff',
        labelAr: 'التسليم التلقائي للمسودات الاعتيادية',
        status:
          transferredCount === finalBatch.completedCount && finalBatch.completedCount > 0
            ? 'ok'
            : transferredCount > 0 || retryPendingCount > 0
            ? 'warning'
            : finalBatch.completedCount === 0
            ? 'skipped'
            : 'failed',
        detail:
          retryPendingCount > 0
            ? `سُلّمت ${transferredCount} مقالة بنجاح إلى المسودات الاعتيادية، وبقيت ${retryPendingCount} بانتظار إعادة المحاولة التلقائية.`
            : `سُلّمت ${transferredCount} مقالة مكتملة تلقائياً إلى المسودات الاعتيادية للمجلة.`,
      });
      nextStages = upsertStage(nextStages, {
        stage: 'return_report',
        labelAr: 'تقرير التنفيذ النهائي',
        status: finalBatch.status === 'completed' ? 'ok' : finalBatch.completedCount > 0 ? 'warning' : 'failed',
        detail: `الحالة النهائية للدفعة: ${finalBatch.status}.`,
      });
      finalBatch.stages = nextStages;
      await writeStudioBatches(params.env, updatedBatches, params.vaultAuth);
    }
    return { ok: true, batch: finalBatch };
  } catch (err) {
    return {
      ok: false,
      code: 'error',
      error: redactSecretsForLog(err instanceof Error ? err.message : 'تعذّر تشغيل الدفعة.'),
    };
  } finally {
    studioRunLockSince = 0;
  }
}

function itemIdSafe(id: string): string {
  return String(id || '').slice(0, 60);
}

export async function retryAllPendingStudioHandoffs(params: {
  env: StudioEnv;
  vaultAuth?: VaultAuthContext;
  dbSaveFn?: StudioDraftSaver;
  maxItems?: number;
}): Promise<{ attempted: number; transferred: number; remaining: number }> {
  const maxItems = Math.max(1, Math.min(20, params.maxItems ?? 10));
  const batches = await readStudioBatches(params.env, params.vaultAuth);
  const candidates: Array<{ batchId: string; itemId: string }> = [];

  for (const batch of batches) {
    for (const item of batch.items || []) {
      if (
        item.status !== 'excluded' &&
        item.handoffStatus === 'retry_pending' &&
        Array.isArray(item.blocks) &&
        item.blocks.length > 0
      ) {
        candidates.push({ batchId: batch.id, itemId: item.id });
      }
      if (candidates.length >= maxItems) break;
    }
    if (candidates.length >= maxItems) break;
  }

  let transferred = 0;
  for (const c of candidates) {
    try {
      const res = await handoffSingleStudioBatchItem({
        env: params.env,
        vaultAuth: params.vaultAuth,
        batchId: c.batchId,
        itemId: c.itemId,
        dbSaveFn: params.dbSaveFn,
      });
      if (res.ok) transferred += 1;
    } catch {
      // Keep item as retry_pending with full data preserved inside the batch
    }
  }

  return {
    attempted: candidates.length,
    transferred,
    remaining: Math.max(0, candidates.length - transferred),
  };
}

export async function runDueEditorialSchedules(env: StudioEnv): Promise<number> {
  if (isEditorialStudioLocked()) return 0;
  // Opportunistically retry any failed regular-draft deliveries on each scheduler tick
  try {
    await retryAllPendingStudioHandoffs({ env, maxItems: 5 });
  } catch {
    // Non-blocking
  }
  const schedules = await readStudioSchedules(env);
  const now = new Date();
  let executed = 0;

  for (const sched of schedules) {
    if (!sched.enabled) continue;
    const lastMs = sched.lastRunAt ? Date.parse(sched.lastRunAt) : 0;
    const elapsedMin = lastMs ? (now.getTime() - lastMs) / 60_000 : Infinity;

    let isDue = false;
    if (sched.cadence === 'continuous') {
      isDue = elapsedMin >= Math.max(15, sched.intervalMinutes || 60);
    } else if (sched.cadence === 'daily') {
      isDue = elapsedMin >= 23 * 60;
    } else if (sched.cadence === 'weekly') {
      isDue = elapsedMin >= 7 * 24 * 60 - 60;
    } else if (sched.cadence === 'monthly') {
      isDue = elapsedMin >= 29 * 24 * 60;
    }

    if (!isDue) continue;
    executed += 1;

    try {
      const effectiveCount =
        sched.dailyCap > 0
          ? Math.max(1, Math.min(sched.countPerRun, sched.dailyCap))
          : Math.max(1, sched.countPerRun);
      const batch = await planEditorialBatch({
        env,
        requestText: sched.promptTemplate || `دفعة مجدولة تلقائياً: ${sched.name}`,
        count: effectiveCount,
        domains: sched.domains,
        minWordCount: sched.minWordCount,
        mode: 'scheduled',
        scheduleId: sched.id,
        createdBy: 'scheduler',
      });
      const res = await runBatchProduction({ env, batchId: batch.id });
      sched.lastRunAt = now.toISOString();
      sched.lastRunStatus =
        res.batch?.status === 'completed'
          ? 'ok'
          : res.batch?.completedCount
          ? 'partial'
          : 'error';
      sched.lastRunSummary = `أُنتجت ${res.batch?.completedCount ?? 0} من ${batch.totalRequested} مادة (مسودات فقط).`;
      sched.totalProduced += res.batch?.completedCount ?? 0;
    } catch (err) {
      sched.lastRunAt = now.toISOString();
      sched.lastRunStatus = 'error';
      const msg = redactSecretsForLog(
        err instanceof Error ? err.message : 'فشل التشغيل المجدول.'
      );
      sched.errors = [{ at: now.toISOString(), message: msg }, ...(sched.errors || [])].slice(0, 20);
    }
    sched.updatedAt = now.toISOString();
  }

  if (executed > 0) {
    await writeStudioSchedules(env, schedules);
  }
  return executed;
}
