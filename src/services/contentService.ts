import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  dedupeFetch,
  invalidateCachePrefix,
  peekCached,
  setCached,
} from '../lib/dataCache';
import {
  AUDIO_WORKS_SHOW_SLUG,
  episodeToAudioWork,
  type AudioWork,
  type AudioWorkType,
} from '../lib/audioWorksConfig';
import {
  DEFAULT_HOMEPAGE_MEDIA_SETTINGS,
  DEFAULT_HOMEPAGE_VIDEOS_CONFIG,
  normalizeHomepageMediaSettings,
  normalizeHomepageVideosConfig,
} from '../lib/homepageMediaSettings';
import { hydratePodcastEpisode } from '../lib/podcastMeta';
import { isIraqiPopularPoem } from '../lib/poetryConfig';
import type {
  Article,
  ArticleBlock,
  Author,
  Category,
  ContentKind,
  PodcastEpisode,
  PodcastShow,
  SiteSettingsMap,
  VideoItem,
  VideoSection,
} from '../types/database';

const SETTINGS_TTL_MS = 5 * 60_000;
const CATALOG_TTL_MS = 2 * 60_000;
const LIST_TTL_MS = 60_000;
const DETAIL_TTL_MS = 60_000;
const SEARCH_TTL_MS = 30_000;

const SITE_SETTINGS_KEY = 'pub:site_settings';
const CATEGORY_COUNTS_KEY = 'pub:cat_counts';
const PODCAST_SHOWS_KEY = 'pub:podcast_shows';
const AUDIO_WORKS_SHOW_ID_KEY = 'pub:audio_works_show_id';

function categoriesKey(includeInactive = false): string {
  return `pub:categories:${includeInactive ? 'all' : 'active'}`;
}

export interface FetchArticlesOptions {
  categorySlug?: string;
  authorSlug?: string;
  kind?: ContentKind;
  excludeKind?: ContentKind;
  featuredOnly?: boolean;
  editorsPickOnly?: boolean;
  sortBy?: 'latest' | 'popular';
  limit?: number;
  offset?: number;
  includeBody?: boolean;
  excludeId?: string;
  excludeUserSubmitted?: boolean;
  forceRefresh?: boolean;
}

function articlesCacheKey(options?: FetchArticlesOptions): string {
  const normalized = {
    c: options?.categorySlug ?? '',
    a: options?.authorSlug ?? '',
    k: options?.kind ?? '',
    ek: options?.excludeKind ?? '',
    f: Boolean(options?.featuredOnly),
    e: Boolean(options?.editorsPickOnly),
    s: options?.sortBy ?? 'latest',
    l: options?.limit ?? 0,
    o: options?.offset ?? 0,
    b: options?.includeBody === false ? 0 : 1,
    x: options?.excludeId ?? '',
    eu: options?.excludeUserSubmitted ? 1 : 0,
  };
  return `pub:articles:${JSON.stringify(normalized)}`;
}

function shouldPersistArticlesQuery(options?: FetchArticlesOptions): boolean {
  if (!options) return false;
  if (options.offset && options.offset > 0) return false;
  if (options.excludeId) return false;
  if (options.kind === 'poem') return true;
  if (options.excludeKind === 'poem') return true;
  if (options.includeBody !== false) return false;
  return (options.limit ?? 0) > 0 && (options.limit ?? 0) <= 60;
}

function articleSlugKey(slug: string): string {
  return `pub:article:${slug}`;
}

export interface FetchAuthorsOptions {
  poetsOnly?: boolean;
  editorialBoardOnly?: boolean;
  featuredOnly?: boolean;
  includeCounts?: boolean;
  forceRefresh?: boolean;
}

function authorsCacheKey(options?: FetchAuthorsOptions): string {
  return `pub:authors:${JSON.stringify({
    p: Boolean(options?.poetsOnly),
    eb: Boolean(options?.editorialBoardOnly),
    f: Boolean(options?.featuredOnly),
    c: options?.includeCounts === false ? 0 : 1,
  })}`;
}

function authorSlugKey(slug: string): string {
  return `pub:author:${slug}`;
}

function podcastEpisodesCacheKey(
  showId?: string,
  options?: { limit?: number; offset?: number }
): string {
  return `pub:podcast_episodes:${JSON.stringify({
    s: showId ?? '',
    l: options?.limit ?? 0,
    o: options?.offset ?? 0,
  })}`;
}

function podcastEpisodeSlugKey(slug: string): string {
  return `pub:podcast_ep:${slug}`;
}

function audioWorksCacheKey(
  workType?: AudioWorkType,
  options?: { limit?: number; offset?: number }
): string {
  return `pub:audio_works:${JSON.stringify({
    t: workType ?? '',
    l: options?.limit ?? 0,
    o: options?.offset ?? 0,
  })}`;
}

function audioWorkSlugKey(slug: string): string {
  return `pub:audio_work:${slug}`;
}

const VIDEO_SECTIONS_KEY = 'pub:video_sections';

function videosCacheKey(
  sectionOrCategorySlug?: string,
  options?: { limit?: number; offset?: number; homepageOnly?: boolean }
): string {
  return `pub:videos:${JSON.stringify({
    c: sectionOrCategorySlug ?? '',
    l: options?.limit ?? 0,
    o: options?.offset ?? 0,
    h: options?.homepageOnly ? 1 : 0,
  })}`;
}

function videoSlugKey(slug: string): string {
  return `pub:video:${slug}`;
}

/**
 * Clears all public catalog/content caches so edits made in AdminDashboard
 * reflect immediately across the site without a full page reload.
 */
export function invalidatePublicContentCache(): void {
  invalidateCachePrefix('pub:');
}

export function peekSiteSettings(): SiteSettingsMap | undefined {
  return peekCached<SiteSettingsMap>(SITE_SETTINGS_KEY, true);
}

export function peekCategories(includeInactive = false): Category[] | undefined {
  return peekCached<Category[]>(categoriesKey(includeInactive), !includeInactive);
}

export function peekCategoryArticleCounts(): Record<string, number> | undefined {
  return peekCached<Record<string, number>>(CATEGORY_COUNTS_KEY, true);
}

export function peekArticles(options?: FetchArticlesOptions): Article[] | undefined {
  return peekCached<Article[]>(articlesCacheKey(options), shouldPersistArticlesQuery(options));
}

export function peekArticleBySlug(slug: string): Article | undefined {
  if (!slug) return undefined;
  return peekCached<Article>(articleSlugKey(slug), false);
}

export function peekAuthors(options?: FetchAuthorsOptions): Author[] | undefined {
  return peekCached<Author[]>(authorsCacheKey(options), true);
}

export function peekAuthorBySlug(slug: string): Author | undefined {
  if (!slug) return undefined;
  return peekCached<Author>(authorSlugKey(slug), false);
}

export function peekPodcastShows(): PodcastShow[] | undefined {
  return peekCached<PodcastShow[]>(PODCAST_SHOWS_KEY, true);
}

export function peekPodcastEpisodes(
  showId?: string,
  options?: { limit?: number; offset?: number }
): PodcastEpisode[] | undefined {
  return peekCached<PodcastEpisode[]>(
    podcastEpisodesCacheKey(showId, options),
    !showId && !(options?.offset && options.offset > 0)
  );
}

export function peekPodcastEpisodeBySlug(slug: string): PodcastEpisode | undefined {
  if (!slug) return undefined;
  return peekCached<PodcastEpisode>(podcastEpisodeSlugKey(slug), false);
}

export function peekAudioWorks(
  workType?: AudioWorkType,
  options?: { limit?: number; offset?: number }
): AudioWork[] | undefined {
  return peekCached<AudioWork[]>(
    audioWorksCacheKey(workType, options),
    !(options?.offset && options.offset > 0)
  );
}

export function peekAudioWorkBySlug(slug: string): AudioWork | undefined {
  if (!slug) return undefined;
  return peekCached<AudioWork>(audioWorkSlugKey(slug), false);
}

export function peekVideoSections(): VideoSection[] | undefined {
  return peekCached<VideoSection[]>(VIDEO_SECTIONS_KEY, true);
}

