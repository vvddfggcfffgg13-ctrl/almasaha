/**
 * Shared configuration, domain constants, Arabic normalization, duplicate
 * matching, rights classification, and verse/hemistich parsing for ALMASAHA's
 * independent Poets Encyclopedia (`الشعراء`).
 *
 * IMPORTANT:
 * - Strictly independent from the existing Figures (`iraqi-arab-figures`) section.
 * - Preserves Iraqi & Kurdish-Arabic script letters: گ چ ژ پ
 */

export const POET_ERAS = [
  'العصر الجاهلي',
  'صدر الإسلام',
  'العصر الأموي',
  'العصر العباسي',
  'الأندلس',
  'العصور اللاحقة',
  'العصر الحديث',
  'العصر المعاصر',
  'غير محدد',
] as const;

export type PoetEra = (typeof POET_ERAS)[number];

export const POET_COUNTRIES = [
  'العراق',
  'سوريا',
  'لبنان',
  'فلسطين',
  'مصر',
  'الأردن',
  'السعودية',
  'اليمن',
  'الكويت',
  'البحرين',
  'الإمارات',
  'قطر',
  'عُمان',
  'المغرب',
  'تونس',
  'الجزائر',
  'ليبيا',
  'السودان',
  'موريتانيا',
  'الأندلس',
  'شبه الجزيرة العربية',
  'بلاد الشام',
  'غير محدد',
] as const;

export const POET_SCHOOLS = [
  'القصيدة العمودية الكلاسيكية',
  'الإحياء والبعث',
  'مدرسة الديوان',
  'أبولو',
  'المهجر',
  'الشعر الحر / التفعيلة',
  'قصيدة النثر',
  'الشعر الشعبي العراقي',
  'الموشحات الأندلسية',
  'الشعر الصوفي',
  'الشعر المعاصر',
  'غير محدد',
] as const;

export const POEM_IMPORT_TYPES = [
  'قصيدة عمودية',
  'شعر حر',
  'قصيدة نثر',
  'موشح',
  'مقطوعة',
  'رباعيات',
  'غير محدد',
] as const;

export const POEM_IMPORT_THEMES = [
  'الغزل',
  'الرثاء',
  'المدح',
  'الهجاء',
  'الحكمة',
  'الفخر',
  'الوطنية',
  'الوجدانيات',
  'الفلسفة',
  'الطبيعة',
  'الوصف',
  'التصوف',
  'غير محدد',
] as const;

export type PoetStatus = 'draft' | 'in_review' | 'published' | 'archived';

export type RightsStatus =
  | 'public_domain'
  | 'open_licensed'
  | 'licensed'
  | 'permission_granted'
  | 'user_supplied'
  | 'original'
  | 'unknown'
  | 'needs_review'
  | 'permission_required'
  | 'restricted';

export const RIGHTS_STATUS_META: Record<
  RightsStatus,
  { label: string; tone: string; allowFullAutoImport: boolean; allowFullTextPublish: boolean; description: string }
