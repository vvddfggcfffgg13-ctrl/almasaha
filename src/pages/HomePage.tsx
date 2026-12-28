import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, BookOpen, PenLine, RefreshCw } from 'lucide-react';
import {
  fetchArticles,
  fetchAudioWorks,
  fetchAuthors,
  fetchCategories,
  fetchCategoryArticleCounts,
  fetchPodcastEpisodes,
  fetchVideos,
} from '../services/contentService';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  EDITORIAL_CATEGORIES,
  getCategoryRoute,
  getCategoryVisual,
} from '../lib/editorialCategories';
import { isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import {
  canAccessAdmin,
  formatArabicDate,
  formatNumber,
  kindLabel,
} from '../lib/utils';
import {
  applyPageSeo,
  FOUNDER_FULL_NAME,
  FOUNDER_PROFILE_PATH,
  FOUNDER_ROLE,
} from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { PoemCover } from '../components/articles/PoemCover';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { HomePageSkeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { NewsletterForm } from '../components/ui/NewsletterForm';
import {
  HomeAudioWorksSection,
  HomePodcastsSection,
  HomeVideosSection,
} from '../components/home/HomeMediaSections';
import { normalizeHomepageMediaSettings, type HomeSectionKey } from '../lib/homepageMediaSettings';
import type { AudioWork } from '../lib/audioWorksConfig';
import type { Article, Author, Category, PodcastEpisode, VideoItem } from '../types/database';

interface LoadIssue {
  section: string;
  detail: string;
}

function getEditorialOrder(author: Author): number {
  const n = Number(author.social_links?.editorial_order);
  return Number.isFinite(n) ? n : 9999;
}

function ContentCardCover({
  article,
  aspectClass,
  className = '',
  priority = false,
}: {
  article: Article;
  aspectClass: string;
  className?: string;
  priority?: boolean;
}) {
  if (article.kind === 'poem') {
    return (
      <PoemCover
        title={article.title}
        poetName={resolvePoemPoetName(article)}
        coverUrl={article.cover_image_url}
        poetryType={article.poetry_type}
        categorySlug={article.category?.slug}
        isIraqi={isIraqiPopularPoem(article)}
        variant="card"
        aspectClass={aspectClass}
        showExcerpt={false}
        showTextOnPhoto={false}
        priority={priority}
        className={className}
      />
    );
  }
  return (
    <EditorialImage
      src={article.cover_image_url}
      alt={article.title}
      aspectClass={aspectClass}
      className={className}
      categorySlug={article.category?.slug}
      categoryName={article.category?.name_ar}
      priority={priority}
    />
  );
}

function TopicShelf({
  title,
  subtitle,
  items,
  to,
}: {
  title: string;
  subtitle: string;
  items: Article[];
  to: string;
}) {
  if (items.length === 0) return null;
  return (
    <section className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-0.5">
          <h2 className="text-xl sm:text-2xl font-bold text-ink">{title}</h2>
          <p className="text-xs text-ink-muted">{subtitle}</p>
        </div>
        <Link to={to} className="text-xs font-medium text-accent inline-flex items-center gap-1 shrink-0">
          <span>المزيد</span>
          <ArrowLeft className="w-3.5 h-3.5" />
        </Link>
      </div>
      <div className="grid md:grid-cols-3 gap-5">
        {items.slice(0, 3).map((art) => (
          <Link
            key={art.id}
            to={`/article/${art.slug}`}
            className="ios-tap group ios-card overflow-hidden flex flex-col"
          >
            <ContentCardCover
              article={art}
              aspectClass="aspect-[4/3]"
            />
            <div className="p-5 flex-1 flex flex-col space-y-2">
              <p className="text-xs text-ink-muted">
                <span className="text-accent font-medium">{art.category?.name_ar || kindLabel(art.kind)}</span>
                {' · '}
                {art.reading_time_minutes} د
              </p>
              <h3 className="text-base sm:text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                {art.title}
              </h3>
              {art.excerpt && (
                <p className="text-sm text-ink-muted leading-relaxed line-clamp-2 flex-1">
                  {art.excerpt}
                </p>
              )}
              <p className="text-xs text-ink-muted pt-2 hairline-t">
                {art.author?.display_name || 'هيئة التحرير'} · {formatArabicDate(art.published_at)}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { settings } = useSiteSettings();
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const [loading, setLoading] = useState(true);
  const [issues, setIssues] = useState<LoadIssue[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [audioWorks, setAudioWorks] = useState<AudioWork[]>([]);
  const [podcastEpisodes, setPodcastEpisodes] = useState<PodcastEpisode[]>([]);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catCounts, setCatCounts] = useState<Record<string, number>>({});
  const [authors, setAuthors] = useState<Author[]>([]);

  const loadHome = useCallback(() => {
    setLoading(true);
    if (!isSupabaseConfigured) {
      setIssues([]);
      setLoading(false);
      return;
    }

    Promise.allSettled([
      fetchArticles({ sortBy: 'latest', limit: 48 }),
      fetchCategories(),
      fetchAuthors(),
      fetchCategoryArticleCounts(),
      fetchAudioWorks(),
      fetchPodcastEpisodes(),
      fetchVideos(),
    ])
      .then(([artsRes, catsRes, authsRes, countsRes, audioRes, podRes, vidRes]) => {
        const nextIssues: LoadIssue[] = [];
        if (artsRes.status === 'fulfilled') setArticles(artsRes.value);
        else nextIssues.push({ section: 'المقالات', detail: formatSupabaseError(artsRes.reason) });

        if (catsRes.status === 'fulfilled') setCategories(catsRes.value);
        else nextIssues.push({ section: 'الأقسام', detail: formatSupabaseError(catsRes.reason) });

        if (authsRes.status === 'fulfilled') setAuthors(authsRes.value);
        else nextIssues.push({ section: 'الكتّاب', detail: formatSupabaseError(authsRes.reason) });

        if (countsRes.status === 'fulfilled') setCatCounts(countsRes.value);
        if (audioRes.status === 'fulfilled') setAudioWorks(audioRes.value);
        if (podRes.status === 'fulfilled') setPodcastEpisodes(podRes.value);
        if (vidRes.status === 'fulfilled') setVideos(vidRes.value);
        setIssues(nextIssues);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const homeTitle =
      settings.seo.default_title && settings.seo.default_title !== 'المساحة | مجلة ثقافية وفكرية وأدبية معاصرة'
        ? settings.seo.default_title
        : 'مجلة المساحة | ALMASAHA — مجلة ثقافية فكرية معاصرة';
    const homeDesc =
      settings.seo.default_description &&
      settings.seo.default_description !==
        'منصة مستقلة للإنسان والفكر والأدب والثقافة والمعرفة — عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.'
        ? settings.seo.default_description
        : 'مجلة ثقافية فكرية معاصرة، عراقية المنشأ، عربية الأفق، عالمية الاهتمامات.';
    applyPageSeo({
      title: homeTitle,
      description: homeDesc,
      path: '/',
      type: 'website',
      siteJsonLdDescription: homeDesc,
      jsonLd: null,
    });
    loadHome();
  }, [loadHome, settings.seo.default_title, settings.seo.default_description]);

  const board = useMemo(
    () =>
      authors
        .filter((a) => a.is_editorial_board)
        .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b)),
    [authors]
  );

  // Curated topic shelves strictly from real published articles
  const shelves = useMemo(() => {
    const match = (predicate: (a: Article) => boolean) => articles.filter(predicate).slice(0, 3);
    return {
      philosophy: match((a) => a.category?.slug === 'philosophy'),
      poetryAndLit: match(
        (a) =>
          (a.kind === 'poem' && !isIraqiPopularPoem(a)) ||
          a.category?.slug === 'poetry' ||
          a.category?.slug === 'literature' ||
          a.category?.slug === 'literary-criticism'
      ),
      iraqiPoetry: match((a) => isIraqiPopularPoem(a)),
      opinion: match((a) => a.category?.slug === 'opinion'),
      dialogues: match((a) => a.kind === 'dialogue' || a.category?.slug === 'dialogues'),
      dossiers: match((a) => a.kind === 'dossier' || a.category?.slug === 'special-dossiers'),
    };
  }, [articles]);

  if (loading) return <HomePageSkeleton />;

  const homeConfig = normalizeHomepageMediaSettings(settings.homepage_media);
  const lead = articles.find((a) => a.is_featured) ?? articles[0];
  const featured = articles.filter((a) => a.is_editors_pick && a.id !== lead?.id).slice(0, 3);
  const latest = articles.filter((a) => a.id !== lead?.id).slice(0, 6);
  const displayCategories = categories.length > 0 ? categories : null;
  const hasAnyMedia =
    (homeConfig.showAudioWorks && audioWorks.length > 0) ||
    (homeConfig.showPodcasts && podcastEpisodes.length > 0) ||
    (homeConfig.showVideos && videos.length > 0);
  const hasAnyContent = articles.length > 0 || hasAnyMedia;

  const renderSection = (key: HomeSectionKey) => {
    if (key === 'audio') {
      if (!homeConfig.showAudioWorks || audioWorks.length === 0) return null;
      return (
        <HomeAudioWorksSection
          key="audio"
          works={audioWorks}
          featuredId={homeConfig.featuredAudioWorkId}
        />
      );
    }

    if (key === 'podcasts') {
      if (!homeConfig.showPodcasts || podcastEpisodes.length === 0) return null;
      return (
        <HomePodcastsSection
          key="podcasts"
          episodes={podcastEpisodes}
          featuredId={homeConfig.featuredPodcastEpisodeId}
        />
      );
    }

    if (key === 'videos') {
      if (!homeConfig.showVideos || videos.length === 0) return null;
      return (
        <HomeVideosSection
          key="videos"
          videos={videos}
          featuredId={homeConfig.featuredVideoId}
        />
      );
    }

    if (key === 'poetry') {
      return (
        <section
          key="poetry"
          className="ios-card-lg p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 border border-amber-700/15 bg-gradient-to-l from-amber-500/8 via-transparent to-transparent"
        >
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              مسار أدبي مستقل
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink">
              ديوان الشعر الشعبي العراقي
            </h2>
            <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
              مساحة مخصّصة للقصيدة العراقية الشعبية بلهجتها وحروفها الأصيلة (گ، چ، ژ)، مستقلة تماماً عن قسم الشعر الفصيح مع إمكانية إرسال القصائد للمراجعة التحريرية.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/iraqi-poetry"
              className="ios-tap inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-amber-700 text-white dark:bg-amber-500 dark:text-black text-xs sm:text-sm font-semibold"
            >
              <span>تصفّح الديوان</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/submit-poem?track=iraqi"
              className="ios-tap inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-surface border border-divider text-xs sm:text-sm font-medium text-ink hover:border-accent/40 hover:text-accent"
            >
              <span>قدّم قصيدة</span>
            </Link>
          </div>
        </section>
      );
    }

    // key === 'articles'
    if (articles.length === 0) return null;
    return (
      <div key="articles" className="space-y-12">
        {/* Lead Editorial Card */}
        {lead && (
          <section>
            <Link
              to={`/article/${lead.slug}`}
              className="ios-tap group block ios-card-lg overflow-hidden"
            >
              <div className="grid lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7">
                  <ContentCardCover
                    article={lead}
                    aspectClass="aspect-[16/10]"
                    className="h-full"
                    priority
                  />
                </div>
                <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="font-semibold text-accent">
                      {lead.category?.name_ar || 'المقال الافتتاحي'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{kindLabel(lead.kind)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{lead.reading_time_minutes} د قراءة</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-ink leading-[1.35] group-hover:text-accent transition-colors">
                    {lead.title}
                  </h2>
                  {(lead.subtitle || lead.excerpt) && (
                    <p className="text-sm sm:text-base text-ink-muted leading-relaxed line-clamp-3">
                      {lead.subtitle || lead.excerpt}
                    </p>
                  )}
                  <div className="pt-2 text-xs text-ink-muted">
                    <span className="font-medium text-ink">{lead.author?.display_name || 'هيئة التحرير'}</span>
                    {' · '}
                    <span>{formatArabicDate(lead.published_at)}</span>
                  </div>
                </div>
              </div>
            </Link>
          </section>
        )}

        {/* Editors' Picks */}
        {featured.length > 0 && (
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl sm:text-2xl font-bold text-ink">اختيارات هيئة التحرير</h2>
              <Link to="/search" className="text-xs font-medium text-accent inline-flex items-center gap-1">
                <span>عرض الكل</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid md:grid-cols-3 gap-6">
              {featured.map((art) => (
                <Link
                  key={art.id}
                  to={`/article/${art.slug}`}
                  className="ios-tap group ios-card overflow-hidden flex flex-col"
                >
                  <ContentCardCover
                    article={art}
                    aspectClass="aspect-[4/3]"
                  />
                  <div className="p-5 flex-1 flex flex-col space-y-2.5">
                    <p className="text-xs text-ink-muted">
                      <span className="text-accent font-medium">{art.category?.name_ar || 'مقال'}</span>
                      {' · '}
                      {art.reading_time_minutes} د
                    </p>
                    <h3 className="text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                      {art.title}
                    </h3>
                    <p className="text-sm text-ink-muted leading-relaxed line-clamp-2 flex-1">
                      {art.excerpt}
                    </p>
                    <p className="text-xs text-ink-muted pt-2 hairline-t">
                      {art.author?.display_name || 'هيئة التحرير'} · {formatArabicDate(art.published_at)}
                    </p>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Latest Articles */}
        {latest.length > 0 && (
          <section className="space-y-5">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-xl sm:text-2xl font-bold text-ink">أحدث المقالات والمواد</h2>
              <Link to="/search" className="text-xs font-medium text-accent inline-flex items-center gap-1">
                <span>الأرشيف والبحث</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="ios-card-lg divide-y divide-[var(--border-hairline)] overflow-hidden">
              {latest.map((art) => (
                <Link
                  key={art.id}
                  to={`/article/${art.slug}`}
                  className="ios-tap group p-5 sm:p-6 grid sm:grid-cols-12 gap-5 items-center hover:bg-surface-subtle/40 transition-colors"
                >
                  <div className="sm:col-span-8 space-y-2 order-2 sm:order-1">
                    <p className="text-xs text-ink-muted">
                      <span className="text-accent font-medium">{art.category?.name_ar || 'عام'}</span>
                      {' · '}
                      {kindLabel(art.kind)}
                      {' · '}
                      {formatArabicDate(art.published_at)}
                    </p>
                    <h3 className="text-lg sm:text-xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                      {art.title}
                    </h3>
                    <p className="text-sm text-ink-muted line-clamp-2 leading-relaxed">
                      {art.excerpt}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {art.author?.display_name || 'هيئة التحرير'} · {art.reading_time_minutes} د قراءة
                    </p>
                  </div>
                  <div className="sm:col-span-4 order-1 sm:order-2">
                    <ContentCardCover
                      article={art}
                      aspectClass="aspect-[4/3]"
                      className="rounded-xl"
                    />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Dynamic Editorial Topic Shelves */}
        <TopicShelf
          title="الفكر والفلسفة"
          subtitle="قراءات تأملية وأسئلة المعنى في الفكر المعاصر"
          items={shelves.philosophy}
          to="/category/philosophy"
        />
        <TopicShelf
          title="الشعر والأدب"
          subtitle="قصائد فصيحة ونصوص سردية وقراءات في الجماليات العربية والعالمية"
          items={shelves.poetryAndLit}
          to="/poetry"
        />
        <TopicShelf
          title="الشعر الشعبي العراقي"
          subtitle="القصيدة الشعبية العمودية والحرة والأبوذية والدارمي والزهيري والنصاوي والعتابة"
          items={shelves.iraqiPoetry}
          to="/iraqi-poetry"
        />
        <TopicShelf
          title="المقال والرأي"
          subtitle="مقالات هادئة ومسؤولة تقرأ التحولات الثقافية والعامة"
          items={shelves.opinion}
          to="/category/opinion"
        />
        <TopicShelf
          title="الحوارات"
          subtitle="لقاءات فكرية وأدبية معمّقة مع الكتّاب والمفكرين"
          items={shelves.dialogues}
          to="/category/dialogues"
        />
        <TopicShelf
          title="ملفات خاصة"
          subtitle="ملفات تحريرية جامعة لقضايا فكرية وأدبية وتاريخية"
          items={shelves.dossiers}
          to="/category/special-dossiers"
        />
      </div>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-12 animate-soft-enter">
      {/* iOS Masthead Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-accent">
            {settings.general.identity || 'عراقية المنشأ · عربية الأفق · عالمية الاهتمامات'}
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
            مجلة {settings.general.site_name || 'المساحة'}
          </h1>
          <p className="text-sm text-ink-muted max-w-2xl">
            {settings.general.tagline || 'مجلة ثقافية فكرية معاصرة'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
          <Link
            to="/categories"
            className="ios-tap inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-surface hairline text-xs font-medium text-ink hover:text-accent"
          >
            <span>تصفّح الأقسام</span>
          </Link>
          <Link
            to="/join"
            className="ios-tap inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-full bg-accent-soft text-xs font-semibold text-accent hover:opacity-90"
          >
            <PenLine className="w-3.5 h-3.5" />
            <span>انضم إلينا</span>
          </Link>
        </div>
      </header>

      {/* Honest, diagnostic error panel if any real Supabase request failed */}
      {issues.length > 0 && (
        <div
          role="alert"
          className="ios-card p-4 sm:p-5 border border-red-500/25 bg-red-500/5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>تعذّر تحميل بعض البيانات من قاعدة البيانات</span>
            </div>
            <button
              type="button"
              onClick={loadHome}
              className="ios-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hairline text-xs font-medium text-ink cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
          <ul className="space-y-1 text-xs text-red-700/90 dark:text-red-300/90 leading-relaxed">
            {issues.map((issue) => (
              <li key={issue.section}>
                <strong className="font-semibold">{issue.section}:</strong> {issue.detail}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Editorial & Media Content (ordered by Admin settings) or Clean Empty State */}
      {!hasAnyContent ? (
        <div className="space-y-6">
          <EmptyState
            icon={<BookOpen className="w-7 h-7" />}
            title="مرحباً بك في مجلة المساحة"
            description={
              isSupabaseConfigured
                ? 'المنصة مهيأة بجميع الأقسام التحريرية والصفحات الرسمية. لا توجد مواد منشورة بعد؛ يمكنك كتابة أول مقال أو قصيدة أو إضافة صوتيات ومرئيات مباشرة من لوحة الإدارة.'
                : 'المجلة مهيأة بالكامل. اربط متغيرات Supabase لعرض المقالات والصوتيات والمرئيات والكتّاب الحقيقيين.'
            }
            actionLabel={isStaff ? 'نشر أول مادة' : 'تعرّف على المجلة'}
            actionTo={isStaff ? '/admin' : '/about'}
          />

          {/* Opening Editorial Note */}
          <section className="ios-card-lg p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-accent">افتتاحية المجلة</p>
              <h2 className="text-xl sm:text-2xl font-bold text-ink">
                فضاءٌ هادئ للفكر والأدب والحوار
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed">
                {settings.pages.about_intro}
              </p>
              <p className="text-xs text-ink-muted pt-1">
                {FOUNDER_ROLE}:{' '}
                <Link
                  to={FOUNDER_PROFILE_PATH}
                  className="text-ink font-semibold hover:text-accent underline underline-offset-4"
                >
                  {FOUNDER_FULL_NAME}
                </Link>
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                to="/about"
                className="ios-tap px-5 min-h-[42px] rounded-full bg-surface-subtle text-xs font-semibold text-ink inline-flex items-center"
              >
                من نحن
              </Link>
              <Link
                to={FOUNDER_PROFILE_PATH}
                className="ios-tap px-5 min-h-[42px] rounded-full bg-surface hairline text-xs font-medium text-ink-secondary inline-flex items-center"
              >
                المؤسس
              </Link>
              <Link
                to="/editorial-policy"
                className="ios-tap px-5 min-h-[42px] rounded-full bg-surface hairline text-xs font-medium text-ink-secondary inline-flex items-center"
              >
                سياسة النشر
              </Link>
            </div>
          </section>
        </div>
      ) : (
        homeConfig.sectionOrder.map((sectionKey) => renderSection(sectionKey))
      )}

      {/* All Editorial Categories Showcase */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-0.5">
            <h2 className="text-xl sm:text-2xl font-bold text-ink">أقسام المجلة</h2>
            <p className="text-xs text-ink-muted">
              {displayCategories
                ? `${displayCategories.length} قسماً تحريرياً تغطي الفكر والأدب والثقافة والمجتمع`
                : `الهيكل التحريري المعتمد لمجلة المساحة (${EDITORIAL_CATEGORIES.length} قسماً)`}
            </p>
          </div>
          <Link to="/categories" className="text-xs font-medium text-accent inline-flex items-center gap-1 shrink-0">
            <span>جميع الأقسام</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(displayCategories ?? EDITORIAL_CATEGORIES.map((c) => ({ ...c, id: c.slug, is_active: true }))).map(
            (cat) => {
              const visual = getCategoryVisual(cat.slug);
              const count = displayCategories ? (catCounts[cat.id] ?? 0) : 0;
              return (
                <Link
                  key={cat.id}
                  to={getCategoryRoute(cat.slug)}
                  className={`ios-tap ios-card p-5 bg-gradient-to-bl ${visual.gradientClass} flex items-start gap-3.5 group`}
                >
                  <div
                    className={`w-10 h-10 rounded-xl ${visual.tintBgClass} ${visual.accentTextClass} flex items-center justify-center shrink-0`}
                  >
                    <CategoryIcon name={visual.icon} className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-sm sm:text-base text-ink truncate group-hover:text-accent transition-colors">
                        {cat.name_ar}
                      </h3>
                      {displayCategories && count > 0 && (
                        <span className="text-[11px] font-medium tabular-nums text-ink-muted shrink-0">
                          {formatNumber(count)}
                        </span>
                      )}
                    </div>
                    {cat.description && (
                      <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                        {cat.description}
                      </p>
                    )}
                  </div>
                </Link>
              );
            }
          )}
        </div>

        {!displayCategories && isStaff && (
          <p className="text-xs text-ink-muted">
            ملاحظة لإدارة التحرير: يمكنك تفعيل وحفظ الأقسام الـ {EDITORIAL_CATEGORIES.length} فعلياً في قاعدة البيانات بنقرة واحدة من{' '}
            <Link to="/admin" className="text-accent font-medium underline underline-offset-2">
              لوحة الإدارة ← الأقسام
            </Link>
            .
          </p>
        )}
      </section>

      {/* Editorial Board */}
      {board.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold text-ink">هيئة التحرير</h2>
            <Link to="/editorial-board" className="text-xs font-medium text-accent inline-flex items-center gap-1">
              <span>عرض الهيئة</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {board.slice(0, 6).map((member) => (
              <Link
                key={member.id}
                to={`/author/${member.slug}`}
                className="ios-tap ios-card p-5 flex items-center gap-4 group"
              >
                <div className="w-14 h-14 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-lg font-bold text-ink shrink-0">
                  {member.avatar_url ? (
                    <img
                      src={member.avatar_url}
                      alt={member.display_name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    member.display_name.slice(0, 1)
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                    {member.display_name}
                  </h3>
                  <p className="text-xs text-accent mt-0.5 truncate">{member.title}</p>
                  {member.bio && (
                    <p className="text-xs text-ink-muted line-clamp-1 mt-1">{member.bio}</p>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Writers */}
      {authors.length > 0 && (
        <section className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-xl sm:text-2xl font-bold text-ink">كتّاب المجلة</h2>
            <Link to="/authors" className="text-xs font-medium text-accent inline-flex items-center gap-1">
              <span>جميع الكتّاب</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {authors.slice(0, 10).map((a) => (
              <Link
                key={a.id}
                to={`/author/${a.slug}`}
                className="ios-tap ios-card p-4 min-w-[200px] max-w-[220px] shrink-0 flex items-center gap-3 group"
              >
                <div className="w-11 h-11 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-sm font-bold text-ink shrink-0">
                  {a.avatar_url ? (
                    <img src={a.avatar_url} alt={a.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    a.display_name.slice(0, 1)
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-ink truncate group-hover:text-accent">
                    {a.display_name}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{a.title}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Newsletter Card */}
      {settings.general.newsletter_enabled !== false && (
        <section className="ios-card-lg p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-lg">
            <p className="text-xs font-semibold text-accent">النشرة الأسبوعية</p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink">
              مختارات المساحة في بريدك
            </h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              خلاصة أسبوعية هادئة بأبرز المقالات والدراسات والقصائد دون إعلانات.
            </p>
          </div>
          <NewsletterForm />
        </section>
      )}
    </div>
  );
}
