import type { ArticleBlock, ContentKind } from '../types/database';

export type EditorialTemplateKind =
  | 'journalistic'
  | 'thought'
  | 'cultural'
  | 'analytical'
  | 'poem'
  | 'literary'
  | 'interview'
  | 'investigation'
  | 'quote'
  | 'feature';

export type TemplateLayoutMode =
  | 'classic'
  | 'split_hero'
  | 'centered_editorial'
  | 'magazine_feature'
  | 'poetry_minimal'
  | 'interview_qa'
  | 'broadsheet';

export type TemplateHeroPosition =
  | 'top_full'
  | 'top_contained'
  | 'side_split'
  | 'overlay'
  | 'below_title'
  | 'none';

export type TemplateHeroAspect = '16/9' | '16/10' | '4/3' | '3/4' | 'auto';
export type TemplateTextAlign = 'right' | 'center';
export type TemplateTitleSize = 'compact' | 'normal' | 'large' | 'display';
export type TemplateTitleWeight = 'semibold' | 'bold' | 'extrabold';
export type TemplateBylineStyle = 'inline' | 'editorial_bar' | 'centered';
export type TemplateTextWidth = 'narrow' | 'comfortable' | 'wide';
export type TemplateFontFamily = 'default' | 'serif_display' | 'poetry' | 'sans';
export type TemplateBodyFontSize = 'sm' | 'base' | 'lg';
export type TemplateLineHeight = 'normal' | 'relaxed' | 'loose';
export type TemplateBackgroundTone = 'paper' | 'surface' | 'warm_sand' | 'cool_mist' | 'dark_ink' | 'custom';
export type TemplateDividerStyle = 'hairline' | 'double' | 'ornament' | 'none';
export type TemplatePaddingScale = 'compact' | 'normal' | 'airy';
export type TemplateCardRadius = 'none' | 'md' | 'lg' | 'xl';

export type TemplateElementKey = 'kicker' | 'title' | 'subtitle' | 'meta' | 'hero' | 'body';

export interface EditorialTemplateStarterBlock {
  block_type: ArticleBlock['block_type'];
  content: ArticleBlock['content'];
}

export interface EditorialTemplateConfig {
  id: string;
  name: string;
  description: string;
  contentKind: EditorialTemplateKind;
  targetKind: ContentKind | 'all';
  isBuiltin: boolean;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;

  // Layout & Structure
  layout: TemplateLayoutMode;
  heroPosition: TemplateHeroPosition;
  heroAspect: TemplateHeroAspect;
  elementOrder: TemplateElementKey[];

  // Typography & Header
  titleAlign: TemplateTextAlign;
  titleSize: TemplateTitleSize;
  titleWeight: TemplateTitleWeight;
  fontFamily: TemplateFontFamily;
  bodyFontSize: TemplateBodyFontSize;
  lineHeight: TemplateLineHeight;

  // Visibility & Brand Identity
  showSubtitle: boolean;
  showExcerpt: boolean;
  showCategory: boolean;
  showByline: boolean;
  showDate: boolean;
  showLogoMark: boolean;
  bylineStyle: TemplateBylineStyle;

  // Width, Color, Spacing & Visual Language
  textWidth: TemplateTextWidth;
  backgroundTone: TemplateBackgroundTone;
  customBgColor: string;
  textColor: string;
  accentColor: string;
  dividerStyle: TemplateDividerStyle;
  paddingScale: TemplatePaddingScale;
  cardRadius: TemplateCardRadius;

  // Optional starter scaffold for NEW/EMPTY drafts (applied only on explicit editor request)
  starterBlocks?: EditorialTemplateStarterBlock[];
}

