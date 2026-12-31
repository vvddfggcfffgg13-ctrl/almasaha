/**
 * Canonical, deduplicated registry of ALMASAHA's Poetry Encyclopedia & Research Sources.
 *
 * Includes:
 *   - All 36 user-specified Arabic poetry sites, libraries, and archives
 *     (duplicates merged while keeping original names & URLs in `alternateNames`/`originalUrls`).
 *   - Pending URL verification items (کنوز, قصيدة) kept honestly without inventing URLs.
 *   - Existing live open-API connectors (Wikisource AR/EN, Wikipedia AR/EN, Wikidata,
 *     PoetryDB, Open Library, Internet Archive, Google Books, Gutendex, LoC, Gallica).
 *
 * Security & Compliance:
 *   - Zero scraping circumvention (Cloudflare / paywalls / logins are marked honestly).
 *   - Source names/URLs are INTERNAL ONLY (never shown on public magazine pages).
 */

export type PoetrySourceGroup = 'poetry_sites' | 'libraries_archives' | 'open_apis';

export type PoetrySourceAccessMethod =
  | 'official_api'
  | 'rss_sitemap'
  | 'public_search'
  | 'catalog_only'
  | 'protected_no_api'
  | 'needs_url_verification';

export type PoetrySourceCapability = 'poets' | 'poems' | 'works' | 'portraits' | 'verification';

export interface PoetrySourceDefinition {
  id: string;
  name: string;
  alternateNames?: string[];
  group: PoetrySourceGroup;
  canonicalUrl: string | null;
  originalUrls?: string[];
  language: 'ar' | 'en' | 'multi';
  accessMethod: PoetrySourceAccessMethod;
  capabilities: PoetrySourceCapability[];
  /** True when backed by a live automated backend connector right now */
  hasLiveConnector: boolean;
  liveConnectorId?: string;
  defaultEnabled: boolean;
  defaultPriority: number;
  notes?: string;
  /** Optional public search URL template using `{q}` (used only as safe reference link or respectful probe) */
  searchUrlTemplate?: string;
}

export interface PoetrySourcePref {
  enabled: boolean;
  priority: number;
  /** Admin-supplied verified URL for sources that initially needed URL verification (e.g. كنوز / قصيدة) */
  verifiedUrl?: string;
}

export type PoetrySourcesPrefsMap = Record<string, PoetrySourcePref>;

export interface PoetrySourceHealthResult {
  id: string;
  status:
    | 'available'
    | 'public_reachable'
    | 'protected_cloudflare'
    | 'catalog_only'
    | 'needs_url_verification'
    | 'needs_key'
    | 'unreachable'
    | 'degraded';
  httpStatus?: number | null;
  latencyMs?: number;
  finalUrl?: string | null;
  checkedAt: string;
  note?: string;
  hasRss?: boolean;
  hasSitemap?: boolean;
}

export const POETRY_SOURCES_SITE_SETTINGS_KEY = 'poetry_sources_prefs_v1';

/**
 * Complete deduplicated registry.
 * Original user list mapping notes:
 *   - #5 (adab.com) + #30 (adab.com) -> merged into `adab`
 *   - #10 (diwan.tamimi.world) + #29 (diwan.tamimi.world) -> merged into `diwan_tamimi`
 *   - #13 (aldiwan.net) + #15 (aldiwan.net/aboutus) -> merged into `aldiwan`
 *   - #17 (diwanlibrary.com) + #31 (diwanlibrary.com) -> merged into `diwanlibrary`
 *   - #14 (folk.aldiwan.net) kept distinct as subdomain for Iraqi/vernacular poetry
 *   - #3 (كنوز) & #4 (موقع قصيدة) kept as `needs_url_verification` (no invented URLs)
 */
