import { normalizeArabicTokens } from './editorialGuard.ts';
import { runAiCompletion } from './providers.ts';
import type {
  AiRuntimeEnv,
  GeminiServerCaller,
  SmartMediaCandidate,
  SmartMediaSearchResponse,
} from './types.ts';
import { recordAiOperation, type AiReturnedUsage } from './usageMonitor.ts';
import { resolveCredentialChain, type VaultAuthContext } from './vault.ts';

const WIKIMEDIA_API_URL = 'https://commons.wikimedia.org/w/api.php';
const WIKIMEDIA_TIMEOUT_MS = 10_000;

const REJECTED_MEDIA_TERMS = [
  'logo',
  'icon',
  'flag',
  'coat of arms',
  'coat_of_arms',
  'seal of',
  'emblem',
  'map',
  'locator',
  'diagram',
  'chart',
  'graph',
  'signature',
  'wordmark',
  'screenshot',
  'stamp',
  'coin',
  'poster',
  'flyer',
  'newspaper',
  'pdf',
  'scan',
  'wikimedia',
  'wikipedia',
  'stub',
  'placeholder',
  'banner',
  'badge',
  'symbol',
];

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;

interface TopicTranslationRule {
  arabicTerms: string[];
  englishQuery: string;
  tags: string[];
}

