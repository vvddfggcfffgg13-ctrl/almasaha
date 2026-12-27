export interface PoetryTypeOption {
  value: string;
  label: string;
  description: string;
}

/** Classical Arabic poetry forms kept cleanly separated in /poetry */
export const CLASSICAL_POETRY_TYPES: PoetryTypeOption[] = [
  {
    value: 'عمودي',
    label: 'عمودي',
    description: 'قصائد موزونة على البحور الخليلية بشطرين وقافية موحّدة.',
  },
  {
    value: 'تفعيلة',
    label: 'تفعيلة',
    description: 'قصيدة حديثة قائمة على وحدة التفعيلة والإيقاع الداخلي.',
  },
  {
    value: 'الشعر الحر',
    label: 'الشعر الحر',
    description: 'نص شعري متحرر من التناظر التقليدي والقافية الموحّدة مع حفظ الإيقاع والصورة.',
  },
  {
    value: 'قصيدة نثر',
    label: 'قصيدة نثر',
    description: 'نص شعري كثيف يستند إلى الصورة والموسيقى الخفية والتوتر الدلالي.',
  },
];

/** Iraqi popular (vernacular) poetry forms for /iraqi-poetry */
export const IRAQI_POETRY_TYPES: PoetryTypeOption[] = [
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
    description: 'تجارب وقوالب عراقية محلية أخرى قابلة للتوسيع والتوثيق.',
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
  'شعبي عراقي',
  'شعر شعبي',
  'أبوذية',
  'ابوذية',
  'الأبوذية',
  'الابوذية',
  'دارمي',
  'الدارمي',
  'زهيري',
  'الزهيري',
  'نصاوي',
  'النصاوي',
  'عتابة',
  'العتابة',
];

/**
 * Determines whether a poem article belongs to the Iraqi Popular Poetry track
 * without modifying any stored records. Checks category slug first, then poetry_type, then tags.
 */
export function isIraqiPopularPoem(article: {
  kind?: string | null;
  poetry_type?: string | null;
  category?: { slug?: string | null } | null;
  tags?: { name?: string | null; name_ar?: string | null; slug?: string | null }[] | null;
}): boolean {
  if (article.kind !== 'poem') return false;

  const catSlug = (article.category?.slug ?? '').trim().toLowerCase();
  if (catSlug === IRAQI_POETRY_CATEGORY_SLUG) return true;

  const pType = (article.poetry_type ?? '').trim();
  if (pType && IRAQI_POETRY_TYPE_VALUES.has(pType)) return true;

  if (pType) {
    const lowerType = pType.toLowerCase();
    if (NORMALIZED_IRAQI_KEYWORDS.some((kw) => lowerType.includes(kw.toLowerCase()))) {
      return true;
    }
  }

  if (Array.isArray(article.tags)) {
    for (const tag of article.tags) {
      const slug = (tag.slug ?? '').trim().toLowerCase();
      const name = (tag.name ?? tag.name_ar ?? '').trim();
      if (slug === IRAQI_POETRY_CATEGORY_SLUG || slug.includes('iraqi-popular')) return true;
      if (NORMALIZED_IRAQI_KEYWORDS.some((kw) => name.includes(kw))) return true;
    }
  }

  return false;
}

export type ParsedPoemLine =
  | { type: 'blank' }
  | { type: 'hemistich'; sadr: string; ajuz: string }
  | { type: 'single'; text: string };

/**
 * Parses a poem body verbatim — preserving every Iraqi letter (گ چ ژ), diacritic,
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

/** Helper to check whether a poetry type is a classical form */
export function isClassicalPoetryType(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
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

/** The 4 editorial poetry specialties used to route & filter poems without new DB tables or roles */
export const POETRY_SPECIALTIES = [
  'الشعر الفصيح',
  'الشعر العمودي والبحور',
  'الشعر الشعبي العراقي',
  'الشعر الحر وقصيدة النثر',
] as const;

export type PoetrySpecialty = (typeof POETRY_SPECIALTIES)[number];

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

const CLASSICAL_METERED_TYPES = new Set<string>(['عمودي', 'العمودي', 'تفعيلة', 'التفعيلة']);
const RHYMED_TYPES = new Set<string>([
  'عمودي',
  'العمودي',
  'تفعيلة',
  'التفعيلة',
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

/** Show Arabic meter selector only for classical metered forms (not prose poems or non-metered forms) */
export function shouldShowMeter(poetryType?: string | null): boolean {
  const t = (poetryType ?? '').trim();
  return CLASSICAL_METERED_TYPES.has(t);
}

/** Show rhyme / rawi inputs only for forms that conventionally use rhyme or structured endings */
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
  meter?: string;
  rhyme?: string;
  rawi?: string;
  theme?: string;
  specialty?: PoetrySpecialty;
  extraNote?: string;
}

const SPECIALTY_SET = new Set<string>(POETRY_SPECIALTIES);

/**
 * Parses human-readable poetry metadata stored in `articles.subtitle`
 * with full backward compatibility for existing plain subtitles (e.g. "شعر شعبي عراقي · وجداني").
 */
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
    if (part.startsWith('البحر:')) {
      meta.meter = part.slice('البحر:'.length).trim();
    } else if (part.startsWith('القافية:')) {
      meta.rhyme = part.slice('القافية:'.length).trim();
    } else if (part.startsWith('الروي:')) {
      meta.rawi = part.slice('الروي:'.length).trim();
    } else if (part.startsWith('الموضوع:')) {
      meta.theme = part.slice('الموضوع:'.length).trim();
    } else if (part.startsWith('الاختصاص:')) {
      const value = part.slice('الاختصاص:'.length).trim();
      if (SPECIALTY_SET.has(value)) {
        meta.specialty = value as PoetrySpecialty;
      } else {
        extraParts.push(part);
      }
    } else if (part === 'شعر شعبي عراقي') {
      if (!meta.specialty) meta.specialty = 'الشعر الشعبي العراقي';
    } else if (
      !meta.theme &&
      (IRAQI_POETRY_THEMES.includes(part) || CLASSICAL_POETRY_THEMES.includes(part))
    ) {
      meta.theme = part;
    } else {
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
  if (meta.meter?.trim()) parts.push(`البحر: ${meta.meter.trim()}`);
  if (meta.rhyme?.trim()) parts.push(`القافية: ${meta.rhyme.trim()}`);
  if (meta.rawi?.trim()) parts.push(`الروي: ${meta.rawi.trim()}`);
  if (meta.theme?.trim()) parts.push(`الموضوع: ${meta.theme.trim()}`);
  if (meta.specialty?.trim()) parts.push(`الاختصاص: ${meta.specialty.trim()}`);
  if (meta.extraNote?.trim()) parts.push(meta.extraNote.trim());
  return parts.join(' · ');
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

  const t = (article.poetry_type ?? '').trim();
  if (t === 'عمودي' || t === 'العمودي' || parsed.meter) {
    return 'الشعر العمودي والبحور';
  }
  if (t === 'قصيدة نثر' || t === 'الشعر الحر' || t === 'تفعيلة' || t === 'التفعيلة') {
    return 'الشعر الحر وقصيدة النثر';
  }
  return 'الشعر الفصيح';
}

