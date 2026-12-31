/**
 * Shared types, work classifications, poetry scopes, multi-source connector
 * registry metadata, and strict Poet vs Figure separation helpers for ALMASAHA.
 *
 * IMPORTANT:
 * - Poets (`public.poets`) and Figures (`public.figures`) are strictly independent.
 * - Source names/URLs are INTERNAL ONLY (for staff rights & deduplication).
 *   They MUST NEVER be rendered in public encyclopedia pages or public cards.
 */

import { normalizeForSearchComparison, type PoetStatus, type RightsStatus } from './poetsConfig.ts';

export type WorkOwnerType = 'poet' | 'figure';

export type WorkType =
  | 'diwan'
  | 'poetry_collection'
  | 'book'
  | 'novel'
  | 'study'
  | 'essay'
  | 'literary_collection'
  | 'artwork'
  | 'achievement'
  | 'historical_work'
  | 'other';

export const POET_WORK_TYPES: ReadonlyArray<{ id: WorkType; label: string }> = [
  { id: 'diwan', label: 'ديوان شعر' },
  { id: 'poetry_collection', label: 'مجموعة شعرية' },
  { id: 'literary_collection', label: 'مجموعة أدبية' },
  { id: 'book', label: 'كتاب / مؤلف' },
  { id: 'study', label: 'دراسة / بحث نقدي' },
  { id: 'essay', label: 'مقالة أدبية' },
  { id: 'other', label: 'عمل أدبي آخر' },
];

export const FIGURE_WORK_TYPES: ReadonlyArray<{ id: WorkType; label: string }> = [
  { id: 'book', label: 'كتاب / مؤلف' },
  { id: 'novel', label: 'رواية' },
  { id: 'study', label: 'دراسة / بحث' },
  { id: 'essay', label: 'مقالة فكرية' },
  { id: 'literary_collection', label: 'مجموعة أدبية' },
  { id: 'artwork', label: 'عمل فني / موسيقي / سينمائي' },
  { id: 'achievement', label: 'إنجاز علمي / فكري' },
  { id: 'historical_work', label: 'عمل تاريخي / ثقافي' },
  { id: 'other', label: 'عمل آخر' },
];

export function getWorkTypeLabel(type: string): string {
  return (
    POET_WORK_TYPES.find((w) => w.id === type)?.label ||
    FIGURE_WORK_TYPES.find((w) => w.id === type)?.label ||
    type
  );
}

export interface EncyclopediaWorkRecord {
  id: string;
  owner_type: WorkOwnerType;
  owner_id: string;
  poet_id?: string | null;
  figure_id?: string | null;
  title: string;
  normalized_title: string;
  work_type: WorkType;
  year_info: string;
  short_description: string;
  language: string;
  // Internal staff-only fields (stripped on public GET endpoints)
  external_ref?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  rights_status?: RightsStatus;
  rights_note?: string | null;
  status: PoetStatus;
  verified: boolean;
  created_at: string;
  updated_at: string;
}

export interface DiscoveredWorkCandidate {
  title: string;
  normalizedTitle: string;
  workType: WorkType;
  yearInfo: string;
  shortDescription: string;
  language: string;
  ownerName: string;
  externalRef?: string;
  // Internal only
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
  duplicate?: boolean;
  duplicateReason?: string;
  authorVerified?: boolean;
  publisher?: string;
  availabilityNote?: string;
}

export interface DiscoveredPoemCandidate {
  title: string;
  normalizedTitle: string;
  poetName: string;
  poetId?: string | null;
  poemType: 'قصيدة عمودية' | 'شعر حر' | 'قصيدة نثر' | 'موشح' | 'شعر شعبي عراقي' | 'مقطوعة' | 'رباعيات' | 'غير محدد';
  poetryStyle: 'fusha' | 'popular_iraqi' | 'global';
  language: string;
  fullText: string | null;
  excerpt: string;
  hasFullText: boolean;
  // Internal only
  sourceId: string;
  sourceName: string;
  sourceUrl?: string;
  externalRef?: string;
  rightsStatus: RightsStatus;
  rightsNote: string;
  suggestedStatus: 'draft' | 'in_review';
  poemTheme?: string;
  poemMeter?: string;
  poemRhyme?: string;
  poemPurpose?: string;
  diwanTitle?: string;
  matchedPoetId?: string | null;
  matchedPoetName?: string | null;
  ambiguousPoets?: Array<{ id: string; full_name: string }>;
  rightsOwner?: string;
  rightsEvidenceUrl?: string;
  duplicate?: boolean;
  duplicateReason?: string;
  attributionConfidence?: 'high' | 'medium' | 'low';
  attributionVerified?: boolean;
  attributionMismatch?: boolean;
  verificationReasons?: string[];
}

