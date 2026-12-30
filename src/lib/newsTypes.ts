/**
 * Shared domain types, geographic catalogs (Arab countries, World, 18 Iraqi governorates),
 * 14 comprehensive news categories with subcategories, Iraq (Asia/Baghdad) strict date/time
 * cutoff evaluator, editorial round-robin balancer, default RSS sources, and coverage evaluator
 * for ALMASAHA NEWS | أخبار المساحة.
 *
 * Completely independent from magazine articles, poetry, podcasts, Smart Editor, and Ask Almasaha.
 */

import { buildDefaultNewsSourcesCatalog, type NewsFeedType, type NewsSourceVerification } from './newsSourcesCatalog.ts';
export { buildDefaultNewsSourcesCatalog, CATALOG_SUMMARY_STATS, type NewsFeedType, type NewsSourceVerification } from './newsSourcesCatalog.ts';

export type NewsGeoScope = 'iraq' | 'arab' | 'global';

export type NewsSectionViewId =
  | 'all'
  | 'breaking'
  | 'iraq'
  | 'politics'
  | 'security'
  | 'economy'
  | 'society'
  | 'education'
  | 'culture'
  | 'technology'
  | 'sports'
  | 'arab'
  | 'world';

export const NEWS_SECTION_TABS: ReadonlyArray<{ id: NewsSectionViewId; labelAr: string }> = [
  { id: 'all', labelAr: 'الكل' },
  { id: 'breaking', labelAr: 'عاجل' },
  { id: 'iraq', labelAr: 'العراق' },
  { id: 'politics', labelAr: 'السياسة' },
  { id: 'security', labelAr: 'الأمن' },
  { id: 'economy', labelAr: 'الاقتصاد' },
  { id: 'society', labelAr: 'المجتمع' },
  { id: 'education', labelAr: 'التعليم' },
  { id: 'culture', labelAr: 'الثقافة' },
  { id: 'technology', labelAr: 'التكنولوجيا' },
  { id: 'sports', labelAr: 'الرياضة' },
  { id: 'arab', labelAr: 'عربي' },
  { id: 'world', labelAr: 'دولي' },
];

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

export interface NewsSubcategoryDefinition {
  id: string;
  labelAr: string;
  keywords: string[];
}

export interface NewsCategoryDefinition {
  id: NewsCategoryId;
  labelAr: string;
  sensitive: boolean;
  keywords: string[];
  subcategories: NewsSubcategoryDefinition[];
}

export const IRAQ_TIMEZONE = 'Asia/Baghdad';
export const IRAQ_UTC_OFFSET = '+03:00';
/** Hard server-side maximum age allowed for any newly ingested or auto-published news item. */
export const MAX_NEWS_AGE_HOURS = 24;
export const MAX_NEWS_AGE_MS = MAX_NEWS_AGE_HOURS * 3_600_000;
/** Reject items whose publishedAt is unreasonably far in the future relative to current clock. */
export const MAX_FUTURE_SKEW_MS = 20 * 60_000;

