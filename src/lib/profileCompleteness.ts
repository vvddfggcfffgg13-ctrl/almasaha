/**
 * Internal profile completeness scoring, missing-fields reporting,
 * non-destructive merge rules, and expanded Arabic/global poem theme taxonomy
 * for ALMASAHA's Poets and Figures encyclopedias.
 *
 * Principles:
 * - Zero fabricated data: empty fields simply lower completeness & enter `missingFields`.
 * - Non-destructive enrichment: NEVER overwrite curated non-empty fields or downgrade `published`.
 */

export interface TimelineEntry {
  year: string;
  title: string;
  description?: string;
}

export interface PositionEntry {
  title: string;
  period?: string;
  organization?: string;
}

export interface CompletenessReport {
  score: number; // 0-100
  filledCount: number;
  totalCount: number;
  missingFields: string[];
  isComplete: boolean;
}

function hasText(val: unknown): boolean {
  return typeof val === 'string' && val.trim().length > 0;
}

function hasArray(val: unknown): boolean {
  return Array.isArray(val) && val.length > 0;
}

/* ==================== FIGURE COMPLETENESS (25-FIELD MODEL) ==================== */

export function computeFigureCompleteness(
  figure: Record<string, unknown>,
  savedWorksCount = 0
): CompletenessReport {
  const checks: Array<{ key: string; weight: number; ok: boolean }> = [
    { key: 'الاسم الكامل', weight: 6, ok: hasText(figure.full_name) },
    { key: 'الاسم الأصلي/الإنجليزي', weight: 3, ok: hasText(figure.english_name) || hasText(figure.original_name) },
    { key: 'الألقاب والأسماء البديلة', weight: 2, ok: hasArray(figure.aliases) },
    { key: 'صورة شخصية حقيقية', weight: 8, ok: hasText(figure.avatar_url) },
    { key: 'تاريخ الميلاد', weight: 4, ok: hasText(figure.birth_info) },
    { key: 'مكان الميلاد', weight: 3, ok: hasText(figure.birth_place) },
    { key: 'الجنسية', weight: 4, ok: hasText(figure.nationality) },
    { key: 'التخصص والمهنة', weight: 5, ok: hasText(figure.primary_role) },
    { key: 'التصنيف الرئيسي والفرعي', weight: 6, ok: hasText(figure.primary_category) && figure.primary_category !== 'misc' },
    { key: 'النبذة التعريفية', weight: 5, ok: hasText(figure.short_bio) },
    { key: 'السيرة الذاتية المفصلة', weight: 10, ok: hasText(figure.biography) && String(figure.biography).trim().length >= 120 },
    { key: 'النشأة والطفولة', weight: 4, ok: hasText(figure.early_life) },
    { key: 'التعليم والدراسة', weight: 4, ok: hasText(figure.education) },
    { key: 'المسيرة المهنية', weight: 5, ok: hasText(figure.career) },
    { key: 'المحطات المهمة', weight: 4, ok: hasArray(figure.milestones) },
    { key: 'المناصب والمسؤوليات', weight: 3, ok: hasArray(figure.positions) },
    { key: 'الإنجازات', weight: 5, ok: hasArray(figure.achievements) },
    { key: 'المؤلفات والأعمال', weight: 8, ok: savedWorksCount > 0 || hasArray(figure.works) },
    { key: 'الجوائز والتكريمات', weight: 3, ok: hasArray(figure.awards) },
    { key: 'الأفكار والنظريات', weight: 3, ok: hasArray(figure.ideas_theories) },
    { key: 'التسلسل الزمني', weight: 5, ok: hasArray(figure.timeline) },
  ];

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earnedWeight = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.key);
  const filledCount = checks.filter((c) => c.ok).length;
  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  return {
    score,
    filledCount,
    totalCount: checks.length,
    missingFields,
    isComplete: score >= 75 && hasText(figure.full_name) && hasText(figure.biography) && (savedWorksCount > 0 || hasArray(figure.works)),
  };
}

/* ==================== POET COMPLETENESS ==================== */

