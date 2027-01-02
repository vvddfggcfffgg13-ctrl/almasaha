export interface PoetryTypeOption {
  value: string;
  label: string;
  description: string;
}

/** Unified optional poem form selector (all 10 standard ALMASAHA forms, default: غير محدد) */
export const POEM_FORM_OPTIONS: PoetryTypeOption[] = [
  { value: 'غير محدد', label: 'غير محدد', description: 'بدون تحديد شكل شعري مسبق.' },
  { value: 'عمودي', label: 'الشعر العمودي', description: 'قصائد موزونة بشطرين (صدر وعجز) وقافية موحّدة.' },
  { value: 'تفعيلة', label: 'شعر التفعيلة', description: 'قصيدة قائمة على وحدة التفعيلة والإيقاع الداخلي.' },
  { value: 'حر', label: 'الشعر الحر', description: 'قصيدة حديثة متحررة من الشكل التقليدي.' },
  { value: 'قصيدة النثر', label: 'قصيدة النثر', description: 'نص شعري نثري يحتفظ بكثافته وإيقاعه الداخلي.' },
  { value: 'الشعر الشعبي', label: 'الشعر الشعبي', description: 'قصائد شعبية عراقية وعربية بلهجاتها الأصيلة.' },
  { value: 'الدارمي', label: 'الدارمي', description: 'بيت شعبي مكثّف من شطرين ذي وقع وجداني أو حكمي.' },
  { value: 'الأبوذية', label: 'الأبوذية', description: 'رباعية شعبية عراقية تقوم على الجناس وتُختم بشطر مميز.' },
  { value: 'الموشح', label: 'الموشح', description: 'فن شعري أندلسي وعربي متعدد الأدوار والأقفال.' },
  { value: 'الزجل', label: 'الزجل', description: 'شعر شعبي عربي غنائي متعدد القوالب والأوزان.' },
];

export type PoemLayoutMode =
  | 'vertical_couplets'
  | 'free_verse'
  | 'prose_poem'
  | 'folk_verse'
  | 'muwashshah'
  | 'default';

/** Returns the display layout mode for a poem form without rewriting any text */
export function getPoemLayoutMode(poetryType?: string | null): PoemLayoutMode {
  const t = (poetryType ?? '').trim();
  if (!t || t === 'غير محدد') return 'default';
  if (t === 'قصيدة النثر' || t === 'نثر' || t === 'نثرية') return 'prose_poem';
  if (t === 'الموشح' || t === 'موشح') return 'muwashshah';
  if (t === 'عمودي' || t === 'العمودي' || t === 'الشعر العمودي' || t === 'الشعر الشعبي العمودي') {
    return 'vertical_couplets';
  }
  if (
    t === 'تفعيلة' ||
    t === 'التفعيلة' ||
    t === 'شعر التفعيلة' ||
    t === 'شعر التفعيلة (الحر)' ||
    t === 'حر' ||
    t === 'شعر حر' ||
    t === 'الشعر الحر' ||
    t === 'الشعر الشعبي الحر'
  ) {
    return 'free_verse';
  }
  if (
    t.includes('شعبي') ||
    t.includes('دارمي') ||
    t.includes('أبوذية') ||
    t.includes('ابوذية') ||
    t.includes('زهيري') ||
    t.includes('نصاوي') ||
    t.includes('عتابة') ||
    t.includes('زجل')
  ) {
    return 'folk_verse';
  }
  return 'default';
}

