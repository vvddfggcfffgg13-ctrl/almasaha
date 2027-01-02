import { supabase } from '../lib/supabase';
import type {
  AiChatMessage,
  AiConfigResponse,
  AiContentTaskType,
  AiEditorJobRecord,
  AiEditorJobsListResponse,
  AiErrorCode,
  AiFailoverPolicy,
  AiKeyTestResponse,
  AiModelsVerificationResponse,
  AiMonitorSnapshot,
  AiProviderId,
  AiProviderTestAllResponse,
  AiQuotaThreshold,
  AiRoutingPrefs,
  BulkGeminiImportResponse,
  AskAlmasahaResponse,
  PublicAiStatusResponse,
  SmartEditorGeneratedDraft,
  SmartMediaSearchResponse,
} from '../lib/aiTypes';

export class AiClientError extends Error {
  public readonly code?: AiErrorCode;
  public readonly httpStatus?: number;
  public readonly suggestedModel?: string | null;
  public readonly disabled?: boolean;

  constructor(
    message: string,
    opts?: {
      code?: AiErrorCode;
      httpStatus?: number;
      suggestedModel?: string | null;
      disabled?: boolean;
    }
  ) {
    super(message);
    this.name = 'AiClientError';
    this.code = opts?.code;
    this.httpStatus = opts?.httpStatus;
    this.suggestedModel = opts?.suggestedModel ?? null;
    this.disabled = opts?.disabled;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (externalSignal?.aborted) throw err;
    if ((err as { name?: string })?.name === 'AbortError') {
      throw new AiClientError(
        'استغرقت الاستجابة وقتاً أطول من المعتاد. لا يزال طلبك محفوظاً ويمكن متابعته أو إعادة المحاولة دون فقدان النص.',
        { code: 'timeout', httpStatus: 504 }
      );
    }
    throw new AiClientError(
      'تعذّر الوصول إلى الخادم. تحقق من اتصال الإنترنت أو من توفر خدمة API.',
      { code: 'network_error', httpStatus: 503 }
    );
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function getFounderAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  if (!supabase) {
    throw new AiClientError('لم يتم ربط قاعدة بيانات Supabase للتحقق من جلسة المؤسس الأعلى.');
  }
  let token: string | undefined;
  if (forceRefresh) {
    const refreshed = await supabase.auth.refreshSession();
    token = refreshed.data.session?.access_token;
  } else {
    const { data } = await supabase.auth.getSession();
    token = data.session?.access_token;
  }
  if (!token) {
    throw new AiClientError('يرجى تسجيل الدخول بحساب المؤسس الأعلى أولاً.', { httpStatus: 401 });
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function buildErrorFromResponse(res: Response, fallback: string): Promise<AiClientError> {
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      const data = (await res.json()) as {
        error?: string;
        code?: AiErrorCode;
        httpStatus?: number;
        suggestedModel?: string | null;
        disabled?: boolean;
      };
      if (data?.error && typeof data.error === 'string') {
        return new AiClientError(data.error, {
          code: data.code,
          httpStatus: data.httpStatus ?? res.status,
          suggestedModel: data.suggestedModel ?? null,
          disabled: data.disabled === true,
        });
      }
    } catch {
      // ignore json parse error
    }
  }
  if (res.status === 404) {
    return new AiClientError(
      'مسار الخدمة غير متوفر على هذا الخادم حالياً. تأكد من نشر واجهة الخادم الكاملة.',
      { code: 'model_not_found', httpStatus: 404 }
    );
  }
  if (res.status === 405) {
    return new AiClientError(
      'طريقة الطلب غير مدعومة (HTTP 405). تأكد من نشر دوال الخادم الخاصة بالمحرر الذكي.',
      { code: 'invalid_request', httpStatus: 405 }
    );
  }
  if (res.status === 401) {
    return new AiClientError(
      'انتهت صلاحية الجلسة أو أنها غير صالحة. يرجى تسجيل الدخول بحساب المؤسس الأعلى مجدداً.',
      { code: 'invalid_key', httpStatus: 401 }
    );
  }
  if (res.status === 403) {
    return new AiClientError('هذه الأداة مخصصة حصراً لحساب المؤسس الأعلى فقط.', {
      code: 'invalid_key',
      httpStatus: 403,
    });
  }
  if (res.status === 413) {
    return new AiClientError(
      'حجم النص المرسل أكبر من الحد المسموح. اختصر النص وحاول مجدداً.',
      { code: 'payload_too_large', httpStatus: 413 }
    );
  }
  if (res.status === 429) {
    return new AiClientError(
      'تم تجاوز حد الطلبات المؤقت. يرجى الانتظار قليلاً ثم إعادة المحاولة.',
      { code: 'quota_exceeded', httpStatus: 429 }
    );
  }
  if (res.status === 504) {
    return new AiClientError(
      'انتهت مهلة انتظار استجابة مزود الذكاء الاصطناعي. يمكنك إعادة المحاولة دون فقدان طلبك.',
      { code: 'timeout', httpStatus: 504 }
    );
  }
  if (res.status === 502 || res.status === 503) {
    return new AiClientError(
      'الخدمة مشغولة أو غير مستجيبة حالياً. يرجى المحاولة بعد قليل.',
      { code: 'upstream_error', httpStatus: res.status }
    );
  }
  return new AiClientError(fallback, { httpStatus: res.status });
}

async function founderFetch(
  url: string,
  options: { method: string; body?: unknown; timeoutMs?: number }
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const headers = await getFounderAuthHeaders(false);
  let res = await fetchWithTimeout(
    url,
    {
      method: options.method,
      headers,
      cache: 'no-store',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    },
    timeoutMs
  );

  // Retry once with a refreshed Supabase session if token just expired
  if (res.status === 401 && supabase) {
    try {
      const refreshedHeaders = await getFounderAuthHeaders(true);
      res = await fetchWithTimeout(
        url,
        {
          method: options.method,
          headers: refreshedHeaders,
          cache: 'no-store',
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        },
        timeoutMs
      );
    } catch {
      // Return original 401 response so caller parses clear auth message
    }
  }
  return res;
}

/* ============================================================================
 * PUBLIC AI STATUS (read-only booleans, no auth required)
 * ============================================================================ */
export async function fetchPublicAiStatus(
  signal?: AbortSignal
): Promise<PublicAiStatusResponse> {
  const res = await fetchWithTimeout(
    '/api/ai/status',
    {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    },
    10_000,
    signal
  );
  if (!res.ok) {
    throw new AiClientError('تعذّر التحقق من حالة المساعد حالياً.');
  }
  const data = (await res.json()) as Partial<PublicAiStatusResponse>;
  return {
    askAlmasahaEnabled: data.askAlmasahaEnabled === true,
    showAiBadge: false,
  };
}

/* ============================================================================
 * PUBLIC READER ASSISTANT (no authentication required, supports multi-turn history)
 * ============================================================================ */
export async function askAlmasaha(
  question: string,
  options?: { history?: AiChatMessage[]; signal?: AbortSignal } | AbortSignal
): Promise<AskAlmasahaResponse> {
  const isSignalOnly = options instanceof AbortSignal;
  const signal = isSignalOnly ? options : options?.signal;
  const history = isSignalOnly ? undefined : options?.history;

  const res = await fetchWithTimeout(
    '/api/ai/ask',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: question.trim(),
        ...(history && history.length > 0 ? { history: history.slice(-8) } : {}),
      }),
    },
    36_000,
    signal
  );

  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر الحصول على إجابة حالياً. يرجى المحاولة مجدداً.');
  }
  return (await res.json()) as AskAlmasahaResponse;
}

