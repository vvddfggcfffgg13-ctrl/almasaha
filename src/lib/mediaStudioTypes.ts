/**
 * Shared types for ALMASAHA's Founder-exclusive Global Image Engine,
 * AI Image Generation Studio, Non-Destructive Image Editor,
 * Media & Rights Library, and AI Editorial Production Studio.
 *
 * NOTE: Pexels and Unsplash are intentionally excluded per editorial policy.
 */

export type GlobalImageProviderId =
  | 'wikimedia'
  | 'wikipedia_ar'
  | 'wikipedia_en'
  | 'openverse'
  | 'cleveland'
  | 'vam'
  | 'wellcome'
  | 'artic'
  | 'smithsonian'
  | 'europeana'
  | 'nasa'
  | 'internet_archive'
  | 'inaturalist'
  | 'flickr_public'
  | 'rijksmuseum'
  | 'loc'
  | 'met'
  | 'dpla'
  | 'flickr'
  | 'google_cse'
  | 'bing'
  | 'pinterest';

export type MediaOrientationFilter = 'all' | 'landscape' | 'portrait' | 'square' | 'wide_news';
export type MediaStyleFilter = 'all' | 'photographic' | 'documentary' | 'artistic';
export type MediaImageTypeFilter =
  | 'all'
  | 'photo'
  | 'historical'
  | 'artwork'
  | 'documentary'
  | 'nature'
  | 'satellite'
  | 'editorial';
export type MediaQualityFilter = 'relevance' | 'highest_quality' | 'highest_resolution';
export type MediaLicenseFilter =
  | 'all'
  | 'public_domain'
  | 'cc0'
  | 'cc_free'
  | 'attribution_required'
  | 'check_rights'
  | 'unknown';

export type MediaEditorialVerificationStatus =
  | 'open_verified'
  | 'attribution_required'
  | 'needs_rights_review'
  | 'unknown';

export type MediaProviderStatusKind =
  | 'connected'
  | 'key_required'
  | 'external_handoff'
  | 'rate_limited'
  | 'unreachable';

export type MediaRightsCategory =
  | 'external_licensed'
  | 'ai_generated'
  | 'user_uploaded'
  | 'reusable_open'
  | 'rights_unclear';

export interface GlobalImageProviderStatus {
  id: GlobalImageProviderId;
  label: string;
  description: string;
  category: 'open_no_key' | 'api_key_optional' | 'external_handoff';
  configured: boolean;
  requiresEnvKeys: string[];
  defaultEnabled: boolean;
  count?: number;
  latencyMs?: number;
  httpStatus?: number;
  lastTestedAt?: string;
  statusKind?: MediaProviderStatusKind;
  externalSearchUrl?: string;
  rightsNote?: string;
  error?: string;
}

export interface GlobalImageCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  originalPageUrl?: string;
  title: string;
  alt: string;
  caption: string;
  provider: GlobalImageProviderId;
  sourceName: string;
  photographer?: string;
  license: string;
  licenseUrl?: string;
  licenseCode:
    | 'public_domain'
    | 'cc_by'
    | 'cc_by_sa'
    | 'cc_by_nc'
    | 'cc0'
    | 'open_access'
    | 'check_rights'
    | 'unknown';
  attributionText: string;
  rightsCategory: MediaRightsCategory;
  editorialVerificationStatus?: MediaEditorialVerificationStatus;
  imageType?: Exclude<MediaImageTypeFilter, 'all'>;
  queryMatched?: string;
  width?: number;
  height?: number;
  fileSizeBytes?: number;
  isHighRes: boolean; // >= 1600px on longest side (true original, never upscaled)
  orientation: 'landscape' | 'portrait' | 'square' | 'unknown';
  styleHint: 'photographic' | 'documentary' | 'artistic';
  matchScore: number;
  qualityScore: number;
  relevanceReason: string;
  identityStatus?: 'verified' | 'likely' | 'uncertain' | 'rejected';
  identityConfidence?: number;
  entityMatchReason?: string;
  matchedCategory?: string;
  rankScore?: number;
  sourceReliabilityScore?: number;
  fetchedAt: string;
}

export type ResolvedEntityKind =
  | 'person'
  | 'place'
  | 'monument'
  | 'event'
  | 'historical_topic'
  | 'work'
  | 'theme';