/** Classical Arabic poetry forms unified cleanly for /poetry and the poetry editor */
export const CLASSICAL_POETRY_TYPES: PoetryTypeOption[] = [
  {
    value: 'غير محدد',
    label: 'غير محدد',
    description: 'قصيدة فصحى دون تحديد قالب إيقاعي مسبق.',
  },
  {
    value: 'عمودي',
    label: 'الشعر العمودي',
    description: 'قصائد موزونة بشطرين وقافية موحّدة.',
  },
  {
    value: 'تفعيلة',
    label: 'شعر التفعيلة',
    description: 'قصيدة قائمة على وحدة التفعيلة والإيقاع الداخلي وتنويع القافية.',
  },
  {
    value: 'حر',
    label: 'الشعر الحر',
    description: 'قصيدة حديثة متحررة من الشكل التقليدي.',
  },
  {
    value: 'قصيدة النثر',
    label: 'قصيدة النثر',
    description: 'نص شعري نثري متماسك يعتمد الصورة والإيقاع الداخلي.',
  },
  {
    value: 'الموشح',
    label: 'الموشح',
    description: 'قالب شعري عربي وأندلسي متعدد الأدوار والأقفال.',
  },
];

/** Legacy values mapped safely for filtering without mutating existing DB records */
export const LEGACY_TAFEELA_FREE_TYPES = new Set<string>([
  'تفعيلة',
  'التفعيلة',
  'الشعر الحر',
  'شعر حر',
  'حر',
  'شعر التفعيلة',
  'شعر التفعيلة (الحر)',
]);

/** Normalizes legacy classical poetic form names for UI display without defaulting empty values to عمودي */
export function normalizeClassicalPoetryForm(rawType?: string | null): string {
  const t = (rawType ?? '').trim();
  if (!t) return 'غير محدد';
  if (t === 'العمودي' || t === 'عمودي') return 'عمودي';
  if (t === 'حر' || t === 'شعر حر' || t === 'الشعر الحر') return 'حر';
  if (t === 'تفعيلة' || t === 'التفعيلة' || t === 'شعر التفعيلة') return 'تفعيلة';
  if (t === 'شعر التفعيلة (الحر)') return 'تفعيلة';
  return t;
}

/** Checks whether a stored poem poetry_type matches a filter value on /poetry */
export function matchesClassicalPoetryFilter(
  poemPoetryType: string | null | undefined,
  filterValue: string
): boolean {
  if (filterValue === 'all') return true;
  const raw = (poemPoetryType ?? '').trim();
  if (filterValue === 'غير محدد') {
    return !raw || raw === 'غير محدد';
  }
  if (!raw) return false;
  if (filterValue === 'شعر التفعيلة (الحر)') {
    return LEGACY_TAFEELA_FREE_TYPES.has(raw);
  }
  if (filterValue === 'حر') {
    return raw === 'حر' || raw === 'شعر حر' || raw === 'الشعر الحر';
  }
  if (filterValue === 'تفعيلة') {
    return raw === 'تفعيلة' || raw === 'التفعيلة' || raw === 'شعر التفعيلة' || raw === 'شعر التفعيلة (الحر)';
  }
  if (filterValue === 'عمودي') {
    return raw === 'عمودي' || raw === 'العمودي';
  }
  return raw === filterValue;
}

