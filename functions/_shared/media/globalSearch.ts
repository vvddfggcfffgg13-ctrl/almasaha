/**
 * ALMASAHA Global Multi-Source Image Search Engine (Founder-only via API handlers).
 *
 * Strictly legal, official, open & licensed APIs ONLY — ZERO Pexels, ZERO Unsplash,
 * ZERO unauthorized scraping, ZERO fake/mock results, ZERO automatic reuse of
 * `/editorial-covers/` magazine archive.
 *
 * Verified live keyless open APIs:
 *   1. Wikimedia Commons API (bilingual AR/EN + category fallback)
 *   2. Arabic Wikipedia PageImages API (excellent for Iraqi/Arab figures & cities)
 *   3. English Wikipedia PageImages API (global/Arab/Iraqi figures & landmarks)
 *   4. Cleveland Museum of Art Open Access API (CC0)
 *   5. Victoria & Albert Museum (V&A) API (IIIF — rich Iraq/Islamic heritage)
 *   6. Wellcome Collection Images API (IIIF — historical photos, manuscripts, prints)
 *   7. Art Institute of Chicago API (CC0 / Public Domain)
 *   8. Smithsonian Open Access API (DEMO_KEY default or optional SMITHSONIAN_API_KEY)
 *   9. Europeana API (api2demo default or optional EUROPEANA_API_KEY)
 *  10. NASA Image and Video Library API (Public Domain satellite/earth/space imagery)
 *  11. Internet Archive Advanced Search API
 *  12. iNaturalist Research-Grade Photos API (CC licenses — nature/marshes/Iraq flora & fauna)
 *  13. Flickr Public JSON Feed (no key — honestly flagged `needs_rights_review`)
 *
 * Additional real adapters (may return 403/410/429 depending on upstream rate limits/bot policy):
 *  14. Rijksmuseum Linked Art Search API
 *  15. Openverse API
 *  16. Library of Congress Photos API
 *  17. The Met Open Access API v1.1
 *
 * Optional official APIs (activated ONLY when server env keys are configured):
 *  18. Digital Public Library of America (DPLA_API_KEY)
 *  19. Flickr REST API with CC-only filter (FLICKR_API_KEY)
 *  20. Google Programmable Search (GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX)
 *  21. Bing Image Search API v7 (BING_SEARCH_API_KEY)
 *
 * Compliant Pinterest integration:
 *  22. Pinterest (uses official v5 token ONLY when PINTEREST_ACCESS_TOKEN is set;
 *      otherwise provides honest direct external search handoff links with explicit
 *      warning that Pinterest results NEVER grant automatic reuse rights).
 */

import { validateSafeExternalUrl } from '../urlSafety.ts';
import {
  resolveSearchEntity,
  verifyAndScoreCandidate,
} from './arabicEntityResolver.ts';
import type {
  ContentVisualAnalysis,
  GlobalImageCandidate,
  GlobalImageProviderId,
  GlobalImageProviderStatus,
  GlobalImageProviderTestResponse,
  GlobalImageSearchRequest,
  GlobalImageSearchResponse,
  MediaEditorialVerificationStatus,
  MediaImageTypeFilter,
  MediaLicenseFilter,
  MediaOrientationFilter,
  MediaProviderStatusKind,
  MediaQualityFilter,
  MediaRightsCategory,
  MediaStyleFilter,
  PinterestSearchHandoff,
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
  SMITHSONIAN_API_KEY?: string;
  DPLA_API_KEY?: string;
  FLICKR_API_KEY?: string;
  GOOGLE_CSE_API_KEY?: string;
  GOOGLE_CSE_CX?: string;
  BING_SEARCH_API_KEY?: string;
  PINTEREST_ACCESS_TOKEN?: string;
}

const USER_AGENT = 'ALMASAHA-GlobalMediaEngine/3.0 (https://almasaha.pages.dev; editorial)';
const PROVIDER_TIMEOUT_MS = 8500;
const HIGH_RES_MIN_PX = 1600;

const REJECTED_FILE_TERMS =
  /(logo|icon|coat_of_arms|coat of arms|seal of|emblem|locator|diagram|chart|graph|signature|wordmark|screenshot|favicon|placeholder|stub|pdf|djvu|svg|webm|ogv|tiff?|flag_of_|flag of )/i;

/**
 * Rich bilingual dictionary focused on Iraqi, Arab, and global personalities,
 * cities, landmarks, heritage, manuscripts, politics, and cultural themes.
 * Supports Arabic spelling variants & transliteration disambiguation.
 */