> = {
  public_domain: {
    label: 'ملكية عامة / تراثي مسموح',
    tone: 'text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'نص تراثي كلاسيكي خارج مدة الحماية الفكرية (مع مراجعة التحقيق والإسناد الداخلي).',
  },
  licensed: {
    label: 'مرخّص',
    tone: 'text-sky-800 dark:text-sky-200 border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'مادة مرخّصة بوثيقة أو ترخيص موثّق مع حفظ رابط الترخيص وتاريخ التحقق.',
  },
  open_licensed: {
    label: 'مرخّص مفتوح (مع إسناد)',
    tone: 'text-sky-800 dark:text-sky-200 border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'مادة برخصة مفتوحة موثّقة مثل CC BY-SA 4.0 مع حفظ رابط المصدر.',
  },
  permission_granted: {
    label: 'بإذن صريح',
    tone: 'text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'حصلت المجلة على إذن مباشر وموثّق من صاحب الحقوق أو ورثته.',
  },
  user_supplied: {
    label: 'مقدّم من المستخدم (بإقرار صلاحية)',
    tone: 'text-teal-800 dark:text-teal-200 border-teal-300 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'نص مقدّم من الأدمن أو المساهم مع تأكيد صلاحية الاستخدام والنشر.',
  },
  original: {
    label: 'عمل أصلي / تصريح مباشر',
    tone: 'text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25',
    allowFullAutoImport: true,
    allowFullTextPublish: true,
    description: 'مادة أصلية أو مرسلة للمجلة بموافقة صاحبها.',
  },
  unknown: {
    label: 'حقوق غير معروفة (مسودة فقط)',
    tone: 'text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25',
    allowFullAutoImport: false,
    allowFullTextPublish: false,
    description: 'يُحفظ كمسودة مع البيانات الوصفية ورابط المصدر دون حذف، ويُمنع نشر النص الكامل حتى التحقق من الحقوق.',
  },
  needs_review: {
    label: 'يحتاج مراجعة حقوق',
    tone: 'text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25',
    allowFullAutoImport: false,
    allowFullTextPublish: false,
    description: 'غير مؤكد قانونياً (وفاة غير موثقة أو مصدر حديث). يجب التحقق قبل النشر الكامل.',
  },
  permission_required: {
    label: 'يتطلب إذناً (مسودة وصفية فقط)',
    tone: 'text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25',
    allowFullAutoImport: false,
    allowFullTextPublish: false,
    description: 'شاعر حديث أو معاصر مشمول بحقوق النشر — يُسمح بحفظ بيانات القصيدة ومصدرها كمسودة دون نشر النص الكامل.',
  },
  restricted: {
    label: 'مقيّد بحقوق النشر',
    tone: 'text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25',
    allowFullAutoImport: false,
    allowFullTextPublish: false,
    description: 'محتوى محمي ومقيّد — يُمنع نشر النص الكامل، ويمكن حفظ البطاقة الوصفية ورابط المصدر فقط.',
  },
};

export function normalizeRightsStatus(raw?: string | null): RightsStatus {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'public_domain') return 'public_domain';
  if (s === 'licensed') return 'licensed';
  if (s === 'open_licensed') return 'open_licensed';
  if (s === 'permission_granted') return 'permission_granted';
  if (s === 'user_supplied') return 'user_supplied';
  if (s === 'original') return 'original';
  if (s === 'restricted' || s === 'copyrighted') return 'restricted';
  if (s === 'permission_required') return 'permission_required';
  if (s === 'needs_review') return 'needs_review';
  return 'unknown';
}

export function isPublishableRightsStatus(raw?: string | null): boolean {
  const status = normalizeRightsStatus(raw);
  return RIGHTS_STATUS_META[status].allowFullTextPublish;
}

export function isRestrictedFullTextRights(raw?: string | null): boolean {
  return !isPublishableRightsStatus(raw);
}

export interface PoetRecord {
  id: string;
  slug: string;
  full_name: string;
  english_name?: string;
  normalized_name: string;
  short_bio: string;
  literary_biography: string;
  era: string;
  country: string;
  birth_info: string;
  death_info: string;
  poetic_school: string;
  notable_works: string[];
  extra_info: Record<string, string>;
  avatar_url: string | null;
  status: PoetStatus;
  source_name: string | null;
  source_url: string | null;
  source_ref: string | null;
  rights_status: RightsStatus;
  rights_note: string | null;
  verified: boolean;
  portrait_status?: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights';
  portrait_source_name?: string | null;
  portrait_source_url?: string | null;
  portrait_license?: string | null;
  portrait_library_id?: string | null;
  figure_id?: string | null;
  origin_scope?: 'iraqi' | 'arab' | 'global';
  aliases?: string[];
  awards?: string[];
  needs_update?: boolean;
  last_synced_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  published_poems_count?: number;
  linked_figure_slug?: string | null;
  // Migration 016 — Rich literary profile & completeness
  literary_name?: string;
  birth_place?: string;
  death_place?: string;
  early_life?: string;
  education?: string;
  social_literary_life?: string;
  poetic_beginnings?: string;
  development_stages?: string;
  style_characteristics?: string;
  themes_covered?: string[];
  literary_status?: string;
  era_context?: string;
  milestones?: string[];
  timeline?: Array<{ year: string; title: string; description?: string }>;
  identity_reviewed?: boolean;
  completeness_score?: number;
  missing_fields?: string[];
  last_enriched_at?: string | null;
}