/** Iraqi & Arabic popular (vernacular) poetry forms for /iraqi-poetry */
export const IRAQI_POETRY_TYPES: PoetryTypeOption[] = [
  {
    value: 'الشعر الشعبي',
    label: 'الشعر الشعبي',
    description: 'قصائد شعبية عراقية وعربية بلهجاتها وأوزانها الأصيلة.',
  },
  {
    value: 'الشعر الشعبي العمودي',
    label: 'الشعر الشعبي العمودي',
    description: 'قصيدة موزونة على الأوزان الشعبية العراقية بشطرين (صدر وعجز) وقافية راسخة.',
  },
  {
    value: 'الشعر الشعبي الحر',
    label: 'الشعر الشعبي الحر',
    description: 'تشكيل شعبي معاصر يتحرر من التناظر التقليدي مع حفظ النبض العراقي والإيقاع.',
  },
  {
    value: 'الأبوذية',
    label: 'الأبوذية',
    description: 'رباعية عراقية شهيرة تقوم على الجناس في ثلاثة أشطر وتُختم بشطر على «يا/ة».',
  },
  {
    value: 'الدارمي',
    label: 'الدارمي',
    description: 'بيت شعبي مكثّف من شطرين يحمل خلاصة وجدانية أو حكمية أو غزلية لاذعة.',
  },
  {
    value: 'الزجل',
    label: 'الزجل',
    description: 'شعر شعبي عربي غنائي متعدد القوالب والأوزان.',
  },
  {
    value: 'الزهيري',
    label: 'الزهيري',
    description: 'سباعية عراقية عريقة ذات جناس مركّب ونَفَس سردي وإيقاعي متماسك.',
  },
  {
    value: 'النصاوي',
    label: 'النصاوي',
    description: 'قالب شعبي عراقي يتألف من وحدات قصيرة متقابلة ذات وقع غنائي ووجداني.',
  },
  {
    value: 'العتابة',
    label: 'العتابة',
    description: 'لون شعري عتابي شجيّ يعتمد الجناس وتختتم أبياته بنبرة حنين أو شكوى.',
  },
  {
    value: 'أخرى',
    label: 'أشكال شعبية أخرى',
    description: 'تجارب وقوالب عراقية وعربية محلية أخرى قابلة للتوسيع والتوثيق.',
  },
];

export const IRAQI_POETRY_TYPE_VALUES = new Set<string>(
  IRAQI_POETRY_TYPES.map((t) => t.value)
);

/** Authentic themes reflecting the breadth of Iraqi popular poetry */
export const IRAQI_POETRY_THEMES: string[] = [
  'وجداني',
  'غزلي',
  'وطني',
  'اجتماعي',
  'فلسفي',
  'حزين',
  'إنساني',
  'تجارب جديدة',
];

/** Key Iraqi vernacular letters often hard to find on mobile keyboards */
export const IRAQI_EXTRA_LETTERS: { char: string; label: string }[] = [
  { char: 'گ', label: 'كاف عراقية (گ)' },
  { char: 'چ', label: 'جيم مثلثة (چ)' },
  { char: 'ژ', label: 'زاي فارسية/عراقية (ژ)' },
  { char: 'پ', label: 'باء مثلثة (پ)' },
];

/**
 * Optional delimiter used to separate صدر (first hemistich) and عجز (second hemistich)
 * inside a single stored line without altering the database schema.
 */
export const HEMISTICH_SEPARATOR = '|||';

/** Category slug used in editorialCategories and Supabase `categories` table */
export const IRAQI_POETRY_CATEGORY_SLUG = 'iraqi-popular-poetry';

const NORMALIZED_IRAQI_KEYWORDS = [
  'الشعر الشعبي',
  'شعر شعبي عربي',
  'شعبي عراقي',
  'شعر شعبي',
  'قصيدة شعبية',
  'قصائد شعبية',
  'شعبي',
  'عامي',
  'شعر عامي',
  'لهجة عراقية',
  'أبوذية',
  'ابوذية',
  'الأبوذية',
  'الابوذية',
  'أبوذيات',
  'ابوذيات',
  'دارمي',
  'الدارمي',
  'دارميات',
  'زهيري',
  'الزهيري',
  'موال',
  'الموال',
  'هوسة',
  'هوسات',
  'نصاوي',
  'النصاوي',
  'عتابة',
  'العتابة',
  'زجل',
  'الزجل',
];

/**
 * Arabic combining diacritics & annotation marks stripped ONLY for reader-controlled display.
 * Preserves base Arabic letters, hamzas (أ إ آ ؤ ئ ء), Iraqi letters (گ چ ژ پ),
 * punctuation, line breaks, blank stanza lines, and `|||`.
 */
const ARABIC_DIACRITICS_REGEX =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED\u08D3-\u08FF]/g;

export function hasArabicDiacritics(text: string): boolean {
  if (!text) return false;
  ARABIC_DIACRITICS_REGEX.lastIndex = 0;
  return ARABIC_DIACRITICS_REGEX.test(text);
}