export interface ResolvedSearchEntity {
  originalQuery: string;
  entityKind: ResolvedEntityKind;
  entityKindLabelAr: string;
  canonicalAr: string;
  canonicalEn: string;
  canonicalFr?: string;
  arabicAliases: string[];
  englishAliases: string[];
  otherAliases: string[];
  historicalPeriod?: string;
  contextAr: string;
  disambiguationNoteAr?: string;
  keywords: string[];
  excludeTerms: string[];
  commonsCategories: string[];
  wikiArTitle?: string;
  wikiEnTitle?: string;
  wikiFrTitle?: string;
  wikidataId?: string;
  searchQueriesAr: string[];
  searchQueriesEn: string[];
  searchQueriesFr: string[];
  anchorTokenGroups: string[][];
  isHistorical: boolean;
  isIraqiOrArab: boolean;
  resolutionSource: 'curated' | 'wikidata' | 'curated+wikidata' | 'fallback';
  resolutionConfidence: 'high' | 'medium' | 'low';
}

export interface PinterestSearchLink {
  id: string;
  label: string;
  query: string;
  url: string;
}

export interface PinterestSearchHandoff {
  mode: 'official_api_and_handoff' | 'external_handoff_only';
  apiMode?: 'authorized_pins_only' | 'standard_search' | 'unconfigured' | 'restricted';
  configured: boolean;
  apiStatusNote: string;
  rightsWarning: string;
  directSearchUrl: string;
  links: PinterestSearchLink[];
}

export interface ContentVisualAnalysis {
  primaryTopic: string;
  subTopics: string[];
  entities: string[];
  places: string[];
  contentType: 'news' | 'article' | 'study' | 'investigation' | 'poem' | 'history' | 'science';
  visualStyle: string;
  searchQueries: string[];
  bilingualQueries?: {
    ar: string[];
    en: string[];
    fr?: string[];
  };
  resolvedEntity?: ResolvedSearchEntity;
}

export interface GlobalImageSearchRequest {
  query?: string;
  title?: string;
  content?: string;
  keywords?: string[];
  contentType?: ContentVisualAnalysis['contentType'];
  mode?: 'cover' | 'inline' | 'news';
  orientation?: MediaOrientationFilter;
  style?: MediaStyleFilter;
  imageType?: MediaImageTypeFilter;
  sortBy?: MediaQualityFilter;
  license?: MediaLicenseFilter;
  providers?: GlobalImageProviderId[];
  excludeProviders?: GlobalImageProviderId[];
  minWidth?: number;
  excludeUrls?: string[];
  overrideEntityName?: string;
  overrideQueries?: string[];
  includeLowConfidence?: boolean;
  page?: number;
  limit?: number;
}

export interface GlobalImageSearchResponse {
  ok: boolean;
  analysis: ContentVisualAnalysis;
  resolvedEntity?: ResolvedSearchEntity;
  queriesUsed: string[];
  bilingualQueries?: {
    ar: string[];
    en: string[];
    fr?: string[];
  };
  results: GlobalImageCandidate[];
  lowConfidenceResults?: GlobalImageCandidate[];
  excludedIrrelevantCount?: number;
  totalBeforeDedup: number;
  dedupRemoved: number;
  hasMore: boolean;
  page: number;
  providers: GlobalImageProviderStatus[];
  pinterestHandoff?: PinterestSearchHandoff;
  warnings: string[];
}

export interface GlobalImageProviderTestResponse {
  ok: boolean;
  testedAt: string;
  sampleQueryEn: string;
  sampleQueryAr: string;
  summary: {
    total: number;
    connected: number;
    keyRequired: number;
    externalHandoff: number;
    rateLimited: number;
    unreachable: number;
  };
  providers: GlobalImageProviderStatus[];
}

/* -------------------------------------------------------------------------- */
/* AI Image Generation Studio (Clean images only — zero text/cards/logos)     */
/* -------------------------------------------------------------------------- */

export type AiImageModelId =
  | '@cf/black-forest-labs/flux-1-schnell'
  | 'gemini-3.1-flash-lite-image'
  | 'gemini-nano-banana-3';

export type AiImageType =
  | 'photorealistic'
  | 'journalistic_editorial'
  | 'documentary'
  | 'cultural'
  | 'historical_art'
  | 'architectural'
  | 'nature'
  | 'philosophical'
  | 'symbolic'
  | 'scientific_illustration'
  | 'literary_poetic'
  | 'abstract';

export type AiImageAspectRatio = '16:9' | '4:3' | '3:2' | '1:1' | '3:4' | '9:16';