export type FieldDiffStatus = 'added' | 'unchanged' | 'conflict';

export interface FieldDiffItem {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
  status: FieldDiffStatus;
}

export type DiscoveryDomain = 'poets' | 'figures' | 'poems' | 'works';

export type DiscoveryItemState = 'published' | 'draft' | 'needs_review' | 'failed' | 'not_found';

export interface DiscoveryStateRecord {
  id: string;
  domain: DiscoveryDomain;
  item_key: string;
  external_ref?: string | null;
  display_title: string;
  state: DiscoveryItemState;
  owner_id?: string | null;
  last_source?: string | null;
  last_error?: string | null;
  attempts: number;
  last_checked_at: string;
  updated_at: string;
}

export type ConnectorStatus = 'available' | 'degraded' | 'unavailable' | 'needs_key' | 'catalog_only';

export interface SourceConnectorHealth {
  id: string;
  name: string;
  domains: DiscoveryDomain[];
  languages: Array<'ar' | 'en' | 'multi'>;
  status: ConnectorStatus;
  latencyMs?: number;
  count?: number;
  note?: string;
}

export interface PoetsOnlyStats {
  schemaReady: boolean;
  worksSchemaReady: boolean;
  totalPoets: number;
  iraqiPoets: number;
  arabPoets: number;
  globalPoets: number;
  publishedPoets: number;
  draftPoets: number;
  reviewPoets: number;
  poemsTotal: number;
  poemsReview: number;
  poetWorksTotal: number;
  missingImages: number;
  imagesNeedingReview: number;
  duplicatesDetected: number;
  failedJobs: number;
}

export interface FiguresOnlyStats {
  schemaReady: boolean;
  worksSchemaReady: boolean;
  totalFigures: number;
  iraqiFigures: number;
  arabFigures: number;
  globalFigures: number;
  publishedFigures: number;
  draftFigures: number;
  reviewFigures: number;
  figureWorksTotal: number;
  missingImages: number;
  imagesNeedingReview: number;
  duplicatesDetected: number;
  failedJobs: number;
}

export type PoetOriginScope = 'iraqi' | 'arab' | 'global';
export type PoetPeriodFilter = 'all' | 'classical' | 'modern' | 'contemporary';
export type PoetStyleFilter = 'all' | 'fusha' | 'popular_iraqi' | 'global';

/**
 * Shared Arabic & English normalization for strict deduplication of names,
 * poems, and works across all 4 domains.
 * Strips diacritics, tatweel, Arabic honorific prefixes, punctuation, and
 * unifies Alef/Ya/Ta Marbuta variants while preserving Iraqi letters (گ چ ژ پ).
 */
