export type AiProviderId = 'gemini' | 'openrouter' | 'cloudflare';

export type AiContentTaskType =
  | 'article'
  | 'study'
  | 'investigation'
  | 'biography'
  | 'dossier'
  | 'dialogue'
  | 'poem'
  | 'topic_ideas'
  | 'edit_text'
  | 'proofread'
  | 'critique'
  | 'revision';

export type AiErrorCode =
  | 'quota_exceeded'
  | 'billing_error'
  | 'invalid_key'
  | 'model_not_found'
  | 'invalid_request'
  | 'payload_too_large'
  | 'timeout'
  | 'rate_limited'
  | 'upstream_error'
  | 'network_error'
  | 'empty_response';

export type AiErrorCategory =
  | 'key'
  | 'model'
  | 'quota'
  | 'billing'
  | 'network'
  | 'timeout'
  | 'format'
  | 'upstream'
  | 'ok';

export interface AiFailoverPolicy {
  autoFailoverEnabled: boolean;
  preferPrimary: boolean;
}

export interface AiDiagnosticEntry {
  id: string;
  at: string;
  surface: 'editor' | 'ask' | 'test';
  taskType?: AiContentTaskType;
  provider: AiProviderId;
  keyLabel: string;
  model: string;
  errorCode?: AiErrorCode | null;
  errorCategory: AiErrorCategory;
  httpStatus?: number | null;
  message: string;
  attemptedFailover: boolean;
  failoverSucceeded?: boolean;
  allFailed?: boolean;
}

export interface AiLastGenerationInfo {
  at: string;
  taskType: AiContentTaskType;
  provider: AiProviderId;
  keyLabel: string;
  model: string;
  failoverUsed: boolean;
  attempts: number;
}

export type AiTaskMode = 'test' | 'ask' | 'editor_short' | 'editor_long';

export interface AiChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiModelOption {
  id: string;
  label: string;
  freeTierNote: string;
  isFree?: boolean;
  recommended?: boolean;
}

export interface AiProviderCatalogEntry {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  description: string;
  envKeyName: string;
  docsUrl: string;
  models: AiModelOption[];
}