export const NEWS_CATEGORIES: readonly NewsCategoryDefinition[] = [
  {
    id: 'politics',
    labelAr: 'السياسة',
    sensitive: false,
    keywords: [
      'سياسة', 'حكومة', 'برلمان', 'وزير', 'رئيس', 'انتخابات', 'دبلوماسية', 'قمة',
      'مجلس النواب', 'مجلس الوزراء', 'خارجية', 'سفير', 'اتفاقية', 'مفاوضات', 'تحالف',
    ],
    subcategories: [
      { id: 'government', labelAr: 'الحكومة والوزارات', keywords: ['مجلس الوزراء', 'وزير', 'حكومة', 'وزارة'] },
      { id: 'parliament', labelAr: 'البرلمان والتشريع', keywords: ['برلمان', 'مجلس النواب', 'تشريع', 'قانون', 'نائب'] },
      { id: 'diplomacy', labelAr: 'الدبلوماسية والعلاقات', keywords: ['سفير', 'خارجية', 'قمة', 'اتفاقية', 'مفاوضات', 'دبلوماسية'] },
      { id: 'elections', labelAr: 'الانتخابات والأحزاب', keywords: ['انتخابات', 'مفوضية', 'تحالف', 'حزب'] },
    ],
  },
  {
    id: 'economy',
    labelAr: 'الاقتصاد',
    sensitive: false,
    keywords: [
      'اقتصاد', 'نفط', 'بنك', 'دينار', 'دولار', 'أسواق', 'استثمار', 'تجارة',
      'ميزانية', 'طاقة', 'بورصة', 'مالية', 'شركات', 'صادرات', 'مصرف', 'أسعار',
    ],
    subcategories: [
      { id: 'markets', labelAr: 'الأسواق والمال', keywords: ['بورصة', 'أسواق', 'دينار', 'دولار', 'بنك', 'مصرف', 'أسعار'] },
      { id: 'energy', labelAr: 'النفط والطاقة', keywords: ['نفط', 'غاز', 'طاقة', 'كهرباء', 'تكرير', 'أوبك'] },
      { id: 'investment', labelAr: 'الاستثمار والشركات', keywords: ['استثمار', 'شركات', 'مشروع اقتصادي', 'صناعة', 'تجارة'] },
      { id: 'budget', labelAr: 'الميزانية والتجارة', keywords: ['ميزانية', 'موازنة', 'صادرات', 'واردات', 'ضرائب', 'مالية'] },
    ],
  },
  {
    id: 'culture',
    labelAr: 'الثقافة',
    sensitive: false,
    keywords: [
      'ثقافة', 'مهرجان', 'معرض', 'متحف', 'تراث', 'آثار', 'تاريخ', 'ندوة',
      'فكر', 'يونسكو', 'تراثي', 'مخطوطات', 'فعاليات ثقافية',
    ],
    subcategories: [
      { id: 'heritage', labelAr: 'التراث والآثار', keywords: ['آثار', 'تراث', 'متحف', 'مخطوطات', 'تنقيب', 'بابل', 'أور'] },
      { id: 'festivals', labelAr: 'المعارض والمهرجانات', keywords: ['مهرجان', 'معرض', 'فعاليات', 'احتفالية'] },
      { id: 'thought', labelAr: 'الفكر والندوات', keywords: ['ندوة', 'فكر', 'حوار ثقافي', 'مؤتمر ثقافي', 'ثقافة'] },
    ],
  },
  {
    id: 'literature',
    labelAr: 'الأدب',
    sensitive: false,
    keywords: [
      'أدب', 'رواية', 'كتاب', 'شعر', 'شاعر', 'قصة', 'مؤلف', 'جائزة أدبية',
      'معرض الكتاب', 'ديوان', 'نقد أدبي', 'إصدار', 'دار نشر', 'ترجمة', 'بوكر',
    ],
    subcategories: [
      { id: 'books', labelAr: 'الكتب والإصدارات', keywords: ['كتاب', 'إصدار', 'معرض الكتاب', 'دار نشر', 'مؤلف'] },
      { id: 'novel', labelAr: 'الرواية والقصة', keywords: ['رواية', 'روائي', 'قصة', 'قصص', 'سرد'] },
      { id: 'poetry', labelAr: 'الشعر والنقد', keywords: ['شعر', 'شاعر', 'ديوان', 'قصيدة', 'نقد أدبي'] },
      { id: 'awards', labelAr: 'الجوائز الأدبية', keywords: ['جائزة أدبية', 'بوكر', 'كتارا', 'تكريم أديب'] },
    ],
  },
  {
    id: 'art',
    labelAr: 'الفن',
    sensitive: false,
    keywords: [
      'فن', 'سينما', 'مسرح', 'موسيقى', 'فيلم', 'تشكيل', 'لوحة', 'معرض فني',
      'أوركسترا', 'دراما', 'مسلسل', 'غناء', 'فنان', 'مخرج', 'ممثل', 'أغنية', 'مهرجان سينمائي',
    ],
    subcategories: [
      { id: 'cinema', labelAr: 'السينما والأفلام', keywords: ['سينما', 'فيلم', 'مخرج', 'مهرجان سينمائي', 'أوسكار', 'كان'] },
      { id: 'drama', labelAr: 'الدراما والمسلسلات والمشاهير', keywords: ['مسلسل', 'دراما', 'ممثل', 'ممثلة', 'مشاهير', 'نجوم'] },
      { id: 'theater', labelAr: 'المسرح', keywords: ['مسرح', 'مسرحية', 'خشبة المسرح'] },
      { id: 'music', labelAr: 'الموسيقى والغناء', keywords: ['موسيقى', 'غناء', 'أغنية', 'أوركسترا', 'مهرجان غنائي', 'حفل غنائي', 'مطرب'] },
      { id: 'visual_arts', labelAr: 'الفن التشكيلي والمعارض', keywords: ['تشكيل', 'تشكيلي', 'لوحة', 'نحت', 'معرض فني', 'غاليري'] },
    ],
  },
  {
    id: 'sports',
    labelAr: 'الرياضة',
    sensitive: false,
    keywords: [
      'رياضة', 'كرة القدم', 'منتخب', 'دوري', 'مباراة', 'بطولة', 'نادي', 'هدف',
      'أولمبياد', 'أسود الرافدين', 'مدرب', 'لاعب', 'فيفا', 'كأس', 'تنس', 'كرة السلة',
    ],
    subcategories: [
      { id: 'iraq_football', labelAr: 'الكرة العراقية', keywords: ['أسود الرافدين', 'دوري نجوم العراق', 'المنتخب العراقي', 'الزوراء', 'الشرطة', 'القوة الجوية'] },
      { id: 'global_football', labelAr: 'كرة القدم العالمية', keywords: ['دوري أبطال', 'ريال مدريد', 'برشلونة', 'فيفا', 'كأس العالم', 'دوري إنجليزي'] },
      { id: 'other_sports', labelAr: 'ألعاب فردية وجماعية', keywords: ['تنس', 'كرة السلة', 'أولمبياد', 'سباحة', 'ملاكمة', 'ألعاب قوى'] },
    ],
  },
  {
    id: 'technology',
    labelAr: 'التكنولوجيا',
    sensitive: false,
    keywords: [
      'تكنولوجيا', 'تقنية', 'ذكاء اصطناعي', 'هاتف', 'برمجة', 'إنترنت', 'تطبيق',
      'أمن سيبراني', 'فضاء رقمي', 'ابتكار', 'شركات تقنية', 'آبل', 'غوغل', 'مايكروسوفت',
      'رقائق', 'روبوت', 'منصة', 'سحابة',
    ],
    subcategories: [
      { id: 'ai', labelAr: 'الذكاء الاصطناعي', keywords: ['ذكاء اصطناعي', 'نموذج لغوي', 'تعلم آلي', 'روبوت'] },
      { id: 'companies', labelAr: 'الشركات العالمية والابتكار', keywords: ['آبل', 'غوغل', 'مايكروسوفت', 'إنفيديا', 'ميتا', 'ابتكار', 'شركات تقنية'] },
      { id: 'devices', labelAr: 'الهواتف والتطبيقات', keywords: ['هاتف', 'تطبيق', 'أندرويد', 'آيفون', 'تحديث', 'برمجة'] },
      { id: 'cyber', labelAr: 'الأمن السيبراني والإنترنت', keywords: ['أمن سيبراني', 'اختراق', 'خصوصية', 'إنترنت', 'اتصالات'] },
    ],
  },
  {
    id: 'science',
    labelAr: 'العلوم',
    sensitive: false,
    keywords: [
      'علوم', 'علم', 'بحث علمي', 'فضاء', 'ناسا', 'اكتشاف', 'مختبر', 'دراسة',
      'فلك', 'فيزياء', 'كيمياء', 'أحياء', 'تلسكوب', 'كوكب', 'مريخ', 'قمر',
    ],
    subcategories: [
      { id: 'space', labelAr: 'الفضاء والفلك', keywords: ['فضاء', 'ناسا', 'فلك', 'تلسكوب', 'كوكب', 'مريخ', 'صاروخ فضائي', 'قمر'] },
      { id: 'discoveries', labelAr: 'الاكتشافات والبحوث', keywords: ['اكتشاف', 'دراسة', 'بحث علمي', 'مختبر', 'علماء'] },
      { id: 'physics_bio', labelAr: 'الفيزياء والطبيعة', keywords: ['فيزياء', 'كيمياء', 'أحياء', 'جينات', 'طاقة نووية سلمية'] },
    ],
  },
  {
    id: 'health',
    labelAr: 'الصحة',
    sensitive: false,
    keywords: [
      'صحة', 'طب', 'مستشفى', 'علاج', 'لقاح', 'دواء', 'وباء', 'مرض',
      'وزارة الصحة', 'جراحة', 'تغذية', 'صحة نفسية', 'سرطان', 'قلب',
    ],
    subcategories: [
      { id: 'medicine', labelAr: 'الطب والعلاجات', keywords: ['علاج', 'دواء', 'لقاح', 'جراحة', 'أطباء', 'سرطان'] },
      { id: 'public_health', labelAr: 'الصحة العامة والمستشفيات', keywords: ['وزارة الصحة', 'مستشفى', 'وباء', 'مرض', 'رعاية صحية'] },
      { id: 'wellness', labelAr: 'التغذية والصحة النفسية', keywords: ['تغذية', 'صحة نفسية', 'رياضة صحية', 'نوم'] },
    ],
  },
  {
    id: 'education',
    labelAr: 'التعليم',
    sensitive: false,
    keywords: [
      'تعليم', 'جامعة', 'مدرسة', 'طلاب', 'وزارة التربية', 'وزارة التعليم',
      'امتحانات', 'منحة', 'أكاديمي', 'كلية', 'ابتعاث', 'بحث جامعي', 'مدارس',
    ],
    subcategories: [
      { id: 'universities', labelAr: 'الجامعات والتعليم العالي', keywords: ['جامعة', 'كلية', 'وزارة التعليم', 'أكاديمي', 'ماجستير', 'دكتوراه'] },
      { id: 'schools', labelAr: 'المدارس والتربية', keywords: ['مدرسة', 'مدارس', 'وزارة التربية', 'امتحانات', 'تلاميذ'] },
      { id: 'scholarships', labelAr: 'المنح والابتعاث', keywords: ['منحة', 'ابتعاث', 'زمالة', 'دراسة بالخارج'] },
    ],
  },
  {
    id: 'society',
    labelAr: 'المجتمع',
    sensitive: false,
    keywords: [
      'مجتمع', 'مواطنين', 'خدمات', 'إسكان', 'شباب', 'مرأة', 'طفل', 'مبادرة',
      'عمل', 'رواتب', 'مشاريع', 'جسور', 'طرق', 'مياه', 'بلدية', 'أمانة بغداد',
    ],
    subcategories: [
      { id: 'services', labelAr: 'الخدمات والمشاريع', keywords: ['خدمات', 'مشاريع', 'جسور', 'طرق', 'مياه', 'بلدية', 'أمانة بغداد', 'إسكان'] },
      { id: 'labor', labelAr: 'العمل والرواتب', keywords: ['رواتب', 'تقاعد', 'تعيينات', 'فرص عمل', 'وظائف'] },
      { id: 'initiatives', labelAr: 'المبادرات والشباب والأسرة', keywords: ['شباب', 'مرأة', 'طفل', 'مبادرة', 'تطوع', 'مجتمع مدني'] },
    ],
  },
  {
    id: 'environment',
    labelAr: 'البيئة',
    sensitive: false,
    keywords: [
      'بيئة', 'مناخ', 'طقس', 'أمطار', 'جفاف', 'مياه', 'تلوث', 'تشجير',
      'زراعة', 'طاقة متجددة', 'أنواء جوية', 'حرارة', 'أهوار', 'نهر دجلة', 'الفرات',
    ],
    subcategories: [
      { id: 'weather', labelAr: 'الطقس والأنواء الجوية', keywords: ['طقس', 'أنواء جوية', 'أمطار', 'عاصفة', 'درجات الحرارة', 'غبار'] },
      { id: 'climate', labelAr: 'المناخ والبيئة', keywords: ['مناخ', 'تلوث', 'احتباس حراري', 'تشجير', 'طاقة متجددة', 'انبعاثات'] },
      { id: 'water_agri', labelAr: 'المياه والزراعة', keywords: ['جفاف', 'أهوار', 'دجلة', 'الفرات', 'زراعة', 'سدود', 'ري'] },
    ],
  },
  {
    id: 'security',
    labelAr: 'الأمن',
    sensitive: true,
    keywords: [
      'أمن', 'شرطة', 'جيش', 'انفجار', 'اعتقال', 'إرهاب', 'عملية أمنية', 'قوات',
      'دفاع', 'حادث أمني', 'صواريخ', 'غارة', 'حرب', 'قصف', 'وزارة الداخلية', 'مخدرات',
    ],
    subcategories: [
      { id: 'internal_security', labelAr: 'الأمن الداخلي والشرطة', keywords: ['شرطة', 'وزارة الداخلية', 'اعتقال', 'مخدرات', 'جريمة', 'مرور'] },
      { id: 'defense', labelAr: 'الدفاع والعمليات الأمنية', keywords: ['جيش', 'دفاع', 'عملية أمنية', 'قوات', 'إرهاب'] },
      { id: 'conflicts', labelAr: 'التطورات الميدانية', keywords: ['حرب', 'قصف', 'غارة', 'صواريخ', 'انفجار'] },
    ],
  },
  {
    id: 'lifestyle',
    labelAr: 'المنوعات',
    sensitive: false,
    keywords: [
      'منوعات', 'سفر', 'سياحة', 'طبخ', 'أسلوب حياة', 'تصميم', 'موضة',
      'غرائب', 'مطبخ', 'وجهات سياحية', 'فعاليات', 'عالمية',
    ],
    subcategories: [
      { id: 'tourism', labelAr: 'السياحة والسفر', keywords: ['سياحة', 'سفر', 'فنادق', 'طيران', 'مطار', 'وجهات'] },
      { id: 'lifestyle_events', labelAr: 'أسلوب الحياة والفعاليات', keywords: ['أسلوب حياة', 'تصميم', 'موضة', 'طبخ', 'فعاليات'] },
      { id: 'curiosities', labelAr: 'طرائف ومنوعات', keywords: ['غرائب', 'طرائف', 'منوعات', 'رقم قياسي'] },
    ],
  },
];

