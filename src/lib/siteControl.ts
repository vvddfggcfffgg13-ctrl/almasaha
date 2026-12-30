/**
 * Central Site Control registry for ALMASAHA | مجلة المساحة.
 * Allows Founder to independently toggle BOTH:
 *  - `sectionEnabled`: whether the entire section/route is accessible to visitors
 *  - `buttonVisible`: whether navigation buttons/links/shortcuts/cards pointing to it are shown
 *
 * New buttons or sections can be added to SITE_CONTROL_ITEMS and will immediately
 * become manageable from the Admin Site Control panel with zero extra UI work.
 */

export type SiteControlId =
  | 'news'
  | 'articles'
  | 'categories'
  | 'poetry'
  | 'iraqi_poetry'
  | 'poets'
  | 'figures'
  | 'podcasts'
  | 'audio'
  | 'videos'
  | 'authors'
  | 'library'
  | 'search'
  | 'ask'
  | 'smart_editor'
  | 'submit_poem'
  | 'join'
  | 'about'
  | 'founder'
  | 'editorial_board'
  | 'contact'
  | 'policies'
  | 'newsletter';

export type SiteControlGroup = 'main' | 'media' | 'participation' | 'magazine' | 'tools';

export interface SiteControlDefinition {
  id: SiteControlId;
  label: string;
  description: string;
  group: SiteControlGroup;
  routes: string[];
  hasSection: boolean;
  defaultSectionEnabled: boolean;
  defaultButtonVisible: boolean;
  /** True for features that are only shown inside admin/founder surfaces */
  founderTool?: boolean;
}

export interface SiteControlItemState {
  sectionEnabled: boolean;
  buttonVisible: boolean;
}

export interface SiteControlConfig {
  version: 1;
  items: Record<SiteControlId, SiteControlItemState>;
  updatedAt: string;
}

export const SITE_CONTROL_GROUPS: Array<{ id: SiteControlGroup; label: string }> = [
  { id: 'main', label: 'الأقسام الرئيسية والقراءة' },
  { id: 'media', label: 'الصوتيات والبودكاست والمرئيات' },
  { id: 'tools', label: 'البحث والمساعد والأدوات الذكية' },
  { id: 'participation', label: 'المشاركة والتفاعل' },
  { id: 'magazine', label: 'صفحات المجلة والسياسات' },
];