export const TEMPLATE_KIND_LABELS: Record<EditorialTemplateKind, string> = {
  journalistic: 'مقال صحفي',
  thought: 'مقال فكري',
  cultural: 'مقال ثقافي',
  analytical: 'مقال تحليلي',
  poem: 'قصيدة',
  literary: 'نص أدبي',
  interview: 'حوار / مقابلة',
  investigation: 'تحقيق / تقرير',
  quote: 'اقتباس / نص قصير',
  feature: 'ملف / مقالة كبرى',
};

export const TEMPLATE_LAYOUT_LABELS: Record<TemplateLayoutMode, string> = {
  classic: 'كلاسيكي متوازن',
  split_hero: 'صورة جانبية وعنوان',
  centered_editorial: 'تحريري متوسط',
  magazine_feature: 'واجهة مجلة كبرى',
  poetry_minimal: 'ديوان شعري هادئ',
  interview_qa: 'حوار ومقابلة',
  broadsheet: 'جريدة عريضة (Broadsheet)',
};

export const TEMPLATE_HERO_POSITION_LABELS: Record<TemplateHeroPosition, string> = {
  below_title: 'أسفل العنوان',
  top_full: 'أعلى الصفحة بعرض كامل',
  top_contained: 'أعلى الصفحة داخل الإطار',
  side_split: 'بجانب العنوان',
  overlay: 'خلفية للعنوان',
  none: 'بدون صورة رئيسية',
};

export const TEMPLATE_ELEMENT_LABELS: Record<TemplateElementKey, string> = {
  kicker: 'التصنيف والشارة التحريرية',
  title: 'العنوان الرئيسي',
  subtitle: 'العنوان الفرعي / التقديم',
  meta: 'بيانات الكاتب والتاريخ',
  hero: 'الصورة الرئيسية',
  body: 'متن المادة / الأبيات',
};

export const TEMPLATE_BG_TONE_PRESETS: Record<
  Exclude<TemplateBackgroundTone, 'custom'>,
  { label: string; bg: string; fg: string; muted: string }
> = {
  paper: {
    label: 'ورق المجلة',
    bg: 'var(--bg-canvas)',
    fg: 'var(--text-ink)',
    muted: 'var(--text-muted)',
  },
  surface: {
    label: 'صفحة نقية',
    bg: 'var(--bg-surface)',
    fg: 'var(--text-ink)',
    muted: 'var(--text-muted)',
  },
  warm_sand: {
    label: 'ورق عاجي دافئ',
    bg: '#F7F3EA',
    fg: '#1C1917',
    muted: '#57534E',
  },
  cool_mist: {
    label: 'ضباب أزرق هادئ',
    bg: '#F0F4F8',
    fg: '#0F172A',
    muted: '#475569',
  },
  dark_ink: {
    label: 'حبر ليلي',
    bg: '#121316',
    fg: '#F5F5F4',
    muted: '#A8A29E',
  },
};

export const DEFAULT_ELEMENT_ORDER: TemplateElementKey[] = [
  'kicker',
  'title',
  'subtitle',
  'meta',
  'hero',
  'body',
];

const BUILTIN_STAMP = '2026-01-01T00:00:00.000Z';

/**
 * 10 curated, ready-made ALMASAHA editorial templates.
 * Read-only reference library: applying any template ALWAYS clones an independent snapshot.
 */
