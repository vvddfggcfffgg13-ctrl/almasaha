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
    description: 'الشعر الحر القائم على وحدة التفعيلة والإيقاع الداخلي.',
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