export const SENSITIVE_CATEGORIES_DEFAULT: NewsCategoryId[] = ['security'];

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
  language?: string; // 'ar' | 'en' etc.
  categories: NewsCategoryId[];
  enabled: boolean;
  excluded: boolean;
  priority?: number; // 1 = highest (Iraq official/primary), 2 = major, 3 = secondary
  feedType?: NewsFeedType;
  verificationStatus?: NewsSourceVerification;
  providerNote?: string;
  lastFetchedAt: string | null;
  lastSuccessAt?: string | null;
  lastStatus: 'untested' | 'ok' | 'error';
  lastError: string | null;
  lastItemCount: number;
  lastAcceptedCount?: number;
  lastLatencyMs: number | null;
  consecutiveFailures?: number;
  cooldownUntil?: string | null;
  lastAutoAction?: string | null;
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

export interface NewsTimeFilterConfig {
  /** 'dynamic_now' (recommended & default) accepts only the last N hours (max 24h); 'custom' is still capped to 24h max from now. */
  mode: 'custom' | 'dynamic_now';
  /** Optional ISO cutoff with +03:00 offset — never older than 24 hours from current server time. */
  customCutoffIso: string;
  /** Rolling window in hours (strictly capped to 1..24 hours). */
  dynamicWindowHours: number;
  /** Always reject items with missing/unparseable pubDate or older than 24h. */
  rejectMissingDate: boolean;
  /** Timezone identifier (always Asia/Baghdad for Iraq). */
  timezone: string;
}

export interface NewsSearchProviderConfig {
  enabled: boolean;
  provider: 'none' | 'gnews' | 'newsapi';
  configured?: boolean;
  lastStatus?: 'unconfigured' | 'idle' | 'ok' | 'error';
  lastError?: string | null;
  lastCheckedAt?: string | null;
  lastItemCount?: number;
}

export interface NewsAutoPublishConfig {
  enabled: boolean;
  serverSchedulerEnabled?: boolean;
  intervalMinutes: number;
  maxItemsPerRun: number;
  dailyPublishCap?: number;
  iraqPriority?: boolean;
  ratioIraq?: number; // e.g. 50
  ratioArab?: number; // e.g. 30
  ratioGlobal?: number; // e.g. 20
  allowedAutoPublishCategories?: NewsCategoryId[];
  autoPublishNormal: boolean;
  requireReviewForSensitive: boolean;
  retryOnAiFailure: boolean;
  editorialBalance: boolean;
}

export interface NewsAiPublicSettings {
  enabled: boolean;
  model: string;
  fallbackModels?: string[];
  lastTestedAt: string | null;
  lastTestStatus: 'untested' | 'ok' | 'error';
  lastTestError: string | null;
}

export interface NewsLastRunMetrics {
  at: string;
  finishedAt?: string;
  trigger: 'manual' | 'cron' | 'retry_queue' | 'process_ai' | 'ingest_only' | 'publish_ready';
  sourcesChecked: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  rejectedFuture: number;
  duplicates: number;
  filteredOut: number;
  queuedForAi: number;
  processed: number;
  coversPrepared?: number;
  coverErrors?: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  errors: number;
  cutoffDisplay: string;
  iraqNowDisplay: string;
  searchFallbackStatus: string;
  errorMessages?: string[];
  fullTextFetched?: number;
  fullTextFailed?: number;
  videosFound?: number;
  videosEmbeddable?: number;
  imagesAndVideos?: number;
  mediaFailed?: number;
  backfillChecked?: number;
  backfilledImages?: number;
  backfilledVideos?: number;
  backfillNoMatch?: number;
}

export interface NewsRunHistoryEntry {
  id: string;
  at: string;
  finishedAt: string;
  trigger: 'manual' | 'cron' | 'retry_queue' | 'process_ai' | 'ingest_only' | 'publish_ready';
  ok: boolean;
  skippedLocked?: boolean;
  sourcesChecked: number;
  discovered: number;
  timeAccepted: number;
  rejectedOld: number;
  rejectedNoDate: number;
  rejectedFuture: number;
  duplicates: number;
  queuedForAi: number;
  processed: number;
  coversPrepared: number;
  coverErrors: number;
  published: number;
  sentToReview: number;
  pendingAi: number;
  errors: number;
  errorMessages: string[];
  message: string;
  fullTextFetched?: number;
  fullTextFailed?: number;
  videosFound?: number;
  videosEmbeddable?: number;
  imagesAndVideos?: number;
  mediaFailed?: number;
  backfillChecked?: number;
  backfilledImages?: number;
  backfilledVideos?: number;
  backfillNoMatch?: number;
}

