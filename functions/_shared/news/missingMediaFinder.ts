/**
 * Strict Event-Matching Missing Media Finder for ALMASAHA NEWS.
 *
 * Searches for REAL, event-specific images AND embeddable videos ONLY when a news item
 * is missing an image, missing a video, or has an image without video.
 *
 * NON-NEGOTIABLE MATCHING PRINCIPLES:
 *   1. Uses FULL article context: title + full body + summary + keywords + named people +
 *      organizations/institutions + exact city/governorate/country + event date.
 *   2. Verifies ALL 5 dimensions before accepting ANY external search candidate:
 *        (a) Identity of named people (rejects conflicting names)
 *        (b) Location (rejects conflicting city/governorate/country)
 *        (c) Event-specific linkage (generic topic/category words NEVER suffice!)
 *        (d) Date relevance (rejects stale archival media for current news events)
 *        (e) Source & rights (SSRF-safe, NO Pexels/Unsplash, NO logos/icons/diagrams,
 *            preserves sourceName, license, attribution, and original page URL)
 *   3. If no reliable event-matching media is found, returns NO media rather than
 *      attaching misleading generic or stock imagery.
 *   4. NEVER alters article title, full body, summary, slug, sourceUrl, status,
 *      or original publish date.
 *   5. Pure TypeScript, zero native dependencies (Node.js Express & Cloudflare Pages).
 */

import {
  IRAQ_GOVERNORATES,
  NEWS_COUNTRIES,
  normalizeArabicText,
  type NewsGalleryImage,
  type NewsItem,
  type NewsMediaSearchMeta,
  type NewsVideoInfo,
} from '../../../src/lib/newsTypes.ts';
import {
  analyzeContentForVisualSearch,
  runGlobalImageSearch,
  type GlobalMediaRuntimeEnv,
} from '../media/globalSearch.ts';
import {
  buildVideoCoverMeta,
  enrichNewsItemFromSource,
  parseVideoUrlInfo,
  verifyVideoPlayability,
} from './articleEnricher.ts';
import { validateNewsImageUrl } from './mediaSearch.ts';
import { validateSafeExternalUrl } from './rss.ts';
import type { NewsRuntimeEnv } from './vault.ts';

const MAX_SEARCH_ATTEMPTS = 5;
const MIN_EVENT_MATCH_SCORE = 65;
const MAX_VIDEO_RESULTS = 3;
const MAX_GALLERY_ADDITIONS = 6;
const MAX_CURRENT_EVENT_AGE_DAYS = 30;
const VIDEO_API_TIMEOUT_MS = 8500;

const BLOCKED_HOSTS = /(^|\.)(pexels\.com|unsplash\.com|shutterstock\.com|gettyimages\.com|istockphoto\.com|alamy\.com|dreamstime\.com|123rf\.com|depositphotos\.com)$/i;
const REJECTED_MEDIA_TERMS =
  /(logo|icon|favicon|flag of|coat of arms|emblem|seal of|locator|diagram|chart|graph|map of|signature|wordmark|placeholder|stock photo|vector|illustration|cartoon|clipart|watermark)/i;

const GENERIC_STOPWORDS = new Set([
  // Arabic stopwords & generic news filler words
  'في', 'من', 'على', 'إلى', 'الى', 'عن', 'مع', 'هذا', 'هذه', 'ذلك', 'تلك', 'التي', 'الذي',
  'الذين', 'اللذان', 'اللتان', 'كان', 'كانت', 'يكون', 'تكون', 'قد', 'لقد', 'بين', 'بعد',
  'قبل', 'خلال', 'حول', 'منذ', 'حتى', 'دون', 'أكثر', 'اكثر', 'أقل', 'اقل', 'بسبب', 'كما',
  'لكن', 'ولكن', 'أو', 'او', 'ثم', 'أن', 'ان', 'إن', 'انه', 'إنها', 'أنه', 'أنها', 'ما',
  'لا', 'لم', 'لن', 'كل', 'بعض', 'غير', 'جميع', 'اليوم', 'أمس', 'امس', 'غدا', 'غداً',
  'خبر', 'اخبار', 'أخبار', 'تقرير', 'تفاصيل', 'عاجل', 'مصدر', 'مصادر', 'رسمي', 'رسمية',
  'بيان', 'أعلن', 'اعلن', 'أعلنت', 'اعلنت', 'قال', 'قالت', 'أكد', 'اكد', 'أكدت', 'اكدت',
  'أشار', 'اشار', 'أوضح', 'اوضح', 'كشف', 'كشفت', 'وصل', 'شهد', 'شهدت', 'بحث', 'ناقش',
  'سياق', 'إطار', 'اطار', 'جانب', 'نحو', 'ضمن', 'وفق', 'خلفية', 'مستجدات', 'جديد', 'جديدة',
  'عام', 'عامة', 'كبير', 'كبيرة', 'مهم', 'مهمة', 'اول', 'أول', 'اخرى', 'أخرى', 'الوقت',
  'الدولة', 'البلاد', 'المنطقة', 'العالم', 'الناس', 'المواطنين', 'الشعب', 'مدينة', 'محافظة',
  'العراق', 'عراقي', 'عراقية', 'العربي', 'العربية', 'دولي', 'دولية', 'سياسة', 'اقتصاد', 'ثقافة',
  'رياضة', 'فن', 'أدب', 'تقنية', 'تكنولوجيا', 'مجتمع', 'أمن', 'صحة', 'تعليم', 'بيئة',
  // English stopwords & generic words
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'over', 'after', 'before',
  'about', 'amid', 'says', 'said', 'new', 'news', 'report', 'breaking', 'update', 'official',
  'today', 'yesterday', 'video', 'photo', 'image', 'picture', 'live', 'watch', 'full',
  'iraq', 'iraqi', 'arab', 'world', 'city', 'country', 'state', 'minister', 'president',
  'government', 'politics', 'economy', 'sports', 'culture', 'art', 'science', 'tech',
]);

const ARABIC_PERSON_TRIGGERS = [
  'رئيس الوزراء', 'رئيس الجمهورية', 'رئيس البرلمان', 'رئيس مجلس النواب', 'رئيس مجلس الوزراء',
  'وزير الخارجية', 'وزير الداخلية', 'وزير الدفاع', 'وزير المالية', 'وزير النفط', 'وزير التربية',
  'وزير التعليم', 'وزير الصحة', 'وزير النقل', 'وزير الكهرباء', 'وزير الثقافة', 'وزير الشباب',
  'الرئيس', 'الأمير', 'الملك', 'السفير', 'الدكتور', 'د\\.', 'الشيخ', 'النائب', 'المحافظ',
  'القائد', 'المدرب', 'اللاعب', 'الفنان', 'الفنانة', 'الشاعر', 'الشاعرة', 'المخرج', 'الوزير',
  'الوزيرة', 'الأمين العام', 'المتحدث', 'الناطق',
];

const ARABIC_ORG_TRIGGERS = [
  'وزارة', 'مجلس', 'هيئة', 'مفوضية', 'مصرف', 'بنك', 'شركة', 'اتحاد', 'نادي', 'منظمة',
  'جامعة', 'مؤسسة', 'قيادة', 'شرطة', 'جيش', 'مديرية', 'مطار', 'ميناء', 'الأمم المتحدة',
  'اليونسكو', 'الاتحاد الأوروبي', 'الفيفا', 'البرلمان', 'الحكومة', 'محكمة',
];

const EVENT_ACTION_TERMS = [
  'حادث', 'انفجار', 'حريق', 'زلزال', 'فيضان', 'عاصفة', 'غرق', 'سقوط', 'انهيار',
  'اجتماع', 'قمة', 'مؤتمر', 'لقاء', 'مباحثات', 'مفاوضات', 'جلسة', 'استقبال',
  'مباراة', 'نهائي', 'بطولة', 'فوز', 'خسارة', 'تصفيات', 'قرعة',
  'افتتاح', 'تدشين', 'إطلاق', 'اطلاق', 'توقيع', 'اتفاقية', 'مهرجان', 'معرض',
  'انتخابات', 'تصويت', 'إضراب', 'اضراب', 'تظاهرة', 'احتجاج', 'عملية', 'اعتقال',
  'جائزة', 'تكريم', 'وفاة', 'تشييع', 'إصدار', 'عرض', 'أمسية', 'ندوة',
];