export function stripArabicDiacritics(text: string): string {
  if (!text) return text;
  ARABIC_DIACRITICS_REGEX.lastIndex = 0;
  return text.replace(ARABIC_DIACRITICS_REGEX, '');
}

/**
 * Determines whether a poem article belongs to the Iraqi Popular Poetry track
 * without modifying any stored records. Checks category slug first, then poetry_type, then tags.
 */
export function isIraqiPopularPoem(article: {
  kind?: string | null;
  poetry_type?: string | null;
  subtitle?: string | null;
  category?: { slug?: string | null; name_ar?: string | null } | null;
  tags?: { name?: string | null; name_ar?: string | null; slug?: string | null }[] | null;
}): boolean {
  if (article.kind !== 'poem') return false;

  const catSlug = (article.category?.slug ?? '').trim().toLowerCase();
  if (catSlug === IRAQI_POETRY_CATEGORY_SLUG || catSlug.includes('iraqi-popular') || catSlug.includes('popular-poetry')) {
    return true;
  }

  const catName = (article.category?.name_ar ?? '').trim();
  if (catName && (catName.includes('شعبي') || catName.includes('الشعبي') || catName.includes('عامي'))) {
    return true;
  }

  const pType = (article.poetry_type ?? '').trim();
  if (pType && IRAQI_POETRY_TYPE_VALUES.has(pType)) return true;

  if (pType) {
    const lowerType = pType.toLowerCase();
    if (NORMALIZED_IRAQI_KEYWORDS.some((kw) => lowerType.includes(kw.toLowerCase()))) {
      return true;
    }
  }

  const subtitle = (article.subtitle ?? '').trim();
  if (subtitle) {
    const lowerSub = subtitle.toLowerCase();
    if (
      lowerSub.includes('الشعر الشعبي') ||
      lowerSub.includes('شعر شعبي') ||
      lowerSub.includes('شعبي عراقي') ||
      lowerSub.includes('أبوذية') ||
      lowerSub.includes('ابوذية') ||
      lowerSub.includes('دارمي') ||
      lowerSub.includes('زهيري') ||
      lowerSub.includes('موال')
    ) {
      return true;
    }
  }

  if (Array.isArray(article.tags)) {
    for (const tag of article.tags) {
      const slug = (tag.slug ?? '').trim().toLowerCase();
      const name = (tag.name ?? tag.name_ar ?? '').trim();
      if (slug === IRAQI_POETRY_CATEGORY_SLUG || slug.includes('iraqi-popular') || slug.includes('popular-poetry')) {
        return true;
      }
      if (NORMALIZED_IRAQI_KEYWORDS.some((kw) => name.includes(kw))) return true;
    }
  }

  return false;
}

/** Alias covering Iraqi and Arabic popular/folk poetry */
export const isPopularPoem = isIraqiPopularPoem;

export type ParsedPoemLine =
  | { type: 'blank' }
  | { type: 'hemistich'; sadr: string; ajuz: string }
  | { type: 'single'; text: string };

/**
 * Parses a poem body verbatim — preserving every Iraqi letter (گ چ ژ پ), diacritic,
 * dialect word, and line break. NEVER normalizes or rewrites spelling.
 */
export function parsePoemLines(body: string): ParsedPoemLine[] {
  const normalizedNewlines = body.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalizedNewlines.split('\n');

  return rawLines.map((line) => {
    if (line.trim().length === 0) {
      return { type: 'blank' };
    }
    const sepIndex = line.indexOf(HEMISTICH_SEPARATOR);
    if (sepIndex !== -1) {
      const sadr = line.slice(0, sepIndex).trim();
      const ajuz = line.slice(sepIndex + HEMISTICH_SEPARATOR.length).trim();
      if (sadr && ajuz) {
        return { type: 'hemistich', sadr, ajuz };
      }
      return { type: 'single', text: (sadr || ajuz).replace(/\s+$/, '') };
    }
    return { type: 'single', text: line };
  });
}

