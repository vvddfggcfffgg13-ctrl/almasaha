/**
 * Shared configuration, types, scheduling helpers, 8-stage review workflow,
 * and duplicate/similarity matching for ALMASAHA's Autonomous Discovery Center.
 *
 * Core Invariants:
 * - ZERO AUTO-PUBLISH: automated engines never publish any item directly.
 * - Bulk publish strictly accepts ONLY items already marked `review_stage = 'approved'`.
 * - Poets and Figures remain strictly separated across every engine and queue.
 */

export type AutonomousEngineId =
  | 'poets_discovery'
  | 'figures_discovery'
  | 'poems_discovery'
  | 'diwans_books_discovery'
  | 'works_discovery'
  | 'profile_enrichment_images';

export type EngineConfigKey = 'master' | AutonomousEngineId;

export type SchedulePreset = 'daily' | 'every_n_days' | 'weekly' | 'custom';

export type ReviewStage =
  | 'discovered'
  | 'enriching'
  | 'ready_for_review'
  | 'needs_completion'
  | 'needs_verification'
  | 'approved'
  | 'published_by_admin'
  | 'rejected';

export type ReviewQueueDomain = 'poets' | 'figures' | 'poems' | 'works';

export interface EngineSourceOption {
  id: string;
  label: string;
  needsKey?: boolean;
}

export interface EngineDefinition {
  id: AutonomousEngineId;
  label: string;
  shortLabel: string;
  description: string;
  targetDomain: ReviewQueueDomain;
  defaultIntervalHours: number;
  defaultPreset: SchedulePreset;
  defaultTargetResults: number;
  defaultBatchSize: number;
  availableSources: EngineSourceOption[];
}

export const AUTONOMOUS_ENGINE_DEFS: readonly EngineDefinition[] = [
  {
    id: 'poets_discovery',
    label: 'اكتشاف الشعراء',
    shortLabel: 'الشعراء',
    description: 'البحث التلقائي عن الشعراء العراقيين والعرب والعالميين وتجهيز ملفاتهم للمراجعة دون نشر تلقائي.',
    targetDomain: 'poets',
    defaultIntervalHours: 24,
    defaultPreset: 'daily',
    defaultTargetResults: 10,
    defaultBatchSize: 4,
    availableSources: [
      { id: 'wikidata', label: 'Wikidata' },
      { id: 'wikipedia_ar', label: 'ويكيبيديا العربية' },
      { id: 'wikipedia_en', label: 'Wikipedia English' },
      { id: 'wikisource_ar', label: 'ويكي مصدر العربي' },
    ],
  },
  {
    id: 'figures_discovery',
    label: 'اكتشاف الشخصيات',
    shortLabel: 'الشخصيات',
    description: 'اكتشاف السياسيين والمفكرين والعلماء والمؤرخين والفنانين والإعلاميين والرياضيين والشخصيات الدينية (مع رفض الشعراء).',
    targetDomain: 'figures',
    defaultIntervalHours: 24,
    defaultPreset: 'daily',
    defaultTargetResults: 12,
    defaultBatchSize: 4,
    availableSources: [
      { id: 'wikidata', label: 'Wikidata' },
      { id: 'wikipedia_ar', label: 'ويكيبيديا العربية' },
      { id: 'wikipedia_en', label: 'Wikipedia English' },
    ],
  },
  {
    id: 'poems_discovery',
    label: 'اكتشاف القصائد',
    shortLabel: 'القصائد',
    description: 'البحث عن القصائد الفصيحة والشعبية العراقية والعربية والعالمية ونسبتها لشعرائها داخل public.articles بحالة مراجعة.',
    targetDomain: 'poems',
    defaultIntervalHours: 24,
    defaultPreset: 'daily',
    defaultTargetResults: 12,
    defaultBatchSize: 4,
    availableSources: [
      { id: 'wikisource_ar', label: 'ويكي مصدر العربي' },
      { id: 'poetrydb', label: 'PoetryDB' },
      { id: 'internet_archive', label: 'Internet Archive' },
    ],
  },
  {
    id: 'diwans_books_discovery',
    label: 'اكتشاف الدواوين والكتب',
    shortLabel: 'الدواوين والكتب',
    description: 'البحث عن الدواوين الشعرية والكتب والمؤلفات المرتبطة بالشعراء والشخصيات المسجلة مع حفظ بيانات الحقوق داخلياً.',
    targetDomain: 'works',
    defaultIntervalHours: 48,
    defaultPreset: 'every_n_days',
    defaultTargetResults: 12,
    defaultBatchSize: 4,
    availableSources: [
      { id: 'wikidata', label: 'Wikidata' },
      { id: 'openlibrary', label: 'Open Library' },
      { id: 'internet_archive', label: 'Internet Archive' },
      { id: 'europeana', label: 'Europeana', needsKey: true },
    ],
  },
  {
    id: 'works_discovery',
    label: 'اكتشاف الأعمال والمؤلفات',
    shortLabel: 'الأعمال',
    description: 'جمع الأعمال الأدبية والفكرية والفنية والعلمية والتاريخية وربطها بمالكها الصحيح في جدول الأعمال المستقل.',
    targetDomain: 'works',
    defaultIntervalHours: 72,
    defaultPreset: 'every_n_days',
    defaultTargetResults: 12,
    defaultBatchSize: 4,
    availableSources: [
      { id: 'wikidata', label: 'Wikidata' },
      { id: 'openlibrary', label: 'Open Library' },
      { id: 'internet_archive', label: 'Internet Archive' },
    ],
  },
  {
    id: 'profile_enrichment_images',
    label: 'استكمال المعلومات والصور',
    shortLabel: 'الاستكمال والصور',
    description: 'استكمال السير الناقصة والتسلسل الزمني والتصنيف والصور الحقيقية للملفات الموجودة دون المساس بالمنشور أو النصوص المحررة.',
    targetDomain: 'figures',
    defaultIntervalHours: 24,
    defaultPreset: 'daily',
    defaultTargetResults: 10,
    defaultBatchSize: 3,
    availableSources: [
      { id: 'wikidata', label: 'Wikidata' },
      { id: 'wikipedia_ar', label: 'ويكيبيديا العربية' },
      { id: 'wikipedia_en', label: 'Wikipedia English' },
      { id: 'wikimedia_commons', label: 'Wikimedia Commons' },
    ],
  },
];