export function normalizeEncyclopediaKey(raw: string): string {
  const base = normalizeForSearchComparison(raw || '')
    .replace(/^(الشيخ|الدكتور|الاستاذ|الشاعر|الشاعره|الاديب|الاديبه|الفنان|الفنانه|الامام|العلامه|ابو|ام)\s+/g, '')
    .replace(/\b(dr|prof|mr|mrs|ms|sir|sheikh|imam)\.?\s+/gi, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base;
}

export function buildPoemDedupKey(poetKey: string, title: string): string {
  return `${normalizeEncyclopediaKey(poetKey)}::${normalizeEncyclopediaKey(title)}`;
}

export function buildWorkDedupKey(ownerType: WorkOwnerType, ownerKey: string, title: string): string {
  return `${ownerType}:${normalizeEncyclopediaKey(ownerKey)}::${normalizeEncyclopediaKey(title)}`;
}

/**
 * Strict check determining whether a candidate is primarily a poet so the
 * Figures Discovery Engine can exclude pure poets cleanly.
 */
export function isPrimarilyPoetCandidate(text: string): boolean {
  const lower = (text || '').toLowerCase();
  const sanitized = lower.replace(
    /(?:غن[ّي]ى|تغن[ّي]ى|أد[ّي]ى|لح[ّ]ن|غناء|تلحين|أداء|مغني|مؤدي)\s+(?:ال)?(?:قصائد|شعر|أشعار|أغاني|كلمات)/g,
    ' '
  );
  const hasPoetSignal = /\b(poet|poetess|lyricist)\b|شاعر|شاعرة|شعراء/.test(sanitized);
  if (!hasPoetSignal) return false;
  const hasStrongerNonPoetSignal =
    /\b(philosopher|scientist|physicist|chemist|mathematician|physician|historian|politician|president|prime minister|minister|king|caliph|sultan|emperor|general|filmmaker|director|actor|actress|composer|musician|singer|vocalist|performer|painter|sculptor|novelist|journalist|economist|sociologist)\b|فيلسوف|مفكر|عالم|فيزيائي|كيميائي|رياضي|طبيب|مؤرخ|سياسي|رئيس|وزير|ملك|خليفة|سلطان|مخرج|ممثل|موسيقي|ملحن|مغن[ٍي]|مغنية|مطرب|مطربة|منشد|عازف|فنان|فنانة|غناء|أغاني|رسام|نحات|تشكيلي|روائي|صحفي|إعلامي|اقتصادي|عالم اجتماع/.test(
      sanitized
    );
  // If poet appears BEFORE any non-poet role in the opening clause, treat as poet
  const opening = sanitized.slice(0, 140);
  const poetIdx = opening.search(/شاعر|شاعرة|\bpoet\b|\bpoetess\b/);
  const nonPoetIdx = opening.search(
    /فيلسوف|مفكر|عالم|فيزيائي|كيميائي|رياضي|طبيب|مؤرخ|سياسي|رئيس|وزير|ملك|خليفة|سلطان|مخرج|ممثل|موسيقي|ملحن|مغن[ٍي]|مغنية|مطرب|مطربة|منشد|عازف|فنان|فنانة|غناء|أغاني|رسام|نحات|تشكيلي|روائي|صحفي|إعلامي|اقتصادي|\bphilosopher\b|\bscientist\b|\bhistorian\b|\bpolitician\b|\bpresident\b|\bdirector\b|\bactor\b|\bactress\b|\bcomposer\b|\bmusician\b|\bsinger\b|\bvocalist\b|\bperformer\b|\bpainter\b|\bnovelist\b|\bjournalist\b/
  );
  if (!hasStrongerNonPoetSignal) return true;
  if (poetIdx >= 0 && (nonPoetIdx < 0 || poetIdx < nonPoetIdx)) return true;
  return false;
}

/**
 * Strips any internal source/provenance/cross-link fields before returning
 * data to public endpoints so sources never appear in public APIs or UI.
 */
export function stripPublicPoetFields<T extends Record<string, unknown>>(poet: T): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...poet };
  delete copy.source_name;
  delete copy.source_url;
  delete copy.source_ref;
  delete copy.rights_status;
  delete copy.rights_note;
  delete copy.portrait_source_name;
  delete copy.portrait_source_url;
  delete copy.portrait_license;
  delete copy.portrait_library_id;
  delete copy.figure_id;
  delete copy.linked_figure_slug;
  delete copy.references_list;
  delete copy.missing_fields;
  delete copy.completeness_score;
  delete copy.identity_reviewed;
  if (copy.extra_info && typeof copy.extra_info === 'object' && !Array.isArray(copy.extra_info)) {
    const cleanExtra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(copy.extra_info as Record<string, unknown>)) {
      if (['license', 'source', 'sourceUrl', 'source_url', 'wikidataId', 'normalizedName', 'portraitStatus', 'portrait_source_name'].includes(k)) {
        continue;
      }
      cleanExtra[k] = v;
    }
    copy.extra_info = cleanExtra;
  }
  return copy;
}

export function stripPublicFigureFields<T extends Record<string, unknown>>(figure: T): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...figure };
  delete copy.source_name;
  delete copy.source_url;
  delete copy.source_ref;
  delete copy.rights_status;
  delete copy.rights_note;
  delete copy.portrait_source_name;
  delete copy.portrait_source_url;
  delete copy.portrait_license;
  delete copy.portrait_library_id;
  delete copy.poet_id;
  delete copy.linked_poet_slug;
  delete copy.references_list;
  delete copy.linked_poems_count;
  delete copy.classification_reason;
  delete copy.classification_status;
  delete copy.missing_fields;
  delete copy.completeness_score;
  delete copy.identity_reviewed;
  return copy;
}

export function stripPublicWorkFields<T extends Record<string, unknown>>(work: T): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...work };
  delete copy.source_name;
  delete copy.source_url;
  delete copy.external_ref;
  delete copy.rights_status;
  delete copy.rights_note;
  return copy;
}