/**
 * Produces a clean plain-text copy preserving exact line order, blank stanzas,
 * Iraqi letters, and spacing between صدر and عجز, with optional poet attribution.
 */
export function formatPoemForCopy(params: {
  title?: string | null;
  body: string;
  poetName?: string | null;
  poetryType?: string | null;
}): string {
  const lines = parsePoemLines(params.body);
  const formattedBody = lines
    .map((line) => {
      if (line.type === 'blank') return '';
      if (line.type === 'hemistich') return `${line.sadr}   …   ${line.ajuz}`;
      return line.text;
    })
    .join('\n')
    .trim();

  const headerParts: string[] = [];
  if (params.title?.trim()) headerParts.push(params.title.trim());
  if (params.poetName?.trim()) {
    const suffix = params.poetryType?.trim() ? ` (${params.poetryType.trim()})` : '';
    headerParts.push(`الشاعر: ${params.poetName.trim()}${suffix}`);
  }

  const parts: string[] = [];
  if (headerParts.length > 0) parts.push(headerParts.join('\n'));
  parts.push(formattedBody);
  parts.push('— من مجلة المساحة | ALMASAHA');

  return parts.join('\n\n');
}

/** Helper to check whether a poetry type is a classical form (including legacy aliases) */
export function isClassicalPoetryType(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
  if (!t) return false;
  if (t === 'العمودي' || LEGACY_TAFEELA_FREE_TYPES.has(t)) return true;
  return CLASSICAL_POETRY_TYPES.some((c) => c.value === t);
}

/** The 16 classical Arabic poetic meters (بحور الشعر الخليلية) */
export const ARABIC_METERS: string[] = [
  'الطويل',
  'المديد',
  'البسيط',
  'الوافر',
  'الكامل',
  'الهزج',
  'الرجز',
  'الرمل',
  'السريع',
  'المنسرح',
  'الخفيف',
  'المضارع',
  'المقتضب',
  'المجتث',
  'المتقارب',
  'المتدارك',
];

/** The 2 primary editorial poetry categories used across the magazine without new DB tables */
export const POETRY_SPECIALTIES = [
  'الشعر الفصيح',
  'الشعر الشعبي العراقي',
] as const;

export type PoetrySpecialty = (typeof POETRY_SPECIALTIES)[number];

/** Accepts legacy specialty labels stored in older seed/DB records before normalization */
export type RawPoetrySpecialty =
  | PoetrySpecialty
  | 'الشعر العمودي والبحور'
  | 'الشعر الحر وقصيدة النثر'
  | 'الشعر العمودي'
  | 'الشعر الحر';

const LEGACY_POETRY_SPECIALTY_MAP: Record<string, PoetrySpecialty> = {
  'الشعر الفصيح': 'الشعر الفصيح',
  'الشعر العمودي والبحور': 'الشعر الفصيح',
  'الشعر العمودي': 'الشعر الفصيح',
  'الشعر الحر وقصيدة النثر': 'الشعر الفصيح',
  'الشعر الحر': 'الشعر الفصيح',
  'شعر فصيح': 'الشعر الفصيح',
  'الشعر الشعبي العراقي': 'الشعر الشعبي العراقي',
  'شعر شعبي عراقي': 'الشعر الشعبي العراقي',
};

/** Maps any stored or legacy specialty string strictly into one of the 2 primary categories */
export function normalizePoetrySpecialty(raw?: string | null): PoetrySpecialty | undefined {
  const clean = (raw ?? '').trim();
  if (!clean) return undefined;
  return LEGACY_POETRY_SPECIALTY_MAP[clean];
}