export function peekVideos(
  sectionOrCategorySlug?: string,
  options?: { limit?: number; offset?: number; homepageOnly?: boolean }
): VideoItem[] | undefined {
  return peekCached<VideoItem[]>(
    videosCacheKey(sectionOrCategorySlug, options),
    !(options?.offset && options.offset > 0)
  );
}

export function peekVideoBySlug(slug: string): VideoItem | undefined {
  if (!slug) return undefined;
  return peekCached<VideoItem>(videoSlugKey(slug), false);
}

export const OFFICIAL_CONTACT_EMAIL = 'fdm42143@gmail.com';

export const DEFAULT_SITE_SETTINGS: SiteSettingsMap = {
  general: {
    site_name: 'المساحة',
    site_name_en: 'ALMASAHA',
    tagline: 'مجلة ثقافية فكرية معاصرة',
    identity: 'عراقية المنشأ · عربية الأفق · عالمية الاهتمامات',
    founder: 'مصطفى ناظم محمد',
    copyright: `© ${new Date().getFullYear()} مجلة المساحة ALMASAHA. جميع الحقوق محفوظة.`,
    contact_email: OFFICIAL_CONTACT_EMAIL,
    newsletter_enabled: true,
  },
  social: {
    x: '',
    instagram: '',
    youtube: '',
    telegram: '',
    facebook: '',
  },
  seo: {
    default_title: 'مجلة المساحة | ALMASAHA — مجلة ثقافية فكرية معاصرة',
    default_description:
      'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.',
  },
  pages: {
    about_intro:
      '«المساحة» مجلة ثقافية وفكرية وأدبية رقمية مستقلة، تُعنى بالكتابة الرصينة والتحليل الهادئ والحوار المفتوح ونشر الآراء والمقالات والدراسات والقصائد بعيداً عن ضجيج الأخبار العاجلة.',
    about_mission:
      'نسعى إلى تقديم فضاء قرائي عربي يحترم وعي القارئ وجمال اللغة، ويهتم بالإنسان والأفكار والفنون والأدب والشعر والنقد والبحوث والمجتمع من منظور منفتح ومتوازن.',
    about_vision:
      'أن تكون المساحة نقطة لقاء دائمة للقرّاء والكتّاب والباحثين والمبدعين، ومنصة تحترم التعددية الفكرية وجودة التحرير ودقة التوثيق.',
    contact_note:
      'يسعدنا تلقي مراسلاتكم واستفساراتكم ومقترحاتكم التحريرية وملاحظاتكم عبر البريد الإلكتروني الرسمي للمجلة.',
    contact_inquiries:
      'للاستفسارات العامة حول المجلة أو الشراكات الثقافية أو طلبات النشر والمشاركات الإعلامية، راسلنا مباشرة مع ذكر موضوع الاستفسار بوضوح.',
    contact_suggestions:
      'نرحّب بأفكار الملفات الثقافية، والموضوعات المقترحة، والحوارات، والمبادرات المعرفية التي تثري تجربة القرّاء.',
    contact_complaints:
      'إذا واجهت مشكلة تقنية، أو لاحظت خطأً تحريرياً، أو كانت لديك شكوى حول مادة منشورة أو تعليق، أرسل التفاصيل والرابط وسنراجعها بجدية وحيادية.',
    privacy_content:
      '## البيانات التي نجمعها عند استخدام الحساب\nعند إنشاء حساب في مجلة المساحة، تُحفظ البيانات الأساسية اللازمة لتشغيل حسابك فقط مثل الاسم والبريد الإلكتروني والصورة الشخصية الاختيارية وتفضيلات القراءة، وتُدار عبر بنية Supabase المحمية بسياسات عزل البيانات (RLS).\n\n## المراسلات والتواصل الرسمي\nالرسائل المرسلة إلى البريد الرسمي للمجلة تُستخدم حصراً للرد على استفساراتكم ومقترحاتكم وشكاواكم، ولا تتم مشاركتها مع أي طرف ثالث أو استخدامها لأغراض تسويقية دون إذنكم.\n\n## التعليقات والمكتبة الخاصة\nقوائم القراءة والمقالات المحفوظة والإشعارات خاصة تماماً بصاحب الحساب ولا يمكن لأي مستخدم آخر الاطلاع عليها. أما التعليقات المنشورة على المقالات فتكون ظاهرة للقراء وفق ضوابط النقاش المعتمدة.\n\n## النشرة البريدية\nيُستخدم البريد الإلكتروني المسجّل في النشرة البريدية لإرسال إصدارات ومختارات المجلة فقط، ويمكن طلب إلغاء الاشتراك في أي وقت.\n\n## التواصل بشأن الخصوصية\nلأي استفسار أو طلب يتعلق ببياناتك الشخصية، يمكنك مراسلتنا مباشرة عبر البريد الرسمي للمجلة.',
    terms_content:
      '## قبول الشروط\nباستخدامك موقع مجلة المساحة | ALMASAHA، فإنك توافق على الالتزام بهذه الشروط والأحكام وبسياسات النشر المعتمدة في المنصة.\n\n## المحتوى المنشور وحقوق الملكية\nجميع المقالات والدراسات والقصائد والمواد المرئية والصوتية المنشورة في المساحة محمية بحقوق الملكية الفكرية لأصحابها وللمجلة. يجوز الاقتباس المعقول منها لأغراض القراءة أو البحث بشرط ذكر اسم الكاتب والمصدر ووضع رابط واضح للمادة الأصلية.\n\n## مسؤولية الكتّاب والآراء المنشورة\nتعبّر الآراء والتحليلات المنشورة عن وجهات نظر كتّابها ولا تعبّر بالضرورة عن رأي هيئة التحرير. تلتزم المساحة بالتعددية الفكرية واحترام حق الاختلاف ضمن أطر النقد المسؤول.\n\n## الحسابات وآداب التعليقات\nتقتصر المشاركة في التعليقات على الأعضاء المسجلين. يُمنع نشر خطاب الكراهية أو التشهير أو الإهانات الشخصية أو الرسائل المزعجة والمحتوى المخالف. تحتفظ إدارة التحرير بحق إخفاء أو حذف التعليقات المخالفة وتقييد أو حظر الحسابات عند الحاجة.\n\n## تعديل الشروط\nتحتفظ المجلة بحق تحديث هذه الشروط عند الحاجة لتواكب تطوير المنصة، وتُعدّ النسخة المنشورة هنا هي النسخة المعتمدة.',
    editorial_policy_content:
      '## الأصالة والدقة\nنرحّب بالمواد الأصيلة المكتوبة بلغة عربية سليمة، مع الالتزام بالتوثيق الواضح عند الاستشهاد بدراسات أو مراجع أو اقتباسات.\n\n## المراجعة التحريرية\nتخضع المواد المقدّمة من الكتّاب المساهمين للمراجعة التحريرية قبل النشر لضمان الجودة والوضوح واتساق الهوية التحريرية.\n\n## الاحترام والتعددية\nتحترم المساحة تنوّع الرؤى الفكرية والجمالية وتنحاز للحوار الهادئ البعيد عن الشخصنة والإساءة.',
  },
  homepage_media: DEFAULT_HOMEPAGE_MEDIA_SETTINGS,
  homepage_videos_config: DEFAULT_HOMEPAGE_VIDEOS_CONFIG,
};

function getEditorialOrder(author: Author): number {
  const raw = author.social_links?.editorial_order;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 9999;
}

