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
  cloudflareStatus?: {
    configured: boolean;
    missingVars: string[];
    defaultTextModel: string;
    defaultImageModel: string;
    warningAr: string | null;
  };
  routing?: AiRoutingPrefs;
}

export interface AiRoutingOutcome {
  ok: boolean;
  at: string;
  provider: AiProviderId;
  model: string;
  latencyMs?: number;
  httpStatus?: number | null;
  errorCode?: AiErrorCode | null;
  error?: string | null;
  fallbackUsed?: boolean;
}

export interface AiTaskRoutingTarget {
  provider: 'auto' | 'gemini' | 'openrouter' | 'cloudflare';
  model?: string;
}

export interface AiRoutingPrefs {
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
    article?: AiTaskRoutingTarget;
    news?: AiTaskRoutingTarget;
    poem?: AiTaskRoutingTarget;
    edit_text?: AiTaskRoutingTarget;
    proofread?: AiTaskRoutingTarget;
    ask?: AiTaskRoutingTarget;
    text?: AiTaskRoutingTarget;
    image?: { provider: 'auto' | 'gemini' | 'cloudflare'; model?: string };
  };
  lastTextOutcome?: AiRoutingOutcome | null;
  lastImageOutcome?: AiRoutingOutcome | null;
  lastCloudflareTest?: AiRoutingOutcome | null;
  lastGeminiTest?: AiRoutingOutcome | null;
  updatedAt: string;
}

export type AiOperationTaskKind =
  | 'article'
  | 'news'
  | 'poem'
  | 'edit_text'
  | 'proofread'
  | 'rewrite'
  | 'summarize'
  | 'image_generate'
  | 'cover_generate'
  | 'ask'
  | 'media_query'
  | 'test'
  | 'other';

export type AiQuotaThreshold = 50 | 70 | 85 | 95 | 100;

export interface AiOperationLogEntry {
  id: string;
  at: string;
  dateKeyBaghdad: string;
  provider: AiProviderId;
  model: string;
  taskType: AiOperationTaskKind;
  surface: string;
  ok: boolean;
  latencyMs: number | null;
  requestCount: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  neurons: number | null;
  costUsd: number | null;
  fallbackUsed: boolean;
  httpStatus: number | null;
  errorCode: AiErrorCode | null;
  errorSummary: string | null;
}

export interface AiProviderCounterBucket {
  requests: number;
  successCount: number;
  errorCount: number;
  fallbackCount: number;
  reportedInputTokens: number;
  reportedOutputTokens: number;
  reportedTotalTokens: number;
  reportedNeurons: number;
  reportedCostUsd: number;
  tokensReportedRequests: number;
  neuronsReportedRequests: number;
  costReportedRequests: number;
  lastAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorSummary: string | null;
}

export interface AiOfficialOpenRouterQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string | null;
  keyLabel?: string | null;
  usageUsd?: number | null;
  usageDailyUsd?: number | null;
  usageWeeklyUsd?: number | null;
  usageMonthlyUsd?: number | null;
  limitUsd?: number | null;
  limitRemainingUsd?: number | null;
  limitReset?: string | null;
  percentUsed?: number | null;
  disabled?: boolean | null;
  expiresAt?: string | null;
  accountTotalCreditsUsd?: number | null;
  accountTotalUsageUsd?: number | null;
  accountRemainingUsd?: number | null;
  billingWarningAr: string;
}

export interface AiOfficialCloudflareQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string | null;
  neuronsUsed?: number | null;
  neuronsLimit: number;
  neuronsRemaining?: number | null;
  percentUsed?: number | null;
  requests?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  byModel?: Array<{
    modelId: string;
    requests: number;
    neurons: number;
    inputTokens: number;
    outputTokens: number;
  }>;
  resetUtcIso: string;
  resetBaghdadLabel: string;
  resetCountdownLabel: string;
  minutesUntilReset: number;
  propagationNoteAr: string;
}