export interface AiImageGenerationRequest {
  prompt: string;
  mode: 'freeform' | 'from_content' | 'edit';
  contentContext?: {
    title?: string;
    body?: string;
    contentType?: ContentVisualAnalysis['contentType'];
  };
  sourceImageDataUrl?: string; // for edit / refine mode
  model?: AiImageModelId;
  imageType?: AiImageType;
  artStyle?: string;
  cameraAngle?: string;
  lighting?: string;
  colorPalette?: string;
  mood?: string;
  background?: string;
  aspectRatio?: AiImageAspectRatio;
  realismLevel?: 'high' | 'balanced' | 'stylized';
  imageSize?: '1K' | '2K' | '4K';
  steps?: number; // Cloudflare FLUX.1 Schnell 1..8
  seed?: number;
  count?: number; // 1..4
  allowHumans?: boolean; // default false: forbid humans/faces/bodies unless explicitly requested
}

export interface AiGeneratedImageResult {
  id: string;
  dataUrl: string;
  mimeType: string;
  model: AiImageModelId;
  promptUsed: string;
  aspectRatio: AiImageAspectRatio;
  imageType: AiImageType;
  createdAt: string;
  rightsCategory: 'ai_generated';
  disclosureLabel: string;
}

export interface AiImageGenerationResponse {
  ok: boolean;
  images: AiGeneratedImageResult[];
  promptUsed: string;
  modelUsed: AiImageModelId;
  providerUsed?: 'cloudflare' | 'gemini';
  fallbackUsed?: boolean;
  error?: string;
  missingKey?: boolean;
  requiresPaidKey?: boolean;
}

export interface AiImageConfigStatus {
  configured: boolean;
  source: 'env_cloudflare' | 'env_gemini' | 'env_news' | 'vault' | 'none';
  defaultModel: AiImageModelId;
  activeProvider?: 'cloudflare' | 'gemini' | 'none';
  cloudflareConfigured?: boolean;
  geminiConfigured?: boolean;
  supportedModels: Array<{
    id: AiImageModelId;
    label: string;
    description: string;
    provider?: 'cloudflare' | 'gemini';
    paidKeyRequired: boolean;
    supportsSizes: string[];
  }>;
  envVarName: string;
  note: string;
}

/* -------------------------------------------------------------------------- */
/* Non-Destructive Image Editor & Founder Media Library                       */
/* -------------------------------------------------------------------------- */

export interface ImageAdjustments {
  brightness: number; // 50..150 (100 default)
  contrast: number; // 50..150 (100 default)
  saturation: number; // 0..200 (100 default)
  hueRotate: number; // -180..180 (0 default)
  warmth: number; // -50..50 (0 default)
  shadows: number; // -50..50 (0 default)
  highlights: number; // -50..50 (0 default)
  blur: number; // 0..10 (0 default)
  opacity: number; // 20..100 (100 default)
  rotate: number; // 0 | 90 | 180 | 270 or -180..180
  flipX: boolean;
  flipY: boolean;
  zoom: number; // 1..3
  panX: number; // -1..1
  panY: number; // -1..1
  overlayColor: string;
  overlayOpacity: number; // 0..0.7
  gradientEnabled: boolean;
  gradientColorEnd: string;
}

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  hueRotate: 0,
  warmth: 0,
  shadows: 0,
  highlights: 0,
  blur: 0,
  opacity: 100,
  rotate: 0,
  flipX: false,
  flipY: false,
  zoom: 1,
  panX: 0,
  panY: 0,
  overlayColor: '#000000',
  overlayOpacity: 0,
  gradientEnabled: false,
  gradientColorEnd: '#1b2332',
};

export interface MediaAssetVersion {
  id: string;
  label: string;
  url: string;
  createdAt: string;
  width?: number;
  height?: number;
  adjustments?: ImageAdjustments;
  isOriginal: boolean;
  isApproved: boolean;
}

export interface FounderMediaLibraryItem {
  id: string;
  title: string;
  description: string;
  originalUrl: string;
  currentUrl: string;
  thumbUrl: string;
  rightsCategory: MediaRightsCategory;
  sourceType: 'external_search' | 'ai_generated' | 'user_uploaded' | 'edited_copy';
  provider?: string;
  sourceName: string;
  sourcePageUrl?: string;
  photographer?: string;
  license: string;
  attributionText: string;
  promptUsed?: string;
  modelUsed?: string;
  width?: number;
  height?: number;
  approvalStatus: 'draft' | 'approved' | 'archived';
  linkedContentId?: string;
  linkedContentType?: 'article' | 'poem' | 'news' | 'batch_item' | 'poet' | 'figure';
  linkedContentTitle?: string;
  contentHash?: string; // SHA-256 hex digest for deduplication
  storagePath?: string; // Verified Supabase Storage object path when truly imported
  importStatus?: 'reference_only' | 'needs_rights_review' | 'licensed_reusable' | 'imported_verified' | 'import_failed';
  importError?: string;
  versions: MediaAssetVersion[];
  createdAt: string;
  updatedAt: string;
}

