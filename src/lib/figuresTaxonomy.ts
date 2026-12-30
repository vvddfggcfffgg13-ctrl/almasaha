/**
 * 11-Category Main + Subcategory Smart Taxonomy for ALMASAHA's independent
 * Figures Encyclopedia (`موسوعة الشخصيات`), strict rule-based classification,
 * and discipline-adaptive profile layouts.
 *
 * Hard rules enforced here:
 * - Poets are NEVER classified into Figures as primary poets.
 * - A person is NOT classified as a politician merely for appearing in a political event.
 * - A novelist is NOT classified as a poet for writing a single poem.
 * - No guessing: weak evidence routes to `misc` with `classificationStatus: 'needs_review'`.
 */

export type MainFigureCategoryId =
  | 'politics'
  | 'literature'
  | 'philosophy'
  | 'science'
  | 'history'
  | 'arts'
  | 'media'
  | 'religion_heritage'
  | 'sports'
  | 'humanitarian'
  | 'misc';

export type ClassificationStatus = 'verified' | 'needs_review' | 'misc_fallback';

export interface SubcategoryDef {
  id: string;
  label: string;
  keywords: string[];
  wikidataQids: string[];
}

export interface MainCategoryDef {
  id: MainFigureCategoryId;
  label: string;
  shortLabel: string;
  description: string;
  /** Profile tab ordering adapted to the discipline */
  profileLayout: 'politics' | 'literature' | 'philosophy' | 'science' | 'history' | 'arts' | 'media' | 'religion_heritage' | 'sports' | 'humanitarian' | 'misc';
  /** Specialized source hint shown to admins only */
  sourceFocusAr: string;
  subcategories: SubcategoryDef[];
}

