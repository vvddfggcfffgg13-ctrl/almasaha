/**
 * ALMASAHA Global Multi-Source Image Search Engine (Founder-only via API handlers).
 *
 * Strictly legal, official, open & licensed APIs ONLY:
 *   Open (no key required):
 *     1. Wikimedia Commons API
 *     2. Openverse API (Creative Commons / Public Domain)
 *     3. Library of Congress Photos/Prints API
 *     4. Metropolitan Museum of Art Open Access API (CC0)
 *     5. Art Institute of Chicago API (CC0 / Public Domain)
 *     6. Internet Archive Advanced Search API
 *
 *   Optional official APIs (activated ONLY when server env keys are set):
 *     7. Europeana API (EUROPEANA_API_KEY)
 *     8. Flickr REST API with CC license filter (FLICKR_API_KEY)
 *     9. Google Programmable Search (GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX)
 *    10. Bing Image Search API v7 (BING_SEARCH_API_KEY)
 *
 * EXPLICIT POLICY:
 *   - NO Pexels.
 *   - NO Unsplash.
 *   - NO unauthorized scraping.
 *   - NO automatic reuse of `/editorial-covers/` magazine archive.
 *   - Never claims search appearance grants reuse rights; always tracks license metadata.
 *   - Never upscales small images to appear high resolution.
 */

import { validateSafeExternalUrl } from '../news/rss.ts';
import type {
  ContentVisualAnalysis,
  GlobalImageCandidate,
  GlobalImageProviderId,
  GlobalImageProviderStatus,
  GlobalImageSearchRequest,
  GlobalImageSearchResponse,
  MediaLicenseFilter,
  MediaOrientationFilter,
  MediaQualityFilter,
  MediaRightsCategory,
  MediaStyleFilter,
} from '../../../src/lib/mediaStudioTypes.ts';

function checkSafeExternalUrl(rawUrl: string): { ok: boolean; reason?: string } {
  try {
    validateSafeExternalUrl(rawUrl);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Blocked unsafe URL' };
  }
}

export interface GlobalMediaRuntimeEnv {
  EUROPEANA_API_KEY?: string;
  FLICKR_API_KEY?: string;
  GOOGLE_CSE_API_KEY?: string;
  GOOGLE_CSE_CX?: string;
  BING_SEARCH_API_KEY?: string;
}

const USER_AGENT = 'ALMASAHA-GlobalMediaEngine/2.0 (https://almasaha.pages.dev; editorial)';
const PROVIDER_TIMEOUT_MS = 8500;
const HIGH_RES_MIN_PX = 1600;

const REJECTED_FILE_TERMS =
  /(logo|icon|flag|coat_of_arms|coat of arms|seal of|emblem|locator|diagram|chart|graph|signature|wordmark|screenshot|stamp|coin|favicon|placeholder|stub|pdf|djvu|svg|webm|ogv|tiff?)/i;

const VISUAL_TERM_MAP: Array<{ ar: string[]; en: string; place?: string; tag: string }> = [
  { ar: ['بغداد', 'شارع الرشيد', 'المتنبي', 'شارع المتنبي'], en: 'Baghdad Iraq architecture street', place: 'بغداد', tag: 'iraq' },
  { ar: ['دجلة', 'نهر دجلة'], en: 'Tigris River Baghdad Iraq', place: 'نهر دجلة', tag: 'iraq' },
  { ar: ['الفرات', 'الأهوار', 'الاهوار'], en: 'Euphrates marshes Iraq', place: 'الأهوار', tag: 'iraq' },
  { ar: ['بابل', 'عشتار', 'بابلية'], en: 'Babylon ancient ruins Iraq', place: 'بابل', tag: 'history' },
  { ar: ['أور', 'اور', 'زقورة', 'سومر', 'الرافدين', 'مسمارية'], en: 'Ziggurat of Ur Mesopotamia Iraq', place: 'أور', tag: 'history' },
  { ar: ['البصرة', 'بصرة', 'شط العرب'], en: 'Basra Iraq waterfront', place: 'البصرة', tag: 'iraq' },
  { ar: ['الموصل', 'نينوى', 'الحدباء'], en: 'Mosul Iraq heritage', place: 'الموصل', tag: 'iraq' },
  { ar: ['أربيل', 'اربيل', 'كردستان'], en: 'Erbil citadel Kurdistan Iraq', place: 'أربيل', tag: 'iraq' },
  { ar: ['النجف', 'كربلاء', 'سامراء', 'الملوية'], en: 'Samarra minaret Iraq heritage', place: 'سامراء', tag: 'history' },
  { ar: ['العراق', 'عراقي', 'عراقية'], en: 'Iraq architecture culture', place: 'العراق', tag: 'iraq' },
  { ar: ['دمشق', 'سوريا'], en: 'Damascus Syria historic architecture', place: 'دمشق', tag: 'arab' },
  { ar: ['بيروت', 'لبنان'], en: 'Beirut Lebanon architecture', place: 'بيروت', tag: 'arab' },
  { ar: ['القاهرة', 'مصر', 'النيل'], en: 'Cairo Egypt Nile historic', place: 'القاهرة', tag: 'arab' },
  { ar: ['فلسطين', 'غزة', 'القدس'], en: 'Jerusalem Palestine historic architecture', place: 'فلسطين', tag: 'arab' },
  { ar: ['عمان', 'الأردن'], en: 'Amman Jordan architecture', place: 'الأردن', tag: 'arab' },
  { ar: ['الرياض', 'السعودية'], en: 'Riyadh Saudi Arabia architecture', place: 'السعودية', tag: 'arab' },
  { ar: ['دبي', 'الإمارات', 'أبوظبي'], en: 'Dubai Abu Dhabi architecture', place: 'الإمارات', tag: 'arab' },
  { ar: ['تونس', 'المغرب', 'الجزائر', 'فاس', 'مراكش'], en: 'Maghreb North Africa historic architecture', place: 'المغرب العربي', tag: 'arab' },
  { ar: ['فلسفة', 'فكر', 'وجودية', 'منطق', 'حداثة', 'تنوير', 'وعي'], en: 'classical sculpture philosophy library', tag: 'philosophy' },
  { ar: ['شعر', 'قصيدة', 'شاعر', 'أدب', 'ادب', 'رواية', 'كتاب', 'مكتبة', 'قراءة', 'نقد'], en: 'vintage books library reading literature', tag: 'literature' },
  { ar: ['خط عربي', 'مخطوطة', 'مخطوطات', 'أرشيف', 'ارشيف', 'وثيقة', 'وثائق'], en: 'Arabic manuscript calligraphy archive museum', tag: 'history' },
  { ar: ['تاريخ', 'حضارة', 'آثار', 'تراث', 'متحف'], en: 'ancient archaeology museum artifact history', tag: 'history' },
  { ar: ['حرب', 'نزاع', 'أزمة', 'دمار', 'لاجئ'], en: 'documentary architecture ruins conflict aftermath', tag: 'documentary' },
  { ar: ['اقتصاد', 'نفط', 'طاقة', 'غاز', 'مصرف', 'أسواق', 'تجارة', 'ميناء', 'دولار', 'دينار'], en: 'oil refinery energy port finance architecture', tag: 'economy' },
  { ar: ['برلمان', 'حكومة', 'سياسة', 'دبلوماسية', 'الأمم المتحدة'], en: 'parliament building diplomacy assembly hall', tag: 'politics' },
  { ar: ['أمن', 'شرطة', 'جيش', 'دفاع'], en: 'city security emergency response', tag: 'security' },
  { ar: ['تعليم', 'جامعة', 'مدرسة', 'طلاب', 'تربية'], en: 'university campus library lecture hall', tag: 'education' },
  { ar: ['ذكاء اصطناعي', 'تكنولوجيا', 'تقنية', 'حاسوب', 'رقمي', 'إنترنت', 'انترنت'], en: 'computer technology server room digital', tag: 'technology' },
  { ar: ['علم', 'علوم', 'فضاء', 'مختبر', 'بحث علمي', 'فيزياء', 'كيمياء'], en: 'science laboratory telescope research', tag: 'science' },
  { ar: ['صحة', 'طب', 'مستشفى', 'دواء', 'علاج'], en: 'hospital medical research science', tag: 'health' },
  { ar: ['بيئة', 'مناخ', 'تلوث', 'جفاف', 'تصحر', 'زراعة', 'أمطار', 'شمس'], en: 'environment river desert solar climate landscape', tag: 'environment' },
  { ar: ['موسيقى', 'عود', 'مقام', 'مسرح', 'سينما', 'فن', 'لوحة', 'رسم', 'معرض'], en: 'art museum painting oud classical music theater', tag: 'arts' },
  { ar: ['كرة القدم', 'المنتخب', 'رياضة', 'ملعب'], en: 'football stadium sports match', tag: 'sports' },
  { ar: ['مجتمع', 'مدينة', 'مقهى', 'شباب', 'مرأة', 'أسرة', 'حياة يومية'], en: 'urban street cafe everyday life people', tag: 'society' },
];

