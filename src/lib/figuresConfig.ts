/**
 * Shared configuration, types, Arabic normalization, and disambiguation-safe
 * identity matching for ALMASAHA's unified Figures Encyclopedia (`الشخصيات`)
 * and Smart Real-Image Portrait Engine.
 */

import {
  normalizeForSearchComparison,
  normalizePoetName,
  slugifyPoetName,
  type PoetStatus,
  type RightsStatus,
} from './poetsConfig.ts';

export type FigureOriginScope = 'iraqi' | 'arab' | 'global';

export const FIGURE_ORIGIN_SCOPES: ReadonlyArray<{
  id: FigureOriginScope;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'iraqi',
    label: 'شخصيات عراقية',
    shortLabel: 'عراقية',
    description: 'أعلام العراق في الأدب والشعر والفكر والعلوم والسياسة والتاريخ والفنون.',
  },
  {
    id: 'arab',
    label: 'شخصيات عربية',
    shortLabel: 'عربية',
    description: 'مبدعون ومفكرون وعلماء وسياسيون وفنانون ومؤرخون من العالم العربي.',
  },
  {
    id: 'global',
    label: 'شخصيات عالمية',
    shortLabel: 'عالمية',
    description: 'رموز الفكر والأدب والعلوم والفن والتاريخ الإنساني حول العالم.',
  },
];

export type FigureCategoryId =
  | 'literature'
  | 'poetry'
  | 'philosophy'
  | 'science'
  | 'politics'
  | 'history'
  | 'historian'
  | 'arts'
  | 'cinema'
  | 'journalism'
  | 'culture'
  | 'leadership'
  | 'other';

export const FIGURE_CATEGORIES: ReadonlyArray<{
  id: FigureCategoryId;
  label: string;
  shortLabel: string;
}> = [
  { id: 'literature', label: 'الأدباء والروائيون', shortLabel: 'الأدباء' },
  { id: 'poetry', label: 'الشعراء', shortLabel: 'الشعراء' },
  { id: 'philosophy', label: 'المفكرون والفلاسفة', shortLabel: 'المفكرون والفلاسفة' },
  { id: 'science', label: 'العلماء والباحثون', shortLabel: 'العلماء' },
  { id: 'politics', label: 'السياسيون', shortLabel: 'السياسيون' },
  { id: 'history', label: 'الشخصيات التاريخية', shortLabel: 'الشخصيات التاريخية' },
  { id: 'historian', label: 'المؤرخون', shortLabel: 'المؤرخون' },
  { id: 'arts', label: 'الفنانون والموسيقيون', shortLabel: 'الفنانون' },
  { id: 'cinema', label: 'المخرجون والممثلون', shortLabel: 'المخرجون والممثلون' },
  { id: 'journalism', label: 'الصحفيون', shortLabel: 'الصحفيون' },
  { id: 'culture', label: 'الشخصيات الثقافية', shortLabel: 'الشخصيات الثقافية' },
  { id: 'leadership', label: 'القادة والشخصيات العامة', shortLabel: 'القادة' },
  { id: 'other', label: 'شخصيات ذات أثر إنساني', shortLabel: 'مجالات أخرى' },
];

export const FIGURE_NON_POET_CATEGORIES = FIGURE_CATEGORIES.filter((c) => c.id !== 'poetry');

export function getFigureCategoryLabel(id: string): string {
  return FIGURE_CATEGORIES.find((c) => c.id === id)?.label || id;
}

export function getFigureScopeLabel(scope: string): string {
  return FIGURE_ORIGIN_SCOPES.find((s) => s.id === scope)?.label || scope;
}

export type PortraitStatus =
  | 'existing'
  | 'fetched'
  | 'pending_verification'
  | 'not_found'
  | 'needs_review'
  | 'unavailable_rights';

export const PORTRAIT_STATUS_META: Record<
  PortraitStatus,
  { label: string; toneClass: string; hasUsableImage: boolean }
> = {
  existing: {
    label: 'صورة موجودة مسبقاً',
    toneClass: 'bg-slate-500/12 text-slate-800 dark:text-slate-200 border border-slate-500/25',
    hasUsableImage: true,
  },
  fetched: {
    label: 'تم جلب الصورة وتوثيقها',
    toneClass: 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30',
    hasUsableImage: true,
  },
  pending_verification: {
    label: 'صورة بانتظار التحقق',
    toneClass: 'bg-sky-500/12 text-sky-800 dark:text-sky-200 border border-sky-500/30',
    hasUsableImage: false,
  },
  not_found: {
    label: 'لا توجد صورة موثّقة',
    toneClass: 'bg-stone-500/12 text-stone-700 dark:text-stone-300 border border-stone-500/25',
    hasUsableImage: false,
  },
  needs_review: {
    label: 'تحتاج مراجعة هوية/جودة',
    toneClass: 'bg-amber-500/12 text-amber-900 dark:text-amber-200 border border-amber-500/30',
    hasUsableImage: false,
  },
  unavailable_rights: {
    label: 'غير متاحة بحقوق نشر مناسبة',
    toneClass: 'bg-rose-500/12 text-rose-800 dark:text-rose-200 border border-rose-500/30',
    hasUsableImage: false,
  },
};