export interface PoetImportBatchLogEntry {
  name: string;
  status: 'imported' | 'duplicate_skipped' | 'needs_review' | 'failed';
  reason: string;
  poetId?: string;
  at: string;
}

export interface PoetImportBatch {
  id: string;
  query: string;
  source: string;
  total: number;
  processed: number;
  succeeded: number;
  skipped_duplicates: number;
  needs_review: number;
  failed: number;
  cursor: number;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  items_queue: Array<Record<string, unknown>>;
  items_log: PoetImportBatchLogEntry[];
  created_at: string;
  updated_at: string;
}

export interface ExternalPoetCandidate {
  source: 'aldiwan' | 'wikipedia_ar' | 'manual_paste';
  sourceLabel: string;
  sourceRef: string;
  sourceUrl?: string;
  fullName: string;
  englishName?: string;
  matchScore?: number;
  matchTier?: 'exact' | 'variant';
  shortBio: string;
  literaryBiography: string;
  era: string;
  country: string;
  birthInfo: string;
  deathInfo: string;
  poeticSchool: string;
  notableWorks: string[];
  extraInfo: Record<string, string>;
  rightsStatus: RightsStatus;
  rightsNote: string;
  license?: string;
  portraitUrl?: string | null;
  portraitThumbUrl?: string | null;
  portraitSourceName?: string | null;
  portraitSourceUrl?: string | null;
  portraitLicense?: string | null;
  portraitStatus?: 'existing' | 'fetched' | 'pending_verification' | 'not_found' | 'needs_review' | 'unavailable_rights';
}

export interface ExternalPoemCandidate {
  source: 'aldiwan' | 'manual_paste';
  sourceRef: string;
  sourceUrl?: string;
  title: string;
  poetName: string;
  era?: string;
  poemType?: string;
  meter?: string;
  theme?: string;
  versesRaw: string;
  hemistichPairs: Array<{ first: string; second: string }>;
  rightsStatus: RightsStatus;
  rightsNote: string;
  allowFullImport: boolean;
}

export interface PoemImportBatchLogEntry {
  title: string;
  poetName: string;
  status: 'imported' | 'duplicate_skipped' | 'attribution_mismatch' | 'blocked_rights' | 'failed';
  reason: string;
  articleId?: string;
  at: string;
}

export interface PoemImportBatch {
  id: string;
  query: string;
  source: string;
  batch_size: number;
  total: number;
  processed: number;
  succeeded: number;
  skipped_duplicates: number;
  attribution_warnings: number;
  blocked_rights: number;
  failed: number;
  cursor: number;
  status: 'pending' | 'running' | 'paused' | 'completed' | 'failed';
  filters: Record<string, string>;
  items_queue: Array<Record<string, unknown>>;
  items_log: PoemImportBatchLogEntry[];
  created_at: string;
  updated_at: string;
}

/**
 * Normalizes an Arabic poet name for deduplication & search while preserving
 * Iraqi/Persian letters (گ چ ژ پ).
 */