export const AI_PROVIDER_CATALOG: AiProviderCatalogEntry[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    description: 'نماذج Google الحديثة عبر Interactions API مع خيارات سريعة مناسبة للغة العربية.',
    envKeyName: 'GEMINI_API_KEY',
    docsUrl: 'https://aistudio.google.com/apikey',
    models: [
      {
        id: 'gemini-helium',
        label: 'Gemini Helium (موصى به)',
        freeTierNote: 'سريع ومتوازن للمهام التحريرية والأسئلة العربية (تخضع الحصة لحدود Google AI Studio).',
        recommended: true,
      },
      {
        id: 'gemini-3.5-flash-lite',
        label: 'Gemini 3.5 Flash Lite',
        freeTierNote: 'خفيف وسريع للاستجابات القصيرة والبحث الموجّه ضمن حدود الحصة المجانية.',
      },
      {
        id: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        freeTierNote: 'خيار متقدم للتحليل الأعمق عند الحاجة (قد تكون حدوده أقل في الخطط المجانية).',
      },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    description: 'بوابة موحدة تتيح نماذج مجانية محدودة (تنتهي عادةً بـ :free أو openrouter/free).',
    envKeyName: 'OPENROUTER_API_KEY',
    docsUrl: 'https://openrouter.ai/keys',
    models: [
      {
        id: 'openrouter/free',
        label: 'OpenRouter Auto-Router (مجاني محدود)',
        freeTierNote: 'مجاني — يختار نموذجاً مجانياً متاحاً تلقائياً عبر OpenRouter (تخضع الحصة لحدود الاستخدام المجاني).',
        isFree: true,
        recommended: true,
      },
      {
        id: 'google/gemma-4-31b-it:free',
        label: 'Google Gemma 4 31B (مجاني محدود)',
        freeTierNote: 'مجاني (0/0) عبر OpenRouter بحدود استخدام يومية ودقيقة (تتغير القائمة حسب السعة).',
        isFree: true,
      },
      {
        id: 'google/gemma-4-26b-a4b-it:free',
        label: 'Google Gemma 4 26B A4B (مجاني محدود)',
        freeTierNote: 'مجاني (0/0) عبر OpenRouter بحدود استخدام يومية ودقيقة.',
        isFree: true,
      },
      {
        id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
        label: 'NVIDIA Nemotron 3 Ultra (مجاني محدود)',
        freeTierNote: 'مجاني (0/0) عبر OpenRouter بحدود استخدام يومية ودقيقة.',
        isFree: true,
      },
      {
        id: 'z-ai/glm-5.3:free',
        label: 'Z.ai GLM 5.3 (مجاني محدود)',
        freeTierNote: 'مجاني (0/0) عبر OpenRouter بحدود استخدام يومية ودقيقة.',
        isFree: true,
      },
      {
        id: 'nvidia/nemotron-3.5-lightning:free',
        label: 'NVIDIA Nemotron 3.5 Lightning (مجاني محدود)',
        freeTierNote: 'مجاني (0/0) عبر OpenRouter بحدود استخدام يومية ودقيقة.',
        isFree: true,
      },
    ],
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    shortLabel: 'Cloudflare AI',
    description: 'نماذج سحابية سريعة للنصوص العربية والتحليل والصور عبر Cloudflare (تُضبط بيانات الاتصال على الخادم فقط).',
    envKeyName: 'CLOUDFLARE_API_TOKEN',
    docsUrl: 'https://developers.cloudflare.com/workers-ai/',
    models: [
      {
        id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
        label: 'Llama 3.3 70B Instruct FP8 (موصى به للعربية)',
        freeTierNote: 'الأقوى للتحرير العربي والمقالات الطويلة والتحليل واستخراج JSON عبر Cloudflare Workers AI.',
        recommended: true,
      },
      {
        id: '@cf/qwen/qwen2.5-72b-instruct',
        label: 'Qwen 2.5 72B Instruct (متعدد اللغات)',
        freeTierNote: 'أداء متميز في اللغة العربية والتلخيص والتدقيق اللغوي والترجمة.',
      },
      {
        id: '@cf/meta/llama-3.1-8b-instruct-fast',
        label: 'Llama 3.1 8B Instruct Fast (سريع)',
        freeTierNote: 'سريع واقتصادي للمهام القصيرة والفحص الاحتياطي السريع.',
      },
      {
        id: '@cf/meta/llama-4-scout-17b-16e-instruct',
        label: 'Llama 4 Scout 17B Instruct',
        freeTierNote: 'نموذج حديث متوازن السرعة والجودة للمهام التحريرية.',
      },
    ],
  },
];

export function getProviderEntry(provider: AiProviderId): AiProviderCatalogEntry | undefined {
  return AI_PROVIDER_CATALOG.find((p) => p.id === provider);
}

export function isValidProvider(value: unknown): value is AiProviderId {
  return value === 'gemini' || value === 'openrouter' || value === 'cloudflare';
}

export function getDefaultModel(provider: AiProviderId): string {
  const entry = getProviderEntry(provider);
  return entry?.models.find((m) => m.recommended)?.id ?? entry?.models[0]?.id ?? 'gemini-helium';
}

export function isAllowedModelForProvider(provider: AiProviderId, modelId: string): boolean {
  const clean = modelId.trim();
  if (!clean || clean.length > 120) return false;
  if (!/^[a-zA-Z0-9._:/-]+$/.test(clean)) return false;
  const entry = getProviderEntry(provider);
  if (!entry) return false;
  // Allow catalog models and well-formed provider model IDs (e.g. gemini-2.5-flash)
  if (entry.models.some((m) => m.id === clean)) return true;
  if (provider === 'gemini') {
    const deprecated = new Set([
      'gemini-1.5-flash',
      'gemini-1.5-pro',
      'gemini-pro',
      'gemini-2.0-flash',
      'gemini-2.0-pro',
      'gemini-2.0-flash-thinking',
    ]);
    return !deprecated.has(clean.toLowerCase()) && clean.startsWith('gemini-');
  }
  if (provider === 'cloudflare') {
    return /^@cf\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(clean);
  }
  return true;
}