export type MediaFiveStateStatus =
  | 'reference_only'
  | 'needs_rights_review'
  | 'licensed_reusable'
  | 'imported_verified'
  | 'import_failed';

export const MEDIA_FIVE_STATE_META: Record<
  MediaFiveStateStatus,
  { label: string; toneClass: string }
> = {
  reference_only: {
    label: 'صورة مرجعية فقط',
    toneClass: 'bg-slate-500/15 text-slate-800 dark:text-slate-200 border border-slate-500/25',
  },
  needs_rights_review: {
    label: 'تحتاج مراجعة حقوق',
    toneClass: 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/30',
  },
  licensed_reusable: {
    label: 'قابلة للاستخدام وفق ترخيص موثق',
    toneClass: 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border border-sky-500/30',
  },
  imported_verified: {
    label: 'تم استيراد الملف بنجاح',
    toneClass: 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border border-emerald-500/30',
  },
  import_failed: {
    label: 'فشل الاستيراد مع توضيح السبب',
    toneClass: 'bg-rose-500/15 text-rose-900 dark:text-rose-200 border border-rose-500/30',
  },
};

export function resolveCandidateFiveState(candidate: {
  provider: GlobalImageProviderId;
  rightsCategory: MediaRightsCategory;
  editorialVerificationStatus?: MediaEditorialVerificationStatus;
}): MediaFiveStateStatus {
  if (candidate.provider === 'pinterest') return 'reference_only';
  if (
    candidate.rightsCategory === 'reusable_open' ||
    candidate.rightsCategory === 'external_licensed' ||
    candidate.editorialVerificationStatus === 'open_verified' ||
    candidate.editorialVerificationStatus === 'attribution_required'
  ) {
    return 'licensed_reusable';
  }
  return 'needs_rights_review';
}

export function resolveLibraryItemFiveState(item: FounderMediaLibraryItem): MediaFiveStateStatus {
  if (item.importStatus) return item.importStatus;
  if (item.storagePath || item.currentUrl.includes('/storage/v1/object/public/article-images/')) {
    return 'imported_verified';
  }
  if (item.provider === 'pinterest') return 'reference_only';
  if (item.rightsCategory === 'reusable_open' || item.rightsCategory === 'external_licensed' || item.rightsCategory === 'user_uploaded') {
    return 'licensed_reusable';
  }
  return 'needs_rights_review';
}

export type MediaRightsFiveState =
  | 'licensed'
  | 'public_domain'
  | 'direct_permission'
  | 'unverified'
  | 'prohibited';

export const MEDIA_RIGHTS_FIVE_STATE_META: Record<
  MediaRightsFiveState,
  { label: string; toneClass: string; allowPublish: boolean }
> = {
  licensed: {
    label: 'مرخصة',
    toneClass: 'bg-sky-500/15 text-sky-900 dark:text-sky-200 border border-sky-500/30',
    allowPublish: true,
  },
  public_domain: {
    label: 'ملكية عامة',
    toneClass: 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200 border border-emerald-500/30',
    allowPublish: true,
  },
  direct_permission: {
    label: 'إذن مباشر',
    toneClass: 'bg-indigo-500/15 text-indigo-900 dark:text-indigo-200 border border-indigo-500/30',
    allowPublish: true,
  },
  unverified: {
    label: 'غير متحقق منها',
    toneClass: 'bg-amber-500/15 text-amber-900 dark:text-amber-200 border border-amber-500/30',
    allowPublish: false,
  },
  prohibited: {
    label: 'ممنوعة من النشر',
    toneClass: 'bg-rose-500/15 text-rose-900 dark:text-rose-200 border border-rose-500/30',
    allowPublish: false,
  },
};

