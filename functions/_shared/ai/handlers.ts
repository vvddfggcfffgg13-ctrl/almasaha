import { verifyFounderRequest } from './auth.ts';
import { searchPublishedMagazine } from './arabicSearch.ts';
import {
  applySurgicalRevisionGuard,
  detectRevisionScope,
  runInternalQualityReview,
} from './editorialGuard.ts';
import { classifyReaderMessage } from './intents.ts';
import { isSafeMediaUrl, searchEditorialMedia } from './mediaSearch.ts';
import {
  ASK_ALMASHA_JSON_SCHEMA,
  buildAskAlmasahaSystemInstruction,
  buildAskAlmasahaUserPrompt,
  buildSmartEditorSystemInstruction,
  buildSmartEditorUserPrompt,
  SMART_EDITOR_JSON_SCHEMA,
} from './prompts.ts';
import {
  AiProviderError,
  errorCodeToCategory,
  extractJsonFromText,
  isFailoverEligibleError,
  runAiCompletion,
  sanitizeProviderErrorText,
  verifyGeminiModels,
} from './providers.ts';
import {
  getCloudflareAiConfig,
  readAiRoutingPrefs,
  recordProviderOutcome,
  testCloudflareAiConnection,
  writeAiRoutingPrefs,
} from './cloudflare.ts';
import {
  AI_QUOTA_THRESHOLDS,
  buildAiMonitorSnapshot,
  clearAiOperationLogs,
  mapContentTaskToOperationKind,
  recordAiOperation,
  writeAiAlertConfig,
  type AiQuotaThreshold,
  type AiReturnedUsage,
} from './usageMonitor.ts';
import { checkRateLimit } from './rateLimit.ts';
import {
  advanceEditorJobStep,
  cancelEditorJob,
  createOrReuseEditorJob,
  getEditorJobForOwner,
  listEditorJobsForOwner,
  normalizeEditorJobRequest,
  retryEditorJob,
  saveEditorJobDraftOnly,
} from './jobs.ts';
import {
  getProviderEntry,
  isValidProvider,
  type AiChatMessage,
  type AiContentTaskType,
  type AiDiagnosticEntry,
  type AiFailoverPolicy,
  type AiLastGenerationInfo,
  type AiProviderTestAllItem,
  type AiRuntimeEnv,
  type AskAlmasahaResponse,
  type GeminiServerCaller,
  type ResolvedActiveCredential,
  type RetrievedMagazineItem,
  type SmartEditorBlock,
  type SmartEditorGeneratedDraft,
  type SmartEditorSource,
  type SmartEditorTopicIdea,
} from './types.ts';
import {
  addKeyToVault,
  bulkImportGeminiKeysToVault,
  deleteKeyFromVault,
  getPublicAiConfig,
  getPublicAiStatus,
  recordDiagnosticEvents,
  recordKeyRuntimeOutcome,
  recordKeyTestResult,
  reorderVaultKeys,
  resolveActiveCredential,
  resolveCredentialById,
  resolveCredentialChain,
  setActiveKeyInVault,
  updateFailoverPolicy,
  updateKeyInVault,
  updatePublicAiFlags,
  type VaultAuthContext,
} from './vault.ts';

const MAX_FAILOVER_CANDIDATES = 5;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function summarizeCategoryArabic(code?: AiProviderError['code'] | null): string {
  switch (code) {
    case 'invalid_key':
      return 'مفتاح غير صالح أو مرفوض';
    case 'billing_error':
      return 'الرصيد/الفوترة';
    case 'quota_exceeded':
    case 'rate_limited':
      return 'تجاوز الحصة';
    case 'model_not_found':
      return 'النموذج غير متاح';
    case 'timeout':
      return 'انتهت المهلة';
    case 'network_error':
      return 'انقطاع الشبكة';
    case 'empty_response':
    case 'invalid_request':
      return 'استجابة غير متوافقة';
    default:
      return 'خطأ مؤقت لدى المزود';
  }
}

interface FailoverResult<T> {
  result: T;
  credential: ResolvedActiveCredential;
  failoverUsed: boolean;
  attemptsCount: number;
  attemptedProviders: string[];
}

async function runWithFailover<T>(params: {
  chain: ResolvedActiveCredential[];
  policy: AiFailoverPolicy;
  surface: 'editor' | 'ask';
  taskType?: AiContentTaskType;
  env: AiRuntimeEnv;
  vaultAuth?: VaultAuthContext;
  execute: (cred: ResolvedActiveCredential) => Promise<T>;
  maxTotalBudgetMs: number;
}): Promise<FailoverResult<T>> {
  const candidates = (
    params.policy.autoFailoverEnabled ? params.chain : params.chain.slice(0, 1)
  ).slice(0, MAX_FAILOVER_CANDIDATES);

  const startedAt = Date.now();
  const diagEntries: Array<Omit<AiDiagnosticEntry, 'id' | 'at'>> = [];
  const attemptedProviders: string[] = [];
  const failureSummaries: string[] = [];
  let lastError: AiProviderError | null = null;
  let totalAttempts = 0;

  for (let i = 0; i < candidates.length; i++) {
    const cred = candidates[i];
    const hasMoreCandidates = i < candidates.length - 1;
    const providerEntry = getProviderEntry(cred.provider);
    const shortLabel = `${providerEntry?.shortLabel ?? cred.provider} (${cred.model})`;
    attemptedProviders.push(shortLabel);

    // Avoid blowing past Cloudflare edge timeout budgets on chained retries
    if (i > 0 && Date.now() - startedAt > params.maxTotalBudgetMs) {
      break;
    }

    const maxTriesForThisCandidate =
      candidates.length === 1 ? 2 : 1; // 1 short retry only when no backup exists

    for (let attemptIdx = 0; attemptIdx < maxTriesForThisCandidate; attemptIdx++) {
      totalAttempts++;
      try {
        const result = await params.execute(cred);
        const failoverUsed = i > 0;

        if (cred.keyId) {
          await recordKeyRuntimeOutcome(params.env, cred.keyId, { ok: true }, params.vaultAuth).catch(() => {});
        }

        // Only persist diagnostic entries when a failure/failover happened OR for Smart Editor tracking
        if (failoverUsed) {
          diagEntries.push({
            surface: params.surface,
            taskType: params.taskType,
            provider: cred.provider,
            keyLabel: cred.label,
            model: cred.model,
            errorCode: null,
            errorCategory: 'ok',
            httpStatus: 200,
            message: `نجح التبديل التلقائي إلى ${cred.label} (${cred.model}) بعد تعثّر المزود السابق.`,
            attemptedFailover: true,
            failoverSucceeded: true,
            allFailed: false,
          });
        }

        const lastGenInfo: AiLastGenerationInfo | null =
          params.surface === 'editor' && params.taskType
            ? {
                at: new Date().toISOString(),
                taskType: params.taskType,
                provider: cred.provider,
                keyLabel: cred.label,
                model: cred.model,
                failoverUsed,
                attempts: totalAttempts,
              }
            : null;

        await recordDiagnosticEvents(params.env, diagEntries, lastGenInfo, params.vaultAuth);

        return {
          result,
          credential: cred,
          failoverUsed,
          attemptsCount: totalAttempts,
          attemptedProviders,
        };
      } catch (rawErr) {
        const err =
          rawErr instanceof AiProviderError
            ? rawErr
            : new AiProviderError(
                sanitizeProviderErrorText(
                  rawErr instanceof Error ? rawErr.message : String(rawErr),
                  cred.apiKey
                ) || 'حدث خطأ غير متوقع أثناء الاتصال بمزود الذكاء الاصطناعي.',
                502,
                'upstream_error'
              );
        lastError = err;

        const isTransient = err.code === 'timeout' || err.code === 'network_error';
        const willRetrySame = attemptIdx + 1 < maxTriesForThisCandidate && isTransient;
        const willFailover = !willRetrySame && hasMoreCandidates && isFailoverEligibleError(err);

        if (cred.keyId) {
          await recordKeyRuntimeOutcome(
            params.env,
            cred.keyId,
            {
              ok: false,
              status: err.code === 'quota_exceeded' ? 'quota_exceeded' : 'error',
              errorCode: err.code,
              errorMessage: err.message,
            },
            params.vaultAuth
          ).catch(() => {});
        }

        diagEntries.push({
          surface: params.surface,
          taskType: params.taskType,
          provider: cred.provider,
          keyLabel: cred.label,
          model: cred.model,
          errorCode: err.code,
          errorCategory: errorCodeToCategory(err.code),
          httpStatus: err.httpStatus,
          message: sanitizeProviderErrorText(err.message, cred.apiKey),
          attemptedFailover: willFailover || i > 0,
          failoverSucceeded: false,
          allFailed: !willRetrySame && !willFailover,
        });

        failureSummaries.push(`${providerEntry?.shortLabel ?? cred.provider}: ${summarizeCategoryArabic(err.code)}`);

        if (willRetrySame) {
          await sleepMs(250);
          continue;
        }
        if (willFailover) {
          await sleepMs(200);
          break; // advance to next backup candidate
        }
        // Not eligible for failover or no more candidates
        await recordDiagnosticEvents(params.env, diagEntries, null, params.vaultAuth);
        if (candidates.length > 1 && i > 0) {
          throw new AiProviderError(
            `جميع خدمات الذكاء الاصطناعي المتاحة غير متوفرة حالياً (${failureSummaries.join(' | ')}). راجع سجل التشخيص وإعدادات المزودين ثم أعد المحاولة.`,
            err.status >= 400 && err.status < 600 ? err.status : 503,
            err.code,
            { httpStatus: err.httpStatus, suggestedModel: err.suggestedModel }
          );
        }
        throw err;
      }
    }
  }

  await recordDiagnosticEvents(params.env, diagEntries, null, params.vaultAuth);
  if (lastError) {
    if (candidates.length > 1) {
      throw new AiProviderError(
        `جميع خدمات الذكاء الاصطناعي المتاحة غير متوفرة حالياً (${failureSummaries.join(' | ')}). راجع سجل التشخيص وإعدادات المزودين ثم أعد المحاولة.`,
        lastError.status >= 400 && lastError.status < 600 ? lastError.status : 503,
        lastError.code,
        { httpStatus: lastError.httpStatus, suggestedModel: lastError.suggestedModel }
      );
    }
    throw lastError;
  }
  throw new AiProviderError('لا توجد خدمات ذكاء اصطناعي متاحة حالياً.', 503, 'upstream_error');
}