export interface StoredAiKeyRecord {
  id: string;
  label: string;
  provider: AiProviderId;
  model: string;
  /** Independent enable/disable state for this provider key (defaults to true for legacy records). */
  enabled?: boolean;
  /** Lower number = higher priority when failing over to backup keys. */
  priority?: number;
  maskedKey: string;
  /** AES-GCM encrypted payload (base64 iv:ciphertext) */
  encryptedKey: string;
  /** Server-only SHA-256 fingerprint for duplicate detection (never returned to clients). */
  keyFingerprint?: string;
  createdAt: string;
  updatedAt: string;
  lastTestedAt: string | null;
  lastSuccessAt?: string | null;
  lastUsedAt?: string | null;
  lastStatus: 'untested' | 'ok' | 'error' | 'quota_exceeded';
  lastErrorCode?: AiErrorCode | null;
  lastError: string | null;
}

export interface AiVaultState {
  version: 1;
  activeKeyId: string | null;
  keys: StoredAiKeyRecord[];
  /** Controls ONLY the public reader assistant «اسأل المساحة». Never affects Smart Editor. */
  askAlmasahaEnabled: boolean;
  /** Display-only flag controlling AI star/badge appearance. Never disables assistants. */
  showAiBadge: boolean;
  failoverPolicy?: AiFailoverPolicy;
  lastGenerationInfo?: AiLastGenerationInfo | null;
  diagnosticLogs?: AiDiagnosticEntry[];
  updatedAt: string;
}

export interface PublicAiStatusResponse {
  askAlmasahaEnabled: boolean;
  showAiBadge: boolean;
  /** True when the authoritative persistent status could not be read (fail-closed signal). */
  statusUnavailable?: boolean;
}

export interface PublicAiKeyMetadata {
  id: string;
  label: string;
  provider: AiProviderId;
  model: string;
  enabled: boolean;
  priority: number;
  maskedKey: string;
  createdAt: string;
  updatedAt: string;
  lastTestedAt: string | null;
  lastSuccessAt: string | null;
  lastUsedAt: string | null;
  lastStatus: 'untested' | 'ok' | 'error' | 'quota_exceeded';
  lastErrorCode?: AiErrorCode | null;
  lastError: string | null;
  isActive: boolean;
}

export interface AiProviderStateSummary {
  provider: AiProviderId;
  label: string;
  keysCount: number;
  enabledCount: number;
  hasActiveKey: boolean;
  activeModel: string | null;
  envConfigured: boolean;
}

export interface EnvFallbackStatus {
  provider: AiProviderId;
  model: string;
  envVar: string;
  configured: boolean;
}

export type AiStorageBackend = 'cloudflare_kv' | 'supabase_vault' | 'server_memory';
export type AiFlagsStorageBackend = 'site_settings' | 'cloudflare_kv' | 'server_memory';

