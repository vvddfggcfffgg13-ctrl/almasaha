/**
 * Shared domain types, geographic catalogs (Arab countries, World, 18 Iraqi governorates),
 * 14 news categories, default verified RSS sources, and strict coverage evaluator
 * for ALMASAHA NEWS | أخبار المساحة.
 *
 * Completely independent from magazine articles, poetry, podcasts, Smart Editor, and Ask Almasaha.
 */

export type NewsGeoScope = 'iraq' | 'arab' | 'global';

export type NewsCategoryId =
  | 'politics'
  | 'economy'
  | 'culture'
  | 'literature'
  | 'art'
  | 'sports'
  | 'technology'
  | 'science'
  | 'health'
  | 'education'
  | 'society'
  | 'environment'
  | 'security'
  | 'lifestyle';

export interface NewsCategoryDefinition {
  id: NewsCategoryId;
  labelAr: string;
  sensitive: boolean;
  keywords: string[];
}

export const NEWS_CATEGORIES: readonly NewsCategoryDefinition[] = [
  { id: 'politics', labelAr: 'السياسة', sensitive: true, keywords: ['سياسة', 'حكومة', 'برلمان', 'وزير', 'رئيس', 'انتخابات', 'دبلوماسية', 'قمة', 'مجلس النواب', 'مجلس الوزراء'] },
  { id: 'economy', labelAr: 'الاقتصاد', sensitive: false, keywords: ['اقتصاد', 'نفط', 'بنك', 'دينار', 'دولار', 'أسواق', 'استثمار', 'تجارة', 'ميزانية', 'طاقة', 'بورصة', 'مالية'] },
  { id: 'culture', labelAr: 'الثقافة', sensitive: false, keywords: ['ثقافة', 'مهرجان', 'معرض', 'متحف', 'تراث', 'آثار', 'تاريخ', 'ندوة', 'فكر'] },
  { id: 'literature', labelAr: 'الأدب', sensitive: false, keywords: ['أدب', 'رواية', 'كتاب', 'شعر', 'شاعر', 'قصة', 'مؤلف', 'جائزة أدبية', 'معرض الكتاب', 'ديوان'] },
  { id: 'art', labelAr: 'الفن', sensitive: false, keywords: ['فن', 'سينما', 'مسرح', 'موسيقى', 'فيلم', 'تشكيل', 'لوحة', 'معرض فني', 'أوركسترا', 'دراما'] },
  { id: 'sports', labelAr: 'الرياضة', sensitive: false, keywords: ['رياضة', 'كرة القدم', 'منتخب', 'دوري', 'مباراة', 'بطولة', 'نادي', 'هدف', 'أولمبياد', 'أسود الرافدين'] },
  { id: 'technology', labelAr: 'التكنولوجيا', sensitive: false, keywords: ['تكنولوجيا', 'تقنية', 'ذكاء اصطناعي', 'هاتف', 'برمجة', 'إنترنت', 'تطبيق', 'أمن سيبراني', 'فضاء رقمي', 'ابتكار'] },
  { id: 'science', labelAr: 'العلوم', sensitive: false, keywords: ['علوم', 'علم', 'بحث علمي', 'فضاء', 'ناسا', 'اكتشاف', 'مختبر', 'دراسة', 'فلك', 'فيزياء'] },
  { id: 'health', labelAr: 'الصحة', sensitive: false, keywords: ['صحة', 'طب', 'مستشفى', 'علاج', 'لقاح', 'دواء', 'وباء', 'مرض', 'وزارة الصحة'] },
  { id: 'education', labelAr: 'التعليم', sensitive: false, keywords: ['تعليم', 'جامعة', 'مدرسة', 'طلاب', 'وزارة التربية', 'وزارة التعليم', 'امتحانات', 'منحة', 'أكاديمي'] },
  { id: 'society', labelAr: 'المجتمع', sensitive: false, keywords: ['مجتمع', 'مواطنين', 'خدمات', 'إسكان', 'شباب', 'مرأة', 'طفل', 'مبادرة', 'عمل', 'رواتب'] },
  { id: 'environment', labelAr: 'البيئة', sensitive: false, keywords: ['بيئة', 'مناخ', 'طقس', 'أمطار', 'جفاف', 'مياه', 'تلوث', 'تشجير', 'زراعة', 'طاقة متجددة'] },
  { id: 'security', labelAr: 'الأمن', sensitive: true, keywords: ['أمن', 'شرطة', 'جيش', 'انفجار', 'اعتقال', 'إرهاب', 'عملية أمنية', 'قوات', 'دفاع', 'حادث أمني', 'صواريخ', 'غارة', 'حرب', 'قصف'] },
  { id: 'lifestyle', labelAr: 'المنوعات', sensitive: false, keywords: ['منوعات', 'سفر', 'سياحة', 'طبخ', 'أسلوب حياة', 'تصميم', 'موضة', 'غرائب'] },
];