export interface FigureReference {
  title: string;
  sourceName: string;
  url?: string;
  license?: string;
}

export interface FigureWorkItem {
  title: string;
  year?: string;
  type?: string;
  note?: string;
}

export interface FigureRecord {
  id: string;
  slug: string;
  full_name: string;
  english_name: string;
  aliases: string[];
  normalized_name: string;
  origin_scope: FigureOriginScope;
  categories: FigureCategoryId[];
  primary_role: string;
  nationality: string;
  birth_place: string;
  birth_info: string;
  death_info: string;
  short_bio: string;
  biography: string;
  early_life: string;
  career: string;
  milestones: string[];
  achievements: string[];
  awards: string[];
  works: FigureWorkItem[];
  references_list: FigureReference[];
  extra_info: Record<string, string>;
  avatar_url: string | null;
  portrait_status: PortraitStatus;
  portrait_source_name: string | null;
  portrait_source_url: string | null;
  portrait_license: string | null;
  portrait_library_id: string | null;
  poet_id: string | null;
  status: PoetStatus;
  source_name: string | null;
  source_url: string | null;
  source_ref: string | null;
  rights_status: RightsStatus;
  rights_note: string | null;
  confidence_score: number;
  verified: boolean;
  needs_update: boolean;
  last_synced_at: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  linked_poet_slug?: string | null;
  linked_articles_count?: number;
  linked_poems_count?: number;
  // Migration 016 — Smart 11-category taxonomy, rich profile, & completeness
  original_name?: string;
  primary_category?: string;
  subcategories?: string[];
  classification_status?: 'verified' | 'needs_review' | 'misc_fallback';
  classification_reason?: string;
  identity_reviewed?: boolean;
  death_place?: string;
  education?: string;
  positions?: Array<{ title: string; period?: string; organization?: string }>;
  ideas_theories?: string[];
  notable_events?: string[];
  timeline?: Array<{ year: string; title: string; description?: string }>;
  completeness_score?: number;
  missing_fields?: string[];
  last_enriched_at?: string | null;
}

export interface PortraitCandidate {
  id: string;
  url: string;
  thumbUrl: string;
  originalPageUrl?: string;
  title: string;
  provider: string;
  sourceName: string;
  photographer?: string;
  license: string;
  licenseCode: string;
  attributionText: string;
  rightsCategory: 'external_licensed' | 'reusable_open' | 'rights_unclear' | 'user_uploaded' | 'ai_generated';
  width?: number;
  height?: number;
  identityStatus: 'verified' | 'likely' | 'uncertain' | 'rejected';
  identityConfidence: number;
  matchReason: string;
  allowAutoDownload: boolean;
  suggestedPortraitStatus: PortraitStatus;
}

export interface DiscoveredEncyclopediaCandidate {
  entityType: 'poet' | 'figure';
  source: 'wikipedia_ar' | 'wikipedia_en' | 'wikidata';
  sourceLabel: string;
  sourceRef: string;
  sourceUrl?: string;
  wikidataId?: string;
  fullName: string;
  englishName: string;
  aliases: string[];
  originScope: FigureOriginScope;
  categories: FigureCategoryId[];
  primaryRole: string;
  nationality: string;
  birthPlace: string;
  birthInfo: string;
  deathInfo: string;
  era?: string;
  poeticSchool?: string;
  shortBio: string;
  biography: string;
  works: FigureWorkItem[];
  awards: string[];
  references: FigureReference[];
  rightsStatus: RightsStatus;
  rightsNote: string;
  confidenceScore: number;
  portraitCandidate?: PortraitCandidate | null;
  portraitStatus: PortraitStatus;
  duplicateMatch?: {
    exact: boolean;
    score: number;
    entityType: 'poet' | 'figure';
    id: string;
    fullName: string;
    slug: string;
  } | null;
  suggestedPoemsCount?: number;
  publicDomainPoems?: Array<{
    title: string;
    sourceUrl?: string;
    excerpt?: string;
    rightsStatus: RightsStatus;
  }>;
}

export type EncyclopediaJobType =
  | 'discover_import'
  | 'sync_refresh'
  | 'portrait_backfill'
  | 'link_reconcile';