const DEFAULT_EDITORIAL_CATEGORIES: Array<{ slug: string; name_ar: string }> = [
  { slug: 'philosophy', name_ar: 'الفكر والفلسفة' },
  { slug: 'literature', name_ar: 'الأدب' },
  { slug: 'poetry', name_ar: 'الشعر' },
  { slug: 'iraqi-popular-poetry', name_ar: 'الشعر الشعبي العراقي' },
  { slug: 'literary-criticism', name_ar: 'النقد الأدبي' },
  { slug: 'opinion', name_ar: 'مقالات الرأي' },
  { slug: 'society', name_ar: 'المجتمع' },
  { slug: 'politics-culture', name_ar: 'السياسة والثقافة' },
  { slug: 'history', name_ar: 'التاريخ والذاكرة' },
  { slug: 'culture-arts', name_ar: 'الثقافة والفنون' },
  { slug: 'dialogues', name_ar: 'الحوارات' },
  { slug: 'reviews', name_ar: 'مراجعات الكتب والأعمال' },
  { slug: 'translations', name_ar: 'الترجمات' },
  { slug: 'special-dossiers', name_ar: 'الملفات الخاصة' },
  { slug: 'contemporary-issues', name_ar: 'قضايا معاصرة' },
  { slug: 'studies-research', name_ar: 'الدراسات والبحوث' },
  { slug: 'iraqi-arab-figures', name_ar: 'شخصيات عراقية وعربية' },
];

const CATEGORY_DEFAULT_COVER: Record<string, string> = {
  philosophy: '/editorial-covers/cover-01-philosophy.jpg',
  literature: '/editorial-covers/cover-02-literature.jpg',
  poetry: '/editorial-covers/cover-03-poetry.svg',
  'iraqi-popular-poetry': '/editorial-covers/cover-04-iraqi-poetry.svg',
  'literary-criticism': '/editorial-covers/cover-05-literary-criticism.svg',
  opinion: '/editorial-covers/cover-06-opinion.svg',
  society: '/editorial-covers/cover-07-society.jpg',
  'politics-culture': '/editorial-covers/cover-08-politics-culture.svg',
  history: '/editorial-covers/cover-09-history.jpg',
  'culture-arts': '/editorial-covers/cover-10-culture-arts.jpg',
  dialogues: '/editorial-covers/cover-11-dialogues.svg',
  reviews: '/editorial-covers/cover-12-reviews.svg',
  translations: '/editorial-covers/cover-13-translations.svg',
  'special-dossiers': '/editorial-covers/cover-14-special-dossiers.svg',
  'contemporary-issues': '/editorial-covers/cover-15-contemporary-issues.jpg',
  'studies-research': '/editorial-covers/cover-16-studies-research.svg',
  'iraqi-arab-figures': '/editorial-covers/cover-33-iraqi-memory.jpg',
};

const VALID_TASK_TYPES = new Set<AiContentTaskType>([
  'article',
  'study',
  'investigation',
  'biography',
  'dossier',
  'dialogue',
  'poem',
  'topic_ideas',
  'edit_text',
  'proofread',
  'critique',
  'revision',
]);

const VALID_BLOCK_TYPES = new Set<SmartEditorBlock['block_type']>([
  'paragraph',
  'heading2',
  'heading3',
  'quote',
  'list',
  'callout',
  'poem_stanza',
  'divider',
  'image',
]);

const VALID_TARGET_KINDS = new Set<SmartEditorGeneratedDraft['targetKind']>([
  'article',
  'poem',
  'dialogue',
  'investigation',
  'dossier',
]);

function jsonResponse(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...(extraHeaders ?? {}),
    },
  });
}

function sanitizeSafeExternalUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeString(item, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

function sanitizeChatHistory(value: unknown, maxMessages = 8, maxLen = 1800): AiChatMessage[] {
  if (!Array.isArray(value)) return [];
  const result: AiChatMessage[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as { role?: unknown; content?: unknown };
    const role = obj.role === 'user' || obj.role === 'assistant' ? obj.role : null;
    const content = sanitizeString(obj.content, maxLen);
    if (role && content) {
      result.push({ role, content });
    }
  }
  return result.slice(-maxMessages);
}

async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const raw = await request.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return raw as Record<string, unknown>;
  } catch {
    return null;
  }
}

/* ============================================================================
 * 0. PUBLIC AI DISPLAY & ASSISTANT STATUS: GET /api/ai/status
 *    Returns ONLY two public booleans (zero secrets, zero keys, zero admin data).
 * ============================================================================ */
export async function handleAiStatusRequest(
  _request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const status = await getPublicAiStatus(env);
  return jsonResponse(
    {
      askAlmasahaEnabled: status.askAlmasahaEnabled,
      showAiBadge: status.showAiBadge,
    },
    status.statusUnavailable ? 503 : 200
  );
}

/* ============================================================================
 * 1. PUBLIC READER ASSISTANT: POST /api/ai/ask
 *    Strictly read-only over published & visible magazine records.
 *    NEVER accesses drafts, user accounts, submissions, or admin data.
 *    Immediately blocked server-side when askAlmasahaEnabled is false.
 * ============================================================================ */