export const SENSITIVE_CATEGORIES_DEFAULT: NewsCategoryId[] = ['politics', 'security'];

export interface CountryDefinition {
  code: string;
  nameAr: string;
  region: 'iraq' | 'arab' | 'global';
  keywords: string[];
}

export const NEWS_COUNTRIES: readonly CountryDefinition[] = [
  // Iraq
  { code: 'IQ', nameAr: 'العراق', region: 'iraq', keywords: ['العراق', 'عراقي', 'بغداد', 'البصرة', 'الموصل', 'نينوى', 'أربيل', 'كردستان', 'النجف', 'كربلاء', 'ديالى', 'الأنبار', 'ذي قار', 'كركوك'] },
  // Arab countries
  { code: 'JO', nameAr: 'الأردن', region: 'arab', keywords: ['الأردن', 'أردني', 'عمّان', 'عمان'] },
  { code: 'SA', nameAr: 'السعودية', region: 'arab', keywords: ['السعودية', 'سعودي', 'الرياض', 'جدة', 'مكة', 'المدينة المنورة'] },
  { code: 'AE', nameAr: 'الإمارات', region: 'arab', keywords: ['الإمارات', 'إماراتي', 'أبوظبي', 'دبي', 'الشارقة'] },
  { code: 'KW', nameAr: 'الكويت', region: 'arab', keywords: ['الكويت', 'كويتي'] },
  { code: 'QA', nameAr: 'قطر', region: 'arab', keywords: ['قطر', 'قطري', 'الدوحة'] },
  { code: 'BH', nameAr: 'البحرين', region: 'arab', keywords: ['البحرين', 'بحريني', 'المنامة'] },
  { code: 'OM', nameAr: 'عُمان', region: 'arab', keywords: ['سلطنة عمان', 'عُمان', 'عماني', 'مسقط'] },
  { code: 'SY', nameAr: 'سوريا', region: 'arab', keywords: ['سوريا', 'سوري', 'دمشق', 'حلب', 'حمص', 'اللاذقية'] },
  { code: 'LB', nameAr: 'لبنان', region: 'arab', keywords: ['لبنان', 'لبناني', 'بيروت', 'طرابلس'] },
  { code: 'PS', nameAr: 'فلسطين', region: 'arab', keywords: ['فلسطين', 'فلسطيني', 'القدس', 'غزة', 'الضفة', 'رام الله'] },
  { code: 'EG', nameAr: 'مصر', region: 'arab', keywords: ['مصر', 'مصري', 'القاهرة', 'الإسكندرية', 'أسوان'] },
  { code: 'YE', nameAr: 'اليمن', region: 'arab', keywords: ['اليمن', 'يمني', 'صنعاء', 'عدن'] },
  { code: 'LY', nameAr: 'ليبيا', region: 'arab', keywords: ['ليبيا', 'ليبي', 'طرابلس الليبية', 'بنغازي'] },
  { code: 'TN', nameAr: 'تونس', region: 'arab', keywords: ['تونس', 'تونسي'] },
  { code: 'DZ', nameAr: 'الجزائر', region: 'arab', keywords: ['الجزائر', 'جزائري'] },
  { code: 'MA', nameAr: 'المغرب', region: 'arab', keywords: ['المغرب', 'مغربي', 'الرباط', 'الدار البيضاء'] },
  { code: 'SD', nameAr: 'السودان', region: 'arab', keywords: ['السودان', 'سوداني', 'الخرطوم'] },
  { code: 'MR', nameAr: 'موريتانيا', region: 'arab', keywords: ['موريتانيا', 'نواكشوط'] },
  { code: 'SO', nameAr: 'الصومال', region: 'arab', keywords: ['الصومال', 'مقديشو'] },
  { code: 'DJ', nameAr: 'جيبوتي', region: 'arab', keywords: ['جيبوتي'] },
  { code: 'KM', nameAr: 'جزر القمر', region: 'arab', keywords: ['جزر القمر'] },
  // Global countries
  { code: 'US', nameAr: 'الولايات المتحدة', region: 'global', keywords: ['أمريكا', 'الولايات المتحدة', 'واشنطن', 'نيويورك', 'البيت الأبيض'] },
  { code: 'GB', nameAr: 'المملكة المتحدة', region: 'global', keywords: ['بريطانيا', 'المملكة المتحدة', 'لندن'] },
  { code: 'FR', nameAr: 'فرنسا', region: 'global', keywords: ['فرنسا', 'باريس'] },
  { code: 'DE', nameAr: 'ألمانيا', region: 'global', keywords: ['ألمانيا', 'برلين'] },
  { code: 'IT', nameAr: 'إيطاليا', region: 'global', keywords: ['إيطاليا', 'روما'] },
  { code: 'ES', nameAr: 'إسبانيا', region: 'global', keywords: ['إسبانيا', 'مدريد'] },
  { code: 'RU', nameAr: 'روسيا', region: 'global', keywords: ['روسيا', 'موسكو', 'الكرملين'] },
  { code: 'UA', nameAr: 'أوكرانيا', region: 'global', keywords: ['أوكرانيا', 'كييف'] },
  { code: 'TR', nameAr: 'تركيا', region: 'global', keywords: ['تركيا', 'أنقرة', 'إسطنبول'] },
  { code: 'IR', nameAr: 'إيران', region: 'global', keywords: ['إيران', 'طهران'] },
  { code: 'CN', nameAr: 'الصين', region: 'global', keywords: ['الصين', 'بكين'] },
  { code: 'JP', nameAr: 'اليابان', region: 'global', keywords: ['اليابان', 'طوكيو'] },
  { code: 'IN', nameAr: 'الهند', region: 'global', keywords: ['الهند', 'نيودلهي'] },
  { code: 'BR', nameAr: 'البرازيل', region: 'global', keywords: ['البرازيل'] },
  { code: 'CA', nameAr: 'كندا', region: 'global', keywords: ['كندا', 'أوتاوا'] },
  { code: 'AU', nameAr: 'أستراليا', region: 'global', keywords: ['أستراليا', 'كانبرا'] },
  { code: 'UN', nameAr: 'دولي / أممي', region: 'global', keywords: ['الأمم المتحدة', 'مجلس الأمن', 'اليونسكو', 'منظمة الصحة العالمية', 'الاتحاد الأوروبي'] },
];

