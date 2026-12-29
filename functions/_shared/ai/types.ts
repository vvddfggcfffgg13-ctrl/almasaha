export type AiProviderId = 'gemini' | 'openrouter';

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
];

export function getProviderEntry(provider: AiProviderId): AiProviderCatalogEntry | undefined {
  return AI_PROVIDER_CATALOG.find((p) => p.id === provider);
}

export function isValidProvider(value: unknown): value is AiProviderId {
  return value === 'gemini' || value === 'openrouter';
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
  block_type: 'paragraph' | 'heading2' | 'heading3' | 'quote' | 'list' | 'callout' | 'poem_stanza' | 'divider';
  text?: string;
  attribution?: string;
  title?: string;
  items?: string[];
  ordered?: boolean;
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