export const FIGURE_MAIN_TAXONOMY: ReadonlyArray<MainCategoryDef> = [
  {
    id: 'politics',
    label: 'الشخصيات السياسية',
    shortLabel: 'السياسة',
    description: 'رؤساء الدول والحكومات والوزراء والسياسيون والبرلمانيون والدبلوماسيون ومؤسسو الأحزاب.',
    profileLayout: 'politics',
    sourceFocusAr: 'قواعد البيانات التاريخية والمؤسسات الرسمية والأرشيفات السياسية',
    subcategories: [
      { id: 'heads_of_state', label: 'رؤساء الدول', keywords: ['رئيس جمهورية', 'رئيس الدولة', 'ملك ', 'رئيس الولايات', 'president of', 'head of state', 'monarch', 'king of', 'emperor'], wikidataQids: ['Q30461', 'Q116', 'Q12097', 'Q48352'] },
      { id: 'heads_of_government', label: 'رؤساء الحكومات', keywords: ['رئيس وزراء', 'رئيس الوزراء', 'رئيس حكومة', 'prime minister', 'chancellor', 'premier'], wikidataQids: ['Q14212'] },
      { id: 'ministers', label: 'الوزراء', keywords: ['وزير ', 'وزيرة ', 'minister of', 'cabinet minister', 'secretary of state'], wikidataQids: ['Q83307'] },
      { id: 'politicians', label: 'السياسيون', keywords: ['سياسي', 'سياسية', 'politician', 'statesman'], wikidataQids: ['Q82955'] },
      { id: 'parliamentarians', label: 'أعضاء البرلمانات', keywords: ['عضو برلمان', 'نائب في البرلمان', 'عضو مجلس النواب', 'member of parliament', 'senator', 'congressman'], wikidataQids: ['Q486839', 'Q4175034'] },
      { id: 'political_leaders', label: 'القادة السياسيون', keywords: ['زعيم سياسي', 'قائد سياسي', 'political leader', 'party leader'], wikidataQids: ['Q15253558'] },
      { id: 'diplomats', label: 'الدبلوماسيون', keywords: ['دبلوماسي', 'سفير', 'diplomat', 'ambassador', 'consul'], wikidataQids: ['Q193391', 'Q121998'] },
      { id: 'party_founders', label: 'مؤسسو الأحزاب والحركات السياسية', keywords: ['مؤسس حزب', 'مؤسس حركة', 'founder of the party', 'revolutionary'], wikidataQids: ['Q3242115'] },
      { id: 'historical_politicians', label: 'الشخصيات السياسية التاريخية', keywords: ['خليفة', 'سلطان', 'أمير', 'حاكم', 'caliph', 'sultan', 'vizier', 'وزير عباسي', 'statesperson'], wikidataQids: ['Q131512', 'Q43292'] },
    ],
  },
  {
    id: 'literature',
    label: 'الأدب والرواية',
    shortLabel: 'الأدب والرواية',
    description: 'الروائيون وكتّاب القصة القصيرة والمسرح والمقالات والنقاد الأدبيون وكتّاب أدب الأطفال والسيرة.',
    profileLayout: 'literature',
    sourceFocusAr: 'المكتبات والفهارس الأدبية والأرشيفات الرقمية والناشرون',
    subcategories: [
      { id: 'novelists', label: 'الروائيون', keywords: ['روائي', 'روائية', 'كاتب روايات', 'novelist', 'fiction writer'], wikidataQids: ['Q6625963'] },
      { id: 'short_story_writers', label: 'كتّاب القصة القصيرة', keywords: ['قاص', 'كاتب قصة قصيرة', 'قصاص', 'short story writer'], wikidataQids: ['Q15949613'] },
      { id: 'playwrights', label: 'كتّاب المسرح', keywords: ['كاتب مسرحي', 'مسرحي', 'dramatist', 'playwright'], wikidataQids: ['Q214917'] },
      { id: 'essayists', label: 'كتّاب المقالات', keywords: ['كاتب مقالات', 'مقالي', 'essayist'], wikidataQids: ['Q11774202'] },
      { id: 'literary_critics', label: 'النقاد الأدبيون', keywords: ['ناقد أدبي', 'ناقدة أدبية', 'literary critic'], wikidataQids: ['Q4263842'] },
      { id: 'childrens_writers', label: 'كتّاب أدب الأطفال', keywords: ['أدب الأطفال', 'أدب طفل', "children's writer", 'children author'], wikidataQids: ['Q4853732'] },
      { id: 'biographers', label: 'كتّاب السيرة الذاتية', keywords: ['كاتب سيرة', 'مؤلف سير', 'biographer', 'autobiographer', 'memoirist'], wikidataQids: ['Q864380'] },
      { id: 'writers_creators', label: 'الأدباء والمبدعون', keywords: ['أديب', 'أديبة', 'كاتب ', 'كاتبة ', 'author', 'writer', 'littérateur', 'translator', 'مترجم'], wikidataQids: ['Q36180', 'Q482980', 'Q333634'] },
    ],
  },
  {
    id: 'philosophy',
    label: 'الفكر والفلسفة',
    shortLabel: 'الفكر والفلسفة',
    description: 'الفلاسفة والمفكرون وعلماء الاجتماع والنفس والباحثون في الفكر الإنساني وأصحاب النظريات.',
    profileLayout: 'philosophy',
    sourceFocusAr: 'الموسوعات الأكاديمية والفلسفية والمكتبات البحثية',
    subcategories: [
      { id: 'philosophers', label: 'الفلاسفة', keywords: ['فيلسوف', 'فلسفة', 'philosopher'], wikidataQids: ['Q4964182'] },
      { id: 'thinkers', label: 'المفكرون', keywords: ['مفكر', 'مفكرة', 'intellectual', 'thinker'], wikidataQids: ['Q58968'] },
      { id: 'sociologists', label: 'علماء الاجتماع', keywords: ['عالم اجتماع', 'علم الاجتماع', 'sociologist'], wikidataQids: ['Q2306091'] },
      { id: 'psychologists', label: 'علماء النفس', keywords: ['عالم نفس', 'طبيب نفسي', 'محلل نفسي', 'psychologist', 'psychoanalyst', 'psychiatrist'], wikidataQids: ['Q212980', 'Q3410028'] },
      { id: 'humanist_researchers', label: 'الباحثون في الفكر الإنساني', keywords: ['باحث في الفكر', 'مستشرق', 'أنثروبولوجي', 'عالم إنسانيات', 'anthropologist', 'ethnologist', 'political theorist'], wikidataQids: ['Q4773904', 'Q17167049'] },
      { id: 'theorists', label: 'أصحاب النظريات والمدارس الفكرية', keywords: ['منظّر', 'صاحب نظرية', 'مؤسس مدرسة فكرية', 'theorist', 'economist', 'اقتصادي'], wikidataQids: ['Q188094'] },
    ],
  },
  {
    id: 'science',
    label: 'العلوم والبحث الأكاديمي',
    shortLabel: 'العلوم',
    description: 'العلماء والأطباء والمهندسون والفيزيائيون والكيميائيون وعلماء الرياضيات والأحياء والمخترعون.',
    profileLayout: 'science',
    sourceFocusAr: 'قواعد بيانات الجامعات والأبحاث والمؤسسات العلمية',
    subcategories: [
      { id: 'scientists', label: 'العلماء', keywords: ['عالم ', 'عالِم', 'فلكي', 'عالم فلك', 'scientist', 'astronomer', 'geologist', 'جيولوجي'], wikidataQids: ['Q901', 'Q11063', 'Q520549'] },
      { id: 'physicians', label: 'الأطباء', keywords: ['طبيب', 'طبيبة', 'جراح', 'physician', 'doctor', 'surgeon', 'medical'], wikidataQids: ['Q39631', 'Q774306'] },
      { id: 'engineers', label: 'المهندسون', keywords: ['مهندس', 'مهندسة', 'معماري', 'engineer', 'architect'], wikidataQids: ['Q81096', 'Q42973'] },
      { id: 'physicists', label: 'الفيزيائيون', keywords: ['فيزيائي', 'عالم فيزياء', 'physicist'], wikidataQids: ['Q169470'] },
      { id: 'chemists', label: 'الكيميائيون', keywords: ['كيميائي', 'عالم كيمياء', 'chemist'], wikidataQids: ['Q593644'] },
      { id: 'mathematicians', label: 'علماء الرياضيات', keywords: ['عالم رياضيات', 'رياضياتي', 'mathematician', 'logician'], wikidataQids: ['Q170790'] },
      { id: 'biologists', label: 'علماء الأحياء', keywords: ['عالم أحياء', 'بيولوجي', 'عالم نبات', 'biologist', 'botanist', 'zoologist', 'geneticist'], wikidataQids: ['Q864503', 'Q2374149'] },
      { id: 'academics', label: 'الباحثون والأكاديميون', keywords: ['أستاذ جامعي', 'أكاديمي', 'باحث علمي', 'عالم حاسوب', 'professor', 'academic', 'researcher', 'computer scientist', 'linguist', 'لغوي'], wikidataQids: ['Q1622272', 'Q1650915', 'Q82594', 'Q14467526'] },
      { id: 'inventors', label: 'المخترعون', keywords: ['مخترع', 'مخترعة', 'inventor'], wikidataQids: ['Q205375'] },
    ],
  },
  {
    id: 'history',
    label: 'التاريخ والحضارة',
    shortLabel: 'التاريخ والحضارة',
    description: 'المؤرخون وعلماء الآثار والباحثون في الحضارات والشخصيات والقادة التاريخيون والرحالة.',
    profileLayout: 'history',
    sourceFocusAr: 'الأرشيفات والمكتبات التاريخية ومؤسسات الآثار',
    subcategories: [
      { id: 'historians', label: 'المؤرخون', keywords: ['مؤرخ', 'مؤرخة', 'historian', 'chronicler'], wikidataQids: ['Q201788'] },
      { id: 'archaeologists', label: 'علماء الآثار', keywords: ['عالم آثار', 'آثاري', 'أثري', 'archaeologist', 'assyriologist', 'egyptologist'], wikidataQids: ['Q3621491'] },
      { id: 'civilization_scholars', label: 'الباحثون في الحضارات', keywords: ['باحث في الحضارات', 'مؤرخ فن', 'تاريخ الحضارة', 'art historian', 'philologist'], wikidataQids: ['Q1792450'] },
      { id: 'historical_figures', label: 'الشخصيات التاريخية', keywords: ['شخصية تاريخية', 'عسكري', 'قائد عسكري', 'جنرال', 'historical figure', 'general', 'military commander'], wikidataQids: ['Q189290', 'Q47064'] },
      { id: 'ancient_leaders', label: 'قادة الحضارات القديمة', keywords: ['فرعون', 'ملك بابل', 'ملك سومر', 'ملك أشور', 'قائد قديم', 'pharaoh', 'babylonian', 'sumerian', 'roman emperor'], wikidataQids: ['Q37110'] },
      { id: 'travelers_explorers', label: 'الرحالة والمستكشفون', keywords: ['رحالة', 'مستكشف', 'جغرافي', 'explorer', 'traveler', 'geographer', 'cartographer'], wikidataQids: ['Q11900058', 'Q901402'] },
    ],
  },
  {
    id: 'arts',
    label: 'الفن والثقافة',
    shortLabel: 'الفن والثقافة',
    description: 'الفنانون التشكيليون والنحاتون والمصورون والموسيقيون والملحنون والمخرجون والممثلون والمسرحيون.',
    profileLayout: 'arts',
    sourceFocusAr: 'المتاحف والأرشيفات الفنية والموسيقية والسينمائية',
    subcategories: [
      { id: 'visual_artists', label: 'الفنانون التشكيليون', keywords: ['فنان تشكيلي', 'تشكيلي', 'رسام', 'رسامة', 'خطاط', 'painter', 'visual artist', 'calligrapher', 'illustrator'], wikidataQids: ['Q1028181', 'Q3391743'] },
      { id: 'sculptors', label: 'النحاتون', keywords: ['نحات', 'نحاتة', 'sculptor'], wikidataQids: ['Q1281618'] },
      { id: 'photographers', label: 'المصورون', keywords: ['مصور', 'مصورة', 'photographer'], wikidataQids: ['Q33231'] },
      { id: 'musicians', label: 'الموسيقيون', keywords: ['موسيقي', 'موسيقار', 'عازف', 'مطرب', 'مغني', 'مغنية', 'musician', 'singer', 'instrumentalist', 'conductor'], wikidataQids: ['Q639669', 'Q177220', 'Q158852'] },
      { id: 'composers', label: 'الملحنون', keywords: ['ملحن', 'ملحنة', 'مؤلف موسيقي', 'composer'], wikidataQids: ['Q36834'] },
      { id: 'directors', label: 'المخرجون', keywords: ['مخرج', 'مخرجة', 'film director', 'director', 'filmmaker'], wikidataQids: ['Q2526255', 'Q3455803'] },
      { id: 'actors', label: 'الممثلون', keywords: ['ممثل', 'ممثلة', 'actor', 'actress'], wikidataQids: ['Q33999', 'Q10800557'] },
      { id: 'producers', label: 'المنتجون', keywords: ['منتج سينمائي', 'منتج تلفزيوني', 'film producer', 'producer'], wikidataQids: ['Q3282637'] },
      { id: 'theater_artists', label: 'الفنانون المسرحيون', keywords: ['فنان مسرحي', 'مخرج مسرحي', 'ممثل مسرحي', 'theatre director', 'stage actor'], wikidataQids: ['Q3387717', 'Q2259451'] },
    ],
  },
  {
    id: 'media',
    label: 'الإعلام والصحافة',
    shortLabel: 'الإعلام والصحافة',
    description: 'الصحفيون والإعلاميون ومقدمو البرامج والكتّاب الصحفيون ومؤسسو المؤسسات الإعلامية.',
    profileLayout: 'media',
    sourceFocusAr: 'الأرشيفات الصحفية والمؤسسات الإعلامية الموثوقة',
    subcategories: [
      { id: 'journalists', label: 'الصحفيون', keywords: ['صحفي', 'صحفية', 'صحافي', 'journalist', 'reporter', 'correspondent'], wikidataQids: ['Q1930187'] },
      { id: 'media_figures', label: 'الإعلاميون', keywords: ['إعلامي', 'إعلامية', 'مذيع', 'مذيعة', 'broadcaster', 'media personality'], wikidataQids: ['Q947873'] },
      { id: 'tv_presenters', label: 'مقدمو البرامج', keywords: ['مقدم برامج', 'مقدمة برامج', 'محاور', 'television presenter', 'host', 'news anchor'], wikidataQids: ['Q2722764'] },
      { id: 'columnists', label: 'الكتّاب الصحفيون', keywords: ['كاتب صحفي', 'كاتب عمود', 'رئيس تحرير', 'columnist', 'editor-in-chief'], wikidataQids: ['Q1086863'] },
      { id: 'media_founders', label: 'مؤسسو المؤسسات الإعلامية', keywords: ['مؤسس صحيفة', 'مؤسس قناة', 'ناشر صحفي', 'publisher', 'media proprietor'], wikidataQids: ['Q2516866'] },
    ],
  },
  {
    id: 'religion_heritage',
    label: 'الدين والتراث',
    shortLabel: 'الدين والتراث',
    description: 'علماء الدين والباحثون في الأديان والمؤرخون الدينيون والمحققون التراثيون وأصحاب المؤلفات التراثية.',
    profileLayout: 'religion_heritage',
    sourceFocusAr: 'المكتبات التراثية والمخطوطات والموسوعات الإسلامية والعالمية',
    subcategories: [
      { id: 'religious_scholars', label: 'علماء الدين', keywords: ['عالم دين', 'فقيه', 'مرجع ديني', 'مفسر', 'محدث', 'إمام', 'آية الله', 'علامة', 'theologian', 'islamic scholar', 'cleric', 'jurist'], wikidataQids: ['Q1234713', 'Q333634'] },
      { id: 'religion_researchers', label: 'الباحثون في الأديان', keywords: ['باحث في الأديان', 'مقارن أديان', 'religious studies scholar', 'scholar of religion'], wikidataQids: ['Q15978955'] },
      { id: 'religious_historians', label: 'المؤرخون الدينيون', keywords: ['مؤرخ إسلامي', 'مؤرخ ديني', 'church historian', 'islamic historian'], wikidataQids: [] },
      { id: 'heritage_editors', label: 'المحققون التراثيون', keywords: ['محقق', 'تحقيق المخطوطات', 'تراثي', 'manuscript editor', 'codicologist'], wikidataQids: [] },
      { id: 'heritage_authors', label: 'أصحاب المؤلفات التراثية', keywords: ['مؤلف تراثي', 'مصنف', 'صاحب كتاب', 'نحوي', 'لغوي عربي قديم', 'grammarian', 'polymath'], wikidataQids: ['Q270141'] },
    ],
  },
  {
    id: 'sports',
    label: 'الرياضة',
    shortLabel: 'الرياضة',
    description: 'اللاعبون والمدربون والإداريون الرياضيون والشخصيات الرياضية التاريخية.',
    profileLayout: 'sports',
    sourceFocusAr: 'الأرشيفات الرياضية والاتحادات الرسمية',
    subcategories: [
      { id: 'athletes', label: 'اللاعبون', keywords: ['لاعب كرة', 'لاعب ', 'لاعبة ', 'ملاكم', 'سباح', 'بطل أولمبي', 'footballer', 'athlete', 'player', 'boxer', 'swimmer'], wikidataQids: ['Q937857', 'Q2066131'] },
      { id: 'coaches', label: 'المدربون', keywords: ['مدرب كرة', 'مدرب رياضي', 'مدرب ', 'coach', 'manager'], wikidataQids: ['Q628099', 'Q41583'] },
      { id: 'sports_admins', label: 'الإداريون الرياضيون', keywords: ['إداري رياضي', 'رئيس اتحاد', 'sports executive', 'referee', 'حكم دولي'], wikidataQids: ['Q11618082'] },
      { id: 'historic_sports', label: 'الشخصيات الرياضية التاريخية', keywords: ['أسطورة رياضية', 'رياضي تاريخي', 'olympic champion'], wikidataQids: [] },
    ],
  },
  {
    id: 'humanitarian',
    label: 'العمل الإنساني والمجتمع',
    shortLabel: 'العمل الإنساني',
    description: 'رواد العمل الإنساني والمصلحون الاجتماعيون والناشطون في المجالات الإنسانية والشخصيات الاجتماعية.',
    profileLayout: 'humanitarian',
    sourceFocusAr: 'المؤسسات الإنسانية وتقارير المنظمات الدولية والأرشيفات المدنية',
    subcategories: [
      { id: 'humanitarian_pioneers', label: 'رواد العمل الإنساني', keywords: ['عمل إنساني', 'رائد إنساني', 'فاعل خير', 'humanitarian', 'philanthropist'], wikidataQids: ['Q12362622'] },
      { id: 'social_reformers', label: 'المصلحون الاجتماعيون', keywords: ['مصلح اجتماعي', 'مصلحة اجتماعية', 'مربي', 'رائد تعليم', 'social reformer', 'educator'], wikidataQids: ['Q15253558', 'Q974144'] },
      { id: 'human_rights_activists', label: 'الناشطون في المجالات الإنسانية', keywords: ['ناشط حقوقي', 'ناشطة حقوقية', 'حقوق الإنسان', 'human rights activist', 'peace activist', 'activist'], wikidataQids: ['Q15253558', 'Q1476215'] },
      { id: 'social_achievers', label: 'الشخصيات ذات الإنجازات الاجتماعية', keywords: ['رائد مجتمعي', 'ناشط اجتماعي', 'social worker'], wikidataQids: ['Q7019111'] },
    ],
  },
  {
    id: 'misc',
    label: 'شخصيات متنوعة',
    shortLabel: 'متنوعة',
    description: 'قسم احتياطي للشخصيات التي لا يناسبها تصنيف سابق وتتطلب مراجعة تحريرية لتحديد تصنيفها الدقيق.',
    profileLayout: 'misc',
    sourceFocusAr: 'يتطلب مراجعة تحريرية واختيار مصدر متخصص',
    subcategories: [
      { id: 'under_review', label: 'بانتظار مراجعة التصنيف', keywords: [], wikidataQids: [] },
    ],
  },
];

