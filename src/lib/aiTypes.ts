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

export interface PublicAiStatusResponse {
  askAlmasahaEnabled: boolean;
  showAiBadge: boolean;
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

export interface AiKeyTestResponse {
  ok: boolean;
  status: 'ok' | 'error' | 'quota_exceeded' | 'missing_key';
  errorCode?: AiErrorCode;
  httpStatus?: number;
  suggestedModel?: string | null;
  latencyMs?: number;
  sample?: string;
  provider?: AiProviderId;
  model?: string;
  error?: string;
  config?: AiConfigResponse;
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

export interface AskAlmasahaItem {
  type: 'article' | 'poem' | 'podcast' | 'video' | 'author';
  title: string;
  url: string;
  description: string;
  categoryName: string | null;
  authorName: string | null;
  publishedAt: string | null;
  poetryType?: string | null;
}

export interface AskAlmasahaSuggestedItem {
  title: string;
  url: string;
  type: 'article' | 'poem' | 'podcast' | 'video' | 'author';
  categoryName: string | null;
}

export interface AskAlmasahaResponse {
  answer: string;
  hasSufficientContent: boolean;
  magazineFacts: string[];
  aiNote: string | null;
  relatedItems: AskAlmasahaItem[];
  suggestedItems: AskAlmasahaSuggestedItem[];
  aiUsed: boolean;
  providerLabel: string | null;
  warning: string | null;
  messageKind?: 'social' | 'knowledge' | 'general' | 'restricted' | 'error';
  answeredFrom?: 'archive' | 'archive_and_general' | 'general' | 'social' | 'restricted';
}

export interface SmartEditorBlock {
  block_type:
    | 'paragraph'
    | 'heading2'
    | 'heading3'
    | 'quote'
    | 'list'
    | 'callout'
    | 'poem_stanza'
    | 'divider';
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

export const AI_TASK_TYPE_OPTIONS: Array<{
  id: AiContentTaskType;
  label: string;
  description: string;
}> = [
  { id: 'article', label: 'مقال', description: 'مقال ثقافي أو فكري أو أدبي متوازن.' },
  { id: 'study', label: 'دراسة', description: 'دراسة معمّقة بمحاور ومراجع موثوقة.' },
  { id: 'investigation', label: 'تحقيق ثقافي', description: 'معالجة صحفية ثقافية استقصائية.' },
  { id: 'biography', label: 'سيرة أدبية', description: 'بورتريه أدبي وفكري لشخصية مؤثرة.' },
  { id: 'dossier', label: 'ملف خاص', description: 'ملف شامل متعدد الزوايا والأقسام.' },
  { id: 'dialogue', label: 'حوار تحريري', description: 'أسئلة وأجوبة تحريرية أو محاور حوارية.' },
  { id: 'poem', label: 'قصيدة أصلية', description: 'نص شعري أصلي جديد بالكامل.' },
  { id: 'edit_text', label: 'تحرير وإعادة صياغة', description: 'تحسين اللغة والأسلوب وبناء النص المرفق.' },
  { id: 'proofread', label: 'مراجعة نحوية وإملائية', description: 'تصحيح النحو والإملاء وعلامات الترقيم مع ملاحظات.' },
  { id: 'critique', label: 'تحليل ونقد نص', description: 'كشف التناقضات والثغرات وتقييم الحجج.' },
  { id: 'topic_ideas', label: 'اقتراح موضوعات', description: 'قائمة أفكار وزوايا جديدة للنشر.' },
];

export const AI_EDITORIAL_COVER_PRESETS: Array<{ url: string; label: string }> = [
  { url: '/editorial-covers/cover-01-philosophy.jpg', label: 'الفلسفة والفكر' },
  { url: '/editorial-covers/cover-02-literature.jpg', label: 'الأدب والغرف' },
  { url: '/editorial-covers/cover-03-poetry.svg', label: 'الشعر الفصيح' },
  { url: '/editorial-covers/cover-04-iraqi-poetry.svg', label: 'الشعر الشعبي العراقي' },
  { url: '/editorial-covers/cover-05-literary-criticism.svg', label: 'النقد الأدبي' },
  { url: '/editorial-covers/cover-07-society.jpg', label: 'المجتمع' },
  { url: '/editorial-covers/cover-09-history.jpg', label: 'التاريخ والذاكرة' },
  { url: '/editorial-covers/cover-10-culture-arts.jpg', label: 'الثقافة والفنون' },
  { url: '/editorial-covers/cover-14-special-dossiers.svg', label: 'الملفات الخاصة' },
  { url: '/editorial-covers/cover-15-contemporary-issues.jpg', label: 'قضايا معاصرة' },
  { url: '/editorial-covers/cover-16-studies-research.svg', label: 'الدراسات والبحوث' },
  { url: '/editorial-covers/cover-33-iraqi-memory.jpg', label: 'الذاكرة العراقية' },
];

/**
 * Fallback catalog used in the founder settings form when server status is loading or unreachable.
 * Strictly includes ONLY Google Gemini and OpenRouter.
 */
export const DEFAULT_AI_PROVIDER_CATALOG: AiProviderCatalogEntry[] = [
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