export interface AiOfficialGeminiQuota {
  available: boolean;
  source: 'official';
  checkedAt: string;
  reasonAr: string;
  modelsReachable?: boolean | null;
  availableModelsCount?: number | null;
  lastRateLimitAt?: string | null;
}

export interface AiUsageAlertConfig {
  enabled: boolean;
  thresholds: AiQuotaThreshold[];
  providers: {
    gemini: boolean;
    openrouter: boolean;
    cloudflare: boolean;
  };
  updatedAt: string;
}

export interface AiActiveAlert {
  id: string;
  provider: AiProviderId;
  providerLabel: string;
  threshold: AiQuotaThreshold;
  percentUsed: number;
  severity: 'info' | 'warning' | 'critical';
  source: 'official';
  messageAr: string;
  checkedAt: string;
}

export interface AiMonitorSnapshot {
  generatedAt: string;
  baghdadTodayKey: string;
  baghdadNowLabel: string;
  storageBackend: 'site_settings' | 'cloudflare_kv' | 'server_memory';
  persistent: boolean;
  internalTotals: {
    allRequests: number;
    todayRequests: number;
    successCount: number;
    errorCount: number;
    fallbackCount: number;
    reportedCostUsd: number;
    costReportedRequests: number;
    reportedNeurons: number;
    neuronsReportedRequests: number;
    reportedTokens: number;
    tokensReportedRequests: number;
  };
  internalByProvider: Record<AiProviderId, AiProviderCounterBucket>;
  todayByProvider: Record<AiProviderId, { requests: number; errors: number; tokens: number; neurons: number; costUsd: number }>;
  dailyHistory: Array<{
    dateKey: string;
    gemini: number;
    openrouter: number;
    cloudflare: number;
    total: number;
    errors: number;
  }>;
  byModel: Array<{
    provider: AiProviderId;
    model: string;
    requests: number;
    errors: number;
    reportedTokens: number;
    reportedNeurons: number;
    reportedCostUsd: number;
    lastAt: string;
  }>;
  byTask: Array<{
    taskType: AiOperationTaskKind;
    requests: number;
    errors: number;
    lastAt: string;
  }>;
  official: {
    gemini: AiOfficialGeminiQuota;
    openrouter: AiOfficialOpenRouterQuota;
    cloudflare: AiOfficialCloudflareQuota;
  };
  resetInfo: {
    cloudflare: {
      resetUtcIso: string;
      resetBaghdadLabel: string;
      resetCountdownLabel: string;
      minutesUntilReset: number;
    };
  };
  alertsConfig: AiUsageAlertConfig;
  activeAlerts: AiActiveAlert[];
  logs: AiOperationLogEntry[];
  optimizationNotes: string[];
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
    | 'divider'
    | 'image';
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
  scope:
    | 'intro'
    | 'paragraph'
    | 'conclusion'
    | 'delete_paragraph'
    | 'title'
    | 'style'
    | 'full_revision'
    | 'expand_point'
    | 'add_info';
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
  topicFocus?: string;
  imageSearchKeywords?: string[];
  coverVisualConcept?: string;
  qualityReview?: SmartEditorQualityReview;
  revisionMeta?: SmartEditorRevisionMeta;
  providerLabel: string;
  modelUsed: string;
  failoverUsed?: boolean;
  attemptsCount?: number;
  attemptedProviders?: string[];
}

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
  useChunkedGeneration: boolean;
  providerIndex: number;
  providerCount: number;
  currentProvider: AiProviderId | null;
  currentKeyLabel: string | null;
  currentModel: string | null;
  winningProvider: AiProviderId | null;
  winningKeyLabel: string | null;
  winningModel: string | null;
  failoverUsed: boolean;
  failoverCount: number;
  outline: AiEditorJobOutline | null;
  result: SmartEditorGeneratedDraft | null;
  savedDraft: AiEditorSavedDraftMeta | null;
  leaseUntil: number;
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
  {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    shortLabel: 'Cloudflare AI',
    description: 'نماذج سحابية سريعة للنصوص العربية والتحليل والصور عبر Cloudflare (بيانات الاتصال على الخادم فقط).',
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