export function resolveRightsFiveState(input: {
  rightsCategory?: MediaRightsCategory;
  license?: string;
  provider?: string;
}): MediaRightsFiveState {
  const lic = (input.license || '').toLowerCase();
  if (lic.includes('ممنوع') || lic.includes('prohibited') || lic.includes('all rights reserved')) {
    return 'prohibited';
  }
  if (input.rightsCategory === 'user_uploaded' || lic.includes('إذن مباشر') || lic.includes('direct permission')) {
    return 'direct_permission';
  }
  if (
    lic.includes('public domain') ||
    lic.includes('cc0') ||
    lic.includes('ملكية عامة') ||
    lic.includes('no known copyright')
  ) {
    return 'public_domain';
  }
  if (
    input.rightsCategory === 'external_licensed' ||
    input.rightsCategory === 'reusable_open' ||
    lic.includes('cc by') ||
    lic.includes('open access') ||
    lic.includes('مرخص')
  ) {
    return 'licensed';
  }
  return 'unverified';
}

/* -------------------------------------------------------------------------- */
/* ALMASAHA AI Editorial Production Studio (Founder-only)                     */
/* -------------------------------------------------------------------------- */

export type EditorialStudioDomain =
  | 'philosophy'
  | 'thought'
  | 'culture'
  | 'society'
  | 'literature'
  | 'criticism'
  | 'history'
  | 'science'
  | 'technology'
  | 'studies'
  | 'investigations'
  | 'analysis'
  | 'journalism'
  | 'iraq'
  | 'arab'
  | 'global';

export const EDITORIAL_STUDIO_DOMAINS: ReadonlyArray<{
  id: EditorialStudioDomain;
  labelAr: string;
  categorySlug: string;
}> = [
  { id: 'philosophy', labelAr: 'الفلسفة', categorySlug: 'philosophy' },
  { id: 'thought', labelAr: 'الفكر', categorySlug: 'philosophy' },
  { id: 'culture', labelAr: 'الثقافة والفنون', categorySlug: 'culture-arts' },
  { id: 'society', labelAr: 'المجتمع', categorySlug: 'society' },
  { id: 'literature', labelAr: 'الأدب', categorySlug: 'literature' },
  { id: 'criticism', labelAr: 'النقد الأدبي', categorySlug: 'literary-criticism' },
  { id: 'history', labelAr: 'التاريخ والذاكرة', categorySlug: 'history' },
  { id: 'science', labelAr: 'العلوم', categorySlug: 'contemporary-issues' },
  { id: 'technology', labelAr: 'التكنولوجيا', categorySlug: 'contemporary-issues' },
  { id: 'studies', labelAr: 'الدراسات والبحوث', categorySlug: 'studies-research' },
  { id: 'investigations', labelAr: 'التحقيقات', categorySlug: 'contemporary-issues' },
  { id: 'analysis', labelAr: 'التحليلات', categorySlug: 'opinion' },
  { id: 'journalism', labelAr: 'المقال الصحفي', categorySlug: 'opinion' },
  { id: 'iraq', labelAr: 'الشأن العراقي', categorySlug: 'iraqi-arab-figures' },
  { id: 'arab', labelAr: 'الشأن العربي', categorySlug: 'contemporary-issues' },
  { id: 'global', labelAr: 'الشأن العالمي', categorySlug: 'contemporary-issues' },
];

export type EditorialStudioItemStatus =
  | 'planned'
  | 'generating'
  | 'searching_media'
  | 'ready_draft'
  | 'saved_to_db'
  | 'published'
  | 'failed'
  | 'excluded';

export interface DuplicateCheckMatch {
  id: string;
  title: string;
  status: string;
  similarityScore: number; // 0..100
  reason: string;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  highestScore: number;
  matches: DuplicateCheckMatch[];
  checkedArchiveCount: number;
  checkedAt: string;
  archiveEmpty?: boolean;
  archiveWarning?: string | null;
  message?: string;
}

export interface EditorialStudioPublishPolicy {
  autoPublishEnabled: boolean; // ALWAYS false by default!
  dailyPublishLimit: number;
  allowedDomains: EditorialStudioDomain[];
  requireReviewPassed: boolean;
  requireVerifiedSources: boolean;
  requireClearedImageRights: boolean;
  requireCoverDesign: boolean;
  blockIfDuplicateScoreAbove: number;
}

export interface EditorialStudioSettings {
  defaultCount: number;
  minWordCount: number;
  depth: 'concise' | 'balanced' | 'deep';
  language: 'ar';
  editorialVoice: string;
  targetAudience: string;
  excludedTopics: string[];
  citationStrictness: 'standard' | 'strict';
  writingStyle: string;
  autoSearchImages: boolean;
  suggestAiImageIfNoMatch: boolean;
  prepareCoverBlueprint: boolean;
  defaultAuthorId?: string;
  publishPolicy: EditorialStudioPublishPolicy;
}