export interface IraqGovernorateDefinition {
  id: string;
  nameAr: string;
  keywords: string[];
}

export const IRAQ_GOVERNORATES: readonly IraqGovernorateDefinition[] = [
  { id: 'baghdad', nameAr: 'بغداد', keywords: ['بغداد', 'الكرخ', 'الرصافة', 'الأعظمية', 'الكاظمية', 'المنصور', 'مدينة الصدر'] },
  { id: 'basra', nameAr: 'البصرة', keywords: ['البصرة', 'الزبير', 'أم قصر', 'الفاو', 'شط العرب'] },
  { id: 'nineveh', nameAr: 'نينوى', keywords: ['نينوى', 'الموصل', 'تلعفر', 'سنجار', 'الحمدانية'] },
  { id: 'anbar', nameAr: 'الأنبار', keywords: ['الأنبار', 'الرمادي', 'الفلوجة', 'القائم', 'هيت', 'حديثة'] },
  { id: 'diyala', nameAr: 'ديالى', keywords: ['ديالى', 'بعقوبة', 'خانقين', 'المقدادية', 'بلدروز', 'الخالص'] },
  { id: 'karbala', nameAr: 'كربلاء', keywords: ['كربلاء', 'الحسينية', 'الهندية'] },
  { id: 'najaf', nameAr: 'النجف', keywords: ['النجف', 'الكوفة', 'المناذرة'] },
  { id: 'saladin', nameAr: 'صلاح الدين', keywords: ['صلاح الدين', 'تكريت', 'سامراء', 'بلد', 'بيجي', 'طوزخورماتو'] },
  { id: 'kirkuk', nameAr: 'كركوك', keywords: ['كركوك', 'الحويجة', 'داقوق'] },
  { id: 'wasit', nameAr: 'واسط', keywords: ['واسط', 'الكوت', 'الحي', 'الصويرة'] },
  { id: 'maysan', nameAr: 'ميسان', keywords: ['ميسان', 'العمارة', 'الميمونة', 'قلعة صالح'] },
  { id: 'dhiqar', nameAr: 'ذي قار', keywords: ['ذي قار', 'الناصرية', 'الشطرة', 'سوق الشيوخ', 'الرفاعي'] },
  { id: 'muthanna', nameAr: 'المثنى', keywords: ['المثنى', 'السماوة', 'الرميثة'] },
  { id: 'qadisiyah', nameAr: 'القادسية', keywords: ['القادسية', 'الديوانية', 'الشامية', 'عفك'] },
  { id: 'babil', nameAr: 'بابل', keywords: ['بابل', 'الحلة', 'المسيب', 'المحاويل'] },
  { id: 'erbil', nameAr: 'أربيل', keywords: ['أربيل', 'اربيل', 'هولير'] },
  { id: 'sulaymaniyah', nameAr: 'السليمانية', keywords: ['السليمانية', 'حلبجة', 'كلار'] },
  { id: 'duhok', nameAr: 'دهوك', keywords: ['دهوك', 'زاخو', 'العمادية'] },
];