export interface NewsCoverMeta {
  templateId: string;
  templateName?: string;
  headline: string;
  subtitle: string;
  categoryLabel: string;
  sourceLabel: string;
  dateLabel: string;
  isBreaking: boolean;
  headlineFont: string;
  accentColor: string;
  bgColorStart: string;
  bgColorEnd: string;
  textColor: string;
  overlayOpacity: number;
  showFrame: boolean;
  showBrandMark: boolean;
  isTypographicFallback: boolean;
  preparedAt: string;
}

export interface NewsConfig {
  version: 1;
  engineEnabled: boolean;
  coverage: NewsCoverageConfig;
  timeFilter: NewsTimeFilterConfig;
  searchProvider: NewsSearchProviderConfig;
  autoPublish: NewsAutoPublishConfig;
  sources: NewsRssSource[];
  ai: NewsAiPublicSettings;
  lastRunAt: string | null;
  lastRunSummary: string | null;
  lastRunMetrics: NewsLastRunMetrics | null;
  updatedAt: string;
}

export type NewsItemStatus = 'published' | 'review' | 'pending_ai' | 'rejected' | 'archived';

export interface NewsAdditionalSource {
  name: string;
  url: string;
  publishedAt: string | null;
}

export interface NewsItemRevision {
  at: string;
  actor: 'system' | 'ai' | 'editor';
  action:
    | 'ingested'
    | 'ai_processed'
    | 'edited'
    | 'published'
    | 'unpublished'
    | 'rejected'
    | 'archived'
    | 'cover_updated'
    | 'cover_prepared'
    | 'media_extracted'
    | 'media_backfilled'
    | 'full_text_fetched'
    | 'source_merged'
    | 'rediscovered'
    | 'media_sanitized'
    | 'requeued'
    | 'health_checked';
  summary: string;
}

export interface NewsFactAttribution {
  claim: string;
  sourceName: string;
  sourceUrl?: string;
}

export type NewsFullTextStatus =
  | 'full'
  | 'partial'
  | 'rss_only'
  | 'restricted_copyright'
  | 'failed';

export type NewsVideoProvider =
  | 'youtube'
  | 'vimeo'
  | 'dailymotion'
  | 'direct'
  | 'external';

export interface NewsVideoInfo {
  /** Original watch page or direct video URL. */
  url: string;
  /** Safe allowlisted iframe embed URL (YouTube nocookie / Vimeo / Dailymotion) or null. */
  embedUrl: string | null;
  /** True only when verified safe and playable directly inside ALMASAHA. */
  embeddable: boolean;
  provider: NewsVideoProvider;
  title?: string | null;
  thumbnailUrl?: string | null;
  sourceName?: string | null;
  durationSeconds?: number | null;
  /** Branded editorial cover metadata prepared for this video. */
  coverMeta?: NewsCoverMeta | null;
  /** Honest reason if video cannot be embedded directly inside the page. */
  nonEmbeddableReason?: string | null;
  license?: string | null;
  attribution?: string | null;
  publishedAt?: string | null;
  matchScore?: number | null;
  matchReason?: string | null;
}

export interface NewsGalleryImage {
  url: string;
  alt?: string | null;
  caption?: string | null;
  sourceName?: string | null;
  license?: string | null;
  attribution?: string | null;
  pageUrl?: string | null;
  publishedAt?: string | null;
}

export interface NewsMediaSearchMeta {
  lastSearchedAt: string;
  attempts: number;
  nextRetryAt?: string | null;
  status: 'pending' | 'found_both' | 'found_image' | 'found_video' | 'no_match' | 'error';
  entitiesExtracted?: string[];
  queriesUsed?: string[];
  providersChecked?: string[];
  imageMatchReason?: string | null;
  videoMatchReason?: string | null;
  lastError?: string | null;
}

export interface NewsItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  category: NewsCategoryId;
  subcategory?: string | null;
  countryCode: string | null;
  countryNameAr: string;
  region: NewsGeoScope | 'unknown';
  governorateId: string | null;
  governorateNameAr: string | null;
  keywords: string[];
  sourceName: string;
  sourceUrl: string;
  sourceGuidHash: string;
  contentFingerprint?: string;
  sourceId: string;
  originalTitle: string;
  additionalSources?: NewsAdditionalSource[];
  factAttributions?: NewsFactAttribution[];
  imageUrl: string | null;
  imageAlt?: string | null;
  imageSourceName?: string | null;
  imageLicense?: string | null;
  imageOriginUrl?: string | null;
  imageAttribution?: string | null;
  imageIsIllustrative?: boolean;
  coverUrl?: string | null;
  previousCoverUrl?: string | null;
  coverRestoredAt?: string | null;
  coverPrepared?: boolean;
  coverPreparedAt?: string | null;
  coverAttempts?: number;
  coverError?: string | null;
  coverMeta?: NewsCoverMeta | null;
  linkedArticleId?: string | null;
  linkedArticleSlug?: string | null;
  video?: NewsVideoInfo | null;
  videos?: NewsVideoInfo[];
  galleryImages?: NewsGalleryImage[];
  mediaSearch?: NewsMediaSearchMeta | null;
  fullTextStatus?: NewsFullTextStatus;
  fullTextSource?: 'source_page' | 'rss_content' | 'rss_description' | null;
  fullTextLength?: number;
  fullTextNote?: string | null;
  mediaExtractionError?: string | null;
  isBreaking?: boolean;
  importanceScore?: number;
  status: NewsItemStatus;
  reviewReason: string | null;
  isSensitive: boolean;
  aiProcessed: boolean;
  aiModel: string | null;
  aiAttempts: number;
  lastError: string | null;
  lastHttpStatus?: number | null;
  nextRetryAt?: string | null;
  publishedAt: string;
  publishedAtIraq?: string | null;
  sourceUpdatedAt?: string | null;
  fetchedAt: string;
  updatedAt: string;
  revisions?: NewsItemRevision[];
}

export interface NewsLogEntry {
  id: string;
  at: string;
  level: 'info' | 'warning' | 'error';
  stage:
    | 'rss'
    | 'time'
    | 'filter'
    | 'dedup'
    | 'ai'
    | 'publish'
    | 'config'
    | 'cron'
    | 'search'
    | 'media'
    | 'media_search'
    | 'cover'
    | 'video'
    | 'full_text'
    | 'archive_restore'
    | 'queue'
    | 'health';
  message: string;
  sourceName?: string;
  httpStatus?: number;
  autoAction?: string;
}

export type NewsAiKeySource = 'vault' | 'env_news' | 'env_gemini' | 'openrouter_vault' | 'env_openrouter' | 'none';

export type NewsApiKeyStatus = 'untested' | 'active' | 'invalid' | 'quota_exceeded' | 'cooldown' | 'error';

export type NewsOpenRouterPriority = 'gemini_only' | 'gemini_first' | 'openrouter_first';

export type NewsOpenRouterTaskId =
  | 'editing'
  | 'summarizing'
  | 'rewriting'
  | 'proofreading'
  | 'dedup_similarity'
  | 'quality_check';

export const NEWS_OPENROUTER_TASKS: ReadonlyArray<{
  id: NewsOpenRouterTaskId;
  labelAr: string;
  requiresJson: boolean;
}> = [
  { id: 'editing', labelAr: 'تحرير الأخبار', requiresJson: true },
  { id: 'summarizing', labelAr: 'تلخيص الأخبار', requiresJson: true },
  { id: 'rewriting', labelAr: 'إعادة الصياغة الصحفية', requiresJson: true },
  { id: 'proofreading', labelAr: 'التدقيق اللغوي', requiresJson: false },
  { id: 'dedup_similarity', labelAr: 'تحليل التشابه والتكرار', requiresJson: true },
  { id: 'quality_check', labelAr: 'فحص جودة المحتوى', requiresJson: true },
];

export interface NewsOpenRouterModelInfo {
  id: string;
  name: string;
  isFree: boolean;
  contextLength: number | null;
  supportsJsonMode: boolean;
  promptPricePerMillion: number | null;
  completionPricePerMillion: number | null;
}