export function getMainCategoryDef(id?: string | null): MainCategoryDef {
  return (
    FIGURE_MAIN_TAXONOMY.find((c) => c.id === id) ||
    FIGURE_MAIN_TAXONOMY[FIGURE_MAIN_TAXONOMY.length - 1]
  );
}

export function getMainCategoryLabel(id?: string | null): string {
  return getMainCategoryDef(id).label;
}

export function getSubcategoryLabel(mainId?: string | null, subId?: string | null): string {
  if (!subId) return '';
  if (mainId) {
    const main = FIGURE_MAIN_TAXONOMY.find((c) => c.id === mainId);
    const sub = main?.subcategories.find((s) => s.id === subId);
    if (sub) return sub.label;
  }
  for (const m of FIGURE_MAIN_TAXONOMY) {
    const found = m.subcategories.find((s) => s.id === subId);
    if (found) return found.label;
  }
  return subId;
}

export interface ClassificationResult {
  primaryCategory: MainFigureCategoryId;
  secondaryCategories: MainFigureCategoryId[];
  subcategories: string[];
  classificationStatus: ClassificationStatus;
  classificationReason: string;
  /** Mapped legacy `categories[]` values for backwards compatibility with existing columns */
  legacyCategories: string[];
  rejectedAsPrimaryPoet: boolean;
}