export async function handleAskAlmasahaRequest(
  request: Request,
  env: AiRuntimeEnv,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const status = await getPublicAiStatus(env);
  if (status.statusUnavailable) {
    return jsonResponse(
      {
        error: 'تعذّر التحقق من حالة مساعد اسأل المساحة حالياً. الخدمة متوقفة مؤقتاً للحماية.',
        disabled: true,
      },
      503
    );
  }
  if (!status.askAlmasahaEnabled) {
    return jsonResponse(
      {
        error: 'مساعد اسأل المساحة متوقف حالياً من إدارة المجلة.',
        disabled: true,
      },
      403
    );
  }

  const rl = checkRateLimit(request, 'ai-ask', 15, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      {
        error: `لقد تجاوزت الحد المؤقت للأسئلة. يرجى المحاولة بعد ${rl.retryAfterSec} ثانية.`,
      },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const body = await readJsonBody(request);
  const question = sanitizeString(body?.question, 1000);
  const history = sanitizeChatHistory(body?.history, 8, 1600);
  if (question.length < 2) {
    return jsonResponse({ error: 'يرجى كتابة سؤال واضح باللغة العربية.' }, 400);
  }

  // Separate social conversation, help, and restricted requests BEFORE archive lookup
  const intent = classifyReaderMessage(question);
  if (intent.kind === 'restricted') {
    const restrictedRes: AskAlmasahaResponse = {
      answer: intent.reply,
      hasSufficientContent: true,
      magazineFacts: [],
      aiNote: null,
      relatedItems: [],
      suggestedItems: [],
      aiUsed: false,
      providerLabel: null,
      warning: null,
      messageKind: 'restricted',
      answeredFrom: 'restricted',
    };
    return jsonResponse(restrictedRes, 200);
  }

  if (intent.kind !== 'knowledge') {
    const socialRes: AskAlmasahaResponse = {
      answer: intent.reply,
      hasSufficientContent: true,
      magazineFacts: [],
      aiNote: null,
      relatedItems: [],
      suggestedItems: [],
      aiUsed: false,
      providerLabel: null,
      warning: null,
      messageKind: 'social',
      answeredFrom: 'social',
    };
    return jsonResponse(socialRes, 200);
  }

  // Context-aware archive lookup: if the user asks a short follow-up (e.g. "وضّح أكثر" or "قارن بينهما"),
  // include the last user message so retrieval stays anchored to the active topic.
  const lastUserTurn = [...history].reverse().find((h) => h.role === 'user')?.content ?? '';
  const searchQuery =
    question.split(/\s+/).filter(Boolean).length <= 5 && lastUserTurn
      ? `${lastUserTurn} ${question}`
      : question;

  const searchRes = await searchPublishedMagazine(searchQuery, env, 8);
  const matched = searchRes.matched;
  const fallbackSuggested = (matched.length > 0 ? matched.slice(4, 8) : searchRes.recentFallback)
    .slice(0, 4)
    .map((item) => ({
      title: item.title,
      url: item.url,
      type: item.type,
      categoryName: item.categoryName,
    }));

  const allowedUrls = new Map(matched.map((item) => [item.url, item]));
  const mapPublicItem = (item: (typeof matched)[number]) => ({
    type: item.type,
    title: item.title,
    url: item.url,
    description: item.excerpt || item.bodySnippet.slice(0, 180),
    categoryName: item.categoryName,
    authorName: item.authorName,
    publishedAt: item.publishedAt,
    poetryType: item.poetryType,
  });

  const { chain, policy } = await resolveCredentialChain(env, undefined, { taskKey: 'ask' });

  // If no AI key is configured yet, return honest grounded search results (never fake AI replies)
  if (chain.length === 0) {
    if (!searchRes.catalogAvailable) {
      const emptyRes: AskAlmasahaResponse = {
        answer:
          'لا يتوفر الاتصال بأرشيف المجلة المنشور ولا مفتاح ذكاء اصطناعي مفعّل حالياً. يرجى المحاولة لاحقاً أو تصفح أقسام المجلة مباشرة.',
        hasSufficientContent: false,
        magazineFacts: [],
        aiNote: null,
        relatedItems: [],
        suggestedItems: [],
        aiUsed: false,
        providerLabel: null,
        warning: 'خدمة المساعد الذكي غير مفعّلة على الخادم حالياً.',
        messageKind: 'error',
      };
      return jsonResponse(emptyRes, 200);
    }

    if (matched.length === 0) {
      const res: AskAlmasahaResponse = {
        answer:
          'لم يُعثر على مواد منشورة مطابقة حرفياً لهذا السؤال في أرشيف مجلة المساحة. جرّب صياغة أخرى أو تصفح المواد المقترحة أدناه.',
        hasSufficientContent: false,
        magazineFacts: [],
        aiNote: null,
        relatedItems: [],
        suggestedItems: fallbackSuggested,
        aiUsed: false,
        providerLabel: null,
        warning: 'الرد الذكي للمعرفة العامة يتطلب تفعيل مفتاح ذكاء اصطناعي من إعدادات الإدارة.',
        messageKind: 'knowledge',
        answeredFrom: 'archive',
      };
      return jsonResponse(res, 200);
    }

    const res: AskAlmasahaResponse = {
      answer: `عثرنا على ${matched.length} مادة منشورة مرتبطة بسؤالك في أرشيف مجلة المساحة. يمكنك تصفح الروابط المباشرة أدناه.`,
      hasSufficientContent: true,
      magazineFacts: matched
        .slice(0, 3)
        .map(
          (m) =>
            `«${m.title}»${m.categoryName ? ` (${m.categoryName})` : ''}: ${m.excerpt || m.bodySnippet.slice(0, 120)}`
        ),
      aiNote: null,
      relatedItems: matched.slice(0, 5).map(mapPublicItem),
      suggestedItems: fallbackSuggested,
      aiUsed: false,
      providerLabel: null,
      warning: 'الملخص الذكي غير مفعّل حالياً؛ عُرضت النتائج المنشورة المطابقة مباشرة.',
      messageKind: 'knowledge',
      answeredFrom: 'archive',
    };
    return jsonResponse(res, 200);
  }

  try {
    let capturedUsage: AiReturnedUsage | null = null;
    const askStartMs = Date.now();
    const failoverRes = await runWithFailover({
      chain,
      policy,
      surface: 'ask',
      env,
      maxTotalBudgetMs: 32_000,
      execute: (cred) =>
        runAiCompletion({
          provider: cred.provider,
          model: cred.model,
          apiKey: cred.apiKey,
          cloudflareAccountId: cred.cloudflareAccountId,
          systemInstruction: buildAskAlmasahaSystemInstruction(),
          prompt: buildAskAlmasahaUserPrompt(question, matched, searchRes.catalogAvailable),
          history,
          jsonSchema: ASK_ALMASHA_JSON_SCHEMA,
          expectJson: true,
          taskMode: 'ask',
          geminiCaller,
          onUsage: (u) => {
            capturedUsage = u;
          },
        }),
    });

    await recordAiOperation(env, {
      provider: failoverRes.credential.provider,
      model: failoverRes.credential.model,
      taskType: 'ask',
      surface: 'ask',
      ok: true,
      latencyMs: Date.now() - askStartMs,
      usage: capturedUsage,
      fallbackUsed: failoverRes.failoverUsed,
    }).catch(() => {});

    const providerEntry = getProviderEntry(failoverRes.credential.provider);
    const providerLabel = providerEntry?.shortLabel ?? failoverRes.credential.provider;
    const rawAiText = failoverRes.result;
    const parsed = extractJsonFromText(rawAiText);
    const hasSufficient =
      parsed && typeof parsed.hasSufficientContent === 'boolean'
        ? parsed.hasSufficientContent
        : true;
    const rawFrom = sanitizeString(parsed?.answeredFrom, 30);
    const answeredFrom: AskAlmasahaResponse['answeredFrom'] =
      matched.length === 0
        ? 'general'
        : rawFrom === 'archive' || rawFrom === 'archive_and_general' || rawFrom === 'general'
        ? rawFrom
        : 'archive_and_general';

    const answerText =
      sanitizeString(parsed?.answer, 4000) ||
      sanitizeString(rawAiText, 4000) ||
      (matched.length > 0
        ? 'وجدنا مواد منشورة ذات صلة بسؤالك في مجلة المساحة، يمكنك الاطلاع عليها عبر الروابط أدناه.'
        : 'تعذّر صياغة إجابة كاملة في هذه اللحظة. يمكنك إعادة صياغة سؤالك أو المحاولة مجدداً.');

    const magazineFacts =
      matched.length > 0 ? sanitizeStringArray(parsed?.magazineFacts, 6, 450) : [];
    const aiNote = sanitizeString(parsed?.aiNote, 900) || null;

    // Strictly whitelist returned URLs against actually retrieved published records
    const citedUrls = sanitizeStringArray(parsed?.relevantUrls, 6, 300).filter((u) =>
      allowedUrls.has(u)
    );
    const suggestedUrls = sanitizeStringArray(parsed?.suggestedUrls, 4, 300).filter((u) =>
      allowedUrls.has(u)
    );

    const relatedItems =
      citedUrls.length > 0
        ? citedUrls.map((u) => mapPublicItem(allowedUrls.get(u)!))
        : answeredFrom === 'general'
        ? []
        : matched.slice(0, 5).map(mapPublicItem);

    const usedSet = new Set(relatedItems.map((i) => i.url));
    const suggestedItems =
      suggestedUrls.filter((u) => !usedSet.has(u)).length > 0
        ? suggestedUrls
            .filter((u) => !usedSet.has(u))
            .map((u) => {
              const m = allowedUrls.get(u)!;
              return {
                title: m.title,
                url: m.url,
                type: m.type,
                categoryName: m.categoryName,
              };
            })
        : fallbackSuggested.filter((i) => !usedSet.has(i.url));

    const responsePayload: AskAlmasahaResponse = {
      answer: answerText,
      hasSufficientContent: hasSufficient,
      magazineFacts,
      aiNote,
      relatedItems,
      suggestedItems: suggestedItems.slice(0, 4),
      aiUsed: true,
      providerLabel,
      warning: null,
      messageKind: answeredFrom === 'general' ? 'general' : 'knowledge',
      answeredFrom,
    };
    return jsonResponse(responsePayload, 200);
  } catch (err) {
    if (chain[0]) {
      const isProviderErr = err instanceof AiProviderError;
      await recordAiOperation(env, {
        provider: chain[0].provider,
        model: chain[0].model,
        taskType: 'ask',
        surface: 'ask',
        ok: false,
        httpStatus: isProviderErr ? err.httpStatus : null,
        errorCode: isProviderErr ? err.code : 'upstream_error',
        error: err instanceof Error ? err.message : String(err),
      }).catch(() => {});
    }
    const warningMsg =
      err instanceof AiProviderError
        ? err.code === 'quota_exceeded'
          ? 'بلغت خدمة الرد الذكي حد الاستخدام المؤقت؛ يمكنك المحاولة بعد قليل.'
          : err.code === 'timeout'
          ? 'انتهت مهلة الرد الذكي؛ يمكنك إعادة المحاولة دون فقدان سؤالك.'
          : err.code === 'invalid_key'
          ? 'الرد الذكي غير جاهز حالياً من جهة الإدارة؛ يمكنك تصفح الأرشيف مباشرة.'
          : 'تعذّر توليد الرد الذكي حالياً؛ يرجى المحاولة بعد قليل.'
        : 'تعذّر توليد الرد الذكي حالياً؛ يرجى المحاولة بعد قليل.';

    if (matched.length > 0) {
      const fallbackPayload: AskAlmasahaResponse = {
        answer: `عثرنا على ${matched.length} مادة منشورة مرتبطة بسؤالك داخل مجلة المساحة. يمكنك قراءتها عبر الروابط المباشرة أدناه.`,
        hasSufficientContent: true,
        magazineFacts: matched
          .slice(0, 3)
          .map(
            (m) =>
              `«${m.title}»${m.categoryName ? ` (${m.categoryName})` : ''}: ${m.excerpt || m.bodySnippet.slice(0, 120)}`
          ),
        aiNote: null,
        relatedItems: matched.slice(0, 5).map(mapPublicItem),
        suggestedItems: fallbackSuggested,
        aiUsed: false,
        providerLabel: null,
        warning: warningMsg,
        messageKind: 'knowledge',
        answeredFrom: 'archive',
      };
      return jsonResponse(fallbackPayload, 200);
    }

    // No archive hits AND AI failed -> return honest 502 error so user can retry cleanly
    return jsonResponse(
      {
        error: warningMsg,
        code: err instanceof AiProviderError ? err.code : 'upstream_error',
      },
      err instanceof AiProviderError && err.status >= 400 && err.status < 600 ? err.status : 502
    );
  }
}

/* ============================================================================
 * 2. FOUNDER-ONLY AI SETTINGS: /api/ai/config
 *    GET  -> list masked keys, active key, env status (NEVER returns raw keys)
 *    POST -> add new encrypted key
 *    PUT  -> update/replace key metadata, model, or secret
 *    PATCH -> set active key
 *    DELETE -> delete key
 * ============================================================================ */
export async function handleAiConfigRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const method = request.method.toUpperCase();

  try {
    if (method === 'GET') {
      const cfg = await getPublicAiConfig(env, vaultAuth);
      return jsonResponse(cfg, 200);
    }

    const body = await readJsonBody(request);
    if (!body) {
      return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);
    }

    if (method === 'POST') {
      const cfg = await addKeyToVault(
        env,
        {
          label: sanitizeString(body.label, 80),
          provider: body.provider,
          model: sanitizeString(body.model, 120),
          apiKey: typeof body.apiKey === 'string' ? body.apiKey : '',
          cloudflareAccountId:
            typeof body.cloudflareAccountId === 'string' ? body.cloudflareAccountId : undefined,
          setActive: body.setActive === true,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
          importSource: 'single',
        },
        vaultAuth
      );
      return jsonResponse(cfg, 201);
    }

    if (method === 'PUT') {
      const id = sanitizeString(body.id, 64);
      if (!id) return jsonResponse({ error: 'معرّف المفتاح مطلوب.' }, 400);
      const cfg = await updateKeyInVault(
        env,
        {
          id,
          label: typeof body.label === 'string' ? body.label : undefined,
          provider: body.provider,
          model: typeof body.model === 'string' ? body.model : undefined,
          apiKey: typeof body.apiKey === 'string' ? body.apiKey : undefined,
          cloudflareAccountId:
            typeof body.cloudflareAccountId === 'string' ? body.cloudflareAccountId : undefined,
          enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
        },
        vaultAuth
      );
      return jsonResponse(cfg, 200);
    }

    if (method === 'PATCH') {
      const hasFlagUpdates =
        typeof body.askAlmasahaEnabled === 'boolean' || typeof body.showAiBadge === 'boolean';
      const hasActiveKeyUpdate = Object.prototype.hasOwnProperty.call(body, 'activeKeyId');
      const hasFailoverPolicyUpdate =
        body.failoverPolicy &&
        typeof body.failoverPolicy === 'object' &&
        !Array.isArray(body.failoverPolicy);
      const hasOrderedKeysUpdate = Array.isArray(body.orderedKeyIds);

      if (!hasFlagUpdates && !hasActiveKeyUpdate && !hasFailoverPolicyUpdate && !hasOrderedKeysUpdate) {
        return jsonResponse({ error: 'لا توجد تعديلات صالحة للحفظ.' }, 400);
      }

      if (hasOrderedKeysUpdate) {
        const cleanIds = (body.orderedKeyIds as unknown[])
          .map((id) => sanitizeString(id, 64))
          .filter(Boolean);
        if (cleanIds.length > 0) {
          await reorderVaultKeys(env, cleanIds, vaultAuth);
        }
      }

      if (hasFailoverPolicyUpdate) {
        const fp = body.failoverPolicy as Record<string, unknown>;
        await updateFailoverPolicy(
          env,
          {
            autoFailoverEnabled:
              typeof fp.autoFailoverEnabled === 'boolean' ? fp.autoFailoverEnabled : undefined,
            preferPrimary:
              typeof fp.preferPrimary === 'boolean' ? fp.preferPrimary : undefined,
          },
          vaultAuth
        );
      }

      if (hasActiveKeyUpdate) {
        const keyId =
          body.activeKeyId === null || body.activeKeyId === ''
            ? null
            : sanitizeString(body.activeKeyId, 64);
        await setActiveKeyInVault(env, keyId, vaultAuth);
      }

      if (hasFlagUpdates) {
        const cfg = await updatePublicAiFlags(
          env,
          {
            askAlmasahaEnabled:
              typeof body.askAlmasahaEnabled === 'boolean'
                ? body.askAlmasahaEnabled
                : undefined,
            showAiBadge:
              typeof body.showAiBadge === 'boolean' ? body.showAiBadge : undefined,
          },
          vaultAuth
        );
        return jsonResponse(cfg, 200);
      }

      const cfg = await getPublicAiConfig(env, vaultAuth);
      return jsonResponse(cfg, 200);
    }

    if (method === 'DELETE') {
      const id = sanitizeString(body.id, 64);
      if (!id) return jsonResponse({ error: 'معرّف المفتاح مطلوب.' }, 400);
      const cfg = await deleteKeyFromVault(env, id, vaultAuth);
      return jsonResponse(cfg, 200);
    }

    return jsonResponse({ error: 'الطريقة غير مدعومة.' }, 405);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذّر تحديث إعدادات الذكاء الاصطناعي.';
    const status = method === 'GET' ? 503 : 400;
    return jsonResponse({ error: msg }, status);
  }
}