export interface NewsOpenRouterConfigResponse {
  enabled: boolean;
  hasKey: boolean;
  keySource: 'vault' | 'env' | 'none';
  maskedKey: string | null;
  envConfigured: boolean;
  priority: NewsOpenRouterPriority;
  primaryModel: string;
  fallbackModel: string;
  allowPaidModels: boolean;
  dailyTokenLimit: number;
  taskModels: Partial<Record<NewsOpenRouterTaskId, string>>;
  lastStatus: 'untested' | 'ok' | 'error';
  lastError: string | null;
  lastTestedAt: string | null;
  lastUsedAt: string | null;
  lastUsedModel: string | null;
  totalCalls: number;
  totalFailures: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalTokens: number;
  totalCostUsd: number;
  storageBackend: 'cloudflare_kv' | 'supabase_vault' | 'server_memory';
  encryptionReady: boolean;
  encryptionSecretConfigured: boolean;
  warnings: string[];
}

export interface PublicNewsApiKeyEntry {
  id: string;
  label: string;
  maskedKey: string;
  enabled: boolean;
  isPrimary: boolean;
  priority: number; // lower runs first (0 = primary)
  status: NewsApiKeyStatus;
  lastUsedAt: string | null;
  lastTestedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastHttpStatus: number | null;
  consecutiveFailures: number;
  cooldownUntil: string | null;
  totalCalls: number;
  totalFailures: number;
}

export interface NewsAiConfigResponse {
  hasKey: boolean;
  keySource: NewsAiKeySource;
  maskedKey: string | null;
  enabled: boolean;
  model: string;
  fallbackModels: string[];
  availableModels: Array<{ id: string; label: string; note: string; recommended?: boolean }>;
  keys: PublicNewsApiKeyEntry[];
  activeKeyId: string | null;
  autoFailoverEnabled: boolean;
  preferPrimary: boolean;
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
    todayPublished: number;
    review: number;
    pendingAi: number;
    freshPendingCount?: number;
    retryQueueCount?: number;
    failedJobsCount?: number;
    publicationReadyCount?: number;
    reviewOnlyCount?: number;
    mutuallyExclusiveQueueTotal?: number;
    rejected: number;
    archived: number;
    totalSources: number;
    activeSources: number;
    okSources: number;
    errorSources: number;
    cooldownSources?: number;
    discovered: number;
    timeAccepted: number;
    rejectedOld: number;
    rejectedNoDate: number;
    duplicates: number;
    processed: number;
    breakingCount: number;
    iraqCount: number;
    arabCount: number;
    globalCount: number;
    schedulerRunning: boolean;
    schedulerIntervalMinutes?: number;
    lastAutoRunAt?: string | null;
    nextScheduledRunAt?: string | null;
    coversPreparedLastRun?: number;
    coverErrorsLastRun?: number;
    withImagesCount?: number;
    withVideosCount?: number;
    withBothImageAndVideoCount?: number;
    mediaFailedCount?: number;
    fullTextIncompleteCount?: number;
    missingImageCount?: number;
    missingVideoCount?: number;
    backfilledImagesLastRun?: number;
    backfilledVideosLastRun?: number;
    mediaCompletedCount?: number;
    mediaUnmatchedCount?: number;
    rejectedPoliticalCount?: number;
    consecutiveFailures?: number;
    schedulerAlert?: string | null;
    lastFetchAt?: string | null;
    lastPublishAt?: string | null;
    pipelineLocked: boolean;
    lockOwner?: string | null;
    lockExpiresAt?: string | null;
    geminiHealthy?: boolean;
    geminiActiveKeys?: number;
    geminiCooldownKeys?: number;
    openrouterEnabled?: boolean;
    openrouterHealthy?: boolean;
    openrouterPriority?: NewsOpenRouterPriority;
    openrouterModel?: string | null;
    iraqNowIso: string;
    iraqNowDisplay: string;
    cutoffDisplay: string;
    cutoffIso: string;
  };
  archiveRestore?: NewsArchiveRestoreState;
  schedulers?: NewsSchedulerState;
  searchProviderStatus: NewsSearchProviderConfig;
  publishedItems: NewsItem[];
  queueItems: NewsItem[];
  logs: NewsLogEntry[];
  errorLogs: NewsLogEntry[];
  runHistory?: NewsRunHistoryEntry[];
}

export interface NewsArchiveRestoreState {
  status: 'idle' | 'running' | 'paused' | 'completed' | 'error';
  totalScanned: number;
  totalMissing: number;
  restoredCount: number;
  sanitizedCount: number;
  unmatchedCount: number;
  failedCount: number;
  remainingCount: number;
  cursorId: string | null;
  lastRunAt: string | null;
  lastCompletedAt: string | null;
  lastError: string | null;
  autoEnabled: boolean;
  intervalMinutes: number;
  batchSize: number;
  updatedAt: string;
}

export type NewsSchedulerTaskId =
  | 'fetch'
  | 'source_refresh'
  | 'process_ai'
  | 'retry_failed'
  | 'publish_ready'
  | 'archive_restore'
  | 'image_health'
  | 'service_monitor';

export interface NewsSchedulerTaskState {
  id: NewsSchedulerTaskId;
  labelAr: string;
  enabled: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  nextDueAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  lastAutoAction: string | null;
}

export interface NewsSchedulerState {
  tasks: Record<NewsSchedulerTaskId, NewsSchedulerTaskState>;
  updatedAt: string;
}

export const NEWS_GEMINI_MODELS = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (الافتراضي الموصى به)',
    note: 'أسرع وأكثر استقراراً في التحرير العربي والتصنيف الجغرافي الدقيق.',
    recommended: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    note: 'بديل متوازن وعالي الجودة للتحليل الصحفي واستخلاص التصنيفات الفرعية.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    note: 'خفيف وسريع للاستخدام الاحتياطي والتكلفة المنخفضة.',
  },
];

export const DEFAULT_NEWS_FALLBACK_MODELS: string[] = [
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
];

/**
 * Diverse public RSS sources covering Iraq, Arab world, Global, Culture/Literature,
 * Science/Technology, Sports, and Economy.
 * Each source operates independently; one failing source never halts the pipeline.
 */
export const DEFAULT_RSS_SOURCES: NewsRssSource[] = buildDefaultNewsSourcesCatalog();

