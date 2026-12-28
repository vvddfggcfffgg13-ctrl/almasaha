export type CategoryIconKey =
  | 'compass'
  | 'book-open'
  | 'feather'
  | 'scroll-text'
  | 'search-code'
  | 'pen-line'
  | 'users'
  | 'landmark'
  | 'hourglass'
  | 'palette'
  | 'message-square'
  | 'bookmark-check'
  | 'languages'
  | 'layers'
  | 'globe'
  | 'graduation-cap'
  | 'user-round';

export interface EditorialCategorySpec {
  slug: string;
  name_ar: string;
  name_en: string;
  description: string;
  display_order: number;
  icon: CategoryIconKey;
  /** Subtle, museum-grade tonal classes safe for Light & Dark OLED modes */
  accentTextClass: string;
  tintBgClass: string;
  gradientClass: string;
  coverGradientStyle: string;
  barColorClass: string;
}

/**
 * القائمة المرجعية الموحّدة للأقسام التحريرية الأساسية المعتمدة في مجلة المساحة.
 * لا تُنشئ هذه القائمة أي مقالات وهمية؛ هي فقط الهوية البصرية والتعريفية للأقسام.
 */
export const EDITORIAL_CATEGORIES: EditorialCategorySpec[] = [
  {
    slug: 'philosophy',
    name_ar: 'الفكر والفلسفة',
    name_en: 'Philosophy & Thought',
    description: 'تأملات فلسفية وقراءات في الفكر المعاصر وأسئلة المعنى والوجود والعقل النقدي.',
    display_order: 1,
    icon: 'compass',
    accentTextClass: 'text-indigo-700 dark:text-indigo-300',
    tintBgClass: 'bg-indigo-500/10 dark:bg-indigo-400/15',
    gradientClass: 'from-indigo-500/12 via-slate-500/5 to-transparent dark:from-indigo-500/18 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(67,56,202,0.14) 0%, rgba(15,23,42,0.06) 100%)',
    barColorClass: 'bg-indigo-600 dark:bg-indigo-400',
  },
  {
    slug: 'literature',
    name_ar: 'الأدب',
    name_en: 'Literature',
    description: 'مقالات ودراسات في الأدب العربي والعالمي، والرواية والقصة القصيرة وتحولات السرد.',
    display_order: 2,
    icon: 'book-open',
    accentTextClass: 'text-amber-800 dark:text-amber-300',
    tintBgClass: 'bg-amber-500/12 dark:bg-amber-400/15',
    gradientClass: 'from-amber-500/12 via-orange-500/5 to-transparent dark:from-amber-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(180,83,9,0.15) 0%, rgba(120,53,15,0.05) 100%)',
    barColorClass: 'bg-amber-600 dark:bg-amber-400',
  },
  {
    slug: 'poetry',
    name_ar: 'الشعر',
    name_en: 'Poetry',
    description: 'قصائد عمودية وتفعيلة وقصيدة نثر، وبورتريهات شعرية وقراءات في اللغة والإيقاع.',
    display_order: 3,
    icon: 'feather',
    accentTextClass: 'text-rose-700 dark:text-rose-300',
    tintBgClass: 'bg-rose-500/10 dark:bg-rose-400/15',
    gradientClass: 'from-rose-500/12 via-pink-500/5 to-transparent dark:from-rose-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(190,18,60,0.14) 0%, rgba(136,19,55,0.05) 100%)',
    barColorClass: 'bg-rose-600 dark:bg-rose-400',
  },
  {
    slug: 'iraqi-popular-poetry',
    name_ar: 'الشعر الشعبي العراقي',
    name_en: 'Iraqi Popular Poetry',
    description: 'مساحة مستقلة للقصيدة العراقية الشعبية: العمودي والحر والأبوذية والدارمي والزهيري والنصاوي والعتابة.',
    display_order: 4,
    icon: 'scroll-text',
    accentTextClass: 'text-amber-900 dark:text-amber-200',
    tintBgClass: 'bg-amber-600/12 dark:bg-amber-400/15',
    gradientClass: 'from-amber-600/14 via-rose-500/5 to-transparent dark:from-amber-500/18 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(146,64,14,0.16) 0%, rgba(190,18,60,0.06) 100%)',
    barColorClass: 'bg-amber-700 dark:bg-amber-400',
  },
  {
    slug: 'literary-criticism',
    name_ar: 'النقد الأدبي',
    name_en: 'Literary Criticism',
    description: 'قراءات تحليلية وتأويلية معمّقة للنصوص الشعرية والسردية والخطاب الأدبي المعاصر.',
    display_order: 5,
    icon: 'search-code',
    accentTextClass: 'text-emerald-800 dark:text-emerald-300',
    tintBgClass: 'bg-emerald-500/10 dark:bg-emerald-400/15',
    gradientClass: 'from-emerald-500/12 via-teal-500/5 to-transparent dark:from-emerald-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(4,120,87,0.14) 0%, rgba(6,78,59,0.05) 100%)',
    barColorClass: 'bg-emerald-600 dark:bg-emerald-400',
  },
  {
    slug: 'opinion',
    name_ar: 'المقال والرأي',
    name_en: 'Essay & Opinion',
    description: 'مقالات شخصية ووجهات نظر هادئة ومسؤولة تقرأ التحولات الثقافية والعامة بعمق.',
    display_order: 6,
    icon: 'pen-line',
    accentTextClass: 'text-sky-800 dark:text-sky-300',
    tintBgClass: 'bg-sky-500/10 dark:bg-sky-400/15',
    gradientClass: 'from-sky-500/12 via-blue-500/5 to-transparent dark:from-sky-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(3,105,161,0.14) 0%, rgba(12,74,110,0.05) 100%)',
    barColorClass: 'bg-sky-600 dark:bg-sky-400',
  },
  {
    slug: 'society',
    name_ar: 'المجتمع',
    name_en: 'Society',
    description: 'تحولات الحياة الاجتماعية، وقصص الإنسان اليومي في العراق والعالم العربي.',
    display_order: 7,
    icon: 'users',
    accentTextClass: 'text-teal-800 dark:text-teal-300',
    tintBgClass: 'bg-teal-500/10 dark:bg-teal-400/15',
    gradientClass: 'from-teal-500/12 via-cyan-500/5 to-transparent dark:from-teal-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(15,118,110,0.14) 0%, rgba(19,78,74,0.05) 100%)',
    barColorClass: 'bg-teal-600 dark:bg-teal-400',
  },
  {
    slug: 'politics-culture',
    name_ar: 'السياسة والثقافة',
    name_en: 'Politics & Culture',
    description: 'تقاطعات الفضاء العام والسلطة والهوية، وتحليلات ثقافية هادئة للشؤون الإقليمية والدولية.',
    display_order: 8,
    icon: 'landmark',
    accentTextClass: 'text-slate-700 dark:text-slate-300',
    tintBgClass: 'bg-slate-500/12 dark:bg-slate-400/15',
    gradientClass: 'from-slate-500/12 via-zinc-500/5 to-transparent dark:from-slate-400/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(51,65,85,0.16) 0%, rgba(15,23,42,0.05) 100%)',
    barColorClass: 'bg-slate-600 dark:bg-slate-400',
  },
  {
    slug: 'history',
    name_ar: 'التاريخ',
    name_en: 'History',
    description: 'إضاءات تاريخية وحضارية وتأملات في الذاكرة العراقية والعربية والإنسانية والأرشيف.',
    display_order: 9,
    icon: 'hourglass',
    accentTextClass: 'text-stone-700 dark:text-stone-300',
    tintBgClass: 'bg-stone-500/12 dark:bg-stone-400/15',
    gradientClass: 'from-stone-500/14 via-amber-900/5 to-transparent dark:from-stone-400/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(120,113,108,0.18) 0%, rgba(68,64,60,0.06) 100%)',
    barColorClass: 'bg-stone-600 dark:bg-stone-400',
  },
  {
    slug: 'culture-arts',
    name_ar: 'الثقافة والفنون',
    name_en: 'Culture & Arts',
    description: 'التشكيل، السينما، المسرح، العمارة، التصميم، والموسيقى والمشاهد الثقافية المعاصرة.',
    display_order: 10,
    icon: 'palette',
    accentTextClass: 'text-fuchsia-800 dark:text-fuchsia-300',
    tintBgClass: 'bg-fuchsia-500/10 dark:bg-fuchsia-400/15',
    gradientClass: 'from-fuchsia-500/10 via-purple-500/5 to-transparent dark:from-fuchsia-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(162,28,175,0.13) 0%, rgba(112,26,117,0.05) 100%)',
    barColorClass: 'bg-fuchsia-600 dark:bg-fuchsia-400',
  },
  {
    slug: 'dialogues',
    name_ar: 'الحوارات',
    name_en: 'Dialogues',
    description: 'لقاءات فكرية وأدبية معمّقة مع كتّاب وشعراء ومفكرين وباحثين وفنانين.',
    display_order: 11,
    icon: 'message-square',
    accentTextClass: 'text-blue-700 dark:text-blue-300',
    tintBgClass: 'bg-blue-500/10 dark:bg-blue-400/15',
    gradientClass: 'from-blue-500/12 via-indigo-500/5 to-transparent dark:from-blue-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(0,122,255,0.14) 0%, rgba(29,78,216,0.05) 100%)',
    barColorClass: 'bg-blue-600 dark:bg-blue-400',
  },
  {
    slug: 'reviews',
    name_ar: 'القراءات والمراجعات',
    name_en: 'Readings & Reviews',
    description: 'مراجعات رصينة للكتب والإصدارات الجديدة، والأعمال الفكرية والروائية والسينمائية.',
    display_order: 12,
    icon: 'bookmark-check',
    accentTextClass: 'text-cyan-800 dark:text-cyan-300',
    tintBgClass: 'bg-cyan-500/10 dark:bg-cyan-400/15',
    gradientClass: 'from-cyan-500/12 via-sky-500/5 to-transparent dark:from-cyan-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(14,116,144,0.14) 0%, rgba(22,78,99,0.05) 100%)',
    barColorClass: 'bg-cyan-600 dark:bg-cyan-400',
  },
  {
    slug: 'translations',
    name_ar: 'الترجمات',
    name_en: 'Translations',
    description: 'نصوص ومقالات وقصائد وحوارات عالمية مختارة منقولة إلى العربية بعناية أدبية.',
    display_order: 13,
    icon: 'languages',
    accentTextClass: 'text-violet-800 dark:text-violet-300',
    tintBgClass: 'bg-violet-500/10 dark:bg-violet-400/15',
    gradientClass: 'from-violet-500/12 via-purple-500/5 to-transparent dark:from-violet-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(109,40,217,0.14) 0%, rgba(76,29,149,0.05) 100%)',
    barColorClass: 'bg-violet-600 dark:bg-violet-400',
  },
  {
    slug: 'special-dossiers',
    name_ar: 'ملفات خاصة',
    name_en: 'Special Dossiers',
    description: 'ملفات تحريرية جامعة تتناول قضية فكرية أو أدبية أو تاريخية من زوايا متعددة.',
    display_order: 14,
    icon: 'layers',
    accentTextClass: 'text-orange-800 dark:text-orange-300',
    tintBgClass: 'bg-orange-500/10 dark:bg-orange-400/15',
    gradientClass: 'from-orange-500/12 via-amber-500/5 to-transparent dark:from-orange-500/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(194,65,12,0.14) 0%, rgba(124,45,18,0.05) 100%)',
    barColorClass: 'bg-orange-600 dark:bg-orange-400',
  },
  {
    slug: 'contemporary-issues',
    name_ar: 'قضايا معاصرة',
    name_en: 'Contemporary Issues',
    description: 'مقاربات في التقنية والإنسان، والتحولات الرقمية والبيئية والفكرية في عالم اليوم.',
    display_order: 15,
    icon: 'globe',
    accentTextClass: 'text-lime-800 dark:text-lime-300',
    tintBgClass: 'bg-lime-500/12 dark:bg-lime-400/15',
    gradientClass: 'from-lime-500/10 via-emerald-500/5 to-transparent dark:from-lime-500/14 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(77,124,15,0.13) 0%, rgba(54,83,20,0.05) 100%)',
    barColorClass: 'bg-lime-600 dark:bg-lime-400',
  },
  {
    slug: 'studies-research',
    name_ar: 'دراسات وأبحاث',
    name_en: 'Studies & Research',
    description: 'أوراق بحثية ودراسات مطوّلة وموثّقة في العلوم الإنسانية والاجتماعية والفكرية.',
    display_order: 16,
    icon: 'graduation-cap',
    accentTextClass: 'text-zinc-800 dark:text-zinc-200',
    tintBgClass: 'bg-zinc-500/12 dark:bg-zinc-400/15',
    gradientClass: 'from-zinc-500/12 via-slate-500/5 to-transparent dark:from-zinc-400/16 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(63,63,70,0.16) 0%, rgba(24,24,27,0.05) 100%)',
    barColorClass: 'bg-zinc-700 dark:bg-zinc-300',
  },
  {
    slug: 'iraqi-arab-figures',
    name_ar: 'شخصيات عراقية وعربية',
    name_en: 'Iraqi & Arab Figures',
    description: 'سير ودراسات صحفية وتحليلات موسوعية لشخصيات عراقية وعربية مؤثرة في الأدب والشعر والفكر والسياسة والتاريخ.',
    display_order: 17,
    icon: 'user-round',
    accentTextClass: 'text-amber-900 dark:text-amber-200',
    tintBgClass: 'bg-amber-700/10 dark:bg-amber-300/15',
    gradientClass: 'from-amber-700/14 via-stone-500/6 to-transparent dark:from-amber-500/18 dark:via-transparent dark:to-transparent',
    coverGradientStyle: 'linear-gradient(135deg, rgba(146,64,14,0.18) 0%, rgba(41,37,36,0.08) 100%)',
    barColorClass: 'bg-amber-800 dark:bg-amber-300',
  },
];