/* ============================================================================
 * 2b. FOUNDER-ONLY GEMINI BULK IMPORT: POST /api/ai/config/bulk-import
 *     Accepts newline/comma-separated Gemini keys, deduplicates, validates format,
 *     optionally tests sequentially, saves valid keys independently, returns masked summary.
 * ============================================================================ */
export async function handleAiConfigBulkImportRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }
  const rl = checkRateLimit(request, `ai-bulk:${auth.session.userId}`, 6, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة الاستيراد الجماعي.` },
      429
    );
  }
  const body = await readJsonBody(request);
  if (!body || typeof body.rawKeys !== 'string') {
    return jsonResponse({ error: 'يرجى لصق مفاتيح Google Gemini في الحقل المخصص.' }, 400);
  }

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const model = sanitizeString(body.model, 120) || undefined;
  const labelPrefix = sanitizeString(body.labelPrefix, 40) || undefined;
  const testKeys = body.testKeys !== false;

  try {
    const result = await bulkImportGeminiKeysToVault(
      env,
      {
        rawKeys: body.rawKeys,
        model,
        labelPrefix,
        testKeys,
      },
      {
        authCtx: vaultAuth,
        testFn: async (apiKey, targetModel) => {
          const check = await verifyGeminiModels(apiKey, targetModel);
          if (check.ok) {
            return { ok: true, status: 'ok', error: null, errorCode: null };
          }
          const isQuota =
            check.errorCode === 'quota_exceeded' || check.errorCode === 'rate_limited';
          return {
            ok: false,
            status: isQuota ? 'quota_exceeded' : 'error',
            error: check.error || 'تعذّر التحقق من صلاحية مفتاح Google Gemini.',
            errorCode: check.errorCode || 'upstream_error',
          };
        },
      }
    );
    return jsonResponse(result, 200);
  } catch (err) {
    const msg = sanitizeProviderErrorText(
      err instanceof Error ? err.message : 'تعذّر تنفيذ الاستيراد الجماعي للمفاتيح.'
    );
    return jsonResponse({ error: msg }, 400);
  }
}

/* ============================================================================
 * 3. FOUNDER-ONLY CONNECTION TEST: POST /api/ai/config/test
 * ============================================================================ */
export async function handleAiConfigTestRequest(
  request: Request,
  env: AiRuntimeEnv,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const rl = checkRateLimit(request, `ai-test:${auth.session.userId}`, 15, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة الاختبار.` },
      429
    );
  }

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const body = await readJsonBody(request);
  const keyId = sanitizeString(body?.keyId, 64);

  const credential = keyId
    ? await resolveCredentialById(env, keyId, vaultAuth).catch(() => null)
    : await resolveActiveCredential(env, vaultAuth);

  if (!credential) {
    const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
    return jsonResponse(
      {
        ok: false,
        status: 'missing_key',
        error:
          'لا يوجد مزوّد مفعّل للاختبار حالياً. أضف مفتاح Google Gemini (GEMINI_API_KEY) أو اضبط Cloudflare Workers AI (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN) وفعّله أولاً.',
        config,
      },
      200
    );
  }

  const startedAt = Date.now();
  let capturedTestUsage: AiReturnedUsage | null = null;
  try {
    const reply = await runAiCompletion({
      provider: credential.provider,
      model: credential.model,
      apiKey: credential.apiKey,
      cloudflareAccountId: credential.cloudflareAccountId,
      systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
      prompt: 'اختبار اتصال لمجلة المساحة',
      taskMode: 'test',
      geminiCaller,
      onUsage: (u) => {
        capturedTestUsage = u;
      },
    });
    const latencyMs = Date.now() - startedAt;

    await recordAiOperation(
      env,
      {
        provider: credential.provider,
        model: credential.model,
        taskType: 'test',
        surface: 'config_test',
        ok: true,
        latencyMs,
        usage: capturedTestUsage,
      },
      vaultAuth
    ).catch(() => {});

    if (credential.keyId) {
      await recordKeyTestResult(env, credential.keyId, 'ok', null, null, vaultAuth).catch(() => {});
    }
    const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
    return jsonResponse(
      {
        ok: true,
        status: 'ok',
        latencyMs,
        sample: reply.slice(0, 60),
        provider: credential.provider,
        model: credential.model,
        config,
      },
      200
    );
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isProviderErr = err instanceof AiProviderError;
    const isQuota = isProviderErr && err.code === 'quota_exceeded';
    const message =
      err instanceof Error ? err.message : 'فشل الاتصال بمزود الذكاء الاصطناعي.';
    const errorCode = isProviderErr ? err.code : 'upstream_error';
    const httpStatus = isProviderErr ? err.httpStatus : 502;
    const suggestedModel = isProviderErr ? err.suggestedModel : null;

    await recordAiOperation(
      env,
      {
        provider: credential.provider,
        model: credential.model,
        taskType: 'test',
        surface: 'config_test',
        ok: false,
        latencyMs,
        httpStatus,
        errorCode,
        error: message,
      },
      vaultAuth
    ).catch(() => {});

    if (credential.keyId) {
      await recordKeyTestResult(
        env,
        credential.keyId,
        isQuota ? 'quota_exceeded' : 'error',
        message,
        errorCode,
        vaultAuth
      ).catch(() => {});
    }
    await recordDiagnosticEvents(
      env,
      [
        {
          surface: 'test',
          provider: credential.provider,
          keyLabel: credential.label,
          model: credential.model,
          errorCode,
          errorCategory: errorCodeToCategory(errorCode),
          httpStatus,
          message: sanitizeProviderErrorText(message, credential.apiKey),
          attemptedFailover: false,
          allFailed: false,
        },
      ],
      null,
      vaultAuth
    );
    const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
    return jsonResponse(
      {
        ok: false,
        status: isQuota ? 'quota_exceeded' : 'error',
        errorCode,
        httpStatus,
        suggestedModel,
        latencyMs,
        provider: credential.provider,
        model: credential.model,
        error: message,
        config,
      },
      200
    );
  }
}

/* ============================================================================
 * 3a. FOUNDER-ONLY TEST ALL ENABLED PROVIDERS: POST /api/ai/config/test-all
 * ============================================================================ */