export function computePoetCompleteness(
  poet: Record<string, unknown>,
  savedWorksCount = 0,
  savedPoemsCount = 0
): CompletenessReport {
  const checks: Array<{ key: string; weight: number; ok: boolean }> = [
    { key: 'الاسم الكامل', weight: 6, ok: hasText(poet.full_name) },
    { key: 'الاسم الأدبي أو الألقاب', weight: 3, ok: hasText(poet.literary_name) || hasArray(poet.aliases) },
    { key: 'صورة شخصية حقيقية', weight: 8, ok: hasText(poet.avatar_url) },
    { key: 'البلد / الجنسية', weight: 4, ok: hasText(poet.country) && poet.country !== 'غير محدد' },
    { key: 'تاريخ الميلاد', weight: 4, ok: hasText(poet.birth_info) },
    { key: 'مكان الميلاد', weight: 3, ok: hasText(poet.birth_place) },
    { key: 'العصر الشعري', weight: 4, ok: hasText(poet.era) && poet.era !== 'غير محدد' },
    { key: 'المدرسة الشعرية', weight: 4, ok: hasText(poet.poetic_school) && poet.poetic_school !== 'غير محدد' },
    { key: 'النبذة التعريفية', weight: 5, ok: hasText(poet.short_bio) },
    { key: 'السيرة الأدبية المفصلة', weight: 10, ok: hasText(poet.literary_biography) && String(poet.literary_biography).trim().length >= 120 },
    { key: 'النشأة والطفولة', weight: 3, ok: hasText(poet.early_life) },
    { key: 'التعليم والدراسة', weight: 3, ok: hasText(poet.education) },
    { key: 'بداية التجربة الشعرية', weight: 4, ok: hasText(poet.poetic_beginnings) },
    { key: 'الأسلوب والخصائص', weight: 4, ok: hasText(poet.style_characteristics) },
    { key: 'الموضوعات الشعرية', weight: 4, ok: hasArray(poet.themes_covered) },
    { key: 'الدواوين والمؤلفات', weight: 10, ok: savedWorksCount > 0 || hasArray(poet.notable_works) },
    { key: 'القصائد المرتبطة', weight: 10, ok: savedPoemsCount > 0 },
    { key: 'الجوائز والتكريمات', weight: 3, ok: hasArray(poet.awards) },
    { key: 'التسلسل الزمني', weight: 5, ok: hasArray(poet.timeline) },
    { key: 'المحطات الأدبية', weight: 3, ok: hasArray(poet.milestones) },
  ];

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earnedWeight = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);
  const missingFields = checks.filter((c) => !c.ok).map((c) => c.key);
  const filledCount = checks.filter((c) => c.ok).length;
  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  return {
    score,
    filledCount,
    totalCount: checks.length,
    missingFields,
    isComplete: score >= 75 && hasText(poet.full_name) && hasText(poet.literary_biography) && savedWorksCount > 0,
  };
}

/* ==================== EXPANDED POEM THEMES TAXONOMY ==================== */

export const POEM_THEMES_EXPANDED = [
  'الوطنية',
  'الوجدانية',
  'الغزلية',
  'الفلسفية',
  'السياسية',
  'الرثائية',
  'الاجتماعية',
  'الدينية',
  'الإنسانية',
  'الحكمة',
  'الفخر',
  'المدح',
  'الهجاء',
  'الطبيعة',
  'الوصف',
  'التصوف',
  'غير مصنفة',
] as const;

export type ExpandedPoemTheme = (typeof POEM_THEMES_EXPANDED)[number];

/**
 * Deterministic, rule-based poem theme classifier based strictly on poem title
 * and text (no AI fabrication). Returns `غير مصنفة` when signals are insufficient.
 */