/** Themes suggested for classical & modern poems (complements IRAQI_POETRY_THEMES) */
export const CLASSICAL_POETRY_THEMES: string[] = [
  'وجداني',
  'غزلي',
  'وطني',
  'اجتماعي',
  'فلسفي',
  'حزين',
  'إنساني',
  'تأملي',
  'رثاء',
  'حنين',
  'تجارب جديدة',
];

/** Classical metered form strictly limited to عمودي */
const CLASSICAL_METERED_TYPES = new Set<string>(['عمودي', 'العمودي']);

/** Forms with conventional rhyme/rawi metadata (excludes تفعيلة/حر/نثر/أخرى) */
const RHYMED_TYPES = new Set<string>([
  'عمودي',
  'العمودي',
  'الشعر الشعبي العمودي',
  'الأبوذية',
  'الدارمي',
  'الزهيري',
  'النصاوي',
  'العتابة',
]);

const VERTICAL_HEMISTICH_TYPES = new Set<string>([
  'عمودي',
  'العمودي',
  'الشعر الشعبي العمودي',
  'الأبوذية',
  'الدارمي',
  'الزهيري',
  'النصاوي',
  'العتابة',
]);

/** Show Arabic meter selector ONLY for classical vertical poems (عمودي) */
export function shouldShowMeter(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
  return CLASSICAL_METERED_TYPES.has(t);
}

/** Show rhyme / rawi inputs only for forms that conventionally use fixed rhyme */
export function shouldShowRhyme(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
  return RHYMED_TYPES.has(t);
}

/** Suggest hemistich divider (صدر وعجز) prominently for vertical / paired forms */
export function isVerticalHemistichType(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
  return VERTICAL_HEMISTICH_TYPES.has(t);
}

export interface PoemMetadata {
  poetName?: string;
  meter?: string;
  rhyme?: string;
  rawi?: string;
  theme?: string;
  specialty?: PoetrySpecialty;
  extraNote?: string;
}

/**
 * Parses human-readable poetry metadata stored in `articles.subtitle`
 * with full backward compatibility for existing plain subtitles (e.g. "شعر شعبي عراقي · وجداني").
 */
const INTERNAL_META_PATTERN = /(user_supplied|telegram_bot|مقد[ّ]?م من المحرر|مصدر داخلي|batch_import|import_token|rights_status)/i;

/** Removes internal/technical source or rights tags before displaying text to public readers. */
export function stripInternalMetadataText(raw?: string | null): string {
  const s = (raw ?? '').trim();
  if (!s) return '';
  if (INTERNAL_META_PATTERN.test(s)) return '';
  return s;
}

export function parsePoemMetaSubtitle(subtitle?: string | null): PoemMetadata {
  const raw = (subtitle ?? '').trim();
  if (!raw) return {};

  const parts = raw
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);

  const meta: PoemMetadata = {};
  const extraParts: string[] = [];

  for (const part of parts) {
    if (part.startsWith('الشاعر:')) {
      const value = part.slice('الشاعر:'.length).trim();
      if (value) meta.poetName = value;
    } else if (part.startsWith('البحر:')) {
      meta.meter = part.slice('البحر:'.length).trim();
    } else if (part.startsWith('القافية:')) {
      meta.rhyme = part.slice('القافية:'.length).trim();
    } else if (part.startsWith('الروي:')) {
      meta.rawi = part.slice('الروي:'.length).trim();
    } else if (part.startsWith('الموضوع:')) {
      meta.theme = part.slice('الموضوع:'.length).trim();
    } else if (part.startsWith('الاختصاص:')) {
      const value = part.slice('الاختصاص:'.length).trim();
      const normalized = normalizePoetrySpecialty(value);
      if (normalized) {
        meta.specialty = normalized;
      } else if (!INTERNAL_META_PATTERN.test(part)) {
        extraParts.push(part);
      }
    } else if (part === 'شعر شعبي عراقي') {
      if (!meta.specialty) meta.specialty = 'الشعر الشعبي العراقي';
    } else if (
      !meta.theme &&
      (IRAQI_POETRY_THEMES.includes(part) || CLASSICAL_POETRY_THEMES.includes(part))
    ) {
      meta.theme = part;
    } else if (!part.startsWith('الملكية:') && !INTERNAL_META_PATTERN.test(part)) {
      extraParts.push(part);
    }
  }

  if (extraParts.length > 0) {
    meta.extraNote = extraParts.join(' · ');
  }

  return meta;
}