export const NEWS_SCOPE_PRESETS: Array<{
  id: string;
  label: string;
  scopes: NewsGeoScope[];
}> = [
  { id: 'iraq_only', label: 'العراق فقط', scopes: ['iraq'] },
  { id: 'arab_only', label: 'الدول العربية فقط', scopes: ['arab'] },
  { id: 'global_only', label: 'الأخبار العالمية فقط', scopes: ['global'] },
  { id: 'iraq_arab', label: 'العراق والدول العربية', scopes: ['iraq', 'arab'] },
  { id: 'iraq_global', label: 'العراق والعالم', scopes: ['iraq', 'global'] },
  { id: 'arab_global', label: 'الدول العربية والعالم', scopes: ['arab', 'global'] },
  { id: 'all', label: 'جميع الأخبار', scopes: ['iraq', 'arab', 'global'] },
];

export interface NewsRssSource {
  id: string;
  name: string;
  url: string;
  countryCode: string; // 'IQ' | 'QA' | 'GB' | 'GLOBAL' etc.
  region: NewsGeoScope;
  categories: NewsCategoryId[];
  enabled: boolean;
  excluded: boolean;
  lastFetchedAt: string | null;
  lastStatus: 'untested' | 'ok' | 'error';
  lastError: string | null;
  lastItemCount: number;
  lastLatencyMs: number | null;
}

export interface NewsCoverageConfig {
  scopes: NewsGeoScope[];
  allowedCountries: string[]; // empty = all in selected scopes
  excludedCountries: string[];
  iraqAllGovernorates: boolean;
  allowedGovernorates: string[];
  excludedGovernorates: string[];
  enabledCategories: NewsCategoryId[];
  sensitiveCategories: NewsCategoryId[];
  uncertainLocationPolicy: 'review' | 'reject';
}

export interface NewsAutoPublishConfig {
  enabled: boolean;
  intervalMinutes: number;
  maxItemsPerRun: number;
  autoPublishNormal: boolean;
  requireReviewForSensitive: boolean;
  retryOnAiFailure: boolean;
}

export interface NewsAiPublicSettings {
  enabled: boolean;
  model: string;
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string | null;
}

export interface NewsConfig {
  version: 1;
  engineEnabled: boolean;
  coverage: NewsCoverageConfig;
  autoPublish: NewsAutoPublishConfig;
  sources: NewsRssSource[];
  ai: NewsAiPublicSettings;
  lastRunAt: string | null;
  lastRunSummary: string | null;
  updatedAt: string;
}

export type NewsItemStatus = 'published' | 'review' | 'pending_ai' | 'rejected' | 'archived';

export interface NewsItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: NewsCategoryId;
  countryCode: string | null;
  countryNameAr: string;
  region: NewsGeoScope | 'unknown';
  governorateId: string | null;
  governorateNameAr: string | null;
  keywords: string[];
  sourceName: string;
  sourceUrl: string;
  sourceGuidHash: string;
  sourceId: string;
  originalTitle: string;
  imageUrl: string | null;
  status: NewsItemStatus;
  reviewReason: string | null;
  isSensitive: boolean;
  aiProcessed: boolean;
  aiModel: string | null;
  aiAttempts: number;
  lastError: string | null;
  publishedAt: string;
  fetchedAt: string;
  updatedAt: string;
}

export interface NewsLogEntry {
  id: string;
  at: string;
  level: 'info' | 'warning' | 'error';
  stage: 'rss' | 'filter' | 'dedup' | 'ai' | 'publish' | 'config' | 'cron';
  message: string;
  sourceName?: string;
}

export interface NewsAiConfigResponse {
  hasKey: boolean;
  maskedKey: string | null;
  enabled: boolean;
  model: string;
  availableModels: Array<{ id: string; label: string; note: string; recommended?: boolean }>;
  storageBackend: 'cloudflare_kv' | 'supabase_vault' | 'server_memory';
  encryptionReady: boolean;
  encryptionSecretConfigured: boolean;
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string | null;
  warnings: string[];
}