export function classifyPoemTheme(title: string, text?: string | null): ExpandedPoemTheme {
  const sample = `${title || ''} ${(text || '').slice(0, 1200)}`.toLowerCase();
  const rules: Array<{ theme: ExpandedPoemTheme; pattern: RegExp }> = [
    { theme: 'الوطنية', pattern: /وطن|العراق|بغداد|فلسطين|القدس|ثورة|الحرية|بلادي|الشعب|أرض|وطني|patriot|homeland|nation/ },
    { theme: 'الرثائية', pattern: /رثاء|مرثية|شهيد|موت|قبر|بكاء|وداع|راحل|فقد|elegy|lament|mourning|farewell/ },
    { theme: 'الغزلية', pattern: /حب|عشق|حبيب|غزل|عينيك|قلب|شوق|غرام|فراق|قبلة|love|beloved|kiss|heart/ },
    { theme: 'الدينية', pattern: /الله|الرسول|محمد|النبي|صلاة|صلاتي|قرآن|إله|رمضان|كربلاء|الحسين|مناجاة|ابتهال|سبحان|دعاء|يا رب|رحمتك|هداي|god|prayer|heaven|divine/ },
    { theme: 'التصوف', pattern: /صوفي|تصوف|فناء|تجلي|وصال|عرش|مريد|mystic|sufi|eternal soul/ },
    { theme: 'السياسية', pattern: /سلطان|ملك|حكم|سياسة|ظلم|استبداد|دولة|جيش|حرب|سياسي|tyrant|war|empire|freedom/ },
    { theme: 'الاجتماعية', pattern: /فقير|خبز|جوع|يتيم|مرأة|مجتمع|ظلام|مدينة|ناس|طفل|poor|child|society|people/ },
    { theme: 'الفلسفية', pattern: /وجود|الزمن|عدم|معنى|روح|حياة|مصير|حقيقة|سؤال|فلسفة|existence|time|fate|truth|soul/ },
    { theme: 'الحكمة', pattern: /حكمة|صبر|دهر|عقل|حليم|تجارب|نصيحة|wisdom|patience|mind/ },
    { theme: 'الإنسانية', pattern: /إنسان|إنسانية|سلام|رحمة|أخوة|أمل|معاناة|humanity|peace|mercy|hope/ },
    { theme: 'الطبيعة', pattern: /مطر|ليل|فجر|شمس|بحر|نهر|دجلة|ورد|ربيع|شجر|سماء|spring|rain|wind|tree|river|night|winter/ },
    { theme: 'الوجدانية', pattern: /حنين|ألم|جرح|وحدة|غربة|دمع|ذكريات|تعب|longing|alone|tears|sorrow/ },
    { theme: 'الفخر', pattern: /فخر|مجد|سيف|خيل|عزم|شجاعة|نحن|أنا الذي|glory|sword|pride|honor/ },
    { theme: 'المدح', pattern: /مدح|كرم|جود|ثناء|أكرم|ممدوح|praise/ },
    { theme: 'الهجاء', pattern: /هجاء|ذم|عيب|جبن|خسة|satire/ },
    { theme: 'الوصف', pattern: /وصف|قصر|دار|نخيل|سفينة|جبل|description/ },
  ];
  for (const r of rules) {
    if (r.pattern.test(sample)) return r.theme;
  }
  return 'غير مصنفة';
}

/* ==================== NON-DESTRUCTIVE ENRICHMENT MERGE ==================== */

/**
 * Merges newly fetched text only when the existing field is empty or strictly
 * shorter placeholder text (never overwrites rich human-edited text).
 */
export function mergeTextField(existing: unknown, incoming: unknown, minGain = 40): string {
  const cur = typeof existing === 'string' ? existing.trim() : '';
  const inc = typeof incoming === 'string' ? incoming.trim() : '';
  if (!inc) return cur;
  if (!cur) return inc;
  // Never replace an established curated text unless existing is tiny stub (<50 chars) and incoming is much richer
  if (cur.length < 50 && inc.length >= cur.length + minGain) return inc;
  return cur;
}

export function mergeUniqueStringArray(existing: unknown, incoming: unknown, maxItems = 30): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (val: unknown) => {
    if (typeof val !== 'string') return;
    const clean = val.trim();
    if (!clean) return;
    const k = clean.toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(clean);
  };
  if (Array.isArray(existing)) existing.forEach(push);
  if (Array.isArray(incoming)) incoming.forEach(push);
  return out.slice(0, maxItems);
}

export function mergeTimelineEntries(existing: unknown, incoming: unknown): TimelineEntry[] {
  const map = new Map<string, TimelineEntry>();
  const add = (item: unknown) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const year = typeof obj.year === 'string' ? obj.year.trim() : String(obj.year || '').trim();
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    if (!title) return;
    const key = `${year}::${title.toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, { year, title, ...(description ? { description } : {}) });
    }
  };
  if (Array.isArray(existing)) existing.forEach(add);
  if (Array.isArray(incoming)) incoming.forEach(add);
  return Array.from(map.values()).sort((a, b) => {
    const ya = Number((a.year || '').match(/\d{3,4}/)?.[0] || 9999);
    const yb = Number((b.year || '').match(/\d{3,4}/)?.[0] || 9999);
    return ya - yb;
  });
}

export function mergePositionEntries(existing: unknown, incoming: unknown): PositionEntry[] {
  const map = new Map<string, PositionEntry>();
  const add = (item: unknown) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === 'string' ? obj.title.trim() : '';
    const period = typeof obj.period === 'string' ? obj.period.trim() : '';
    const organization = typeof obj.organization === 'string' ? obj.organization.trim() : '';
    if (!title) return;
    const key = `${title.toLowerCase()}::${period.toLowerCase()}`;
    if (!map.has(key)) {
      map.set(key, { title, ...(period ? { period } : {}), ...(organization ? { organization } : {}) });
    }
  };
  if (Array.isArray(existing)) existing.forEach(add);
  if (Array.isArray(incoming)) incoming.forEach(add);
  return Array.from(map.values()).slice(0, 20);
}