export const SITE_CONTROL_ITEMS: readonly SiteControlDefinition[] = [
  {
    id: 'news',
    label: 'الأخبار (ALMASAHA NEWS)',
    description: 'غرفة الأخبار المستقلة المساران /news و /news/:slug — لا تظهر في الصفحة الرئيسية.',
    group: 'main',
    routes: ['/news'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'articles',
    label: 'المقالات والمواد التحريرية',
    description: 'عرض المقالات في الصفحة الرئيسية وفتح مسارات /article/:slug.',
    group: 'main',
    routes: ['/article'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'categories',
    label: 'الأقسام التحريرية',
    description: 'زر وصفحة الأقسام /categories ومسارات /category/:slug وبطاقات الأقسام بالرئيسية.',
    group: 'main',
    routes: ['/categories', '/category'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'poetry',
    label: 'الشعر الفصيح',
    description: 'زر وديوان الشعر الفصيح /poetry ورفوف الشعر في الصفحة الرئيسية.',
    group: 'main',
    routes: ['/poetry'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'iraqi_poetry',
    label: 'الشعر الشعبي العراقي',
    description: 'زر وديوان الشعر الشعبي العراقي /iraqi-poetry وبطاقته في الصفحة الرئيسية.',
    group: 'main',
    routes: ['/iraqi-poetry'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'poets',
    label: 'موسوعة الشعراء',
    description: 'القسم المستقل لموسوعة شعراء العرب والعراق والعالم /poets وصفحاتهم /poet/:slug.',
    group: 'main',
    routes: ['/poets', '/poet'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'figures',
    label: 'موسوعة الشخصيات',
    description: 'الموسوعة الشاملة للشخصيات العراقية والعربية والعالمية /figures وصفحاتهم /figure/:slug.',
    group: 'main',
    routes: ['/figures', '/figure'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'authors',
    label: 'الكتّاب والشعراء',
    description: 'زر وصفحة الكتّاب /authors وملفاتهم /author/:slug وقسمهم بالرئيسية.',
    group: 'main',
    routes: ['/authors', '/author'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'podcasts',
    label: 'البودكاست',
    description: 'زر وصفحة البودكاست /podcasts والحلقات /podcast/:slug وقسمها بالرئيسية.',
    group: 'media',
    routes: ['/podcasts', '/podcast'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'audio',
    label: 'الأغاني والشعر الصوتي',
    description: 'زر وصفحة الصوتيات /audio والتفاصيل /audio/:slug وقسمها بالرئيسية.',
    group: 'media',
    routes: ['/audio'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'videos',
    label: 'المرئيات والفيديو',
    description: 'زر وصفحة المرئيات /videos والتفاصيل /video/:slug وقسمها بالرئيسية.',
    group: 'media',
    routes: ['/videos', '/video'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'library',
    label: 'مكتبتي',
    description: 'زر وصفحة المواد المحفوظة وقوائم القراءة الخاصة /library.',
    group: 'tools',
    routes: ['/library'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'search',
    label: 'البحث في الأرشيف',
    description: 'أزرار البحث في الشريط العلوي والسفلي والجانبي وصفحة /search.',
    group: 'tools',
    routes: ['/search'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'ask',
    label: 'المساعد (اسأل المساحة)',
    description: 'زر المساعد العائم ورابط القائمة وصفحة /ask (يعمل بجانب إعداد المساعد في الذكاء الاصطناعي).',
    group: 'tools',
    routes: ['/ask'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'smart_editor',
    label: 'زر المحرر الذكي',
    description: 'إظهار أو إخفاء اختصار المحرر الذكي داخل لوحة الإدارة (يبقى متاحاً للمؤسس الأعلى عبر التحكم المباشر).',
    group: 'tools',
    routes: ['/admin?tab=smart-editor'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
    founderTool: true,
  },
  {
    id: 'submit_poem',
    label: 'قدّم قصيدتك',
    description: 'زر وصفحة إرسال القصائد /submit-poem.',
    group: 'participation',
    routes: ['/submit-poem'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'join',
    label: 'انضم إلى المساحة',
    description: 'زر وصفحة التقديم للكتّاب والمحررين والمتطوعين /join.',
    group: 'participation',
    routes: ['/join'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'newsletter',
    label: 'النشرة البريدية',
    description: 'قسم الاشتراك بالنشرة الأسبوعية في الصفحة الرئيسية.',
    group: 'participation',
    routes: [],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'about',
    label: 'من نحن',
    description: 'رابط وصفحة التعريف بالمجلة /about.',
    group: 'magazine',
    routes: ['/about'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'founder',
    label: 'المؤسس والمدير',
    description: 'رابط وصفحة المؤسس /founder.',
    group: 'magazine',
    routes: ['/founder'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'editorial_board',
    label: 'هيئة التحرير',
    description: 'رابط وصفحة هيئة التحرير /editorial-board وقسمها بالرئيسية.',
    group: 'magazine',
    routes: ['/editorial-board'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'contact',
    label: 'اتصل بنا',
    description: 'رابط وصفحة التواصل الرسمي /contact.',
    group: 'magazine',
    routes: ['/contact'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
  {
    id: 'policies',
    label: 'السياسات (النشر والخصوصية والشروط)',
    description: 'روابط وصفحات /editorial-policy و /privacy و /terms.',
    group: 'magazine',
    routes: ['/editorial-policy', '/privacy', '/terms'],
    hasSection: true,
    defaultSectionEnabled: true,
    defaultButtonVisible: true,
  },
];

export function createDefaultSiteControlConfig(): SiteControlConfig {
  const items = {} as Record<SiteControlId, SiteControlItemState>;
  for (const def of SITE_CONTROL_ITEMS) {
    items[def.id] = {
      sectionEnabled: def.defaultSectionEnabled,
      buttonVisible: def.defaultButtonVisible,
    };
  }
  return {
    version: 1,
    items,
    updatedAt: new Date(0).toISOString(),
  };
}

export function normalizeSiteControlConfig(raw: unknown): SiteControlConfig {
  const fallback = createDefaultSiteControlConfig();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }
  const obj = raw as Partial<SiteControlConfig>;
  const rawItems =
    obj.items && typeof obj.items === 'object' && !Array.isArray(obj.items)
      ? (obj.items as Record<string, Partial<SiteControlItemState> | undefined>)
      : {};

  for (const def of SITE_CONTROL_ITEMS) {
    const entry = rawItems[def.id];
    if (entry && typeof entry === 'object') {
      fallback.items[def.id] = {
        sectionEnabled:
          typeof entry.sectionEnabled === 'boolean'
            ? entry.sectionEnabled
            : def.defaultSectionEnabled,
        buttonVisible:
          typeof entry.buttonVisible === 'boolean'
            ? entry.buttonVisible
            : def.defaultButtonVisible,
      };
    }
  }

  fallback.updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt ? obj.updatedAt : fallback.updatedAt;
  return fallback;
}

export function isSectionEnabled(config: SiteControlConfig, id: SiteControlId): boolean {
  return config.items[id]?.sectionEnabled !== false;
}

export function isButtonVisible(config: SiteControlConfig, id: SiteControlId): boolean {
  const entry = config.items[id];
  if (!entry) return true;
  // If an entire section is disabled, its navigation buttons must also be hidden from visitors
  return entry.sectionEnabled !== false && entry.buttonVisible !== false;
}

export function setAllSiteControlVisibility(
  config: SiteControlConfig,
  visible: boolean
): SiteControlConfig {
  const next = normalizeSiteControlConfig(config);
  for (const def of SITE_CONTROL_ITEMS) {
    next.items[def.id] = {
      sectionEnabled: visible,
      buttonVisible: visible,
    };
  }
  next.updatedAt = new Date().toISOString();
  return next;
}