const TOPIC_TRANSLATION_RULES: TopicTranslationRule[] = [
  { arabicTerms: ['متنبي', 'شارع المتنبي', 'كتب بغداد', 'وراقين'], englishQuery: 'Mutanabbi Street Baghdad books', tags: ['baghdad', 'books', 'literature', 'iraq'] },
  { arabicTerms: ['دجله', 'نهر دجله', 'ضفاف دجله'], englishQuery: 'Tigris River Baghdad', tags: ['baghdad', 'river', 'iraq'] },
  { arabicTerms: ['فرات', 'نهر الفرات', 'الاهوار', 'أهوار'], englishQuery: 'Euphrates River Iraq marshes', tags: ['iraq', 'environment', 'river'] },
  { arabicTerms: ['بغداد القديمه', 'تراث بغداد', 'بغداد قديما', 'شارع الرشيد', 'بغداد'], englishQuery: 'Baghdad Iraq architecture heritage', tags: ['baghdad', 'heritage', 'iraq', 'history'] },
  { arabicTerms: ['بابل', 'بابليه', 'اسد بابل', 'عشتار'], englishQuery: 'Babylon Iraq ancient ruins', tags: ['babylon', 'history', 'iraq', 'heritage'] },
  { arabicTerms: ['اور', 'زقوره', 'سومر', 'رافدين', 'بلاد الرافدين', 'مسماريه', 'الواح'], englishQuery: 'Ziggurat of Ur Iraq Mesopotamia', tags: ['ur', 'history', 'iraq', 'heritage'] },
  { arabicTerms: ['بصره', 'شط العرب'], englishQuery: 'Basra Iraq Shatt al-Arab', tags: ['basra', 'iraq', 'city'] },
  { arabicTerms: ['موصل', 'نينوى', 'حدباء'], englishQuery: 'Mosul Iraq architecture heritage', tags: ['mosul', 'iraq', 'heritage'] },
  { arabicTerms: ['النجف', 'كربلاء', 'سامراء', 'الملويه'], englishQuery: 'Samarra minaret Iraq heritage', tags: ['iraq', 'heritage', 'history'] },
  { arabicTerms: ['العراق', 'عراقي', 'عراقيه'], englishQuery: 'Iraq culture architecture', tags: ['iraq', 'culture'] },
  { arabicTerms: ['ذكاء اصطناعي', 'الذكاء الاصطناعي', 'خوارزمي', 'خوارزميات', 'روبوت', 'تعلم الي'], englishQuery: 'artificial intelligence technology server computing', tags: ['ai', 'technology'] },
  { arabicTerms: ['تكنولوجيا', 'تقنيه', 'رقمي', 'برمجه', 'انترنت', 'شاشه', 'حاسوب'], englishQuery: 'modern digital technology computer screen', tags: ['technology', 'digital'] },
  { arabicTerms: ['تلوث', 'بيئه', 'تغير مناخي', 'مناخ', 'احتباس', 'جفاف', 'تصحر', 'طاقه شمسيه'], englishQuery: 'environmental pollution climate change industrial smoke', tags: ['environment', 'climate'] },
  { arabicTerms: ['اقتصاد', 'سوق', 'مال', 'تجاره', 'تضخم', 'مصرف', 'استثمار', 'نفط', 'بورصه'], englishQuery: 'economy finance stock market trade', tags: ['economy', 'finance'] },
  { arabicTerms: ['شعر', 'قصيده', 'شاعر', 'ادب', 'روايه', 'كتاب', 'مكتبه', 'قراءه', 'كتابه', 'نقد'], englishQuery: 'open books library literature desk reading', tags: ['literature', 'books', 'poetry'] },
  { arabicTerms: ['عود', 'مقام', 'موسيقى', 'طرب', 'فن', 'فنون', 'مسرح', 'سينما', 'لوحه', 'رسم'], englishQuery: 'oud musical instrument Arabic music concert', tags: ['music', 'arts', 'culture'] },
  { arabicTerms: ['فلسفه', 'فكر', 'مفكر', 'وجوديه', 'وعي', 'منطق', 'حداثه', 'تنوير'], englishQuery: 'classical sculpture library philosophy study', tags: ['philosophy', 'thought'] },
  { arabicTerms: ['تاريخ', 'ذاكره', 'مخطوطه', 'ارشيف', 'حضاره', 'تراث', 'آثار'], englishQuery: 'ancient manuscript historical archive museum', tags: ['history', 'archive'] },
  { arabicTerms: ['تعليم', 'جامعه', 'مدرسه', 'طلاب', 'تربيه', 'علم', 'بحث علمي'], englishQuery: 'university library students reading classroom', tags: ['education', 'university'] },
  { arabicTerms: ['صحه', 'طب', 'مستشفى', 'نفس', 'علاج', 'دواء'], englishQuery: 'medical science hospital research laboratory', tags: ['health', 'science'] },
  { arabicTerms: ['مجتمع', 'اسره', 'شباب', 'مرأه', 'مدينه', 'هويه', 'هجره', 'منفى'], englishQuery: 'urban street coffee shop conversation society', tags: ['society', 'city'] },
  { arabicTerms: ['صحافه', 'اعلام', 'اخبار', 'تحقيق', 'طباعه', 'جريده'], englishQuery: 'journalism printing press notebook desk', tags: ['journalism', 'media'] },
  { arabicTerms: ['سياسه', 'برلمان', 'دبلوماسيه', 'دوله', 'حريه', 'ديمقراطيه'], englishQuery: 'architecture hall diplomacy public square', tags: ['politics', 'society'] },
  { arabicTerms: ['سياب', 'بدر شاكر السياب'], englishQuery: 'rain street palm trees Iraq poetry', tags: ['poetry', 'iraq', 'literature'] },
  { arabicTerms: ['جواهري', 'الرصافي', 'نازك الملائكه', 'البياتي', 'مظفر النواب'], englishQuery: 'Arabic calligraphy poetry books heritage', tags: ['poetry', 'iraq', 'literature'] },
];

interface CuratedArchiveAsset {
  url: string;
  title: string;
  alt: string;
  caption: string;
  sourceName: string;
  arabicKeywords: string[];
  tags: string[];
}