export async function handleAiConfigTestAllRequest(
  request: Request,
  env: AiRuntimeEnv,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const rl = checkRateLimit(request, `ai-test-all:${auth.session.userId}`, 6, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة فحص جميع المزودات.` },
      429
    );
  }

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };

  const { chain, decryptionFailures } = await resolveCredentialChain(env, vaultAuth);
  const results: AiProviderTestAllItem[] = [];
  const diagEntries: Array<Omit<AiDiagnosticEntry, 'id' | 'at'>> = [];

  for (const df of decryptionFailures) {
    const msg = 'تعذّر فك تشفير هذا المفتاح. تحقق من قيمة AI_KEY_ENCRYPTION_SECRET أو أعد إدخاله.';
    results.push({
      keyId: df.keyId,
      source: 'vault',
      label: df.label,
      provider: df.provider,
      model: df.model,
      ok: false,
      status: 'error',
      errorCode: 'invalid_key',
      latencyMs: 0,
      error: msg,
    });
    diagEntries.push({
      surface: 'test',
      provider: df.provider,
      keyLabel: df.label,
      model: df.model,
      errorCode: 'invalid_key',
      errorCategory: 'key',
      httpStatus: null,
      message: msg,
      attemptedFailover: false,
    });
  }

  for (const cred of chain.slice(0, 8)) {
    const startedAt = Date.now();
    let capturedItemUsage: AiReturnedUsage | null = null;
    try {
      await runAiCompletion({
        provider: cred.provider,
        model: cred.model,
        apiKey: cred.apiKey,
        cloudflareAccountId: cred.cloudflareAccountId,
        systemInstruction: 'أجب بكلمة واحدة فقط: متصل',
        prompt: 'اختبار اتصال لمجلة المساحة',
        taskMode: 'test',
        geminiCaller,
        onUsage: (u) => {
          capturedItemUsage = u;
        },
      });
      const latencyMs = Date.now() - startedAt;
      await recordAiOperation(
        env,
        {
          provider: cred.provider,
          model: cred.model,
          taskType: 'test',
          surface: 'config_test_all',
          ok: true,
          latencyMs,
          usage: capturedItemUsage,
        },
        vaultAuth
      ).catch(() => {});
      if (cred.keyId) {
        await recordKeyTestResult(env, cred.keyId, 'ok', null, null, vaultAuth).catch(() => {});
      }
      results.push({
        keyId: cred.keyId,
        source: cred.source,
        label: cred.label,
        provider: cred.provider,
        model: cred.model,
        ok: true,
        status: 'ok',
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const isProviderErr = err instanceof AiProviderError;
      const isQuota = isProviderErr && err.code === 'quota_exceeded';
      const message = sanitizeProviderErrorText(
        err instanceof Error ? err.message : 'فشل الاتصال بمزود الذكاء الاصطناعي.',
        cred.apiKey
      );
      const errorCode = isProviderErr ? err.code : 'upstream_error';
      const httpStatus = isProviderErr ? err.httpStatus : 502;
      const suggestedModel = isProviderErr ? err.suggestedModel : null;

      await recordAiOperation(
        env,
        {
          provider: cred.provider,
          model: cred.model,
          taskType: 'test',
          surface: 'config_test_all',
          ok: false,
          latencyMs,
          httpStatus,
          errorCode,
          error: message,
        },
        vaultAuth
      ).catch(() => {});

      if (cred.keyId) {
        await recordKeyTestResult(
          env,
          cred.keyId,
          isQuota ? 'quota_exceeded' : 'error',
          message,
          errorCode,
          vaultAuth
        ).catch(() => {});
      }
      diagEntries.push({
        surface: 'test',
        provider: cred.provider,
        keyLabel: cred.label,
        model: cred.model,
        errorCode,
        errorCategory: errorCodeToCategory(errorCode),
        httpStatus,
        message,
        attemptedFailover: false,
      });
      results.push({
        keyId: cred.keyId,
        source: cred.source,
        label: cred.label,
        provider: cred.provider,
        model: cred.model,
        ok: false,
        status: isQuota ? 'quota_exceeded' : 'error',
        errorCode,
        httpStatus,
        suggestedModel,
        latencyMs,
        error: message,
      });
    }
  }

  await recordDiagnosticEvents(env, diagEntries, null, vaultAuth);
  const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
  const passedCount = results.filter((r) => r.ok).length;
  const failedCount = results.length - passedCount;

  return jsonResponse(
    {
      ok: passedCount > 0,
      testedCount: results.length,
      passedCount,
      failedCount,
      results,
      config,
    },
    200
  );
}

/* ============================================================================
 * 3b. FOUNDER-ONLY LIVE MODEL VERIFICATION: POST /api/ai/models
 *     Checks actually available models and pricing live (never exposes raw keys).
 * ============================================================================ */
export async function handleAiModelsVerifyRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const rl = checkRateLimit(request, `ai-models:${auth.session.userId}`, 15, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة التحقق من النماذج.` },
      429
    );
  }

  const body = await readJsonBody(request);
  const rawProvider = body?.provider;
  const keyId = sanitizeString(body?.keyId, 64);
  const checkedModel = sanitizeString(body?.model, 120) || null;
  const transientApiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';

  let resolvedProvider = isValidProvider(rawProvider) ? rawProvider : null;
  let apiKey = transientApiKey;
  let targetModel = checkedModel;

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  if (!apiKey) {
    const cred = keyId
      ? await resolveCredentialById(env, keyId, vaultAuth).catch(() => null)
      : await resolveActiveCredential(env, vaultAuth);

    if (cred && (!resolvedProvider || cred.provider === resolvedProvider)) {
      resolvedProvider = cred.provider;
      apiKey = cred.apiKey;
      if (!targetModel) targetModel = cred.model;
    } else if (resolvedProvider === 'gemini' && (env.GEMINI_API_KEY ?? '').trim()) {
      apiKey = (env.GEMINI_API_KEY ?? '').trim();
    }
  }

  if (!resolvedProvider) {
    return jsonResponse({ error: 'يرجى تحديد المزود (Google Gemini أو Cloudflare Workers AI).' }, 400);
  }

  if (resolvedProvider === 'gemini') {
    if (!apiKey) {
      return jsonResponse(
        {
          ok: false,
          provider: 'gemini',
          checkedModel: targetModel,
          checkedModelValid: null,
          models: [],
          error: 'يتطلب التحقق من نماذج Google Gemini وجود مفتاح API محفوظ أو مُدخل للتحقق.',
          errorCode: 'invalid_key',
          checkedAt: new Date().toISOString(),
        },
        200
      );
    }
    const result = await verifyGeminiModels(apiKey, targetModel);
    return jsonResponse(result, 200);
  }

  const cfCheck = await testCloudflareAiConnection(env, { model: targetModel || undefined });
  return jsonResponse(
    {
      ok: cfCheck.ok,
      provider: 'cloudflare',
      checkedModel: cfCheck.model,
      checkedModelValid: cfCheck.ok,
      models: cfCheck.ok ? [{ id: cfCheck.model, label: cfCheck.model, freeTier: true }] : [],
      error: cfCheck.error || null,
      errorCode: cfCheck.errorCode || null,
      checkedAt: new Date().toISOString(),
    },
    200
  );
}

/* ============================================================================
 * 4. FOUNDER-ONLY SMART EDITOR: POST /api/ai/editor
 *    Generates structured draft JSON ONLY (never writes/publishes automatically).
 * ============================================================================ */