export const POETRY_SOURCES_REGISTRY: ReadonlyArray<PoetrySourceDefinition> = [
  /* ==================== Open APIs (Active Live Connectors) ==================== */
  {
    id: 'wikisource_ar',
    name: 'ويكي مصدر العربية (Arabic Wikisource)',
    group: 'open_apis',
    canonicalUrl: 'https://ar.wikisource.org/',
    language: 'ar',
    accessMethod: 'official_api',
    capabilities: ['poems', 'works', 'poets', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'wikisource_ar',
    defaultEnabled: true,
    defaultPriority: 1,
    notes: 'واجهة MediaWiki رسمية لنصوص شعرية عربية في الملكية العامة مع تحقق من بنية `<poem>` والمؤلف.',
  },
  {
    id: 'wikipedia_ar',
    name: 'ويكيبيديا العربية (Arabic Wikipedia)',
    group: 'open_apis',
    canonicalUrl: 'https://ar.wikipedia.org/',
    language: 'ar',
    accessMethod: 'official_api',
    capabilities: ['poets', 'portraits', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'wikipedia_ar',
    defaultEnabled: true,
    defaultPriority: 2,
    notes: 'تراجم الشعراء وتواريخ الميلاد والوفاة وروابط الصور المرخصة (CC BY-SA 4.0).',
  },
  {
    id: 'wikidata',
    name: 'ويكي بيانات (Wikidata SPARQL)',
    group: 'open_apis',
    canonicalUrl: 'https://www.wikidata.org/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['poets', 'works', 'portraits', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'wikidata',
    defaultEnabled: true,
    defaultPriority: 3,
    notes: 'مصدر مهيكل لمطابقة الهويات وتواريخ الميلاد/الوفاة والدواوين ومنع خلط الشعراء المتشابهين بالاسم.',
  },
  {
    id: 'wikipedia_en',
    name: 'ويكيبيديا الإنجليزية (English Wikipedia)',
    group: 'open_apis',
    canonicalUrl: 'https://en.wikipedia.org/',
    language: 'en',
    accessMethod: 'official_api',
    capabilities: ['poets', 'portraits', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'wikipedia_en',
    defaultEnabled: true,
    defaultPriority: 4,
    notes: 'مقارنة الأسماء الإنجليزية والتواريخ للشعراء العرب والعالميين.',
  },
  {
    id: 'wikisource_en',
    name: 'ويكي مصدر الإنجليزية (English Wikisource)',
    group: 'open_apis',
    canonicalUrl: 'https://en.wikisource.org/',
    language: 'en',
    accessMethod: 'official_api',
    capabilities: ['poems', 'works', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'wikisource_en',
    defaultEnabled: true,
    defaultPriority: 5,
    notes: 'قصائد عالمية موثّقة المؤلف وبنية `<poem>` ضمن الملكية العامة.',
  },
  {
    id: 'poetrydb',
    name: 'PoetryDB Open API',
    group: 'open_apis',
    canonicalUrl: 'https://poetrydb.org/',
    language: 'en',
    accessMethod: 'official_api',
    capabilities: ['poems', 'poets'],
    hasLiveConnector: true,
    liveConnectorId: 'poetrydb',
    defaultEnabled: true,
    defaultPriority: 6,
    notes: 'واجهة JSON مفتوحة للقصائد العالمية في الملكية العامة.',
  },
  {
    id: 'openlibrary',
    name: 'Open Library API',
    group: 'open_apis',
    canonicalUrl: 'https://openlibrary.org/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works', 'poets', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'openlibrary',
    defaultEnabled: true,
    defaultPriority: 7,
    notes: 'بيانات ببليوغرافية للدواوين والمؤلفات مع تحقق صارم من اسم المؤلف.',
  },
  {
    id: 'internet_archive',
    name: 'Internet Archive API',
    group: 'open_apis',
    canonicalUrl: 'https://archive.org/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'internet_archive',
    defaultEnabled: true,
    defaultPriority: 8,
    notes: 'مخصص للدواوين والكتب المطبوعة فقط (مستبعد من القصائد المفردة لمنع خلط ملفات PDF والدراسات).',
  },
  {
    id: 'google_books',
    name: 'Google Books API',
    group: 'open_apis',
    canonicalUrl: 'https://books.google.com/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'google_books',
    defaultEnabled: true,
    defaultPriority: 9,
    notes: 'بيانات وصفية للدواوين والمؤلفات مع مطابقة إلزامية لاسم المؤلف.',
  },
  {
    id: 'gutendex',
    name: 'Project Gutenberg (Gutendex)',
    group: 'open_apis',
    canonicalUrl: 'https://gutendex.com/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works'],
    hasLiveConnector: true,
    liveConnectorId: 'gutendex',
    defaultEnabled: true,
    defaultPriority: 10,
  },
  {
    id: 'loc',
    name: 'مكتبة الكونغرس (Library of Congress)',
    group: 'open_apis',
    canonicalUrl: 'https://www.loc.gov/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'loc',
    defaultEnabled: true,
    defaultPriority: 11,
  },
  {
    id: 'gallica',
    name: 'Gallica (BnF) SRU API',
    group: 'open_apis',
    canonicalUrl: 'https://gallica.bnf.fr/',
    language: 'multi',
    accessMethod: 'official_api',
    capabilities: ['works', 'verification'],
    hasLiveConnector: true,
    liveConnectorId: 'gallica',
    defaultEnabled: true,
    defaultPriority: 12,
  },

  /* ==================== Group 1: Arabic Poetry Sites (Deduplicated) ==================== */
  {
    id: 'poetsgate',
    name: 'بوابة الشعراء',
    group: 'poetry_sites',
    canonicalUrl: 'https://poetsgate.com/',
    originalUrls: ['https://poetsgate.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works', 'verification'],
    hasLiveConnector: true,
    defaultEnabled: true,
    defaultPriority: 20,
    searchUrlTemplate: 'https://poetsgate.com/search.php?q={q}',
    notes: 'يُفحص علنياً دون تجاوز أي حماية؛ تُستخرج الروابط المرجعية والبيانات الوصفية فقط عند السماح.',
  },
  {
    id: 'anfasse',
    name: 'أنفاس',
    group: 'poetry_sites',
    canonicalUrl: 'https://www.anfasse.org/',
    originalUrls: ['https://www.anfasse.org/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 21,
    notes: 'منصة ثقافية وأدبية — مرجع تحريري وقابل للفحص الحي.',
  },
  {
    id: 'konooz_pending',
    name: 'كنوز',
    group: 'poetry_sites',
    canonicalUrl: null,
    originalUrls: [],
    language: 'ar',
    accessMethod: 'needs_url_verification',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: false,
    defaultPriority: 99,
    notes: 'يحتاج إلى تحديد الرابط الرسمي والتحقق منه من لوحة المصادر قبل التفعيل (لم يُنشأ رابط وهمي).',
  },
  {
    id: 'qasida_pending',
    name: 'موقع قصيدة',
    group: 'poetry_sites',
    canonicalUrl: null,
    originalUrls: [],
    language: 'ar',
    accessMethod: 'needs_url_verification',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: false,
    defaultPriority: 99,
    notes: 'يحتاج إلى تحديد الرابط الرسمي والتحقق منه من لوحة المصادر قبل التفعيل (لم يُنشأ رابط وهمي).',
  },
  {
    id: 'adab',
    name: 'أدب',
    alternateNames: ['موقع أدب'],
    group: 'poetry_sites',
    canonicalUrl: 'https://www.adab.com/',
    originalUrls: ['https://www.adab.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works', 'verification'],
    hasLiveConnector: true,
    defaultEnabled: true,
    defaultPriority: 22,
    notes: 'موحّد مع المدخل المكرر #30 (موقع أدب). يُفحص علنياً دون تجاوز الحماية.',
  },
  {
    id: 'adabworld',
    name: 'عالم الأدب',
    group: 'poetry_sites',
    canonicalUrl: 'https://adabworld.com/',
    originalUrls: ['https://adabworld.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: true,
    defaultEnabled: true,
    defaultPriority: 23,
    searchUrlTemplate: 'https://adabworld.com/?s={q}',
  },
  {
    id: 'duaween',
    name: 'دواوين',
    group: 'poetry_sites',
    canonicalUrl: 'https://duaween.com/',
    originalUrls: ['https://duaween.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: true,
    defaultEnabled: true,
    defaultPriority: 24,
  },
  {
    id: 'matnabi',
    name: 'متنبي',
    group: 'poetry_sites',
    canonicalUrl: 'https://matnabi.com/',
    originalUrls: ['https://matnabi.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 25,
  },
  {
    id: 'diwanarab',
    name: 'ديوان العرب',
    group: 'poetry_sites',
    canonicalUrl: 'https://diwanarab.com/',
    originalUrls: ['https://diwanarab.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 26,
  },
  {
    id: 'diwan_tamimi',
    name: 'الديوان التميمي ومكتبته الشعرية',
    alternateNames: ['الديوان التميمي'],
    group: 'poetry_sites',
    canonicalUrl: 'https://diwan.tamimi.world/',
    originalUrls: ['https://diwan.tamimi.world/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 27,
    notes: 'موحّد مع المدخل المكرر #29 (الديوان التميمي ومكتبته الشعرية).',
  },
  {
    id: 'diwani_vercel',
    name: 'ديواني',
    group: 'poetry_sites',
    canonicalUrl: 'https://diwani.vercel.app/',
    originalUrls: ['https://diwani.vercel.app/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 28,
  },
  {
    id: 'mizanalarab',
    name: 'ميزان العرب',
    group: 'poetry_sites',
    canonicalUrl: 'https://mizanalarab.com/',
    originalUrls: ['https://mizanalarab.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 29,
  },
  {
    id: 'aldiwan',
    name: 'الديوان (aldiwan.net)',
    alternateNames: ['موقع الديوان'],
    group: 'poetry_sites',
    canonicalUrl: 'https://www.aldiwan.net/',
    originalUrls: ['https://www.aldiwan.net/', 'https://www.aldiwan.net/aboutus'],
    language: 'ar',
    accessMethod: 'protected_no_api',
    capabilities: ['poets', 'poems', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: false,
    defaultPriority: 50,
    notes: 'موحّد مع المدخل #15 (aboutus). محمي بنظام Cloudflare ولا يوفّر API عامة — لا نتجاوز الحماية.',
  },
  {
    id: 'aldiwan_folk',
    name: 'الديوان الشعبي (folk.aldiwan.net)',
    group: 'poetry_sites',
    canonicalUrl: 'https://folk.aldiwan.net/',
    originalUrls: ['https://folk.aldiwan.net/'],
    language: 'ar',
    accessMethod: 'protected_no_api',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: false,
    defaultPriority: 51,
    notes: 'نطاق فرعي للشعر الشعبي — يُفحص دون تجاوز حماية Cloudflare.',
  },
  {
    id: 'diwanolarab',
    name: 'ديوان العرب (diwanolarab.com)',
    alternateNames: ['موقع ديوان العرب الآخر'],
    group: 'poetry_sites',
    canonicalUrl: 'https://diwanolarab.com/',
    originalUrls: ['https://diwanolarab.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 30,
  },
  {
    id: 'diwanlibrary',
    name: 'المكتبة الشعرية',
    alternateNames: ['موقع المكتبة الشعرية'],
    group: 'poetry_sites',
    canonicalUrl: 'https://diwanlibrary.com/',
    originalUrls: ['https://diwanlibrary.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 31,
    notes: 'موحّد مع المدخل المكرر #31 (موقع المكتبة الشعرية).',
  },
  {
    id: 'poetspedia',
    name: 'موسوعة الشعراء (poetspedia.com)',
    group: 'poetry_sites',
    canonicalUrl: 'https://poetspedia.com/',
    originalUrls: ['https://poetspedia.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 32,
  },
  {
    id: 'dahar6',
    name: 'مكتبة دهار',
    group: 'poetry_sites',
    canonicalUrl: 'https://6dahar.com/',
    originalUrls: ['https://6dahar.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 33,
  },
  {
    id: 'arabehome',
    name: 'البيت العربي',
    group: 'poetry_sites',
    canonicalUrl: 'https://arabehome.com/',
    originalUrls: ['https://arabehome.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 34,
  },
  {
    id: 'iejaz',
    name: 'إيجاز',
    group: 'poetry_sites',
    canonicalUrl: 'https://iejaz.nl/',
    originalUrls: ['https://iejaz.nl/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 35,
  },
  {
    id: 'abudhabi_poetry_enc',
    name: 'الموسوعة الشعرية (أبوظبي للثقافة)',
    group: 'poetry_sites',
    canonicalUrl: 'https://abudhabiculture.ae/ar/cultural-resources/poetry-encyclopeadia',
    originalUrls: ['https://abudhabiculture.ae/ar/cultural-resources/poetry-encyclopeadia'],
    language: 'ar',
    accessMethod: 'catalog_only',
    capabilities: ['poets', 'poems', 'works', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 36,
    notes: 'مرجع ثقافي رسمي مهم للتحقق من الشعراء والقصائد (فحص يدوي / مرجع).',
  },
  {
    id: 'arabicpoetry_uk',
    name: 'قاعدة بيانات الشعر العربي (arabicpoetry.ac.uk)',
    group: 'poetry_sites',
    canonicalUrl: 'https://arabicpoetry.ac.uk/',
    originalUrls: ['https://arabicpoetry.ac.uk/'],
    language: 'multi',
    accessMethod: 'catalog_only',
    capabilities: ['poets', 'poems', 'works', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 37,
    notes: 'مشروع أكاديمي لتوثيق الشعر العربي الكلاسيكي ومعلومات البحور والقوافي.',
  },
  {
    id: 'sihralbayan',
    name: 'سحر البيان',
    group: 'poetry_sites',
    canonicalUrl: 'https://sihralbayan.com/',
    originalUrls: ['https://sihralbayan.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 38,
  },
  {
    id: 'qafiyah',
    name: 'القافية',
    group: 'poetry_sites',
    canonicalUrl: 'https://qafiyah.com/',
    originalUrls: ['https://qafiyah.com/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 39,
  },
  {
    id: 'alqaseed',
    name: 'القصيد',
    group: 'poetry_sites',
    canonicalUrl: 'https://alqaseed.net/',
    originalUrls: ['https://alqaseed.net/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 40,
  },
  {
    id: 'diwan_net',
    name: 'ديوان (diwan.net)',
    group: 'poetry_sites',
    canonicalUrl: 'https://diwan.net/',
    originalUrls: ['https://diwan.net/'],
    language: 'ar',
    accessMethod: 'public_search',
    capabilities: ['poets', 'poems', 'works'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 41,
  },
  {
    id: 'al_bab',
    name: 'Al-Bab',
    group: 'poetry_sites',
    canonicalUrl: 'https://www.al-bab.com/',
    originalUrls: ['https://www.al-bab.com/'],
    language: 'en',
    accessMethod: 'catalog_only',
    capabilities: ['poets', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 42,
    notes: 'دليل ثقافي مرجعي باللغة الإنجليزية للأدب والثقافة العربية.',
  },

  /* ==================== Group 2: Libraries, Archives & Documentation ==================== */
  {
    id: 'qnl',
    name: 'مكتبة قطر الوطنية (QNL)',
    group: 'libraries_archives',
    canonicalUrl: 'https://www.qnl.qa/',
    originalUrls: ['https://www.qnl.qa/'],
    language: 'multi',
    accessMethod: 'catalog_only',
    capabilities: ['works', 'poets', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 60,
    notes: 'فهرس ومخطوطات رقمية — مرجع توثيقي للطبعات والدواوين.',
  },
  {
    id: 'cornell_library',
    name: 'مكتبة جامعة كورنيل (Cornell University Library)',
    group: 'libraries_archives',
    canonicalUrl: 'https://www.library.cornell.edu/',
    originalUrls: ['https://www.library.cornell.edu/'],
    language: 'en',
    accessMethod: 'catalog_only',
    capabilities: ['works', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 61,
    notes: 'مرجع ببليوغرافي ومقتنيات جامعية عربية.',
  },
  {
    id: 'princeton_library',
    name: 'مكتبة جامعة برنستون (Princeton University Library)',
    group: 'libraries_archives',
    canonicalUrl: 'https://library.princeton.edu/',
    originalUrls: ['https://library.princeton.edu/'],
    language: 'en',
    accessMethod: 'catalog_only',
    capabilities: ['works', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 62,
    notes: 'مجموعات مخطوطات وكتب عربية نادرة — مرجع توثيقي.',
  },
  {
    id: 'aco_nyu',
    name: 'Arabic Collections Online (NYU)',
    group: 'libraries_archives',
    canonicalUrl: 'https://aco.dlib.nyu.edu/',
    originalUrls: ['https://aco.dlib.nyu.edu/'],
    language: 'multi',
    accessMethod: 'catalog_only',
    capabilities: ['works', 'poets', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 63,
    notes: 'أرشيف جامعي مفتوح للكتب العربية في الملكية العامة (مرجع توثيقي للدواوين).',
  },
  {
    id: 'alwaraq',
    name: 'منصة الوراق',
    group: 'libraries_archives',
    canonicalUrl: 'https://www.alwaraq.net/',
    originalUrls: ['https://www.alwaraq.net/'],
    language: 'ar',
    accessMethod: 'catalog_only',
    capabilities: ['works', 'poets', 'verification'],
    hasLiveConnector: false,
    defaultEnabled: true,
    defaultPriority: 64,
    notes: 'أرشيف تراثي عربي كلاسيكي للمصادر والدواوين القديمة.',
  },
];

export const POETRY_SOURCE_GROUP_LABELS: Record<PoetrySourceGroup, string> = {
  open_apis: 'واجهات برمجية مفتوحة (متصلة مباشرة)',
  poetry_sites: 'مواقع الشعر والدواوين العربية',
  libraries_archives: 'المكتبات والأرشيفات ومصادر التوثيق',
};

export function getEffectiveSourceUrl(
  def: PoetrySourceDefinition,
  prefs?: PoetrySourcesPrefsMap
): string | null {
  const override = prefs?.[def.id]?.verifiedUrl?.trim();
  if (override && /^https?:\/\//i.test(override)) return override;
  return def.canonicalUrl;
}

export function isPoetrySourceEnabled(
  sourceId: string,
  prefs?: PoetrySourcesPrefsMap
): boolean {
  const pref = prefs?.[sourceId];
  if (pref && typeof pref.enabled === 'boolean') return pref.enabled;
  const def = POETRY_SOURCES_REGISTRY.find((s) => s.id === sourceId);
  return def ? def.defaultEnabled : true;
}

export function getPoetrySourceById(sourceId: string): PoetrySourceDefinition | undefined {
  return POETRY_SOURCES_REGISTRY.find((s) => s.id === sourceId);
}

/**
 * Normalizes a requested or stored URL to detect duplicate domains accurately.
 */
export function normalizeSourceDomain(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    return u.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export function getPoetrySourcesSummary(): {
  totalUnique: number;
  mergedDuplicatesCount: number;
  openApis: number;
  poetrySites: number;
  librariesArchives: number;
  pendingVerification: number;
  protectedNoApi: number;
} {
  let mergedDuplicatesCount = 0;
  for (const s of POETRY_SOURCES_REGISTRY) {
    if (s.originalUrls && s.originalUrls.length > 1) mergedDuplicatesCount += s.originalUrls.length - 1;
    if (s.alternateNames && s.alternateNames.length > 0 && (!s.originalUrls || s.originalUrls.length <= 1)) {
      mergedDuplicatesCount += s.alternateNames.length;
    }
  }
  return {
    totalUnique: POETRY_SOURCES_REGISTRY.length,
    mergedDuplicatesCount,
    openApis: POETRY_SOURCES_REGISTRY.filter((s) => s.group === 'open_apis').length,
    poetrySites: POETRY_SOURCES_REGISTRY.filter((s) => s.group === 'poetry_sites').length,
    librariesArchives: POETRY_SOURCES_REGISTRY.filter((s) => s.group === 'libraries_archives').length,
    pendingVerification: POETRY_SOURCES_REGISTRY.filter((s) => s.accessMethod === 'needs_url_verification').length,
    protectedNoApi: POETRY_SOURCES_REGISTRY.filter((s) => s.accessMethod === 'protected_no_api').length,
  };
}