/** Strictly typed, curated catalog of verified real files inside /public/editorial-covers/. */
const CURATED_ARCHIVE_CATALOG: CuratedArchiveAsset[] = [
  {
    url: '/editorial-covers/cover-37-baghdad-oud.jpg',
    title: 'بغداد والمقام والعود',
    alt: 'مشهد تراثي بغدادي يجسّد آلة العود والموسيقى العراقية',
    caption: 'من أرشيف أغلفة مجلة المساحة — التراث الموسيقي البغدادي',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['بغداد', 'عود', 'مقام', 'موسيقى', 'طرب', 'فن', 'فنون', 'ثقافه', 'بغداديه'],
    tags: ['baghdad', 'music', 'arts', 'culture', 'iraq'],
  },
  {
    url: '/editorial-covers/cover-36-ur-ziggurat.jpg',
    title: 'زقورة أور — حضارة وادي الرافدين',
    alt: 'زقورة أور التاريخية في جنوب العراق',
    caption: 'من أرشيف أغلفة مجلة المساحة — زقورة أور والحضارة العراقية القديمة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['اور', 'زقوره', 'رافدين', 'سومر', 'بابل', 'آثار', 'تاريخ', 'حضاره', 'تراث', 'عراق'],
    tags: ['ur', 'babylon', 'history', 'heritage', 'iraq'],
  },
  {
    url: '/editorial-covers/cover-17-mesopotamia-tablets.jpg',
    title: 'ألواح بلاد الرافدين',
    alt: 'ألواح طينية مسمارية من ذاكرة بلاد الرافدين',
    caption: 'من أرشيف مجلة المساحة — الألواح الطينية والكتابة الأولى',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['مسماريه', 'الواح', 'سومر', 'بابل', 'رافدين', 'مخطوطه', 'تاريخ', 'كتابه', 'ارشيف'],
    tags: ['history', 'archive', 'iraq', 'heritage'],
  },
  {
    url: '/editorial-covers/cover-33-iraqi-memory.jpg',
    title: 'الذاكرة العراقية',
    alt: 'لوحة تحريرية تستحضر الذاكرة الثقافية العراقية',
    caption: 'من أرشيف مجلة المساحة — الذاكرة العراقية والشخصيات الثقافية',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['عراق', 'ذاكره', 'بغداد', 'شخصيات', 'هويه', 'تاريخ', 'تراث'],
    tags: ['iraq', 'heritage', 'history', 'baghdad'],
  },
  {
    url: '/editorial-covers/cover-34-arabic-ink.jpg',
    title: 'الحبر العربي واللغة',
    alt: 'حبر عربي وخط وأدوات كتابة كلاسيكية',
    caption: 'من أرشيف مجلة المساحة — الحبر العربي وجماليات اللغة والأدب',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['لغه', 'حبر', 'خط', 'ادب', 'شعر', 'كتابه', 'نقد', 'مقال', 'صحافه'],
    tags: ['literature', 'books', 'poetry'],
  },
  {
    url: '/editorial-covers/cover-32-book-screen.jpg',
    title: 'بين الكتاب والشاشة',
    alt: 'كتاب ورقي بجانب شاشة رقمية في إشارة لتحولات القراءة',
    caption: 'من أرشيف مجلة المساحة — القراءة الرقمية وتقنيات المعرفة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['كتاب', 'شاشه', 'رقمي', 'تكنولوجيا', 'ذكاء', 'اصطناعي', 'قراءه', 'انترنت', 'اعلام'],
    tags: ['technology', 'digital', 'ai', 'books'],
  },
  {
    url: '/editorial-covers/cover-01-philosophy.jpg',
    title: 'الفكر والفلسفة',
    alt: 'تكوين بصري هادئ للفكر والفلسفة والتأمل',
    caption: 'من أرشيف مجلة المساحة — الفكر والفلسفة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['فلسفه', 'فكر', 'وعي', 'مفكر', 'منطق', 'حداثه', 'تنوير', 'تأمل'],
    tags: ['philosophy', 'thought'],
  },
  {
    url: '/editorial-covers/cover-02-literature.jpg',
    title: 'الأدب والكتب',
    alt: 'كتب وأوراق مفتوحة تمثل فضاء الأدب والرواية',
    caption: 'من أرشيف مجلة المساحة — الأدب والسرد والمكتبة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['ادب', 'روايه', 'قصه', 'كتب', 'كتاب', 'مكتبه', 'قراءه', 'نقد', 'متنبي'],
    tags: ['literature', 'books'],
  },
  {
    url: '/editorial-covers/cover-07-society.jpg',
    title: 'المجتمع والمدينة',
    alt: 'مشهد حضري يعبر عن قضايا المجتمع والمدينة العربية',
    caption: 'من أرشيف مجلة المساحة — المجتمع وقضايا العصر',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['مجتمع', 'مدينه', 'شباب', 'اسره', 'مرأه', 'مدني', 'شارع', 'حياه'],
    tags: ['society', 'city'],
  },
  {
    url: '/editorial-covers/cover-09-history.jpg',
    title: 'التاريخ والذاكرة',
    alt: 'تكوين بصري مستوحى من الأرشيف التاريخي والمخطوطات',
    caption: 'من أرشيف مجلة المساحة — التاريخ والذاكرة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['تاريخ', 'ذاكره', 'قرن', 'ارشيف', 'حضاره', 'ماضي', 'وثائق'],
    tags: ['history', 'archive'],
  },
  {
    url: '/editorial-covers/cover-10-culture-arts.jpg',
    title: 'الثقافة والفنون',
    alt: 'مشهد بصري يعبّر عن الفنون التشكيلية والثقافة',
    caption: 'من أرشيف مجلة المساحة — الثقافة والفنون',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['ثقافه', 'فن', 'فنون', 'مسرح', 'سينما', 'تشكيل', 'رسم', 'لوحه', 'معرض'],
    tags: ['arts', 'culture'],
  },
  {
    url: '/editorial-covers/cover-15-contemporary-issues.jpg',
    title: 'قضايا معاصرة',
    alt: 'تكوين بصري لقضايا العصر والتحولات العالمية',
    caption: 'من أرشيف مجلة المساحة — قضايا معاصرة',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['معاصره', 'تلوث', 'مناخ', 'بيئه', 'اقتصاد', 'سوق', 'سياسه', 'طاقه', 'تضخم'],
    tags: ['environment', 'economy', 'politics', 'climate'],
  },
  {
    url: '/editorial-covers/cover-19-lost-letters.jpg',
    title: 'الرسائل والورق',
    alt: 'رسائل قديمة ومظاريف ورقية في إضاءة دافئة',
    caption: 'من أرشيف مجلة المساحة — الرسائل والأدب والذاكرة الشخصية',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['رسائل', 'مراسلات', 'منفى', 'حنين', 'ذكرى', 'ورق', 'مخطوطه'],
    tags: ['literature', 'history'],
  },
  {
    url: '/editorial-covers/cover-35-horizon-freedom.jpg',
    title: 'أفق الحرية',
    alt: 'أفق مفتوح يعكس معنى الحرية والتأمل الفكري',
    caption: 'من أرشيف مجلة المساحة — الحرية والإنسان',
    sourceName: 'أرشيف مجلة المساحة',
    arabicKeywords: ['حريه', 'ديمقراطيه', 'انسان', 'حقوق', 'أمل', 'مستقبل', 'سلام'],
    tags: ['politics', 'philosophy', 'society'],
  },
];

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isSafeMediaUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/editorial-covers/')) return true;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function buildTopicMediaQueries(params: {
  title: string;
  contentSnippet?: string;
  customQuery?: string;
  categorySlug?: string;
  providedKeywords?: string[];
}): { queries: string[]; topicTags: Set<string>; arabicAnchorText: string } {
  const arabicAnchorText = [params.customQuery || '', params.title || '', params.contentSnippet || '']
    .join(' ')
    .trim();
  const normalizedAnchor = arabicAnchorText
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');

  const queries: string[] = [];
  const topicTags = new Set<string>();

  const pushUnique = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !queries.some((existing) => existing.toLowerCase() === clean.toLowerCase())) {
      queries.push(clean);
    }
  };

  // 1. If the user explicitly typed a custom search query (Arabic or English)
  if (params.customQuery && params.customQuery.trim().length >= 2) {
    const rawCustom = params.customQuery.trim();
    if (/[a-zA-Z]{3,}/.test(rawCustom)) {
      pushUnique(rawCustom);
    }
  }

  // 2. Match high-precision Arabic/Iraqi topic dictionary rules
  for (const rule of TOPIC_TRANSLATION_RULES) {
    const matched = rule.arabicTerms.some((term) => {
      const nt = term
        .toLowerCase()
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي');
      return normalizedAnchor.includes(nt);
    });
    if (matched) {
      pushUnique(rule.englishQuery);
      rule.tags.forEach((t) => topicTags.add(t));
    }
  }

  // 3. Include model-generated visual keywords ONLY if they are clean English/Arabic visual phrases
  if (Array.isArray(params.providedKeywords)) {
    for (const kw of params.providedKeywords.slice(0, 4)) {
      const clean = String(kw || '').trim();
      if (clean.length >= 3 && clean.length <= 70) {
        pushUnique(clean);
      }
    }
  }

  // 4. Category fallback ONLY if nothing else matched the exact title/content
  if (queries.length === 0) {
    const catFallbacks: Record<string, { q: string; tags: string[] }> = {
      philosophy: { q: 'classical philosophy books study', tags: ['philosophy'] },
      literature: { q: 'open books library literature', tags: ['literature', 'books'] },
      poetry: { q: 'poetry notebook ink fountain pen', tags: ['poetry', 'literature'] },
      'iraqi-popular-poetry': { q: 'Iraq heritage traditional coffeehouse books', tags: ['iraq', 'poetry'] },
      'literary-criticism': { q: 'classic library reading desk books', tags: ['literature'] },
      history: { q: 'ancient historical architecture archive', tags: ['history'] },
      'culture-arts': { q: 'art gallery painting cultural museum', tags: ['arts', 'culture'] },
      society: { q: 'urban street everyday life architecture', tags: ['society'] },
      'contemporary-issues': { q: 'modern city architecture journalism', tags: ['society'] },
      'iraqi-arab-figures': { q: 'vintage Arabic books calligraphy heritage', tags: ['iraq', 'history'] },
      'studies-research': { q: 'university library research books', tags: ['education', 'books'] },
    };
    const fallback = params.categorySlug ? catFallbacks[params.categorySlug] : undefined;
    if (fallback) {
      pushUnique(fallback.q);
      fallback.tags.forEach((t) => topicTags.add(t));
    }
  }

  // 5. Last-resort direct title query if it contains meaningful Latin terms
  if (queries.length === 0) {
    const latinWords = params.title.match(/[A-Za-z0-9]{3,}/g);
    if (latinWords && latinWords.length > 0) {
      pushUnique(latinWords.slice(0, 4).join(' '));
    }
  }

  // Still keep the raw Arabic title as a final Wikimedia search attempt (Wikimedia indexes Arabic descriptions too)
  if (queries.length === 0 && params.title.trim()) {
    pushUnique(params.title.trim().slice(0, 80));
  }

  return { queries: queries.slice(0, 3), topicTags, arabicAnchorText };
}