export async function handleSmartEditorRequest(
  request: Request,
  env: AiRuntimeEnv,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const rl = checkRateLimit(request, `ai-editor:${auth.session.userId}`, 12, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إرسال طلب توليد جديد.` },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const body = await readJsonBody(request);
  if (!body) {
    return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);
  }

  const prompt = sanitizeString(body.prompt, 8000);
  if (prompt.length < 4) {
    return jsonResponse({ error: 'يرجى كتابة طلب تحريري واضح.' }, 400);
  }

  const rawTask = sanitizeString(body.taskType, 40) as AiContentTaskType;
  const taskType: AiContentTaskType = VALID_TASK_TYPES.has(rawTask) ? rawTask : 'article';
  const length =
    body.length === 'short' || body.length === 'long' ? body.length : 'medium';
  const preferredCategorySlug = sanitizeString(body.categorySlug, 80);
  const toneNote = sanitizeString(body.toneNote, 600);
  const previousTitle = sanitizeString(body.previousTitle, 200);
  const history = sanitizeChatHistory(body.history, 10, 2200);
  const includeArchive = body.includeArchive !== false;

  const currentDraftRaw =
    body.currentDraft && typeof body.currentDraft === 'object' && !Array.isArray(body.currentDraft)
      ? (body.currentDraft as Partial<SmartEditorGeneratedDraft>)
      : null;

  const clientCategories = Array.isArray(body.categories)
    ? body.categories
        .map((c) => {
          const obj = c as { slug?: unknown; name_ar?: unknown };
          const slug = sanitizeString(obj?.slug, 80);
          const name_ar = sanitizeString(obj?.name_ar, 100);
          return slug && name_ar ? { slug, name_ar } : null;
        })
        .filter((x): x is { slug: string; name_ar: string } => Boolean(x))
        .slice(0, 40)
    : [];

  const categories =
    clientCategories.length > 0 ? clientCategories : DEFAULT_EDITORIAL_CATEGORIES;
  const categoryMap = new Map(categories.map((c) => [c.slug, c.name_ar]));

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const editorTaskKey =
    taskType === 'poem'
      ? 'poem'
      : taskType === 'proofread'
      ? 'proofread'
      : taskType === 'edit_text' || taskType === 'revision' || taskType === 'critique'
      ? 'edit_text'
      : 'article';
  const { chain, policy } = await resolveCredentialChain(env, vaultAuth, { taskKey: editorTaskKey });
  if (chain.length === 0) {
    return jsonResponse(
      {
        error:
          'لم يتم تفعيل أي مفتاح ذكاء اصطناعي بعد. انتقل إلى «إعدادات الذكاء الاصطناعي» لإضافة مفتاح وتفعيله.',
      },
      503
    );
  }

  // Optional read-only published archive lookup so the editor can reference real magazine materials
  let archiveItems: RetrievedMagazineItem[] = [];
  if (includeArchive && taskType !== 'proofread' && prompt.length >= 6) {
    try {
      const archiveSearch = await searchPublishedMagazine(prompt.slice(0, 240), env, 5);
      archiveItems = archiveSearch.matched;
    } catch {
      archiveItems = [];
    }
  }

  const taskMode =
    length === 'long' ||
    taskType === 'study' ||
    taskType === 'dossier' ||
    taskType === 'investigation' ||
    taskType === 'revision'
      ? 'editor_long'
      : 'editor_short';

  const detectedRevision =
    taskType === 'revision' && currentDraftRaw
      ? detectRevisionScope(prompt, Array.isArray(currentDraftRaw.blocks) ? currentDraftRaw.blocks : [])
      : null;

  const systemInstruction = buildSmartEditorSystemInstruction(categories);
  const userPrompt = buildSmartEditorUserPrompt({
    taskType,
    prompt,
    length,
    preferredCategorySlug: categoryMap.has(preferredCategorySlug)
      ? preferredCategorySlug
      : undefined,
    toneNote,
    previousTitle,
    currentDraft: currentDraftRaw,
    revisionScopeNote: detectedRevision?.scopeNote,
    archiveItems,
  });

  try {
    let capturedEditorUsage: AiReturnedUsage | null = null;
    const editorStartMs = Date.now();
    const failoverRes = await runWithFailover({
      chain,
      policy,
      surface: 'editor',
      taskType,
      env,
      vaultAuth,
      maxTotalBudgetMs: taskMode === 'editor_long' ? 58_000 : 46_000,
      execute: async (cred) => {
        const rawOutput = await runAiCompletion({
          provider: cred.provider,
          model: cred.model,
          apiKey: cred.apiKey,
          cloudflareAccountId: cred.cloudflareAccountId,
          systemInstruction,
          prompt: userPrompt,
          history,
          jsonSchema: SMART_EDITOR_JSON_SCHEMA,
          expectJson: true,
          taskMode,
          geminiCaller,
          onUsage: (u) => {
            capturedEditorUsage = u;
          },
        });
        const parsedJson = extractJsonFromText(rawOutput);
        if (!parsedJson) {
          throw new AiProviderError(
            'أعاد النموذج نصاً غير مطابق للصيغة التحريرية المطلوبة (JSON).',
            502,
            'empty_response'
          );
        }
        return parsedJson;
      },
    });

    await recordAiOperation(
      env,
      {
        provider: failoverRes.credential.provider,
        model: failoverRes.credential.model,
        taskType: mapContentTaskToOperationKind(taskType),
        surface: 'smart_editor',
        ok: true,
        latencyMs: Date.now() - editorStartMs,
        usage: capturedEditorUsage,
        fallbackUsed: failoverRes.failoverUsed,
      },
      vaultAuth
    ).catch(() => {});

    const parsed = failoverRes.result;
    const winningCredential = failoverRes.credential;

    const defaultKindForTask: SmartEditorGeneratedDraft['targetKind'] =
      taskType === 'poem'
        ? 'poem'
        : taskType === 'investigation' || taskType === 'study'
        ? 'investigation'
        : taskType === 'dossier'
        ? 'dossier'
        : taskType === 'dialogue'
        ? 'dialogue'
        : taskType === 'revision' && currentDraftRaw?.targetKind && VALID_TARGET_KINDS.has(currentDraftRaw.targetKind)
        ? currentDraftRaw.targetKind
        : 'article';

    const rawKind = sanitizeString(parsed.targetKind, 30) as SmartEditorGeneratedDraft['targetKind'];
    const targetKind =
      taskType === 'poem'
        ? 'poem'
        : VALID_TARGET_KINDS.has(rawKind)
        ? rawKind
        : defaultKindForTask;

    const rawCatSlug = sanitizeString(parsed.suggestedCategorySlug, 80);
    const resolvedCatSlug = categoryMap.has(rawCatSlug)
      ? rawCatSlug
      : categoryMap.has(preferredCategorySlug)
      ? preferredCategorySlug
      : taskType === 'revision' &&
        currentDraftRaw?.suggestedCategorySlug &&
        categoryMap.has(currentDraftRaw.suggestedCategorySlug)
      ? currentDraftRaw.suggestedCategorySlug
      : taskType === 'poem'
      ? 'poetry'
      : categories[0]?.slug ?? 'literature';
    const resolvedCatName = categoryMap.get(resolvedCatSlug) ?? 'الأدب';

    const rawBlocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
    const blocks: SmartEditorBlock[] = rawBlocks
      .map((item) => {
        const b = item as Record<string, unknown>;
        const bt = sanitizeString(b?.block_type, 30) as SmartEditorBlock['block_type'];
        if (!VALID_BLOCK_TYPES.has(bt)) return null;
        const cleanBlock: SmartEditorBlock = { block_type: bt };
        if (typeof b.text === 'string' && b.text.trim()) {
          cleanBlock.text = b.text.trim().slice(0, 10000);
        }
        if (typeof b.title === 'string' && b.title.trim()) {
          cleanBlock.title = b.title.trim().slice(0, 200);
        }
        if (typeof b.attribution === 'string' && b.attribution.trim()) {
          cleanBlock.attribution = b.attribution.trim().slice(0, 200);
        }
        if (bt === 'list' && Array.isArray(b.items)) {
          cleanBlock.items = sanitizeStringArray(b.items, 30, 500);
          cleanBlock.ordered = b.ordered === true;
        }
        if (bt === 'image') {
          const imgUrl = typeof b.url === 'string' && isSafeMediaUrl(b.url) ? b.url.trim() : '';
          if (!imgUrl) return null;
          cleanBlock.url = imgUrl;
          if (typeof b.alt === 'string' && b.alt.trim()) {
            cleanBlock.alt = b.alt.trim().slice(0, 250);
          }
          if (typeof b.caption === 'string' && b.caption.trim()) {
            cleanBlock.caption = b.caption.trim().slice(0, 350);
          }
          if (typeof b.sourceName === 'string' && b.sourceName.trim()) {
            cleanBlock.sourceName = b.sourceName.trim().slice(0, 120);
          }
        }
        return cleanBlock;
      })
      .filter((x): x is SmartEditorBlock => Boolean(x))
      .slice(0, 75);

    const rawSources = Array.isArray(parsed.sources) ? parsed.sources : [];
    const sources: SmartEditorSource[] = rawSources
      .map((item) => {
        const s = item as Record<string, unknown>;
        const source_name = sanitizeString(s?.source_name, 160);
        const title = sanitizeString(s?.title, 240);
        const url = sanitizeSafeExternalUrl(s?.url);
        if (!source_name && !title) return null;
        return {
          source_name: source_name || 'مرجع',
          title: title || source_name,
          url,
        };
      })
      .filter((x): x is SmartEditorSource => Boolean(x))
      .slice(0, 15);

    const rawIdeas = Array.isArray(parsed.topicIdeas) ? parsed.topicIdeas : [];
    const topicIdeas: SmartEditorTopicIdea[] = rawIdeas
      .map((item) => {
        const idea = item as Record<string, unknown>;
        const ideaTitle = sanitizeString(idea?.title, 200);
        const angle = sanitizeString(idea?.angle, 400);
        if (!ideaTitle) return null;
        const ideaCat = sanitizeString(idea?.suggestedCategorySlug, 80);
        const ideaKindRaw = sanitizeString(idea?.suggestedKind, 30) as SmartEditorTopicIdea['suggestedKind'];
        return {
          title: ideaTitle,
          angle,
          suggestedCategorySlug: categoryMap.has(ideaCat) ? ideaCat : resolvedCatSlug,
          suggestedKind: VALID_TARGET_KINDS.has(ideaKindRaw) ? ideaKindRaw : 'article',
        };
      })
      .filter((x): x is SmartEditorTopicIdea => Boolean(x))
      .slice(0, 12);

    const editorialNotes = sanitizeStringArray(parsed.editorialNotes, 15, 500);
    const providerEntry = getProviderEntry(winningCredential.provider);
    const title =
      sanitizeString(parsed.title, 220) ||
      sanitizeString(currentDraftRaw?.title, 220) ||
      'مسودة تحريرية جديدة';

    let draft: SmartEditorGeneratedDraft = {
      taskType,
      targetKind,
      title,
      subtitle: sanitizeString(parsed.subtitle, 300),
      excerpt: sanitizeString(parsed.excerpt, 600),
      suggestedCategorySlug: resolvedCatSlug,
      suggestedCategoryName: resolvedCatName,
      seoTitle: sanitizeString(parsed.seoTitle, 160) || title,
      seoDescription: sanitizeString(parsed.seoDescription, 300),
      keywords: sanitizeStringArray(parsed.keywords, 12, 60),
      blocks,
      poemBody: typeof parsed.poemBody === 'string' ? parsed.poemBody.trim().slice(0, 15000) : '',
      poetryType: sanitizeString(parsed.poetryType, 60) || 'قصيدة نثر',
      sources,
      coverSuggestion: sanitizeString(parsed.coverSuggestion, 500),
      suggestedCoverUrl:
        CATEGORY_DEFAULT_COVER[resolvedCatSlug] ?? '/editorial-covers/cover-02-literature.jpg',
      coverCaption: sanitizeString(parsed.coverCaption, 300),
      inlineImageNotes: sanitizeStringArray(parsed.inlineImageNotes, 8, 300),
      editorialNotes,
      copyrightNotice:
        sanitizeString(parsed.copyrightNotice, 400) ||
        'يُرجى التحقق البشري من دقة المراجع والروابط وحقوق النشر قبل الاعتماد النهائي للنشر.',
      topicIdeas,
      topicFocus: sanitizeString(parsed.topicFocus, 260) || sanitizeString(currentDraftRaw?.topicFocus, 260) || title,
      imageSearchKeywords: sanitizeStringArray(parsed.imageSearchKeywords, 6, 90),
      coverVisualConcept: sanitizeString(parsed.coverVisualConcept, 500),
      providerLabel: providerEntry?.shortLabel ?? winningCredential.provider,
      modelUsed: winningCredential.model,
      failoverUsed: failoverRes.failoverUsed,
      attemptsCount: failoverRes.attemptsCount,
      attemptedProviders: failoverRes.attemptedProviders,
    };

    if (taskType === 'revision' && currentDraftRaw) {
      draft = applySurgicalRevisionGuard({
        currentDraft: currentDraftRaw,
        candidateDraft: draft,
        revisionPrompt: prompt,
      }).draft;
    }

    draft.qualityReview = runInternalQualityReview({
      draft,
      requestPrompt: prompt,
    });

    return jsonResponse(draft, 200);
  } catch (err) {
    if (err instanceof AiProviderError) {
      return jsonResponse(
        {
          error: err.message,
          code: err.code,
          httpStatus: err.httpStatus,
          suggestedModel: err.suggestedModel,
        },
        err.status
      );
    }
    return jsonResponse(
      { error: 'تعذّر توليد المسودة حالياً. يرجى المحاولة مجدداً.', code: 'upstream_error' },
      502
    );
  }
}

/* ============================================================================
 * 5. FOUNDER-ONLY DURABLE SMART EDITOR JOBS API
 *    POST   /api/ai/editor/jobs            -> create job (returns 202 immediately)
 *    GET    /api/ai/editor/jobs            -> list founder's jobs + stats
 *    GET    /api/ai/editor/jobs/:id        -> fetch single job status/result
 *    POST   /api/ai/editor/jobs/:id/step   -> execute ONE bounded durable step
 *    POST   /api/ai/editor/jobs/:id/save   -> save-only retry (never regenerates)
 *    POST   /api/ai/editor/jobs/:id/retry  -> retry failed/recoverable job
 *    POST   /api/ai/editor/jobs/:id/cancel -> cancel active job safely
 * ============================================================================ */
export async function handleEditorJobsListRequest(
  request: Request,
  env: AiRuntimeEnv,
  opts?: { serverDrivenExecution?: boolean }
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const payload = await listEditorJobsForOwner(
    env,
    auth.session.userId,
    vaultAuth,
    opts?.serverDrivenExecution === true
  );
  return jsonResponse(payload, 200);
}

export async function handleEditorJobCreateRequest(
  request: Request,
  env: AiRuntimeEnv,
  opts?: {
    serverDrivenExecution?: boolean;
    onJobCreated?: (ctx: { jobId: string; ownerUserId: string; vaultAuth: VaultAuthContext }) => void;
  }
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const rl = checkRateLimit(request, `ai-editor-job-create:${auth.session.userId}`, 16, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إرسال طلب جديد.` },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const body = await readJsonBody(request);
  if (!body) return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);

  const normalizedReq = normalizeEditorJobRequest(body);
  if (!normalizedReq) {
    return jsonResponse({ error: 'يرجى كتابة طلب تحريري واضح.' }, 400);
  }

  const idempotencyKey =
    sanitizeString(body.idempotencyKey, 96) ||
    sanitizeString(request.headers.get('X-Idempotency-Key'), 96) ||
    `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  const vaultAuth: VaultAuthContext = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };

  const created = await createOrReuseEditorJob({
    env,
    ownerUserId: auth.session.userId,
    idempotencyKey,
    request: normalizedReq,
    vaultAuth,
  });

  if (!created.ok) {
    return jsonResponse(
      {
        error: created.error,
        ...(created.activeJob ? { activeJob: created.activeJob } : {}),
        serverDrivenExecution: opts?.serverDrivenExecution === true,
      },
      created.status
    );
  }

  if (!created.reused && opts?.onJobCreated) {
    opts.onJobCreated({
      jobId: created.job.id,
      ownerUserId: auth.session.userId,
      vaultAuth,
    });
  }

  return jsonResponse(
    {
      job: created.job,
      reused: created.reused,
      serverDrivenExecution: opts?.serverDrivenExecution === true,
    },
    created.reused ? 200 : 202
  );
}

export async function handleEditorJobGetRequest(
  request: Request,
  env: AiRuntimeEnv,
  jobId: string,
  opts?: { serverDrivenExecution?: boolean }
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const cleanId = sanitizeString(jobId, 80);
  if (!cleanId) return jsonResponse({ error: 'معرّف المهمة غير صالح.' }, 400);

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const job = await getEditorJobForOwner(env, cleanId, auth.session.userId, vaultAuth);
  if (!job) {
    return jsonResponse({ error: 'لم يُعثر على هذه المهمة أو لا تملك صلاحية الوصول إليها.' }, 404);
  }
  return jsonResponse(
    { job, serverDrivenExecution: opts?.serverDrivenExecution === true },
    200
  );
}

export async function handleEditorJobStepRequest(
  request: Request,
  env: AiRuntimeEnv,
  jobId: string,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const cleanId = sanitizeString(jobId, 80);
  if (!cleanId) return jsonResponse({ error: 'معرّف المهمة غير صالح.' }, 400);

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };

  const stepRes = await advanceEditorJobStep({
    env,
    jobId: cleanId,
    ownerUserId: auth.session.userId,
    vaultAuth,
    geminiCaller,
    executionMode: 'step',
  });

  if (!stepRes.job) {
    return jsonResponse({ error: 'لم يُعثر على هذه المهمة أو لا تملك صلاحية الوصول إليها.' }, 404);
  }

  return jsonResponse(
    {
      job: stepRes.job,
      leaseActive: stepRes.leaseActive,
      shouldContinue: stepRes.shouldContinue,
    },
    200
  );
}

export async function handleEditorJobSaveRequest(
  request: Request,
  env: AiRuntimeEnv,
  jobId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const cleanId = sanitizeString(jobId, 80);
  if (!cleanId) return jsonResponse({ error: 'معرّف المهمة غير صالح.' }, 400);

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };

  const job = await saveEditorJobDraftOnly({
    env,
    jobId: cleanId,
    ownerUserId: auth.session.userId,
    vaultAuth,
  });
  if (!job) {
    return jsonResponse({ error: 'لم يُعثر على هذه المهمة أو لا تملك صلاحية الوصول إليها.' }, 404);
  }
  if (!job.result) {
    return jsonResponse({ error: 'لا توجد نتيجة مولّدة جاهزة للحفظ لهذه المهمة.', job }, 400);
  }
  return jsonResponse({ job }, job.status === 'saved' ? 200 : 502);
}

export async function handleEditorJobRetryRequest(
  request: Request,
  env: AiRuntimeEnv,
  jobId: string,
  opts?: {
    serverDrivenExecution?: boolean;
    onJobResumed?: (ctx: { jobId: string; ownerUserId: string; vaultAuth: VaultAuthContext }) => void;
  }
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const cleanId = sanitizeString(jobId, 80);
  if (!cleanId) return jsonResponse({ error: 'معرّف المهمة غير صالح.' }, 400);

  const vaultAuth: VaultAuthContext = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const job = await retryEditorJob({
    env,
    jobId: cleanId,
    ownerUserId: auth.session.userId,
    vaultAuth,
  });
  if (!job) {
    return jsonResponse({ error: 'لم يُعثر على هذه المهمة أو لا تملك صلاحية الوصول إليها.' }, 404);
  }

  if (job.status === 'pending' && opts?.onJobResumed) {
    opts.onJobResumed({
      jobId: job.id,
      ownerUserId: auth.session.userId,
      vaultAuth,
    });
  }

  return jsonResponse(
    { job, serverDrivenExecution: opts?.serverDrivenExecution === true },
    job.status === 'pending' ? 202 : 200
  );
}

export async function handleEditorJobCancelRequest(
  request: Request,
  env: AiRuntimeEnv,
  jobId: string
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const cleanId = sanitizeString(jobId, 80);
  if (!cleanId) return jsonResponse({ error: 'معرّف المهمة غير صالح.' }, 400);

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const job = await cancelEditorJob({
    env,
    jobId: cleanId,
    ownerUserId: auth.session.userId,
    vaultAuth,
  });
  if (!job) {
    return jsonResponse({ error: 'لم يُعثر على هذه المهمة أو لا تملك صلاحية الوصول إليها.' }, 404);
  }
  return jsonResponse({ job }, 200);
}

/* ============================================================================
 * 6. FOUNDER-ONLY TOPIC-MATCHED EDITORIAL MEDIA SEARCH
 *    POST /api/ai/editor/media
 *    Searches live Wikimedia Commons + curated ALMASAHA archive with strict
 *    relevance scoring. Never returns fake images on failure.
 * ============================================================================ */
export async function handleEditorMediaSearchRequest(
  request: Request,
  env: AiRuntimeEnv,
  geminiCaller?: GeminiServerCaller
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

  const rl = checkRateLimit(request, `ai-editor-media:${auth.session.userId}`, 25, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة البحث عن الصور.` },
      429,
      { 'Retry-After': String(rl.retryAfterSec) }
    );
  }

  const body = await readJsonBody(request);
  if (!body) {
    return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);
  }

  const title = sanitizeString(body.title, 260);
  const customQuery = sanitizeString(body.customQuery, 160);
  if (!title && !customQuery) {
    return jsonResponse({ error: 'يرجى تحديد عنوان المقال أو عبارة بحث واضحة للصور.' }, 400);
  }

  const contentSnippet = sanitizeString(body.contentSnippet, 900);
  const categorySlug = sanitizeString(body.categorySlug, 80) || undefined;
  const providedKeywords = sanitizeStringArray(body.keywords, 6, 80);
  const mode: 'inline' | 'cover' = body.mode === 'cover' ? 'cover' : 'inline';
  const excludeUrls = sanitizeStringArray(body.excludeUrls, 30, 500);
  const useAiRefinement = body.useAiRefinement !== false;

  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };

  try {
    const result = await searchEditorialMedia({
      title,
      contentSnippet,
      customQuery: customQuery || undefined,
      categorySlug,
      providedKeywords,
      mode,
      excludeUrls,
      useAiRefinement,
      env,
      vaultAuth,
      geminiCaller,
    });
    return jsonResponse(result, result.ok ? 200 : 200);
  } catch {
    return jsonResponse(
      {
        ok: false,
        mode,
        queriesUsed: [],
        results: [],
        archiveSuggestions: [],
        externalServiceError: 'تعذّر إتمام البحث عن الصور حالياً. يمكنك رفع صورة من جهازك أو إدخال رابط مباشر.',
      },
      200
    );
  }
}