export interface AiConfigResponse {
  storageBackend: AiStorageBackend;
  persistent: boolean;
  flagsStorageBackend: AiFlagsStorageBackend;
  flagsPersistent: boolean;
  anonAskVaultReady: boolean;
  encryptionReady: boolean;
  encryptionSecretConfigured?: boolean;
  activeKeyId: string | null;
  activeSource: 'vault' | 'env' | 'none';
  activeProvider: AiProviderId | null;
  activeModel: string | null;
  askAlmasahaEnabled: boolean;
  showAiBadge: boolean;
  failoverPolicy: AiFailoverPolicy;
  lastGenerationInfo: AiLastGenerationInfo | null;
  diagnosticLogs: AiDiagnosticEntry[];
  keys: PublicAiKeyMetadata[];
  providerStates: AiProviderStateSummary[];
  envFallbacks: EnvFallbackStatus[];
  providers: AiProviderCatalogEntry[];
  warnings: string[];
  cloudflareStatus?: {
    configured: boolean;
    missingVars: string[];
    defaultTextModel: string;
    defaultImageModel: string;
    warningAr: string | null;
  };
  routing?: {
    defaultProvider: 'gemini' | 'openrouter' | 'cloudflare';
    textProvider: 'gemini' | 'openrouter' | 'cloudflare' | 'auto';
    imageProvider: 'gemini' | 'cloudflare';
    cloudflareTextModel: string;
    cloudflareImageModel: '@cf/black-forest-labs/flux-1-schnell';
    autoFallback: boolean;
    taskModels?: {
      article?: string;
      news?: string;
      editor?: string;
      proofread?: string;
      poem?: string;
      ask?: string;
      text?: string;
      image?: string;
    };
    taskRoutes?: {
      article?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      news?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      poem?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      edit_text?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      proofread?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      ask?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      text?: { provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare'; model?: string };
      image?: { provider: 'auto' | 'gemini' | 'cloudflare'; model?: string };
    };
    lastTextOutcome?: {
      ok: boolean;
      at: string;
      provider: AiProviderId;
      model: string;
      latencyMs?: number;
      httpStatus?: number | null;
      errorCode?: AiErrorCode | null;
      error?: string | null;
      fallbackUsed?: boolean;
    } | null;
    lastImageOutcome?: {
      ok: boolean;
      at: string;
      provider: AiProviderId;
      model: string;
      latencyMs?: number;
      httpStatus?: number | null;
      errorCode?: AiErrorCode | null;
      error?: string | null;
      fallbackUsed?: boolean;
    } | null;
    lastCloudflareTest?: {
      ok: boolean;
      at: string;
      provider: AiProviderId;
      model: string;
      latencyMs?: number;
      httpStatus?: number | null;
      errorCode?: AiErrorCode | null;
      error?: string | null;
    } | null;
    lastGeminiTest?: {
      ok: boolean;
      at: string;
      provider: AiProviderId;
      model: string;
      latencyMs?: number;
      httpStatus?: number | null;
      errorCode?: AiErrorCode | null;
      error?: string | null;
    } | null;
    updatedAt: string;
  };
}

export interface AiProviderTestAllItem {
  keyId: string | null;
  source: 'vault' | 'env';
  label: string;
  provider: AiProviderId;
  model: string;
  ok: boolean;
  status: 'ok' | 'error' | 'quota_exceeded';
  errorCode?: AiErrorCode;
  httpStatus?: number;
  suggestedModel?: string | null;
  latencyMs: number;
  error?: string;
}

export interface AiProviderTestAllResponse {
  ok: boolean;
  testedCount: number;
  passedCount: number;
  failedCount: number;
  results: AiProviderTestAllItem[];
  config?: AiConfigResponse;
}

export interface ResolvedActiveCredential {
  source: 'vault' | 'env';
  keyId: string | null;
  label: string;
  provider: AiProviderId;
  model: string;
  apiKey: string;
  cloudflareAccountId?: string;
}

export interface AiKvNamespace {
  get: (key: string) => Promise<string | null>;
  put: (key: string, value: string) => Promise<void>;
  delete: (key: string) => Promise<void>;
}

export interface AiRuntimeEnv {
  VITE_SUPABASE_URL?: string;
  SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  VITE_SITE_URL?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  AI_KEY_ENCRYPTION_SECRET?: string;
  AI_CONFIG_KV?: AiKvNamespace;
}

export interface RetrievedMagazineItem {
  id: string;
  type: 'article' | 'poem' | 'podcast' | 'video' | 'author';
  title: string;
  slug: string;
  url: string;
  excerpt: string;
  bodySnippet: string;
  categoryName: string | null;
  authorName: string | null;
  publishedAt: string | null;
  poetryType?: string | null;
  score: number;
}

export interface AskAlmasahaResponse {
  answer: string;
  hasSufficientContent: boolean;
  magazineFacts: string[];
  aiNote: string | null;
  relatedItems: Array<{
    type: 'article' | 'poem' | 'podcast' | 'video' | 'author';
    title: string;
    url: string;
    description: string;
    categoryName: string | null;
    authorName: string | null;
    publishedAt: string | null;
    poetryType?: string | null;
  }>;
  suggestedItems: Array<{
    title: string;
    url: string;
    type: 'article' | 'poem' | 'podcast' | 'video' | 'author';
    categoryName: string | null;
  }>;
  aiUsed: boolean;
  providerLabel: string | null;
  warning: string | null;
  messageKind?: 'social' | 'knowledge' | 'general' | 'restricted' | 'error';
  answeredFrom?: 'archive' | 'archive_and_general' | 'general' | 'social' | 'restricted';
}

export interface SmartEditorBlock {
  block_type: 'paragraph' | 'heading2' | 'heading3' | 'quote' | 'list' | 'callout' | 'poem_stanza' | 'divider' | 'image';
  text?: string;
  attribution?: string;
  title?: string;
  items?: string[];
  ordered?: boolean;
  url?: string;
  alt?: string;
  caption?: string;
  sourceName?: string;
}

export interface SmartEditorQualityReview {
  topicAligned: boolean;
  noSideTopics: boolean;
  noFabricatedClaims: boolean;
  noRepetition: boolean;
  introConclusionLinked: boolean;
  languageChecked: boolean;
  styleMatched: boolean;
  imagesRelevant: boolean;
  issuesFound: string[];
  fixesApplied: string[];
  summary: string;
}

export interface SmartEditorRevisionMeta {
  scope: 'intro' | 'paragraph' | 'conclusion' | 'delete_paragraph' | 'title' | 'style' | 'full_revision' | 'expand_point' | 'add_info';
  targetParagraphIndex?: number | null;
  preservedBlocksCount: number;
  modifiedBlocksCount: number;
  titlePreserved: boolean;
  note: string;
}

export interface SmartMediaCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  title: string;
  alt: string;
  caption: string;
  source: 'wikimedia' | 'magazine_archive';
  sourceName: string;
  license?: string;
  attribution?: string;
  width?: number;
  height?: number;
  matchScore: number;
  relevanceReason: string;
}