const VISUAL_TERM_MAP: Array<{
  ar: string[];
  en: string;
  place?: string;
  tag: string;
  kind?: 'person' | 'place' | 'event' | 'theme';
}> = [
  // Iraqi historical, literary, artistic & political figures
  { ar: ['المتنبي', 'ابو الطيب المتنبي', 'أبو الطيب'], en: 'Al-Mutanabbi poet statue Baghdad Iraq', place: 'بغداد', tag: 'iraq', kind: 'person' },
  { ar: ['الجواهري', 'محمد مهدي الجواهري'], en: 'Muhammad Mahdi al-Jawahiri Iraqi poet', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['بدر شاكر السياب', 'السياب'], en: 'Badr Shakir al-Sayyab Iraqi poet', place: 'البصرة', tag: 'iraq', kind: 'person' },
  { ar: ['نازك الملائكة', 'نازك'], en: 'Nazik al-Malaika Iraqi poet', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['جواد سليم', 'نصب الحرية'], en: 'Jawad Saleem Monument of Freedom Baghdad', place: 'بغداد', tag: 'iraq', kind: 'person' },
  { ar: ['فائق حسن'], en: 'Faiq Hassan Iraqi painter', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['زها حديد'], en: 'Zaha Hadid architect Iraq', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['علي الوردي'], en: 'Ali al-Wardi Iraqi sociologist', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['مصطفى جواد'], en: 'Mustafa Jawad Iraqi scholar', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['عبد الكريم قاسم'], en: 'Abd al-Karim Qasim Iraq', place: 'العراق', tag: 'history', kind: 'person' },
  { ar: ['الملك فيصل الاول', 'الملك فيصل الأول', 'فيصل الاول', 'فيصل الأول'], en: 'Faisal I of Iraq king', place: 'العراق', tag: 'history', kind: 'person' },
  { ar: ['نوري السعيد'], en: 'Nuri al-Said Iraq prime minister', place: 'العراق', tag: 'history', kind: 'person' },
  { ar: ['المسعودي', 'الطبري', 'ابن خلدون'], en: 'Ibn Khaldun Arab historian manuscript', tag: 'history', kind: 'person' },
  { ar: ['ابن الهيثم'], en: 'Ibn al-Haytham optics scholar', tag: 'science', kind: 'person' },
  { ar: ['الخوارزمي'], en: 'Al-Khwarizmi mathematician Baghdad House of Wisdom', tag: 'science', kind: 'person' },
  { ar: ['ابن سينا'], en: 'Avicenna Ibn Sina Persian Arab physician', tag: 'science', kind: 'person' },
  { ar: ['الكندي', 'الفارابي', 'ابن رشد'], en: 'Averroes Al-Kindi Al-Farabi Islamic philosophy', tag: 'philosophy', kind: 'person' },
  { ar: ['الحلاج', 'ابن عربي', 'جلال الدين الرومي', 'الرومي'], en: 'Arabic Sufi manuscript calligraphy heritage', tag: 'philosophy', kind: 'person' },
  { ar: ['محمود درويش'], en: 'Mahmoud Darwish Palestinian poet', place: 'فلسطين', tag: 'arab', kind: 'person' },
  { ar: ['نجيب محفوظ'], en: 'Naguib Mahfouz Egyptian novelist', place: 'مصر', tag: 'arab', kind: 'person' },
  { ar: ['طه حسين'], en: 'Taha Hussein Egyptian writer', place: 'مصر', tag: 'arab', kind: 'person' },
  { ar: ['جبران خليل جبران', 'جبران'], en: 'Kahlil Gibran Lebanese poet artist', place: 'لبنان', tag: 'arab', kind: 'person' },
  { ar: ['نزار قباني'], en: 'Nizar Qabbani Syrian poet', place: 'دمشق', tag: 'arab', kind: 'person' },
  { ar: ['أم كلثوم', 'ام كلثوم'], en: 'Umm Kulthum Egyptian singer', place: 'مصر', tag: 'arab', kind: 'person' },
  { ar: ['فيروز'], en: 'Fairuz Lebanese singer', place: 'لبنان', tag: 'arab', kind: 'person' },
  { ar: ['كاظم الساهر'], en: 'Kadim Al Sahir Iraqi singer', place: 'العراق', tag: 'iraq', kind: 'person' },
  { ar: ['ناظم الغزالي'], en: 'Nazem al-Ghazali Iraqi singer maqam', place: 'بغداد', tag: 'iraq', kind: 'person' },
  { ar: ['محمد شياع السوداني', 'السوداني'], en: 'Mohammed Shia al-Sudani Iraq prime minister', place: 'العراق', tag: 'politics', kind: 'person' },
  { ar: ['عبد اللطيف رشيد'], en: 'Abdul Latif Rashid President of Iraq', place: 'العراق', tag: 'politics', kind: 'person' },
  { ar: ['السيستاني', 'علي السيستاني'], en: 'Ali al-Sistani Najaf Iraq', place: 'النجف', tag: 'iraq', kind: 'person' },
  { ar: ['ادوارد سعيد', 'إدوارد سعيد'], en: 'Edward Said scholar writer', place: 'فلسطين', tag: 'arab', kind: 'person' },
  { ar: ['الواسطي', 'يحيى بن محمود الواسطي', 'مقامات الحريري'], en: 'Yahya ibn Mahmud al-Wasiti Baghdad manuscript painting', place: 'بغداد', tag: 'history', kind: 'person' },

  // Iraqi cities, landmarks, rivers & heritage
  { ar: ['شارع المتنبي'], en: 'Al-Mutanabbi Street Baghdad books', place: 'بغداد', tag: 'iraq', kind: 'place' },
  { ar: ['شارع الرشيد'], en: 'Al-Rasheed Street Baghdad historic architecture', place: 'بغداد', tag: 'iraq', kind: 'place' },
  { ar: ['المدرسة المستنصرية', 'المستنصرية'], en: 'Mustansiriya Madrasah Baghdad architecture', place: 'بغداد', tag: 'history', kind: 'place' },
  { ar: ['القصر العباسي'], en: 'Abbasid Palace Baghdad', place: 'بغداد', tag: 'history', kind: 'place' },
  { ar: ['ساحة التحرير بغداد', 'ساحة التحرير'], en: 'Tahrir Square Baghdad Iraq', place: 'بغداد', tag: 'iraq', kind: 'place' },
  { ar: ['بغداد', 'بغداديه', 'بغدادي'], en: 'Baghdad Iraq architecture city', place: 'بغداد', tag: 'iraq', kind: 'place' },
  { ar: ['دجلة', 'نهر دجلة'], en: 'Tigris River Baghdad Iraq', place: 'نهر دجلة', tag: 'iraq', kind: 'place' },
  { ar: ['الأهوار', 'الاهوار', 'اهوار العراق', 'الجبايش'], en: 'Mesopotamian Marshes Iraq water', place: 'الأهوار', tag: 'nature', kind: 'place' },
  { ar: ['الفرات', 'نهر الفرات'], en: 'Euphrates River Iraq landscape', place: 'الفرات', tag: 'iraq', kind: 'place' },
  { ar: ['بابل', 'بوابة عشتار', 'عشتار', 'بابلية'], en: 'Babylon Ishtar Gate ancient Iraq', place: 'بابل', tag: 'history', kind: 'place' },
  { ar: ['أور', 'اور', 'زقورة أور', 'زقورة', 'سومر', 'سومرية', 'الرافدين', 'مسمارية'], en: 'Ziggurat of Ur Mesopotamia Sumer Iraq', place: 'أور', tag: 'history', kind: 'place' },
  { ar: ['البصرة', 'بصرة', 'شط العرب', 'الفاو', 'ميناء الفاو'], en: 'Basra Shatt al-Arab Iraq waterfront', place: 'البصرة', tag: 'iraq', kind: 'place' },
  { ar: ['الموصل', 'نينوى', 'الحدباء', 'جامع النوري'], en: 'Mosul Nineveh Iraq historic architecture', place: 'الموصل', tag: 'iraq', kind: 'place' },
  { ar: ['الحضر'], en: 'Hatra ancient ruins Iraq', place: 'الحضر', tag: 'history', kind: 'place' },
  { ar: ['أربيل', 'اربيل', 'قلعة أربيل', 'كردستان', 'كوردستان'], en: 'Erbil Citadel Kurdistan Iraq', place: 'أربيل', tag: 'iraq', kind: 'place' },
  { ar: ['السليمانية'], en: 'Sulaymaniyah Kurdistan Iraq city', place: 'السليمانية', tag: 'iraq', kind: 'place' },
  { ar: ['دهوك'], en: 'Duhok Kurdistan Iraq mountains', place: 'دهوك', tag: 'iraq', kind: 'place' },
  { ar: ['كركوك', 'قلعة كركوك'], en: 'Kirkuk Citadel Iraq', place: 'كركوك', tag: 'iraq', kind: 'place' },
  { ar: ['النجف', 'النجف الأشرف'], en: 'Najaf Iraq architecture', place: 'النجف', tag: 'iraq', kind: 'place' },
  { ar: ['كربلاء'], en: 'Karbala Iraq architecture', place: 'كربلاء', tag: 'iraq', kind: 'place' },
  { ar: ['سامراء', 'الملوية'], en: 'Great Mosque of Samarra spiral minaret Iraq', place: 'سامراء', tag: 'history', kind: 'place' },
  { ar: ['الأنبار', 'الانبار', 'الرمادي', 'الفلوجة'], en: 'Anbar Euphrates Iraq', place: 'الأنبار', tag: 'iraq', kind: 'place' },
  { ar: ['ذي قار', 'الناصرية'], en: 'Nasiriyah Dhi Qar Iraq', place: 'ذي قار', tag: 'iraq', kind: 'place' },
  { ar: ['ديالى', 'بعقوبة'], en: 'Diyala Iraq landscape', place: 'ديالى', tag: 'iraq', kind: 'place' },
  { ar: ['واسط', 'الكوت'], en: 'Kut Wasit Tigris Iraq', place: 'واسط', tag: 'iraq', kind: 'place' },
  { ar: ['ميسان', 'العمارة'], en: 'Amarah Maysan Iraq marshes', place: 'ميسان', tag: 'iraq', kind: 'place' },
  { ar: ['المثنى', 'السماوة'], en: 'Samawah Muthanna Iraq', place: 'المثنى', tag: 'iraq', kind: 'place' },
  { ar: ['القادسية', 'الديوانية'], en: 'Diwaniyah Iraq', place: 'القادسية', tag: 'iraq', kind: 'place' },
  { ar: ['صلاح الدين', 'تكريت'], en: 'Tikrit Iraq Tigris', place: 'صلاح الدين', tag: 'iraq', kind: 'place' },
  { ar: ['العراق', 'عراقي', 'عراقية', 'العراقية'], en: 'Iraq architecture heritage culture', place: 'العراق', tag: 'iraq', kind: 'place' },
  { ar: ['البيت العباسي', 'بيت الحكمة'], en: 'House of Wisdom Baghdad manuscript Abbasid', place: 'بغداد', tag: 'history', kind: 'place' },

  // Arab countries & iconic cities
  { ar: ['دمشق', 'سوريا', 'سورية', 'تدمر', 'حلب'], en: 'Damascus Syria historic architecture Umayyad', place: 'سوريا', tag: 'arab', kind: 'place' },
  { ar: ['بيروت', 'لبنان', 'بعلبك'], en: 'Beirut Lebanon architecture heritage', place: 'لبنان', tag: 'arab', kind: 'place' },
  { ar: ['القاهرة', 'مصر', 'النيل', 'الأهرامات', 'الأزهر'], en: 'Cairo Egypt Nile historic Islamic architecture', place: 'مصر', tag: 'arab', kind: 'place' },
  { ar: ['فلسطين', 'غزة', 'القدس', 'المسجد الأقصى'], en: 'Jerusalem Palestine historic architecture', place: 'فلسطين', tag: 'arab', kind: 'place' },
  { ar: ['عمان', 'الأردن', 'البتراء'], en: 'Petra Amman Jordan architecture', place: 'الأردن', tag: 'arab', kind: 'place' },
  { ar: ['الرياض', 'السعودية', 'جدة', 'العلا'], en: 'Saudi Arabia Riyadh AlUla heritage architecture', place: 'السعودية', tag: 'arab', kind: 'place' },
  { ar: ['دبي', 'الإمارات', 'أبوظبي'], en: 'Abu Dhabi Dubai UAE architecture', place: 'الإمارات', tag: 'arab', kind: 'place' },
  { ar: ['الدوحة', 'قطر'], en: 'Doha Qatar museum architecture', place: 'قطر', tag: 'arab', kind: 'place' },
  { ar: ['الكويت'], en: 'Kuwait City architecture', place: 'الكويت', tag: 'arab', kind: 'place' },
  { ar: ['البحرين', 'المنامة'], en: 'Manama Bahrain heritage', place: 'البحرين', tag: 'arab', kind: 'place' },
  { ar: ['عُمان', 'مسقط'], en: 'Muscat Oman historic fort architecture', place: 'عُمان', tag: 'arab', kind: 'place' },
  { ar: ['اليمن', 'صنعاء'], en: 'Sanaa Yemen historic architecture', place: 'اليمن', tag: 'arab', kind: 'place' },
  { ar: ['تونس', 'القيروان'], en: 'Tunisia Kairouan Tunis historic architecture', place: 'تونس', tag: 'arab', kind: 'place' },
  { ar: ['المغرب', 'فاس', 'مراكش', 'الرباط'], en: 'Morocco Fez Marrakech Islamic architecture', place: 'المغرب', tag: 'arab', kind: 'place' },
  { ar: ['الجزائر'], en: 'Algiers Algeria historic architecture', place: 'الجزائر', tag: 'arab', kind: 'place' },
  { ar: ['ليبيا', 'طرابلس'], en: 'Tripoli Libya historic architecture', place: 'ليبيا', tag: 'arab', kind: 'place' },
  { ar: ['الأندلس', 'قرطبة', 'غرناطة', 'الحمراء'], en: 'Alhambra Cordoba Andalusia Islamic architecture', tag: 'history', kind: 'place' },

  // Editorial, historical, political & cultural themes
  { ar: ['فلسفة', 'فكر', 'وجودية', 'منطق', 'حداثة', 'تنوير', 'وعي'], en: 'classical sculpture philosophy library', tag: 'philosophy', kind: 'theme' },
  { ar: ['شعر', 'قصيدة', 'شاعر', 'أدب', 'ادب', 'رواية', 'كتاب', 'مكتبة', 'قراءة', 'نقد'], en: 'vintage books library reading literature', tag: 'literature', kind: 'theme' },
  { ar: ['خط عربي', 'مخطوطة', 'مخطوطات', 'أرشيف', 'ارشيف', 'وثيقة', 'وثائق', 'بردية'], en: 'Arabic manuscript calligraphy museum', tag: 'history', kind: 'theme' },
  { ar: ['تاريخ', 'حضارة', 'آثار', 'تراث', 'متحف', 'اثار'], en: 'Mesopotamia ancient archaeology museum artifact', tag: 'history', kind: 'theme' },
  { ar: ['حرب', 'نزاع', 'أزمة', 'دمار', 'لاجئ'], en: 'documentary architecture ruins conflict history', tag: 'documentary', kind: 'event' },
  { ar: ['انتخابات', 'برلمان', 'مجلس النواب', 'حكومة', 'سياسة', 'دبلوماسية', 'قمة', 'الأمم المتحدة'], en: 'parliament building diplomacy assembly hall', tag: 'politics', kind: 'event' },
  { ar: ['اقتصاد', 'نفط', 'طاقة', 'غاز', 'مصرف', 'أسواق', 'تجارة', 'ميناء', 'دولار', 'دينار'], en: 'oil refinery port energy economy architecture', tag: 'economy', kind: 'theme' },
  { ar: ['أمن', 'شرطة', 'جيش', 'دفاع'], en: 'city security emergency response', tag: 'security', kind: 'theme' },
  { ar: ['تعليم', 'جامعة', 'مدرسة', 'طلاب', 'تربية'], en: 'university campus library lecture hall', tag: 'education', kind: 'theme' },
  { ar: ['ذكاء اصطناعي', 'تكنولوجيا', 'تقنية', 'حاسوب', 'رقمي', 'إنترنت', 'انترنت'], en: 'computer technology server room digital', tag: 'technology', kind: 'theme' },
  { ar: ['علم', 'علوم', 'فضاء', 'مختبر', 'بحث علمي', 'فيزياء', 'كيمياء', 'فلك'], en: 'science laboratory telescope astronomy', tag: 'science', kind: 'theme' },
  { ar: ['صحة', 'طب', 'مستشفى', 'دواء', 'علاج'], en: 'hospital medical research science', tag: 'health', kind: 'theme' },
  { ar: ['بيئة', 'مناخ', 'تلوث', 'جفاف', 'تصحر', 'زراعة', 'أمطار', 'شمس', 'طبيعة'], en: 'Iraq river desert nature climate landscape', tag: 'environment', kind: 'theme' },
  { ar: ['موسيقى', 'عود', 'مقام', 'مسرح', 'سينما', 'فن', 'لوحة', 'رسم', 'معرض', 'نحت'], en: 'art museum painting oud classical music theater', tag: 'arts', kind: 'theme' },
  { ar: ['كرة القدم', 'المنتخب', 'رياضة', 'ملعب', 'أسود الرافدين'], en: 'football stadium sports match Iraq', tag: 'sports', kind: 'theme' },
  { ar: ['مجتمع', 'مدينة', 'مقهى', 'شباب', 'مرأة', 'أسرة', 'حياة يومية'], en: 'Baghdad street cafe everyday life people', tag: 'society', kind: 'theme' },
];

const CONTENT_TYPE_DEFAULT_QUERY: Record<ContentVisualAnalysis['contentType'], string> = {
  news: 'Baghdad Iraq city news architecture',
  article: 'library reading books architecture',
  study: 'university archive books research',
  investigation: 'urban documentary street journalism',
  poem: 'twilight landscape quiet horizon art',
  history: 'Mesopotamia ancient manuscript archaeology museum',
  science: 'science laboratory astronomy nature',
};