export function normalizePoetName(raw: string): string {
  return (raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip harakat & tatweel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[ؤئ]/g, 'ء')
    .replace(/[^\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFFa-zA-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Creates a clean URL slug that supports Arabic and Latin text cleanly.
 */
export function slugifyPoetName(name: string): string {
  const base = (name || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 72);
  return base || `poet-${Date.now().toString(36)}`;
}

/**
 * Strict Arabic poet name matcher for search relevance.
 * Normalizes harmless Arabic spelling variants (hamza, ta marbuta, alif maqsura,
 * diacritics, Persian yeh/kaf ONLY for comparison — NEVER mutating stored display text).
 * Returns score 1.0 for exact match, 0.85..0.99 for strong spelling variant/complete name match,
 * and rejects unrelated candidates with single-token overlap.
 */
export function normalizeForSearchComparison(raw: string): string {
  return normalizePoetName(raw)
    .replace(/\u06CC/g, 'ي') // Persian yeh only inside search comparison
    .replace(/\u06A9/g, 'ك') // Persian kaf only inside search comparison
    .replace(/\s+/g, ' ')
    .trim();
}

export function scorePoetNameMatch(
  query: string,
  candidateName: string
): { score: number; tier: 'exact' | 'variant' | 'unrelated'; accepted: boolean } {
  const qNorm = normalizeForSearchComparison(query);
  const cNorm = normalizeForSearchComparison(candidateName).replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!qNorm || !cNorm) return { score: 0, tier: 'unrelated', accepted: false };

  if (qNorm === cNorm) {
    return { score: 1, tier: 'exact', accepted: true };
  }

  const qTokens = qNorm.split(' ').filter((t) => t.length > 1);
  const cTokens = cNorm.split(' ').filter((t) => t.length > 1);
  if (qTokens.length === 0 || cTokens.length === 0) {
    return { score: 0, tier: 'unrelated', accepted: false };
  }

  // Strip common Arabic leading "ال" for comparison only
  const stripAl = (t: string) => (t.length > 3 && t.startsWith('ال') ? t.slice(2) : t);
  const qSet = new Set(qTokens.map(stripAl));
  const cSet = new Set(cTokens.map(stripAl));

  if (qSet.size === cSet.size && [...qSet].every((t) => cSet.has(t))) {
    return { score: 0.98, tier: 'variant', accepted: true };
  }

  // Require high coverage of query tokens; reject partial 1-token overlaps for multi-word queries
  let matchedCount = 0;
  for (const qt of qSet) {
    if (cSet.has(qt)) matchedCount += 1;
  }
  const recall = matchedCount / qSet.size;
  const precision = matchedCount / cSet.size;
  const dice = (2 * matchedCount) / (qSet.size + cSet.size);

  if (qSet.size >= 2 && matchedCount < qSet.size) {
    // Allow minor spelling difference on ONE token when at least 2 tokens match exactly
    // and dice similarity stays strong
    if (matchedCount >= 2 && recall >= 0.66 && dice >= 0.78) {
      return { score: Number(dice.toFixed(2)), tier: 'variant', accepted: true };
    }
    return { score: Number(dice.toFixed(2)), tier: 'unrelated', accepted: false };
  }

  if (recall === 1 && (qSet.size === 1 ? precision >= 0.5 : dice >= 0.78)) {
    return { score: Number(Math.max(0.85, dice).toFixed(2)), tier: 'variant', accepted: true };
  }

  return { score: Number(dice.toFixed(2)), tier: 'unrelated', accepted: false };
}

/**
 * Checks whether a candidate name matches or closely resembles an existing poet.
 */
export function matchPoetDuplicate(
  candidateName: string,
  existingPoets: Array<{ id: string; full_name: string; normalized_name?: string; slug: string }>
): { exact: boolean; score: number; matched: { id: string; full_name: string; slug: string } | null } {
  const target = normalizePoetName(candidateName);
  if (!target) return { exact: false, score: 0, matched: null };

  const targetTokens = new Set(target.split(' ').filter((t) => t.length > 1));
  let bestScore = 0;
  let best: { id: string; full_name: string; slug: string } | null = null;

  for (const poet of existingPoets) {
    const norm = poet.normalized_name || normalizePoetName(poet.full_name);
    if (!norm) continue;
    if (norm === target) {
      return { exact: true, score: 1, matched: { id: poet.id, full_name: poet.full_name, slug: poet.slug } };
    }
    const tokens = new Set(norm.split(' ').filter((t) => t.length > 1));
    if (tokens.size === 0 || targetTokens.size === 0) continue;
    let overlap = 0;
    for (const t of targetTokens) {
      if (tokens.has(t)) overlap += 1;
    }
    const score = (2 * overlap) / (targetTokens.size + tokens.size);
    if (score > bestScore) {
      bestScore = score;
      best = { id: poet.id, full_name: poet.full_name, slug: poet.slug };
    }
  }

  return {
    exact: false,
    score: bestScore,
    matched: bestScore >= 0.72 ? best : null,
  };
}

export interface ExistingPoemRef {
  id: string;
  title: string;
  poet_name?: string | null;
  body_text?: string | null;
  slug?: string;
}

/**
 * Detects duplicate poems by normalized title + poet OR matching opening verses.
 */
export function detectDuplicatePoem(
  title: string,
  poetName: string,
  bodyText: string,
  existingPoems: ExistingPoemRef[]
): { duplicate: boolean; matched?: ExistingPoemRef; reason?: string } {
  const normTitle = normalizeForSearchComparison(title);
  const normPoet = normalizeForSearchComparison(poetName);
  const normOpening = normalizeForSearchComparison((bodyText || '').split('\n').slice(0, 2).join(' ')).slice(0, 80);

  for (const ex of existingPoems) {
    const exTitle = normalizeForSearchComparison(ex.title);
    const exPoet = normalizeForSearchComparison(ex.poet_name || '');
    const exOpening = normalizeForSearchComparison((ex.body_text || '').split('\n').slice(0, 2).join(' ')).slice(0, 80);

    if (normTitle && exTitle && normTitle === exTitle) {
      if (!normPoet || !exPoet || scorePoetNameMatch(normPoet, exPoet).accepted) {
        return {
          duplicate: true,
          matched: ex,
          reason: `قصيدة مطابقة موجودة مسبقاً بعنوان «${ex.title}».`,
        };
      }
    }
    if (normOpening.length >= 24 && exOpening.length >= 24 && normOpening === exOpening) {
      if (!normPoet || !exPoet || scorePoetNameMatch(normPoet, exPoet).accepted) {
        return {
          duplicate: true,
          matched: ex,
          reason: `مطلع الأبيات مطابق لقصيدة موجودة مسبقاً بعنوان «${ex.title}».`,
        };
      }
    }
  }
  return { duplicate: false };
}

/**
 * Detects attribution mismatch (اختلاف نسب القصيدة) when a poem title or opening verse
 * already exists in the magazine attributed to a DIFFERENT poet.
 */
export function detectPoemAttributionMismatch(
  title: string,
  poetName: string,
  existingPoems: ExistingPoemRef[]
): { mismatch: boolean; existingPoetName?: string; existingTitle?: string; reason?: string } {
  const normTitle = normalizeForSearchComparison(title);
  const normPoet = normalizeForSearchComparison(poetName);
  if (!normTitle || !normPoet || normPoet === 'شاعر غير محدد') return { mismatch: false };

  for (const ex of existingPoems) {
    const exTitle = normalizeForSearchComparison(ex.title);
    const exPoet = normalizeForSearchComparison(ex.poet_name || '');
    if (!exTitle || !exPoet || exPoet === 'شاعر غير محدد') continue;
    if (normTitle === exTitle && !scorePoetNameMatch(normPoet, exPoet).accepted) {
      return {
        mismatch: true,
        existingPoetName: ex.poet_name || '',
        existingTitle: ex.title,
        reason: `تنبيه اختلاف نسب القصيدة: توجد قصيدة بنفس العنوان «${ex.title}» منسوبة إلى «${ex.poet_name}» بينما الاستيراد ينسبها إلى «${poetName}».`,
      };
    }
  }
  return { mismatch: false };
}

const CLASSICAL_ERAS = new Set([
  'العصر الجاهلي',
  'صدر الإسلام',
  'العصر الأموي',
  'العصر العباسي',
  'الأندلس',
  'العصور اللاحقة',
]);

/**
 * Classifies poetry copyright/republishing status conservatively.
 * Never auto-approves modern or contemporary full texts.
 */
export function classifyPoemRights(input: {
  era?: string;
  deathYearGregorian?: number | null;
  explicitLicense?: 'public_domain' | 'open_licensed' | 'original' | 'permission_required';
}): { status: RightsStatus; note: string; allowFullImport: boolean } {
  if (input.explicitLicense === 'original') {
    return {
      status: 'original',
      note: 'عمل أصلي أو منشور بتصريح مباشر.',
      allowFullImport: true,
    };
  }
  if (input.explicitLicense === 'open_licensed') {
    return {
      status: 'open_licensed',
      note: 'مرخّص برخصة مفتوحة موثّقة مع حفظ الإسناد الداخلي.',
      allowFullImport: true,
    };
  }
  if (input.explicitLicense === 'permission_required') {
    return {
      status: 'permission_required',
      note: 'يتطلب إذناً كتابياً من صاحب الحقوق — يُمنع الاستيراد التلقائي للنص الكامل.',
      allowFullImport: false,
    };
  }

  const currentYear = new Date().getFullYear();
  if (typeof input.deathYearGregorian === 'number' && Number.isFinite(input.deathYearGregorian)) {
    // Conservative rule: 70+ years after death for classical public domain
    if (currentYear - input.deathYearGregorian >= 70) {
      return {
        status: 'public_domain',
        note: `تراث/ملكية عامة (مضى أكثر من 70 عاماً على الوفاة عام ${input.deathYearGregorian}). يُرجى مراجعة التحقيق والإسناد الداخلي.`,
        allowFullImport: true,
      };
    }
    return {
      status: 'permission_required',
      note: `محمي بحقوق النشر (سنة الوفاة: ${input.deathYearGregorian}). يُمنع استيراد النص الكامل تلقائياً دون إذن.`,
      allowFullImport: false,
    };
  }

  const era = (input.era || '').trim();
  if (CLASSICAL_ERAS.has(era)) {
    return {
      status: 'public_domain',
      note: `نص كلاسيكي من ${era} (ملكية عامة مبدئياً). يُحفظ رابط المصدر داخلياً للمراجعة.`,
      allowFullImport: true,
    };
  }

  if (era === 'العصر المعاصر' || era === 'العصر الحديث') {
    return {
      status: 'permission_required',
      note: `قصيدة من ${era}: قد تكون خاضعة لحقوق النشر. أرفق تصريحاً أو اقتصر على تعريف وتوثيق مقتطف قصير.`,
      allowFullImport: false,
    };
  }

  return {
    status: 'needs_review',
    note: 'العصر أو سنة الوفاة غير مؤكدة — يتطلب مراجعة حقوق يدوية قبل اعتماد النص الكامل.',
    allowFullImport: false,
  };
}

/**
 * Parses pasted/imported poem verses into structured hemistich pairs (`صدر` / `عجز`)
 * while strictly preserving Iraqi Arabic letters (`گ چ ژ پ`) and diacritics.
 */
export function parseImportedPoemText(rawText: string): {
  versesRaw: string;
  hemistichPairs: Array<{ first: string; second: string }>;
  formattedBody: string;
} {
  const normalizedLines = (rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const pairs: Array<{ first: string; second: string }> = [];
  const formattedLines: string[] = [];

  for (const line of normalizedLines) {
    // Common Arabic hemistich separators: ***, ..., ||, tabs, double spaces around em-dash/slash
    const splitMatch = line.split(/\s*(?:\*{2,}|…{1,}|\.{3,}|\|{1,2}|—|–|\t+)\s*/);
    if (splitMatch.length === 2 && splitMatch[0].trim() && splitMatch[1].trim()) {
      const first = splitMatch[0].trim();
      const second = splitMatch[1].trim();
      pairs.push({ first, second });
      formattedLines.push(`${first} ... ${second}`);
    } else {
      pairs.push({ first: line, second: '' });
      formattedLines.push(line);
    }
  }

  return {
    versesRaw: normalizedLines.join('\n'),
    hemistichPairs: pairs,
    formattedBody: formattedLines.join('\n'),
  };
}