export interface NewsAdminOverview {
  config: NewsConfig;
  stats: {
    published: number;
    review: number;
    pendingAi: number;
    rejected: number;
    archived: number;
    totalSources: number;
    activeSources: number;
    okSources: number;
    errorSources: number;
  };
  publishedItems: NewsItem[];
  queueItems: NewsItem[];
  logs: NewsLogEntry[];
  errorLogs: NewsLogEntry[];
}

export const NEWS_GEMINI_MODELS = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (موصى به للأخبار)',
    note: 'سريع ودقيق في إعادة الصياغة العربية والتحليل والتصنيف الجغرافي.',
    recommended: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    note: 'خفيف وسريع جداً ومناسب للتشغيل المستمر بتكلفة أقل.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    note: 'متوازن للتحليل الصحفي العميق واكتشاف التشابه.',
  },
];

/**
 * Verified public Arabic RSS sources covering Iraq, Arab world, and Global news.
 * Only Iraq sources are enabled by default to respect focused initial coverage;
 * Founder can enable/add/remove any source anytime inside Newsroom Admin.
 */
export const DEFAULT_RSS_SOURCES: NewsRssSource[] = [
  {
    id: 'rss-ina',
    name: 'وكالة الأنباء العراقية (واع)',
    url: 'https://www.ina.iq/rss.xml',
    countryCode: 'IQ',
    region: 'iraq',
    categories: ['politics', 'economy', 'culture', 'society', 'sports', 'education'],
    enabled: true,
    excluded: false,
    lastFetchedAt: null,
    lastStatus: 'untested',
    lastError: null,
    lastItemCount: 0,
    lastLatencyMs: null,
  },
  {
    id: 'rss-shafaq',
    name: 'شفق نيوز - العراق',
    url: 'https://shafaq.com/ar/rss',
    countryCode: 'IQ',
    region: 'iraq',
    categories: ['politics', 'economy', 'society', 'culture', 'security', 'sports'],
    enabled: true,
    excluded: false,
    lastFetchedAt: null,
    lastStatus: 'untested',
    lastError: null,
    lastItemCount: 0,
    lastLatencyMs: null,
  },
  {
    id: 'rss-bbc-ar',
    name: 'بي بي سي عربي',
    url: 'https://feeds.bbci.co.uk/arabic/rss.xml',
    countryCode: 'GLOBAL',
    region: 'global',
    categories: ['politics', 'economy', 'culture', 'science', 'technology', 'health', 'society'],
    enabled: true,
    excluded: false,
    lastFetchedAt: null,
    lastStatus: 'untested',
    lastError: null,
    lastItemCount: 0,
    lastLatencyMs: null,
  },
  {
    id: 'rss-aj-ar',
    name: 'الجزيرة نت',
    url: 'https://www.aljazeera.net/aljazeerarss/a7c186be-1baa-4bd4-9d80-a84db769f779/73d0e1b4-532f-45ef-b135-bfdff8b8cab9',
    countryCode: 'QA',
    region: 'arab',
    categories: ['politics', 'economy', 'culture', 'science', 'technology', 'sports', 'society'],
    enabled: true,
    excluded: false,
    lastFetchedAt: null,
    lastStatus: 'untested',
    lastError: null,
    lastItemCount: 0,
    lastLatencyMs: null,
  },
  {
    id: 'rss-dw-ar',
    name: 'DW عربية',
    url: 'https://rss.dw.com/xml/rss-ar-all',
    countryCode: 'DE',
    region: 'global',
    categories: ['politics', 'economy', 'culture', 'science', 'technology', 'environment', 'society'],
    enabled: false,
    excluded: false,
    lastFetchedAt: null,
    lastStatus: 'untested',
    lastError: null,
    lastItemCount: 0,
    lastLatencyMs: null,
  },
];