export function matchCuratedArchiveMedia(params: {
  arabicAnchorText: string;
  topicTags: Set<string>;
  excludeUrls: Set<string>;
  limit?: number;
}): SmartMediaCandidate[] {
  const tokens = new Set(normalizeArabicTokens(params.arabicAnchorText));
  const scored: SmartMediaCandidate[] = [];

  for (const asset of CURATED_ARCHIVE_CATALOG) {
    if (params.excludeUrls.has(asset.url)) continue;

    let score = 0;
    const matchedReasons: string[] = [];

    for (const kw of asset.arabicKeywords) {
      const nkw = kw
        .toLowerCase()
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي');
      if (tokens.has(nkw) || params.arabicAnchorText.replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').includes(nkw)) {
        score += 22;
        if (matchedReasons.length < 2) matchedReasons.push(kw);
      }
    }

    for (const tag of asset.tags) {
      if (params.topicTags.has(tag)) {
        score += 18;
      }
    }

    // Strict relevance floor — NEVER return unrelated archive covers!
    if (score < 22) continue;

    scored.push({
      id: `archive:${asset.url}`,
      url: asset.url,
      thumbUrl: asset.url,
      title: asset.title,
      alt: asset.alt,
      caption: asset.caption,
      source: 'magazine_archive',
      sourceName: asset.sourceName,
      license: 'أرشيف مجلة المساحة',
      attribution: 'مجلة المساحة',
      width: 1200,
      height: 675,
      matchScore: Math.min(100, score),
      relevanceReason:
        matchedReasons.length > 0
          ? `مطابق لمحور: ${matchedReasons.join('، ')}`
          : 'مطابق لتصنيف وموضوع المقال',
    });
  }

  return scored
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, params.limit ?? 4);
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: {
      ImageDescription?: { value?: string };
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
      ObjectName?: { value?: string };
    };
  }>;
}

