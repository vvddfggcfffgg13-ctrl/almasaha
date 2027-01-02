import type {
  Article,
  Author,
  Category,
  PodcastEpisode,
  PodcastShow,
  SiteSettingsMap,
  VideoItem,
} from '../types/database';

/**
 * بيانات أولية للعرض والمعاينة فقط عندما لا تكون متغيرات Supabase مضبوطة بعد.
 * بمجرد إضافة VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY تعتمد المجلة كلياً على قاعدة البيانات الفعلية.
 */

export const IMG_HERO = '/src/assets/images/hero_lead_editorial_1798310498640.jpg';
export const IMG_PHILOSOPHY = '/src/assets/images/editorial_philosophy_1798310498756.jpg';
export const IMG_CINEMA = '/src/assets/images/editorial_cinema_1798310499161.jpg';
export const IMG_ART = '/src/assets/images/editorial_baghdad_art_1798310499651.jpg';
export const IMG_PODCAST = '/src/assets/images/podcast_studio_1798310500002.jpg';
export const IMG_POETRY = '/src/assets/images/poetry_twilight_1798310499563.jpg';

export const PREVIEW_SETTINGS: SiteSettingsMap = {
  general: {
    site_name: 'المساحة',
    site_name_en: 'ALMASAHA',
    tagline: 'مجلة ثقافية فكرية معاصرة',
    identity: 'عراقية المنشأ · عربية الأفق · عالمية الاهتمامات',
    founder: 'مصطفى ناظم',
    copyright: `© ${new Date().getFullYear()} مجلة المساحة ALMASAHA. جميع الحقوق محفوظة.`,
    contact_email: 'fdm42143@gmail.com',
    newsletter_enabled: true,
  },
  social: {
    x: '',
    instagram: '',
    youtube: '',
    telegram: '',
  },
  seo: {
    default_title: 'المساحة | مجلة ثقافية وفكرية وأدبية معاصرة',
    default_description:
      'منصة مستقلة للإنسان والفكر والأدب والثقافة والمعرفة — عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.',
  },
  pages: {
    about_intro: '',
    about_mission: '',
    about_vision: '',
    contact_note: '',
    contact_inquiries: '',
    contact_suggestions: '',
    contact_complaints: '',
    privacy_content: '',
    terms_content: '',
    editorial_policy_content: '',
  },
};