/* ============================================================================
 * FOUNDER-ONLY AI CONFIGURATION & KEY VAULT
 * ============================================================================ */
export async function fetchAiConfig(): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', { method: 'GET', timeoutMs: 15_000 });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تحميل إعدادات الذكاء الاصطناعي.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function addAiKey(input: {
  label: string;
  provider: AiProviderId;
  model: string;
  apiKey: string;
  cloudflareAccountId?: string;
  setActive?: boolean;
  enabled?: boolean;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'POST',
    body: input,
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر إضافة مفتاح API.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function bulkImportGeminiKeys(input: {
  rawKeys: string;
  model?: string;
  labelPrefix?: string;
  testKeys?: boolean;
}): Promise<BulkGeminiImportResponse> {
  const res = await founderFetch('/api/ai/config/bulk-import', {
    method: 'POST',
    body: input,
    timeoutMs: 120_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تنفيذ الاستيراد الجماعي لمفاتيح Gemini.');
  }
  return (await res.json()) as BulkGeminiImportResponse;
}

export async function updateAiKey(input: {
  id: string;
  label?: string;
  provider?: AiProviderId;
  model?: string;
  apiKey?: string;
  cloudflareAccountId?: string;
  enabled?: boolean;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PUT',
    body: input,
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تحديث بيانات المفتاح.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function setActiveAiKey(activeKeyId: string | null): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: { activeKeyId },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تفعيل المفتاح المحدد.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function updateAiFlags(flags: {
  askAlmasahaEnabled?: boolean;
  showAiBadge?: boolean;
}): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: flags,
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حفظ حالة الإعداد حالياً.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function deleteAiKey(id: string): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'DELETE',
    body: { id },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حذف المفتاح.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function updateAiFailoverPolicy(
  policy: Partial<AiFailoverPolicy>
): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: { failoverPolicy: policy },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حفظ سياسة التبديل التلقائي.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function reorderAiKeys(orderedKeyIds: string[]): Promise<AiConfigResponse> {
  const res = await founderFetch('/api/ai/config', {
    method: 'PATCH',
    body: { orderedKeyIds },
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حفظ ترتيب أولوية المزودين.');
  }
  return (await res.json()) as AiConfigResponse;
}

export async function testAiKeyConnection(keyId?: string): Promise<AiKeyTestResponse> {
  const res = await founderFetch('/api/ai/config/test', {
    method: 'POST',
    body: keyId ? { keyId } : {},
    timeoutMs: 26_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر اختبار الاتصال.');
  }
  return (await res.json()) as AiKeyTestResponse;
}

export async function testAllAiProviders(): Promise<AiProviderTestAllResponse> {
  const res = await founderFetch('/api/ai/config/test-all', {
    method: 'POST',
    body: {},
    timeoutMs: 60_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر اختبار جميع المزودات المفعّلة.');
  }
  return (await res.json()) as AiProviderTestAllResponse;
}

export async function verifyAvailableModels(input: {
  provider: AiProviderId;
  keyId?: string;
  model?: string;
  apiKey?: string;
}): Promise<AiModelsVerificationResponse> {
  const res = await founderFetch('/api/ai/models', {
    method: 'POST',
    body: input,
    timeoutMs: 18_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر التحقق من قائمة النماذج المتاحة.');
  }
  return (await res.json()) as AiModelsVerificationResponse;
}

export async function updateAiRouting(
  patch: Partial<
    Pick<
      AiRoutingPrefs,
      'defaultProvider' | 'textProvider' | 'imageProvider' | 'cloudflareTextModel' | 'autoFallback' | 'taskRoutes'
    >
  >
): Promise<{
  ok: boolean;
  routing: AiRoutingPrefs;
  cloudflareStatus: { configured: boolean; missingVars: string[]; warningAr: string | null };
  config?: AiConfigResponse;
}> {
  const res = await founderFetch('/api/ai/routing', {
    method: 'PATCH',
    body: patch,
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حفظ إعدادات توجيه مزودي الذكاء الاصطناعي.');
  }
  return (await res.json()) as {
    ok: boolean;
    routing: AiRoutingPrefs;
    cloudflareStatus: { configured: boolean; missingVars: string[]; warningAr: string | null };
    config?: AiConfigResponse;
  };
}

export async function testCloudflareAiConnection(
  model?: string,
  keyId?: string
): Promise<{
  ok: boolean;
  configured: boolean;
  missingVars: string[];
  model: string;
  latencyMs: number;
  sample?: string;
  httpStatus?: number | null;
  errorCode?: string | null;
  error?: string;
  tokenVerifyStatus?: string | null;
  config?: AiConfigResponse;
}> {
  const res = await founderFetch('/api/ai/cloudflare/test', {
    method: 'POST',
    body: { ...(model ? { model } : {}), ...(keyId ? { keyId } : {}) },
    timeoutMs: 25_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر اختبار الاتصال مع Cloudflare Workers AI.');
  }
  return (await res.json()) as {
    ok: boolean;
    configured: boolean;
    missingVars: string[];
    model: string;
    latencyMs: number;
    sample?: string;
    httpStatus?: number | null;
    errorCode?: string | null;
    error?: string;
    tokenVerifyStatus?: string | null;
    config?: AiConfigResponse;
  };
}

export async function fetchAiMonitor(refreshOfficial = false): Promise<AiMonitorSnapshot> {
  const query = refreshOfficial ? '?refresh=1' : '';
  const res = await founderFetch(`/api/ai/monitor${query}`, {
    method: 'GET',
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تحميل بيانات مراقبة الاستهلاك والحصص.');
  }
  const data = (await res.json()) as { ok: boolean; snapshot: AiMonitorSnapshot };
  return data.snapshot;
}

export async function updateAiAlertConfig(patch: {
  enabled?: boolean;
  thresholds?: AiQuotaThreshold[];
  providers?: { gemini?: boolean; cloudflare?: boolean };
}): Promise<AiMonitorSnapshot> {
  const res = await founderFetch('/api/ai/monitor', {
    method: 'PATCH',
    body: patch,
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر حفظ إعدادات التنبيهات.');
  }
  const data = (await res.json()) as { ok: boolean; snapshot: AiMonitorSnapshot };
  return data.snapshot;
}

export async function clearAiOperationLogs(): Promise<AiMonitorSnapshot> {
  const res = await founderFetch('/api/ai/monitor', {
    method: 'DELETE',
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر مسح سجل العمليات الداخلي.');
  }
  const data = (await res.json()) as { ok: boolean; snapshot: AiMonitorSnapshot };
  return data.snapshot;
}

/* ============================================================================
 * FOUNDER-ONLY SMART EDITOR (supports multi-turn revisions & archive context)
 * ============================================================================ */
export async function generateSmartDraft(input: {
  taskType: AiContentTaskType;
  prompt: string;
  length: 'short' | 'medium' | 'long' | 'research_10k' | 'research_15k';
  targetWords?: number;
  categorySlug?: string;
  toneNote?: string;
  previousTitle?: string;
  currentDraft?: Partial<SmartEditorGeneratedDraft> | null;
  history?: AiChatMessage[];
  includeArchive?: boolean;
  categories?: Array<{ slug: string; name_ar: string }>;
}): Promise<SmartEditorGeneratedDraft> {
  const isLongTask =
    input.length === 'long' ||
    input.taskType === 'study' ||
    input.taskType === 'dossier' ||
    input.taskType === 'investigation' ||
    input.taskType === 'revision';

  const res = await founderFetch('/api/ai/editor', {
    method: 'POST',
    body: input,
    timeoutMs: isLongTask ? 78_000 : 62_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر توليد المسودة. يرجى المحاولة مجدداً.');
  }
  return (await res.json()) as SmartEditorGeneratedDraft;
}

/* ============================================================================
 * FOUNDER-ONLY DURABLE SMART EDITOR JOBS CLIENT
 * Eliminates browser single-request timeout failures by decoupling job creation,
 * bounded step execution (Cloudflare Pages) / server loop (Node.js), polling,
 * and idempotent save-only retry.
 * ============================================================================ */
export interface CreateSmartEditorJobInput {
  idempotencyKey?: string;
  taskType: AiContentTaskType;
  prompt: string;
  length: 'short' | 'medium' | 'long' | 'research_10k' | 'research_15k';
  targetWords?: number;
  categorySlug?: string;
  authorId?: string;
  toneNote?: string;
  previousTitle?: string;
  targetArticleId?: string;
  currentDraft?: Partial<SmartEditorGeneratedDraft> | null;
  history?: AiChatMessage[];
  includeArchive?: boolean;
  categories?: Array<{ slug: string; name_ar: string }>;
}

export async function listSmartEditorJobs(): Promise<AiEditorJobsListResponse> {
  const res = await founderFetch('/api/ai/editor/jobs', {
    method: 'GET',
    timeoutMs: 16_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر تحميل سجل مهام المحرر الذكي.');
  }
  return (await res.json()) as AiEditorJobsListResponse;
}

export async function createSmartEditorJob(
  input: CreateSmartEditorJobInput
): Promise<{ job: AiEditorJobRecord; reused: boolean; serverDrivenExecution: boolean }> {
  const res = await founderFetch('/api/ai/editor/jobs', {
    method: 'POST',
    body: input,
    timeoutMs: 20_000,
  });
  if (!res.ok) {
    if (res.status === 409) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        activeJob?: AiEditorJobRecord;
        serverDrivenExecution?: boolean;
      } | null;
      const conflictErr = new AiClientError(
        data?.error || 'توجد مهمة قيد التنفيذ حالياً. انتظر اكتمالها قبل بدء مهمة جديدة.',
        { httpStatus: 409 }
      );
      (
        conflictErr as AiClientError & {
          activeJob?: AiEditorJobRecord;
          serverDrivenExecution?: boolean;
        }
      ).activeJob = data?.activeJob;
      (
        conflictErr as AiClientError & {
          serverDrivenExecution?: boolean;
        }
      ).serverDrivenExecution = data?.serverDrivenExecution === true;
      throw conflictErr;
    }
    throw await buildErrorFromResponse(res, 'تعذّر بدء المهمة التحريرية حالياً.');
  }
  return (await res.json()) as {
    job: AiEditorJobRecord;
    reused: boolean;
    serverDrivenExecution: boolean;
  };
}

export async function getSmartEditorJob(
  jobId: string
): Promise<{ job: AiEditorJobRecord; serverDrivenExecution: boolean }> {
  const res = await founderFetch(`/api/ai/editor/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر قراءة حالة المهمة التحريرية.');
  }
  return (await res.json()) as { job: AiEditorJobRecord; serverDrivenExecution: boolean };
}

export async function stepSmartEditorJob(
  jobId: string
): Promise<{ job: AiEditorJobRecord; leaseActive: boolean; shouldContinue: boolean }> {
  const res = await founderFetch(`/api/ai/editor/jobs/${encodeURIComponent(jobId)}/step`, {
    method: 'POST',
    body: {},
    timeoutMs: 56_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر متابعة تنفيذ المهمة حالياً.');
  }
  return (await res.json()) as {
    job: AiEditorJobRecord;
    leaseActive: boolean;
    shouldContinue: boolean;
  };
}

export async function saveSmartEditorJobDraft(jobId: string): Promise<{ job: AiEditorJobRecord }> {
  const res = await founderFetch(`/api/ai/editor/jobs/${encodeURIComponent(jobId)}/save`, {
    method: 'POST',
    body: {},
    timeoutMs: 25_000,
  });
  const data = (await res.json().catch(() => null)) as { job?: AiEditorJobRecord; error?: string } | null;
  if (data?.job) {
    return { job: data.job };
  }
  if (!res.ok) {
    throw new AiClientError(data?.error || 'تعذّر حفظ المسودة حالياً — المحتوى ما زال محفوظاً.', {
      httpStatus: res.status,
    });
  }
  throw new AiClientError('لم تُعد الخدمة تأكيداً صالحاً لحفظ المسودة.');
}

export async function retrySmartEditorJob(
  jobId: string
): Promise<{ job: AiEditorJobRecord; serverDrivenExecution: boolean }> {
  const res = await founderFetch(`/api/ai/editor/jobs/${encodeURIComponent(jobId)}/retry`, {
    method: 'POST',
    body: {},
    timeoutMs: 22_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر إعادة محاولة المهمة حالياً.');
  }
  return (await res.json()) as { job: AiEditorJobRecord; serverDrivenExecution: boolean };
}

export async function cancelSmartEditorJob(jobId: string): Promise<{ job: AiEditorJobRecord }> {
  const res = await founderFetch(`/api/ai/editor/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
    body: {},
    timeoutMs: 15_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر إلغاء المهمة حالياً.');
  }
  return (await res.json()) as { job: AiEditorJobRecord };
}

/* ============================================================================
 * FOUNDER-ONLY TOPIC-MATCHED EDITORIAL MEDIA SEARCH
 * ============================================================================ */
export async function searchSmartEditorMedia(input: {
  title: string;
  contentSnippet?: string;
  customQuery?: string;
  categorySlug?: string;
  keywords?: string[];
  mode: 'inline' | 'cover';
  excludeUrls?: string[];
  useAiRefinement?: boolean;
}): Promise<SmartMediaSearchResponse> {
  const res = await founderFetch('/api/ai/editor/media', {
    method: 'POST',
    body: input,
    timeoutMs: 22_000,
  });
  if (!res.ok) {
    throw await buildErrorFromResponse(res, 'تعذّر البحث عن صور مطابقة للموضوع حالياً.');
  }
  return (await res.json()) as SmartMediaSearchResponse;
}