export interface EncyclopediaJobLogEntry {
  name: string;
  entityType: 'poet' | 'figure';
  status: 'imported' | 'updated' | 'duplicate_skipped' | 'needs_review' | 'portrait_fetched' | 'portrait_failed' | 'failed';
  reason: string;
  recordId?: string;
  portraitStatus?: PortraitStatus;
  at: string;
}

export interface EncyclopediaImportJob {
  id: string;
  job_type: EncyclopediaJobType;
  entity_type: 'poet' | 'figure' | 'both';
  origin_scope: 'all' | FigureOriginScope;
  category_filter: string;
  query: string;
  auto_fetch_portraits: boolean;
  auto_publish_verified: boolean;
  batch_size: number;
  discovered: number;
  total: number;
  processed: number;
  imported: number;
  updated: number;
  skipped_duplicates: number;
  needs_review: number;
  images_fetched: number;
  images_failed: number;
  failed: number;
  cursor: number;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  items_queue: Array<Record<string, unknown>>;
  items_log: EncyclopediaJobLogEntry[];
  error_items: Array<Record<string, unknown>>;
  schedule_enabled: boolean;
  interval_hours: number;
  last_run_at: string | null;
  next_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EncyclopediaStats {
  schemaReady: boolean;
  totalPoets: number;
  totalFigures: number;
  iraqiCount: number;
  arabCount: number;
  globalCount: number;
  publishedCount: number;
  draftCount: number;
  pendingReviewCount: number;
  duplicatesDetected: number;
  missingImagesCount: number;
  imagesNeedingVerificationCount: number;
  needsUpdateCount: number;
  importedPoemsCount: number;
  worksCount: number;
  linkedUnifiedProfilesCount: number;
}

export function normalizeFigureName(raw: string): string {
  return normalizePoetName(raw);
}

export function slugifyFigureName(name: string): string {
  const base = slugifyPoetName(name);
  return base.startsWith('poet-') ? `figure-${Date.now().toString(36)}` : base;
}

function extractYearFromText(info?: string | null): number | null {
  if (!info) return null;
  const match = String(info).match(/\b(1[0-9]{3}|20[0-2][0-9]|[1-9][0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

/**
 * Disambiguation-safe person identity match.
 * NEVER merges two distinct people who share a name if their birth/death years
 * clearly conflict (> 5 years difference).
 */
export function matchUnifiedPerson(
  candidate: {
    fullName: string;
    englishName?: string;
    aliases?: string[];
    birthInfo?: string;
    deathInfo?: string;
    country?: string;
  },
  existing: Array<{
    id: string;
    full_name: string;
    english_name?: string;
    aliases?: string[];
    birth_info?: string;
    death_info?: string;
    slug: string;
  }>
): { exact: boolean; score: number; conflictReason?: string; matched: { id: string; full_name: string; slug: string } | null } {
  const candidateNames = [candidate.fullName, candidate.englishName || '', ...(candidate.aliases || [])]
    .map((n) => n.trim())
    .filter((n) => n.length >= 2);
  if (candidateNames.length === 0) return { exact: false, score: 0, matched: null };

  const cBirth = extractYearFromText(candidate.birthInfo);
  const cDeath = extractYearFromText(candidate.deathInfo);

  let bestScore = 0;
  let best: { id: string; full_name: string; slug: string } | null = null;
  let bestExact = false;
  let conflictReason: string | undefined;

  for (const ex of existing) {
    const exNames = [ex.full_name, ex.english_name || '', ...(Array.isArray(ex.aliases) ? ex.aliases : [])]
      .map((n) => n.trim())
      .filter((n) => n.length >= 2);

    let localBest = 0;
    let localExact = false;
    for (const cn of candidateNames) {
      const cnNorm = normalizeForSearchComparison(cn);
      for (const en of exNames) {
        const enNorm = normalizeForSearchComparison(en);
        if (!cnNorm || !enNorm) continue;
        if (cnNorm === enNorm) {
          localBest = 1;
          localExact = true;
          break;
        }
        const cnTokens = new Set(cnNorm.split(' ').filter((t) => t.length > 1));
        const enTokens = new Set(enNorm.split(' ').filter((t) => t.length > 1));
        if (cnTokens.size >= 2 && enTokens.size >= 2) {
          let overlap = 0;
          for (const t of cnTokens) if (enTokens.has(t)) overlap += 1;
          const dice = (2 * overlap) / (cnTokens.size + enTokens.size);
          if (dice > localBest) localBest = dice;
        }
      }
      if (localExact) break;
    }

    if (localBest < 0.85) continue;

    // Guard against merging distinct people with identical names via birth/death conflict check
    const eBirth = extractYearFromText(ex.birth_info);
    const eDeath = extractYearFromText(ex.death_info);
    if (cBirth && eBirth && Math.abs(cBirth - eBirth) > 5) {
      conflictReason = `تعارض في سنة الميلاد (${cBirth} مقابل ${eBirth}) — لم يتم الدمج منعاً لخلط شخصيتين.`;
      continue;
    }
    if (cDeath && eDeath && Math.abs(cDeath - eDeath) > 5) {
      conflictReason = `تعارض في سنة الوفاة (${cDeath} مقابل ${eDeath}) — لم يتم الدمج منعاً لخلط شخصيتين.`;
      continue;
    }

    if (localBest > bestScore || (localExact && !bestExact)) {
      bestScore = localBest;
      bestExact = localExact;
      best = { id: ex.id, full_name: ex.full_name, slug: ex.slug };
    }
  }

  return {
    exact: bestExact,
    score: Number(bestScore.toFixed(2)),
    conflictReason: best ? undefined : conflictReason,
    matched: best,
  };
}

/**
 * Classifies a figure's geographic/cultural scope conservatively from country/nationality text.
 */
export function inferOriginScope(text: string): FigureOriginScope {
  const norm = normalizeForSearchComparison(text || '');
  if (!norm) return 'global';

  if (
    norm.includes('عراق') ||
    norm.includes('iraq') ||
    norm.includes('بغداد') ||
    norm.includes('البصره') ||
    norm.includes('الموصل') ||
    norm.includes('النجف') ||
    norm.includes('كربلاء') ||
    norm.includes('السليمانيه') ||
    norm.includes('اربيل') ||
    norm.includes('كردستان') ||
    norm.includes('العباسي') ||
    norm.includes('بابل') ||
    norm.includes('اشور') ||
    norm.includes('سومر')
  ) {
    return 'iraqi';
  }

  const arabTokens = [
    'مصر', 'egypt', 'سوريا', 'syria', 'لبنان', 'lebanon', 'فلسطين', 'palestin',
    'الاردن', 'jordan', 'السعوديه', 'saudi', 'اليمن', 'yemen', 'الكويت', 'kuwait',
    'البحرين', 'bahrain', 'الامارات', 'emirat', 'قطر', 'qatar', 'عمان', 'oman',
    'المغرب', 'morocc', 'تونس', 'tunisi', 'الجزائر', 'algeria', 'ليبيا', 'libya',
    'السودان', 'sudan', 'موريتانيا', 'mauritani', 'الاندلس', 'andalus', 'عربي', 'arab',
    'شام', 'اموي', 'جاهلي', 'حجاز', 'نجد', 'قرطبه', 'دمشق', 'القاهره', 'بيروت', 'القدس',
  ];
  if (arabTokens.some((tok) => norm.includes(tok))) {
    return 'arab';
  }

  return 'global';
}

/**
 * Infers one or more FigureCategoryId values from an Arabic/English bio or role description.
 */
export function inferFigureCategories(text: string): FigureCategoryId[] {
  const lower = (text || '').toLowerCase();
  const found = new Set<FigureCategoryId>();

  if (/شاعر|شاعرة|poet|قصيد|ديوان/.test(lower)) found.add('poetry');
  if (/روائي|أديب|كاتب|قاص|مسرحي|مؤلف|novelist|writer|author|literat/.test(lower)) found.add('literature');
  if (/فيلسوف|مفكر|عالم كلام|فلسف|philosoph|thinker/.test(lower)) found.add('philosophy');
  if (/عالم|باحث|فيزيائي|كيميائي|رياضي|طبيب|مهندس|فلكي|scient|research|physic|chemist|mathematic|physician|astronom/.test(lower)) found.add('science');
  if (/سياسي|وزير|رئيس|برلماني|دبلوماسي|سفير|politician|president|prime minister|minister|diplomat/.test(lower)) found.add('politics');
  if (/مؤرخ|تاريخي|أثاري|آثار|historian|archaeolog/.test(lower)) found.add('historian');
  if (/ملك|خليفة|قائد عسكري|إمبراطور|سلطان|ثائر|بطل|حاكم|historical|king|caliph|emperor|sultan|ruler/.test(lower)) found.add('history');
  if (/فنان|تشكيلي|رسام|نحات|موسيقي|ملحن|مغني|خطاط|painter|sculptor|artist|musician|composer|singer/.test(lower)) found.add('arts');
  if (/مخرج|ممثل|سينما|مسرحي|director|actor|actress|filmmaker/.test(lower)) found.add('cinema');
  if (/صحفي|إعلامي|مراسل|محرر|journalist|reporter|broadcaster/.test(lower)) found.add('journalism');
  if (/مثقف|ناقد|أكاديمي|أستاذ|مترجم|ناشر|cultural|critic|academic|translator|educator/.test(lower)) found.add('culture');
  if (/قائد|زعيم|مصلح|ناشط|شخصية عامة|leader|reformer|activist|statesman/.test(lower)) found.add('leadership');

  if (found.size === 0) found.add('other');
  return Array.from(found);
}