const CONTENT_TYPE_DEFAULT_QUERY: Record<ContentVisualAnalysis['contentType'], string> = {
  news: 'Baghdad Iraq city news architecture',
  article: 'library reading books architecture',
  study: 'university archive books research',
  investigation: 'urban documentary street journalism',
  poem: 'twilight landscape quiet horizon art',
  history: 'ancient manuscript archaeology museum',
  science: 'science laboratory astronomy nature',
};

const CONTENT_TYPE_STYLE: Record<ContentVisualAnalysis['contentType'], string> = {
  news: 'صحفي وثائقي واضح ومرتبط بالحدث',
  article: 'تحريري فوتوغرافي رصين ومتوازن',
  study: 'أكاديمي وأرشيفي موثّق',
  investigation: 'وثائقي واقعي عالية التفاصيل',
  poem: 'فني/رمزي/فوتوغرافي هادئ دون قوالب مستهلكة',
  history: 'تاريخي أرشيفي ومخطوطات وآثار',
  science: 'علمي توضيحي وبحثي دقيق',
};

function stripHtml(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicSimple(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectOrientation(w?: number, h?: number): GlobalImageCandidate['orientation'] {
  if (!w || !h || w <= 0 || h <= 0) return 'unknown';
  const ratio = w / h;
  if (ratio >= 1.2) return 'landscape';
  if (ratio <= 0.85) return 'portrait';
  return 'square';
}

function classifyLicense(rawLicense: string): {
  code: GlobalImageCandidate['licenseCode'];
  rights: MediaRightsCategory;
} {
  const lower = rawLicense.toLowerCase();
  if (/cc0|public\s*domain|pdm|no\s*known\s*copyright/.test(lower)) {
    return { code: lower.includes('cc0') ? 'cc0' : 'public_domain', rights: 'reusable_open' };
  }
  if (/cc[\s_-]*by[\s_-]*sa/.test(lower)) {
    return { code: 'cc_by_sa', rights: 'external_licensed' };
  }
  if (/cc[\s_-]*by/.test(lower)) {
    return { code: 'cc_by', rights: 'external_licensed' };
  }
  if (/open\s*access/.test(lower)) {
    return { code: 'open_access', rights: 'reusable_open' };
  }
  return { code: 'check_rights', rights: 'rights_unclear' };
}

function computeQualityScore(params: {
  width?: number;
  height?: number;
  rights: MediaRightsCategory;
  orientation: GlobalImageCandidate['orientation'];
  preferredWide?: boolean;
}): { score: number; isHighRes: boolean } {
  const w = params.width || 0;
  const h = params.height || 0;
  const longest = Math.max(w, h);
  const isHighRes = longest >= HIGH_RES_MIN_PX;

  let score = 40;
  if (longest >= 2400) score += 35;
  else if (longest >= 1600) score += 28;
  else if (longest >= 1200) score += 20;
  else if (longest >= 800) score += 10;
  else if (longest > 0) score -= 12;

  if (params.rights === 'reusable_open') score += 15;
  else if (params.rights === 'external_licensed') score += 10;
  else score -= 8;

  if (params.preferredWide && w > 0 && h > 0) {
    const ratio = w / h;
    if (ratio >= 1.45 && ratio <= 1.95) score += 12;
    else if (ratio >= 1.2) score += 6;
  } else if (params.orientation === 'landscape') {
    score += 5;
  }

  return { score: Math.max(0, Math.min(100, score)), isHighRes };
}

function computeMatchScore(titleAndDesc: string, queries: string[], baseBonus = 0): {
  score: number;
  reason: string;
} {
  const hay = normalizeArabicSimple(titleAndDesc);
  const terms = Array.from(
    new Set(
      queries
        .join(' ')
        .toLowerCase()
        .split(/\s+/)
        .map((t) => t.replace(/[^a-z0-9\u0600-\u06FF]/gi, '').trim())
        .filter((t) => t.length >= 3)
    )
  );
  if (terms.length === 0) {
    return { score: Math.min(100, 45 + baseBonus), reason: 'نتيجة مرتبطة بالسياق العام للموضوع' };
  }
  const matched = terms.filter((t) => hay.includes(t));
  const ratio = matched.length / Math.max(1, Math.min(terms.length, 6));
  const score = Math.max(15, Math.min(100, Math.round(ratio * 78) + baseBonus));
  return {
    score,
    reason:
      matched.length > 0
        ? `تطابق مع محاور: ${matched.slice(0, 3).join('، ')}`
        : 'نتيجة مقترحة من محرك المصدر بناءً على المعنى والوصف',
  };
}

export function analyzeContentForVisualSearch(input: {
  query?: string;
  title?: string;
  content?: string;
  keywords?: string[];
  contentType?: ContentVisualAnalysis['contentType'];
}): ContentVisualAnalysis {
  const contentType: ContentVisualAnalysis['contentType'] = input.contentType || 'article';
  const combinedRaw = [input.query || '', input.title || '', (input.content || '').slice(0, 1200)]
    .join(' ')
    .trim();
  const normalized = normalizeArabicSimple(combinedRaw);

  const places: string[] = [];
  const subTopics: string[] = [];
  const searchQueries: string[] = [];
  const pushQ = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !searchQueries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      searchQueries.push(clean.slice(0, 90));
    }
  };

  // Explicit Latin query gets top priority
  const explicitQuery = (input.query || '').trim();
  if (explicitQuery && /[A-Za-z]{3,}/.test(explicitQuery)) {
    pushQ(explicitQuery);
  }

  for (const rule of VISUAL_TERM_MAP) {
    const hit = rule.ar.some((term) => normalized.includes(normalizeArabicSimple(term)));
    if (hit) {
      pushQ(rule.en);
      if (rule.place && !places.includes(rule.place)) places.push(rule.place);
      if (!subTopics.includes(rule.tag)) subTopics.push(rule.tag);
    }
    if (searchQueries.length >= 4) break;
  }

  if (Array.isArray(input.keywords)) {
    for (const kw of input.keywords.slice(0, 4)) {
      const clean = String(kw || '').trim();
      if (clean && /[A-Za-z]{3,}/.test(clean)) {
        pushQ(clean);
      }
    }
  }

  // Extract capitalized multi-word English entities if present
  const entities: string[] = [];
  const entityMatches = combinedRaw.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/g) || [];
  for (const e of entityMatches) {
    if (e.length >= 3 && !entities.includes(e)) entities.push(e);
    if (entities.length >= 5) break;
  }

  // Fallback to raw Arabic query or content-type default
  if (searchQueries.length === 0) {
    if (explicitQuery) pushQ(explicitQuery);
    else if (input.title?.trim()) pushQ(input.title.trim().slice(0, 70));
    pushQ(CONTENT_TYPE_DEFAULT_QUERY[contentType]);
  }

  return {
    primaryTopic: (input.title || explicitQuery || CONTENT_TYPE_DEFAULT_QUERY[contentType]).slice(0, 120),
    subTopics,
    entities,
    places,
    contentType,
    visualStyle: CONTENT_TYPE_STYLE[contentType],
    searchQueries: searchQueries.slice(0, 3),
  };
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}): Promise<unknown> {
  const check = checkSafeExternalUrl(url);
  if (!check.ok) {
    throw new Error(check.reason || 'Blocked unsafe provider URL');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...(init.headers || {}),
      },
      signal: ctrl.signal,
    });
    if (!res.ok) {
      if (res.status === 403) {
        throw new Error('HTTP 403 — المصدر يرفض الطلبات الآلية (حماية Cloudflare/Bot)');
      }
      if (res.status === 405) {
        throw new Error('HTTP 405 — طريقة HTTP أو مسار API غير مدعوم من المصدر');
      }
      if (res.status === 410) {
        throw new Error('HTTP 410 — نقطة نهاية API قديمة أو متقاعدة');
      }
      if (res.status === 429) {
        throw new Error('HTTP 429 — تم تجاوز حد الطلبات المؤقت للمصدر');
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('json')) {
      throw new Error(`استجابة غير JSON من المصدر (${contentType.split(';')[0]})`);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`انتهت مهلة الاتصال (${Math.round(PROVIDER_TIMEOUT_MS / 1000)} ثوانٍ)`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function getGlobalImageProviderCatalog(
  env: GlobalMediaRuntimeEnv = {}
): GlobalImageProviderStatus[] {
  const europeanaOk = Boolean((env.EUROPEANA_API_KEY || '').trim());
  const flickrOk = Boolean((env.FLICKR_API_KEY || '').trim());
  const googleOk = Boolean(
    (env.GOOGLE_CSE_API_KEY || '').trim() && (env.GOOGLE_CSE_CX || '').trim()
  );
  const bingOk = Boolean((env.BING_SEARCH_API_KEY || '').trim());

  return [
    {
      id: 'wikimedia',
      label: 'Wikimedia Commons',
      description: 'موسوعة صور حرة وموثّقة عالية الدقة للشخصيات والأماكن والأحداث والتراث.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'openverse',
      label: 'Openverse',
      description: 'محرك بحث مفتوح يجمع صور المشاع الإبداعي والملكية العامة من متاحف ومكتبات عالمية.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'loc',
      label: 'Library of Congress',
      description: 'أرشيف مكتبة الكونغرس للصور الوثائقية والتاريخية والخرائط النادرة.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'met',
      label: 'The Met Open Access',
      description: 'مجموعة متحف المتروبوليتان المفتوحة (CC0) — مثالية للفكر والفن والتاريخ والآثار.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'artic',
      label: 'Art Institute of Chicago',
      description: 'أرشيف معهد شيكاغو للفنون (CC0) للأعمال التشكيلية والأدبية والرمزية عالية الدقة.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'internet_archive',
      label: 'Internet Archive',
      description: 'مستودع أرشيفي عالمي للصور والوثائق التاريخية والثقافية العامة.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
    },
    {
      id: 'europeana',
      label: 'Europeana',
      description: 'بوابة التراث الأوروبي للمتاحف والمكتبات الرقمية (يتطلب مفتاح API اختياري).',
      category: 'api_key_optional',
      configured: europeanaOk,
      requiresEnvKeys: ['EUROPEANA_API_KEY'],
      defaultEnabled: europeanaOk,
    },
    {
      id: 'flickr',
      label: 'Flickr (مرخّصة CC)',
      description: 'بحث صور فوتوغرافية مفلترة بتراخيص المشاع الإبداعي فقط (يتطلب مفتاح API اختياري).',
      category: 'api_key_optional',
      configured: flickrOk,
      requiresEnvKeys: ['FLICKR_API_KEY'],
      defaultEnabled: flickrOk,
    },
    {
      id: 'google_cse',
      label: 'Google Programmable Search',
      description: 'بحث صور رسمي عبر Google CSE عند ضبط المفتاح ومعرّف المحرك.',
      category: 'api_key_optional',
      configured: googleOk,
      requiresEnvKeys: ['GOOGLE_CSE_API_KEY', 'GOOGLE_CSE_CX'],
      defaultEnabled: googleOk,
    },
    {
      id: 'bing',
      label: 'Bing Image Search API',
      description: 'بحث صور رسمي عبر Microsoft Bing v7 عند ضبط مفتاح API.',
      category: 'api_key_optional',
      configured: bingOk,
      requiresEnvKeys: ['BING_SEARCH_API_KEY'],
      defaultEnabled: bingOk,
    },
  ];
}

/* -------------------------------------------------------------------------- */
/* Individual Official API Adapters                                           */
/* -------------------------------------------------------------------------- */

async function searchWikimedia(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  type WikiResponse = {
    error?: { code?: string; info?: string };
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: Array<{
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            size?: number;
            mime?: string;
            extmetadata?: {
              ImageDescription?: { value?: string };
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
              ObjectName?: { value?: string };
            };
          }>;
        }
      >;
    };
  };

  const offset = Math.max(0, (page - 1) * 16);
  const searchUrl =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
    `&generator=search&gsrnamespace=6&gsrlimit=16&gsroffset=${offset}` +
    `&gsrsearch=${encodeURIComponent(`${query} filetype:bitmap`)}` +
    '&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280';

  let data = (await fetchJsonWithTimeout(searchUrl)) as WikiResponse;
  const pagesExist = data.query?.pages && Object.keys(data.query.pages).length > 0;

  // Fallback to Commons Category listing when CirrusSearch is busy or returns 0 hits
  if (data.error || !pagesExist) {
    const firstWord = query
      .split(/\s+/)
      .map((w) => w.replace(/[^A-Za-z0-9_-]/g, ''))
      .find((w) => w.length >= 3);
    if (firstWord) {
      const catTitle = `Category:${firstWord.charAt(0).toUpperCase()}${firstWord.slice(1)}`;
      const catUrl =
        'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
        `&generator=categorymembers&gcmtitle=${encodeURIComponent(catTitle)}&gcmtype=file&gcmlimit=16` +
        '&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280';
      try {
        const catData = (await fetchJsonWithTimeout(catUrl)) as WikiResponse;
        if (!catData.error && catData.query?.pages && Object.keys(catData.query.pages).length > 0) {
          data = catData;
        } else if (data.error) {
          throw new Error(`Wikimedia API: ${data.error.info || data.error.code || 'خطأ في البحث'}`);
        }
      } catch (fallbackErr) {
        if (data.error) {
          throw new Error(`Wikimedia API: ${data.error.info || data.error.code || 'خدمة البحث مشغولة مؤقتاً'}`);
        }
        throw fallbackErr;
      }
    } else if (data.error) {
      throw new Error(`Wikimedia API: ${data.error.info || data.error.code || 'خطأ في البحث'}`);
    }
  }

  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const p of Object.values(data.query?.pages || {})) {
    const info = p.imageinfo?.[0];
    if (!info || !info.mime || !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
    const rawName = (p.title || '').replace(/^File:/i, '');
    if (REJECTED_FILE_TERMS.test(rawName)) continue;

    const fullUrl = (info.url || '').trim();
    const thumbUrl = (info.thumburl || fullUrl).trim();
    if (!fullUrl || !checkSafeExternalUrl(fullUrl).ok) continue;

    const w = info.width || 0;
    const h = info.height || 0;
    if (w < 600 || h < 350) continue;

    const desc = stripHtml(info.extmetadata?.ImageDescription?.value || '');
    const artist = stripHtml(info.extmetadata?.Artist?.value || '') || 'Wikimedia Commons';
    const rawLicense = stripHtml(info.extmetadata?.LicenseShortName?.value || 'CC / Wikimedia');
    const cleanTitle = stripHtml(info.extmetadata?.ObjectName?.value || rawName.replace(/\.[a-z0-9]+$/i, '')).slice(0, 120);

    const { code, rights } = classifyLicense(rawLicense);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${desc}`, queriesForScore, 10);

    out.push({
      id: `wikimedia:${p.pageid || rawName}`,
      url: fullUrl,
      thumbUrl,
      originalPageUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title || '')}`,
      title: cleanTitle,
      alt: cleanTitle,
      caption: desc ? desc.slice(0, 180) : cleanTitle,
      provider: 'wikimedia',
      sourceName: 'Wikimedia Commons',
      photographer: artist.slice(0, 100),
      license: rawLicense,
      licenseCode: code,
      attributionText: `${artist.slice(0, 80)} — Wikimedia Commons (${rawLicense})`,
      rightsCategory: rights,
      width: w,
      height: h,
      fileSizeBytes: info.size,
      isHighRes,
      orientation,
      styleHint: /painting|engraving|drawing|illustration/i.test(`${cleanTitle} ${desc}`) ? 'artistic' : 'documentary',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchOpenverse(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}` +
    `&page=${page}&page_size=16&mature=false&size=large`;

  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      id?: string;
      title?: string;
      url?: string;
      thumbnail?: string;
      foreign_landing_url?: string;
      creator?: string;
      source?: string;
      license?: string;
      license_version?: string;
      attribution?: string;
      width?: number;
      height?: number;
      category?: string;
    }>;
  };

  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const r of data.results || []) {
    if (!r.url || !checkSafeExternalUrl(r.url).ok) continue;
    const rawLicense = r.license ? `CC ${r.license.toUpperCase()}${r.license_version ? ` ${r.license_version}` : ''}` : 'CC / Openverse';
    const { code, rights } = classifyLicense(r.license === 'pdm' || r.license === 'cc0' ? r.license : rawLicense);
    const w = r.width;
    const h = r.height;
    if (w && h && (w < 500 || h < 320)) continue;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const cleanTitle = stripHtml(r.title || query).slice(0, 120);
    const match = computeMatchScore(cleanTitle, queriesForScore, 8);

    out.push({
      id: `openverse:${r.id || r.url}`,
      url: r.url,
      thumbUrl: r.thumbnail || r.url,
      originalPageUrl: r.foreign_landing_url || r.url,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'openverse',
      sourceName: `Openverse${r.source ? ` (${r.source})` : ''}`,
      photographer: r.creator ? stripHtml(r.creator).slice(0, 100) : undefined,
      license: rawLicense,
      licenseCode: code,
      attributionText: stripHtml(r.attribution || `${r.creator || 'Openverse'} — ${rawLicense}`),
      rightsCategory: rights,
      width: w,
      height: h,
      isHighRes,
      orientation,
      styleHint: r.category === 'illustration' || r.category === 'digitized_artwork' ? 'artistic' : 'photographic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchLibraryOfCongress(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url = `https://www.loc.gov/photos/?q=${encodeURIComponent(query)}&fo=json&c=12&sp=${page}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      id?: string;
      url?: string;
      title?: string;
      description?: string[];
      contributor?: string[];
      image_url?: string[];
      rights?: string[];
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const r of data.results || []) {
    const imgs = (r.image_url || []).filter((u) => /\.(jpe?g|png|webp)(\?|$)/i.test(u));
    if (imgs.length === 0) continue;
    const bestUrl = imgs[imgs.length - 1];
    const thumbUrl = imgs[0] || bestUrl;
    if (!checkSafeExternalUrl(bestUrl).ok) continue;
    const cleanTitle = stripHtml(r.title || query).slice(0, 120);
    const desc = stripHtml((r.description || []).join(' ')).slice(0, 180);
    const license = stripHtml((r.rights || []).join(' ') || 'Public Domain / Library of Congress');
    const { code, rights } = classifyLicense(license.toLowerCase().includes('no known') ? 'public domain' : license);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: 1600,
      height: 1100,
      rights,
      orientation: 'unknown',
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${desc}`, queriesForScore, 6);

    out.push({
      id: `loc:${r.id || bestUrl}`,
      url: bestUrl,
      thumbUrl,
      originalPageUrl: r.url || r.id,
      title: cleanTitle,
      alt: cleanTitle,
      caption: desc || cleanTitle,
      provider: 'loc',
      sourceName: 'Library of Congress',
      photographer: r.contributor?.[0] ? stripHtml(r.contributor[0]).slice(0, 100) : 'Library of Congress',
      license: license.slice(0, 100),
      licenseCode: code,
      attributionText: `Library of Congress — ${cleanTitle}`,
      rightsCategory: rights,
      isHighRes,
      orientation: 'unknown',
      styleHint: 'documentary',
      matchScore: match.score,
      qualityScore: Math.min(82, qualityScore),
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchMetMuseum(
  query: string,
  queriesForScore: string[],
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  // Met retired /v1/search on 2026-10-01 (HTTP 410); /v1.1/search is the official Elastic-backed replacement.
  // Object details remain on /v1/objects/{id}.
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(query)}`;
  const searchRes = (await fetchJsonWithTimeout(searchUrl)) as { objectIDs?: number[] | null };
  const ids = (searchRes.objectIDs || []).slice(0, 8);
  if (ids.length === 0) return [];

  const now = new Date().toISOString();
  const detailResults = await Promise.allSettled(
    ids.map((id) =>
      fetchJsonWithTimeout(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`)
    )
  );
  const out: GlobalImageCandidate[] = [];
  for (const res of detailResults) {
    if (res.status !== 'fulfilled') continue;
    const obj = res.value as {
      objectID?: number;
      title?: string;
      primaryImage?: string;
      primaryImageSmall?: string;
      objectURL?: string;
      artistDisplayName?: string;
      culture?: string;
      objectDate?: string;
      isPublicDomain?: boolean;
    };
    if (!obj.isPublicDomain || !obj.primaryImage || !checkSafeExternalUrl(obj.primaryImage).ok) continue;
    const cleanTitle = stripHtml(obj.title || query).slice(0, 120);
    const meta = [obj.artistDisplayName, obj.culture, obj.objectDate].filter(Boolean).join(' · ');
    const { score: qualityScore } = computeQualityScore({
      width: 1800,
      height: 1200,
      rights: 'reusable_open',
      orientation: 'unknown',
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${meta}`, queriesForScore, 5);
    out.push({
      id: `met:${obj.objectID || obj.primaryImage}`,
      url: obj.primaryImage,
      thumbUrl: obj.primaryImageSmall || obj.primaryImage,
      originalPageUrl: obj.objectURL,
      title: cleanTitle,
      alt: cleanTitle,
      caption: meta || cleanTitle,
      provider: 'met',
      sourceName: 'The Met Open Access',
      photographer: obj.artistDisplayName || 'The Metropolitan Museum of Art',
      license: 'CC0 — Public Domain',
      licenseCode: 'cc0',
      attributionText: `The Metropolitan Museum of Art — Open Access (CC0)`,
      rightsCategory: 'reusable_open',
      isHighRes: true,
      orientation: 'unknown',
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchArtInstituteChicago(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(query)}` +
    `&query[term][is_public_domain]=true&fields=id,title,image_id,artist_title,date_display,medium_display&limit=10&page=${page}`;
  const data = (await fetchJsonWithTimeout(url, {
    headers: { 'AIC-User-Agent': USER_AGENT },
  })) as {
    config?: { iiif_url?: string };
    data?: Array<{
      id?: number;
      title?: string;
      image_id?: string;
      artist_title?: string;
      date_display?: string;
      medium_display?: string;
    }>;
  };
  const iiif = data.config?.iiif_url || 'https://www.artic.edu/iiif/2';
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of data.data || []) {
    if (!item.image_id) continue;
    const fullUrl = `${iiif}/${item.image_id}/full/1686,/0/default.jpg`;
    const thumbUrl = `${iiif}/${item.image_id}/full/600,/0/default.jpg`;
    const cleanTitle = stripHtml(item.title || query).slice(0, 120);
    const meta = [item.artist_title, item.date_display, item.medium_display].filter(Boolean).join(' · ');
    const match = computeMatchScore(`${cleanTitle} ${meta}`, queriesForScore, 5);
    const { score: qualityScore } = computeQualityScore({
      width: 1686,
      height: 1200,
      rights: 'reusable_open',
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `artic:${item.id || item.image_id}`,
      url: fullUrl,
      thumbUrl,
      originalPageUrl: `https://www.artic.edu/artworks/${item.id}`,
      title: cleanTitle,
      alt: cleanTitle,
      caption: meta || cleanTitle,
      provider: 'artic',
      sourceName: 'Art Institute of Chicago',
      photographer: item.artist_title || 'Art Institute of Chicago',
      license: 'CC0 — Public Domain',
      licenseCode: 'cc0',
      attributionText: `Art Institute of Chicago — Public Domain (CC0)`,
      rightsCategory: 'reusable_open',
      isHighRes: true,
      orientation: 'unknown',
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchInternetArchive(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const runIaQuery = async (rawQ: string) => {
    const q = `(${rawQ}) AND mediatype:(image)`;
    const url =
      `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
      `&fl[]=identifier&fl[]=title&fl[]=description&fl[]=creator&fl[]=licenseurl&rows=10&page=${page}&output=json`;
    return (await fetchJsonWithTimeout(url)) as {
      response?: {
        docs?: Array<{
          identifier?: string;
          title?: string;
          description?: string;
          creator?: string | string[];
          licenseurl?: string;
        }>;
      };
    };
  };
  let data = await runIaQuery(query);
  if (!data.response?.docs?.length) {
    const shortQ = query.split(/\s+/).slice(0, 2).join(' ').trim();
    if (shortQ && shortQ !== query) {
      data = await runIaQuery(shortQ);
    }
  }
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const doc of data.response?.docs || []) {
    if (!doc.identifier) continue;
    const thumb = `https://archive.org/services/img/${encodeURIComponent(doc.identifier)}`;
    const cleanTitle = stripHtml(doc.title || doc.identifier).slice(0, 120);
    const desc = stripHtml(doc.description || '').slice(0, 160);
    const creator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
    const licText = doc.licenseurl || 'تحقق من رخصة الأرشيف';
    const { code, rights } = classifyLicense(doc.licenseurl || '');
    const match = computeMatchScore(`${cleanTitle} ${desc}`, queriesForScore, 3);
    const { score: qualityScore } = computeQualityScore({
      rights,
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `ia:${doc.identifier}`,
      url: thumb,
      thumbUrl: thumb,
      originalPageUrl: `https://archive.org/details/${encodeURIComponent(doc.identifier)}`,
      title: cleanTitle,
      alt: cleanTitle,
      caption: desc || cleanTitle,
      provider: 'internet_archive',
      sourceName: 'Internet Archive',
      photographer: creator ? stripHtml(creator).slice(0, 100) : undefined,
      license: licText,
      licenseCode: code,
      attributionText: `Internet Archive — ${cleanTitle}`,
      rightsCategory: rights,
      isHighRes: false,
      orientation: 'unknown',
      styleHint: 'documentary',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchEuropeana(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const start = (page - 1) * 12 + 1;
  const url =
    `https://api.europeana.eu/record/v2/search.json?wskey=${encodeURIComponent(apiKey)}` +
    `&query=${encodeURIComponent(query)}&qf=TYPE:IMAGE&rows=12&start=${start}&reusability=open`;
  const data = (await fetchJsonWithTimeout(url)) as {
    items?: Array<{
      id?: string;
      title?: string[];
      edmPreview?: string[];
      edmIsShownBy?: string[];
      guid?: string;
      rights?: string[];
      dataProvider?: string[];
      dcCreator?: string[];
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of data.items || []) {
    const imgUrl = item.edmIsShownBy?.[0] || item.edmPreview?.[0];
    if (!imgUrl || !checkSafeExternalUrl(imgUrl).ok) continue;
    const cleanTitle = stripHtml(item.title?.[0] || query).slice(0, 120);
    const lic = item.rights?.[0] || 'Europeana Open';
    const { code, rights } = classifyLicense(lic);
    const match = computeMatchScore(cleanTitle, queriesForScore, 6);
    const { score: qualityScore } = computeQualityScore({
      rights,
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `europeana:${item.id || imgUrl}`,
      url: imgUrl,
      thumbUrl: item.edmPreview?.[0] || imgUrl,
      originalPageUrl: item.guid,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'europeana',
      sourceName: `Europeana${item.dataProvider?.[0] ? ` (${item.dataProvider[0]})` : ''}`,
      photographer: item.dcCreator?.[0],
      license: lic,
      licenseCode: code,
      attributionText: `${item.dataProvider?.[0] || 'Europeana'} — ${lic}`,
      rightsCategory: rights,
      isHighRes: false,
      orientation: 'unknown',
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchFlickrCc(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  // license=4,5,6,7,9,10 -> Creative Commons / Public Domain / CC0 only
  const url =
    `https://api.flickr.com/services/rest/?method=flickr.photos.search&api_key=${encodeURIComponent(apiKey)}` +
    `&text=${encodeURIComponent(query)}&license=4,5,6,7,9,10&content_type=1&media=photos&safe_search=1` +
    `&extras=url_o,url_l,url_c,owner_name,license,o_dims&per_page=14&page=${page}&format=json&nojsoncallback=1`;
  const data = (await fetchJsonWithTimeout(url)) as {
    photos?: {
      photo?: Array<{
        id?: string;
        owner?: string;
        title?: string;
        ownername?: string;
        license?: string;
        url_o?: string;
        url_l?: string;
        url_c?: string;
        width_o?: number;
        height_o?: number;
        width_l?: number;
        height_l?: number;
      }>;
    };
  };
  const now = new Date().toISOString();
  const licenseMap: Record<string, string> = {
    '4': 'CC BY 2.0',
    '5': 'CC BY-SA 2.0',
    '6': 'CC BY-ND 2.0',
    '7': 'No Known Copyright',
    '9': 'CC0 Public Domain',
    '10': 'Public Domain Mark',
  };
  const out: GlobalImageCandidate[] = [];
  for (const ph of data.photos?.photo || []) {
    const imgUrl = ph.url_o || ph.url_l || ph.url_c;
    if (!imgUrl || !checkSafeExternalUrl(imgUrl).ok) continue;
    const w = Number(ph.width_o || ph.width_l || 0) || undefined;
    const h = Number(ph.height_o || ph.height_l || 0) || undefined;
    const lic = licenseMap[String(ph.license || '')] || 'CC Flickr';
    const { code, rights } = classifyLicense(lic);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const cleanTitle = stripHtml(ph.title || query).slice(0, 120);
    const match = computeMatchScore(cleanTitle, queriesForScore, 8);
    out.push({
      id: `flickr:${ph.id || imgUrl}`,
      url: imgUrl,
      thumbUrl: ph.url_c || ph.url_l || imgUrl,
      originalPageUrl: ph.owner && ph.id ? `https://www.flickr.com/photos/${ph.owner}/${ph.id}` : undefined,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'flickr',
      sourceName: 'Flickr (CC)',
      photographer: ph.ownername || 'Flickr',
      license: lic,
      licenseCode: code,
      attributionText: `${ph.ownername || 'Flickr'} — ${lic}`,
      rightsCategory: rights,
      width: w,
      height: h,
      isHighRes,
      orientation,
      styleHint: 'photographic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchGoogleCse(
  query: string,
  apiKey: string,
  cx: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const start = (page - 1) * 10 + 1;
  const url =
    `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}` +
    `&q=${encodeURIComponent(query)}&searchType=image&imgSize=xlarge&safe=active&num=10&start=${start}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    items?: Array<{
      title?: string;
      link?: string;
      displayLink?: string;
      image?: {
        contextLink?: string;
        thumbnailLink?: string;
        width?: number;
        height?: number;
        byteSize?: number;
      };
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of data.items || []) {
    if (!item.link || !checkSafeExternalUrl(item.link).ok) continue;
    const w = item.image?.width;
    const h = item.image?.height;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights: 'rights_unclear',
      orientation,
      preferredWide,
    });
    const cleanTitle = stripHtml(item.title || query).slice(0, 120);
    const match = computeMatchScore(cleanTitle, queriesForScore, 9);
    out.push({
      id: `google_cse:${item.link}`,
      url: item.link,
      thumbUrl: item.image?.thumbnailLink || item.link,
      originalPageUrl: item.image?.contextLink,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'google_cse',
      sourceName: `Google CSE (${item.displayLink || 'Web'})`,
      license: 'تحقّق من حقوق النشر قبل إعادة الاستخدام',
      licenseCode: 'check_rights',
      attributionText: `المصدر: ${item.displayLink || 'Web'} — الحقوق غير محسومة تلقائياً`,
      rightsCategory: 'rights_unclear',
      width: w,
      height: h,
      fileSizeBytes: item.image?.byteSize,
      isHighRes,
      orientation,
      styleHint: 'photographic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchBingImages(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const offset = (page - 1) * 12;
  const url =
    `https://api.bing.microsoft.com/v7.0/images/search?q=${encodeURIComponent(query)}` +
    `&imageType=Photo&size=Large&count=12&offset=${offset}&safeSearch=Moderate`;
  const data = (await fetchJsonWithTimeout(url, {
    headers: { 'Ocp-Apim-Subscription-Key': apiKey },
  })) as {
    value?: Array<{
      name?: string;
      contentUrl?: string;
      thumbnailUrl?: string;
      hostPageUrl?: string;
      hostPageDisplayUrl?: string;
      width?: number;
      height?: number;
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of data.value || []) {
    if (!item.contentUrl || !checkSafeExternalUrl(item.contentUrl).ok) continue;
    const w = item.width;
    const h = item.height;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights: 'rights_unclear',
      orientation,
      preferredWide,
    });
    const cleanTitle = stripHtml(item.name || query).slice(0, 120);
    const match = computeMatchScore(cleanTitle, queriesForScore, 9);
    out.push({
      id: `bing:${item.contentUrl}`,
      url: item.contentUrl,
      thumbUrl: item.thumbnailUrl || item.contentUrl,
      originalPageUrl: item.hostPageUrl,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'bing',
      sourceName: `Bing (${item.hostPageDisplayUrl || 'Web'})`,
      license: 'تحقّق من حقوق النشر قبل إعادة الاستخدام',
      licenseCode: 'check_rights',
      attributionText: `المصدر: ${item.hostPageDisplayUrl || 'Web'} — الحقوق غير محسومة تلقائياً`,
      rightsCategory: 'rights_unclear',
      width: w,
      height: h,
      isHighRes,
      orientation,
      styleHint: 'photographic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Filters, Deduplication & Public Search Entrypoint                          */
/* -------------------------------------------------------------------------- */

function applyCandidateFilters(
  items: GlobalImageCandidate[],
  opts: {
    orientation: MediaOrientationFilter;
    style: MediaStyleFilter;
    license: MediaLicenseFilter;
    sortBy: MediaQualityFilter;
    excludeUrls: Set<string>;
  }
): { filtered: GlobalImageCandidate[]; dedupRemoved: number } {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  let dedupRemoved = 0;
  const filtered: GlobalImageCandidate[] = [];

  for (const item of items) {
    const urlKey = item.url.split('?')[0].toLowerCase().trim();
    const titleKey = normalizeArabicSimple(item.title);
    if (opts.excludeUrls.has(item.url) || seenUrls.has(urlKey) || (titleKey.length > 24 && seenTitles.has(titleKey))) {
      dedupRemoved += 1;
      continue;
    }
    seenUrls.add(urlKey);
    if (titleKey.length > 24) seenTitles.add(titleKey);

    if (opts.orientation === 'landscape' && item.orientation !== 'landscape') continue;
    if (opts.orientation === 'portrait' && item.orientation !== 'portrait') continue;
    if (opts.orientation === 'square' && item.orientation !== 'square') continue;
    if (opts.orientation === 'wide_news') {
      if (item.width && item.height && item.width / item.height < 1.35) continue;
    }

    if (opts.style !== 'all' && item.styleHint !== opts.style) continue;

    if (opts.license === 'public_domain' && item.licenseCode !== 'public_domain' && item.licenseCode !== 'cc0' && item.licenseCode !== 'open_access') {
      continue;
    }
    if (opts.license === 'cc_free' && item.rightsCategory !== 'reusable_open' && item.rightsCategory !== 'external_licensed') {
      continue;
    }
    if (opts.license === 'attribution_required' && item.licenseCode !== 'cc_by' && item.licenseCode !== 'cc_by_sa') {
      continue;
    }
    if (opts.license === 'check_rights' && item.rightsCategory !== 'rights_unclear') {
      continue;
    }

    filtered.push(item);
  }

  filtered.sort((a, b) => {
    if (opts.sortBy === 'highest_resolution') {
      return Math.max(b.width || 0, b.height || 0) - Math.max(a.width || 0, a.height || 0);
    }
    if (opts.sortBy === 'highest_quality') {
      return b.qualityScore + b.matchScore * 0.4 - (a.qualityScore + a.matchScore * 0.4);
    }
    // default relevance + quality balance
    return b.matchScore * 0.65 + b.qualityScore * 0.35 - (a.matchScore * 0.65 + a.qualityScore * 0.35);
  });

  return { filtered, dedupRemoved };
}

export async function runGlobalImageSearch(
  req: GlobalImageSearchRequest,
  env: GlobalMediaRuntimeEnv = {}
): Promise<GlobalImageSearchResponse> {
  const analysis = analyzeContentForVisualSearch({
    query: req.query,
    title: req.title,
    content: req.content,
    keywords: req.keywords,
    contentType: req.contentType || (req.mode === 'news' ? 'news' : 'article'),
  });

  const primaryQuery = analysis.searchQueries[0] || 'Baghdad Iraq architecture';
  const page = Math.max(1, Math.min(10, Number(req.page || 1)));
  const limit = Math.max(4, Math.min(48, Number(req.limit || 24)));
  const preferredWide = req.mode === 'cover' || req.mode === 'news' || req.orientation === 'wide_news';

  const catalog = getGlobalImageProviderCatalog(env);
  const selectedIds: Set<GlobalImageProviderId> =
    Array.isArray(req.providers) && req.providers.length > 0
      ? new Set(req.providers)
      : new Set(catalog.filter((p) => p.defaultEnabled && p.configured).map((p) => p.id));

  const warnings: string[] = [];
  const activeProviders = catalog.filter((p) => selectedIds.has(p.id) && p.configured);
  const providerResults = await Promise.all(
    activeProviders.map(async (prov): Promise<{ id: GlobalImageProviderId; items: GlobalImageCandidate[]; error?: string }> => {
      try {
        let items: GlobalImageCandidate[] = [];
        switch (prov.id) {
          case 'wikimedia':
            items = await searchWikimedia(primaryQuery, analysis.searchQueries, page, preferredWide);
            break;
          case 'openverse':
            items = await searchOpenverse(primaryQuery, analysis.searchQueries, page, preferredWide);
            break;
          case 'loc':
            items = await searchLibraryOfCongress(primaryQuery, analysis.searchQueries, page, preferredWide);
            break;
          case 'met':
            items = await searchMetMuseum(primaryQuery, analysis.searchQueries, preferredWide);
            break;
          case 'artic':
            items = await searchArtInstituteChicago(primaryQuery, analysis.searchQueries, page, preferredWide);
            break;
          case 'internet_archive':
            items = await searchInternetArchive(primaryQuery, analysis.searchQueries, page, preferredWide);
            break;
          case 'europeana':
            items = await searchEuropeana(primaryQuery, env.EUROPEANA_API_KEY!.trim(), analysis.searchQueries, page, preferredWide);
            break;
          case 'flickr':
            items = await searchFlickrCc(primaryQuery, env.FLICKR_API_KEY!.trim(), analysis.searchQueries, page, preferredWide);
            break;
          case 'google_cse':
            items = await searchGoogleCse(primaryQuery, env.GOOGLE_CSE_API_KEY!.trim(), env.GOOGLE_CSE_CX!.trim(), analysis.searchQueries, page, preferredWide);
            break;
          case 'bing':
            items = await searchBingImages(primaryQuery, env.BING_SEARCH_API_KEY!.trim(), analysis.searchQueries, page, preferredWide);
            break;
        }
        return { id: prov.id, items };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'فشل الاتصال بالمصدر';
        warnings.push(`تعذّر جلب النتائج من ${prov.label} (${msg})؛ تم الاستمرار بباقي المصادر.`);
        return { id: prov.id, items: [], error: msg };
      }
    })
  );

  const countByProvider = new Map<GlobalImageProviderId, { count: number; error?: string }>();
  const rawAll: GlobalImageCandidate[] = [];
  for (const r of providerResults) {
    countByProvider.set(r.id, { count: r.items.length, error: r.error });
    rawAll.push(...r.items);
  }

  const excludeSet: Set<string> = new Set(
    (req.excludeUrls || []).map((u: string) => String(u || '').trim()).filter(Boolean)
  );
  const { filtered, dedupRemoved } = applyCandidateFilters(rawAll, {
    orientation: req.orientation || 'all',
    style: req.style || 'all',
    license: req.license || 'all',
    sortBy: req.sortBy || 'relevance',
    excludeUrls: excludeSet,
  });

  const finalProviders = catalog.map((p) => {
    const stat = countByProvider.get(p.id);
    return {
      ...p,
      count: stat?.count ?? 0,
      ...(stat?.error ? { error: stat.error } : {}),
    };
  });

  return {
    ok: filtered.length > 0 || warnings.length < activeProviders.length,
    analysis,
    queriesUsed: analysis.searchQueries,
    results: filtered.slice(0, limit),
    totalBeforeDedup: rawAll.length,
    dedupRemoved,
    hasMore: filtered.length > limit || rawAll.length >= 16,
    page,
    providers: finalProviders,
    warnings,
  };
}