/* ============================================================================
 * 6. FOUNDER-ONLY UNIFIED AI ROUTING PREFERENCES: GET/PATCH /api/ai/routing
 *    Persists default/text/image provider & Cloudflare model prefs in site_settings
 *    (ZERO Supabase schema changes, ZERO secrets exposed).
 * ============================================================================ */
export async function handleAiRoutingRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }
  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const method = request.method.toUpperCase();
  const cfCfg = getCloudflareAiConfig(env);

  if (method === 'GET') {
    const routing = await readAiRoutingPrefs(env);
    return jsonResponse(
      {
        ok: true,
        routing,
        cloudflareStatus: {
          configured: cfCfg.configured,
          missingVars: cfCfg.missingVars,
          warningAr: cfCfg.warningAr,
        },
      },
      200
    );
  }

  if (method === 'PATCH' || method === 'POST') {
    const body = await readJsonBody(request);
    if (!body) return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);

    const patch: Record<string, unknown> = {};
    if (
      body.defaultProvider === 'gemini' ||
      body.defaultProvider === 'cloudflare'
    ) {
      patch.defaultProvider = body.defaultProvider;
    }
    if (
      body.textProvider === 'gemini' ||
      body.textProvider === 'cloudflare' ||
      body.textProvider === 'auto'
    ) {
      patch.textProvider = body.textProvider;
    }
    if (body.imageProvider === 'gemini' || body.imageProvider === 'cloudflare') {
      patch.imageProvider = body.imageProvider;
    }
    if (typeof body.cloudflareTextModel === 'string' && body.cloudflareTextModel.trim()) {
      patch.cloudflareTextModel = body.cloudflareTextModel.trim();
    }
    if (typeof body.autoFallback === 'boolean') {
      patch.autoFallback = body.autoFallback;
    }
    if (body.taskRoutes && typeof body.taskRoutes === 'object' && !Array.isArray(body.taskRoutes)) {
      const incoming = body.taskRoutes as Record<string, unknown>;
      const cleanRoutes: Record<string, { provider: string; model?: string }> = {};
      const textKeys = ['article', 'news', 'poem', 'edit_text', 'proofread', 'ask', 'search', 'text'];
      for (const k of textKeys) {
        const entry = incoming[k] as Record<string, unknown> | undefined;
        if (!entry || typeof entry !== 'object') continue;
        const p = entry.provider;
        if (p === 'auto' || p === 'gemini' || p === 'cloudflare') {
          const m = typeof entry.model === 'string' ? entry.model.trim().slice(0, 120) : '';
          cleanRoutes[k] = m ? { provider: p, model: m } : { provider: p };
        }
      }
      // Strict text-vs-image separation: only image-capable providers on image route.
      const imgEntry = incoming.image as Record<string, unknown> | undefined;
      if (imgEntry && typeof imgEntry === 'object') {
        const p = imgEntry.provider;
        if (p === 'auto' || p === 'gemini' || p === 'cloudflare') {
          const m = typeof imgEntry.model === 'string' ? imgEntry.model.trim().slice(0, 120) : '';
          cleanRoutes.image = m ? { provider: p, model: m } : { provider: p };
        }
      }
      if (Object.keys(cleanRoutes).length > 0) {
        patch.taskRoutes = cleanRoutes;
      }
    }

    const routing = await writeAiRoutingPrefs(env, patch, vaultAuth);
    const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
    return jsonResponse(
      {
        ok: true,
        routing,
        cloudflareStatus: {
          configured: cfCfg.configured,
          missingVars: cfCfg.missingVars,
          warningAr: cfCfg.warningAr,
        },
        config,
      },
      200
    );
  }

  return jsonResponse({ error: 'الطريقة غير مدعومة.' }, 405);
}