export function createDefaultNewsConfig(): NewsConfig {
  return {
    version: 1,
    engineEnabled: true,
    coverage: {
      scopes: ['iraq', 'arab'],
      allowedCountries: [],
      excludedCountries: [],
      iraqAllGovernorates: true,
      allowedGovernorates: [],
      excludedGovernorates: [],
      enabledCategories: NEWS_CATEGORIES.map((c) => c.id),
      sensitiveCategories: [...SENSITIVE_CATEGORIES_DEFAULT],
      uncertainLocationPolicy: 'review',
    },
    autoPublish: {
      enabled: false,
      intervalMinutes: 12,
      maxItemsPerRun: 10,
      autoPublishNormal: true,
      requireReviewForSensitive: true,
      retryOnAiFailure: true,
    },
    sources: DEFAULT_RSS_SOURCES.map((s) => ({ ...s, categories: [...s.categories] })),
    ai: {
      enabled: true,
      model: 'gemini-helium',
      lastTestedAt: null,
      lastTestStatus: 'untested',
      lastTestError: null,
    },
    lastRunAt: null,
    lastRunSummary: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export function normalizeNewsConfig(raw: unknown): NewsConfig {
  const def = createDefaultNewsConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return def;
  const obj = raw as Partial<NewsConfig>;
  const validCats = new Set<string>(NEWS_CATEGORIES.map((c) => c.id));
  const validScopes = new Set<string>(['iraq', 'arab', 'global']);

  const cov = obj.coverage ?? def.coverage;
  const scopes = Array.isArray(cov.scopes)
    ? (Array.from(new Set(cov.scopes.filter((s) => validScopes.has(s)))) as NewsGeoScope[])
    : def.coverage.scopes;
  const enabledCategories = Array.isArray(cov.enabledCategories)
    ? (Array.from(new Set(cov.enabledCategories.filter((c) => validCats.has(c)))) as NewsCategoryId[])
    : def.coverage.enabledCategories;
  const sensitiveCategories = Array.isArray(cov.sensitiveCategories)
    ? (Array.from(new Set(cov.sensitiveCategories.filter((c) => validCats.has(c)))) as NewsCategoryId[])
    : def.coverage.sensitiveCategories;

  const auto = obj.autoPublish ?? def.autoPublish;
  const ai = obj.ai ?? def.ai;

  const sources: NewsRssSource[] = Array.isArray(obj.sources)
    ? obj.sources
        .filter((s): s is NewsRssSource => Boolean(s && typeof s.url === 'string' && typeof s.name === 'string'))
        .map((s) => ({
          id: String(s.id || `rss-${Math.random().toString(36).slice(2, 8)}`),
          name: s.name.trim().slice(0, 120),
          url: s.url.trim().slice(0, 500),
          countryCode: String(s.countryCode || 'GLOBAL').toUpperCase(),
          region: validScopes.has(s.region) ? s.region : 'global',
          categories: Array.isArray(s.categories)
            ? (s.categories.filter((c) => validCats.has(c)) as NewsCategoryId[])
            : ['culture', 'society'],
          enabled: s.enabled !== false,
          excluded: s.excluded === true,
          lastFetchedAt: typeof s.lastFetchedAt === 'string' ? s.lastFetchedAt : null,
          lastStatus: s.lastStatus === 'ok' || s.lastStatus === 'error' ? s.lastStatus : 'untested',
          lastError: typeof s.lastError === 'string' ? s.lastError : null,
          lastItemCount: typeof s.lastItemCount === 'number' ? s.lastItemCount : 0,
          lastLatencyMs: typeof s.lastLatencyMs === 'number' ? s.lastLatencyMs : null,
        }))
    : def.sources;

  return {
    version: 1,
    engineEnabled: typeof obj.engineEnabled === 'boolean' ? obj.engineEnabled : true,
    coverage: {
      scopes,
      allowedCountries: Array.isArray(cov.allowedCountries)
        ? Array.from(new Set(cov.allowedCountries.map((c) => String(c).toUpperCase())))
        : [],
      excludedCountries: Array.isArray(cov.excludedCountries)
        ? Array.from(new Set(cov.excludedCountries.map((c) => String(c).toUpperCase())))
        : [],
      iraqAllGovernorates: typeof cov.iraqAllGovernorates === 'boolean' ? cov.iraqAllGovernorates : true,
      allowedGovernorates: Array.isArray(cov.allowedGovernorates)
        ? Array.from(new Set(cov.allowedGovernorates.map((g) => String(g))))
        : [],
      excludedGovernorates: Array.isArray(cov.excludedGovernorates)
        ? Array.from(new Set(cov.excludedGovernorates.map((g) => String(g))))
        : [],
      enabledCategories,
      sensitiveCategories,
      uncertainLocationPolicy: cov.uncertainLocationPolicy === 'reject' ? 'reject' : 'review',
    },
    autoPublish: {
      enabled: typeof auto.enabled === 'boolean' ? auto.enabled : false,
      intervalMinutes:
        typeof auto.intervalMinutes === 'number' && auto.intervalMinutes >= 5 && auto.intervalMinutes <= 180
          ? Math.round(auto.intervalMinutes)
          : 12,
      maxItemsPerRun:
        typeof auto.maxItemsPerRun === 'number' && auto.maxItemsPerRun >= 1 && auto.maxItemsPerRun <= 30
          ? Math.round(auto.maxItemsPerRun)
          : 10,
      autoPublishNormal: typeof auto.autoPublishNormal === 'boolean' ? auto.autoPublishNormal : true,
      requireReviewForSensitive:
        typeof auto.requireReviewForSensitive === 'boolean' ? auto.requireReviewForSensitive : true,
      retryOnAiFailure: typeof auto.retryOnAiFailure === 'boolean' ? auto.retryOnAiFailure : true,
    },
    sources,
    ai: {
      enabled: typeof ai.enabled === 'boolean' ? ai.enabled : true,
      model: typeof ai.model === 'string' && ai.model.trim() ? ai.model.trim() : 'gemini-helium',
      lastTestedAt: typeof ai.lastTestedAt === 'string' ? ai.lastTestedAt : null,
      lastTestStatus: ai.lastTestStatus === 'ok' || ai.lastTestStatus === 'error' ? ai.lastTestStatus : 'untested',
      lastTestError: typeof ai.lastTestError === 'string' ? ai.lastTestError : null,
    },
    lastRunAt: typeof obj.lastRunAt === 'string' ? obj.lastRunAt : null,
    lastRunSummary: typeof obj.lastRunSummary === 'string' ? obj.lastRunSummary : null,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : def.updatedAt,
  };
}

export function getNewsCategoryLabel(id: string): string {
  return NEWS_CATEGORIES.find((c) => c.id === id)?.labelAr ?? id;
}

export function getCountryNameAr(code: string | null | undefined): string {
  if (!code) return 'غير محدد';
  const upper = code.toUpperCase();
  if (upper === 'GLOBAL') return 'دولي / عالمي';
  return NEWS_COUNTRIES.find((c) => c.code === upper)?.nameAr ?? upper;
}

export function getGovernorateNameAr(id: string | null | undefined): string | null {
  if (!id) return null;
  return IRAQ_GOVERNORATES.find((g) => g.id === id)?.nameAr ?? id;
}

/**
 * Normalizes Arabic text for deterministic keyword and similarity matching.
 */
export function normalizeArabicText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectIraqGovernorateFromText(text: string): { id: string; nameAr: string } | null {
  const norm = ` ${normalizeArabicText(text)} `;
  for (const gov of IRAQ_GOVERNORATES) {
    for (const kw of gov.keywords) {
      const nkw = normalizeArabicText(kw);
      if (nkw && norm.includes(` ${nkw} `)) {
        return { id: gov.id, nameAr: gov.nameAr };
      }
    }
  }
  return null;
}

export function detectCountryFromText(
  text: string,
  sourceCountryCode?: string
): { code: string; nameAr: string; region: NewsGeoScope } | null {
  const norm = ` ${normalizeArabicText(text)} `;
  // 1. Iraq governorate match strongly implies Iraq
  if (detectIraqGovernorateFromText(text)) {
    return { code: 'IQ', nameAr: 'العراق', region: 'iraq' };
  }
  // 2. Match explicit country keywords
  for (const country of NEWS_COUNTRIES) {
    for (const kw of country.keywords) {
      const nkw = normalizeArabicText(kw);
      if (nkw && norm.includes(` ${nkw} `)) {
        return { code: country.code, nameAr: country.nameAr, region: country.region };
      }
    }
  }
  // 3. Fall back to source country ONLY when source represents a specific single country
  if (sourceCountryCode && sourceCountryCode !== 'GLOBAL' && sourceCountryCode !== 'ALL') {
    const found = NEWS_COUNTRIES.find((c) => c.code === sourceCountryCode.toUpperCase());
    if (found) {
      return { code: found.code, nameAr: found.nameAr, region: found.region };
    }
  }
  return null;
}

export function detectCategoryFromText(
  text: string,
  sourceCategories?: NewsCategoryId[]
): NewsCategoryId {
  const norm = normalizeArabicText(text);
  let bestId: NewsCategoryId | null = null;
  let bestScore = 0;

  for (const cat of NEWS_CATEGORIES) {
    let score = 0;
    for (const kw of cat.keywords) {
      const nkw = normalizeArabicText(kw);
      if (nkw && norm.includes(nkw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = cat.id;
    }
  }

  if (bestId && bestScore > 0) return bestId;
  if (sourceCategories && sourceCategories.length > 0) return sourceCategories[0];
  return 'society';
}

export interface CoverageDecision {
  decision: 'allow' | 'review' | 'reject';
  reason: string | null;
}

/**
 * Enforces strict priority rules:
 * 1. Excluded country -> reject
 * 2. Disabled category -> reject
 * 3. Uncertain location -> review (or reject per policy); NEVER randomly assigned
 * 4. Region outside selected scopes -> reject
 * 5. Country outside allowedCountries (when non-empty) -> reject
 * 6. Iraq governorate rules (excluded always rejected; if !iraqAllGovernorates, only allowed pass)
 */
export function evaluateNewsCoverage(
  config: NewsConfig,
  meta: {
    countryCode: string | null;
    region: NewsGeoScope | 'unknown';
    governorateId: string | null;
    category: NewsCategoryId;
  }
): CoverageDecision {
  const cov = config.coverage;

  // Priority 1: Excluded country never published
  if (meta.countryCode && cov.excludedCountries.includes(meta.countryCode.toUpperCase())) {
    return { decision: 'reject', reason: `الدولة مستبعدة من نطاق التغطية (${getCountryNameAr(meta.countryCode)}).` };
  }

  // Priority 2: Disabled category never published
  if (!cov.enabledCategories.includes(meta.category)) {
    return { decision: 'reject', reason: `التصنيف «${getNewsCategoryLabel(meta.category)}» معطّل حالياً.` };
  }

  // Priority 3: Uncertain location -> review or reject (never assign randomly)
  if (!meta.countryCode || meta.region === 'unknown') {
    return cov.uncertainLocationPolicy === 'reject'
      ? { decision: 'reject', reason: 'لم يُتحقق من الموقع الجغرافي للخبر.' }
      : { decision: 'review', reason: 'الموقع الجغرافي للخبر غير مؤكد ويحتاج مراجعة بشرية.' };
  }

  // Priority 4: Selected geographic scopes
  if (!cov.scopes.includes(meta.region)) {
    return {
      decision: 'reject',
      reason: `نطاق الخبر (${meta.region === 'iraq' ? 'العراق' : meta.region === 'arab' ? 'عربي' : 'عالمي'}) خارج النطاق الجغرافي المختار.`,
    };
  }

  // Priority 5: Explicit allowed countries list (when configured)
  if (cov.allowedCountries.length > 0 && !cov.allowedCountries.includes(meta.countryCode.toUpperCase())) {
    return {
      decision: 'reject',
      reason: `الدولة (${getCountryNameAr(meta.countryCode)}) غير مدرجة ضمن الدول المسموح بنشر أخبارها.`,
    };
  }

  // Priority 6: Iraq governorate priority rules
  if (meta.countryCode.toUpperCase() === 'IQ') {
    if (meta.governorateId && cov.excludedGovernorates.includes(meta.governorateId)) {
      return {
        decision: 'reject',
        reason: `المحافظة العراقية (${getGovernorateNameAr(meta.governorateId)}) مستبعدة من التغطية.`,
      };
    }
    if (!cov.iraqAllGovernorates && cov.allowedGovernorates.length > 0) {
      if (!meta.governorateId) {
        return cov.uncertainLocationPolicy === 'reject'
          ? { decision: 'reject', reason: 'الخبر عراقي دون تحديد محافظة، والنطاق محصور بمحافظات محددة.' }
          : { decision: 'review', reason: 'الخبر عراقي دون تحديد محافظة بينما النطاق مقيّد بمحافظات مختارة.' };
      }
      if (!cov.allowedGovernorates.includes(meta.governorateId)) {
        return {
          decision: 'reject',
          reason: `المحافظة العراقية (${getGovernorateNameAr(meta.governorateId)}) خارج المحافظات المسموح بنشر أخبارها.`,
        };
      }
    }
  }

  return { decision: 'allow', reason: null };
}

/**
 * Computes Arabic token Jaccard similarity (0..1) for duplicate detection.
 */
export function computeArabicSimilarity(a: string, b: string): number {
  const tokensA = new Set(normalizeArabicText(a).split(' ').filter((w) => w.length > 2));
  const tokensB = new Set(normalizeArabicText(b).split(' ').filter((w) => w.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function slugifyNewsTitle(title: string, suffix: string): string {
  const cleaned = normalizeArabicText(title)
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '');
  return `${cleaned || 'news'}-${suffix}`;
}

export function isSourceMatchingCoverage(config: NewsConfig, source: NewsRssSource): boolean {
  if (!source.enabled || source.excluded) return false;
  if (!config.coverage.scopes.includes(source.region)) return false;
  if (
    source.countryCode !== 'GLOBAL' &&
    config.coverage.excludedCountries.includes(source.countryCode.toUpperCase())
  ) {
    return false;
  }
  if (
    source.region !== 'global' &&
    config.coverage.allowedCountries.length > 0 &&
    !config.coverage.allowedCountries.includes(source.countryCode.toUpperCase())
  ) {
    return false;
  }
  return true;
}