export function createDefaultNewsConfig(): NewsConfig {
  return {
    version: 1,
    engineEnabled: true,
    coverage: {
      scopes: ['iraq', 'arab', 'global'],
      allowedCountries: [],
      excludedCountries: [],
      iraqAllGovernorates: true,
      allowedGovernorates: [],
      excludedGovernorates: [],
      enabledCategories: NEWS_CATEGORIES.map((c) => c.id),
      sensitiveCategories: [...SENSITIVE_CATEGORIES_DEFAULT],
      uncertainLocationPolicy: 'review',
    },
    timeFilter: {
      mode: 'dynamic_now',
      customCutoffIso: '',
      dynamicWindowHours: MAX_NEWS_AGE_HOURS,
      rejectMissingDate: true,
      timezone: IRAQ_TIMEZONE,
    },
    searchProvider: {
      enabled: false,
      provider: 'none',
      configured: false,
      lastStatus: 'unconfigured',
      lastError: null,
      lastCheckedAt: null,
      lastItemCount: 0,
    },
    autoPublish: {
      enabled: true,
      serverSchedulerEnabled: true,
      intervalMinutes: 15,
      maxItemsPerRun: 12,
      dailyPublishCap: 0,
      iraqPriority: true,
      ratioIraq: 50,
      ratioArab: 30,
      ratioGlobal: 20,
      allowedAutoPublishCategories: NEWS_CATEGORIES.filter((c) => !c.sensitive).map((c) => c.id),
      autoPublishNormal: true,
      requireReviewForSensitive: true,
      retryOnAiFailure: true,
      editorialBalance: true,
    },
    sources: DEFAULT_RSS_SOURCES.map((s) => ({ ...s, categories: [...s.categories] })),
    ai: {
      enabled: true,
      model: 'gemini-helium',
      fallbackModels: [...DEFAULT_NEWS_FALLBACK_MODELS],
      lastTestedAt: null,
      lastTestStatus: 'untested',
      lastTestError: null,
    },
    lastRunAt: null,
    lastRunSummary: null,
    lastRunMetrics: null,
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

  const tf = obj.timeFilter ?? def.timeFilter;
  const timeMode: 'custom' | 'dynamic_now' = tf.mode === 'custom' ? 'custom' : 'dynamic_now';
  const rawCustomMs =
    typeof tf.customCutoffIso === 'string' && tf.customCutoffIso.trim()
      ? Date.parse(tf.customCutoffIso)
      : NaN;
  const customCutoffIso = Number.isFinite(rawCustomMs)
    ? formatIraqIso(rawCustomMs) ?? new Date(rawCustomMs).toISOString()
    : '';
  // Strictly cap rolling freshness window to [1..24] hours — never accept stale >24h news
  const dynamicWindowHours =
    typeof tf.dynamicWindowHours === 'number' && Number.isFinite(tf.dynamicWindowHours)
      ? Math.max(1, Math.min(MAX_NEWS_AGE_HOURS, Math.round(tf.dynamicWindowHours)))
      : MAX_NEWS_AGE_HOURS;

  const sp = obj.searchProvider ?? def.searchProvider;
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
          language: typeof s.language === 'string' && s.language.trim() ? s.language.trim().slice(0, 8) : 'ar',
          categories: Array.isArray(s.categories)
            ? (s.categories.filter((c) => validCats.has(c)) as NewsCategoryId[])
            : ['culture', 'society'],
          enabled: s.enabled !== false,
          excluded: s.excluded === true,
          priority: typeof s.priority === 'number' && s.priority >= 1 && s.priority <= 5 ? s.priority : 2,
          feedType:
            s.feedType === 'rss' ||
            s.feedType === 'atom' ||
            s.feedType === 'google_news_rss' ||
            s.feedType === 'api' ||
            s.feedType === 'web_only'
              ? s.feedType
              : 'rss',
          verificationStatus:
            s.verificationStatus === 'verified_ok' ||
            s.verificationStatus === 'blocked_html' ||
            s.verificationStatus === 'api_required' ||
            s.verificationStatus === 'untested'
              ? s.verificationStatus
              : 'untested',
          providerNote: typeof s.providerNote === 'string' ? s.providerNote : undefined,
          lastFetchedAt: typeof s.lastFetchedAt === 'string' ? s.lastFetchedAt : null,
          lastSuccessAt: typeof s.lastSuccessAt === 'string' ? s.lastSuccessAt : null,
          lastStatus: s.lastStatus === 'ok' || s.lastStatus === 'error' ? s.lastStatus : 'untested',
          lastError: typeof s.lastError === 'string' ? s.lastError : null,
          lastItemCount: typeof s.lastItemCount === 'number' ? s.lastItemCount : 0,
          lastAcceptedCount: typeof s.lastAcceptedCount === 'number' ? s.lastAcceptedCount : 0,
          lastLatencyMs: typeof s.lastLatencyMs === 'number' ? s.lastLatencyMs : null,
          consecutiveFailures: typeof s.consecutiveFailures === 'number' ? s.consecutiveFailures : 0,
          cooldownUntil: typeof s.cooldownUntil === 'string' ? s.cooldownUntil : null,
          lastAutoAction: typeof s.lastAutoAction === 'string' ? s.lastAutoAction : null,
        }))
    : def.sources;

  return {
    version: 1,
    engineEnabled: typeof obj.engineEnabled === 'boolean' ? obj.engineEnabled : true,
    coverage: {
      scopes: scopes.length > 0 ? scopes : def.coverage.scopes,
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
      enabledCategories: enabledCategories.length > 0 ? enabledCategories : def.coverage.enabledCategories,
      sensitiveCategories,
      uncertainLocationPolicy: cov.uncertainLocationPolicy === 'reject' ? 'reject' : 'review',
    },
    timeFilter: {
      mode: timeMode,
      customCutoffIso,
      dynamicWindowHours,
      rejectMissingDate: tf.rejectMissingDate !== false,
      timezone: IRAQ_TIMEZONE,
    },
    searchProvider: {
      enabled: sp.enabled === true,
      provider: sp.provider === 'gnews' || sp.provider === 'newsapi' ? sp.provider : 'none',
      configured: sp.configured === true,
      lastStatus:
        sp.lastStatus === 'idle' || sp.lastStatus === 'ok' || sp.lastStatus === 'error'
          ? sp.lastStatus
          : 'unconfigured',
      lastError: typeof sp.lastError === 'string' ? sp.lastError : null,
      lastCheckedAt: typeof sp.lastCheckedAt === 'string' ? sp.lastCheckedAt : null,
      lastItemCount: typeof sp.lastItemCount === 'number' ? sp.lastItemCount : 0,
    },
    autoPublish: {
      enabled: typeof auto.enabled === 'boolean' ? auto.enabled : true,
      serverSchedulerEnabled: typeof auto.serverSchedulerEnabled === 'boolean' ? auto.serverSchedulerEnabled : true,
      intervalMinutes:
        typeof auto.intervalMinutes === 'number' && auto.intervalMinutes >= 5 && auto.intervalMinutes <= 180
          ? Math.round(auto.intervalMinutes)
          : 15,
      maxItemsPerRun:
        typeof auto.maxItemsPerRun === 'number' && auto.maxItemsPerRun >= 1 && auto.maxItemsPerRun <= 50
          ? Math.round(auto.maxItemsPerRun)
          : 12,
      dailyPublishCap:
        typeof auto.dailyPublishCap === 'number' && auto.dailyPublishCap >= 0 && auto.dailyPublishCap <= 5000
          ? Math.round(auto.dailyPublishCap)
          : 0,
      iraqPriority: typeof auto.iraqPriority === 'boolean' ? auto.iraqPriority : true,
      ratioIraq: typeof auto.ratioIraq === 'number' && auto.ratioIraq >= 0 && auto.ratioIraq <= 100 ? Math.round(auto.ratioIraq) : 50,
      ratioArab: typeof auto.ratioArab === 'number' && auto.ratioArab >= 0 && auto.ratioArab <= 100 ? Math.round(auto.ratioArab) : 30,
      ratioGlobal: typeof auto.ratioGlobal === 'number' && auto.ratioGlobal >= 0 && auto.ratioGlobal <= 100 ? Math.round(auto.ratioGlobal) : 20,
      allowedAutoPublishCategories: Array.isArray(auto.allowedAutoPublishCategories)
        ? (auto.allowedAutoPublishCategories.filter((c) => validCats.has(c)) as NewsCategoryId[])
        : def.autoPublish.allowedAutoPublishCategories,
      autoPublishNormal: typeof auto.autoPublishNormal === 'boolean' ? auto.autoPublishNormal : true,
      requireReviewForSensitive:
        typeof auto.requireReviewForSensitive === 'boolean' ? auto.requireReviewForSensitive : true,
      retryOnAiFailure: typeof auto.retryOnAiFailure === 'boolean' ? auto.retryOnAiFailure : true,
      editorialBalance: typeof auto.editorialBalance === 'boolean' ? auto.editorialBalance : true,
    },
    sources,
    ai: {
      enabled: typeof ai.enabled === 'boolean' ? ai.enabled : true,
      model:
        typeof ai.model === 'string' && NEWS_GEMINI_MODELS.some((m) => m.id === ai.model?.trim())
          ? ai.model.trim()
          : 'gemini-helium',
      fallbackModels: Array.isArray(ai.fallbackModels) && ai.fallbackModels.length > 0
        ? ai.fallbackModels.filter((m) => NEWS_GEMINI_MODELS.some((x) => x.id === m))
        : [...DEFAULT_NEWS_FALLBACK_MODELS],
      lastTestedAt: typeof ai.lastTestedAt === 'string' ? ai.lastTestedAt : null,
      lastTestStatus: ai.lastTestStatus === 'ok' || ai.lastTestStatus === 'error' ? ai.lastTestStatus : 'untested',
      lastTestError: typeof ai.lastTestError === 'string' ? ai.lastTestError : null,
    },
    lastRunAt: typeof obj.lastRunAt === 'string' ? obj.lastRunAt : null,
    lastRunSummary: typeof obj.lastRunSummary === 'string' ? obj.lastRunSummary : null,
    lastRunMetrics: obj.lastRunMetrics && typeof obj.lastRunMetrics === 'object' ? obj.lastRunMetrics : null,
    updatedAt: typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : def.updatedAt,
  };
}