/**
 * Serializes poetry metadata into a clean, readable Arabic subtitle string
 * (zero JSON/code leakage, fully compatible with existing `articles.subtitle` column).
 */
export function formatPoemMetaSubtitle(meta: PoemMetadata): string {
  const parts: string[] = [];
  if (meta.poetName?.trim()) parts.push(`الشاعر: ${meta.poetName.trim()}`);
  if (meta.meter?.trim()) parts.push(`البحر: ${meta.meter.trim()}`);
  if (meta.rhyme?.trim()) parts.push(`القافية: ${meta.rhyme.trim()}`);
  if (meta.rawi?.trim()) parts.push(`الروي: ${meta.rawi.trim()}`);
  if (meta.theme?.trim()) parts.push(`الموضوع: ${meta.theme.trim()}`);
  if (meta.specialty?.trim()) parts.push(`الاختصاص: ${meta.specialty.trim()}`);
  if (meta.extraNote?.trim()) parts.push(meta.extraNote.trim());
  return parts.join(' · ');
}

/**
 * Resolves the display poet name for a poem without inventing fake names:
 * 1) Explicit manual poet name stored in subtitle metadata (`الشاعر: ...`) or future `poet_name` column
 * 2) Linked registered author's `display_name`
 */
export function resolvePoemPoetName(article?: {
  poet_name?: string | null;
  subtitle?: string | null;
  poet?: { full_name?: string | null } | null;
  author?: { display_name?: string | null } | null;
} | null): string | undefined {
  if (!article) return undefined;
  const linkedPoet = (article.poet?.full_name ?? '').trim();
  if (linkedPoet) return linkedPoet;
  const directColumn = (article.poet_name ?? '').trim();
  if (directColumn) return directColumn;
  const parsed = parsePoemMetaSubtitle(article.subtitle);
  if (parsed.poetName?.trim()) return parsed.poetName.trim();
  const linked = (article.author?.display_name ?? '').trim();
  return linked || undefined;
}

/**
 * Returns the poem subtitle for article header display without duplicating the poet name
 * (since poet attribution is shown in the header/byline and PoemView action bar).
 */
export function getPoemDisplaySubtitle(article?: {
  subtitle?: string | null;
} | null): string | undefined {
  if (!article?.subtitle) return undefined;
  const parsed = parsePoemMetaSubtitle(article.subtitle);
  const formatted = formatPoemMetaSubtitle({
    ...parsed,
    poetName: undefined,
    meter: undefined,
    rhyme: undefined,
    rawi: undefined,
    extraNote: parsed.extraNote ? stripInternalMetadataText(parsed.extraNote) || undefined : undefined,
  });
  return formatted || undefined;
}

/**
 * Infers a poem's editorial specialty using explicit metadata first,
 * then falling back to existing category slug, poetry_type, and tags.
 */
export function inferPoetrySpecialty(article: {
  kind?: string | null;
  poetry_type?: string | null;
  subtitle?: string | null;
  category?: { slug?: string | null } | null;
  tags?: { name?: string | null; name_ar?: string | null; slug?: string | null }[] | null;
}): PoetrySpecialty {
  const parsed = parsePoemMetaSubtitle(article.subtitle);
  if (parsed.specialty) return parsed.specialty;

  if (isIraqiPopularPoem({ ...article, kind: article.kind ?? 'poem' })) {
    return 'الشعر الشعبي العراقي';
  }

  return 'الشعر الفصيح';
}