export const AUTONOMOUS_ENGINE_MAP: Record<AutonomousEngineId, EngineDefinition> =
  Object.fromEntries(AUTONOMOUS_ENGINE_DEFS.map((d) => [d.id, d])) as Record<
    AutonomousEngineId,
    EngineDefinition
  >;

export interface ReviewStageMeta {
  id: ReviewStage;
  label: string;
  badgeClass: string;
  description: string;
}

export const REVIEW_STAGES: readonly ReviewStageMeta[] = [
  {
    id: 'discovered',
    label: 'جديد مكتشف',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    description: 'تم العثور عليه تلقائياً وبانتظار استكمال البيانات.',
  },
  {
    id: 'enriching',
    label: 'جارٍ جمع المعلومات',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    description: 'يجري جمع السيرة والتصنيف والأعمال والصورة.',
  },
  {
    id: 'ready_for_review',
    label: 'مكتمل وجاهز للمراجعة',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    description: 'ملف مكتمل بانتظار مراجعة المدير وموافقته.',
  },
  {
    id: 'needs_completion',
    label: 'يحتاج إلى استكمال',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
    description: 'تنقصه بعض الحقول الأساسية أو الصورة.',
  },
  {
    id: 'needs_verification',
    label: 'يحتاج إلى تحقق',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-200',
    description: 'يتطلب التحقق من النسبة أو التصنيف أو التشابه أو الحقوق.',
  },
  {
    id: 'approved',
    label: 'موافق عليه للنشر',
    badgeClass: 'bg-teal-100 text-teal-900 border-teal-200',
    description: 'تمت موافقة المدير الصريحة؛ جاهز للنشر الفردي أو الجماعي.',
  },
  {
    id: 'published_by_admin',
    label: 'منشور بعد موافقة المدير',
    badgeClass: 'bg-green-700 text-white border-green-800',
    description: 'منشور للقراء بقرار وموافقة المدير.',
  },
  {
    id: 'rejected',
    label: 'مرفوض أو مستبعد',
    badgeClass: 'bg-rose-100 text-rose-900 border-rose-200',
    description: 'مرفوض أو مكرر ومستبعد من النشر.',
  },
];

export const REVIEW_STAGE_MAP: Record<ReviewStage, ReviewStageMeta> = Object.fromEntries(
  REVIEW_STAGES.map((s) => [s.id, s])
) as Record<ReviewStage, ReviewStageMeta>;

/**
 * HARD GUARD: Only items explicitly marked `approved` by an admin may enter
 * bulk publishing. Discovered, enriching, ready_for_review, needs_completion,
 * needs_verification, and rejected items are strictly BLOCKED.
 */
export function canBulkPublishStage(stage?: string | null): boolean {
  return stage === 'approved';
}

export function normalizeReviewStage(raw?: string | null, status?: string | null): ReviewStage {
  if (raw && raw in REVIEW_STAGE_MAP) return raw as ReviewStage;
  if (status === 'published') return 'published_by_admin';
  if (status === 'in_review') return 'ready_for_review';
  if (status === 'archived') return 'rejected';
  return 'needs_completion';
}

export const SCHEDULE_PRESETS: ReadonlyArray<{
  id: SchedulePreset;
  label: string;
  defaultHours: number;
}> = [
  { id: 'daily', label: 'يومياً', defaultHours: 24 },
  { id: 'every_n_days', label: 'كل عدة أيام', defaultHours: 72 },
  { id: 'weekly', label: 'أسبوعياً', defaultHours: 168 },
  { id: 'custom', label: 'جدول مخصص (بالساعات)', defaultHours: 12 },
];