export function scoreWikimediaCandidate(params: {
  fileName: string;
  description: string;
  query: string;
  width: number;
  height: number;
  mode: 'inline' | 'cover';
}): { score: number; reason: string; rejected: boolean } {
  const combined = `${params.fileName} ${params.description}`.toLowerCase();

  if (!ALLOWED_EXTENSIONS.test(params.fileName)) {
    return { score: 0, reason: 'صيغة غير تصويرية', rejected: true };
  }
  for (const bad of REJECTED_MEDIA_TERMS) {
    const wordRegex = new RegExp(`(^|[^a-z])${bad.replace(/\s+/g, '\\s+')}([^a-z]|$)`, 'i');
    if (wordRegex.test(combined)) {
      return { score: 0, reason: `مستبعدة (${bad})`, rejected: true };
    }
  }

  const minWidth = params.mode === 'cover' ? 800 : 600;
  const minRatio = params.mode === 'cover' ? 1.1 : 0.72;
  const ratio = params.height > 0 ? params.width / params.height : 0;
  if (params.width < minWidth || params.height < 360 || ratio < minRatio || ratio > 2.6) {
    return { score: 0, reason: 'أبعاد غير مناسبة للنشر التحريري', rejected: true };
  }

  const queryTerms = params.query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9\u0600-\u06FF]/gi, '').trim())
    .filter((t) => t.length >= 3);

  const matchedTerms: string[] = [];
  for (const term of queryTerms) {
    if (combined.includes(term)) {
      matchedTerms.push(term);
    }
  }

  if (queryTerms.length > 0 && matchedTerms.length === 0) {
    return { score: 0, reason: 'لا تطابق لفظي كافٍ مع الموضوع', rejected: true };
  }

  let score = Math.round((matchedTerms.length / Math.max(1, queryTerms.length)) * 70);
  // Bonus for clean landscape framing suitable for editorial covers/blocks
  if (ratio >= 1.35 && ratio <= 1.95) score += 18;
  else if (ratio >= 1.15) score += 10;
  // Bonus for crisp high resolution
  if (params.width >= 1200) score += 12;
  else if (params.width >= 900) score += 6;

  return {
    score: Math.min(100, score),
    reason:
      matchedTerms.length > 0
        ? `تطابق مباشر مع: ${matchedTerms.slice(0, 3).join('، ')}`
        : 'صورة فوتوغرافية مرتبطة بنتيجة البحث',
    rejected: score < 28,
  };
}