const LEGACY_MAP: Record<MainFigureCategoryId, string> = {
  politics: 'politics',
  literature: 'literature',
  philosophy: 'philosophy',
  science: 'science',
  history: 'history',
  arts: 'arts',
  media: 'journalism',
  religion_heritage: 'culture',
  sports: 'other',
  humanitarian: 'leadership',
  misc: 'other',
};

/**
 * Rule-based, non-guessing classifier for Figures Encyclopedia.
 * Prioritizes structured Wikidata occupation QIDs first, then the opening
 * biographical role sentence (NEVER scanning the whole biography loosely,
 * so attending a political event never makes someone a politician).
 */
export function classifyFigureTaxonomy(input: {
  roleText?: string;
  shortBio?: string;
  occupationQids?: string[];
  englishName?: string;
  fullName?: string;
}): ClassificationResult {
  const qids = new Set((input.occupationQids || []).map((q) => q.replace(/^.*\//, '').trim()));
  // Only inspect explicit role statement + opening 180 chars of shortBio (avoids false positives from passing mentions)
  const openingText = `${input.roleText || ''} ${(input.shortBio || '').slice(0, 180)}`.toLowerCase();

  // Check primary poet guard (strict separation — singers/composers/performers of poetry are NOT poets)
  const hasPoetQidFirst =
    qids.has('Q49757') &&
    !qids.has('Q6625963') && // novelist
    !qids.has('Q4964182') && // philosopher
    !qids.has('Q201788') && // historian
    !qids.has('Q82955') && // politician
    !qids.has('Q901') && // scientist
    !qids.has('Q39631') && // physician
    !qids.has('Q169470') && // physicist
    !qids.has('Q177220') && // singer
    !qids.has('Q639669') && // musician
    !qids.has('Q36834') && // composer
    !qids.has('Q33999') && // actor
    !qids.has('Q2526255') && // film director
    !qids.has('Q483501'); // artist
  const firstClause = openingText.slice(0, 140);
  // Strip performing/composing references to other people's poetry before checking poet tokens
  const clauseWithoutPerformedPoetry = firstClause.replace(
    /(?:غن[ّي]ى|تغن[ّي]ى|أد[ّي]ى|لح[ّ]ن|غناء|تلحين|أداء|مغني|مؤدي)\s+(?:ال)?(?:قصائد|شعر|أشعار|أغاني|كلمات)/g,
    ' '
  );
  const poetIdx = clauseWithoutPerformedPoetry.search(/شاعر|شاعرة|\bpoet\b|\bpoetess\b/);
  const strongOtherIdx = clauseWithoutPerformedPoetry.search(
    /فيلسوف|مفكر|عالم|فيزيائي|كيميائي|رياضي|طبيب|مؤرخ|سياسي|رئيس|وزير|ملك|خليفة|مخرج|ممثل|موسيقي|ملحن|مغن[ٍي]|مغنية|مطرب|مطربة|منشد|عازف|فنان|فنانة|غناء|أغاني|أغنية|رسام|نحات|تشكيلي|روائي|صحفي|إعلامي|لاعب|مدرب|فقيه|عالم دين|\bphilosopher\b|\bscientist\b|\bhistorian\b|\bpolitician\b|\bpresident\b|\bdirector\b|\bactor\b|\bactress\b|\bcomposer\b|\bmusician\b|\bsinger\b|\bvocalist\b|\bperformer\b|\bpainter\b|\bnovelist\b|\bjournalist\b|\bfootballer\b/
  );
  const rejectedAsPrimaryPoet =
    hasPoetQidFirst || (poetIdx >= 0 && (strongOtherIdx < 0 || poetIdx < strongOtherIdx));

  const scores = new Map<MainFigureCategoryId, { score: number; subs: Set<string>; hits: string[] }>();

  for (const cat of FIGURE_MAIN_TAXONOMY) {
    if (cat.id === 'misc') continue;
    let score = 0;
    const subs = new Set<string>();
    const hits: string[] = [];

    for (const sub of cat.subcategories) {
      let matchedSub = false;
      for (const qid of sub.wikidataQids) {
        if (qids.has(qid)) {
          score += 10;
          matchedSub = true;
          hits.push(`wikidata:${qid}`);
        }
      }
      for (const kw of sub.keywords) {
        const kwLower = kw.toLowerCase();
        if (openingText.includes(kwLower)) {
          if (kwLower === 'عالم ' && /عالم\s+(?:دين|اجتماع|نفس|آثار|فقه|حديث|لغة|تاريخ|أنساب|فلسفة|أدب)/.test(openingText)) {
            continue;
          }
          // Stronger weight if directly in primary roleText
          const inRole = (input.roleText || '').toLowerCase().includes(kwLower);
          score += inRole ? 7 : 4;
          matchedSub = true;
          hits.push(kw.trim());
          break; // count once per subcategory keyword set
        }
      }
      if (matchedSub) subs.add(sub.id);
    }

    if (score > 0) {
      scores.set(cat.id, { score, subs, hits });
    }
  }

  const ranked = Array.from(scores.entries()).sort((a, b) => b[1].score - a[1].score);

  if (ranked.length === 0) {
    return {
      primaryCategory: 'misc',
      secondaryCategories: [],
      subcategories: ['under_review'],
      classificationStatus: 'misc_fallback',
      classificationReason: 'لا توجد دلالة مهنية موثوقة كافية؛ أُحيل إلى القسم الاحتياطي للمراجعة التحريرية.',
      legacyCategories: ['other'],
      rejectedAsPrimaryPoet,
    };
  }

  const [primaryId, primaryMeta] = ranked[0];
  // Only include secondary categories when strongly evidenced (score >= 7 or >= 60% of primary)
  const secondaryCategories = ranked
    .slice(1)
    .filter(([, meta]) => meta.score >= 7 || meta.score >= primaryMeta.score * 0.6)
    .slice(0, 2)
    .map(([id]) => id);

  const allSubs = new Set<string>(primaryMeta.subs);
  for (const secId of secondaryCategories) {
    const secMeta = scores.get(secId);
    if (secMeta) {
      for (const s of secMeta.subs) allSubs.add(s);
    }
  }

  const classificationStatus: ClassificationStatus = primaryMeta.score >= 7 ? 'verified' : 'needs_review';
  const legacySet = new Set<string>([LEGACY_MAP[primaryId]]);
  for (const sec of secondaryCategories) legacySet.add(LEGACY_MAP[sec]);

  return {
    primaryCategory: primaryId,
    secondaryCategories,
    subcategories: Array.from(allSubs).slice(0, 6),
    classificationStatus,
    classificationReason: `تصنيف مبني على دلائل صريحة: ${primaryMeta.hits.slice(0, 4).join('، ')} (الوزن: ${primaryMeta.score}).`,
    legacyCategories: Array.from(legacySet),
    rejectedAsPrimaryPoet,
  };
}

/**
 * Discipline-adaptive profile section order & Arabic headings so a scientist's
 * profile feels tailored differently from a politician's, novelist's, or artist's.
 */
export interface DisciplineProfileConfig {
  achievementsHeading: string;
  worksHeading: string;
  ideasHeading: string;
  showPositionsTab: boolean;
  showIdeasSection: boolean;
  showEventsSection: boolean;
  tabsOrder: Array<'overview' | 'bio' | 'works' | 'positions' | 'achievements' | 'timeline' | 'articles'>;
}

export function getDisciplineProfileConfig(mainCategory?: string | null): DisciplineProfileConfig {
  switch (mainCategory) {
    case 'politics':
      return {
        achievementsHeading: 'الإنجازات والسياسات والمبادرات',
        worksHeading: 'المؤلفات والخطابات والوثائق',
        ideasHeading: 'الرؤى والمواقف السياسية',
        showPositionsTab: true,
        showIdeasSection: true,
        showEventsSection: true,
        tabsOrder: ['overview', 'positions', 'bio', 'timeline', 'achievements', 'works', 'articles'],
      };
    case 'science':
      return {
        achievementsHeading: 'الاكتشافات والاختراعات والإنجازات العلمية',
        worksHeading: 'الأبحاث والدراسات والمؤلفات العلمية',
        ideasHeading: 'النظريات والمساهمات العلمية',
        showPositionsTab: false,
        showIdeasSection: true,
        showEventsSection: false,
        tabsOrder: ['overview', 'achievements', 'works', 'bio', 'timeline', 'articles'],
      };
    case 'philosophy':
      return {
        achievementsHeading: 'المساهمات الفكرية والأثر',
        worksHeading: 'الكتب والدراسات والمؤلفات الفكرية',
        ideasHeading: 'الأفكار والنظريات والمدارس الفكرية',
        showPositionsTab: false,
        showIdeasSection: true,
        showEventsSection: false,
        tabsOrder: ['overview', 'works', 'achievements', 'bio', 'timeline', 'articles'],
      };
    case 'literature':
      return {
        achievementsHeading: 'الأثر الأدبي والإسهامات',
        worksHeading: 'الروايات والقصص والمؤلفات الأدبية',
        ideasHeading: 'السمات الفنية والمشروع السردي',
        showPositionsTab: false,
        showIdeasSection: true,
        showEventsSection: false,
        tabsOrder: ['overview', 'works', 'bio', 'timeline', 'achievements', 'articles'],
      };
    case 'arts':
      return {
        achievementsHeading: 'المعارض والجوائز والمشاركات',
        worksHeading: 'الأعمال الفنية والموسيقية والسينمائية',
        ideasHeading: 'الأسلوب الفني والبصمة الإبداعية',
        showPositionsTab: false,
        showIdeasSection: true,
        showEventsSection: false,
        tabsOrder: ['overview', 'works', 'bio', 'achievements', 'timeline', 'articles'],
      };
    case 'history':
      return {
        achievementsHeading: 'الإسهامات التاريخية والاكتشافات',
        worksHeading: 'المؤلفات التاريخية والدراسات',
        ideasHeading: 'المناهج والمدارس التاريخية',
        showPositionsTab: true,
        showIdeasSection: true,
        showEventsSection: true,
        tabsOrder: ['overview', 'timeline', 'works', 'bio', 'positions', 'achievements', 'articles'],
      };
    case 'sports':
      return {
        achievementsHeading: 'الألقاب والبطولات والإنجازات الرياضية',
        worksHeading: 'المسيرة والمشاركات الموثّقة',
        ideasHeading: 'البصمة والأسلوب الرياضي',
        showPositionsTab: true,
        showIdeasSection: false,
        showEventsSection: true,
        tabsOrder: ['overview', 'achievements', 'timeline', 'bio', 'positions', 'articles'],
      };
    case 'religion_heritage':
      return {
        achievementsHeading: 'الإسهامات العلمية والتحقيقية',
        worksHeading: 'المؤلفات والتحقيقات التراثية',
        ideasHeading: 'الآراء والمناهج والمساهمات',
        showPositionsTab: true,
        showIdeasSection: true,
        showEventsSection: false,
        tabsOrder: ['overview', 'works', 'bio', 'achievements', 'timeline', 'articles'],
      };
    default:
      return {
        achievementsHeading: 'الإنجازات والتأثير',
        worksHeading: 'أبرز الأعمال والمؤلفات',
        ideasHeading: 'الأفكار والمساهمات',
        showPositionsTab: false,
        showIdeasSection: true,
        showEventsSection: true,
        tabsOrder: ['overview', 'bio', 'works', 'achievements', 'timeline', 'articles'],
      };
  }
}