export interface SmartMediaSearchResponse {
  ok: boolean;
  mode: 'inline' | 'cover';
  queriesUsed: string[];
  results: SmartMediaCandidate[];
  archiveSuggestions: SmartMediaCandidate[];
  externalServiceError?: string;
}

export interface SmartEditorSource {
  source_name: string;
  title: string;
  url: string;
}

export interface SmartEditorTopicIdea {
  title: string;
  angle: string;
  suggestedCategorySlug: string;
  suggestedKind: 'article' | 'poem' | 'dialogue' | 'investigation' | 'dossier';
}

export interface SmartEditorGeneratedDraft {
  taskType: AiContentTaskType;
  targetKind: 'article' | 'poem' | 'dialogue' | 'investigation' | 'dossier';
  title: string;
  subtitle: string;
  excerpt: string;
  suggestedCategorySlug: string;
  suggestedCategoryName: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  blocks: SmartEditorBlock[];
  poemBody: string;
  poetryType: string;
  sources: SmartEditorSource[];
  coverSuggestion: string;
  suggestedCoverUrl: string;
  coverCaption: string;
  inlineImageNotes: string[];
  copyrightNotice: string;
  topicIdeas: SmartEditorTopicIdea[];
  editorialNotes?: string[];
  /** Core locked topic sentence preserved across sequential revisions to prevent drift. */
  topicFocus?: string;
  /** Precise visual search queries tied to this exact article title/content. */
  imageSearchKeywords?: string[];
  /** Specific cover visual concept (distinct from inline images). */
  coverVisualConcept?: string;
  /** Internal pre-approval quality review checklist result. */
  qualityReview?: SmartEditorQualityReview;
  /** Deterministic server metadata describing what a revision touched vs preserved. */
  revisionMeta?: SmartEditorRevisionMeta;
  providerLabel: string;
  modelUsed: string;
  failoverUsed?: boolean;
  attemptsCount?: number;
  attemptedProviders?: string[];
}

export interface LiveVerifiedModel {
  id: string;
  label: string;
  available: boolean;
  isFree?: boolean;
  pricingVerified?: boolean;
  pricingNote: string;
  contextLength?: number;
  supportsGeneration?: boolean;
}

export interface AiModelsVerificationResponse {
  ok: boolean;
  provider: AiProviderId;
  checkedModel?: string | null;
  checkedModelValid?: boolean | null;
  suggestedModel?: string | null;
  models: LiveVerifiedModel[];
  error?: string;
  errorCode?: AiErrorCode;
  checkedAt: string;
}

export interface GeminiServerCallParams {
  apiKey: string;
  model: string;
  systemInstruction?: string;
  input: string;
  jsonSchema?: Record<string, unknown>;
  taskMode?: AiTaskMode;
  timeoutMs?: number;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}

export type GeminiServerCaller = (params: GeminiServerCallParams) => Promise<string>;