async function fetchWikimediaForQuery(params: {
  query: string;
  mode: 'inline' | 'cover';
  title: string;
  excludeUrls: Set<string>;
  fetchImpl: typeof fetch;
}): Promise<SmartMediaCandidate[]> {
  const url = new URL(WIKIMEDIA_API_URL);
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', params.query);
  url.searchParams.set('gsrlimit', '18');
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  url.searchParams.set('iiurlwidth', '1280');
  url.searchParams.set('format', 'json');
  url.searchParams.set('origin', '*');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WIKIMEDIA_TIMEOUT_MS);
  try {
    const res = await params.fetchImpl(url.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'ALMASAHA-Editorial-Studio/1.0 (https://almasaha.pages.dev)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Wikimedia HTTP ${res.status}`);
    }
    const payload = (await res.json()) as {
      error?: { code?: string; info?: string };
      query?: { pages?: Record<string, WikimediaPage> };
    };
    if (payload?.error) {
      throw new Error(payload.error.info || payload.error.code || 'Wikimedia API error');
    }
    const pages = Object.values(payload?.query?.pages || {});
    const candidates: SmartMediaCandidate[] = [];

    for (const page of pages) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const mime = (info.mime || '').toLowerCase();
      if (mime && !/^image\/(jpeg|png|webp)$/.test(mime)) continue;

      const rawUrl = (info.thumburl || info.url || '').trim();
      const fullUrl = (info.url || rawUrl).trim();
      if (!isSafeMediaUrl(rawUrl) || params.excludeUrls.has(rawUrl) || params.excludeUrls.has(fullUrl)) {
        continue;
      }

      const fileName = (page.title || '').replace(/^File:/i, '').replace(/_/g, ' ').trim();
      const rawDesc = stripHtmlTags(info.extmetadata?.ImageDescription?.value || '');
      const artist = stripHtmlTags(info.extmetadata?.Artist?.value || '');
      const license = stripHtmlTags(info.extmetadata?.LicenseShortName?.value || '');
      const objectName = stripHtmlTags(info.extmetadata?.ObjectName?.value || '');

      const scored = scoreWikimediaCandidate({
        fileName,
        description: `${objectName} ${rawDesc}`,
        query: params.query,
        width: info.width || 0,
        height: info.height || 0,
        mode: params.mode,
      });
      if (scored.rejected) continue;

      const cleanTitle = (objectName || fileName.replace(/\.[a-z0-9]+$/i, '')).slice(0, 120);
      const captionBase = params.title ? `${params.title} — ${cleanTitle}` : cleanTitle;

      candidates.push({
        id: `wikimedia:${page.pageid || rawUrl}`,
        url: rawUrl,
        thumbUrl: rawUrl,
        title: cleanTitle,
        alt: params.title ? `صورة مرتبطة بموضوع: ${params.title}` : cleanTitle,
        caption: captionBase.slice(0, 220),
        source: 'wikimedia',
        sourceName: 'Wikimedia Commons',
        license: license || 'رخصة حرة (تحقّق من التفاصيل قبل النشر)',
        attribution: artist ? artist.slice(0, 100) : 'Wikimedia Commons',
        width: info.width,
        height: info.height,
        matchScore: scored.score,
        relevanceReason: scored.reason,
      });
    }

    return candidates;
  } finally {
    clearTimeout(timer);
  }
}