const BILINGUAL_EVENT_TERMS: Array<{ ar: string[]; en: string[] }> = [
  { ar: ['رئيس الوزراء', 'رئيس مجلس الوزراء'], en: ['prime minister', 'sudani', 'al-sudani'] },
  { ar: ['رئيس الجمهورية', 'الرئيس'], en: ['president'] },
  { ar: ['رئيس البرلمان', 'رئيس مجلس النواب'], en: ['parliament speaker', 'speaker of parliament'] },
  { ar: ['وزير الخارجية'], en: ['foreign minister'] },
  { ar: ['وزير الدفاع'], en: ['defense minister', 'defence minister'] },
  { ar: ['وزير الداخلية'], en: ['interior minister'] },
  { ar: ['وزير النفط'], en: ['oil minister'] },
  { ar: ['وزير المالية'], en: ['finance minister'] },
  { ar: ['مجلس النواب', 'البرلمان'], en: ['parliament', 'council of representatives'] },
  { ar: ['اجتماع', 'لقاء', 'مباحثات', 'مفاوضات'], en: ['meeting', 'talks', 'negotiations'] },
  { ar: ['قمة', 'مؤتمر'], en: ['summit', 'conference', 'press conference'] },
  { ar: ['اتفاقية', 'توقيع'], en: ['agreement', 'signed', 'deal', 'treaty'] },
  { ar: ['افتتاح', 'تدشين', 'إطلاق', 'اطلاق'], en: ['opening', 'inauguration', 'launch'] },
  { ar: ['مهرجان', 'معرض'], en: ['festival', 'exhibition', 'fair'] },
  { ar: ['انتخابات', 'تصويت'], en: ['election', 'elections', 'voting', 'vote'] },
  { ar: ['تظاهرة', 'احتجاج'], en: ['protest', 'demonstration', 'rally'] },
  { ar: ['مباراة', 'نهائي', 'بطولة'], en: ['match', 'final', 'championship', 'tournament'] },
  { ar: ['حادث', 'انفجار', 'حريق', 'زلزال', 'فيضان', 'عاصفة'], en: ['accident', 'explosion', 'fire', 'earthquake', 'flood', 'storm'] },
  { ar: ['أزمة', 'عقوبات', 'موازنة', 'نفط', 'غاز', 'كهرباء'], en: ['crisis', 'sanctions', 'budget', 'oil', 'gas', 'electricity'] },
  { ar: ['مطار', 'ميناء', 'الفاو'], en: ['airport', 'port', 'al-faw', 'faw'] },
  { ar: ['جامعة', 'متحف', 'آثار', 'تراث'], en: ['university', 'museum', 'archaeology', 'heritage'] },
];

const BILINGUAL_PLACE_NAMES: Record<string, string[]> = {
  'بغداد': ['baghdad'],
  'البصرة': ['basra', 'basrah'],
  'الموصل': ['mosul'],
  'نينوى': ['nineveh', 'ninawa', 'mosul'],
  'أربيل': ['erbil', 'arbil', 'hewler'],
  'اربيل': ['erbil', 'arbil'],
  'السليمانية': ['sulaymaniyah', 'sulaimaniyah', 'slemani'],
  'دهوك': ['duhok', 'dohuk'],
  'كركوك': ['kirkuk'],
  'النجف': ['najaf'],
  'كربلاء': ['karbala'],
  'الأنبار': ['anbar', 'ramadi', 'fallujah'],
  'بابل': ['babylon', 'babil', 'hillah'],
  'ذي قار': ['dhi qar', 'nasiriyah', 'ur'],
  'ميسان': ['maysan', 'amarah'],
  'المثنى': ['muthanna', 'samawah'],
  'القادسية': ['qadisiyah', 'diwaniyah'],
  'واسط': ['wasit', 'kut'],
  'ديالى': ['diyala', 'baqubah'],
  'صلاح الدين': ['salah ad din', 'saladin', 'tikrit', 'samarra'],
  'العراق': ['iraq', 'iraqi'],
  'مصر': ['egypt', 'cairo'],
  'السعودية': ['saudi', 'riyadh', 'jeddah'],
  'الإمارات': ['uae', 'emirates', 'abu dhabi', 'dubai'],
  'الأردن': ['jordan', 'amman'],
  'سوريا': ['syria', 'damascus', 'aleppo'],
  'لبنان': ['lebanon', 'beirut'],
  'فلسطين': ['palestine', 'gaza', 'jerusalem', 'west bank'],
  'غزة': ['gaza'],
  'القدس': ['jerusalem'],
  'تركيا': ['turkey', 'turkiye', 'ankara', 'istanbul'],
  'إيران': ['iran', 'tehran'],
  'قطر': ['qatar', 'doha'],
  'الكويت': ['kuwait'],
  'تونس': ['tunisia', 'tunis'],
  'المغرب': ['morocco', 'rabat'],
  'الجزائر': ['algeria', 'algiers'],
  'السودان': ['sudan', 'khartoum'],
  'اليمن': ['yemen', 'sanaa'],
  'ليبيا': ['libya', 'tripoli'],
  'واشنطن': ['washington'],
  'لندن': ['london'],
  'باريس': ['paris'],
  'موسكو': ['moscow'],
  'بكين': ['beijing'],
  'الأمم المتحدة': ['united nations', 'un '],
};

export interface EventSearchSignals {
  itemTitle: string;
  articleDateMs: number | null;
  articleDateIso: string | null;
  articleYear: string | null;
  people: string[];
  organizations: string[];
  locations: string[];
  englishLocations: string[];
  locationIds: string[];
  countryCodes: string[];
  eventTerms: string[];
  englishEventTerms: string[];
  distinctiveTokens: string[];
  englishTokens: string[];
  queries: string[];
  englishQueries: string[];
  summaryLabel: string[];
}

export interface MediaMatchCandidate {
  url: string;
  title: string;
  description?: string | null;
  sourceName?: string | null;
  pageUrl?: string | null;
  publishedAt?: string | null;
  license?: string | null;
  provider?: string | null;
}

export interface MediaMatchVerdict {
  accepted: boolean;
  score: number;
  reason: string;
  peopleMatched: string[];
  locationsMatched: string[];
  eventTermsMatched: string[];
  dateVerified: boolean;
}

export interface MissingMediaSearchResult {
  imageUrl: string | null;
  imageAlt: string | null;
  imageSourceName: string | null;
  imageLicense: string | null;
  imageOriginUrl: string | null;
  imageAttribution: string | null;
  imageIsIllustrative: boolean;
  imageMatchReason: string | null;
  addedGalleryImages: NewsGalleryImage[];
  addedVideos: NewsVideoInfo[];
  providersChecked: string[];
  queriesUsed: string[];
  entitiesExtracted: string[];
  status: NewsMediaSearchMeta['status'];
  error: string | null;
}

function tokenizeNormalized(text: string): string[] {
  const norm = normalizeArabicText(text || '');
  return norm
    .split(/[^a-z0-9\u0600-\u06FF]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !GENERIC_STOPWORDS.has(t.toLowerCase()));
}

function containsWholePhrase(normText: string, phrase: string): boolean {
  const normPhrase = normalizeArabicText(phrase || '');
  if (!normPhrase || normPhrase.length < 2) return false;
  const escaped = normPhrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const re = new RegExp(`(?:^|[^a-z0-9\\u0600-\\u06FF])${escaped}(?:$|[^a-z0-9\\u0600-\\u06FF])`, 'i');
  return re.test(normText);
}