/* ============================================================================
 * 7. FOUNDER-ONLY CLOUDFLARE WORKERS AI LIVE TEST: POST /api/ai/cloudflare/test
 * ============================================================================ */
export async function handleCloudflareAiTestRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }
  const rl = checkRateLimit(request, `cf-ai-test:${auth.session.userId}`, 10, 60_000);
  if (!rl.allowed) {
    return jsonResponse(
      { error: `يرجى الانتظار ${rl.retryAfterSec} ثانية قبل إعادة الاختبار.` },
      429
    );
  }
  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const body = await readJsonBody(request);
  const model = typeof body?.model === 'string' && body.model.trim() ? body.model.trim() : undefined;
  const keyId = sanitizeString(body?.keyId, 64);

  let targetEnv: AiRuntimeEnv = env;
  if (keyId) {
    const cred = await resolveCredentialById(env, keyId, vaultAuth).catch(() => null);
    if (!cred || cred.provider !== 'cloudflare') {
      return jsonResponse(
        {
          ok: false,
          configured: false,
          missingVars: ['CLOUDFLARE_API_TOKEN'],
          model: model || '@cf/meta/llama-3.1-8b-instruct-fast',
          latencyMs: 0,
          errorCode: 'invalid_key',
          error: 'تعذّر العثور على حساب Cloudflare المطلوب في الخزنة.',
        },
        200
      );
    }
    targetEnv = {
      ...env,
      CLOUDFLARE_ACCOUNT_ID: cred.cloudflareAccountId || env.CLOUDFLARE_ACCOUNT_ID,
      CLOUDFLARE_API_TOKEN: cred.apiKey,
    };
  }

  let tokenVerifyStatus: string | null = null;
  const verifyToken = (targetEnv.CLOUDFLARE_API_TOKEN || '').trim();
  if (verifyToken) {
    try {
      const vtRes = await fetch('https://api.cloudflare.com/client/v4/user/tokens/verify', {
        headers: { Authorization: `Bearer ${verifyToken}`, Accept: 'application/json' },
      });
      if (vtRes.ok) {
        const vtJson = (await vtRes.json()) as { success?: boolean; result?: { status?: string } };
        tokenVerifyStatus = vtJson?.result?.status || (vtJson?.success ? 'active' : 'unknown');
      } else if (vtRes.status === 401 || vtRes.status === 403) {
        tokenVerifyStatus = 'invalid';
      }
    } catch {
      // Optional enrichment only; proceed to Workers AI ping
    }
  }

  const result = await testCloudflareAiConnection(targetEnv, { model });
  if (keyId) {
    await recordKeyTestResult(
      env,
      keyId,
      result.ok
        ? 'ok'
        : result.errorCode === 'quota_exceeded'
          ? 'quota_exceeded'
          : 'error',
      result.ok ? null : result.error || 'فشل اتصال Cloudflare Workers AI.',
      result.errorCode || null,
      vaultAuth
    ).catch(() => {});
  }
  await recordProviderOutcome(
    env,
    'cf_test',
    {
      ok: result.ok,
      at: new Date().toISOString(),
      provider: 'cloudflare',
      model: result.model,
      latencyMs: result.latencyMs,
      httpStatus: result.httpStatus ?? null,
      errorCode: result.errorCode ?? null,
      error: result.error ?? null,
    },
    vaultAuth
  ).catch(() => {});

  await recordAiOperation(
    env,
    {
      provider: 'cloudflare',
      model: result.model,
      taskType: 'test',
      surface: 'cloudflare_test',
      ok: result.ok,
      latencyMs: result.latencyMs,
      httpStatus: result.httpStatus ?? null,
      errorCode: result.errorCode ?? null,
      error: result.error ?? null,
    },
    vaultAuth
  ).catch(() => {});

  const config = await getPublicAiConfig(env, vaultAuth).catch(() => undefined);
  return jsonResponse({ ...result, tokenVerifyStatus, config }, 200);
}

/* ============================================================================
 * 8. FOUNDER-ONLY AI USAGE, QUOTA, COST MONITOR & ALERTS: /api/ai/monitor
 *    GET    -> full snapshot (?refresh=1 forces live official quota checks)
 *    PATCH  -> update quota alert thresholds & provider toggles
 *    DELETE -> clear internal operation logs
 *    SECURITY:
 *      - Strictly founder-only (verifyFounderRequest).
 *      - Never returns raw keys, tokens, or full Account IDs.
 * ============================================================================ */
export async function handleAiMonitorRequest(
  request: Request,
  env: AiRuntimeEnv
): Promise<Response> {
  const auth = await verifyFounderRequest(request, env);
  if (!auth.ok) {
    return jsonResponse({ error: auth.error }, auth.status);
  }
  const vaultAuth = {
    accessToken: auth.session.token,
    userId: auth.session.userId,
  };
  const method = request.method.toUpperCase();

  try {
    if (method === 'GET') {
      const url = new URL(request.url);
      const refreshOfficial = url.searchParams.get('refresh') === '1';
      const snapshot = await buildAiMonitorSnapshot(env, { refreshOfficial });
      return jsonResponse({ ok: true, snapshot }, 200);
    }

    if (method === 'PATCH' || method === 'POST') {
      const body = await readJsonBody(request);
      if (!body) return jsonResponse({ error: 'صيغة الطلب غير صالحة.' }, 400);

      const patch: {
        enabled?: boolean;
        thresholds?: AiQuotaThreshold[];
        providers?: { gemini?: boolean; cloudflare?: boolean };
      } = {};
      if (typeof body.enabled === 'boolean') {
        patch.enabled = body.enabled;
      }
      if (Array.isArray(body.thresholds)) {
        const valid = Array.from(
          new Set(
            body.thresholds
              .map((v) => Number(v))
              .filter((v): v is AiQuotaThreshold =>
                AI_QUOTA_THRESHOLDS.includes(v as AiQuotaThreshold)
              )
          )
        ).sort((a, b) => a - b);
        patch.thresholds = valid;
      }
      if (body.providers && typeof body.providers === 'object' && !Array.isArray(body.providers)) {
        const p = body.providers as Record<string, unknown>;
        patch.providers = {
          ...(typeof p.gemini === 'boolean' ? { gemini: p.gemini } : {}),
          ...(typeof p.cloudflare === 'boolean' ? { cloudflare: p.cloudflare } : {}),
        };
      }

      await writeAiAlertConfig(env, patch, vaultAuth);
      const snapshot = await buildAiMonitorSnapshot(env, { refreshOfficial: false });
      return jsonResponse({ ok: true, snapshot }, 200);
    }

    if (method === 'DELETE') {
      await clearAiOperationLogs(env, vaultAuth);
      const snapshot = await buildAiMonitorSnapshot(env, { refreshOfficial: false });
      return jsonResponse({ ok: true, snapshot }, 200);
    }

    return jsonResponse({ error: 'الطريقة غير مدعومة.' }, 405);
  } catch (err) {
    const msg = sanitizeProviderErrorText(
      err instanceof Error ? err.message : 'تعذّر تحميل بيانات مراقبة الاستهلاك.'
    );
    return jsonResponse({ error: msg }, 500);
  }
}