async function refineQueriesWithActiveAi(params: {
  title: string;
  contentSnippet?: string;
  env: AiRuntimeEnv;
  vaultAuth?: VaultAuthContext;
  geminiCaller?: GeminiServerCaller;
}): Promise<string[]> {
  try {
    const { chain } = await resolveCredentialChain(params.env, params.vaultAuth);
    if (chain.length === 0) return [];
    const cred = chain[0];
    const startedAt = Date.now();
    let capturedUsage: AiReturnedUsage | null = null;
    const reply = await runAiCompletion({
      provider: cred.provider,
      model: cred.model,
      apiKey: cred.apiKey,
      cloudflareAccountId: cred.cloudflareAccountId,
      systemInstruction:
        'أنت باحث صور صحفي لمجلة المساحة. أعد فقط 3 عبارات بحث فوتوغرافية دقيقة بالإنجليزية لصور حقيقية (بدون شعارات أو رسومات) مطابقة تماماً للعنوان، كل عبارة في سطر مستقل بدون ترقيم أو شرح.',
      prompt: `العنوان: ${params.title}\nملخص المحتوى: ${(params.contentSnippet || '').slice(0, 350)}`,
      taskMode: 'test',
      timeoutMsOverride: 7_500,
      geminiCaller: params.geminiCaller,
      onUsage: (u) => {
        capturedUsage = u;
      },
    });
    await recordAiOperation(
      params.env,
      {
        provider: cred.provider,
        model: cred.model,
        taskType: 'media_query',
        surface: 'media_search',
        ok: true,
        latencyMs: Date.now() - startedAt,
        usage: capturedUsage,
      },
      params.vaultAuth
    ).catch(() => {});
    return reply
      .split(/\n+/)
      .map((line) => line.replace(/^[\d\-*•.\s]+/, '').trim())
      .filter((line) => /^[A-Za-z0-9\s,'-]{4,60}$/.test(line))
      .slice(0, 3);
  } catch {
    return [];
  }
}

export async function searchEditorialMedia(params: {
  title: string;
  contentSnippet?: string;
  customQuery?: string;
  categorySlug?: string;
  providedKeywords?: string[];
  mode: 'inline' | 'cover';
  excludeUrls?: string[];
  useAiRefinement?: boolean;
  env?: AiRuntimeEnv;
  vaultAuth?: VaultAuthContext;
  geminiCaller?: GeminiServerCaller;
  fetchImpl?: typeof fetch;
}): Promise<SmartMediaSearchResponse> {
  const excludeSet = new Set(
    (params.excludeUrls || []).map((u) => String(u || '').trim()).filter(Boolean)
  );
  const fetchImpl = params.fetchImpl ?? globalThis.fetch;

  const { queries, topicTags, arabicAnchorText } = buildTopicMediaQueries({
    title: params.title,
    contentSnippet: params.contentSnippet,
    customQuery: params.customQuery,
    categorySlug: params.categorySlug,
    providedKeywords: params.providedKeywords,
  });

  let finalQueries = [...queries];
  if (
    params.useAiRefinement &&
    params.env &&
    finalQueries.length < 2 &&
    !params.customQuery
  ) {
    const aiQueries = await refineQueriesWithActiveAi({
      title: params.title,
      contentSnippet: params.contentSnippet,
      env: params.env,
      vaultAuth: params.vaultAuth,
      geminiCaller: params.geminiCaller,
    });
    for (const q of aiQueries) {
      if (!finalQueries.some((x) => x.toLowerCase() === q.toLowerCase())) {
        finalQueries.push(q);
      }
    }
    finalQueries = finalQueries.slice(0, 3);
  }

  const archiveSuggestions = matchCuratedArchiveMedia({
    arabicAnchorText,
    topicTags,
    excludeUrls: excludeSet,
    limit: 4,
  });

  const collected = new Map<string, SmartMediaCandidate>();
  let externalServiceError: string | undefined;

  for (const query of finalQueries) {
    try {
      const hits = await fetchWikimediaForQuery({
        query,
        mode: params.mode,
        title: params.title,
        excludeUrls: excludeSet,
        fetchImpl,
      });
      for (const hit of hits) {
        if (!collected.has(hit.url)) {
          collected.set(hit.url, hit);
        }
      }
      if (collected.size >= 8) break;
    } catch {
      externalServiceError =
        'تعذّر الوصول إلى خدمة الصور الخارجية (Wikimedia Commons) حالياً. يمكنك رفع صورة من جهازك، أو إدخال رابط مباشر، أو استخدام أحد أغلفة أرشيف المجلة المطابقة أدناه.';
    }
  }

  const results = Array.from(collected.values())
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 8);

  return {
    ok: results.length > 0 || !externalServiceError,
    mode: params.mode,
    queriesUsed: finalQueries,
    results,
    archiveSuggestions,
    ...(externalServiceError ? { externalServiceError } : {}),
  };
}