export const BUILTIN_EDITORIAL_TEMPLATES: readonly EditorialTemplateConfig[] = [
  {
    id: 'tpl-builtin-journalistic',
    name: 'المقال الصحفي الرصين',
    description: 'تصميم واضح بمحاذاة يمنى وصورة عريضة أسفل العنوان وميتا تحريرية مباشرة.',
    contentKind: 'journalistic',
    targetKind: 'article',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'classic',
    heroPosition: 'below_title',
    heroAspect: '16/9',
    elementOrder: ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'],
    titleAlign: 'right',
    titleSize: 'large',
    titleWeight: 'bold',
    fontFamily: 'sans',
    bodyFontSize: 'base',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: false,
    bylineStyle: 'editorial_bar',
    textWidth: 'comfortable',
    backgroundTone: 'surface',
    customBgColor: '#FFFFFF',
    textColor: '',
    accentColor: '',
    dividerStyle: 'hairline',
    paddingScale: 'normal',
    cardRadius: 'lg',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'افتتاحية خبرية تلخّص الحدث أو القضية الأساسية في سطرين واضحين.' } },
      { block_type: 'heading2', content: { text: 'الخلفية والسياق' } },
      { block_type: 'paragraph', content: { text: 'اعرض الوقائع والتفاصيل الموثقة بالتدرّج الزمني أو الموضوعي.' } },
      { block_type: 'quote', content: { text: 'اقتباس محوري أو تصريح بارز يضيف عمقاً للقراءة.', attribution: 'المصدر أو المتحدث' } },
      { block_type: 'heading2', content: { text: 'القراءة والتحليل' } },
      { block_type: 'paragraph', content: { text: 'اختم برؤية متوازنة توضح الدلالات والخطوات المقبلة.' } },
    ],
  },
  {
    id: 'tpl-builtin-thought',
    name: 'المقال الفكري والفلسفي',
    description: 'قراءة تأملية متوسطة بإيقاع طباعي هادئ، عرض مريح للسطر، وفواصل ناعمة.',
    contentKind: 'thought',
    targetKind: 'article',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'centered_editorial',
    heroPosition: 'below_title',
    heroAspect: '16/10',
    elementOrder: ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'],
    titleAlign: 'center',
    titleSize: 'display',
    titleWeight: 'bold',
    fontFamily: 'serif_display',
    bodyFontSize: 'lg',
    lineHeight: 'loose',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'narrow',
    backgroundTone: 'warm_sand',
    customBgColor: '#F7F3EA',
    textColor: '',
    accentColor: '#7C2D12',
    dividerStyle: 'ornament',
    paddingScale: 'airy',
    cardRadius: 'md',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'سؤال افتتاحي يضع القارئ في قلب الإشكالية الفكرية.' } },
      { block_type: 'heading2', content: { text: 'المحور الأول: جذور الفكرة' } },
      { block_type: 'paragraph', content: { text: 'طوّر الفكرة ببرهنة هادئة واستشهادات دقيقة.' } },
      { block_type: 'divider', content: {} },
      { block_type: 'heading2', content: { text: 'المحور الثاني: أفق المعنى' } },
      { block_type: 'paragraph', content: { text: 'اربط التأمل النظري بواقع الإنسان المعاصر.' } },
    ],
  },
  {
    id: 'tpl-builtin-cultural',
    name: 'المقال الثقافي والفني',
    description: 'توزيع مجلات ثقافية عالمية يوازن بين الصورة الرئيسية والعنوان الأنيق والهوامش الرحبة.',
    contentKind: 'cultural',
    targetKind: 'article',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'split_hero',
    heroPosition: 'side_split',
    heroAspect: '4/3',
    elementOrder: ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'],
    titleAlign: 'right',
    titleSize: 'large',
    titleWeight: 'bold',
    fontFamily: 'default',
    bodyFontSize: 'base',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'inline',
    textWidth: 'comfortable',
    backgroundTone: 'surface',
    customBgColor: '#FFFFFF',
    textColor: '',
    accentColor: '',
    dividerStyle: 'hairline',
    paddingScale: 'airy',
    cardRadius: 'xl',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'مدخل وصفي للمشهد الثقافي أو العمل الفني موضع القراءة.' } },
      { block_type: 'heading3', content: { text: 'الجماليات والسياق' } },
      { block_type: 'paragraph', content: { text: 'تناول اللغة البصرية أو السردية وأثرها في المتلقي.' } },
    ],
  },
  {
    id: 'tpl-builtin-analytical',
    name: 'المقال التحليلي والدراسات',
    description: 'قالب جريدة عريضة (Broadsheet) بخطوط مزدوجة ومحتوى منظّم للعناوين الفرعية والمراجع.',
    contentKind: 'analytical',
    targetKind: 'investigation',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'broadsheet',
    heroPosition: 'top_contained',
    heroAspect: '16/9',
    elementOrder: ['hero', 'kicker', 'title', 'subtitle', 'meta', 'body'],
    titleAlign: 'right',
    titleSize: 'display',
    titleWeight: 'extrabold',
    fontFamily: 'serif_display',
    bodyFontSize: 'base',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: false,
    bylineStyle: 'editorial_bar',
    textWidth: 'comfortable',
    backgroundTone: 'cool_mist',
    customBgColor: '#F0F4F8',
    textColor: '',
    accentColor: '#1E3A8A',
    dividerStyle: 'double',
    paddingScale: 'normal',
    cardRadius: 'none',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'خلاصة تنفيذية تحدّد الفرضية الرئيسية للتحليل.' } },
      { block_type: 'heading2', content: { text: '1. المعطيات والمؤشرات' } },
      { block_type: 'list', content: { ordered: false, items: ['المؤشر الأول', 'المؤشر الثاني', 'المؤشر الثالث'] } },
      { block_type: 'heading2', content: { text: '2. تحليل السيناريوهات' } },
      { block_type: 'paragraph', content: { text: 'قارن بين المسارات المحتملة استناداً إلى الأدلة الموثقة.' } },
      { block_type: 'callout', content: { title: 'خلاصة تحليلية', text: 'فكرة ختامية مركّزة تساعد القارئ على تذكّر جوهر الدراسة.' } },
    ],
  },
  {
    id: 'tpl-builtin-poem',
    name: 'ديوان القصيدة الهادئ',
    description: 'تصميم أدبي صافي للقصائد العمودية والحرة والشعر الشعبي العراقي يحفظ إيقاع الأبيات.',
    contentKind: 'poem',
    targetKind: 'poem',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'poetry_minimal',
    heroPosition: 'below_title',
    heroAspect: '16/10',
    elementOrder: ['kicker', 'title', 'meta', 'hero', 'body'],
    titleAlign: 'center',
    titleSize: 'display',
    titleWeight: 'bold',
    fontFamily: 'poetry',
    bodyFontSize: 'lg',
    lineHeight: 'loose',
    showSubtitle: false,
    showExcerpt: false,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'narrow',
    backgroundTone: 'warm_sand',
    customBgColor: '#F7F3EA',
    textColor: '',
    accentColor: '#92400E',
    dividerStyle: 'ornament',
    paddingScale: 'airy',
    cardRadius: 'lg',
  },
  {
    id: 'tpl-builtin-literary',
    name: 'النص الأدبي والسردي',
    description: 'مساحة قراءة حميمية للقصة القصيرة والرسائل الأدبية واليوميات بهوامش واسعة.',
    contentKind: 'literary',
    targetKind: 'article',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'centered_editorial',
    heroPosition: 'top_contained',
    heroAspect: '16/10',
    elementOrder: ['kicker', 'title', 'meta', 'hero', 'body'],
    titleAlign: 'center',
    titleSize: 'large',
    titleWeight: 'semibold',
    fontFamily: 'poetry',
    bodyFontSize: 'lg',
    lineHeight: 'loose',
    showSubtitle: true,
    showExcerpt: false,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'narrow',
    backgroundTone: 'paper',
    customBgColor: '#FAF9F6',
    textColor: '',
    accentColor: '',
    dividerStyle: 'ornament',
    paddingScale: 'airy',
    cardRadius: 'xl',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'ابدأ المشهد الأول بنبرة هادئة تُشعر القارئ بإيقاع النص.' } },
      { block_type: 'divider', content: {} },
      { block_type: 'paragraph', content: { text: 'واصل السرد مع ترك مساحات تنفّس بين المقاطع.' } },
    ],
  },
  {
    id: 'tpl-builtin-interview',
    name: 'الحوار والمقابلة التحريرية',
    description: 'واجهة منقسقة تبرز الضيف مع تنسيق مريح لتبادل الأسئلة والإجابات والاقتباسات البارزة.',
    contentKind: 'interview',
    targetKind: 'dialogue',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'interview_qa',
    heroPosition: 'side_split',
    heroAspect: '3/4',
    elementOrder: ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'],
    titleAlign: 'right',
    titleSize: 'large',
    titleWeight: 'bold',
    fontFamily: 'default',
    bodyFontSize: 'base',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'editorial_bar',
    textWidth: 'comfortable',
    backgroundTone: 'surface',
    customBgColor: '#FFFFFF',
    textColor: '',
    accentColor: '#3730A3',
    dividerStyle: 'hairline',
    paddingScale: 'normal',
    cardRadius: 'lg',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'تمهيد موجز يعرّف بالضيف ومنجزه ومحاور الحوار.' } },
      { block_type: 'heading3', content: { text: '■ السؤال الأول: كيف بدأت الرحلة؟' } },
      { block_type: 'paragraph', content: { text: 'نص إجابة الضيف الكاملة بأمانة وتحرير رصين.' } },
      { block_type: 'quote', content: { text: 'مقولة دالة من قلب الحوار تستحق الإبراز.', attribution: 'الضيف' } },
      { block_type: 'heading3', content: { text: '■ السؤال الثاني: ما التحدي الأبرز اليوم؟' } },
      { block_type: 'paragraph', content: { text: 'نص إجابة الضيف.' } },
    ],
  },
  {
    id: 'tpl-builtin-investigation',
    name: 'التحقيق والتقرير الميداني',
    description: 'قالب ملفات كبرى بصورة غلاف واسعة وعنوان بارز مدمج يليق بالتحقيقات المعمّقة.',
    contentKind: 'investigation',
    targetKind: 'investigation',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'magazine_feature',
    heroPosition: 'overlay',
    heroAspect: '16/9',
    elementOrder: ['hero', 'kicker', 'title', 'subtitle', 'meta', 'body'],
    titleAlign: 'center',
    titleSize: 'display',
    titleWeight: 'extrabold',
    fontFamily: 'serif_display',
    bodyFontSize: 'base',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'wide',
    backgroundTone: 'surface',
    customBgColor: '#FFFFFF',
    textColor: '',
    accentColor: '#065F46',
    dividerStyle: 'double',
    paddingScale: 'airy',
    cardRadius: 'lg',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'مقدمة تحقيقية ترسم السؤال الرئيسي وتوضح أهمية القضية.' } },
      { block_type: 'heading2', content: { text: 'المحطة الأولى: الشهادات الميدانية' } },
      { block_type: 'paragraph', content: { text: 'اعرض ما رصدته بالأسماء أو التوصيفات الدقيقة والتواريخ.' } },
      { block_type: 'image', content: { url: '', caption: 'توثيق بصري للموقع أو الحدث.' } },
      { block_type: 'heading2', content: { text: 'المحطة الثانية: الوثائق والأرقام' } },
      { block_type: 'callout', content: { title: 'ملاحظة منهجية', text: 'وضّح آلية التحقق والمصادر المعتمدة في التقرير.' } },
    ],
  },
  {
    id: 'tpl-builtin-quote',
    name: 'اقتباس ونص قصير',
    description: 'تصميم بطاقة ليلية مركّزة للشذرات والاقتباسات والنصوص القصيرة عالية الأثر.',
    contentKind: 'quote',
    targetKind: 'all',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'poetry_minimal',
    heroPosition: 'none',
    heroAspect: 'auto',
    elementOrder: ['kicker', 'title', 'body', 'meta'],
    titleAlign: 'center',
    titleSize: 'large',
    titleWeight: 'semibold',
    fontFamily: 'poetry',
    bodyFontSize: 'lg',
    lineHeight: 'loose',
    showSubtitle: false,
    showExcerpt: false,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'narrow',
    backgroundTone: 'dark_ink',
    customBgColor: '#121316',
    textColor: '#F5F5F4',
    accentColor: '#D4A373',
    dividerStyle: 'ornament',
    paddingScale: 'airy',
    cardRadius: 'xl',
    starterBlocks: [
      { block_type: 'quote', content: { text: 'اكتب الشذرة أو الاقتباس المركّز هنا.', attribution: 'القائل أو المصدر' } },
    ],
  },
  {
    id: 'tpl-builtin-feature',
    name: 'ملف خاص — واجهة المساحة',
    description: 'تصميم مجلة فاخرة بصورة كاملة العرض وهوية المساحة البارزة للملفات التحريرية الجامعة.',
    contentKind: 'feature',
    targetKind: 'dossier',
    isBuiltin: true,
    createdAt: BUILTIN_STAMP,
    updatedAt: BUILTIN_STAMP,
    layout: 'magazine_feature',
    heroPosition: 'top_full',
    heroAspect: '16/9',
    elementOrder: ['kicker', 'title', 'subtitle', 'meta', 'hero', 'body'],
    titleAlign: 'center',
    titleSize: 'display',
    titleWeight: 'extrabold',
    fontFamily: 'serif_display',
    bodyFontSize: 'lg',
    lineHeight: 'relaxed',
    showSubtitle: true,
    showExcerpt: true,
    showCategory: true,
    showByline: true,
    showDate: true,
    showLogoMark: true,
    bylineStyle: 'centered',
    textWidth: 'wide',
    backgroundTone: 'paper',
    customBgColor: '#F8F7F4',
    textColor: '',
    accentColor: '',
    dividerStyle: 'double',
    paddingScale: 'airy',
    cardRadius: 'lg',
    starterBlocks: [
      { block_type: 'paragraph', content: { text: 'افتتاحية الملف الخاص: لماذا نفتح هذه القضية الآن؟' } },
      { block_type: 'heading2', content: { text: 'خريطة الملف ومحاوره' } },
      { block_type: 'list', content: { ordered: true, items: ['المحور الأول', 'المحور الثاني', 'المحور الثالث'] } },
      { block_type: 'divider', content: {} },
      { block_type: 'paragraph', content: { text: 'ابدأ نص المحور الأول هنا.' } },
    ],
  },
];