function uniqueNonEmpty(list: string[], max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = (raw || '').trim().replace(/\s+/g, ' ');
    if (clean.length < 3) continue;
    const key = normalizeArabicText(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Extracts people, organizations, exact locations, event terms, dates & distinctive tokens
 * from the FULL article (title + summary + full body + keywords), NEVER just the title.
 */
export function extractEventSearchSignals(
  item: Pick<
    NewsItem,
    'title' | 'summary' | 'body' | 'keywords' | 'governorateId' | 'governorateNameAr' | 'countryCode' | 'countryNameAr' | 'publishedAt' | 'originalTitle'
  >
): EventSearchSignals {
  const title = (item.title || item.originalTitle || '').trim();
  const fullText = [title, item.summary || '', item.body || '', (item.keywords || []).join(' ')].join('\n');
  const normFull = normalizeArabicText(fullText);

  // 1. Named people (Arabic honorific patterns + capitalized Latin names)
  const ARABIC_NON_NAME_WORDS = new Set([
    'يعقد', 'يعلن', 'يلتقي', 'يؤكد', 'يبحث', 'يناقش', 'يستقبل', 'يشارك', 'يشهد', 'يطالب',
    'يحذر', 'يوقع', 'يجري', 'يدعو', 'يزور', 'يوجه', 'يرفض', 'يوافق', 'يصدر', 'يتابع',
    'يتوجه', 'يصل', 'يغادر', 'يفتتح', 'يختتم', 'يحضر', 'يكشف', 'يوضح', 'يشير', 'يتحدث',
    'يشدد', 'يعتبر', 'يرى', 'يقول', 'عقد', 'اعلن', 'أعلن', 'التقى', 'اكد', 'أكد', 'بحث',
    'ناقش', 'استقبل', 'شارك', 'شهد', 'طالب', 'حذر', 'وقع', 'اجرى', 'أجرى', 'دعا', 'زار',
    'وجه', 'رفض', 'وافق', 'اصدر', 'أصدر', 'تابع', 'توجه', 'وصل', 'غادر', 'افتتح', 'اختتم',
    'حضر', 'كشف', 'اوضح', 'أوضح', 'اشار', 'أشار', 'تحدث', 'شدد', 'قال', 'حول', 'بشأن',
    'خلال', 'بعد', 'قبل', 'اليوم', 'أمس', 'امس', 'غدا', 'غداً', 'في', 'من', 'على', 'عن',
    'مع', 'إلى', 'الى', 'أن', 'ان', 'الذي', 'التي', 'العراقي', 'العراقية', 'الجديد', 'الجديدة',
  ].map((w) => normalizeArabicText(w)));
  const rawPeople: string[] = [];
  const personRe = new RegExp(
    `(?:${ARABIC_PERSON_TRIGGERS.join('|')})\\s+([\\u0600-\\u06FF]{2,}(?:\\s+[\\u0600-\\u06FF]{2,}){1,2})`,
    'g'
  );
  for (const m of fullText.matchAll(personRe)) {
    const name = (m[1] || '')
      .replace(/^(في|من|على|عن|مع|إلى|الى|أن|ان|الذي|التي|قال|أكد)\s+/i, '')
      .split(/\s+(?:في|من|على|عن|مع|إلى|الى|أن|ان|بعد|قبل|خلال|بأن|لـ|و)/)[0]
      .trim();
    const parts = name.split(/\s+/);
    const hasNonNameWord = parts.some((p) => ARABIC_NON_NAME_WORDS.has(normalizeArabicText(p)));
    if (!hasNonNameWord && parts.length >= 2 && name.length >= 6 && name.length <= 42) {
      rawPeople.push(name);
    }
  }
  // Latin proper names (2-3 capitalized words)
  for (const m of fullText.matchAll(/\b([A-Z][a-z]{2,}\s+[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)\b/g)) {
    const candidate = m[1].trim();
    if (!/^(New York|United Nations|United States|European Union|Middle East|Associated Press)$/i.test(candidate)) {
      rawPeople.push(candidate);
    }
  }
  const people = uniqueNonEmpty(rawPeople, 6);

  // 2. Organizations / institutions
  const rawOrgs: string[] = [];
  const orgRe = new RegExp(
    `((?:${ARABIC_ORG_TRIGGERS.join('|')})\\s+[\\u0600-\\u06FF]{2,}(?:\\s+[\\u0600-\\u06FF]{2,}){0,2})`,
    'g'
  );
  for (const m of fullText.matchAll(orgRe)) {
    const org = (m[1] || '')
      .split(/\s+(?:في|من|على|عن|مع|إلى|الى|أن|ان|بعد|قبل|خلال|لـ|و)/)[0]
      .trim();
    if (org.length >= 6 && org.length <= 48) {
      rawOrgs.push(org);
    }
  }
  const organizations = uniqueNonEmpty(rawOrgs, 6);

  // 3. Locations (exact governorates, countries, & mentioned places)
  const locations: string[] = [];
  const locationIds: string[] = [];
  const countryCodes: string[] = [];

  if (item.governorateNameAr) locations.push(item.governorateNameAr);
  if (item.governorateId) locationIds.push(item.governorateId);
  if (item.countryCode) countryCodes.push(item.countryCode.toUpperCase());
  if (item.countryNameAr && item.countryNameAr !== 'غير محدد') locations.push(item.countryNameAr);

  for (const gov of IRAQ_GOVERNORATES) {
    if (containsWholePhrase(normFull, gov.nameAr)) {
      if (!locationIds.includes(gov.id)) locationIds.push(gov.id);
      locations.push(gov.nameAr);
    }
  }
  for (const c of NEWS_COUNTRIES) {
    if (c.code === 'GLOBAL' || c.code === 'UN') continue;
    if (containsWholePhrase(normFull, c.nameAr)) {
      if (!countryCodes.includes(c.code)) countryCodes.push(c.code);
      locations.push(c.nameAr);
    }
  }
  const uniqueLocations = uniqueNonEmpty(locations, 8);

  // 4. Event action terms present in full article
  const eventTerms = uniqueNonEmpty(
    EVENT_ACTION_TERMS.filter((term) => normFull.includes(normalizeArabicText(term))),
    6
  );

  // 5. Date cues
  const parsedDateMs = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
  const articleDateMs = Number.isNaN(parsedDateMs) ? null : parsedDateMs;
  const articleDateIso = articleDateMs ? new Date(articleDateMs).toISOString().slice(0, 10) : null;
  const articleYear = articleDateIso ? articleDateIso.slice(0, 4) : null;

  // 6. Distinctive tokens weighted by title + keywords + repeated body terms
  const tokenCounts = new Map<string, number>();
  for (const t of tokenizeNormalized(title)) {
    tokenCounts.set(t, (tokenCounts.get(t) ?? 0) + 4);
  }
  for (const kw of item.keywords || []) {
    for (const t of tokenizeNormalized(kw)) {
      tokenCounts.set(t, (tokenCounts.get(t) ?? 0) + 3);
    }
  }
  for (const t of tokenizeNormalized(item.summary || '')) {
    tokenCounts.set(t, (tokenCounts.get(t) ?? 0) + 2);
  }
  for (const t of tokenizeNormalized((item.body || '').slice(0, 6000))) {
    tokenCounts.set(t, (tokenCounts.get(t) ?? 0) + 1);
  }
  const sortedTokens = Array.from(tokenCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tok]) => tok);
  const distinctiveTokens = sortedTokens.slice(0, 18);
  const englishTokens = sortedTokens.filter((t) => /^[a-z0-9]{3,}$/i.test(t)).slice(0, 10);

  // 7. Bilingual EN equivalents (so English-indexed archives & video APIs can match real events!)
  const visualAnalysis = analyzeContentForVisualSearch({
    query: title,
    title,
    content: (item.body || item.summary || '').slice(0, 1500),
    keywords: [...people, ...organizations, ...eventTerms, ...(item.keywords ?? [])].slice(0, 12),
    contentType: 'news',
  });
  const englishLocations: string[] = [];
  for (const loc of uniqueLocations) {
    const cleanLoc = loc.replace(/^(محافظة|مدينة)\s+/i, '').trim();
    const mapped = BILINGUAL_PLACE_NAMES[loc] || BILINGUAL_PLACE_NAMES[cleanLoc];
    if (mapped) englishLocations.push(...mapped);
  }
  const englishEventTerms: string[] = [];
  for (const pair of BILINGUAL_EVENT_TERMS) {
    if (pair.ar.some((a) => normFull.includes(normalizeArabicText(a)))) {
      englishEventTerms.push(...pair.en);
    }
  }
  const uniqueEnLocations = uniqueNonEmpty(englishLocations, 10);
  const uniqueEnEventTerms = uniqueNonEmpty(englishEventTerms, 10);
  const englishQueries = uniqueNonEmpty(
    [
      ...visualAnalysis.searchQueries,
      [uniqueEnLocations[0] || '', uniqueEnEventTerms[0] || '', articleYear || ''].filter(Boolean).join(' '),
      [...englishTokens.slice(0, 4), uniqueEnLocations[0] || '', articleYear || ''].filter(Boolean).join(' '),
    ].filter((q) => q.trim().length >= 5),
    4
  );

  // 8. Build focused, event-specific queries (NEVER generic category words!)
  const queries: string[] = [];
  const mainPlace = item.governorateNameAr || (item.countryNameAr !== 'غير محدد' ? item.countryNameAr : '') || '';
  const mainEvent = eventTerms[0] || '';
  const mainPerson = people[0] || '';
  const mainOrg = organizations[0] || '';

  if (mainPerson && mainEvent) {
    queries.push([mainPerson, mainEvent, mainPlace, articleYear].filter(Boolean).join(' '));
  }
  if (mainEvent && mainOrg) {
    queries.push([mainEvent, mainOrg, mainPlace, articleYear].filter(Boolean).join(' '));
  }
  if (title.length >= 10) {
    queries.push([title.slice(0, 95), articleYear].filter(Boolean).join(' '));
  }
  if (mainPerson && mainPlace) {
    queries.push([mainPerson, mainPlace, articleYear].filter(Boolean).join(' '));
  }
  if (distinctiveTokens.length >= 3) {
    queries.push([...distinctiveTokens.slice(0, 5), mainPlace].filter(Boolean).join(' '));
  }

  const summaryLabel = uniqueNonEmpty([...people.slice(0, 2), ...organizations.slice(0, 2), ...uniqueLocations.slice(0, 2), ...eventTerms.slice(0, 2)], 8);

  return {
    itemTitle: title,
    articleDateMs,
    articleDateIso,
    articleYear,
    people,
    organizations,
    locations: uniqueLocations,
    englishLocations: uniqueEnLocations,
    locationIds,
    countryCodes,
    eventTerms,
    englishEventTerms: uniqueEnEventTerms,
    distinctiveTokens,
    englishTokens,
    queries: uniqueNonEmpty(queries, 4),
    englishQueries,
    summaryLabel,
  };
}

/**
 * Strictly evaluates whether a candidate image or video truly belongs to the SAME event.
 * Rejects generic topic/city/stock matches, conflicting places/people, and stale dates.
 */
export function evaluateMediaEventMatch(
  candidate: MediaMatchCandidate,
  signals: EventSearchSignals,
  opts?: { strictThreshold?: number; maxAgeDays?: number }
): MediaMatchVerdict {
  const threshold = opts?.strictThreshold ?? MIN_EVENT_MATCH_SCORE;
  const maxAgeDays = opts?.maxAgeDays ?? MAX_CURRENT_EVENT_AGE_DAYS;

  const reject = (reason: string, score = 0): MediaMatchVerdict => ({
    accepted: false,
    score,
    reason,
    peopleMatched: [],
    locationsMatched: [],
    eventTermsMatched: [],
    dateVerified: false,
  });

  // Safety & source policy checks
  let safeHost = '';
  try {
    const u = validateSafeExternalUrl(candidate.url);
    safeHost = u.hostname.toLowerCase();
  } catch {
    return reject('رابط الوسيط غير آمن أو غير صالح.');
  }
  if (BLOCKED_HOSTS.test(safeHost)) {
    return reject('المصدر غير مسموح حسب سياسة المجلة.');
  }

  const rawCombined = [candidate.title || '', candidate.description || '', candidate.sourceName || ''].join(' ');
  if (REJECTED_MEDIA_TERMS.test(`${candidate.url} ${candidate.title}`)) {
    return reject('الملف يبدو شعاراً أو رسماً توضيحياً أو قالباً عاماً وليس توثيقاً للحدث.');
  }

  const candNorm = normalizeArabicText(rawCombined);
  const candTokens = new Set(tokenizeNormalized(rawCombined));

  let score = 0;

  // 1. Check location consistency (bilingual whole-phrase matching + strict governorate/country conflict check)
  const locationsMatched: string[] = [];
  const matchedGovIds = new Set<string>();
  const candLower = rawCombined.toLowerCase();
  for (const loc of signals.locations) {
    if (containsWholePhrase(candNorm, loc)) {
      locationsMatched.push(loc);
    }
  }
  for (const enLoc of signals.englishLocations ?? []) {
    if (containsWholePhrase(candLower, enLoc)) {
      if (!locationsMatched.includes(enLoc)) locationsMatched.push(enLoc);
    }
  }
  for (const gov of IRAQ_GOVERNORATES) {
    const enVariants = BILINGUAL_PLACE_NAMES[gov.nameAr] ?? [];
    if (containsWholePhrase(candNorm, gov.nameAr) || enVariants.some((v) => containsWholePhrase(candLower, v))) {
      matchedGovIds.add(gov.id);
    }
  }

  // Detect conflicting Iraqi governorate explicitly named in candidate (even if country العراق matches!)
  if (signals.locationIds.length > 0) {
    const hasExpectedGov = signals.locationIds.some((id) => matchedGovIds.has(id));
    if (!hasExpectedGov && matchedGovIds.size > 0) {
      const wrongGovId = Array.from(matchedGovIds)[0];
      const wrongGovName = IRAQ_GOVERNORATES.find((g) => g.id === wrongGovId)?.nameAr || wrongGovId;
      return reject(`المكان في الوسيط (${wrongGovName}) يختلف عن موقع الخبر (${signals.locations[0] || ''}).`);
    }
  }
  // Detect conflicting country explicitly named in candidate
  if (signals.countryCodes.length > 0 && locationsMatched.length === 0) {
    for (const c of NEWS_COUNTRIES) {
      if (c.code === 'GLOBAL' || c.code === 'UN' || signals.countryCodes.includes(c.code)) continue;
      const enVariants = BILINGUAL_PLACE_NAMES[c.nameAr] ?? [];
      if (containsWholePhrase(candNorm, c.nameAr) || enVariants.some((v) => containsWholePhrase(candLower, v))) {
        return reject(`الدولة في الوسيط (${c.nameAr}) لا تطابق دولة الخبر.`);
      }
    }
  }
  if (locationsMatched.length > 0) {
    score += 22;
  }

  // 2. Check named people identity
  const peopleMatched: string[] = [];
  for (const person of signals.people) {
    const normPerson = normalizeArabicText(person);
    const parts = normPerson.split(/\s+/).filter((p) => p.length >= 3);
    if (candNorm.includes(normPerson)) {
      peopleMatched.push(person);
    } else if (parts.length >= 2 && parts.every((p) => candNorm.includes(p))) {
      peopleMatched.push(person);
    }
  }
  if (peopleMatched.length > 0) {
    score += 34;
  }

  // 3. Check organizations
  let orgsMatched = 0;
  for (const org of signals.organizations) {
    const normOrg = normalizeArabicText(org);
    const orgTokens = tokenizeNormalized(org);
    if (candNorm.includes(normOrg) || (orgTokens.length >= 2 && orgTokens.every((t) => candTokens.has(t)))) {
      orgsMatched += 1;
    }
  }
  if (orgsMatched > 0) {
    score += Math.min(24, orgsMatched * 16);
  }

  // 4. Check event action terms (Arabic + bilingual English equivalents)
  const eventTermsMatched = signals.eventTerms.filter((term) => candNorm.includes(normalizeArabicText(term)));
  const enEventMatched = (signals.englishEventTerms ?? []).filter((term) => containsWholePhrase(candLower, term));
  for (const enTerm of enEventMatched) {
    if (!eventTermsMatched.includes(enTerm)) eventTermsMatched.push(enTerm);
  }
  if (eventTermsMatched.length > 0) {
    score += Math.min(30, eventTermsMatched.length * 14);
  }

  // 5. Check distinctive content token overlap (from full article + English tokens)
  const matchedDistinctive = signals.distinctiveTokens.filter((t) => candTokens.has(t));
  for (const enTok of signals.englishTokens ?? []) {
    if (candTokens.has(enTok.toLowerCase()) && !matchedDistinctive.includes(enTok)) {
      matchedDistinctive.push(enTok);
    }
  }
  const overlapRatio = signals.distinctiveTokens.length > 0
    ? matchedDistinctive.length / Math.min(8, signals.distinctiveTokens.length)
    : 0;

  if (matchedDistinctive.length >= 4) {
    score += 36;
  } else if (matchedDistinctive.length === 3) {
    score += 26;
  } else if (matchedDistinctive.length === 2) {
    score += 14;
  } else if (matchedDistinctive.length === 1) {
    score += 5;
  }

  if (overlapRatio >= 0.6) score += 10;

  // Reject if NO specific event/person/org/distinctive overlap (city-only or generic match!)
  const hasSpecificAnchor =
    peopleMatched.length > 0 ||
    orgsMatched > 0 ||
    eventTermsMatched.length > 0 ||
    matchedDistinctive.length >= 3;

  if (!hasSpecificAnchor) {
    return reject('الوسيط عام أو مرتبط بالمكان فقط دون تطابق مع الحدث المذكور.', score);
  }

  // 6. Date relevance check
  let dateVerified = false;
  if (candidate.publishedAt && signals.articleDateMs) {
    const candMs = Date.parse(candidate.publishedAt);
    if (!Number.isNaN(candMs)) {
      const diffDays = Math.abs(signals.articleDateMs - candMs) / 86_400_000;
      if (diffDays <= maxAgeDays) {
        score += 18;
        dateVerified = true;
      } else if (diffDays <= 90 && (peopleMatched.length > 0 || orgsMatched > 0)) {
        // Older verified photo/video of same person/org is still downgraded to prevent event confusion
        score -= 22;
      } else {
        return reject(
          `تاريخ الوسيط (${new Date(candMs).toISOString().slice(0, 10)}) بعيد عن تاريخ الحدث (${signals.articleDateIso}).`,
          Math.max(0, score - 30)
        );
      }
    }
  } else if (signals.articleYear && candidate.title.includes(signals.articleYear)) {
    score += 8;
    dateVerified = true;
  } else {
    // Unknown date demands stronger exact-event overlap (people/event/tokens)
    score -= 12;
  }

  // If article explicitly names people AND candidate has unknown date and NO person match -> reject
  if (signals.people.length > 0 && peopleMatched.length === 0 && matchedDistinctive.length < 4) {
    return reject(`لم يتطابق الوسيط مع الشخصيات المذكورة في الخبر (${signals.people[0]}).`, score);
  }

  // Official verified license / news source bonus (only when already event-anchored)
  if (candidate.license && /(cc|public domain|open)/i.test(candidate.license)) {
    score += 4;
  }

  if (score < threshold) {
    return reject(`درجة التطابق (${score}) أقل من الحد المطلوب (${threshold}) لضمان عدم إرفاق وسيط غير مطابق.`, score);
  }

  const reasons: string[] = [];
  if (peopleMatched.length > 0) reasons.push(`مطابقة الشخصية: ${peopleMatched[0]}`);
  if (locationsMatched.length > 0) reasons.push(`المكان: ${locationsMatched[0]}`);
  if (eventTermsMatched.length > 0) reasons.push(`الحدث: ${eventTermsMatched[0]}`);
  if (orgsMatched > 0) reasons.push('مطابقة الجهة المعنية');
  if (dateVerified) reasons.push('تاريخ مطابق للخبر');

  return {
    accepted: true,
    score: Math.min(100, score),
    reason: reasons.join(' · ') || `تطابق دلالي عالٍ (${matchedDistinctive.length} عناصر).`,
    peopleMatched,
    locationsMatched,
    eventTermsMatched,
    dateVerified,
  };
}

/**
 * Searches official public Dailymotion API (no key required) for embeddable videos.
 * Only returns videos where `allow_embed === true`.
 */
async function searchDailymotionVideos(
  query: string,
  fetcher: typeof fetch
): Promise<MediaMatchCandidate[]> {
  const clean = (query || '').trim().slice(0, 120);
  if (!clean) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VIDEO_API_TIMEOUT_MS);
  try {
    const url =
      `https://api.dailymotion.com/videos?search=${encodeURIComponent(clean)}` +
      `&limit=8&sort=recent&fields=id,title,description,url,thumbnail_720_url,thumbnail_480_url,duration,created_time,allow_embed,owner.screenname`;
    const res = await fetcher(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'ALMASAHA-Newsroom/2.2' },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      list?: Array<{
        id?: string;
        title?: string;
        description?: string;
        url?: string;
        thumbnail_720_url?: string;
        thumbnail_480_url?: string;
        duration?: number;
        created_time?: number;
        allow_embed?: boolean;
        'owner.screenname'?: string;
      }>;
    };
    const out: Array<MediaMatchCandidate & { _thumb?: string; _duration?: number }> = [];
    for (const row of data.list ?? []) {
      if (!row.id || row.allow_embed !== true) continue;
      const watchUrl = row.url || `https://www.dailymotion.com/video/${row.id}`;
      out.push({
        url: watchUrl,
        title: row.title || '',
        description: row.description || '',
        sourceName: row['owner.screenname'] || 'Dailymotion',
        pageUrl: watchUrl,
        publishedAt: typeof row.created_time === 'number' ? new Date(row.created_time * 1000).toISOString() : null,
        license: 'تضمين رسمي (Dailymotion)',
        provider: 'dailymotion',
        _thumb: row.thumbnail_720_url || row.thumbnail_480_url || undefined,
        _duration: typeof row.duration === 'number' ? row.duration : undefined,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches official Internet Archive Video API (open/public/CC, no key required).
 */
async function searchInternetArchiveVideos(
  query: string,
  fetcher: typeof fetch
): Promise<MediaMatchCandidate[]> {
  const clean = (query || '').trim().replace(/["']/g, '').slice(0, 100);
  if (!clean) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VIDEO_API_TIMEOUT_MS);
  try {
    const q = `(${clean}) AND mediatype:movies`;
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
      `&fl[]=identifier,title,description,date,publicdate,creator,licenseurl` +
      `&sort[]=publicdate+desc&rows=6&page=1&output=json`;
    const res = await fetcher(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'ALMASAHA-Newsroom/2.2' },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string;
          description?: string | string[];
          date?: string;
          publicdate?: string;
          creator?: string | string[];
          licenseurl?: string;
        }>;
      };
    };

    const results: MediaMatchCandidate[] = [];
    for (const doc of (data.response?.docs ?? []).slice(0, 4)) {
      if (!doc.identifier) continue;
      // Resolve direct MP4 stream safely from Archive metadata endpoint
      const metaCtrl = new AbortController();
      const metaTimer = setTimeout(() => metaCtrl.abort(), 5000);
      try {
        const metaRes = await fetcher(`https://archive.org/metadata/${encodeURIComponent(doc.identifier)}`, {
          method: 'GET',
          headers: { Accept: 'application/json', 'User-Agent': 'ALMASAHA-Newsroom/2.2' },
          signal: metaCtrl.signal,
        });
        if (!metaRes.ok) continue;
        const meta = (await metaRes.json()) as {
          files?: Array<{ name?: string; format?: string }>;
        };
        const mp4 = (meta.files ?? []).find(
          (f) => f.name && /\.mp4$/i.test(f.name) && !/sample|thumb/i.test(f.name)
        );
        if (!mp4?.name) continue;
        const desc = Array.isArray(doc.description) ? doc.description.join(' ') : doc.description || '';
        const creator = Array.isArray(doc.creator) ? doc.creator.join(' ') : doc.creator || 'Internet Archive';
        results.push({
          url: `https://archive.org/download/${encodeURIComponent(doc.identifier)}/${encodeURIComponent(mp4.name)}`,
          title: doc.title || '',
          description: desc.slice(0, 500),
          sourceName: creator,
          pageUrl: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
          publishedAt: doc.date || doc.publicdate || null,
          license: doc.licenseurl || 'أرشيف مفتوح (Internet Archive)',
          provider: 'direct',
        });
      } catch {
        continue;
      } finally {
        clearTimeout(metaTimer);
      }
    }
    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Searches official YouTube Data API v3 ONLY when YOUTUBE_API_KEY is configured in server env.
 * Requests `videoEmbeddable=true` and `publishedAfter` near event date.
 */
async function searchYouTubeOfficialVideos(
  query: string,
  apiKey: string,
  articleDateMs: number | null,
  fetcher: typeof fetch
): Promise<MediaMatchCandidate[]> {
  if (!apiKey || !query.trim()) return [];
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), VIDEO_API_TIMEOUT_MS);
  try {
    const params = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      safeSearch: 'strict',
      maxResults: '8',
      order: 'relevance',
      q: query.trim().slice(0, 140),
      key: apiKey,
    });
    if (articleDateMs) {
      params.set('publishedAfter', new Date(articleDateMs - 14 * 86_400_000).toISOString());
      params.set('publishedBefore', new Date(articleDateMs + 14 * 86_400_000).toISOString());
    }
    const res = await fetcher(`https://www.googleapis.com/youtube/v3/search?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: ctrl.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        id?: { videoId?: string };
        snippet?: {
          title?: string;
          description?: string;
          publishedAt?: string;
          channelTitle?: string;
          thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
        };
      }>;
    };
    const out: Array<MediaMatchCandidate & { _thumb?: string }> = [];
    for (const row of data.items ?? []) {
      const vid = row.id?.videoId;
      if (!vid) continue;
      out.push({
        url: `https://www.youtube.com/watch?v=${vid}`,
        title: row.snippet?.title || '',
        description: row.snippet?.description || '',
        sourceName: row.snippet?.channelTitle || 'YouTube',
        pageUrl: `https://www.youtube.com/watch?v=${vid}`,
        publishedAt: row.snippet?.publishedAt || null,
        license: 'تضمين رسمي (YouTube)',
        provider: 'youtube',
        _thumb: row.snippet?.thumbnails?.high?.url || row.snippet?.thumbnails?.medium?.url,
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export interface FindMissingMediaOptions {
  fetchImpl?: typeof fetch;
  imageValidatorFn?: typeof validateNewsImageUrl;
  globalImageSearchFn?: typeof runGlobalImageSearch;
  enrichSourceFn?: typeof enrichNewsItemFromSource;
  skipRemoteVideoSearch?: boolean;
  skipRemoteImageSearch?: boolean;
  nowMs?: number;
}

function isRetryAllowed(item: NewsItem, nowMs: number, force = false): boolean {
  if (force) return true;
  const meta = item.mediaSearch;
  if (!meta) return true;
  if (meta.attempts >= MAX_SEARCH_ATTEMPTS) return false;
  if (meta.nextRetryAt && Date.parse(meta.nextRetryAt) > nowMs) return false;
  return true;
}

export function itemNeedsMediaSearch(item: NewsItem): { needsImage: boolean; needsVideo: boolean } {
  const needsImage = !item.imageUrl || !item.imageUrl.trim();
  const hasAnyVideo = Boolean(item.video?.url || (item.videos && item.videos.length > 0));
  const needsVideo = !hasAnyVideo;
  return { needsImage, needsVideo };
}

/**
 * Discovers and strictly verifies missing event-specific images AND videos for a news item.
 * NEVER throws; NEVER modifies article text, title, date, or slug.
 */
export async function findMissingMediaForNewsItem(
  item: NewsItem,
  env: NewsRuntimeEnv & GlobalMediaRuntimeEnv,
  opts?: FindMissingMediaOptions
): Promise<MissingMediaSearchResult> {
  const fetcher = opts?.fetchImpl ?? fetch;
  const validateImg = opts?.imageValidatorFn ?? validateNewsImageUrl;
  const globalImgSearch = opts?.globalImageSearchFn ?? runGlobalImageSearch;
  const enrichSource = opts?.enrichSourceFn ?? enrichNewsItemFromSource;

  const { needsImage, needsVideo } = itemNeedsMediaSearch(item);
  const signals = extractEventSearchSignals(item);
  const providersChecked: string[] = [];
  const warnings: string[] = [];

  let foundImageUrl: string | null = null;
  let foundImageSource: string | null = null;
  let foundImageLicense: string | null = null;
  let foundImageOriginUrl: string | null = null;
  let foundImageAttribution: string | null = null;
  let foundImageIsIllustrative = false;
  let foundImageMatchReason: string | null = null;
  const addedGalleryImages: NewsGalleryImage[] = [];
  const seenImgKeys = new Set<string>(
    [item.imageUrl, ...(item.galleryImages ?? []).map((g) => g.url)]
      .filter((u): u is string => Boolean(u))
      .map((u) => u.split('?')[0].toLowerCase())
  );

  const addedVideos: NewsVideoInfo[] = [];
  const seenVideoKeys = new Set<string>(
    [item.video, ...(item.videos ?? [])]
      .filter((v): v is NewsVideoInfo => Boolean(v?.url))
      .map((v) => (v.embedUrl || v.url).toLowerCase())
  );
  let videoMatchReason: string | null = null;

  const pushVerifiedImage = (img: NewsGalleryImage, isPrimaryCandidate: boolean, reason: string) => {
    const key = img.url.split('?')[0].toLowerCase();
    if (seenImgKeys.has(key)) return;
    seenImgKeys.add(key);
    if (isPrimaryCandidate && needsImage && !foundImageUrl) {
      foundImageUrl = img.url;
      foundImageSource = img.sourceName || item.sourceName;
      foundImageLicense = img.license || null;
      foundImageOriginUrl = img.pageUrl || item.sourceUrl;
      foundImageAttribution = img.attribution || null;
      foundImageIsIllustrative = false;
      foundImageMatchReason = reason;
    } else if (addedGalleryImages.length < MAX_GALLERY_ADDITIONS) {
      addedGalleryImages.push(img);
    }
  };

  const pushVerifiedVideo = (v: NewsVideoInfo, reason: string) => {
    const key = (v.embedUrl || v.url).toLowerCase();
    if (seenVideoKeys.has(key) || addedVideos.length >= MAX_VIDEO_RESULTS) return;
    seenVideoKeys.add(key);
    addedVideos.push({
      ...v,
      matchReason: reason,
      coverMeta: v.coverMeta ?? buildVideoCoverMeta(item, v),
    });
    if (!videoMatchReason) videoMatchReason = reason;
  };

  // PRIORITY 1: Re-check original source page + corroborating additionalSources[]
  // (Highest trust: same exact event reported by the approved sources!)
  const sourceUrlsToCheck: Array<{ url: string; name: string }> = [];
  if (item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) && (needsImage || needsVideo)) {
    sourceUrlsToCheck.push({ url: item.sourceUrl, name: item.sourceName });
  }
  for (const extra of (item.additionalSources ?? []).slice(0, 3)) {
    if (extra.url && /^https?:\/\//i.test(extra.url)) {
      sourceUrlsToCheck.push({ url: extra.url, name: extra.name });
    }
  }

  for (const src of sourceUrlsToCheck) {
    if (!needsImage && !needsVideo && addedVideos.length >= MAX_VIDEO_RESULTS) break;
    try {
      providersChecked.push(`source:${src.name}`);
      const enriched = await enrichSource(
        {
          title: item.title,
          summary: item.summary,
          body: item.body,
          sourceUrl: src.url,
          sourceName: src.name,
          imageUrl: null,
          category: item.category,
          countryNameAr: item.countryNameAr,
          governorateNameAr: item.governorateNameAr,
          publishedAt: item.publishedAt,
          publishedAtIraq: item.publishedAtIraq,
          isBreaking: item.isBreaking,
          sourceUpdatedAt: item.sourceUpdatedAt,
        },
        { fetchImpl: fetcher, timeoutMs: 8000 }
      );

      if (needsImage && enriched.primaryImageUrl) {
        const check = await validateImg(enriched.primaryImageUrl).catch(() => ({ ok: false as const }));
        if (check.ok && 'url' in check && check.url) {
          pushVerifiedImage(
            {
              url: check.url,
              alt: item.title,
              sourceName: src.name,
              license: 'صورة الخبر الأصلية من المصدر',
              pageUrl: src.url,
              attribution: `المصدر: ${src.name}`,
            },
            true,
            `صورة أصلية من صفحة الحدث (${src.name})`
          );
        }
      }

      for (const gImg of enriched.galleryImages.slice(0, 4)) {
        const check = await validateImg(gImg.url).catch(() => ({ ok: false as const }));
        if (check.ok && 'url' in check && check.url) {
          pushVerifiedImage(
            {
              ...gImg,
              url: check.url,
              sourceName: gImg.sourceName || src.name,
              pageUrl: src.url,
              license: 'صورة أصلية من صفحة الحدث',
            },
            false,
            `صورة مرافقة من صفحة الحدث (${src.name})`
          );
        }
      }

      if (needsVideo && enriched.video?.url) {
        pushVerifiedVideo(
          {
            ...enriched.video,
            sourceName: enriched.video.sourceName || src.name,
            license: 'فيديو أصلي مرفق بالخبر لدى المصدر',
            matchScore: 95,
          },
          `فيديو أصلي مرفق بالخبر لدى ${src.name}`
        );
      }
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : `تعذّر فحص ${src.name}`);
    }
  }

  // PRIORITY 2: Official & open Global Image Search Engine with STRICT event matching
  if (needsImage && !foundImageUrl && !opts?.skipRemoteImageSearch) {
    try {
      providersChecked.push('global_image_engine');
      const primaryQuery = signals.queries[0] || item.title;
      const searchRes = await globalImgSearch(
        {
          query: primaryQuery,
          title: item.title,
          content: item.body,
          keywords: [...signals.people, ...signals.organizations, ...signals.eventTerms, ...(item.keywords ?? [])].slice(0, 12),
          contentType: 'news',
          mode: 'news',
          orientation: 'wide_news',
          sortBy: 'relevance',
          limit: 16,
        },
        env
      );

      const scored: Array<{ cand: (typeof searchRes.results)[number]; verdict: MediaMatchVerdict }> = [];
      let skippedUnverifiedRights = 0;
      for (const cand of searchRes.results) {
        if (
          cand.provider === 'pinterest' ||
          cand.rightsCategory === 'rights_unclear' ||
          cand.editorialVerificationStatus === 'needs_rights_review'
        ) {
          skippedUnverifiedRights += 1;
          continue;
        }
        const verdict = evaluateMediaEventMatch(
          {
            url: cand.url,
            title: cand.title || cand.alt,
            description: [cand.attributionText, cand.alt].filter(Boolean).join(' '),
            sourceName: cand.sourceName,
            pageUrl: cand.originalPageUrl,
            license: cand.license,
            provider: cand.provider,
          },
          signals
        );
        if (verdict.accepted) {
          scored.push({ cand, verdict });
        }
      }
      if (skippedUnverifiedRights > 0) {
        warnings.push(
          `تم استبعاد ${skippedUnverifiedRights} نتيجة غير موثّقة الحقوق (مثل Pinterest) من التعيين التلقائي للغلاف؛ تبقى متاحة كمرجع بصري للمراجعة اليدوية داخل محرك الصور العالمي.`
        );
      }

      scored.sort((a, b) => b.verdict.score - a.verdict.score);

      for (const { cand, verdict } of scored.slice(0, 5)) {
        const check = await validateImg(cand.url).catch(() => ({ ok: false as const }));
        if (!check.ok || !('url' in check) || !check.url) continue;
        pushVerifiedImage(
          {
            url: check.url,
            alt: cand.alt || item.title,
            caption: cand.title || null,
            sourceName: cand.sourceName || cand.provider,
            license: cand.license,
            attribution: cand.attributionText || `المصدر: ${cand.sourceName}`,
            pageUrl: cand.originalPageUrl,
          },
          true,
          verdict.reason
        );
      }
    } catch (err) {
      warnings.push(err instanceof Error ? err.message : 'تعذّر البحث في محرك الصور العالمي.');
    }
  }

  // PRIORITY 3: Official embeddable Video Search (YouTube Data API v3, Dailymotion Public API, Internet Archive)
  if ((needsVideo && addedVideos.length === 0) && !opts?.skipRemoteVideoSearch) {
    const arQuery = signals.queries[0] || item.title;
    const enQuery = signals.englishQueries?.[0] || '';
    const rawVideoCandidates: Array<MediaMatchCandidate & { _thumb?: string; _duration?: number }> = [];

    const tasks: Array<Promise<Array<MediaMatchCandidate & { _thumb?: string; _duration?: number }>>> = [];

    if (env.YOUTUBE_API_KEY?.trim()) {
      providersChecked.push('youtube_api');
      tasks.push(searchYouTubeOfficialVideos(arQuery, env.YOUTUBE_API_KEY.trim(), signals.articleDateMs, fetcher));
    }

    providersChecked.push('dailymotion_api');
    tasks.push(searchDailymotionVideos(arQuery, fetcher));
    if (enQuery && enQuery !== arQuery) {
      tasks.push(searchDailymotionVideos(enQuery, fetcher));
    }

    providersChecked.push('internet_archive_video');
    tasks.push(searchInternetArchiveVideos(enQuery || arQuery, fetcher));

    const settled = await Promise.allSettled(tasks);
    for (const s of settled) {
      if (s.status === 'fulfilled') rawVideoCandidates.push(...s.value);
    }

    const scoredVideos: Array<{
      cand: MediaMatchCandidate & { _thumb?: string; _duration?: number };
      verdict: MediaMatchVerdict;
    }> = [];

    for (const cand of rawVideoCandidates) {
      const verdict = evaluateMediaEventMatch(cand, signals);
      if (verdict.accepted) {
        scoredVideos.push({ cand, verdict });
      }
    }
    scoredVideos.sort((a, b) => b.verdict.score - a.verdict.score);

    for (const { cand, verdict } of scoredVideos) {
      if (addedVideos.length >= MAX_VIDEO_RESULTS) break;
      const parsed = parseVideoUrlInfo(cand.url, { articleUrl: item.sourceUrl });
      if (!parsed || !parsed.embeddable) continue;
      const verified = await verifyVideoPlayability(
        {
          url: parsed.url,
          embedUrl: parsed.embedUrl,
          embeddable: parsed.embeddable,
          provider: parsed.provider,
          title: cand.title || item.title,
          thumbnailUrl: cand._thumb || foundImageUrl || item.imageUrl || null,
          sourceName: cand.sourceName || parsed.provider,
          durationSeconds: cand._duration ?? null,
          license: cand.license || null,
          attribution: cand.sourceName ? `المصدر المرئي: ${cand.sourceName}` : null,
          publishedAt: cand.publishedAt || null,
          matchScore: verdict.score,
          matchReason: verdict.reason,
        },
        { fetchImpl: fetcher }
      );
      if (verified.embeddable) {
        pushVerifiedVideo(verified, verdict.reason);
      }
    }
  }

  const foundImg = Boolean(foundImageUrl);
  const foundVid = addedVideos.length > 0;
  const status: NewsMediaSearchMeta['status'] =
    foundImg && foundVid
      ? 'found_both'
      : foundImg
      ? 'found_image'
      : foundVid
      ? 'found_video'
      : warnings.length > 0
      ? 'error'
      : 'no_match';

  return {
    imageUrl: foundImageUrl,
    imageAlt: foundImageUrl ? item.title : null,
    imageSourceName: foundImageSource,
    imageLicense: foundImageLicense,
    imageOriginUrl: foundImageOriginUrl,
    imageAttribution: foundImageAttribution,
    imageIsIllustrative: foundImageIsIllustrative,
    imageMatchReason: foundImageMatchReason,
    addedGalleryImages,
    addedVideos,
    providersChecked: uniqueNonEmpty(providersChecked, 12),
    queriesUsed: uniqueNonEmpty([...signals.queries, ...(signals.englishQueries ?? [])], 6),
    entitiesExtracted: signals.summaryLabel,
    status,
    error: warnings.length > 0 && !foundImg && !foundVid ? warnings.slice(0, 2).join(' | ') : null,
  };
}

/**
 * Safely merges strictly verified missing media into an existing NewsItem IN PLACE.
 * NEVER touches title, summary, body, slug, sourceUrl, publishedAt, or status!
 */
export function applyFoundMediaToItem(
  item: NewsItem,
  found: MissingMediaSearchResult,
  nowMs = Date.now()
): { item: NewsItem; imageAdded: boolean; videoAdded: boolean; galleryAddedCount: number } {
  const nowIso = new Date(nowMs).toISOString();
  const prevAttempts = item.mediaSearch?.attempts ?? 0;
  const nextAttempts = prevAttempts + 1;
  const backoffMin = Math.min(24 * 60, Math.pow(2, nextAttempts) * 10);

  let imageAdded = false;
  let videoAdded = false;

  const nextImageUrl = !item.imageUrl && found.imageUrl ? ((imageAdded = true), found.imageUrl) : item.imageUrl;

  const mergedGallery: NewsGalleryImage[] = [...(item.galleryImages ?? [])];
  const seenGallery = new Set(mergedGallery.map((g) => g.url.split('?')[0].toLowerCase()));
  let galleryAddedCount = 0;
  for (const g of found.addedGalleryImages) {
    const key = g.url.split('?')[0].toLowerCase();
    if (seenGallery.has(key)) continue;
    seenGallery.add(key);
    mergedGallery.push(g);
    galleryAddedCount += 1;
  }

  const existingVideos: NewsVideoInfo[] = [
    ...(item.videos && item.videos.length > 0 ? item.videos : item.video ? [item.video] : []),
  ];
  const seenVid = new Set(existingVideos.map((v) => (v.embedUrl || v.url).toLowerCase()));
  for (const v of found.addedVideos) {
    const key = (v.embedUrl || v.url).toLowerCase();
    if (seenVid.has(key)) continue;
    seenVid.add(key);
    existingVideos.push(v);
    videoAdded = true;
  }

  const primaryVideo = item.video?.url ? item.video : existingVideos[0] ?? null;

  const stillMissing = !nextImageUrl || existingVideos.length === 0;
  const mediaSearch: NewsMediaSearchMeta = {
    lastSearchedAt: nowIso,
    attempts: nextAttempts,
    nextRetryAt:
      stillMissing && nextAttempts < MAX_SEARCH_ATTEMPTS
        ? new Date(nowMs + backoffMin * 60_000).toISOString()
        : null,
    status: found.status,
    entitiesExtracted: found.entitiesExtracted,
    queriesUsed: found.queriesUsed,
    providersChecked: found.providersChecked,
    imageMatchReason: found.imageMatchReason ?? item.mediaSearch?.imageMatchReason ?? null,
    videoMatchReason: found.addedVideos[0]?.matchReason ?? item.mediaSearch?.videoMatchReason ?? null,
    lastError: found.error,
  };

  // Preserve ALL core news fields untouched (text, title, date, slug, source, status)
  const updated: NewsItem = {
    ...item,
    imageUrl: nextImageUrl,
    imageAlt: imageAdded ? found.imageAlt || item.title : item.imageAlt,
    imageSourceName: imageAdded ? found.imageSourceName : item.imageSourceName,
    imageLicense: imageAdded ? found.imageLicense : item.imageLicense,
    imageOriginUrl: imageAdded ? found.imageOriginUrl : item.imageOriginUrl,
    imageAttribution: imageAdded ? found.imageAttribution : item.imageAttribution,
    imageIsIllustrative: imageAdded ? found.imageIsIllustrative : item.imageIsIllustrative,
    coverMeta:
      imageAdded && item.coverMeta
        ? { ...item.coverMeta, isTypographicFallback: false }
        : item.coverMeta,
    video: primaryVideo,
    videos: existingVideos.length > 0 ? existingVideos : undefined,
    galleryImages: mergedGallery.length > 0 ? mergedGallery : item.galleryImages,
    mediaSearch,
    updatedAt: imageAdded || videoAdded || galleryAddedCount > 0 ? nowIso : item.updatedAt,
  };

  return { item: updated, imageAdded, videoAdded, galleryAddedCount };
}

/**
 * Selects eligible existing published news items lacking image or video for safe periodic backfill.
 */
export function selectItemsForMediaBackfill(
  publishedItems: NewsItem[],
  opts?: { limit?: number; nowMs?: number; force?: boolean }
): NewsItem[] {
  const limit = Math.max(1, Math.min(20, opts?.limit ?? 5));
  const nowMs = opts?.nowMs ?? Date.now();

  return publishedItems
    .filter((item) => {
      const { needsImage, needsVideo } = itemNeedsMediaSearch(item);
      if (!needsImage && !needsVideo) return false;
      return isRetryAllowed(item, nowMs, Boolean(opts?.force));
    })
    .sort((a, b) => {
      // Prioritize items missing BOTH image & video, then items with fewer attempts
      const aMiss = (a.imageUrl ? 0 : 1) + (a.video?.url || a.videos?.length ? 0 : 1);
      const bMiss = (b.imageUrl ? 0 : 1) + (b.video?.url || b.videos?.length ? 0 : 1);
      if (bMiss !== aMiss) return bMiss - aMiss;
      return (a.mediaSearch?.attempts ?? 0) - (b.mediaSearch?.attempts ?? 0);
    })
    .slice(0, limit);
}

/**
 * Runs missing-media discovery in small bounded-timeout batches so a slow CDN
 * or single failing item NEVER blocks or times out the entire backfill run.
 */
export async function runWithTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`انتهت مهلة الفحص (${label})`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function runBatchedMediaBackfill(
  targets: NewsItem[],
  env: NewsRuntimeEnv & GlobalMediaRuntimeEnv,
  opts?: FindMissingMediaOptions & { concurrency?: number; perItemTimeoutMs?: number }
): Promise<Array<{ pubItem: NewsItem; found: MissingMediaSearchResult }>> {
  const concurrency = Math.max(1, Math.min(4, opts?.concurrency ?? 2));
  const perItemTimeoutMs = Math.max(4000, Math.min(25_000, opts?.perItemTimeoutMs ?? 16_000));
  const nowMs = opts?.nowMs ?? Date.now();
  const results: Array<{ pubItem: NewsItem; found: MissingMediaSearchResult }> = [];

  for (let i = 0; i < targets.length; i += concurrency) {
    const batch = targets.slice(i, i + concurrency);
    const settled = await Promise.allSettled(
      batch.map(async (pubItem) => {
        const found = await runWithTimeout(
          findMissingMediaForNewsItem(pubItem, env, { ...opts, nowMs }),
          perItemTimeoutMs,
          pubItem.sourceName || 'news'
        );
        return { pubItem, found };
      })
    );

    for (let j = 0; j < settled.length; j += 1) {
      const s = settled[j];
      const pubItem = batch[j];
      if (s.status === 'fulfilled') {
        results.push(s.value);
      } else {
        results.push({
          pubItem,
          found: {
            imageUrl: null,
            imageAlt: null,
            imageSourceName: null,
            imageLicense: null,
            imageOriginUrl: null,
            imageAttribution: null,
            imageIsIllustrative: false,
            imageMatchReason: null,
            addedGalleryImages: [],
            addedVideos: [],
            providersChecked: [],
            queriesUsed: [],
            entitiesExtracted: [],
            status: 'error',
            error: s.reason instanceof Error ? s.reason.message : 'تعذّر فحص الوسائط لهذا الخبر.',
          },
        });
      }
    }
  }

  return results;
}