export async function fetchSiteSettings(options?: {
  forceRefresh?: boolean;
}): Promise<SiteSettingsMap> {
  if (!isSupabaseConfigured || !supabase) return DEFAULT_SITE_SETTINGS;
  const client = supabase;
  return dedupeFetch(
    SITE_SETTINGS_KEY,
    async () => {
      const { data, error } = await client.from('site_settings').select('key, value');
      if (error) throw error;
      if (!data || data.length === 0) return DEFAULT_SITE_SETTINGS;
      const map: Record<string, unknown> = {};
      for (const row of data) {
        map[row.key] = row.value;
      }
      const mergedGeneral = { ...DEFAULT_SITE_SETTINGS.general, ...(map.general as object) };
      if (!mergedGeneral.contact_email || !mergedGeneral.contact_email.trim()) {
        mergedGeneral.contact_email = OFFICIAL_CONTACT_EMAIL;
      }
      return {
        general: mergedGeneral,
        social: { ...DEFAULT_SITE_SETTINGS.social, ...(map.social as object) },
        seo: { ...DEFAULT_SITE_SETTINGS.seo, ...(map.seo as object) },
        pages: { ...DEFAULT_SITE_SETTINGS.pages, ...(map.pages as object) },
        homepage_media: normalizeHomepageMediaSettings(map.homepage_media),
        homepage_videos_config: normalizeHomepageVideosConfig(map.homepage_videos_config),
      };
    },
    { maxAgeMs: SETTINGS_TTL_MS, persist: true, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchCategories(
  includeInactive = false,
  options?: { forceRefresh?: boolean }
): Promise<Category[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  return dedupeFetch(
    categoriesKey(includeInactive),
    async () => {
      let q = client
        .from('categories')
        .select('*')
        .order('display_order', { ascending: true })
        .order('name_ar', { ascending: true });
      if (!includeInactive) q = q.eq('is_active', true);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Category[];
    },
    { maxAgeMs: CATALOG_TTL_MS, persist: !includeInactive, forceRefresh: options?.forceRefresh }
  );
}

export function isArticlePubliclyVisible(
  article: Pick<Article, 'status' | 'is_visible' | 'scheduled_at'>
): boolean {
  if (article.status !== 'published' || !article.is_visible) return false;
  if (!article.scheduled_at) return true;
  const scheduledMs = new Date(article.scheduled_at).getTime();
  return Number.isNaN(scheduledMs) || scheduledMs <= Date.now();
}

export async function fetchCategoryArticleCounts(options?: {
  forceRefresh?: boolean;
}): Promise<Record<string, number>> {
  if (!isSupabaseConfigured || !supabase) return {};
  const client = supabase;
  return dedupeFetch(
    CATEGORY_COUNTS_KEY,
    async () => {
      const { data, error } = await client
        .from('articles')
        .select('category_id, status, is_visible, scheduled_at')
        .eq('status', 'published')
        .eq('is_visible', true);
      if (error) throw error;
      const counts: Record<string, number> = {};
      for (const row of data ?? []) {
        if (
          !isArticlePubliclyVisible({
            status: row.status as Article['status'],
            is_visible: Boolean(row.is_visible),
            scheduled_at: (row.scheduled_at as string | null) ?? null,
          })
        ) {
          continue;
        }
        const cid = row.category_id as string | null;
        if (cid) counts[cid] = (counts[cid] ?? 0) + 1;
      }
      return counts;
    },
    { maxAgeMs: CATALOG_TTL_MS, persist: true, forceRefresh: options?.forceRefresh }
  ).catch(() => ({}));
}

/**
 * تحميل المقالات مع ربط المؤلف والقسم بالاعتماد على الكاش المحلي أولاً لتقليص الاستعلامات المتتالية.
 */
export async function hydrateArticles(rawRows: Article[]): Promise<Article[]> {
  if (!isSupabaseConfigured || !supabase || rawRows.length === 0) return rawRows;
  const needsHydration = rawRows.some(
    (r) =>
      (r.author_id && !r.author) ||
      (r.category_id && !r.category) ||
      (r.poet_id && !r.poet)
  );
  if (!needsHydration) return rawRows;

  const authMap = new Map<string, Author>();
  const cachedAuthors =
    peekAuthors({ includeCounts: false }) ?? peekAuthors({ includeCounts: true }) ?? [];
  for (const a of cachedAuthors) authMap.set(a.id, a);

  const catMap = new Map<string, Category>();
  const cachedCats = peekCategories(true) ?? peekCategories(false) ?? [];
  for (const c of cachedCats) catMap.set(c.id, c);

  const poetMap = new Map<string, { id: string; slug: string; full_name: string }>();

  const missingAuthorIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.author ? null : r.author_id))
        .filter((id): id is string => Boolean(id) && !authMap.has(id as string))
    )
  );
  const missingCategoryIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.category ? null : r.category_id))
        .filter((id): id is string => Boolean(id) && !catMap.has(id as string))
    )
  );
  const missingPoetIds = Array.from(
    new Set(
      rawRows
        .map((r) => (r.poet ? null : r.poet_id))
        .filter((id): id is string => Boolean(id) && !poetMap.has(id as string))
    )
  );

  if (missingAuthorIds.length > 0 || missingCategoryIds.length > 0 || missingPoetIds.length > 0) {
    const [authRes, catRes, poetRes] = await Promise.allSettled([
      missingAuthorIds.length > 0
        ? supabase.from('authors').select('*').in('id', missingAuthorIds)
        : Promise.resolve({ data: [] as Author[] }),
      missingCategoryIds.length > 0
        ? supabase.from('categories').select('*').in('id', missingCategoryIds)
        : Promise.resolve({ data: [] as Category[] }),
      missingPoetIds.length > 0
        ? supabase.from('poets').select('id,slug,full_name').in('id', missingPoetIds)
        : Promise.resolve({ data: [] as { id: string; slug: string; full_name: string }[] }),
    ]);

    if (authRes.status === 'fulfilled') {
      for (const a of (authRes.value.data ?? []) as Author[]) authMap.set(a.id, a);
    }
    if (catRes.status === 'fulfilled') {
      for (const c of (catRes.value.data ?? []) as Category[]) catMap.set(c.id, c);
    }
    if (poetRes.status === 'fulfilled' && !('error' in poetRes.value && poetRes.value.error)) {
      for (const p of (poetRes.value.data ?? []) as { id: string; slug: string; full_name: string }[]) {
        poetMap.set(p.id, p);
      }
    }
  }

  return rawRows.map((row) => ({
    ...row,
    author: row.author ?? (row.author_id ? authMap.get(row.author_id) ?? null : null),
    category: row.category ?? (row.category_id ? catMap.get(row.category_id) ?? null : null),
    poet: row.poet ?? (row.poet_id ? poetMap.get(row.poet_id) ?? null : null),
  }));
}

const ARTICLE_SUMMARY_COLUMNS_BASE =
  'id,slug,title,subtitle,excerpt,cover_image_url,author_id,category_id,kind,poetry_type,status,is_featured,is_editors_pick,is_visible,reading_time_minutes,published_at,scheduled_at,views_count,created_at';

const ARTICLE_SUMMARY_COLUMNS = `${ARTICLE_SUMMARY_COLUMNS_BASE},poet_id`;