export function cloneTemplateSnapshot(
  template: EditorialTemplateConfig,
  overrides?: Partial<EditorialTemplateConfig>
): EditorialTemplateConfig {
  const safeOrder = Array.isArray(template.elementOrder) && template.elementOrder.length > 0
    ? [...template.elementOrder]
    : [...DEFAULT_ELEMENT_ORDER];
  const safeBlocks = Array.isArray(template.starterBlocks)
    ? template.starterBlocks.map((b) => ({
        block_type: b.block_type,
        content: {
          ...b.content,
          items: Array.isArray(b.content?.items) ? [...b.content.items] : b.content?.items,
        },
      }))
    : undefined;

  return {
    ...template,
    ...overrides,
    elementOrder: overrides?.elementOrder ? [...overrides.elementOrder] : safeOrder,
    starterBlocks: overrides?.starterBlocks
      ? overrides.starterBlocks.map((b) => ({
          block_type: b.block_type,
          content: {
            ...b.content,
            items: Array.isArray(b.content?.items) ? [...b.content.items] : b.content?.items,
          },
        }))
      : safeBlocks,
  };
}

export function createBlankCustomTemplate(
  kind: EditorialTemplateKind = 'cultural',
  authorId?: string | null
): EditorialTemplateConfig {
  const now = new Date().toISOString();
  const base = BUILTIN_EDITORIAL_TEMPLATES.find((t) => t.contentKind === kind) ?? BUILTIN_EDITORIAL_TEMPLATES[0];
  return cloneTemplateSnapshot(base, {
    id: `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `قالب مخصّص (${TEMPLATE_KIND_LABELS[kind]})`,
    description: 'قالب مصمّم داخل استوديو القوالب في مجلة المساحة.',
    isBuiltin: false,
    createdBy: authorId ?? null,
    createdAt: now,
    updatedAt: now,
  });
}

export function getTemplateSurfaceStyles(tpl: EditorialTemplateConfig): {
  bg: string;
  fg: string;
  muted: string;
  accent: string;
  isDark: boolean;
} {
  if (tpl.backgroundTone === 'custom') {
    const bg = tpl.customBgColor || '#FFFFFF';
    const isDark = isColorDark(bg);
    return {
      bg,
      fg: tpl.textColor?.trim() || (isDark ? '#F5F5F4' : '#111827'),
      muted: isDark ? 'rgba(245,245,244,0.72)' : 'rgba(17,24,39,0.62)',
      accent: tpl.accentColor?.trim() || 'var(--brand-accent)',
      isDark,
    };
  }
  const preset = TEMPLATE_BG_TONE_PRESETS[tpl.backgroundTone] ?? TEMPLATE_BG_TONE_PRESETS.surface;
  const isDark = tpl.backgroundTone === 'dark_ink';
  return {
    bg: preset.bg,
    fg: tpl.textColor?.trim() || preset.fg,
    muted: preset.muted,
    accent: tpl.accentColor?.trim() || 'var(--brand-accent)',
    isDark,
  };
}

export function getTemplateCssVars(
  tpl: EditorialTemplateConfig
): Record<string, string> {
  const surface = getTemplateSurfaceStyles(tpl);
  const usesExplicitSurface =
    tpl.backgroundTone === 'warm_sand' ||
    tpl.backgroundTone === 'cool_mist' ||
    tpl.backgroundTone === 'dark_ink' ||
    tpl.backgroundTone === 'custom' ||
    Boolean(tpl.textColor?.trim()) ||
    Boolean(tpl.accentColor?.trim());

  const vars: Record<string, string> = {};
  if (tpl.accentColor?.trim()) {
    vars['--brand-accent'] = tpl.accentColor.trim();
  }
  if (!usesExplicitSurface) {
    return vars;
  }

  vars['--text-ink'] = surface.fg;
  vars['--text-secondary'] = surface.isDark ? 'rgba(245,245,244,0.88)' : surface.fg;
  vars['--text-muted'] = surface.muted;
  vars['--text-heading-custom'] = surface.fg;
  vars['--text-body-custom'] = surface.isDark ? 'rgba(245,245,244,0.88)' : surface.fg;
  vars['--text-poetry-custom'] = surface.fg;
  vars['--text-muted-custom'] = surface.muted;
  vars['--border-hairline'] = surface.isDark
    ? 'rgba(255,255,255,0.16)'
    : 'rgba(17,24,39,0.14)';
  vars['--border-strong'] = surface.isDark
    ? 'rgba(255,255,255,0.28)'
    : 'rgba(17,24,39,0.24)';
  vars['--bg-surface-subtle'] = surface.isDark
    ? 'rgba(255,255,255,0.08)'
    : 'rgba(17,24,39,0.05)';
  if (tpl.backgroundTone === 'dark_ink' || tpl.backgroundTone === 'custom' || tpl.backgroundTone === 'warm_sand' || tpl.backgroundTone === 'cool_mist') {
    vars['--bg-surface'] = surface.bg;
  }
  return vars;
}

function isColorDark(hex: string): boolean {
  const clean = hex.replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  if (full.length !== 6) return false;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return false;
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

export function getTemplateTitleClasses(tpl: EditorialTemplateConfig, isMobile = false): string {
  const weight =
    tpl.titleWeight === 'extrabold'
      ? 'font-extrabold'
      : tpl.titleWeight === 'semibold'
      ? 'font-semibold'
      : 'font-bold';
  const align = tpl.titleAlign === 'center' ? 'text-center' : 'text-right';
  const font =
    tpl.fontFamily === 'poetry'
      ? 'font-poetry'
      : tpl.fontFamily === 'serif_display'
      ? 'font-display tracking-tight'
      : tpl.fontFamily === 'sans'
      ? 'font-sans tracking-tight'
      : 'font-display';

  const sizeMap: Record<TemplateTitleSize, string> = isMobile
    ? {
        compact: 'text-xl leading-[1.35]',
        normal: 'text-2xl leading-[1.32]',
        large: 'text-[1.7rem] leading-[1.28]',
        display: 'text-[1.9rem] leading-[1.24]',
      }
    : {
        compact: 'text-2xl sm:text-3xl leading-[1.34]',
        normal: 'text-3xl sm:text-4xl leading-[1.3]',
        large: 'text-3xl sm:text-[2.65rem] leading-[1.26]',
        display: 'text-3xl sm:text-5xl lg:text-[3.25rem] leading-[1.22]',
      };

  return `${font} ${weight} ${align} ${sizeMap[tpl.titleSize] ?? sizeMap.large}`;
}

export function getTemplateBodyWidthClass(tpl: EditorialTemplateConfig): string {
  switch (tpl.textWidth) {
    case 'narrow':
      return 'max-w-[58ch]';
    case 'wide':
      return 'max-w-[82ch]';
    default:
      return 'max-w-[68ch]';
  }
}

export function getTemplateBodyTypographyClass(tpl: EditorialTemplateConfig): string {
  const font =
    tpl.fontFamily === 'poetry'
      ? 'font-poetry'
      : tpl.fontFamily === 'serif_display'
      ? 'font-display'
      : 'font-sans';
  const size =
    tpl.bodyFontSize === 'sm'
      ? 'text-[15px]'
      : tpl.bodyFontSize === 'lg'
      ? 'text-[19px]'
      : 'text-[17px]';
  const leading =
    tpl.lineHeight === 'normal'
      ? 'leading-[1.75]'
      : tpl.lineHeight === 'loose'
      ? 'leading-[2.2]'
      : 'leading-[1.98]';
  return `${font} ${size} ${leading}`;
}

export function getTemplateRadiusClass(radius: TemplateCardRadius): string {
  switch (radius) {
    case 'none':
      return 'rounded-none';
    case 'md':
      return 'rounded-lg';
    case 'xl':
      return 'rounded-3xl';
    default:
      return 'rounded-2xl';
  }
}

export function getTemplateAspectClass(aspect: TemplateHeroAspect): string {
  switch (aspect) {
    case '16/9':
      return 'aspect-[16/9]';
    case '4/3':
      return 'aspect-[4/3]';
    case '3/4':
      return 'aspect-[3/4]';
    case 'auto':
      return 'aspect-auto';
    default:
      return 'aspect-[16/10]';
  }
}

export function getTemplatePaddingClass(padding: TemplatePaddingScale): string {
  switch (padding) {
    case 'compact':
      return 'py-6 sm:py-8 px-4 sm:px-6';
    case 'airy':
      return 'py-10 sm:py-16 px-5 sm:px-10';
    default:
      return 'py-8 sm:py-12 px-4 sm:px-8';
  }
}

export function validateTemplateConfig(raw: unknown): raw is EditorialTemplateConfig {
  if (!raw || typeof raw !== 'object') return false;
  const t = raw as Partial<EditorialTemplateConfig>;
  return (
    typeof t.id === 'string' &&
    t.id.trim().length > 0 &&
    typeof t.name === 'string' &&
    t.name.trim().length > 0 &&
    typeof t.contentKind === 'string' &&
    typeof t.layout === 'string' &&
    typeof t.heroPosition === 'string' &&
    Array.isArray(t.elementOrder)
  );
}