export interface EditorialStudioBatchItem {
  id: string;
  index: number;
  domain: EditorialStudioDomain;
  categorySlug: string;
  plannedTopic: string;
  angleNote: string;
  title: string;
  subtitle: string;
  summary: string;
  wordCount: number;
  targetWordCount: number;
  keywords?: string[];
  authorId?: string;
  blocks: Array<{
    block_type: 'paragraph' | 'heading' | 'quote' | 'list' | 'image';
    text?: string;
    title?: string;
    items?: string[];
    url?: string;
    alt?: string;
    caption?: string;
  }>;
  sources: Array<{ source_name: string; title: string; url: string }>;
  duplicateCheck: DuplicateCheckResult;
  qualityCheck: {
    passed: boolean;
    issues: string[];
    checkedAt: string;
  };
  imageCandidate?: GlobalImageCandidate | null;
  imageNeedsAiGeneration?: boolean;
  imageUrl?: string;
  imageRightsStatus?: MediaRightsCategory;
  coverBlueprint?: {
    title: string;
    subtitle: string;
    categoryLabel: string;
    imageUrl?: string;
    templateHint: string;
    savedCoverUrl?: string;
  };
  savedArticleId?: string;
  savedSlug?: string;
  handoffStatus?: 'producing' | 'ready' | 'transferring' | 'transferred' | 'retry_pending';
  handoffError?: string;
  handoffAttempts?: number;
  lastHandoffAt?: string;
  linkedArticleId?: string;
  linkedSlug?: string;
  status: EditorialStudioItemStatus;
  reviewStatus: 'pending' | 'approved' | 'needs_revision' | 'excluded';
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EditorialStudioStageReport {
  stage:
    | 'validate_input'
    | 'load_settings'
    | 'load_archive'
    | 'semantic_dedup'
    | 'generate_plan'
    | 'generate_articles'
    | 'validate_content'
    | 'save_draft'
    | 'draft_handoff'
    | 'return_report';
  labelAr: string;
  status: 'ok' | 'warning' | 'failed' | 'skipped';
  detail?: string;
  at: string;
}

export interface EditorialStudioBatch {
  id: string;
  requestText: string;
  totalRequested: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
  mode: 'instant' | 'scheduled';
  scheduleId?: string;
  status: 'planning' | 'running' | 'paused' | 'completed' | 'partial_failed' | 'failed';
  completedCount: number;
  failedCount: number;
  savedCount: number;
  items: EditorialStudioBatchItem[];
  logs: Array<{ at: string; level: 'info' | 'warn' | 'error'; message: string }>;
  stages?: EditorialStudioStageReport[];
  archiveWarning?: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface EditorialStudioSchedule {
  id: string;
  name: string;
  enabled: boolean;
  cadence: 'daily' | 'weekly' | 'monthly' | 'continuous';
  intervalMinutes: number; // used when cadence === 'continuous'
  runHourBaghdad: number; // 0..23
  countPerRun: number;
  dailyCap: number;
  domains: EditorialStudioDomain[];
  minWordCount: number;
  promptTemplate: string;
  lastRunAt: string | null;
  lastRunStatus: 'never' | 'ok' | 'partial' | 'error';
  lastRunSummary: string | null;
  totalProduced: number;
  errors: Array<{ at: string; message: string }>;
  createdAt: string;
  updatedAt: string;
}

export function createDefaultEditorialStudioSettings(): EditorialStudioSettings {
  return {
    defaultCount: 5,
    minWordCount: 1000,
    depth: 'deep',
    language: 'ar',
    editorialVoice: 'رصينة، تحليلية، واضحة، عراقية المنشأ وعربية الأفق',
    targetAudience: 'قرّاء الفكر والثقافة والأدب والمعرفة في العراق والعالم العربي',
    excludedTopics: [],
    citationStrictness: 'strict',
    writingStyle: 'متنوّع بين المقال التحليلي والتحقيق والدراسة حسب طبيعة كل موضوع',
    autoSearchImages: true,
    suggestAiImageIfNoMatch: true,
    prepareCoverBlueprint: true,
    publishPolicy: {
      autoPublishEnabled: false,
      dailyPublishLimit: 5,
      allowedDomains: ['philosophy', 'culture', 'society', 'literature', 'history', 'science'],
      requireReviewPassed: true,
      requireVerifiedSources: true,
      requireClearedImageRights: true,
      requireCoverDesign: false,
      blockIfDuplicateScoreAbove: 62,
    },
  };
}