const SPEC_MAP = new Map<string, EditorialCategorySpec>(
  EDITORIAL_CATEGORIES.map((c) => [c.slug, c])
);

const DEFAULT_SPEC: EditorialCategorySpec = {
  slug: 'general',
  name_ar: 'المساحة',
  name_en: 'ALMASAHA',
  description: 'مادة ثقافية وفكرية مختارة من مجلة المساحة.',
  display_order: 99,
  icon: 'book-open',
  accentTextClass: 'text-accent',
  tintBgClass: 'bg-accent-soft',
  gradientClass: 'from-blue-500/10 via-transparent to-transparent dark:from-blue-500/15 dark:via-transparent dark:to-transparent',
  coverGradientStyle: 'linear-gradient(135deg, rgba(0,122,255,0.12) 0%, rgba(15,23,42,0.04) 100%)',
  barColorClass: 'bg-accent',
};

export function getCategoryVisual(slug?: string | null): EditorialCategorySpec {
  if (!slug) return DEFAULT_SPEC;
  const normalized = slug.toLowerCase().trim();
  const exact = SPEC_MAP.get(normalized);
  if (exact) return exact;
  // Support legacy slugs gracefully without mutating database records
  if (normalized === 'criticism') return SPEC_MAP.get('literary-criticism')!;
  if (normalized === 'politics') return SPEC_MAP.get('politics-culture')!;
  if (normalized === 'arts' || normalized === 'cinema' || normalized === 'culture') {
    return SPEC_MAP.get('culture-arts')!;
  }
  if (normalized === 'research' || normalized === 'investigations') {
    return SPEC_MAP.get('studies-research')!;
  }
  if (normalized === 'fiction') return SPEC_MAP.get('literature')!;
  if (normalized === 'science') return SPEC_MAP.get('contemporary-issues')!;
  return DEFAULT_SPEC;
}

export function getCategoryRoute(slug: string): string {
  const s = slug.toLowerCase().trim();
  if (s === 'poetry') return '/poetry';
  if (s === 'iraqi-popular-poetry') return '/iraqi-poetry';
  if (s === 'podcasts') return '/podcasts';
  if (s === 'videos') return '/videos';
  return `/category/${s}`;
}