export async function fetchArticles(options?: FetchArticlesOptions): Promise<Article[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;

  const cacheKey = articlesCacheKey(options);
  const persist = shouldPersistArticlesQuery(options);

  return dedupeFetch(
    cacheKey,
    async () => {
      const summaryColsWithUserFlag = `${ARTICLE_SUMMARY_COLUMNS},is_user_submitted`;
      const buildQuery = (columns: string) => {
        let q = client
          .from('articles')
          .select(columns)
          .eq('status', 'published')
          .eq('is_visible', true);

        if (options?.kind) q = q.eq('kind', options.kind);
        if (options?.excludeKind) q = q.neq('kind', options.excludeKind);
        if (options?.featuredOnly) q = q.eq('is_featured', true);
        if (options?.editorsPickOnly) q = q.eq('is_editors_pick', true);
        if (options?.excludeId) q = q.neq('id', options.excludeId);
        return q;
      };

      const preferredColumns =
        options?.includeBody === false
          ? options?.excludeUserSubmitted
            ? summaryColsWithUserFlag
            : ARTICLE_SUMMARY_COLUMNS
          : '*';

      let categoryFilterId: string | null = null;
      if (options?.categorySlug) {
        const categories = await fetchCategories(true);
        const cat = categories.find((c) => c.slug === options.categorySlug);
        if (!cat) return [];
        categoryFilterId = cat.id;
      }

      let authorFilterId: string | null = null;
      if (options?.authorSlug) {
        const authors = await fetchAuthors({ includeCounts: false });
        const authRow = authors.find((a) => a.slug === options.authorSlug);
        if (!authRow) return [];
        authorFilterId = authRow.id;
      }

      const executeQuery = (columns: string) => {
        let q = buildQuery(columns);
        if (categoryFilterId) q = q.eq('category_id', categoryFilterId);
        if (authorFilterId) q = q.eq('author_id', authorFilterId);
        if (options?.sortBy === 'popular') {
          q = q.order('views_count', { ascending: false });
        } else {
          q = q.order('published_at', { ascending: false, nullsFirst: false });
        }
        if (typeof options?.offset === 'number' && options.offset >= 0 && options?.limit) {
          q = q.range(options.offset, options.offset + options.limit - 1);
        } else if (options?.limit) {
          q = q.limit(options.limit);
        }
        return q;
      };

      let { data, error } = await executeQuery(preferredColumns);
      // Graceful fallback if migration 021 (is_user_submitted) or poet_id has not been applied yet
      if (
        error &&
        preferredColumns !== '*' &&
        (error.code === '42703' ||
          (error.message ?? '').toLowerCase().includes('is_user_submitted') ||
          (error.message ?? '').toLowerCase().includes('poet_id'))
      ) {
        const fallbackCols = preferredColumns.includes('is_user_submitted')
          ? ARTICLE_SUMMARY_COLUMNS
          : ARTICLE_SUMMARY_COLUMNS_BASE;
        const retry = await executeQuery(fallbackCols);
        data = retry.data;
        error = retry.error;
        if (
          error &&
          fallbackCols !== ARTICLE_SUMMARY_COLUMNS_BASE &&
          (error.code === '42703' ||
            (error.message ?? '').toLowerCase().includes('poet_id') ||
            (error.message ?? '').toLowerCase().includes('is_user_submitted'))
        ) {
          const retryBase = await executeQuery(ARTICLE_SUMMARY_COLUMNS_BASE);
          data = retryBase.data;
          error = retryBase.error;
        }
      }
      if (error) throw error;
      const articles = (data ?? []) as unknown as Article[];

      // Filter out scheduled future posts (and user-submitted items when excluded) safely client-side
      const now = Date.now();
      const visible = articles.filter((a) => {
        if (options?.excludeUserSubmitted && a.is_user_submitted) return false;
        if (!a.scheduled_at) return true;
        const t = new Date(a.scheduled_at).getTime();
        return Number.isNaN(t) || t <= now;
      });

      return hydrateArticles(visible);
    },
    { maxAgeMs: LIST_TTL_MS, persist, forceRefresh: options?.forceRefresh }
  );
}

/**
 * استعلام مخصّص للشعر الشعبي العراقي والعربي حتى لا تطغى القصائد الفصيحة الحديثة
 * على نتائج الصفحة الرئيسية أو قسم الشعر الشعبي.
 */