const CONTENT_TYPE_STYLE: Record<ContentVisualAnalysis['contentType'], string> = {
  news: 'صحفي وثائقي واضح ومرتبط بالحدث',
  article: 'تحريري فوتوغرافي رصين ومتوازن',
  study: 'أكاديمي وأرشيفي موثّق',
  investigation: 'وثائقي واقعي عالي التفاصيل',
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

function isArabicText(s: string): boolean {
  return /[\u0600-\u06FF]/.test(s);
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
  verification: MediaEditorialVerificationStatus;
} {
  const lower = (rawLicense || '').toLowerCase();
  if (/cc0|public\s*domain|pdm|no\s*known\s*copyright|usgov|nasa/.test(lower)) {
    return {
      code: lower.includes('cc0') ? 'cc0' : 'public_domain',
      rights: 'reusable_open',
      verification: 'open_verified',
    };
  }
  if (/cc[\s_-]*by[\s_-]*nc/.test(lower)) {
    return {
      code: 'cc_by_nc',
      rights: 'external_licensed',
      verification: 'attribution_required',
    };
  }
  if (/cc[\s_-]*by[\s_-]*sa/.test(lower)) {
    return {
      code: 'cc_by_sa',
      rights: 'external_licensed',
      verification: 'attribution_required',
    };
  }
  if (/cc[\s_-]*by/.test(lower)) {
    return {
      code: 'cc_by',
      rights: 'external_licensed',
      verification: 'attribution_required',
    };
  }
  if (/open\s*access/.test(lower)) {
    return {
      code: 'open_access',
      rights: 'reusable_open',
      verification: 'open_verified',
    };
  }
  if (!lower || /غير معروف|unknown/.test(lower)) {
    return {
      code: 'unknown',
      rights: 'rights_unclear',
      verification: 'unknown',
    };
  }
  return {
    code: 'check_rights',
    rights: 'rights_unclear',
    verification: 'needs_rights_review',
  };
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
  const matched = terms.filter((t) => hay.includes(normalizeArabicSimple(t)));
  const ratio = matched.length / Math.max(1, Math.min(terms.length, 6));
  const score = Math.max(15, Math.min(100, Math.round(ratio * 78) + baseBonus));
  return {
    score,
    reason:
      matched.length > 0
        ? `تطابق مع محاور: ${matched.slice(0, 3).join('، ')}`
        : 'نتيجة مقترحة من محرك المصدر بناءً على الفهرسة والوصف',
  };
}

export function buildPinterestSearchHandoff(
  primaryTopic: string,
  enQuery: string,
  arQuery: string,
  hasToken: boolean,
  isRestricted = false
): PinterestSearchHandoff {
  const baseQ = (arQuery || primaryTopic || enQuery).trim();
  const safeBase = baseQ.slice(0, 80);
  const safeEn = (enQuery || baseQ).trim().slice(0, 80);
  const pinUrl = (q: string) => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}`;
  const apiMode: PinterestSearchHandoff['apiMode'] = !hasToken
    ? 'unconfigured'
    : isRestricted
    ? 'restricted'
    : 'authorized_pins_only';

  return {
    mode: hasToken && !isRestricted ? 'official_api_and_handoff' : 'external_handoff_only',
    apiMode,
    configured: hasToken,
    apiStatusNote: isRestricted
      ? 'رفضت واجهة Pinterest API v5 الوصول (401/403 — قد يكون الرمز منتهياً أو مقيّداً بصلاحيات Trial Access). لم يتم تجاوز أي قيود؛ الروابط أدناه للانتقال المباشر مع إمكانية الرفع اليدوي القانوني.'
      : hasToken
      ? 'تم تفعيل رمز Pinterest API v5 (Trial Access): يقرأ هذا الوصول الدبابيس المصرّح بها داخل حساب التطبيق فقط (GET /v5/pins)، ولا يتيح بحث الويب العام عبر كل دبابيس Pinterest إلا بعد ترقية Standard/Partnership Access. الروابط أدناه للانتقال المباشر الآمن.'
      : 'واجهة Pinterest API v5 الرسمية (Trial Access) لا تتيح بحث الويب العام عبر كامل Pinterest دون ترقية Standard/Partnership Access وموافقة OAuth. حفاظاً على الامتثال وعدم استخدام Scraping أو نتائج وهمية، وفّرنا انتقالاً مباشراً منظّماً إلى نتائج Pinterest الرسمية.',
    rightsWarning:
      'تنبيه حقوق إلزامي: ظهور صورة في Pinterest لا يمنح ترخيص نشر أو حق إعادة استخدام أو استضافة تلقائياً. تُستخدم نتائج Pinterest كمرجع بصري فقط في غرفة الأخبار، ويجب دائماً فتح المصدر الأصلي والتحقق من صاحب الصورة ورخصتها قبل أي نشر صحفي.',
    directSearchUrl: pinUrl(safeBase),
    links: [
      { id: 'main', label: 'بحث مباشر (العربية)', query: safeBase, url: pinUrl(safeBase) },
      { id: 'en', label: 'بحث مباشر (English)', query: safeEn, url: pinUrl(safeEn) },
      { id: 'editorial', label: 'صور صحفية ووثائقية', query: `${safeEn} documentary photography`, url: pinUrl(`${safeEn} documentary photography`) },
      { id: 'heritage', label: 'أرشيف وتراث وتاريخ', query: `${safeEn} vintage archive history`, url: pinUrl(`${safeEn} vintage archive history`) },
      { id: 'portrait', label: 'شخصيات وبورتريه', query: `${safeBase} صورة شخصية`, url: pinUrl(`${safeBase} صورة شخصية`) },
      { id: 'art', label: 'فني وتصميمي', query: `${safeEn} art architecture aesthetic`, url: pinUrl(`${safeEn} art architecture aesthetic`) },
    ],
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
  const enQueries: string[] = [];
  const arQueries: string[] = [];
  const entities: string[] = [];

  const pushEn = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 3 && !enQueries.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      enQueries.push(clean.slice(0, 90));
    }
  };
  const pushAr = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    if (clean.length >= 2 && !arQueries.some((x) => normalizeArabicSimple(x) === normalizeArabicSimple(clean))) {
      arQueries.push(clean.slice(0, 90));
    }
  };

  const explicitQuery = (input.query || '').trim();
  if (explicitQuery) {
    if (isArabicText(explicitQuery)) pushAr(explicitQuery);
    if (/[A-Za-z]{3,}/.test(explicitQuery)) pushEn(explicitQuery);
  }
  if (input.title?.trim() && isArabicText(input.title)) {
    pushAr(input.title.trim().slice(0, 60));
  }

  for (const rule of VISUAL_TERM_MAP) {
    const hitTerm = rule.ar.find((term) => normalized.includes(normalizeArabicSimple(term)));
    if (hitTerm) {
      pushEn(rule.en);
      if (rule.kind === 'person' && !entities.includes(hitTerm)) {
        entities.push(hitTerm);
        pushAr(hitTerm);
      }
      if (rule.place && !places.includes(rule.place)) places.push(rule.place);
      if (!subTopics.includes(rule.tag)) subTopics.push(rule.tag);
    }
    if (enQueries.length >= 4) break;
  }

  if (Array.isArray(input.keywords)) {
    for (const kw of input.keywords.slice(0, 5)) {
      const clean = String(kw || '').trim();
      if (!clean) continue;
      if (/[A-Za-z]{3,}/.test(clean)) pushEn(clean);
      if (isArabicText(clean)) pushAr(clean);
    }
  }

  const entityMatches = combinedRaw.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\b/g) || [];
  for (const e of entityMatches) {
    if (e.length >= 3 && !entities.includes(e)) entities.push(e);
    if (entities.length >= 6) break;
  }

  if (enQueries.length === 0) {
    pushEn(CONTENT_TYPE_DEFAULT_QUERY[contentType]);
  }
  if (arQueries.length === 0 && explicitQuery && isArabicText(explicitQuery)) {
    pushAr(explicitQuery);
  }

  const searchQueries = Array.from(new Set([...enQueries, ...arQueries])).slice(0, 5);

  return {
    primaryTopic: (input.title || explicitQuery || CONTENT_TYPE_DEFAULT_QUERY[contentType]).slice(0, 120),
    subTopics,
    entities,
    places,
    contentType,
    visualStyle: CONTENT_TYPE_STYLE[contentType],
    searchQueries,
    bilingualQueries: {
      ar: arQueries.slice(0, 3),
      en: enQueries.slice(0, 3),
    },
  };
}

class ProviderHttpError extends Error {
  httpStatus?: number;
  constructor(message: string, httpStatus?: number) {
    super(message);
    this.name = 'ProviderHttpError';
    this.httpStatus = httpStatus;
  }
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}): Promise<unknown> {
  const check = checkSafeExternalUrl(url);
  if (!check.ok) {
    throw new ProviderHttpError(check.reason || 'Blocked unsafe provider URL');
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
      if (res.status === 401) {
        throw new ProviderHttpError('HTTP 401 — مفتاح API مفقود أو غير صالح', 401);
      }
      if (res.status === 403) {
        throw new ProviderHttpError('HTTP 403 — المصدر يرفض الطلبات الآلية (حماية Cloudflare/Bot أو يتطلب مفتاحاً)', 403);
      }
      if (res.status === 405) {
        throw new ProviderHttpError('HTTP 405 — طريقة HTTP أو مسار API غير مدعوم من المصدر', 405);
      }
      if (res.status === 410) {
        throw new ProviderHttpError('HTTP 410 — نقطة نهاية API قديمة أو متقاعدة', 410);
      }
      if (res.status === 429) {
        throw new ProviderHttpError('HTTP 429 — تم تجاوز حد الطلبات المؤقت للمصدر', 429);
      }
      throw new ProviderHttpError(`HTTP ${res.status}`, res.status);
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('json') && !contentType.includes('ld+json')) {
      throw new ProviderHttpError(`استجابة غير JSON من المصدر (${contentType.split(';')[0]})`, res.status);
    }
    return await res.json();
  } catch (err) {
    if (err instanceof ProviderHttpError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ProviderHttpError(`انتهت مهلة الاتصال (${Math.round(PROVIDER_TIMEOUT_MS / 1000)} ثوانٍ)`);
    }
    throw new ProviderHttpError(err instanceof Error ? err.message : 'فشل الاتصال بالشبكة');
  } finally {
    clearTimeout(timer);
  }
}

export function getGlobalImageProviderCatalog(
  env: GlobalMediaRuntimeEnv = {}
): GlobalImageProviderStatus[] {
  const europeanaKey = (env.EUROPEANA_API_KEY || '').trim();
  const smithsonianKey = (env.SMITHSONIAN_API_KEY || '').trim();
  const dplaOk = Boolean((env.DPLA_API_KEY || '').trim());
  const flickrKeyOk = Boolean((env.FLICKR_API_KEY || '').trim());
  const googleOk = Boolean((env.GOOGLE_CSE_API_KEY || '').trim() && (env.GOOGLE_CSE_CX || '').trim());
  const bingOk = Boolean((env.BING_SEARCH_API_KEY || '').trim());
  const pinterestTokenOk = Boolean((env.PINTEREST_ACCESS_TOKEN || '').trim());

  return [
    {
      id: 'wikimedia',
      label: 'Wikimedia Commons',
      description: 'موسوعة صور حرة وموثّقة عالية الدقة للشخصيات والأماكن والأحداث والتراث العربي والعالمي.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'تراخيص حرة موثّقة (CC / Public Domain) — تحقّق من الإسناد لكل صورة.',
    },
    {
      id: 'wikipedia_ar',
      label: 'ويكيبيديا العربية (صور المقالات)',
      description: 'صور رسمية وموثّقة من مقالات ويكيبيديا العربية للشخصيات العراقية والعربية والمدن والمعالم والأحداث.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'غالباً من Wikimedia Commons — يُعرض رابط المقال الأصلي للتحقق من الترخيص.',
    },
    {
      id: 'wikipedia_en',
      label: 'Wikipedia EN (Page Images)',
      description: 'صور موثّقة من مقالات ويكيبيديا الإنجليزية للشخصيات السياسية والتاريخية والعلمية والعالمية.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'مرتبطة بصفحة المقال الأصلية للتحقق من الحقوق والإسناد.',
    },
    {
      id: 'cleveland',
      label: 'Cleveland Museum of Art (CC0)',
      description: 'أرشيف متحف كليفلاند المفتوح (CC0) الغني بالآثار العراقية والإسلامية والمخطوطات والمنسوجات.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'ملكية عامة مفتوحة (CC0) عالية الدقة دون قيود.',
    },
    {
      id: 'vam',
      label: 'Victoria & Albert Museum (V&A)',
      description: 'مقتنيات متحف فيكتوريا وألبرت (IIIF) لصور بغداد والعراق التاريخية والفنون الإسلامية.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'يحتاج التحقق من شروط الاستخدام غير التجاري/التحريري من صفحة المقتنى.',
    },
    {
      id: 'wellcome',
      label: 'Wellcome Collection',
      description: 'صور تاريخية ووثائقية ومخطوطات نادرة مع رخص واضحة وروابط تراخيص مباشرة.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'يتضمن نوع الرخصة ورابطها المباشر لكل نتيجة (PDM / CC BY).',
    },
    {
      id: 'artic',
      label: 'Art Institute of Chicago (CC0)',
      description: 'أرشيف معهد شيكاغو للفنون (CC0) للأعمال التشكيلية والتاريخية والرمزية عالية الدقة.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'ملكية عامة مفتوحة (CC0) عالية الدقة.',
    },
    {
      id: 'smithsonian',
      label: 'Smithsonian Open Access',
      description: smithsonianKey
        ? 'أرشيف مؤسسة سميثسونيان المفتوح (مفعّل بمفتاح خاص).'
        : 'أرشيف مؤسسة سميثسونيان المفتوح (يعمل بدون مفتاح عبر DEMO_KEY، ويمكن تعزيزه بـ SMITHSONIAN_API_KEY).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: ['SMITHSONIAN_API_KEY (اختياري)'],
      defaultEnabled: true,
      rightsNote: 'معظم المقتنيات الرقمية مرخّصة CC0 وموثّقة المصدر.',
    },
    {
      id: 'europeana',
      label: 'Europeana Heritage',
      description: europeanaKey
        ? 'بوابة التراث الأوروبي والعالمي (مفعّلة بمفتاح خاص).'
        : 'بوابة التراث الأوروبي والمتاحف الرقمية (تعمل بحصة محدودة عبر api2demo، أو بمفتاح EUROPEANA_API_KEY).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: ['EUROPEANA_API_KEY (اختياري)'],
      defaultEnabled: true,
      rightsNote: 'يعيد حالة الحقوق ورابط المصدر لكل متحف أوروبي.',
    },
    {
      id: 'nasa',
      label: 'NASA Image Library',
      description: 'صور فضائية وجوية ومشاهد الأرض والفضاء عالية الدقة للمدن العربية والعراقية والعالمية.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'ملكية عامة (NASA Public Domain) مع ذكر المصدر.',
    },
    {
      id: 'internet_archive',
      label: 'Internet Archive',
      description: 'مستودع أرشيفي عالمي للصور والوثائق والكتب والمخطوطات التاريخية.',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: true,
      rightsNote: 'تختلف التراخيص حسب المادة — راجع صفحة الأرشيف الأصلية.',
    },
    {
      id: 'inaturalist',
      label: 'iNaturalist (Nature & Marshes)',
      description: 'صور طبيعة وبيئة وتنوع حيوي موثّقة بتراخيص المشاع الإبداعي (ممتازة لأهوار وطبيعة العراق).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'تراخيص CC موثّقة مع ذكر المصوّر والترخيص.',
    },
    {
      id: 'flickr_public',
      label: 'Flickr Public Feed (بدون مفتاح)',
      description: 'آخر الصور العامة الموسومة بالموضوع من Flickr — بدون مفتاح API (الحقوق تحتاج مراجعة يدوية).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'الخلاصة العامة لا تعيد نوع الترخيص؛ جميع النتائج تُوسَم «تحتاج مراجعة حقوق».',
    },
    {
      id: 'pinterest',
      label: 'Pinterest (Trial API / انتقال رسمي)',
      description: pinterestTokenOk
        ? 'متصل برمز Pinterest API v5 (Trial Access) لقراءة الدبابيس المصرّح بها فقط، مدمج كمرجع بصري بجانب بقية المصادر (بحث الويب العام يتطلب Standard Access).'
        : 'يوفر انتقالاً فورياً منظّماً إلى نتائج Pinterest الرسمية بالعربية والإنجليزية (لا يدعم بحث الويب العام دون Standard Access وموافقة OAuth).',
      category: 'external_handoff',
      configured: true,
      requiresEnvKeys: ['PINTEREST_ACCESS_TOKEN (اختياري)'],
      defaultEnabled: true,
      statusKind: pinterestTokenOk ? 'connected' : 'external_handoff',
      rightsNote: 'مرجع بصري فقط — Pinterest لا يمنح حقوق نشر أو إعادة استضافة تلقائية.',
    },
    {
      id: 'rijksmuseum',
      label: 'Rijksmuseum (Linked Art)',
      description: 'أرشيف متحف ريكز الهولندي الجديد عبر واجهة Linked Art العامة (أُوقفت الواجهة القديمة HTTP 410).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'ملكية عامة عند توفر الصورة، مع فحص حالة الاتصال الفعلية.',
    },
    {
      id: 'openverse',
      label: 'Openverse',
      description: 'محرك بحث مفتوح لصور المشاع الإبداعي (قد يُقيّد مؤقتاً HTTP 429 للحصة المجهولة).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'تراخيص CC / PDM واضحة مع نص الإسناد.',
    },
    {
      id: 'loc',
      label: 'Library of Congress',
      description: 'أرشيف مكتبة الكونغرس (قد يُحجب آلياً بـ Cloudflare HTTP 403 من بعض الخوادم).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'صور تاريخية ووثائقية غالباً بلا حقوق معروفة.',
    },
    {
      id: 'met',
      label: 'The Met Open Access v1.1',
      description: 'متحف المتروبوليتان (قد يرفض الطلبات الآلية بـ HTTP 403 من بعض شبكات الخوادم).',
      category: 'open_no_key',
      configured: true,
      requiresEnvKeys: [],
      defaultEnabled: false,
      rightsNote: 'ملكية عامة مفتوحة (CC0).',
    },
    {
      id: 'dpla',
      label: 'DPLA (Digital Public Library of America)',
      description: 'مكتبة أمريكا الرقمية العامة للأرشيفات والصور التاريخية (يتطلب مفتاح API اختياري).',
      category: 'api_key_optional',
      configured: dplaOk,
      requiresEnvKeys: ['DPLA_API_KEY'],
      defaultEnabled: dplaOk,
      rightsNote: 'تحقّق من حقوق كل مادة من المؤسسة المانحة.',
    },
    {
      id: 'flickr',
      label: 'Flickr REST API (CC فقط)',
      description: 'بحث صور Flickr المفلترة بتراخيص المشاع الإبداعي الرسمية فقط (يتطلب مفتاح API اختياري).',
      category: 'api_key_optional',
      configured: flickrKeyOk,
      requiresEnvKeys: ['FLICKR_API_KEY'],
      defaultEnabled: flickrKeyOk,
      rightsNote: 'مفلترة على تراخيص CC وPDM الرسمية.',
    },
    {
      id: 'google_cse',
      label: 'Google Programmable Search',
      description: 'بحث صور رسمي عبر Google CSE عند ضبط المفتاح ومعرّف المحرك.',
      category: 'api_key_optional',
      configured: googleOk,
      requiresEnvKeys: ['GOOGLE_CSE_API_KEY', 'GOOGLE_CSE_CX'],
      defaultEnabled: googleOk,
      rightsNote: 'الحقوق غير محسومة تلقائياً — يتطلب مراجعة المصدر الأصلي.',
    },
    {
      id: 'bing',
      label: 'Bing Image Search API',
      description: 'بحث صور رسمي عبر Microsoft Bing v7 عند ضبط مفتاح API.',
      category: 'api_key_optional',
      configured: bingOk,
      requiresEnvKeys: ['BING_SEARCH_API_KEY'],
      defaultEnabled: bingOk,
      rightsNote: 'الحقوق غير محسومة تلقائياً — يتطلب مراجعة المصدر الأصلي.',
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
  preferredWide: boolean,
  arQuery?: string,
  options?: {
    commonsCategories?: string[];
    extraEnQueries?: string[];
    frQuery?: string;
    isHistorical?: boolean;
  }
): Promise<GlobalImageCandidate[]> {
  type WikiPage = {
    pageid?: number;
    title?: string;
    matchedCategory?: string;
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
        LicenseUrl?: { value?: string };
        ObjectName?: { value?: string };
        Categories?: { value?: string };
      };
    }>;
  };
  type WikiResponse = {
    error?: { code?: string; info?: string };
    query?: { pages?: Record<string, WikiPage> };
  };

  const offset = Math.max(0, (page - 1) * 16);
  const runSearch = async (q: string) => {
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
      `&generator=search&gsrnamespace=6&gsrlimit=16&gsroffset=${offset}` +
      `&gsrsearch=${encodeURIComponent(`${q} filetype:bitmap`)}` +
      '&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280';
    return (await fetchJsonWithTimeout(url)) as WikiResponse;
  };

  const runCategory = async (catName: string): Promise<WikiPage[]> => {
    const cleanCat = catName.replace(/^Category:/i, '').trim();
    if (!cleanCat) return [];
    const catUrl =
      'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*' +
      `&generator=categorymembers&gcmtitle=${encodeURIComponent(`Category:${cleanCat}`)}` +
      '&gcmtype=file&gcmlimit=24&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280';
    const catData = (await fetchJsonWithTimeout(catUrl)) as WikiResponse;
    if (catData.error || !catData.query?.pages) return [];
    return Object.values(catData.query.pages).map((pg) => ({
      ...pg,
      matchedCategory: cleanCat,
    }));
  };

  const collected = new Map<string, WikiPage>();
  const addPage = (pg: WikiPage) => {
    const key = String(pg.pageid || pg.title || '');
    if (!key) return;
    const prev = collected.get(key);
    if (!prev || (!prev.matchedCategory && pg.matchedCategory)) {
      collected.set(key, pg);
    }
  };

  // 1) Fetch authoritative Wikimedia Commons category members FIRST (highest precision!)
  const categories = (options?.commonsCategories || []).slice(0, 2);
  let lastError: unknown = null;
  if (categories.length > 0 && page === 1) {
    const catTasks = await Promise.allSettled(categories.map((c) => runCategory(c)));
    for (const r of catTasks) {
      if (r.status === 'fulfilled') {
        for (const pg of r.value) addPage(pg);
      } else {
        lastError = r.reason;
      }
    }
  }

  // 2) Run targeted canonical search queries (EN + AR + FR/alt transliterations)
  const searchList = Array.from(
    new Set(
      [
        query,
        ...(options?.extraEnQueries || []).slice(0, 2),
        arQuery || '',
        options?.frQuery || '',
      ]
        .map((q) => String(q || '').trim())
        .filter((q) => q.length >= 2)
    )
  ).slice(0, 4);

  const searchTasks = await Promise.allSettled(searchList.map((q) => runSearch(q)));
  for (const r of searchTasks) {
    if (r.status === 'fulfilled') {
      if (!r.value.error && r.value.query?.pages) {
        for (const pg of Object.values(r.value.query.pages)) addPage(pg);
      } else if (r.value.error) {
        lastError = new ProviderHttpError(`Wikimedia API: ${r.value.error.info || r.value.error.code || 'مشغول مؤقتاً'}`, 503);
      }
    } else {
      lastError = r.reason;
    }
  }

  if (collected.size === 0 && lastError) {
    throw lastError instanceof Error ? lastError : new ProviderHttpError('Wikimedia API غير متاح مؤقتاً', 503);
  }

  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const p of collected.values()) {
    const info = p.imageinfo?.[0];
    if (!info || !info.mime || !/^image\/(jpeg|png|webp)$/i.test(info.mime)) continue;
    const rawName = (p.title || '').replace(/^File:/i, '');
    if (REJECTED_FILE_TERMS.test(rawName)) continue;

    const fullUrl = (info.url || '').trim();
    const thumbUrl = (info.thumburl || fullUrl).trim();
    if (!fullUrl || !checkSafeExternalUrl(fullUrl).ok) continue;

    const w = info.width || 0;
    const h = info.height || 0;
    if (w < 320 || h < 240) continue;

    const desc = stripHtml(info.extmetadata?.ImageDescription?.value || '');
    const artist = stripHtml(info.extmetadata?.Artist?.value || '') || 'Wikimedia Commons';
    const catsMeta = stripHtml(info.extmetadata?.Categories?.value || '');
    const rawLicense = stripHtml(info.extmetadata?.LicenseShortName?.value || 'CC / Wikimedia');
    const licenseUrl = stripHtml(info.extmetadata?.LicenseUrl?.value || '') || undefined;
    const cleanTitle = stripHtml(info.extmetadata?.ObjectName?.value || rawName.replace(/\.[a-z0-9]+$/i, '')).slice(0, 140);

    const { code, rights, verification } = classifyLicense(rawLicense);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${desc} ${catsMeta}`, queriesForScore, p.matchedCategory ? 24 : 10);
    const looksHistorical =
      Boolean(options?.isHistorical) ||
      /\b(18\d\d|19[0-8]\d|historic|vintage|archive|engraving|painting|portrait|black and white)\b/i.test(
        `${cleanTitle} ${desc} ${catsMeta}`
      );

    out.push({
      id: `wikimedia:${p.pageid || rawName}`,
      url: fullUrl,
      thumbUrl,
      originalPageUrl: info.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(p.title || '')}`,
      title: cleanTitle,
      alt: cleanTitle,
      caption: desc ? desc.slice(0, 220) : cleanTitle,
      provider: 'wikimedia',
      sourceName: 'Wikimedia Commons',
      photographer: artist.slice(0, 100),
      license: rawLicense,
      licenseUrl: licenseUrl && checkSafeExternalUrl(licenseUrl).ok ? licenseUrl : undefined,
      licenseCode: code,
      attributionText: `${artist.slice(0, 80)} — Wikimedia Commons (${rawLicense})`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: /painting|engraving|drawing|illustration/i.test(`${cleanTitle} ${desc}`)
        ? 'artwork'
        : looksHistorical
        ? 'historical'
        : 'documentary',
      queryMatched: query,
      matchedCategory: p.matchedCategory,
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

async function searchWikipediaPageImages(
  lang: 'ar' | 'en' | 'fr',
  query: string,
  queriesForScore: string[],
  preferredWide: boolean,
  exactTitle?: string
): Promise<GlobalImageCandidate[]> {
  const host = lang === 'ar' ? 'ar.wikipedia.org' : lang === 'fr' ? 'fr.wikipedia.org' : 'en.wikipedia.org';
  type WpPage = {
    pageid?: number;
    title?: string;
    extract?: string;
    fullurl?: string;
    thumbnail?: { source?: string; width?: number; height?: number };
    original?: { source?: string; width?: number; height?: number };
  };
  type WpResp = { query?: { pages?: Record<string, WpPage> } };

  const collected = new Map<string, WpPage>();
  const addPages = (data?: WpResp | null) => {
    for (const p of Object.values(data?.query?.pages || {})) {
      if (!p.title) continue;
      collected.set(String(p.pageid || p.title), p);
    }
  };

  // 1) Fetch exact resolved Wikipedia article first (guaranteed right identity!)
  const tasks: Array<Promise<WpResp>> = [];
  if (exactTitle && exactTitle.trim()) {
    const exactUrl =
      `https://${host}/w/api.php?action=query&format=json&origin=*&redirects=1` +
      `&titles=${encodeURIComponent(exactTitle.trim())}` +
      `&prop=pageimages|extracts|info&exintro=1&explaintext=1&exchars=220` +
      `&piprop=thumbnail|original&pithumbsize=1200&inprop=url`;
    tasks.push(fetchJsonWithTimeout(exactUrl) as Promise<WpResp>);
  }

  // 2) Also search Wikipedia for closely matching articles
  const searchUrl =
    `https://${host}/w/api.php?action=query&format=json&origin=*` +
    `&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=10` +
    `&prop=pageimages|extracts|info&exintro=1&explaintext=1&exchars=220` +
    `&piprop=thumbnail|original&pithumbsize=1000&inprop=url`;
  tasks.push(fetchJsonWithTimeout(searchUrl) as Promise<WpResp>);

  const settled = await Promise.allSettled(tasks);
  let hadSuccess = false;
  let lastErr: unknown = null;
  for (const s of settled) {
    if (s.status === 'fulfilled') {
      hadSuccess = true;
      addPages(s.value);
    } else {
      lastErr = s.reason;
    }
  }
  if (!hadSuccess && lastErr) throw lastErr;

  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const p of collected.values()) {
    const origUrl = (p.original?.source || p.thumbnail?.source || '').trim();
    const thumbUrl = (p.thumbnail?.source || origUrl).trim();
    if (!origUrl || !checkSafeExternalUrl(origUrl).ok) continue;
    if (REJECTED_FILE_TERMS.test(origUrl) || /\.(svg|gif|pdf)(\?|$)/i.test(origUrl)) continue;

    const w = p.original?.width || p.thumbnail?.width || 0;
    const h = p.original?.height || p.thumbnail?.height || 0;
    if (w > 0 && h > 0 && (w < 240 || h < 180)) continue;

    const title = stripHtml(p.title || query).slice(0, 120);
    const extract = stripHtml(p.extract || '').slice(0, 220);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights: 'external_licensed',
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${title} ${extract}`, queriesForScore, lang === 'ar' ? 14 : 11);

    out.push({
      id: `wikipedia_${lang}:${p.pageid || title}`,
      url: origUrl,
      thumbUrl,
      originalPageUrl: p.fullurl || `https://${host}/wiki/${encodeURIComponent(p.title || '')}`,
      title,
      alt: title,
      caption: extract || title,
      provider: lang === 'ar' ? 'wikipedia_ar' : 'wikipedia_en',
      sourceName: lang === 'ar' ? 'ويكيبيديا العربية' : lang === 'fr' ? 'Wikipedia (FR)' : 'Wikipedia (EN)',
      photographer: 'Wikimedia / Wikipedia',
      license: 'تحقّق من ترخيص Wikimedia في صفحة المقال',
      licenseUrl: p.fullurl,
      licenseCode: 'check_rights',
      attributionText: `${lang === 'ar' ? 'ويكيبيديا العربية' : lang === 'fr' ? 'Wikipedia (FR)' : 'Wikipedia'} — ${title} (راجع ترخيص الملف الأصلي)`,
      rightsCategory: 'rights_unclear',
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'editorial',
      queryMatched: query,
      width: w || undefined,
      height: h || undefined,
      isHighRes,
      orientation,
      styleHint: 'documentary',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchClevelandMuseum(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const skip = (page - 1) * 12;
  const url =
    `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(query)}` +
    `&has_image=1&cc0=1&limit=12&skip=${skip}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    data?: Array<{
      id?: number;
      title?: string;
      url?: string;
      tombstone?: string;
      share_license_status?: string;
      creators?: Array<{ description?: string }>;
      images?: {
        web?: { url?: string; width?: string | number; height?: string | number; filesize?: string | number };
        print?: { url?: string; width?: string | number; height?: string | number };
      };
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const d of data.data || []) {
    const imgUrl = d.images?.web?.url || d.images?.print?.url;
    if (!imgUrl || !checkSafeExternalUrl(imgUrl).ok) continue;
    const w = Number(d.images?.web?.width || 0) || undefined;
    const h = Number(d.images?.web?.height || 0) || undefined;
    const creator = d.creators?.[0]?.description || 'Cleveland Museum of Art';
    const cleanTitle = stripHtml(d.title || query).slice(0, 120);
    const caption = stripHtml(d.tombstone || '').slice(0, 180);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights: 'reusable_open',
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${caption}`, queriesForScore, 8);
    out.push({
      id: `cleveland:${d.id || imgUrl}`,
      url: d.images?.print?.url || imgUrl,
      thumbUrl: imgUrl,
      originalPageUrl: d.url,
      title: cleanTitle,
      alt: cleanTitle,
      caption: caption || cleanTitle,
      provider: 'cleveland',
      sourceName: 'Cleveland Museum of Art',
      photographer: creator.slice(0, 100),
      license: 'CC0 — Public Domain',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      licenseCode: 'cc0',
      attributionText: `The Cleveland Museum of Art — Open Access (CC0)`,
      rightsCategory: 'reusable_open',
      editorialVerificationStatus: 'open_verified',
      imageType: 'historical',
      queryMatched: query,
      width: w,
      height: h,
      fileSizeBytes: Number(d.images?.web?.filesize || 0) || undefined,
      isHighRes,
      orientation,
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchVamMuseum(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(query)}` +
    `&images_exist=1&page=${page}&page_size=12`;
  const data = (await fetchJsonWithTimeout(url)) as {
    records?: Array<{
      systemNumber?: string;
      objectType?: string;
      _primaryTitle?: string;
      _primaryDate?: string;
      _primaryPlace?: string;
      _primaryMaker?: { name?: string };
      _images?: {
        _primary_thumbnail?: string;
        _iiif_image_base_url?: string;
      };
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const r of data.records || []) {
    const base = r._images?._iiif_image_base_url;
    if (!base) continue;
    const normBase = base.endsWith('/') ? base : `${base}/`;
    const fullUrl = `${normBase}full/1200,/0/default.jpg`;
    const thumbUrl = `${normBase}full/500,/0/default.jpg`;
    if (!checkSafeExternalUrl(fullUrl).ok) continue;

    const cleanTitle = stripHtml(r._primaryTitle || `${r.objectType || 'Artifact'} — ${r._primaryPlace || query}`).slice(0, 120);
    const meta = [r._primaryMaker?.name, r._primaryDate, r._primaryPlace, r.objectType].filter(Boolean).join(' · ');
    const isPhoto = /photo/i.test(r.objectType || '');
    const { score: qualityScore } = computeQualityScore({
      width: 1200,
      height: 900,
      rights: 'rights_unclear',
      orientation: 'unknown',
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${meta}`, queriesForScore, 9);
    out.push({
      id: `vam:${r.systemNumber || fullUrl}`,
      url: fullUrl,
      thumbUrl,
      originalPageUrl: r.systemNumber ? `https://collections.vam.ac.uk/item/${r.systemNumber}` : undefined,
      title: cleanTitle,
      alt: cleanTitle,
      caption: meta || cleanTitle,
      provider: 'vam',
      sourceName: 'Victoria & Albert Museum',
      photographer: r._primaryMaker?.name || 'Victoria & Albert Museum',
      license: 'تحقّق من ترخيص V&A (استخدام تحريري/غير تجاري)',
      licenseUrl: r.systemNumber ? `https://collections.vam.ac.uk/item/${r.systemNumber}` : 'https://www.vam.ac.uk/info/terms-and-conditions',
      licenseCode: 'check_rights',
      attributionText: `© Victoria and Albert Museum, London${r._primaryMaker?.name ? ` — ${r._primaryMaker.name}` : ''}`,
      rightsCategory: 'rights_unclear',
      editorialVerificationStatus: 'needs_rights_review',
      imageType: isPhoto ? 'historical' : 'artwork',
      queryMatched: query,
      width: 1200,
      isHighRes: false,
      orientation: 'unknown',
      styleHint: isPhoto ? 'documentary' : 'artistic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchWellcomeCollection(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.wellcomecollection.org/catalogue/v2/images?query=${encodeURIComponent(query)}` +
    `&pageSize=12&page=${page}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      id?: string;
      aspectRatio?: number;
      source?: { id?: string; title?: string };
      locations?: Array<{
        url?: string;
        credit?: string;
        license?: { id?: string; label?: string; url?: string };
      }>;
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const r of data.results || []) {
    const loc = r.locations?.find((l) => l.url && l.url.includes('iiif.wellcomecollection.org'));
    if (!loc?.url) continue;
    const base = loc.url.replace(/\/info\.json$/i, '');
    const fullUrl = `${base}/full/1200,/0/default.jpg`;
    const thumbUrl = `${base}/full/500,/0/default.jpg`;
    if (!checkSafeExternalUrl(fullUrl).ok) continue;

    const cleanTitle = stripHtml(r.source?.title || query).slice(0, 120);
    const licLabel = loc.license?.label || 'Wellcome Collection';
    const licUrl = loc.license?.url;
    const { code, rights, verification } = classifyLicense(`${loc.license?.id || ''} ${licLabel}`);
    const ratio = r.aspectRatio && r.aspectRatio > 0 ? r.aspectRatio : 1.33;
    const w = 1200;
    const h = Math.round(w / ratio);
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(cleanTitle, queriesForScore, 9);

    out.push({
      id: `wellcome:${r.id || fullUrl}`,
      url: fullUrl,
      thumbUrl,
      originalPageUrl: r.source?.id ? `https://wellcomecollection.org/works/${r.source.id}` : undefined,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'wellcome',
      sourceName: 'Wellcome Collection',
      photographer: loc.credit || 'Wellcome Collection',
      license: licLabel,
      licenseUrl: licUrl,
      licenseCode: code,
      attributionText: `${loc.credit || 'Wellcome Collection'} (${licLabel})`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
      width: w,
      height: h,
      isHighRes,
      orientation,
      styleHint: 'documentary',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchSmithsonian(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const start = (page - 1) * 12;
  const q = `${query} AND online_media_type:Images`;
  const url =
    `https://api.si.edu/openaccess/api/v1.0/search?q=${encodeURIComponent(q)}` +
    `&rows=12&start=${start}&api_key=${encodeURIComponent(apiKey)}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    response?: {
      rows?: Array<{
        id?: string;
        title?: string;
        url?: string;
        content?: {
          descriptiveNonRepeating?: {
            record_link?: string;
            data_source?: string;
            online_media?: {
              media?: Array<{
                content?: string;
                thumbnail?: string;
                width?: number;
                height?: number;
                usage?: { access?: string };
              }>;
            };
          };
          freetext?: {
            date?: Array<{ content?: string }>;
            notes?: Array<{ content?: string }>;
          };
        };
      }>;
    };
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const row of data.response?.rows || []) {
    const media = row.content?.descriptiveNonRepeating?.online_media?.media?.[0];
    const imgUrl = media?.content || media?.thumbnail;
    if (!imgUrl || !checkSafeExternalUrl(imgUrl).ok) continue;
    const access = media?.usage?.access || 'CC0';
    const { code, rights, verification } = classifyLicense(access === 'CC0' ? 'CC0' : access);
    const cleanTitle = stripHtml(row.title || query).slice(0, 120);
    const srcName = row.content?.descriptiveNonRepeating?.data_source || 'Smithsonian';
    const note = stripHtml(row.content?.freetext?.notes?.[0]?.content || '').slice(0, 180);
    const w = media?.width || undefined;
    const h = media?.height || undefined;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${note}`, queriesForScore, 8);

    out.push({
      id: `smithsonian:${row.id || imgUrl}`,
      url: imgUrl,
      thumbUrl: media?.thumbnail || imgUrl,
      originalPageUrl: row.content?.descriptiveNonRepeating?.record_link,
      title: cleanTitle,
      alt: cleanTitle,
      caption: note || cleanTitle,
      provider: 'smithsonian',
      sourceName: `Smithsonian (${srcName.slice(0, 28)})`,
      photographer: srcName,
      license: access === 'CC0' ? 'CC0 — Smithsonian Open Access' : access,
      licenseUrl: access === 'CC0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : undefined,
      licenseCode: code,
      attributionText: `Smithsonian Institution — ${srcName} (${access})`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
      width: w,
      height: h,
      isHighRes,
      orientation,
      styleHint: 'documentary',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchNasaImages(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://images-api.nasa.gov/search?q=${encodeURIComponent(query)}` +
    `&media_type=image&page=${page}&page_size=10`;
  const data = (await fetchJsonWithTimeout(url)) as {
    collection?: {
      items?: Array<{
        data?: Array<{
          nasa_id?: string;
          title?: string;
          description?: string;
          secondary_creator?: string;
          center?: string;
        }>;
        links?: Array<{
          href?: string;
          rel?: string;
          render?: string;
          width?: number;
          height?: number;
        }>;
      }>;
    };
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of data.collection?.items || []) {
    const meta = item.data?.[0];
    if (!meta?.nasa_id) continue;
    const links = (item.links || []).filter((l) => l.href && l.render === 'image');
    if (links.length === 0) continue;
    const best = links.find((l) => l.href?.includes('~large')) || links.find((l) => l.href?.includes('~medium')) || links[0];
    const thumb = links.find((l) => l.rel === 'preview') || links[links.length - 1] || best;
    if (!best.href || !checkSafeExternalUrl(best.href).ok) continue;

    const cleanTitle = stripHtml(meta.title || query).slice(0, 120);
    const desc = stripHtml(meta.description || '').slice(0, 180);
    const w = best.width;
    const h = best.height;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights: 'reusable_open',
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${cleanTitle} ${desc}`, queriesForScore, 6);
    out.push({
      id: `nasa:${meta.nasa_id}`,
      url: best.href,
      thumbUrl: thumb.href || best.href,
      originalPageUrl: `https://images.nasa.gov/details/${encodeURIComponent(meta.nasa_id)}`,
      title: cleanTitle,
      alt: cleanTitle,
      caption: desc || cleanTitle,
      provider: 'nasa',
      sourceName: `NASA${meta.center ? ` (${meta.center})` : ''}`,
      photographer: meta.secondary_creator || `NASA / ${meta.center || 'Image Library'}`,
      license: 'Public Domain — NASA',
      licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/',
      licenseCode: 'public_domain',
      attributionText: `NASA Image and Video Library — ${meta.nasa_id}`,
      rightsCategory: 'reusable_open',
      editorialVerificationStatus: 'open_verified',
      imageType: 'satellite',
      queryMatched: query,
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

async function searchINaturalist(
  query: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.inaturalist.org/v1/observations?q=${encodeURIComponent(query)}` +
    `&photos=true&quality_grade=research&per_page=10&page=${page}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    results?: Array<{
      id?: number;
      uri?: string;
      place_guess?: string;
      taxon?: { name?: string; preferred_common_name?: string };
      user?: { name?: string; login?: string };
      photos?: Array<{
        url?: string;
        license_code?: string;
        attribution?: string;
        original_dimensions?: { width?: number; height?: number };
      }>;
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const r of data.results || []) {
    const ph = r.photos?.[0];
    if (!ph?.url) continue;
    const largeUrl = ph.url.replace('/square.', '/large.');
    const thumbUrl = ph.url.replace('/square.', '/medium.');
    if (!checkSafeExternalUrl(largeUrl).ok) continue;

    const rawLic = ph.license_code ? ph.license_code.toUpperCase() : 'غير محدد';
    const { code, rights, verification } = classifyLicense(ph.license_code || '');
    const title = [r.taxon?.preferred_common_name || r.taxon?.name, r.place_guess].filter(Boolean).join(' — ') || query;
    const w = ph.original_dimensions?.width;
    const h = ph.original_dimensions?.height;
    const orientation = detectOrientation(w, h);
    const { score: qualityScore, isHighRes } = computeQualityScore({
      width: w,
      height: h,
      rights,
      orientation,
      preferredWide,
    });
    const match = computeMatchScore(`${title} ${r.place_guess || ''}`, queriesForScore, 5);
    out.push({
      id: `inat:${r.id || largeUrl}`,
      url: largeUrl,
      thumbUrl,
      originalPageUrl: r.uri,
      title: title.slice(0, 120),
      alt: title.slice(0, 120),
      caption: stripHtml(ph.attribution || title).slice(0, 180),
      provider: 'inaturalist',
      sourceName: 'iNaturalist',
      photographer: r.user?.name || r.user?.login || 'iNaturalist',
      license: rawLic,
      licenseCode: code,
      attributionText: stripHtml(ph.attribution || `iNaturalist (${rawLic})`),
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'nature',
      queryMatched: query,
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

async function searchFlickrPublicFeed(
  query: string,
  queriesForScore: string[],
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const tag = query.split(/\s+/).slice(0, 2).join(',');
  const url = `https://api.flickr.com/services/feeds/photos_public.gne?format=json&nojsoncallback=1&tags=${encodeURIComponent(tag)}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    items?: Array<{
      title?: string;
      link?: string;
      author?: string;
      description?: string;
      media?: { m?: string };
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const item of (data.items || []).slice(0, 10)) {
    const mUrl = item.media?.m;
    if (!mUrl || !checkSafeExternalUrl(mUrl).ok) continue;
    // Skip obvious AI-generated labels in public feed description
    const descClean = stripHtml(item.description || '');
    const fullUrl = mUrl.replace(/_m\.(jpg|jpeg|png)$/i, '_b.$1');
    const cleanTitle = stripHtml(item.title || query).slice(0, 120);
    const author = stripHtml((item.author || '').replace(/^nobody@flickr\.com\s*\("?|"?\)$/g, '')) || 'Flickr';
    const match = computeMatchScore(`${cleanTitle} ${descClean}`, queriesForScore, 5);
    const { score: qualityScore } = computeQualityScore({
      width: 1024,
      height: 680,
      rights: 'rights_unclear',
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `flickr_pub:${item.link || mUrl}`,
      url: fullUrl,
      thumbUrl: mUrl,
      originalPageUrl: item.link,
      title: cleanTitle,
      alt: cleanTitle,
      caption: descClean.slice(0, 180) || cleanTitle,
      provider: 'flickr_public',
      sourceName: 'Flickr (Public Feed)',
      photographer: author.slice(0, 100),
      license: 'ترخيص غير معروف — راجع صفحة Flickr',
      licenseUrl: item.link,
      licenseCode: 'unknown',
      attributionText: `${author} عبر Flickr — لا يُفترض إذن إعادة الاستخدام دون تحقق`,
      rightsCategory: 'rights_unclear',
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'photo',
      queryMatched: query,
      isHighRes: false,
      orientation: 'unknown',
      styleHint: 'photographic',
      matchScore: match.score,
      qualityScore,
      relevanceReason: match.reason,
      fetchedAt: now,
    });
  }
  return out;
}

async function searchRijksmuseumLinkedArt(
  query: string,
  queriesForScore: string[]
): Promise<GlobalImageCandidate[]> {
  const url = `https://data.rijksmuseum.nl/search/collection?title=${encodeURIComponent(query)}&imageAvailable=true`;
  const data = (await fetchJsonWithTimeout(url)) as {
    orderedItems?: Array<{ id?: string; type?: string }>;
  };
  const ids = (data.orderedItems || []).slice(0, 5).map((x) => x.id).filter(Boolean) as string[];
  if (ids.length === 0) return [];

  const details = await Promise.allSettled(
    ids.map((id) => fetchJsonWithTimeout(id, { headers: { Accept: 'application/ld+json' } }))
  );
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const res of details) {
    if (res.status !== 'fulfilled') continue;
    const obj = res.value as {
      id?: string;
      _label?: string;
      identified_by?: Array<{ type?: string; content?: string }>;
      representation?: Array<{ id?: string }>;
    };
    const title = obj.identified_by?.find((x) => x.type === 'Name')?.content || obj._label || query;
    const pageUrl = obj.id;
    const reprUrl = obj.representation?.[0]?.id;
    if (!reprUrl || !checkSafeExternalUrl(reprUrl).ok) continue;
    const match = computeMatchScore(title, queriesForScore, 6);
    out.push({
      id: `rijks:${obj.id || reprUrl}`,
      url: reprUrl,
      thumbUrl: reprUrl,
      originalPageUrl: pageUrl,
      title: stripHtml(title).slice(0, 120),
      alt: stripHtml(title).slice(0, 120),
      caption: stripHtml(title).slice(0, 180),
      provider: 'rijksmuseum',
      sourceName: 'Rijksmuseum',
      photographer: 'Rijksmuseum',
      license: 'تحقّق من ترخيص Rijksmuseum',
      licenseUrl: pageUrl,
      licenseCode: 'check_rights',
      attributionText: `Rijksmuseum — ${stripHtml(title).slice(0, 80)}`,
      rightsCategory: 'rights_unclear',
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'artwork',
      queryMatched: query,
      isHighRes: false,
      orientation: 'unknown',
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore: 60,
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
    `&page=${page}&page_size=14&mature=false&size=large`;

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
      license_url?: string;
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
    const { code, rights, verification } = classifyLicense(r.license === 'pdm' || r.license === 'cc0' ? r.license : rawLicense);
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
      licenseUrl: r.license_url,
      licenseCode: code,
      attributionText: stripHtml(r.attribution || `${r.creator || 'Openverse'} — ${rawLicense}`),
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: r.category === 'illustration' || r.category === 'digitized_artwork' ? 'artwork' : 'photo',
      queryMatched: query,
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
    const { code, rights, verification } = classifyLicense(license.toLowerCase().includes('no known') ? 'public domain' : license);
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
      licenseUrl: r.url || r.id,
      licenseCode: code,
      attributionText: `Library of Congress — ${cleanTitle}`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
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
  const searchUrl = `https://collectionapi.metmuseum.org/public/collection/v1.1/search?hasImages=true&isPublicDomain=true&q=${encodeURIComponent(query)}`;
  const searchRes = (await fetchJsonWithTimeout(searchUrl)) as { objectIDs?: number[] | null };
  const ids = (searchRes.objectIDs || []).slice(0, 8);
  if (ids.length === 0) return [];

  const now = new Date().toISOString();
  const detailResults = await Promise.allSettled(
    ids.map((id) => fetchJsonWithTimeout(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`))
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
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      licenseCode: 'cc0',
      attributionText: `The Metropolitan Museum of Art — Open Access (CC0)`,
      rightsCategory: 'reusable_open',
      editorialVerificationStatus: 'open_verified',
      imageType: 'historical',
      queryMatched: query,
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
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      licenseCode: 'cc0',
      attributionText: `Art Institute of Chicago — Public Domain (CC0)`,
      rightsCategory: 'reusable_open',
      editorialVerificationStatus: 'open_verified',
      imageType: 'artwork',
      queryMatched: query,
      width: 1686,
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
    const { code, rights, verification } = classifyLicense(doc.licenseurl || '');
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
      licenseUrl: doc.licenseurl && checkSafeExternalUrl(doc.licenseurl).ok ? doc.licenseurl : undefined,
      licenseCode: code,
      attributionText: `Internet Archive — ${cleanTitle}`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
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
    `&query=${encodeURIComponent(query)}&qf=TYPE:IMAGE&rows=12&start=${start}`;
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
    const imgUrl = item.edmPreview?.[0] || item.edmIsShownBy?.[0];
    if (!imgUrl || !checkSafeExternalUrl(imgUrl).ok) continue;
    const cleanTitle = stripHtml(item.title?.[0] || query).slice(0, 120);
    const lic = item.rights?.[0] || 'Europeana — تحقّق من الترخيص';
    const { code, rights, verification } = classifyLicense(lic);
    const match = computeMatchScore(cleanTitle, queriesForScore, 6);
    const { score: qualityScore } = computeQualityScore({
      rights,
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `europeana:${item.id || imgUrl}`,
      url: item.edmIsShownBy?.[0] && checkSafeExternalUrl(item.edmIsShownBy[0]).ok ? item.edmIsShownBy[0] : imgUrl,
      thumbUrl: imgUrl,
      originalPageUrl: item.guid,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'europeana',
      sourceName: `Europeana${item.dataProvider?.[0] ? ` (${item.dataProvider[0].slice(0, 26)})` : ''}`,
      photographer: item.dcCreator?.[0],
      license: lic.startsWith('http') ? 'ترخيص Europeana (اضغط الرابط)' : lic,
      licenseUrl: lic.startsWith('http') && checkSafeExternalUrl(lic).ok ? lic : undefined,
      licenseCode: code,
      attributionText: `${item.dataProvider?.[0] || 'Europeana'} — ${lic}`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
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

async function searchDpla(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
  const url =
    `https://api.dp.la/v2/items?q=${encodeURIComponent(query)}` +
    `&sourceResource.type=image&page_size=12&page=${page}&api_key=${encodeURIComponent(apiKey)}`;
  const data = (await fetchJsonWithTimeout(url)) as {
    docs?: Array<{
      id?: string;
      isShownAt?: string;
      object?: string;
      sourceResource?: { title?: string | string[]; creator?: string | string[]; rights?: string | string[] };
      provider?: { name?: string };
    }>;
  };
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const d of data.docs || []) {
    if (!d.object || !checkSafeExternalUrl(d.object).ok) continue;
    const rawTitle = Array.isArray(d.sourceResource?.title) ? d.sourceResource?.title[0] : d.sourceResource?.title;
    const cleanTitle = stripHtml(rawTitle || query).slice(0, 120);
    const rawRights = Array.isArray(d.sourceResource?.rights) ? d.sourceResource?.rights[0] : d.sourceResource?.rights;
    const lic = stripHtml(rawRights || 'DPLA — تحقّق من الحقوق');
    const { code, rights, verification } = classifyLicense(lic);
    const match = computeMatchScore(cleanTitle, queriesForScore, 6);
    const { score: qualityScore } = computeQualityScore({
      rights,
      orientation: 'unknown',
      preferredWide,
    });
    out.push({
      id: `dpla:${d.id || d.object}`,
      url: d.object,
      thumbUrl: d.object,
      originalPageUrl: d.isShownAt,
      title: cleanTitle,
      alt: cleanTitle,
      caption: cleanTitle,
      provider: 'dpla',
      sourceName: `DPLA${d.provider?.name ? ` (${d.provider.name.slice(0, 22)})` : ''}`,
      photographer: Array.isArray(d.sourceResource?.creator) ? d.sourceResource?.creator[0] : d.sourceResource?.creator,
      license: lic.slice(0, 100),
      licenseCode: code,
      attributionText: `${d.provider?.name || 'DPLA'} — ${cleanTitle}`,
      rightsCategory: rights,
      editorialVerificationStatus: verification,
      imageType: 'historical',
      queryMatched: query,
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

async function searchFlickrCc(
  query: string,
  apiKey: string,
  queriesForScore: string[],
  page: number,
  preferredWide: boolean
): Promise<GlobalImageCandidate[]> {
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
    const { code, rights, verification } = classifyLicense(lic);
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
      editorialVerificationStatus: verification,
      imageType: 'photo',
      queryMatched: query,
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

async function searchPinterestOfficial(
  token: string,
  query: string,
  queriesForScore: string[]
): Promise<GlobalImageCandidate[]> {
  // Pinterest API v5 (Trial Access) ONLY accesses authorized user's pins (not open web search).
  const url = 'https://api.pinterest.com/v5/pins?page_size=25';
  const data = (await fetchJsonWithTimeout(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  })) as {
    items?: Array<{
      id?: string;
      title?: string;
      description?: string;
      link?: string;
      created_at?: string;
      media?: { images?: Record<string, { url?: string; width?: number; height?: number }> };
    }>;
  };
  const allTerms = Array.from(
    new Set(
      [query, ...queriesForScore]
        .flatMap((q) => normalizeArabicSimple(q).split(/\s+/))
        .filter((t) => t.length >= 2)
    )
  );
  const now = new Date().toISOString();
  const out: GlobalImageCandidate[] = [];
  for (const pin of data.items || []) {
    const imgObj =
      pin.media?.images?.['1200x'] ||
      pin.media?.images?.['600x'] ||
      Object.values(pin.media?.images || {})[0];
    if (!imgObj?.url || !checkSafeExternalUrl(imgObj.url).ok) continue;
    const text = normalizeArabicSimple(`${pin.title || ''} ${pin.description || ''}`);
    if (allTerms.length > 0 && !allTerms.some((t) => text.includes(t))) continue;
    const pinPageUrl = pin.id ? `https://www.pinterest.com/pin/${pin.id}/` : undefined;
    const externalSourceUrl =
      pin.link && checkSafeExternalUrl(pin.link).ok ? pin.link : undefined;
    const cleanTitle = stripHtml(pin.title || pin.description || 'Pinterest Pin').slice(0, 120);
    const match = computeMatchScore(`${cleanTitle} ${pin.description || ''}`, queriesForScore, 6);
    out.push({
      id: `pinterest:${pin.id || imgObj.url}`,
      url: imgObj.url,
      thumbUrl: imgObj.url,
      originalPageUrl: pinPageUrl || externalSourceUrl,
      title: cleanTitle,
      alt: cleanTitle,
      caption: stripHtml(pin.description || cleanTitle).slice(0, 180),
      provider: 'pinterest',
      sourceName: 'Pinterest (Trial API — مرجع بصري)',
      license: 'مرجع بصري فقط — يحتاج مراجعة حقوق (لا يمنح ترخيص نشر صحفي تلقائي)',
      licenseUrl: externalSourceUrl || pinPageUrl,
      licenseCode: 'check_rights',
      attributionText: `Pinterest Pin${pinPageUrl ? ` (${pinPageUrl})` : ''} — مرجع بصري فقط؛ تحقّق من المصدر الأصلي وصاحب الحقوق قبل النشر`,
      rightsCategory: 'rights_unclear',
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'editorial',
      queryMatched: query,
      width: imgObj.width,
      height: imgObj.height,
      isHighRes: Math.max(imgObj.width || 0, imgObj.height || 0) >= HIGH_RES_MIN_PX,
      orientation: detectOrientation(imgObj.width, imgObj.height),
      styleHint: 'artistic',
      matchScore: match.score,
      qualityScore: 60,
      relevanceReason: `${match.reason} (Pinterest Trial Access — لا يُعتمد كغلاف صحفي تلقائياً دون مراجعة الحقوق)`,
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
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'editorial',
      queryMatched: query,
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
      editorialVerificationStatus: 'needs_rights_review',
      imageType: 'editorial',
      queryMatched: query,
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
/* Filters, Deduplication & Execution Helpers                                 */
/* -------------------------------------------------------------------------- */

function classifyStatusKind(httpStatus?: number, error?: string): MediaProviderStatusKind {
  if (!error) return 'connected';
  if (httpStatus === 429) return 'rate_limited';
  if (httpStatus === 401) return 'key_required';
  return 'unreachable';
}

async function runSingleProviderAdapter(
  prov: GlobalImageProviderStatus,
  ctx: {
    enQuery: string;
    arQuery: string;
    frQuery?: string;
    extraEnQueries?: string[];
    commonsCategories?: string[];
    wikiArTitle?: string;
    wikiEnTitle?: string;
    wikiFrTitle?: string;
    isHistorical?: boolean;
    queriesForScore: string[];
    page: number;
    preferredWide: boolean;
    env: GlobalMediaRuntimeEnv;
  }
): Promise<{
  id: GlobalImageProviderId;
  items: GlobalImageCandidate[];
  latencyMs: number;
  httpStatus?: number;
  statusKind: MediaProviderStatusKind;
  error?: string;
}> {
  const t0 = Date.now();
  try {
    let items: GlobalImageCandidate[] = [];
    switch (prov.id) {
      case 'wikimedia':
        items = await searchWikimedia(
          ctx.enQuery,
          ctx.queriesForScore,
          ctx.page,
          ctx.preferredWide,
          ctx.arQuery,
          {
            commonsCategories: ctx.commonsCategories,
            extraEnQueries: ctx.extraEnQueries,
            frQuery: ctx.frQuery,
            isHistorical: ctx.isHistorical,
          }
        );
        break;
      case 'wikipedia_ar':
        items = await searchWikipediaPageImages(
          'ar',
          ctx.arQuery || ctx.enQuery,
          ctx.queriesForScore,
          ctx.preferredWide,
          ctx.wikiArTitle
        );
        break;
      case 'wikipedia_en': {
        const enItems = await searchWikipediaPageImages(
          'en',
          ctx.enQuery,
          ctx.queriesForScore,
          ctx.preferredWide,
          ctx.wikiEnTitle
        );
        items = [...enItems];
        if (ctx.frQuery || ctx.wikiFrTitle) {
          try {
            const frItems = await searchWikipediaPageImages(
              'fr',
              ctx.frQuery || ctx.enQuery,
              ctx.queriesForScore,
              ctx.preferredWide,
              ctx.wikiFrTitle
            );
            items.push(...frItems);
          } catch {
            // Optional multilingual bonus; never fails EN Wikipedia
          }
        }
        break;
      }
      case 'cleveland':
        items = await searchClevelandMuseum(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'vam':
        items = await searchVamMuseum(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'wellcome':
        items = await searchWellcomeCollection(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'artic':
        items = await searchArtInstituteChicago(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'smithsonian':
        items = await searchSmithsonian(
          ctx.enQuery,
          (ctx.env.SMITHSONIAN_API_KEY || 'DEMO_KEY').trim(),
          ctx.queriesForScore,
          ctx.page,
          ctx.preferredWide
        );
        break;
      case 'europeana':
        items = await searchEuropeana(
          ctx.enQuery,
          (ctx.env.EUROPEANA_API_KEY || 'api2demo').trim(),
          ctx.queriesForScore,
          ctx.page,
          ctx.preferredWide
        );
        break;
      case 'nasa':
        items = await searchNasaImages(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'internet_archive':
        items = await searchInternetArchive(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'inaturalist':
        items = await searchINaturalist(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'flickr_public':
        items = await searchFlickrPublicFeed(ctx.enQuery, ctx.queriesForScore, ctx.preferredWide);
        break;
      case 'rijksmuseum':
        items = await searchRijksmuseumLinkedArt(ctx.enQuery, ctx.queriesForScore);
        break;
      case 'openverse':
        items = await searchOpenverse(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'loc':
        items = await searchLibraryOfCongress(ctx.enQuery, ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'met':
        items = await searchMetMuseum(ctx.enQuery, ctx.queriesForScore, ctx.preferredWide);
        break;
      case 'dpla':
        items = await searchDpla(ctx.enQuery, ctx.env.DPLA_API_KEY!.trim(), ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'flickr':
        items = await searchFlickrCc(ctx.enQuery, ctx.env.FLICKR_API_KEY!.trim(), ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'google_cse':
        items = await searchGoogleCse(
          ctx.enQuery,
          ctx.env.GOOGLE_CSE_API_KEY!.trim(),
          ctx.env.GOOGLE_CSE_CX!.trim(),
          ctx.queriesForScore,
          ctx.page,
          ctx.preferredWide
        );
        break;
      case 'bing':
        items = await searchBingImages(ctx.enQuery, ctx.env.BING_SEARCH_API_KEY!.trim(), ctx.queriesForScore, ctx.page, ctx.preferredWide);
        break;
      case 'pinterest': {
        const token = (ctx.env.PINTEREST_ACCESS_TOKEN || '').trim();
        if (!token) {
          return {
            id: 'pinterest',
            items: [],
            latencyMs: Date.now() - t0,
            statusKind: 'external_handoff',
          };
        }
        items = await searchPinterestOfficial(token, ctx.arQuery || ctx.enQuery, ctx.queriesForScore);
        break;
      }
    }
    return {
      id: prov.id,
      items,
      latencyMs: Date.now() - t0,
      httpStatus: 200,
      statusKind: 'connected',
    };
  } catch (err) {
    const httpStatus = err instanceof ProviderHttpError ? err.httpStatus : undefined;
    const msg = err instanceof Error ? err.message : 'فشل الاتصال بالمصدر';
    return {
      id: prov.id,
      items: [],
      latencyMs: Date.now() - t0,
      httpStatus,
      statusKind: classifyStatusKind(httpStatus, msg),
      error: msg,
    };
  }
}

function applyCandidateFilters(
  items: GlobalImageCandidate[],
  opts: {
    orientation: MediaOrientationFilter;
    style: MediaStyleFilter;
    imageType: MediaImageTypeFilter;
    license: MediaLicenseFilter;
    sortBy: MediaQualityFilter;
    minWidth: number;
    excludeUrls: Set<string>;
  }
): { filtered: GlobalImageCandidate[]; dedupRemoved: number } {
  const seenUrls = new Set<string>();
  const seenTitleSize = new Set<string>();
  let dedupRemoved = 0;
  const filtered: GlobalImageCandidate[] = [];

  for (const item of items) {
    const urlKey = item.url.split('?')[0].toLowerCase().trim();
    const titleKey = normalizeArabicSimple(item.title);
    // Dedup identical URL always; dedup identical long title ONLY when same provider/similar size (keeps genuinely distinct copies)
    const dupKey = titleKey.length > 26 ? `${item.provider}:${titleKey}:${item.width ? Math.round(item.width / 200) : 0}` : '';
    if (opts.excludeUrls.has(item.url) || seenUrls.has(urlKey) || (dupKey && seenTitleSize.has(dupKey))) {
      dedupRemoved += 1;
      continue;
    }
    seenUrls.add(urlKey);
    if (dupKey) seenTitleSize.add(dupKey);

    if (opts.minWidth > 0 && item.width && item.width < opts.minWidth) continue;

    if (opts.orientation === 'landscape' && item.orientation !== 'landscape') continue;
    if (opts.orientation === 'portrait' && item.orientation !== 'portrait') continue;
    if (opts.orientation === 'square' && item.orientation !== 'square') continue;
    if (opts.orientation === 'wide_news') {
      if (item.width && item.height && item.width / item.height < 1.35) continue;
    }

    if (opts.style !== 'all' && item.styleHint !== opts.style) continue;
    if (opts.imageType !== 'all' && item.imageType !== opts.imageType) continue;

    if (
      opts.license === 'public_domain' &&
      item.licenseCode !== 'public_domain' &&
      item.licenseCode !== 'cc0' &&
      item.licenseCode !== 'open_access'
    ) {
      continue;
    }
    if (opts.license === 'cc0' && item.licenseCode !== 'cc0') {
      continue;
    }
    if (opts.license === 'cc_free' && item.rightsCategory !== 'reusable_open' && item.rightsCategory !== 'external_licensed') {
      continue;
    }
    if (
      opts.license === 'attribution_required' &&
      item.licenseCode !== 'cc_by' &&
      item.licenseCode !== 'cc_by_sa' &&
      item.licenseCode !== 'cc_by_nc'
    ) {
      continue;
    }
    if (opts.license === 'check_rights' && item.rightsCategory !== 'rights_unclear') {
      continue;
    }
    if (opts.license === 'unknown' && item.licenseCode !== 'unknown') {
      continue;
    }

    filtered.push(item);
  }

  filtered.sort((a, b) => {
    const aRank = a.rankScore ?? a.matchScore * 0.68 + a.qualityScore * 0.32;
    const bRank = b.rankScore ?? b.matchScore * 0.68 + b.qualityScore * 0.32;
    const aVerifiedBoost = a.identityStatus === 'verified' ? 18 : a.identityStatus === 'likely' ? 8 : 0;
    const bVerifiedBoost = b.identityStatus === 'verified' ? 18 : b.identityStatus === 'likely' ? 8 : 0;

    if (opts.sortBy === 'highest_resolution') {
      // Still keep verified identity ahead of uncertain matches!
      if (aVerifiedBoost !== bVerifiedBoost) return bVerifiedBoost - aVerifiedBoost;
      return Math.max(b.width || 0, b.height || 0) - Math.max(a.width || 0, a.height || 0);
    }
    if (opts.sortBy === 'highest_quality') {
      return bRank + bVerifiedBoost + b.qualityScore * 0.25 - (aRank + aVerifiedBoost + a.qualityScore * 0.25);
    }
    return bRank + bVerifiedBoost - (aRank + aVerifiedBoost);
  });

  return { filtered, dedupRemoved };
}

export async function runGlobalImageSearch(
  req: GlobalImageSearchRequest,
  env: GlobalMediaRuntimeEnv = {}
): Promise<GlobalImageSearchResponse> {
  const baseAnalysis = analyzeContentForVisualSearch({
    query: req.query,
    title: req.title,
    content: req.content,
    keywords: req.keywords,
    contentType: req.contentType || (req.mode === 'news' ? 'news' : 'article'),
  });

  const explicitQuery = String(req.overrideEntityName || req.query || req.title || '').trim();
  const resolvedEntity = await resolveSearchEntity({
    query: explicitQuery || baseAnalysis.primaryTopic,
    overrideEntityName: req.overrideEntityName,
    overrideQueries: req.overrideQueries,
    enableLiveWikidata: true,
  });

  const enQuery =
    resolvedEntity.searchQueriesEn[0] ||
    resolvedEntity.canonicalEn ||
    baseAnalysis.bilingualQueries?.en?.[0] ||
    explicitQuery ||
    'Baghdad Iraq heritage';
  const arQuery =
    resolvedEntity.searchQueriesAr[0] ||
    (isArabicText(resolvedEntity.canonicalAr) ? resolvedEntity.canonicalAr : '') ||
    (isArabicText(explicitQuery) ? explicitQuery : '');
  const frQuery = resolvedEntity.searchQueriesFr[0] || resolvedEntity.canonicalFr || undefined;

  const queriesForScore = Array.from(
    new Set([
      ...resolvedEntity.searchQueriesEn,
      ...resolvedEntity.searchQueriesAr,
      ...resolvedEntity.searchQueriesFr,
      ...(resolvedEntity.englishAliases || []).slice(0, 4),
      ...(resolvedEntity.arabicAliases || []).slice(0, 3),
    ])
  ).filter(Boolean);

  const analysis: ContentVisualAnalysis = {
    ...baseAnalysis,
    primaryTopic: resolvedEntity.canonicalAr || resolvedEntity.canonicalEn || baseAnalysis.primaryTopic,
    entities: Array.from(new Set([resolvedEntity.canonicalAr, resolvedEntity.canonicalEn, ...baseAnalysis.entities])).filter(Boolean),
    searchQueries: queriesForScore.slice(0, 8),
    bilingualQueries: {
      ar: resolvedEntity.searchQueriesAr.slice(0, 4),
      en: resolvedEntity.searchQueriesEn.slice(0, 4),
      fr: resolvedEntity.searchQueriesFr.slice(0, 3),
    },
    resolvedEntity,
  };

  const page = Math.max(1, Math.min(10, Number(req.page || 1)));
  const limit = Math.max(4, Math.min(60, Number(req.limit || 24)));
  const preferredWide = req.mode === 'cover' || req.mode === 'news' || req.orientation === 'wide_news';

  const catalog = getGlobalImageProviderCatalog(env);
  const excludedSet = new Set<GlobalImageProviderId>(req.excludeProviders || []);
  const selectedIds: Set<GlobalImageProviderId> =
    Array.isArray(req.providers) && req.providers.length > 0
      ? new Set(req.providers.filter((id) => !excludedSet.has(id)))
      : new Set(catalog.filter((p) => p.defaultEnabled && p.configured && !excludedSet.has(p.id)).map((p) => p.id));

  const warnings: string[] = [];
  const activeProviders = catalog.filter((p) => selectedIds.has(p.id) && p.configured);
  const nowIso = new Date().toISOString();

  const providerResults = await Promise.all(
    activeProviders.map((prov) =>
      runSingleProviderAdapter(prov, {
        enQuery,
        arQuery,
        frQuery,
        extraEnQueries: resolvedEntity.searchQueriesEn.slice(1, 3),
        commonsCategories: resolvedEntity.commonsCategories,
        wikiArTitle: resolvedEntity.wikiArTitle,
        wikiEnTitle: resolvedEntity.wikiEnTitle,
        wikiFrTitle: resolvedEntity.wikiFrTitle,
        isHistorical: resolvedEntity.isHistorical,
        queriesForScore,
        page,
        preferredWide,
        env,
      })
    )
  );

  const statsMap = new Map<
    GlobalImageProviderId,
    { count: number; latencyMs: number; httpStatus?: number; statusKind: MediaProviderStatusKind; error?: string }
  >();
  const rawAll: GlobalImageCandidate[] = [];
  for (const r of providerResults) {
    statsMap.set(r.id, {
      count: r.items.length,
      latencyMs: r.latencyMs,
      httpStatus: r.httpStatus,
      statusKind: r.statusKind,
      error: r.error,
    });
    if (r.error) {
      const label = catalog.find((p) => p.id === r.id)?.label || r.id;
      warnings.push(`${label}: ${r.error}`);
    }
    rawAll.push(...r.items);
  }

  // Strictly verify identity on EVERY candidate before filtering & ranking!
  const verifiedAll = rawAll.map((item) => verifyAndScoreCandidate(item, resolvedEntity));
  const acceptedRaw = verifiedAll.filter(
    (item) => item.identityStatus === 'verified' || item.identityStatus === 'likely'
  );
  const uncertainRaw = verifiedAll.filter((item) => item.identityStatus === 'uncertain');
  const excludedIrrelevantCount = verifiedAll.filter((item) => item.identityStatus === 'rejected').length;

  const excludeSet = new Set((req.excludeUrls || []).map((u) => String(u || '').trim()).filter(Boolean));
  const { filtered, dedupRemoved } = applyCandidateFilters(acceptedRaw, {
    orientation: req.orientation || 'all',
    style: req.style || 'all',
    imageType: req.imageType || 'all',
    license: req.license || 'all',
    sortBy: req.sortBy || 'relevance',
    minWidth: Number(req.minWidth || 0),
    excludeUrls: excludeSet,
  });

  const { filtered: lowConfidenceFiltered } = applyCandidateFilters(uncertainRaw, {
    orientation: req.orientation || 'all',
    style: req.style || 'all',
    imageType: req.imageType || 'all',
    license: req.license || 'all',
    sortBy: 'relevance',
    minWidth: Number(req.minWidth || 0),
    excludeUrls: excludeSet,
  });

  const pinterestStat = statsMap.get('pinterest');
  const pinterestRestricted = Boolean(
    pinterestStat && (pinterestStat.httpStatus === 401 || pinterestStat.httpStatus === 403)
  );
  const pinterestHandoff = buildPinterestSearchHandoff(
    analysis.primaryTopic,
    enQuery,
    arQuery || req.query || analysis.primaryTopic,
    Boolean((env.PINTEREST_ACCESS_TOKEN || '').trim()),
    pinterestRestricted
  );

  const finalProviders: GlobalImageProviderStatus[] = catalog.map((p) => {
    const stat = statsMap.get(p.id);
    if (p.id === 'pinterest') {
      return {
        ...p,
        count: stat?.count ?? 0,
        latencyMs: stat?.latencyMs,
        httpStatus: stat?.httpStatus,
        lastTestedAt: stat ? nowIso : p.lastTestedAt,
        statusKind: stat?.statusKind ?? p.statusKind ?? 'external_handoff',
        externalSearchUrl: pinterestHandoff.directSearchUrl,
        ...(stat?.error ? { error: stat.error } : {}),
      };
    }
    return {
      ...p,
      count: stat?.count ?? 0,
      latencyMs: stat?.latencyMs,
      httpStatus: stat?.httpStatus,
      lastTestedAt: stat ? nowIso : p.lastTestedAt,
      statusKind: stat ? stat.statusKind : p.configured ? undefined : 'key_required',
      ...(stat?.error ? { error: stat.error } : {}),
    };
  });

  // Return verified/likely results strictly first; only include uncertain if caller explicitly requested
  const returnedResults = req.includeLowConfidence
    ? [...filtered, ...lowConfidenceFiltered].slice(0, limit)
    : filtered.slice(0, limit);

  return {
    ok: returnedResults.length > 0 || lowConfidenceFiltered.length > 0 || warnings.length < activeProviders.length,
    analysis,
    resolvedEntity,
    queriesUsed: analysis.searchQueries,
    bilingualQueries: analysis.bilingualQueries,
    results: returnedResults,
    lowConfidenceResults: lowConfidenceFiltered.slice(0, 18),
    excludedIrrelevantCount,
    totalBeforeDedup: rawAll.length,
    dedupRemoved,
    hasMore: filtered.length > limit || rawAll.length >= 16,
    page,
    providers: finalProviders,
    pinterestHandoff,
    warnings,
  };
}

/**
 * Independent live diagnostic test for every provider in the catalog.
 * Reports actual HTTP status, latency, result count, and honest failure reasons.
 */
export async function testGlobalImageProviders(
  env: GlobalMediaRuntimeEnv = {},
  sampleQuery?: string
): Promise<GlobalImageProviderTestResponse> {
  const testedAt = new Date().toISOString();
  const sampleQueryEn = sampleQuery && /[A-Za-z]{3,}/.test(sampleQuery) ? sampleQuery.trim() : 'Baghdad Iraq';
  const sampleQueryAr = sampleQuery && isArabicText(sampleQuery) ? sampleQuery.trim() : 'بغداد العراق';
  const catalog = getGlobalImageProviderCatalog(env);

  const tested = await Promise.all(
    catalog.map(async (prov): Promise<GlobalImageProviderStatus> => {
      if (prov.id === 'pinterest') {
        const pinToken = (env.PINTEREST_ACCESS_TOKEN || '').trim();
        const handoff = buildPinterestSearchHandoff(
          sampleQueryAr,
          sampleQueryEn,
          sampleQueryAr,
          Boolean(pinToken)
        );
        if (!pinToken) {
          return {
            ...prov,
            count: 0,
            lastTestedAt: testedAt,
            statusKind: 'external_handoff',
            externalSearchUrl: handoff.directSearchUrl,
            error: undefined,
          };
        }
        const t0 = Date.now();
        let accountErr: string | undefined;
        let accountHttp: number | undefined;
        try {
          const acctRes = await fetch('https://api.pinterest.com/v5/user_account', {
            headers: { Authorization: `Bearer ${pinToken}`, Accept: 'application/json' },
          });
          accountHttp = acctRes.status;
          if (acctRes.status === 401 || acctRes.status === 403) {
            accountErr = 'رمز Pinterest غير صالح أو منتهي الصلاحية أو يفتقر لصلاحية القراءة (user_accounts:read / pins:read).';
          } else if (acctRes.status === 429) {
            accountErr = 'تم تجاوز حد الطلبات المؤقت لواجهة Pinterest API v5 (HTTP 429).';
          } else if (!acctRes.ok) {
            accountErr = `تعذّر التحقق من حساب Pinterest (HTTP ${acctRes.status}).`;
          }
        } catch {
          accountErr = 'تعذّر الاتصال بخادم Pinterest API v5 للتحقق من صلاحية الرمز.';
        }
        if (accountErr) {
          return {
            ...prov,
            count: 0,
            latencyMs: Date.now() - t0,
            httpStatus: accountHttp,
            lastTestedAt: testedAt,
            statusKind: accountHttp === 429 ? 'rate_limited' : 'key_required',
            externalSearchUrl: handoff.directSearchUrl,
            error: accountErr,
          };
        }
        const r = await runSingleProviderAdapter(prov, {
          enQuery: sampleQueryEn,
          arQuery: sampleQueryAr,
          queriesForScore: [sampleQueryEn, sampleQueryAr],
          page: 1,
          preferredWide: false,
          env,
        });
        return {
          ...prov,
          count: r.items.length,
          latencyMs: r.latencyMs,
          httpStatus: r.httpStatus,
          lastTestedAt: testedAt,
          statusKind: r.statusKind,
          externalSearchUrl: handoff.directSearchUrl,
          ...(r.error ? { error: r.error } : {}),
        };
      }

      if (!prov.configured) {
        return {
          ...prov,
          count: 0,
          lastTestedAt: testedAt,
          statusKind: 'key_required',
        };
      }

      const r = await runSingleProviderAdapter(prov, {
        enQuery: sampleQueryEn,
        arQuery: sampleQueryAr,
        queriesForScore: [sampleQueryEn, sampleQueryAr],
        page: 1,
        preferredWide: false,
        env,
      });

      return {
        ...prov,
        count: r.items.length,
        latencyMs: r.latencyMs,
        httpStatus: r.httpStatus,
        lastTestedAt: testedAt,
        statusKind: r.statusKind,
        ...(r.error ? { error: r.error } : {}),
      };
    })
  );

  const summary = {
    total: tested.length,
    connected: tested.filter((p) => p.statusKind === 'connected').length,
    keyRequired: tested.filter((p) => p.statusKind === 'key_required').length,
    externalHandoff: tested.filter((p) => p.statusKind === 'external_handoff').length,
    rateLimited: tested.filter((p) => p.statusKind === 'rate_limited').length,
    unreachable: tested.filter((p) => p.statusKind === 'unreachable').length,
  };

  return {
    ok: summary.connected > 0,
    testedAt,
    sampleQueryEn,
    sampleQueryAr,
    summary,
    providers: tested,
  };
}