export const PREVIEW_CATEGORIES: Category[] = [
  { id: 'cat-literature', slug: 'literature', name_ar: 'الأدب', name_en: 'Literature', description: 'مقالات ودراسات في الأدب العربي والعالمي وتحولات السرد.', display_order: 1, is_active: true },
  { id: 'cat-poetry', slug: 'poetry', name_ar: 'الشعر', name_en: 'Poetry', description: 'قصائد معاصرة وكلاسيكية وبورتريهات شعرية وقراءات في الإيقاع.', display_order: 2, is_active: true },
  { id: 'cat-fiction', slug: 'fiction', name_ar: 'الرواية والقصة', name_en: 'Fiction', description: 'نصوص سردية ومراجعات نقدية للرواية والقصة القصيرة.', display_order: 3, is_active: true },
  { id: 'cat-philosophy', slug: 'philosophy', name_ar: 'الفكر والفلسفة', name_en: 'Philosophy', description: 'تأملات فلسفية وقراءات في الفكر المعاصر وأسئلة المعنى.', display_order: 4, is_active: true },
  { id: 'cat-culture', slug: 'culture', name_ar: 'الثقافة', name_en: 'Culture', description: 'مشاهد ثقافية وقضايا الفضاء العام والذاكرة الجمعية.', display_order: 5, is_active: true },
  { id: 'cat-politics', slug: 'politics', name_ar: 'السياسة', name_en: 'Politics', description: 'تحليلات هادئة للشؤون العامة وتحولات السياسة والإقليم.', display_order: 6, is_active: true },
  { id: 'cat-society', slug: 'society', name_ar: 'المجتمع والإنسان', name_en: 'Society', description: 'قصص إنسانية وتحولات اجتماعية من العراق والعالم العربي.', display_order: 7, is_active: true },
  { id: 'cat-history', slug: 'history', name_ar: 'التاريخ', name_en: 'History', description: 'إضاءات تاريخية وحضارية وتأملات في الذاكرة والأرشيف.', display_order: 8, is_active: true },
  { id: 'cat-science', slug: 'science', name_ar: 'العلوم والتكنولوجيا', name_en: 'Science & Tech', description: 'العلوم المعاصرة وأثر التقنية والتحولات الرقمية في الإنسان.', display_order: 9, is_active: true },
  { id: 'cat-arts', slug: 'arts', name_ar: 'الفنون', name_en: 'Arts', description: 'التشكيل والعمارة والتصميم والموسيقى الكلاسيكية والمعاصرة.', display_order: 10, is_active: true },
  { id: 'cat-cinema', slug: 'cinema', name_ar: 'السينما والمسرح', name_en: 'Cinema & Stage', description: 'نقد سينمائي ومسرحي وحوارات مع صنّاع الصورة والخشبة.', display_order: 11, is_active: true },
  { id: 'cat-dialogues', slug: 'dialogues', name_ar: 'الحوارات', name_en: 'Dialogues', description: 'لقاءات معمّقة مع مفكرين وأدباء وفنانين وباحثين.', display_order: 12, is_active: true },
  { id: 'cat-investigations', slug: 'investigations', name_ar: 'التحقيقات والدراسات', name_en: 'Investigations', description: 'ملفات استقصائية ودراسات مطوّلة مبنية على البحث والتوثيق.', display_order: 13, is_active: true },
  { id: 'cat-podcasts', slug: 'podcasts', name_ar: 'الصوت والبودكاست', name_en: 'Podcasts', description: 'حلقات صوتية وحوارات مفتوحة تُصغي للأفكار على مهل.', display_order: 14, is_active: true },
  { id: 'cat-videos', slug: 'videos', name_ar: 'المرئيات', name_en: 'Videos', description: 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة.', display_order: 15, is_active: true },
];

export const PREVIEW_AUTHORS: Author[] = [
  {
    id: 'auth-mustafa',
    user_id: null,
    slug: 'mustafa-nadhim',
    display_name: 'مصطفى ناظم',
    title: 'المؤسس ورئيس التحرير',
    bio: 'مؤسس مجلة المساحة ومطورها. يكتب في الثقافة المعاصرة والعمارة الفكرية والفضاء الرقمي العربي.',
    literary_biography: 'يعمل على بناء منصات ثقافية مستقلة تجمع بين رصانة التحرير وجودة التصميم الرقمي المعاصر، انطلاقاً من العراق نحو أفق عربي وعالمي.',
    avatar_url: null,
    is_poet: false,
    is_editorial_board: true,
    is_featured: true,
    followers_count: 1420,
    articles_count: 4,
  },
  {
    id: 'auth-noor',
    user_id: null,
    slug: 'noor-al-khalidi',
    display_name: 'نور الخالدي',
    title: 'شاعرة وباحثة أدبية',
    bio: 'تكتب في الشعرية الحديثة وتحولات قصيدة النثر في العراق وبلاد الشام.',
    literary_biography: 'صدر لها مجموعتان شعريتان، ونُشرت دراساتها النقدية في عدد من الدوريات الثقافية العربية.',
    avatar_url: null,
    is_poet: true,
    is_editorial_board: true,
    is_featured: true,
    followers_count: 890,
    articles_count: 3,
  },
  {
    id: 'auth-tariq',
    user_id: null,
    slug: 'tariq-al-samir',
    display_name: 'طارق السامر',
    title: 'ناقد سينمائي ومؤرخ فنون',
    bio: 'متخصص في تاريخ السينما المستقلة والجماليات البصرية في الفن العراقي الحديث.',
    literary_biography: 'حاضر في جامعات ومؤسسات ثقافية حول قراءة الصورة وتحولات التلقي في العصر الرقمي.',
    avatar_url: null,
    is_poet: false,
    is_editorial_board: true,
    is_featured: true,
    followers_count: 640,
    articles_count: 3,
  },
  {
    id: 'auth-salma',
    user_id: null,
    slug: 'salma-abdulrahman',
    display_name: 'د. سلمى عبد الرحمن',
    title: 'أستاذة الفلسفة المعاصرة',
    bio: 'تتناول في كتاباتها فلسفة اللغة والذاكرة الجمعية والأخلاقيات التقنية.',
    literary_biography: 'لها عدة مؤلفات وأبحاث مترجمة حول الفينومينولوجيا والمدينة العربية المعاصرة.',
    avatar_url: null,
    is_poet: false,
    is_editorial_board: false,
    is_featured: true,
    followers_count: 780,
    articles_count: 2,
  },
  {
    id: 'auth-yousif',
    user_id: null,
    slug: 'yousif-haddad',
    display_name: 'يوسف حداد',
    title: 'شاعر ومترجم',
    bio: 'يكتب قصيدة التفعيلة والنثر ويترجم مختارات من الشعر الأوروبي الحديث.',
    literary_biography: 'يهتم بإيقاع اليومي واستعادة الذاكرة النهرية في الشعر العراقي المعاصر.',
    avatar_url: null,
    is_poet: true,
    is_editorial_board: false,
    is_featured: true,
    followers_count: 520,
    articles_count: 2,
  },
];

const catById = (id: string) => PREVIEW_CATEGORIES.find((c) => c.id === id) ?? null;
const authById = (id: string) => PREVIEW_AUTHORS.find((a) => a.id === id) ?? null;

export const PREVIEW_ARTICLES: Article[] = [
  {
    id: 'art-1',
    slug: 'architecture-of-memory-in-baghdad',
    title: 'عمارة الذاكرة: كيف تقرأ بغداد نفسها بين القوس الحجري والشاشة المضيئة؟',
    subtitle: 'في معنى أن تظل المدينة حيّة بوصفها نصاً مفتوحاً على القراءة والتأويل، لا مجرد أرشيف من الصور الحنينية.',
    excerpt: 'ليس الحنين إلى الأمكنة القديمة عجزاً عن مواكبة الحاضر؛ أحياناً يكون شكلاً هادئاً من أشكال المقاومة ضد التسرّع الرقمي الذي يمحو طبقات الذاكرة.',
    cover_image_url: IMG_HERO,
    cover_caption: 'فناء معماري معاصر يستلهم هندسة الأقواس البغدادية وضوء الصباح.',
    author_id: 'auth-mustafa',
    category_id: 'cat-culture',
    kind: 'dossier',
    status: 'published',
    is_featured: true,
    is_editors_pick: true,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 9,
    published_at: '2026-12-20T09:00:00Z',
    created_at: '2026-12-20T09:00:00Z',
    views_count: 4280,
    author: authById('auth-mustafa'),
    category: catById('cat-culture'),
    tags: [
      { id: 't1', slug: 'baghdad', name: 'بغداد' },
      { id: 't2', slug: 'urban-space', name: 'الفضاء الحضري' },
    ],
    blocks: [
      {
        id: 'b1',
        block_order: 1,
        block_type: 'paragraph',
        content: {
          text: 'في كل صباح تعبر فيه الشمس أقواس الأفنية القديمة، تبدو المدينة وكأنها تعيد كتابة جملتها الأولى. لم تكن العمارة البغدادية يوماً مجرد جدران تقي من الحر، بل كانت فلسفة متكاملة في تنظيم العلاقة بين الداخل والخارج، وبين الصمت والضجيج، وبين الفرد والجماعة.',
        },
      },
      {
        id: 'b2',
        block_order: 2,
        block_type: 'heading2',
        content: { text: 'المكان بوصفه كتاباً مقروءاً' },
      },
      {
        id: 'b3',
        block_order: 3,
        block_type: 'paragraph',
        content: {
          text: 'حين ننظر إلى المدن العربية المعاصرة، نلاحظ توتراً عميقاً بين ذاكرة بصرية بطيئة ومتأنية، وإيقاع رقمي يفرض علينا استهلاك المعنى في ثوانٍ معدودة. السؤال الذي تطرحه المساحة هنا ليس كيف نعود إلى الماضي، بل كيف نمنح الحاضر ثقلاً معرفياً وجمالياً يشبهنا.',
        },
      },
      {
        id: 'b4',
        block_order: 4,
        block_type: 'quote',
        content: {
          text: 'المدينة التي تحترم ذاكرتها لا تخاف من الحداثة، لأنها تعرف كيف تتحاور معها بوصفها ندّاً لا تابعاً.',
          attribution: 'من افتتاحية ملف عمارة الذاكرة',
        },
      },
      {
        id: 'b5',
        block_order: 5,
        block_type: 'heading2',
        content: { text: 'نحو فضاء ثقافي يستعيد الهدوء' },
      },
      {
        id: 'b6',
        block_order: 6,
        block_type: 'paragraph',
        content: {
          text: 'المجلة الثقافية الرقمية لا ينبغي أن تقلّد صخب الأخبار العاجلة، ولا أن تتحوّل إلى شريط من التنبيهات المتلاحقة. وظيفتها الأسمى أن تصنع فناءً هادئاً للقراءة، يشبه ذلك الفناء الذي يتقاسم فيه القارئ والكاتب كوب الشاي وفكرة طويلة تستحق التأمل.',
        },
      },
      {
        id: 'b7',
        block_order: 7,
        block_type: 'image',
        content: {
          url: IMG_ART,
          caption: 'منحوتات خزفية معاصرة تستحضر الذاكرة الرافدينية في صالة عرض مضاءة بالضوء الطبيعي.',
          alt: 'معرض فن معاصر',
        },
      },
    ],
  },
  {
    id: 'art-2',
    slug: 'slow-reading-in-the-age-of-speed',
    title: 'مديح القراءة البطيئة في عصر الإجابات السريعة',
    subtitle: 'لماذا نحتاج إلى نصوص تقاوم الاختصار، وأفكار لا تُفهم من النظرة الأولى؟',
    excerpt: 'ثمة فرق جوهري بين جمع المعلومات وبين تشكل الوعي. القراءة المتأنية ليست ترفاً نخبوياً، بل شرطاً أساسياً لصون حريتنا في التفكير.',
    cover_image_url: IMG_PHILOSOPHY,
    author_id: 'auth-salma',
    category_id: 'cat-philosophy',
    kind: 'article',
    status: 'published',
    is_featured: false,
    is_editors_pick: true,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 7,
    published_at: '2026-12-18T11:30:00Z',
    created_at: '2026-12-18T11:30:00Z',
    views_count: 2940,
    author: authById('auth-salma'),
    category: catById('cat-philosophy'),
    blocks: [
      {
        id: 'p1',
        block_order: 1,
        block_type: 'paragraph',
        content: {
          text: 'تعدنا الخوارزميات دائماً بملخصات فورية لكتب لم نقرأها، وبآراء جاهزة عن أسئلة لم نعش قلقها بعد. لكن الفكر الإنساني لم ينضج يوماً داخل الخلاصات، بل داخل الهوامش والترددات والعودة إلى الفقرة ذاتها مرتين أو ثلاثاً.',
        },
      },
      {
        id: 'p2',
        block_order: 2,
        block_type: 'quote',
        content: {
          text: 'ما يُقرأ على عجل يُنسى على عجل؛ وما يبقى في الذاكرة هو ذاك الذي غيّر إيقاع تنفسنا ونحن نقلب الصفحة.',
        },
      },
      {
        id: 'p3',
        block_order: 3,
        block_type: 'paragraph',
        content: {
          text: 'الكتابة الجيدة تمنح القارئ مسافة كافية كي يكمل الجملة بخياله وتجربته الخاصة. وحين نحرم أنفسنا من هذه المسافة، نتحول إلى مستهلكين لصوت واحد مكرر يفتقر إلى الدهشة.',
        },
      },
    ],
  },
  {
    id: 'art-3',
    slug: 'independent-cinema-and-silence',
    title: 'شعرية الصمت في السينما المستقلة: حين تقول الكاميرا أقل مما تعني',
    subtitle: 'قراءة جمالية في اللقطة الطويلة ودور الفراغ الصوتي في بناء التوتر الدرامي المعاصر.',
    excerpt: 'في مقابل الإيقاع اللاهث لصناعة الترفيه السريع، تراهن السينما المؤلفية على انتظار المشاهد وعلى الضوء الذي يمشي ببطء فوق الجدار.',
    cover_image_url: IMG_CINEMA,
    author_id: 'auth-tariq',
    category_id: 'cat-cinema',
    kind: 'article',
    status: 'published',
    is_featured: false,
    is_editors_pick: true,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 8,
    published_at: '2026-12-16T15:00:00Z',
    created_at: '2026-12-16T15:00:00Z',
    views_count: 2310,
    author: authById('auth-tariq'),
    category: catById('cat-cinema'),
    blocks: [
      {
        id: 'c1',
        block_order: 1,
        block_type: 'paragraph',
        content: {
          text: 'لا تُقاس قوة المشهد السينمائي بعدد القطعات أو ارتفاع الموسيقى التصويرية، بل بالمساحة التي يتركها الصمت كي يسمع المتفرج صدى الشخصيات في داخله. في الصالة المظلمة، تصبح شاشة الضوء مرآة هادئة لأسئلة غير محسومة.',
        },
      },
      {
        id: 'c2',
        block_order: 2,
        block_type: 'heading2',
        content: { text: 'الزمن الحقيقي داخل الكادر' },
      },
      {
        id: 'c3',
        block_order: 3,
        block_type: 'paragraph',
        content: {
          text: 'حين يختار المخرج أن يُبقي الكاميرا ثابتة بعد خروج الممثلين من الغرفة، فإنه يدعونا إلى أن نرى الغياب بوصفه حضورًا كثيفًا. هنا يتقاطع الفن السينمائي مع الشعر، إذ يعتمد كلاهما على ما يُترك غير منطوق.',
        },
      },
    ],
  },
  {
    id: 'art-4',
    slug: 'mesopotamian-form-contemporary-ceramics',
    title: 'من الطين الأول إلى الغاليري المعاصر: استعادة الشكل الرافديني في التشكيل الحديث',
    subtitle: 'كيف يجد النحاتون الشباب لغة عالمية عبر حوار خامات الأرض القديمة مع فراغ العرض الحديث؟',
    excerpt: 'ليست العودة إلى الرمز الرافديني نزعة متحفية، بل محاولة لتحرير المادة الخام من الزخرفية واستعادة طاقتها النحتية الصافية.',
    cover_image_url: IMG_ART,
    author_id: 'auth-tariq',
    category_id: 'cat-arts',
    kind: 'investigation',
    status: 'published',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 10,
    published_at: '2026-12-14T10:00:00Z',
    created_at: '2026-12-14T10:00:00Z',
    views_count: 1850,
    author: authById('auth-tariq'),
    category: catById('cat-arts'),
    blocks: [
      {
        id: 'a1',
        block_order: 1,
        block_type: 'paragraph',
        content: {
          text: 'في جولاتنا بين محترفات الخزف والنحت المعاصر، تتكرر ظاهرة لافتة: انحياز متزايد نحو الألوان الترابية المطفأة، والسطوح التي تحتفظ بأثر الأصابع، بعيداً عن الصقل الصناعي اللامع.',
        },
      },
    ],
  },
  {
    id: 'art-5',
    slug: 'dialogue-on-arabic-novel-margins',
    title: 'حوار مفتوح: أين تسكن الرواية العربية حين تغادر مراكز النشر التقليدية؟',
    subtitle: 'لقاء مطوّل حول الجغرافيات الجديدة للسرد، والتحول الرقمي في التلقي والنقد.',
    excerpt: 'تبدّلت خرائط السرد خلال العقدين الأخيرين، وظهرت أصوات شابة تكتب من الهوامش والمدن البعيدة بحساسية جمالية مغايرة.',
    cover_image_url: IMG_PHILOSOPHY,
    author_id: 'auth-mustafa',
    category_id: 'cat-dialogues',
    kind: 'dialogue',
    status: 'published',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 12,
    published_at: '2026-12-12T08:00:00Z',
    created_at: '2026-12-12T08:00:00Z',
    views_count: 1620,
    author: authById('auth-mustafa'),
    category: catById('cat-dialogues'),
    blocks: [
      {
        id: 'd1',
        block_order: 1,
        block_type: 'paragraph',
        content: {
          text: 'لم تعد الرواية رهينة عاصمة واحدة أو دار نشر تقليدية. لقد أتاحت المنصات المستقلة والمبادرات الثقافية ولادة دوائر قراءة أكثر جرأة وحميمية في آن واحد.',
        },
      },
    ],
  },
  {
    id: 'art-6',
    slug: 'poem-bridges-over-dusk',
    title: 'جسورٌ من ضوءٍ خافت',
    subtitle: 'قصيدة عن النهر، والوقت الذي يتريث فوق الماء قبل هبوط الليل.',
    excerpt: 'تقفُ النخلةُ عندَ آخرِ الجسرِ\nكأنها تُصغي إلى اسمِ النهرِ وهو يتبدّلُ في المساء.',
    cover_image_url: IMG_POETRY,
    author_id: 'auth-noor',
    category_id: 'cat-poetry',
    kind: 'poem',
    poetry_type: 'قصيدة نثر',
    body_text: `تقفُ النخلةُ عندَ آخرِ الجسرِ
كأنها تُصغي إلى اسمِ النهرِ وهو يتبدّلُ في المساء.
لا الريحُ تستعجلُ أوراقَها،
ولا المرايا التي انكسرتْ فوقَ الموجِ
تطلبُ منّا أن نجمعَ شظاياها.

نمشي على مهلٍ
كما لو أنَّ المدينةَ لم تغلقْ دفاترَها بعد،
نتركُ خطواتِنا للضوءِ الخافتِ
ونكتبُ أسماءَ الذين عبروا قبلنا
على حافةِ الغيمِ الساكن.

في آخرِ الشارعِ،
مصباحٌ واحدٌ يعرفُ حكايتَنا كاملةً،
لكنّه يُفضّلُ أن يبتسمَ في صمتٍ
كلّما مالَ الظلُّ نحوَ دجلة.`,
    status: 'published',
    is_featured: false,
    is_editors_pick: true,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 3,
    published_at: '2026-12-19T18:00:00Z',
    created_at: '2026-12-19T18:00:00Z',
    views_count: 3120,
    author: authById('auth-noor'),
    category: catById('cat-poetry'),
  },
  {
    id: 'art-7',
    slug: 'poem-evening-letter-to-memory',
    title: 'رسالة مسائية إلى الذاكرة',
    subtitle: 'مقطوعة شعرية من ديوان لم يطبع بعد.',
    excerpt: 'يا ذاكرتي، لا تُرتّبي الغرفةَ كلَّها\nاتركي كتاباً مفتوحاً على الطاولةِ للغد.',
    cover_image_url: null,
    author_id: 'auth-yousif',
    category_id: 'cat-poetry',
    kind: 'poem',
    poetry_type: 'تفعيلة',
    body_text: `يا ذاكرتي، لا تُرتّبي الغرفةَ كلَّها،
اتركي كتاباً مفتوحاً على الطاولةِ للغد،
وفنجاناً يشبهُ مطرَ تشرينَ في أولِه.

كم مرّةً سألَ العابرونَ عنِ البابِ القديم؟
وقلتُ لهم: البابُ ليسَ من خشبٍ وحدَهُ،
البابُ نبرةُ صوتٍ تحفظُ أسماءَ الأصحابِ
حين يبردُ المساءُ وتطولُ المسافات.`,
    status: 'published',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 2,
    published_at: '2026-12-15T20:00:00Z',
    created_at: '2026-12-15T20:00:00Z',
    views_count: 1490,
    author: authById('auth-yousif'),
    category: catById('cat-poetry'),
  },
  {
    id: 'art-8',
    slug: 'poem-quiet-houses',
    title: 'منازلُ تحفظُ المطر',
    subtitle: 'أبيات عمودية في السكينة والانتماء.',
    excerpt: 'على مهلٍ يعودُ الليلُ يُلقي\nعلى الشرفاتِ أثوابَ السكونِ',
    cover_image_url: null,
    author_id: 'auth-noor',
    category_id: 'cat-poetry',
    kind: 'poem',
    poetry_type: 'عمودي',
    body_text: `على مهلٍ يعودُ الليلُ يُلقي
على الشرفاتِ أثوابَ السكونِ

ويُصغي للندى في كلِّ غصنٍ
كأنَّ الأرضَ تبوحُ بالشجونِ

منازلُنا وإن طالَ الغيابُ
تُخبّئُ دفءَها خلفَ العيونِ`,
    status: 'published',
    is_featured: false,
    is_editors_pick: false,
    is_visible: true,
    allow_comments: true,
    reading_time_minutes: 2,
    published_at: '2026-12-10T19:00:00Z',
    created_at: '2026-12-10T19:00:00Z',
    views_count: 1120,
    author: authById('auth-noor'),
    category: catById('cat-poetry'),
  },
];

export const PREVIEW_PODCAST_SHOWS: PodcastShow[] = [
  {
    id: 'show-1',
    slug: 'almasaha-audio',
    title: 'بودكاست المساحة',
    description: 'حوارات صوتية هادئة مع كتّاب وشعراء ومفكرين وفنانين حول الأسئلة التي لا تجد مكانها في الصخب اليومي.',
    host_name: 'مصطفى ناظم',
    cover_image_url: IMG_PODCAST,
    category_id: 'cat-podcasts',
    is_active: true,
    episodes_count: 2,
  },
  {
    id: 'show-2',
    slug: 'reading-margins',
    title: 'هوامش القراءة',
    description: 'رحلة شهرية داخل كتاب واحد، نقرأ فصوله ونناقش ما تركه في الفكر والأدب المعاصر.',
    host_name: 'نور الخالدي',
    cover_image_url: IMG_PHILOSOPHY,
    category_id: 'cat-literature',
    is_active: true,
    episodes_count: 1,
  },
];

export const PREVIEW_PODCAST_EPISODES: PodcastEpisode[] = [
  {
    id: 'ep-1',
    show_id: 'show-1',
    slug: 'ep-1-why-independent-journals',
    title: 'لماذا نحتاج إلى مجلات ثقافية مستقلة اليوم؟',
    description: 'نقاش مفتوح حول دور المنصات المعرفية الهادئة في صناعة الوعي وبناء مجتمع قراءة حقيقي خارج سباق الانتشار السريع.',
    audio_url: '',
    cover_image_url: IMG_PODCAST,
    duration_seconds: 2140,
    episode_number: 1,
    published_at: '2026-12-18T12:00:00Z',
    is_published: true,
    show: PREVIEW_PODCAST_SHOWS[0],
  },
  {
    id: 'ep-2',
    show_id: 'show-1',
    slug: 'ep-2-memory-and-baghdad-architecture',
    title: 'المدينة والذاكرة: كيف يتشكل المكان في مخيلتنا؟',
    description: 'حوار مع معماريين وباحثين حول علاقة الفضاء العام بالعادات الثقافية والكتابة الأدبية.',
    audio_url: '',
    cover_image_url: IMG_HERO,
    duration_seconds: 1860,
    episode_number: 2,
    published_at: '2026-12-10T12:00:00Z',
    is_published: true,
    show: PREVIEW_PODCAST_SHOWS[0],
  },
  {
    id: 'ep-3',
    show_id: 'show-2',
    slug: 'ep-3-poetics-of-everyday',
    title: 'شعرية التفاصيل اليومية في القصيدة المعاصرة',
    description: 'كيف التفت الشعراء الجدد إلى اللغة المحكية واللحظات العابرة بوصفها مادة جمالية خصبة.',
    audio_url: '',
    cover_image_url: IMG_POETRY,
    duration_seconds: 1590,
    episode_number: 1,
    published_at: '2026-12-04T12:00:00Z',
    is_published: true,
    show: PREVIEW_PODCAST_SHOWS[1],
  },
];

export const PREVIEW_VIDEOS: VideoItem[] = [
  {
    id: 'vid-1',
    slug: 'light-and-stone-short-essay',
    title: 'مقال بصري: الضوء والحجر في الفناء البغدادي',
    description: 'جولة تأملية قصيرة توثّق تفاعل العمارة المحلية مع ساعات النهار والظل.',
    cover_image_url: IMG_HERO,
    video_url: '',
    embed_provider: 'storage',
    category_id: 'cat-arts',
    duration_seconds: 485,
    published_at: '2026-12-17T16:00:00Z',
    is_published: true,
    views_count: 1420,
    category: catById('cat-arts'),
  },
  {
    id: 'vid-2',
    slug: 'cinema-projector-memory',
    title: 'ذاكرة الصالة المظلمة: حكاية دور السينما المستقلة',
    description: 'تقرير ثقافي يستعرض أثر صالات العرض القديمة في تشكيل الذائقة البصرية.',
    cover_image_url: IMG_CINEMA,
    video_url: '',
    embed_provider: 'storage',
    category_id: 'cat-cinema',
    duration_seconds: 620,
    published_at: '2026-12-11T16:00:00Z',
    is_published: true,
    views_count: 980,
    category: catById('cat-cinema'),
  },
  {
    id: 'vid-3',
    slug: 'sculpting-clay-studio-visit',
    title: 'زيارة مرسم: حوار مع الطين والضوء',
    description: 'لقاء قصير داخل محترف خزف معاصر يستلهم التراث الرافديني بلغة تجريدية.',
    cover_image_url: IMG_ART,
    video_url: '',
    embed_provider: 'storage',
    category_id: 'cat-arts',
    duration_seconds: 540,
    published_at: '2026-12-06T16:00:00Z',
    is_published: true,
    views_count: 760,
    category: catById('cat-arts'),
  },
];