/* ============================================================================
 * IRAQ (Asia/Baghdad, UTC+3, no DST) DATE/TIME HELPERS & STRICT CUTOFF
 * ============================================================================ */

export function formatIraqIso(dateInput: Date | number | string): string | null {
  const ms =
    dateInput instanceof Date
      ? dateInput.getTime()
      : typeof dateInput === 'number'
      ? dateInput
      : Date.parse(dateInput);
  if (!Number.isFinite(ms)) return null;
  // Iraq (Asia/Baghdad) is permanently UTC+03:00 (no DST since 2008)
  const iraqDate = new Date(ms + 3 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${iraqDate.getUTCFullYear()}-${pad(iraqDate.getUTCMonth() + 1)}-${pad(
    iraqDate.getUTCDate()
  )}T${pad(iraqDate.getUTCHours())}:${pad(iraqDate.getUTCMinutes())}:${pad(
    iraqDate.getUTCSeconds()
  )}+03:00`;
}

export function formatIraqDisplay(dateInput: Date | number | string | null | undefined): string {
  if (dateInput == null || dateInput === '') return 'غير متوفر';
  const ms =
    dateInput instanceof Date
      ? dateInput.getTime()
      : typeof dateInput === 'number'
      ? dateInput
      : Date.parse(dateInput);
  if (!Number.isFinite(ms)) return 'تاريخ غير صالح';
  try {
    return new Intl.DateTimeFormat('ar-IQ', {
      timeZone: IRAQ_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms));
  } catch {
    return formatIraqIso(ms) ?? 'تاريخ غير صالح';
  }
}

export function getIraqDateKey(dateInput: Date | number | string): string | null {
  const iso = formatIraqIso(dateInput);
  return iso ? iso.slice(0, 10) : null;
}

export function getIraqNowInfo(nowMs = Date.now()): {
  iso: string;
  display: string;
  dateKey: string;
  ms: number;
} {
  const iso = formatIraqIso(nowMs) ?? new Date(nowMs).toISOString();
  return {
    iso,
    display: formatIraqDisplay(nowMs),
    dateKey: iso.slice(0, 10),
    ms: nowMs,
  };
}

export function resolveCutoffMs(timeFilter: NewsTimeFilterConfig, nowMs = Date.now()): {
  cutoffMs: number;
  cutoffIso: string;
  cutoffDisplay: string;
} {
  // HARD SERVER-SIDE CEILING: Never accept any cutoff older than 24 hours from real current time.
  const hardFloorMs = nowMs - MAX_NEWS_AGE_MS;
  const hours = Math.max(1, Math.min(MAX_NEWS_AGE_HOURS, Math.round(timeFilter.dynamicWindowHours || MAX_NEWS_AGE_HOURS)));
  const rollingCutoffMs = nowMs - hours * 3_600_000;

  if (timeFilter.mode === 'custom' && timeFilter.customCutoffIso?.trim()) {
    const parsed = Date.parse(timeFilter.customCutoffIso);
    if (Number.isFinite(parsed) && parsed <= nowMs) {
      const clampedMs = Math.max(hardFloorMs, parsed);
      return {
        cutoffMs: clampedMs,
        cutoffIso: formatIraqIso(clampedMs) ?? new Date(clampedMs).toISOString(),
        cutoffDisplay:
          clampedMs === hardFloorMs && parsed < hardFloorMs
            ? `آخر ${MAX_NEWS_AGE_HOURS} ساعة (حد إلزامي منذ ${formatIraqDisplay(clampedMs)} بتوقيت العراق)`
            : `${formatIraqDisplay(clampedMs)} بتوقيت العراق`,
      };
    }
  }

  return {
    cutoffMs: rollingCutoffMs,
    cutoffIso: formatIraqIso(rollingCutoffMs) ?? new Date(rollingCutoffMs).toISOString(),
    cutoffDisplay: `آخر ${hours} ساعة (منذ ${formatIraqDisplay(rollingCutoffMs)} بتوقيت العراق)`,
  };
}

export interface PublishTimeDecision {
  accepted: boolean;
  reasonCode: 'ok' | 'missing_date' | 'invalid_date' | 'previous_day' | 'before_cutoff' | 'future_date' | 'exceeds_24h';
  reason: string | null;
  publishedAtIso: string | null;
  publishedAtIraq: string | null;
}

/**
 * STRICT original publish date/time verifier against Iraq time (Asia/Baghdad, UTC+3).
 * - NEVER uses fetchedAt or updatedAt as publishedAt.
 * - Rejects missing or unparseable pubDate.
 * - Rejects implausible future dates (> now + 20 minutes).
 * - ALWAYS rejects any item older than 24 hours from real current server time.
 * - Rejects any item published strictly before the resolved cutoff.
 */
export function evaluateIraqPublishTime(
  rawPublishedAt: string | null | undefined,
  timeFilter: NewsTimeFilterConfig,
  nowMs = Date.now()
): PublishTimeDecision {
  if (!rawPublishedAt || !rawPublishedAt.trim()) {
    return {
      accepted: false,
      reasonCode: 'missing_date',
      reason: 'رُفض الخبر لغياب تاريخ ووقت النشر الأصلي (pubDate).',
      publishedAtIso: null,
      publishedAtIraq: null,
    };
  }

  const pubMs = Date.parse(rawPublishedAt.trim());
  if (!Number.isFinite(pubMs)) {
    return {
      accepted: false,
      reasonCode: 'invalid_date',
      reason: 'رُفض الخبر لأن تاريخ النشر غير صالح أو غير قابل للقراءة.',
      publishedAtIso: null,
      publishedAtIraq: null,
    };
  }

  const publishedAtIso = new Date(pubMs).toISOString();
  const publishedAtIraq = formatIraqIso(pubMs);

  // Reject impossible future timestamps (> 20 min ahead of current clock)
  if (pubMs > nowMs + MAX_FUTURE_SKEW_MS) {
    return {
      accepted: false,
      reasonCode: 'future_date',
      reason: `رُفض الخبر لوجود تاريخ نشر مستقبلي غير موثوق (${formatIraqDisplay(pubMs)}).`,
      publishedAtIso,
      publishedAtIraq,
    };
  }

  // HARD 24-HOUR ENFORCEMENT (cannot be bypassed by any custom cutoff or stale config)
  if (nowMs - pubMs > MAX_NEWS_AGE_MS) {
    const ageHours = Math.round(((nowMs - pubMs) / 3_600_000) * 10) / 10;
    return {
      accepted: false,
      reasonCode: 'exceeds_24h',
      reason: `رُفض الخبر لأن عمره (${ageHours} ساعة) يتجاوز الحد الأقصى المسموح به (${MAX_NEWS_AGE_HOURS} ساعة من النشر الأصلي).`,
      publishedAtIso,
      publishedAtIraq,
    };
  }

  const { cutoffMs } = resolveCutoffMs(timeFilter, nowMs);

  if (pubMs < cutoffMs) {
    return {
      accepted: false,
      reasonCode: 'before_cutoff',
      reason: `رُفض الخبر لأنه منشور عند ${formatIraqDisplay(pubMs)} قبل وقت البداية المحدد (${formatIraqDisplay(cutoffMs)} بتوقيت العراق).`,
      publishedAtIso,
      publishedAtIraq,
    };
  }

  return {
    accepted: true,
    reasonCode: 'ok',
    reason: null,
    publishedAtIso,
    publishedAtIraq,
  };
}

/**
 * Editorial round-robin balancer: interleaves items across categories so
 * politics/security never monopolize the processing queue or public feed.
 */
export function roundRobinBalanceByCategory<T extends { category: string }>(items: T[]): T[] {
  if (items.length <= 2) return [...items];
  // Group while preserving original order inside each category
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const key = item.category || 'society';
    const arr = buckets.get(key) ?? [];
    arr.push(item);
    buckets.set(key, arr);
  }
  // Prefer cultural/knowledge/diverse sections first before politics/security
  const priorityOrder: string[] = [
    'culture', 'literature', 'art', 'science', 'technology', 'sports',
    'economy', 'society', 'education', 'health', 'environment', 'lifestyle',
    'politics', 'security',
  ];
  const keys = Array.from(buckets.keys()).sort((a, b) => {
    const ia = priorityOrder.indexOf(a);
    const ib = priorityOrder.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const result: T[] = [];
  let added = true;
  let round = 0;
  while (added) {
    added = false;
    for (const k of keys) {
      const bucket = buckets.get(k);
      if (bucket && round < bucket.length) {
        result.push(bucket[round]);
        added = true;
      }
    }
    round += 1;
  }
  return result;
}

export function getNewsCategoryLabel(id: string): string {
  return NEWS_CATEGORIES.find((c) => c.id === id)?.labelAr ?? id;
}

export function getNewsSubcategoryLabel(
  categoryId: string,
  subcategoryId: string | null | undefined
): string | null {
  if (!subcategoryId) return null;
  const cat = NEWS_CATEGORIES.find((c) => c.id === categoryId);
  const sub = cat?.subcategories.find((s) => s.id === subcategoryId);
  return sub?.labelAr ?? subcategoryId;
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

export function detectSubcategoryFromText(
  categoryId: NewsCategoryId,
  text: string
): string | null {
  const cat = NEWS_CATEGORIES.find((c) => c.id === categoryId);
  if (!cat || cat.subcategories.length === 0) return null;
  const norm = normalizeArabicText(text);
  let bestId: string | null = null;
  let bestScore = 0;
  for (const sub of cat.subcategories) {
    let score = 0;
    for (const kw of sub.keywords) {
      const nkw = normalizeArabicText(kw);
      if (nkw && norm.includes(nkw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = sub.id;
    }
  }
  return bestScore > 0 ? bestId : null;
}

export interface CoverageDecision {
  decision: 'allow' | 'review' | 'reject';
  reason: string | null;
}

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

  if (meta.countryCode && cov.excludedCountries.includes(meta.countryCode.toUpperCase())) {
    return { decision: 'reject', reason: `الدولة مستبعدة من نطاق التغطية (${getCountryNameAr(meta.countryCode)}).` };
  }

  if (!cov.enabledCategories.includes(meta.category)) {
    return { decision: 'reject', reason: `التصنيف «${getNewsCategoryLabel(meta.category)}» معطّل حالياً.` };
  }

  if (!meta.countryCode || meta.region === 'unknown') {
    return cov.uncertainLocationPolicy === 'reject'
      ? { decision: 'reject', reason: 'لم يُتحقق من الموقع الجغرافي للخبر.' }
      : { decision: 'review', reason: 'الموقع الجغرافي للخبر غير مؤكد ويحتاج مراجعة بشرية.' };
  }

  if (!cov.scopes.includes(meta.region)) {
    return {
      decision: 'reject',
      reason: `نطاق الخبر (${meta.region === 'iraq' ? 'العراق' : meta.region === 'arab' ? 'عربي' : 'عالمي'}) خارج النطاق الجغرافي المختار.`,
    };
  }

  if (cov.allowedCountries.length > 0 && !cov.allowedCountries.includes(meta.countryCode.toUpperCase())) {
    return {
      decision: 'reject',
      reason: `الدولة (${getCountryNameAr(meta.countryCode)}) غير مدرجة ضمن الدول المسموح بنشر أخبارها.`,
    };
  }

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

export function normalizeCanonicalUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      if (/^(utm_|fbclid|gclid|ref|mc_)/i.test(key)) {
        u.searchParams.delete(key);
      }
    }
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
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

const BREAKING_KEYWORDS = [
  'عاجل', 'الآن', 'تحديث عاجل', 'نبأ عاجل', 'انفجار', 'زلزال', 'استهداف',
  'إعلان رسمي', 'بيان عاجل', 'قرار حكومي عاجل', 'breaking', 'urgent',
];

export function detectBreakingNews(title: string, summary = ''): boolean {
  const norm = normalizeArabicText(`${title} ${summary}`);
  return BREAKING_KEYWORDS.some((kw) => norm.includes(normalizeArabicText(kw)));
}

export function computeNewsImportanceScore(item: {
  region: NewsGeoScope | 'unknown';
  isBreaking?: boolean;
  publishedAt: string;
  additionalSourcesCount?: number;
  sourcePriority?: number;
  category: NewsCategoryId;
}, nowMs = Date.now()): number {
  let score = 0;
  // Iraq priority bonus
  if (item.region === 'iraq') score += 45;
  else if (item.region === 'arab') score += 25;
  else score += 12;

  // Breaking news boost
  if (item.isBreaking) score += 40;

  // Multi-source corroboration boost
  if (item.additionalSourcesCount && item.additionalSourcesCount > 0) {
    score += Math.min(25, item.additionalSourcesCount * 8);
  }

  // Source priority bonus (1 = highest)
  if (item.sourcePriority === 1) score += 12;
  else if (item.sourcePriority === 2) score += 6;

  // Cultural/literary balance slight bonus for ALMASAHA identity
  if (item.category === 'culture' || item.category === 'literature' || item.category === 'science') {
    score += 6;
  }

  // Recency decay (up to +30 for news in last hour)
  const pubMs = Date.parse(item.publishedAt) || nowMs;
  const ageHours = Math.max(0, (nowMs - pubMs) / 3_600_000);
  score += Math.max(0, Math.round(30 - ageHours * 2));

  return Math.min(160, Math.max(1, score));
}

export function prioritizeNewsQueue<
  T extends {
    region: NewsGeoScope | 'unknown';
    isBreaking?: boolean;
    importanceScore?: number;
    publishedAt: string;
    category: string;
  }
>(items: T[], iraqPriority = true, balanceCategories = true): T[] {
  const sorted = [...items].sort((a, b) => {
    const breakDiff = (b.isBreaking ? 1 : 0) - (a.isBreaking ? 1 : 0);
    if (breakDiff !== 0) return breakDiff;
    if (iraqPriority) {
      const regScore = (r: string) => (r === 'iraq' ? 3 : r === 'arab' ? 2 : 1);
      const rDiff = regScore(b.region) - regScore(a.region);
      if (rDiff !== 0) return rDiff;
    }
    const impDiff = (b.importanceScore ?? 0) - (a.importanceScore ?? 0);
    if (Math.abs(impDiff) >= 12) return impDiff;
    return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
  return balanceCategories ? roundRobinBalanceByCategory(sorted) : sorted;
}