export function resolveIntervalHours(preset: SchedulePreset, customHours?: number): number {
  const safeCustom =
    typeof customHours === 'number' && Number.isFinite(customHours)
      ? Math.max(1, Math.min(720, Math.round(customHours)))
      : 24;
  if (preset === 'daily') return 24;
  if (preset === 'weekly') return 168;
  return safeCustom;
}

export function computeNextRunAt(
  fromMs: number,
  preset: SchedulePreset,
  intervalHours: number
): string {
  const hours = resolveIntervalHours(preset, intervalHours);
  return new Date(fromMs + hours * 3600_000).toISOString();
}

export function buildCronHint(preset: SchedulePreset, intervalHours: number): string {
  const hours = resolveIntervalHours(preset, intervalHours);
  if (preset === 'daily' || hours === 24) return '0 3 * * *';
  if (preset === 'weekly' || hours === 168) return '0 3 * * 1';
  if (hours < 24) return `0 */${Math.max(1, hours)} * * *`;
  const days = Math.max(2, Math.round(hours / 24));
  return `0 3 */${days} * *`;
}

export interface EngineConfigRecord {
  engine_id: EngineConfigKey;
  enabled: boolean;
  schedule_preset: SchedulePreset;
  interval_hours: number;
  cron_expression: string;
  target_results: number;
  batch_size: number;
  enabled_sources: string[];
  refresh_completed: boolean;
  last_run_at: string | null;
  next_run_at: string | null;
  last_status: 'idle' | 'running' | 'paused' | 'completed' | 'failed' | 'skipped';
  last_error: string | null;
  total_runs: number;
  total_discovered: number;
  total_duplicates_skipped: number;
  locked_by: string | null;
  locked_at: string | null;
  lock_expires_at: string | null;
  updated_at?: string;
}

export interface DiscoveryRunRecord {
  id: string;
  engine_id: AutonomousEngineId;
  trigger_type: 'cron' | 'manual' | 'resume';
  status: 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'cancelled';
  target_results: number;
  batch_size: number;
  cursor: number;
  discovered_count: number;
  enriching_count: number;
  ready_for_review_count: number;
  needs_verification_count: number;
  duplicates_skipped_count: number;
  images_attached_count: number;
  failed_count: number;
  pending_queue: unknown[];
  error_log: Array<{ at: string; item?: string; error: string }>;
  summary_note: string;
  error_message: string | null;
  started_at: string;
  heartbeat_at: string;
  completed_at: string | null;
}

export interface AutonomousDashboardStats {
  discovered: number;
  enriching: number;
  readyForReview: number;
  needsCompletion: number;
  needsVerification: number;
  approved: number;
  published: number;
  rejected: number;
  duplicatesExcluded: number;
  runsRunning: number;
  runsPaused: number;
  runsFailed: number;
}

export interface ReviewQueueItem {
  id: string;
  domain: ReviewQueueDomain;
  title: string;
  subtitle: string;
  summary: string;
  imageUrl: string | null;
  status: string;
  reviewStage: ReviewStage;
  completenessScore: number;
  isDuplicateFlagged: boolean;
  duplicateOfId: string | null;
  discoveredByEngine: string | null;
  rejectionReason: string;
  sourceName: string | null;
  sourceUrl: string | null;
  rightsStatus: string | null;
  ownerId?: string | null;
  ownerType?: 'poet' | 'figure' | null;
  ownerName?: string | null;
  primaryCategory?: string | null;
  poemTheme?: string | null;
  workType?: string | null;
  updatedAt: string;
  raw?: Record<string, unknown>;
}

/* ==================== SMART DUPLICATE & SIMILARITY MATCHING ==================== */

export function normalizeMatchText(value?: string | null): string {
  return (value || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // Arabic diacritics & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Token-based Jaccard similarity for catching near-duplicate Arabic/English names,
 * poems, diwans, and book titles without merging unrelated people.
 */
export function computeTitleSimilarity(a: string, b: string): number {
  const na = normalizeMatchText(a);
  const nb = normalizeMatchText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const tokensA = new Set(na.split(' ').filter((t) => t.length > 1));
  const tokensB = new Set(nb.split(' ').filter((t) => t.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let inter = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) inter += 1;
  }
  const union = tokensA.size + tokensB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function findPossibleDuplicate<T extends { id: string }>(
  candidateTitle: string,
  existing: T[],
  getTitle: (row: T) => string,
  threshold = 0.78
): { exact: T | null; uncertain: T | null; score: number } {
  const norm = normalizeMatchText(candidateTitle);
  if (!norm) return { exact: null, uncertain: null, score: 0 };
  let best: T | null = null;
  let bestScore = 0;
  for (const row of existing) {
    const rTitle = getTitle(row);
    const rNorm = normalizeMatchText(rTitle);
    if (rNorm === norm) {
      return { exact: row, uncertain: null, score: 1 };
    }
    const sc = computeTitleSimilarity(norm, rNorm);
    if (sc > bestScore) {
      bestScore = sc;
      best = row;
    }
  }
  if (best && bestScore >= threshold) {
    return { exact: null, uncertain: best, score: bestScore };
  }
  return { exact: null, uncertain: null, score: bestScore };
}