export type AiEditorJobStatus =
  | 'pending'
  | 'processing'
  | 'switching_provider'
  | 'generated'
  | 'saving'
  | 'saved'
  | 'recoverable_error'
  | 'failed';

export type AiEditorJobStage =
  | 'queued'
  | 'outline'
  | 'draft'
  | 'saving'
  | 'done';

export interface AiEditorJobRequest {
  taskType: AiContentTaskType;
  prompt: string;
  length: 'short' | 'medium' | 'long';
  categorySlug?: string;
  authorId?: string;
  toneNote?: string;
  previousTitle?: string;
  targetArticleId?: string;
  currentDraft?: Partial<SmartEditorGeneratedDraft> | null;
  history?: AiChatMessage[];
  includeArchive?: boolean;
  categories: Array<{ slug: string; name_ar: string }>;
}

export interface AiEditorJobAttempt {
  at: string;
  phase: 'outline' | 'draft' | 'save';
  provider?: AiProviderId;
  keyLabel?: string;
  model?: string;
  ok: boolean;
  errorCode?: AiErrorCode | null;
  httpStatus?: number | null;
  durationMs: number;
  message: string;
}

export interface AiEditorJobOutline {
  targetKind: SmartEditorGeneratedDraft['targetKind'];
  title: string;
  subtitle: string;
  excerpt: string;
  suggestedCategorySlug: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  sections: Array<{ heading: string; keyPoints: string[] }>;
  sources: SmartEditorSource[];
  coverSuggestion: string;
  provider: AiProviderId;
  model: string;
}

export interface AiEditorSavedDraftMeta {
  id: string;
  slug?: string;
  title: string;
  kind: SmartEditorGeneratedDraft['targetKind'];
  status: 'draft';
  is_visible: false;
  savedAt: string;
  verifiedByReadback: boolean;
  updatedExisting?: boolean;
  blocksCount?: number;
}

export interface AiEditorJobRecord {
  id: string;
  ownerUserId: string;
  idempotencyKey: string;
  status: AiEditorJobStatus;
  stage: AiEditorJobStage;
  statusMessage: string;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  cancelled: boolean;
  request: AiEditorJobRequest;
  /** True when the task uses chunked two-phase generation (outline -> full blocks). */
  useChunkedGeneration: boolean;
  /** Index into the ordered enabled provider chain. */
  providerIndex: number;
  /** Total providers available when job started. */
  providerCount: number;
  /** Active provider/model metadata (NO raw keys/secrets). */
  currentProvider: AiProviderId | null;
  currentKeyLabel: string | null;
  currentModel: string | null;
  /** Provider/model that produced the final generated draft. */
  winningProvider: AiProviderId | null;
  winningKeyLabel: string | null;
  winningModel: string | null;
  failoverUsed: boolean;
  failoverCount: number;
  /** Saved outline checkpoint for long chunked tasks so switching providers keeps the exact structure. */
  outline: AiEditorJobOutline | null;
  /** Generated structured draft persisted BEFORE saving to public.articles (never lost on save failure). */
  result: SmartEditorGeneratedDraft | null;
  /** Verified draft record in public.articles (status='draft', is_visible=false). */
  savedDraft: AiEditorSavedDraftMeta | null;
  /** Exact lease timestamp preventing concurrent duplicate execution of the same job. */
  leaseUntil: number;
  /** Bounded retry counts. */
  saveAttempts: number;
  lastError: string | null;
  lastErrorCode: AiErrorCode | null;
  recoverableReason: 'save_failed' | 'generation_retryable' | null;
  attempts: AiEditorJobAttempt[];
  lastPersisted?: boolean;
  storageWarning?: string | null;
}

export interface AiEditorJobStats {
  totalJobs: number;
  succeededCount: number;
  failedCount: number;
  activeCount: number;
  savedDraftsCount: number;
  unsavedGeneratedCount: number;
  failoverEventsCount: number;
}

export interface AiEditorJobsListResponse {
  jobs: AiEditorJobRecord[];
  activeJob: AiEditorJobRecord | null;
  stats: AiEditorJobStats;
  storageBackend: AiStorageBackend;
  persistent: boolean;
  serverDrivenExecution: boolean;
  storageWarning?: string | null;
}