export async function fetchPopularPoems(options?: {
  limit?: number;
  forceRefresh?: boolean;
}): Promise<Article[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  const limit = options?.limit ?? 24;
  const cacheKey = `pub:popular_poems:${limit}`;

  return dedupeFetch(
    cacheKey,
    async () => {
      const colsWithAll = `${ARTICLE_SUMMARY_COLUMNS},is_user_submitted`;
      const runSelect = async (
        columns: string,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        modify: (q: any) => any
      ): Promise<Article[]> => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let query: any = client
          .from('articles')
          .select(columns)
          .eq('status', 'published')
          .eq('is_visible', true)
          .eq('kind', 'poem')
          .order('published_at', { ascending: false, nullsFirst: false });
        query = modify(query);
        const { data, error } = await query;
        if (error) {
          if (
            columns !== ARTICLE_SUMMARY_COLUMNS_BASE &&
            (error.code === '42703' ||
              (error.message ?? '').toLowerCase().includes('is_user_submitted') ||
              (error.message ?? '').toLowerCase().includes('poet_id'))
          ) {
            return runSelect(ARTICLE_SUMMARY_COLUMNS_BASE, modify);
          }
          throw error;
        }
        return (data ?? []) as unknown as Article[];
      };

      const categories = await fetchCategories(true).catch(() => [] as Category[]);
      const popularCatIds = categories
        .filter((c) => {
          const slug = (c.slug ?? '').toLowerCase();
          const name = (c.name_ar ?? '').trim();
          return (
            slug === 'iraqi-popular-poetry' ||
            slug.includes('iraqi-popular') ||
            slug.includes('popular-poetry') ||
            name.includes('شعبي') ||
            name.includes('الشعبي') ||
            name.includes('عامي')
          );
        })
        .map((c) => c.id);

      const tasks: Promise<Article[]>[] = [];
      if (popularCatIds.length > 0) {
        tasks.push(
          runSelect(colsWithAll, (q) => q.in('category_id', popularCatIds).limit(Math.max(limit, 40)))
        );
      }

      // Direct poetry_type keyword scan for older/mis-categorized popular poems
      tasks.push(
        runSelect(colsWithAll, (q) =>
          q
            .or(
              'poetry_type.ilike.%شعبي%,poetry_type.ilike.%عامي%,poetry_type.ilike.%ابوذي%,poetry_type.ilike.%أبوذي%,poetry_type.ilike.%دارمي%,poetry_type.ilike.%زهيري%,poetry_type.ilike.%موال%,poetry_type.ilike.%عتاب%,poetry_type.ilike.%نصاوي%,poetry_type.ilike.%زجل%'
            )
            .limit(Math.max(limit, 40))
        )
      );

      // Broader safety scan so tag/subtitle-based popular poems are also found
      tasks.push(runSelect(colsWithAll, (q) => q.limit(200)));

      const settled = await Promise.allSettled(tasks);
      const merged = new Map<string, Article>();
      let anySucceeded = false;
      let firstError: unknown = null;

      for (const res of settled) {
        if (res.status === 'fulfilled') {
          anySucceeded = true;
          for (const row of res.value) {
            if (!merged.has(row.id)) merged.set(row.id, row);
          }
        } else if (!firstError) {
          firstError = res.reason;
        }
      }

      if (!anySucceeded && firstError) throw firstError;

      const hydrated = await hydrateArticles(Array.from(merged.values()));
      const now = Date.now();
      const filtered = hydrated.filter((a) => {
        if (a.is_user_submitted) return false;
        if (a.scheduled_at) {
          const t = new Date(a.scheduled_at).getTime();
          if (!Number.isNaN(t) && t > now) return false;
        }
        return isIraqiPopularPoem(a);
      });

      filtered.sort((a, b) => {
        const ta = a.published_at ? new Date(a.published_at).getTime() : 0;
        const tb = b.published_at ? new Date(b.published_at).getTime() : 0;
        return tb - ta;
      });

      return filtered.slice(0, limit);
    },
    { maxAgeMs: LIST_TTL_MS, persist: false, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchArticleBySlug(
  slug: string,
  options?: { allowUnpublishedOrScheduled?: boolean; forceRefresh?: boolean }
): Promise<Article | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;

  const loader = async (): Promise<Article | null> => {
    const { data, error } = await client
      .from('articles')
      .select('*')
      .eq('slug', slug)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const rawArticle = data as Article;
    if (!options?.allowUnpublishedOrScheduled && !isArticlePubliclyVisible(rawArticle)) {
      return null;
    }

    const hydratedList = await hydrateArticles([rawArticle]);
    const hydrated = hydratedList[0];

    const [blocksRes, tagsRes] = await Promise.allSettled([
      client
        .from('article_blocks')
        .select('*')
        .eq('article_id', data.id)
        .order('block_order', { ascending: true }),
      client
        .from('article_tags')
        .select('tag:tags(*)')
        .eq('article_id', data.id),
    ]);

    const blocks =
      blocksRes.status === 'fulfilled' && !blocksRes.value.error
        ? ((blocksRes.value.data ?? []) as ArticleBlock[])
        : [];

    const tags =
      tagsRes.status === 'fulfilled' && !tagsRes.value.error
        ? (tagsRes.value.data ?? [])
            .map((r) => (r as unknown as { tag: { id: string; slug: string; name: string } }).tag)
            .filter(Boolean)
        : [];

    return {
      ...hydrated,
      blocks,
      tags,
    };
  };

  if (options?.allowUnpublishedOrScheduled) {
    return loader();
  }

  return dedupeFetch(articleSlugKey(slug), loader, {
    maxAgeMs: DETAIL_TTL_MS,
    persist: false,
    forceRefresh: options?.forceRefresh,
  });
}

export async function fetchArticleBlocks(articleId: string): Promise<ArticleBlock[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const { data, error } = await supabase
    .from('article_blocks')
    .select('*')
    .eq('article_id', articleId)
    .order('block_order', { ascending: true });
  if (error) throw error;
  return (data ?? []) as ArticleBlock[];
}

export async function recordArticleView(articleId: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) return;
  try {
    // Lightweight client-side session deduplication (DB RPC enforces real guard)
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const key = `almasaha_viewed_${articleId}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    }
    await supabase.rpc('record_article_view', { target_article_id: articleId });
  } catch {
    // Non-blocking
  }
}

/**
 * تحميل الكتّاب وهيئة التحرير باستعلامين فقط لحساب المتابعين والمقالات (بدون N+1)
 */
export async function fetchAuthors(options?: FetchAuthorsOptions): Promise<Author[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;

  return dedupeFetch(
    authorsCacheKey(options),
    async () => {
      let q = client.from('authors').select('*').order('display_name', { ascending: true });
      if (options?.poetsOnly) q = q.eq('is_poet', true);
      if (options?.editorialBoardOnly) q = q.eq('is_editorial_board', true);
      if (options?.featuredOnly) q = q.eq('is_featured', true);

      const { data, error } = await q;
      if (error) throw error;
      const authors = (data ?? []) as Author[];
      if (authors.length === 0) return [];

      const sortWriters = (list: Author[]) => {
        if (options?.editorialBoardOnly) {
          list.sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b));
        } else {
          list.sort((a, b) => {
            if (Boolean(a.is_featured) !== Boolean(b.is_featured)) {
              return a.is_featured ? -1 : 1;
            }
            const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
            const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (tb !== ta) return tb - ta;
            return a.display_name.localeCompare(b.display_name, 'ar');
          });
        }
        return list;
      };

      if (options?.includeCounts === false) {
        return sortWriters(authors);
      }

      const ids = authors.map((a) => a.id);
      const [followsRes, artsRes] = await Promise.allSettled([
        client.from('author_follows').select('author_id').in('author_id', ids),
        client.from('articles').select('author_id').in('author_id', ids).eq('status', 'published'),
      ]);

      const followerCounts = new Map<string, number>();
      if (followsRes.status === 'fulfilled' && !followsRes.value.error) {
        for (const row of followsRes.value.data ?? []) {
          const id = row.author_id as string;
          followerCounts.set(id, (followerCounts.get(id) ?? 0) + 1);
        }
      }

      const articleCounts = new Map<string, number>();
      if (artsRes.status === 'fulfilled' && !artsRes.value.error) {
        for (const row of artsRes.value.data ?? []) {
          const id = row.author_id as string;
          if (id) articleCounts.set(id, (articleCounts.get(id) ?? 0) + 1);
        }
      }

      const enriched = authors.map((author) => ({
        ...author,
        followers_count: followerCounts.get(author.id) ?? 0,
        articles_count: articleCounts.get(author.id) ?? 0,
      }));

      return sortWriters(enriched);
    },
    { maxAgeMs: CATALOG_TTL_MS, persist: true, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchAuthorBySlug(
  slug: string,
  options?: { forceRefresh?: boolean }
): Promise<Author | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;
  return dedupeFetch(
    authorSlugKey(slug),
    async () => {
      const { data, error } = await client
        .from('authors')
        .select('*')
        .eq('slug', slug)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;

      const { count: followers } = await client
        .from('author_follows')
        .select('id', { count: 'exact', head: true })
        .eq('author_id', data.id);

      return { ...(data as Author), followers_count: followers ?? 0 };
    },
    { maxAgeMs: DETAIL_TTL_MS, persist: false, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchPodcastShows(options?: {
  forceRefresh?: boolean;
}): Promise<PodcastShow[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  return dedupeFetch(
    PODCAST_SHOWS_KEY,
    async () => {
      const { data, error } = await client
        .from('podcast_shows')
        .select('*')
        .eq('is_active', true)
        .neq('slug', AUDIO_WORKS_SHOW_SLUG)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as PodcastShow[];
    },
    { maxAgeMs: CATALOG_TTL_MS, persist: true, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchPodcastEpisodes(
  showId?: string,
  options?: { limit?: number; offset?: number; forceRefresh?: boolean }
): Promise<PodcastEpisode[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  const persist = !showId && !(options?.offset && options.offset > 0);
  return dedupeFetch(
    podcastEpisodesCacheKey(showId, options),
    async () => {
      let q = client
        .from('podcast_episodes')
        .select('*, show:podcast_shows(*)')
        .eq('is_published', true)
        .order('published_at', { ascending: false });
      if (showId) q = q.eq('show_id', showId);
      if (typeof options?.offset === 'number' && options.offset >= 0 && options?.limit) {
        q = q.range(options.offset, options.offset + options.limit - 1);
      } else if (options?.limit) {
        q = q.limit(options.limit);
      }
      const { data, error } = await q;
      if (error) throw error;
      return ((data ?? []) as PodcastEpisode[])
        .filter((ep) => ep.show?.slug !== AUDIO_WORKS_SHOW_SLUG)
        .map(hydratePodcastEpisode);
    },
    { maxAgeMs: LIST_TTL_MS, persist, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchPodcastEpisodeBySlug(
  slug: string,
  options?: { allowUnpublished?: boolean; forceRefresh?: boolean }
): Promise<PodcastEpisode | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;

  const loader = async (): Promise<PodcastEpisode | null> => {
    let q = client
      .from('podcast_episodes')
      .select('*, show:podcast_shows(*)')
      .eq('slug', slug);
    if (!options?.allowUnpublished) {
      q = q.eq('is_published', true);
    }
    const { data, error } = await q.maybeSingle();
    if (error) throw error;
    const ep = (data as PodcastEpisode) ?? null;
    if (!ep || ep.show?.slug === AUDIO_WORKS_SHOW_SLUG) return null;
    return hydratePodcastEpisode(ep);
  };

  if (options?.allowUnpublished) {
    return loader();
  }

  return dedupeFetch(podcastEpisodeSlugKey(slug), loader, {
    maxAgeMs: DETAIL_TTL_MS,
    persist: false,
    forceRefresh: options?.forceRefresh,
  });
}

async function resolveAudioWorksShowId(forceRefresh = false): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;
  return dedupeFetch(
    AUDIO_WORKS_SHOW_ID_KEY,
    async () => {
      const { data: showRow, error: showErr } = await client
        .from('podcast_shows')
        .select('id')
        .eq('slug', AUDIO_WORKS_SHOW_SLUG)
        .maybeSingle();
      if (showErr) throw showErr;
      return showRow?.id ? String(showRow.id) : null;
    },
    { maxAgeMs: SETTINGS_TTL_MS, persist: true, forceRefresh }
  );
}

export async function fetchAudioWorks(
  workType?: AudioWorkType,
  options?: { limit?: number; offset?: number; forceRefresh?: boolean }
): Promise<AudioWork[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  const persist = !(options?.offset && options.offset > 0);
  return dedupeFetch(
    audioWorksCacheKey(workType, options),
    async () => {
      const showId = await resolveAudioWorksShowId(options?.forceRefresh);
      if (!showId) return [];

      let q = client
        .from('podcast_episodes')
        .select('*, show:podcast_shows(*)')
        .eq('show_id', showId)
        .eq('is_published', true)
        .order('published_at', { ascending: false });

      if (!workType) {
        if (typeof options?.offset === 'number' && options.offset >= 0 && options?.limit) {
          q = q.range(options.offset, options.offset + options.limit - 1);
        } else if (options?.limit) {
          q = q.limit(options.limit);
        }
      }

      const { data, error } = await q;
      if (error) throw error;

      const works = ((data ?? []) as PodcastEpisode[]).map(episodeToAudioWork);
      const filtered = workType ? works.filter((w) => w.work_type === workType) : works;
      if (workType && options?.limit) {
        const start = options.offset ?? 0;
        return filtered.slice(start, start + options.limit);
      }
      return filtered;
    },
    { maxAgeMs: LIST_TTL_MS, persist, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchAudioWorkBySlug(
  slug: string,
  options?: { allowUnpublished?: boolean; forceRefresh?: boolean }
): Promise<AudioWork | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;

  const loader = async (): Promise<AudioWork | null> => {
    let q = client
      .from('podcast_episodes')
      .select('*, show:podcast_shows(*)')
      .eq('slug', slug);
    if (!options?.allowUnpublished) {
      q = q.eq('is_published', true);
    }
    const { data, error } = await q.maybeSingle();
    if (error) throw error;
    const ep = (data as PodcastEpisode) ?? null;
    if (!ep || ep.show?.slug !== AUDIO_WORKS_SHOW_SLUG) return null;
    return episodeToAudioWork(ep);
  };

  if (options?.allowUnpublished) {
    return loader();
  }

  return dedupeFetch(audioWorkSlugKey(slug), loader, {
    maxAgeMs: DETAIL_TTL_MS,
    persist: false,
    forceRefresh: options?.forceRefresh,
  });
}

function isMissingVideoSchemaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: unknown }).code ?? '');
  const msg = String((err as { message?: unknown }).message ?? '').toLowerCase();
  return (
    code === '42703' ||
    code === '42P01' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === 'PGRST200' ||
    msg.includes('video_sections') ||
    msg.includes('video_section_id') ||
    msg.includes('show_on_homepage') ||
    msg.includes('is_featured_home') ||
    msg.includes('home_sort_order') ||
    msg.includes('column videos.')
  );
}

export async function fetchVideoSections(options?: {
  forceRefresh?: boolean;
}): Promise<VideoSection[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  return dedupeFetch(
    VIDEO_SECTIONS_KEY,
    async () => {
      const { data, error } = await client
        .from('video_sections')
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: true });
      if (error) {
        if (isMissingVideoSchemaError(error)) return [];
        throw error;
      }
      return (data ?? []) as VideoSection[];
    },
    { maxAgeMs: CATALOG_TTL_MS, persist: true, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchVideos(
  sectionOrCategorySlug?: string,
  options?: { limit?: number; offset?: number; homepageOnly?: boolean; forceRefresh?: boolean }
): Promise<VideoItem[]> {
  if (!isSupabaseConfigured || !supabase) return [];
  const client = supabase;
  const persist = !(options?.offset && options.offset > 0);
  return dedupeFetch(
    videosCacheKey(sectionOrCategorySlug, options),
    async () => {
      const runEnhancedQuery = async (): Promise<VideoItem[]> => {
        let q = client
          .from('videos')
          .select('*, video_section:video_sections(*), category:categories(*)')
          .eq('is_published', true)
          .eq('status', 'published');

        if (options?.homepageOnly) {
          q = q
            .neq('show_on_homepage', false)
            .order('is_featured_home', { ascending: false })
            .order('home_sort_order', { ascending: true })
            .order('published_at', { ascending: false });
        } else {
          q = q.order('published_at', { ascending: false });
        }

        if (sectionOrCategorySlug) {
          const sections = await fetchVideoSections();
          const sec = sections.find((s) => s.slug === sectionOrCategorySlug);
          if (sec) {
            q = q.eq('video_section_id', sec.id);
          } else {
            const categories = await fetchCategories(true);
            const cat = categories.find((c) => c.slug === sectionOrCategorySlug);
            if (!cat) return [];
            q = q.eq('category_id', cat.id);
          }
        }

        if (typeof options?.offset === 'number' && options.offset >= 0 && options?.limit) {
          q = q.range(options.offset, options.offset + options.limit - 1);
        } else if (options?.limit) {
          q = q.limit(options.limit);
        }

        const { data, error } = await q;
        if (error) throw error;
        return (data ?? []) as VideoItem[];
      };

      const runLegacyQuery = async (): Promise<VideoItem[]> => {
        let q = client
          .from('videos')
          .select('*, category:categories(*)')
          .eq('is_published', true)
          .order('published_at', { ascending: false });

        if (sectionOrCategorySlug) {
          const categories = await fetchCategories(true);
          const cat = categories.find((c) => c.slug === sectionOrCategorySlug);
          if (!cat) return [];
          q = q.eq('category_id', cat.id);
        }

        if (typeof options?.offset === 'number' && options.offset >= 0 && options?.limit) {
          q = q.range(options.offset, options.offset + options.limit - 1);
        } else if (options?.limit) {
          q = q.limit(options.limit);
        }

        const { data, error } = await q;
        if (error) throw error;
        return (data ?? []) as VideoItem[];
      };

      try {
        const rows = await runEnhancedQuery();
        // Deduplicate defensively by id
        const seen = new Set<string>();
        return rows.filter((r) => {
          if (seen.has(r.id)) return false;
          seen.add(r.id);
          return r.is_published && (!r.status || r.status === 'published');
        });
      } catch (err) {
        if (!isMissingVideoSchemaError(err)) throw err;
        return runLegacyQuery();
      }
    },
    { maxAgeMs: LIST_TTL_MS, persist, forceRefresh: options?.forceRefresh }
  );
}

export async function fetchVideoBySlug(
  slug: string,
  options?: { allowUnpublished?: boolean; forceRefresh?: boolean }
): Promise<VideoItem | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const client = supabase;

  const loader = async (): Promise<VideoItem | null> => {
    try {
      let q = client
        .from('videos')
        .select('*, video_section:video_sections(*), category:categories(*)')
        .eq('slug', slug);
      if (!options?.allowUnpublished) {
        q = q.eq('is_published', true).eq('status', 'published');
      }
      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return (data as VideoItem) ?? null;
    } catch (err) {
      if (!isMissingVideoSchemaError(err)) throw err;
      let q = client
        .from('videos')
        .select('*, category:categories(*)')
        .eq('slug', slug);
      if (!options?.allowUnpublished) {
        q = q.eq('is_published', true);
      }
      const { data, error } = await q.maybeSingle();
      if (error) throw error;
      return (data as VideoItem) ?? null;
    }
  };

  if (options?.allowUnpublished) {
    return loader();
  }

  return dedupeFetch(videoSlugKey(slug), loader, {
    maxAgeMs: DETAIL_TTL_MS,
    persist: false,
    forceRefresh: options?.forceRefresh,
  });
}

export interface SearchPoetItem {
  id: string;
  slug: string;
  full_name: string;
  english_name?: string | null;
  literary_name?: string | null;
  aliases?: string[] | null;
  poetic_school?: string | null;
  era?: string | null;
  country?: string | null;
  short_bio?: string | null;
  avatar_url?: string | null;
}

export interface SearchFigureItem {
  id: string;
  slug: string;
  full_name: string;
  english_name?: string | null;
  original_name?: string | null;
  aliases?: string[] | null;
  primary_role?: string | null;
  primary_category?: string | null;
  nationality?: string | null;
  short_bio?: string | null;
  avatar_url?: string | null;
}

export interface SearchWorkItem {
  id: string;
  title: string;
  work_type: string;
  year_info?: string | null;
  short_description?: string | null;
  owner_type: 'poet' | 'figure';
  owner_id: string;
  owner_name?: string | null;
  owner_slug?: string | null;
}

export interface SearchMemberItem {
  id: string;
  username?: string | null;
  full_name: string;
  avatar_url?: string | null;
  bio?: string | null;
}

export interface SearchResults {
  articles: Article[];
  poems: Article[];
  poets: SearchPoetItem[];
  figures: SearchFigureItem[];
  works: SearchWorkItem[];
  authors: Author[];
  members: SearchMemberItem[];
  categories: Category[];
  episodes: PodcastEpisode[];
  videos: VideoItem[];
}

function normalizeArabicSearch(raw: string): string {
  return (raw || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sanitizePostgrestLike(raw: string): string {
  return (raw || '').replace(/[,()*%"\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function fuzzyTokenMatch(haystackNorm: string, queryNorm: string): boolean {
  if (!queryNorm) return true;
  if (haystackNorm.includes(queryNorm)) return true;
  const qTokens = queryNorm.split(' ').filter((w) => w.length >= 2);
  if (qTokens.length === 0) return false;
  const hTokens = haystackNorm.split(/\s+/).filter((w) => w.length >= 2);
  let matched = 0;
  for (const qt of qTokens) {
    if (haystackNorm.includes(qt)) {
      matched += 1;
      continue;
    }
    const maxDist = qt.length >= 5 ? 2 : qt.length >= 3 ? 1 : 0;
    if (maxDist > 0 && hTokens.some((ht) => levenshteinDistance(qt, ht) <= maxDist)) {
      matched += 1;
    }
  }
  return matched === qTokens.length || (qTokens.length >= 2 && matched >= Math.ceil(qTokens.length * 0.6));
}

function scoreArabicRelevance(targetText: string, queryNorm: string, secondaryText = ''): number {
  if (!queryNorm) return 1;
  const t = normalizeArabicSearch(targetText);
  const s = normalizeArabicSearch(secondaryText);
  if (t === queryNorm) return 100;
  if (t.startsWith(queryNorm)) return 85;
  if (t.includes(queryNorm)) return 65;
  const tokens = queryNorm.split(' ').filter((w) => w.length >= 2);
  if (tokens.length > 1) {
    const matchedTitle = tokens.filter((tok) => t.includes(tok)).length;
    if (matchedTitle === tokens.length) return 58;
    if (matchedTitle > 0) return 32 + matchedTitle * 5;
  }
  if (fuzzyTokenMatch(t, queryNorm)) return 42;
  if (s.includes(queryNorm)) return 28;
  if (fuzzyTokenMatch(s, queryNorm)) return 18;
  return 10;
}

export function peekSearchAll(query: string, categorySlug?: string): SearchResults | undefined {
  const key = `pub:search:${normalizeArabicSearch(query)}|${categorySlug ?? ''}`;
  return peekCached<SearchResults>(key, false);
}

export async function searchAll(
  query: string,
  categorySlug?: string,
  options?: { forceRefresh?: boolean }
): Promise<SearchResults> {
  const empty: SearchResults = {
    articles: [],
    poems: [],
    poets: [],
    figures: [],
    works: [],
    authors: [],
    members: [],
    categories: [],
    episodes: [],
    videos: [],
  };
  if (!isSupabaseConfigured || !supabase) return empty;
  const client = supabase;

  const qRaw = sanitizePostgrestLike(query);
  const qNorm = normalizeArabicSearch(qRaw);
  const key = `pub:search:${qNorm}|${categorySlug ?? ''}`;

  return dedupeFetch(
    key,
    async () => {
      const qRawStripped = qRaw.replace(/^@+/, '').trim();
      const patternRaw = qRaw ? `%${qRaw}%` : '%';
      const patternMember = qRawStripped ? `%${qRawStripped}%` : '%';
      const patternNorm = qNorm && qNorm !== qRaw.toLowerCase() ? `%${qNorm}%` : '';

      const orArticles = patternNorm
        ? `title.ilike.${patternRaw},title.ilike.${patternNorm},normalized_title.ilike.${patternNorm},subtitle.ilike.${patternRaw},excerpt.ilike.${patternRaw},body_text.ilike.${patternRaw},poetry_type.ilike.${patternRaw}`
        : `title.ilike.${patternRaw},subtitle.ilike.${patternRaw},excerpt.ilike.${patternRaw},body_text.ilike.${patternRaw},poetry_type.ilike.${patternRaw}`;

      const orWorks = patternNorm
        ? `title.ilike.${patternRaw},title.ilike.${patternNorm},normalized_title.ilike.${patternNorm},short_description.ilike.${patternRaw}`
        : `title.ilike.${patternRaw},short_description.ilike.${patternRaw}`;

      const orMembers = patternNorm
        ? `full_name.ilike.${patternRaw},full_name.ilike.${patternNorm},username.ilike.${patternMember},bio.ilike.${patternRaw}`
        : `full_name.ilike.${patternRaw},username.ilike.${patternMember},bio.ilike.${patternRaw}`;

      const normalizeAliases = (val: unknown): string[] => {
        if (!Array.isArray(val)) return [];
        return val.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
      };

      const buildPersonHaystack = (parts: Array<string | null | undefined>, aliases: string[]): string =>
        normalizeArabicSearch([...parts, ...aliases].filter(Boolean).join(' '));

      // Safe public member query (never selects email or sensitive columns)
      const fetchMembers = async (): Promise<SearchMemberItem[]> => {
        const viewRes = await client
          .from('public_member_profiles')
          .select('id, username, full_name, avatar_url, bio')
          .or(orMembers)
          .limit(30);
        if (!viewRes.error && Array.isArray(viewRes.data)) {
          return (viewRes.data as SearchMemberItem[])
            .map((m) => ({
              ...m,
              full_name: m.full_name?.trim() || m.username || 'عضو المساحة',
            }))
            .filter((m) => Boolean(m.full_name?.trim()));
        }
        // Fallback to profiles if migration 022 view hasn't been applied yet
        const profRes = await client
          .from('profiles')
          .select('id, username, full_name, avatar_url, bio')
          .eq('is_banned', false)
          .or(orMembers)
          .limit(30);
        if (!profRes.error && Array.isArray(profRes.data)) {
          return (profRes.data as SearchMemberItem[])
            .filter((m) => Boolean(m.full_name?.trim() || m.username?.trim()))
            .map((m) => ({
              ...m,
              full_name: m.full_name?.trim() || m.username || 'عضو المساحة',
            }));
        }
        return [];
      };

      // Resilient poets search: falls back gracefully if optional 016 columns (literary_name, aliases) are absent,
      // and matches JSONB aliases + Arabic typos client-side
      const fetchPoets = async (): Promise<SearchPoetItem[]> => {
        const fullCols =
          'id, slug, full_name, english_name, literary_name, aliases, era, country, poetic_school, short_bio, avatar_url';
        const baseCols = 'id, slug, full_name, english_name, era, country, short_bio, avatar_url';

        let allRows: SearchPoetItem[] = [];
        const fullRes = await client
          .from('poets')
          .select(fullCols)
          .eq('status', 'published')
          .limit(200);
        if (!fullRes.error && Array.isArray(fullRes.data)) {
          allRows = fullRes.data as SearchPoetItem[];
        } else {
          const baseRes = await client
            .from('poets')
            .select(baseCols)
            .eq('status', 'published')
            .limit(200);
          if (!baseRes.error && Array.isArray(baseRes.data)) {
            allRows = baseRes.data as SearchPoetItem[];
          }
        }

        const matched = qNorm
          ? allRows.filter((p) => {
              const aliases = normalizeAliases(p.aliases);
              const hay = buildPersonHaystack(
                [p.full_name, p.english_name, p.literary_name, p.poetic_school, p.country, p.era, p.short_bio],
                aliases
              );
              return fuzzyTokenMatch(hay, qNorm);
            })
          : allRows;

        return matched
          .map((p) => ({
            ...p,
            aliases: normalizeAliases(p.aliases),
          }))
          .sort((a, b) => {
            const aSec = `${a.literary_name || ''} ${(a.aliases || []).join(' ')} ${a.english_name || ''} ${a.poetic_school || ''} ${a.short_bio || ''}`;
            const bSec = `${b.literary_name || ''} ${(b.aliases || []).join(' ')} ${b.english_name || ''} ${b.poetic_school || ''} ${b.short_bio || ''}`;
            return scoreArabicRelevance(b.full_name, qNorm, bSec) - scoreArabicRelevance(a.full_name, qNorm, aSec);
          })
          .slice(0, 30);
      };

      // Resilient figures search: strictly separated from profiles table, safe against absent 016 columns,
      // and matches JSONB aliases + Arabic typos client-side
      const fetchFigures = async (): Promise<SearchFigureItem[]> => {
        const fullCols =
          'id, slug, full_name, english_name, original_name, aliases, primary_role, primary_category, nationality, short_bio, avatar_url';
        const baseCols =
          'id, slug, full_name, english_name, primary_role, nationality, short_bio, avatar_url';

        let allRows: SearchFigureItem[] = [];
        const fullRes = await client
          .from('figures')
          .select(fullCols)
          .eq('status', 'published')
          .limit(200);
        if (!fullRes.error && Array.isArray(fullRes.data)) {
          allRows = fullRes.data as SearchFigureItem[];
        } else {
          const baseRes = await client
            .from('figures')
            .select(baseCols)
            .eq('status', 'published')
            .limit(200);
          if (!baseRes.error && Array.isArray(baseRes.data)) {
            allRows = baseRes.data as SearchFigureItem[];
          }
        }

        const matched = qNorm
          ? allRows.filter((f) => {
              const aliases = normalizeAliases(f.aliases);
              const hay = buildPersonHaystack(
                [
                  f.full_name,
                  f.english_name,
                  f.original_name,
                  f.primary_role,
                  f.primary_category,
                  f.nationality,
                  f.short_bio,
                ],
                aliases
              );
              return fuzzyTokenMatch(hay, qNorm);
            })
          : allRows;

        return matched
          .map((f) => ({
            ...f,
            aliases: normalizeAliases(f.aliases),
          }))
          .sort((a, b) => {
            const aSec = `${a.original_name || ''} ${(a.aliases || []).join(' ')} ${a.english_name || ''} ${a.primary_role || ''} ${a.primary_category || ''} ${a.short_bio || ''}`;
            const bSec = `${b.original_name || ''} ${(b.aliases || []).join(' ')} ${b.english_name || ''} ${b.primary_role || ''} ${b.primary_category || ''} ${b.short_bio || ''}`;
            return scoreArabicRelevance(b.full_name, qNorm, bSec) - scoreArabicRelevance(a.full_name, qNorm, aSec);
          })
          .slice(0, 30);
      };

      const [
        articlesRes,
        poetsRes,
        figuresRes,
        worksRes,
        authorsRes,
        membersRes,
        categoriesRes,
        videosRes,
      ] = await Promise.allSettled([
        client
          .from('articles')
          .select(ARTICLE_SUMMARY_COLUMNS)
          .eq('status', 'published')
          .eq('is_visible', true)
          .or(orArticles)
          .order('published_at', { ascending: false, nullsFirst: false })
          .limit(45),
        fetchPoets(),
        fetchFigures(),
        client
          .from('encyclopedia_works')
          .select('id, title, work_type, year_info, short_description, owner_type, owner_id')
          .eq('status', 'published')
          .or(orWorks)
          .limit(24),
        client
          .from('authors')
          .select('*')
          .or(`display_name.ilike.${patternRaw},bio.ilike.${patternRaw},title.ilike.${patternRaw}`)
          .limit(20),
        fetchMembers(),
        client
          .from('categories')
          .select('*')
          .eq('is_active', true)
          .or(`name_ar.ilike.${patternRaw},description.ilike.${patternRaw}`)
          .limit(20),
        client
          .from('videos')
          .select('*')
          .eq('is_published', true)
          .or(`title.ilike.${patternRaw},description.ilike.${patternRaw}`)
          .limit(20),
      ]);

      const rawArts =
        articlesRes.status === 'fulfilled' && !articlesRes.value.error
          ? ((articlesRes.value.data ?? []) as unknown as Article[]).filter(isArticlePubliclyVisible)
          : [];
      let arts = await hydrateArticles(rawArts);
      if (categorySlug) {
        arts = arts.filter((a) => a.category?.slug === categorySlug);
      }

      const poets: SearchPoetItem[] =
        poetsRes.status === 'fulfilled' ? poetsRes.value : [];

      const figures: SearchFigureItem[] =
        figuresRes.status === 'fulfilled' ? figuresRes.value : [];

      const rawWorks: SearchWorkItem[] =
        worksRes.status === 'fulfilled' && !worksRes.value.error
          ? ((worksRes.value.data ?? []) as SearchWorkItem[]).sort(
              (a, b) =>
                scoreArabicRelevance(b.title, qNorm, b.short_description || '') -
                scoreArabicRelevance(a.title, qNorm, a.short_description || '')
            )
          : [];

      // Attach verified owner name/slug when available inside matched sets (no unverified guessing)
      const poetById = new Map(poets.map((p) => [p.id, p]));
      const figureById = new Map(figures.map((f) => [f.id, f]));
      const missingPoetIds = Array.from(new Set(rawWorks.filter((w) => w.owner_type === 'poet' && !poetById.has(w.owner_id)).map((w) => w.owner_id))).slice(0, 20);
      const missingFigureIds = Array.from(new Set(rawWorks.filter((w) => w.owner_type === 'figure' && !figureById.has(w.owner_id)).map((w) => w.owner_id))).slice(0, 20);

      if (missingPoetIds.length > 0 || missingFigureIds.length > 0) {
        const [extraPoets, extraFigures] = await Promise.allSettled([
          missingPoetIds.length > 0
            ? client.from('poets').select('id, slug, full_name').eq('status', 'published').in('id', missingPoetIds)
            : Promise.resolve({ data: [], error: null }),
          missingFigureIds.length > 0
            ? client.from('figures').select('id, slug, full_name').eq('status', 'published').in('id', missingFigureIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
        if (extraPoets.status === 'fulfilled' && !extraPoets.value.error) {
          for (const p of (extraPoets.value.data ?? []) as SearchPoetItem[]) poetById.set(p.id, p);
        }
        if (extraFigures.status === 'fulfilled' && !extraFigures.value.error) {
          for (const f of (extraFigures.value.data ?? []) as SearchFigureItem[]) figureById.set(f.id, f);
        }
      }

      const works: SearchWorkItem[] = rawWorks.map((w) => {
        if (w.owner_type === 'poet') {
          const owner = poetById.get(w.owner_id);
          return { ...w, owner_name: owner?.full_name ?? null, owner_slug: owner?.slug ?? null };
        }
        const owner = figureById.get(w.owner_id);
        return { ...w, owner_name: owner?.full_name ?? null, owner_slug: owner?.slug ?? null };
      });

      const results: SearchResults = {
        articles: arts
          .filter((a) => a.kind !== 'poem')
          .sort(
            (a, b) =>
              scoreArabicRelevance(b.title, qNorm, b.excerpt || '') -
              scoreArabicRelevance(a.title, qNorm, a.excerpt || '')
          ),
        poems: arts
          .filter((a) => a.kind === 'poem')
          .sort(
            (a, b) =>
              scoreArabicRelevance(b.title, qNorm, `${b.subtitle || ''} ${b.excerpt || ''}`) -
              scoreArabicRelevance(a.title, qNorm, `${a.subtitle || ''} ${a.excerpt || ''}`)
          ),
        poets,
        figures,
        works,
        authors:
          authorsRes.status === 'fulfilled' && !authorsRes.value.error
            ? ((authorsRes.value.data ?? []) as Author[])
            : [],
        members:
          membersRes.status === 'fulfilled'
            ? membersRes.value.sort(
                (a, b) =>
                  scoreArabicRelevance(b.full_name, qNorm, `${b.username || ''} ${b.bio || ''}`) -
                  scoreArabicRelevance(a.full_name, qNorm, `${a.username || ''} ${a.bio || ''}`)
              )
            : [],
        categories:
          categoriesRes.status === 'fulfilled' && !categoriesRes.value.error
            ? ((categoriesRes.value.data ?? []) as Category[])
            : [],
        episodes: [],
        videos:
          videosRes.status === 'fulfilled' && !videosRes.value.error
            ? ((videosRes.value.data ?? []) as VideoItem[])
            : [],
      };
      setCached(key, results, { maxAgeMs: SEARCH_TTL_MS, persist: false });
      return results;
    },
    { maxAgeMs: SEARCH_TTL_MS, persist: false, forceRefresh: options?.forceRefresh }
  );
}
