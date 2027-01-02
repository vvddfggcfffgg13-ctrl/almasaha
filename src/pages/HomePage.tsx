import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, BookOpen, Loader2, PenLine, RefreshCw } from 'lucide-react';
import {
  fetchArticles,
  fetchAuthors,
  fetchVideos,
  peekArticles,
  peekAuthors,
  peekVideos,
} from '../services/contentService';
import { useSiteSettings } from '../contexts/SiteSettingsContext';
import { useSiteControl } from '../contexts/SiteControlContext';
import { useAuth } from '../contexts/AuthContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import { isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import {
  canAccessAdmin,
  formatArabicDate,
  kindLabel,
} from '../lib/utils';
import {
  applyPageSeo,
  FOUNDER_FULL_NAME,
  FOUNDER_PROFILE_PATH,
  FOUNDER_ROLE,
} from '../lib/seo';
import {
  EditorialCard,
  EditorialCardCover,
  EditorialSectionHeader,
} from '../components/editorial/EditorialCard';
import { HorizontalEditorialRail } from '../components/editorial/HorizontalEditorialRail';
import { EmptyState } from '../components/ui/EmptyState';
import { NewsletterForm } from '../components/ui/NewsletterForm';
import { HomeVideosSection } from '../components/home/HomeMediaSections';
import { QuotesSection } from '../components/editorial/QuotesSection';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { FollowProfileButton } from '../components/ui/FollowProfileButton';
import { fetchPublicPoets } from '../services/poetsService';
import { fetchPublicFigures } from '../services/encyclopediaService';
import {
  fetchMediaPosts,
  fetchQuotes,
  fetchVerificationBadges,
  type MediaPostItem,
  type QuoteItem,
  type VerificationBadgeType,
} from '../services/platformService';
import { normalizeHomepageMediaSettings, type HomeSectionKey } from '../lib/homepageMediaSettings';
import type { Article, Author, VideoItem } from '../types/database';
import type { FigureRecord } from '../lib/figuresConfig';
import type { PoetRecord } from '../lib/poetsConfig';

interface LoadIssue {
  section: string;
  detail: string;
}

function getEditorialOrder(author: Author): number {
  const n = Number(author.social_links?.editorial_order);
  return Number.isFinite(n) ? n : 9999;
}

const INITIAL_ARTICLES_FETCH = 24;
const ARTICLES_PAGE_SIZE = 12;
const INITIAL_LATEST_VISIBLE = 12;
const MEDIA_INITIAL_LIMIT = 12;

/** Horizontal swipeable rail for diverse published literary works & poems (mobile + desktop). */
const LiteraryHighlightsRail = memo(function LiteraryHighlightsRail({
  items,
}: {
  items: Article[];
}) {
  if (items.length === 0) return null;

  const poemItems = items.filter((a) => a.kind === 'poem');
  const proseItems = items.filter((a) => a.kind !== 'poem');

  return (
    <section className="home-section-cv space-y-6">
      <EditorialSectionHeader
        kicker="مختارات أدبية"
        title="من الشعر والنصوص المنشورة"
        subtitle="فهرس أدبي صافٍ للقصائد المختارة دون بطاقات أو أغلفة"
        to="/poetry"
        linkLabel="الديوان"
      />
      {poemItems.length > 0 && (
        <ul className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
          {poemItems.slice(0, 6).map((poem) => {
            const isIraqi = isIraqiPopularPoem(poem);
            const byline = resolvePoemPoetName(poem) || poem.author?.display_name || '';
            const typeLabel = isIraqi ? 'شعر شعبي عراقي' : poem.poetry_type?.trim() || 'قصيدة';
            return (
              <li key={poem.id}>
                <Link
                  to={`/article/${poem.slug}`}
                  className="group flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5 py-4 px-1 hover:bg-surface-subtle/40 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="font-poetry text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                      {poem.title}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {[byline, typeLabel].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-accent shrink-0">
                    <span>قراءة القصيدة</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {proseItems.length > 0 && (
        <HorizontalEditorialRail ariaLabel="مختارات أدبية وحوارات وملفات">
          {proseItems.map((art) => (
            <div
              key={art.id}
              className="snap-start shrink-0 w-[72vw] sm:w-[42vw] md:w-[31%] lg:w-[23.5%] flex"
            >
              <EditorialCard article={art} aspectClass="aspect-[4/3]" showExcerpt={false} className="w-full" />
            </div>
          ))}
        </HorizontalEditorialRail>
      )}
    </section>
  );
});

export function HomePage() {
  const { settings } = useSiteSettings();
  const { sectionEnabled, showButton } = useSiteControl();
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const initialHomeArticlesQuery = useMemo(
    () => ({
      sortBy: 'latest' as const,
      limit: INITIAL_ARTICLES_FETCH,
      offset: 0,
      includeBody: false,
    }),
    []
  );

  const [articles, setArticles] = useState<Article[]>(
    () => peekArticles(initialHomeArticlesQuery) ?? []
  );
  const [videos, setVideos] = useState<VideoItem[]>(
    () => peekVideos(undefined, { limit: MEDIA_INITIAL_LIMIT }) ?? []
  );
  const [authors, setAuthors] = useState<Author[]>(
    () => peekAuthors({ includeCounts: false }) ?? []
  );
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [mediaPosts, setMediaPosts] = useState<MediaPostItem[]>([]);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});

  const hasInitialSnapshot = useMemo(() => {
    return (
      peekArticles(initialHomeArticlesQuery) !== undefined ||
      peekVideos(undefined, { limit: MEDIA_INITIAL_LIMIT }) !== undefined
    );
  }, [initialHomeArticlesQuery]);

  const [loading, setLoading] = useState(() => isSupabaseConfigured && !hasInitialSnapshot);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreRemote, setHasMoreRemote] = useState(() => {
    const cached = peekArticles(initialHomeArticlesQuery);
    return Boolean(cached && cached.length >= INITIAL_ARTICLES_FETCH);
  });
  const [visibleLatestCount, setVisibleLatestCount] = useState(INITIAL_LATEST_VISIBLE);
  const [issues, setIssues] = useState<LoadIssue[]>([]);
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadHome = useCallback(
    (forceRefresh = false) => {
      if (!isSupabaseConfigured) {
        setIssues([]);
        setLoading(false);
        return;
      }

      const seq = ++loadSeqRef.current;
      const hasVisibleData =
        articles.length > 0 ||
        videos.length > 0 ||
        peekArticles(initialHomeArticlesQuery) !== undefined;

      if (!hasVisibleData) {
        setLoading(true);
      }

      Promise.allSettled([
        fetchArticles({ ...initialHomeArticlesQuery, forceRefresh }).then((data) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return data;
          setArticles((prev) => (data.length > 0 || prev.length === 0 || forceRefresh ? data : prev));
          setHasMoreRemote(data.length >= INITIAL_ARTICLES_FETCH);
          setLoading(false);
          return data;
        }),
        fetchAuthors({ includeCounts: false, forceRefresh }).then((data) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return data;
          setAuthors((prev) => (data.length > 0 || prev.length === 0 || forceRefresh ? data : prev));
          return data;
        }),
        fetchVideos(undefined, { limit: MEDIA_INITIAL_LIMIT, forceRefresh }).then((data) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return data;
          setVideos((prev) => (data.length > 0 || prev.length === 0 || forceRefresh ? data : prev));
          return data;
        }),
        fetchPublicPoets()
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setPoets(Array.isArray(res.poets) ? res.poets.slice(0, 12) : []);
          })
          .catch(() => {}),
        fetchPublicFigures({ limit: 12, sort: 'recent' })
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setFigures(Array.isArray(res.figures) ? res.figures.slice(0, 12) : []);
          })
          .catch(() => {}),
        fetchQuotes({ limit: 6 })
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setQuotes(res.schemaReady && Array.isArray(res.items) ? res.items : []);
          })
          .catch(() => {}),
        fetchMediaPosts({ limit: 8 })
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setMediaPosts(res.schemaReady && Array.isArray(res.items) ? res.items : []);
          })
          .catch(() => {}),
        fetchVerificationBadges()
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current || !res.schemaReady) return;
            const map: Record<string, VerificationBadgeType> = {};
            for (const b of res.items || []) {
              if (b.badge_type && b.badge_type !== 'none') {
                map[`${b.target_type}:${b.target_id}`] = b.badge_type;
              }
            }
            setBadgeMap(map);
          })
          .catch(() => {}),
      ])
        .then(([artsRes, authsRes, videosRes]) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return;
          const nextIssues: LoadIssue[] = [];
          if (artsRes.status === 'rejected') {
            nextIssues.push({ section: 'المقالات', detail: formatSupabaseError(artsRes.reason) });
          }
          if (authsRes.status === 'rejected') {
            nextIssues.push({ section: 'الكتّاب', detail: formatSupabaseError(authsRes.reason) });
          }
          if (videosRes.status === 'rejected') {
            nextIssues.push({ section: 'المرئيات', detail: formatSupabaseError(videosRes.reason) });
          }
          setIssues(nextIssues);
        })
        .finally(() => {
          if (mountedRef.current && seq === loadSeqRef.current) {
            setLoading(false);
          }
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialHomeArticlesQuery]
  );

  const handleLoadMoreArticles = useCallback(async () => {
    const nextVisible = visibleLatestCount + 6;
    const totalNonLead = Math.max(0, articles.length - 1);
    if (nextVisible <= totalNonLead || !hasMoreRemote) {
      setVisibleLatestCount(nextVisible);
      return;
    }
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await fetchArticles({
        sortBy: 'latest',
        limit: ARTICLES_PAGE_SIZE,
        offset: articles.length,
        includeBody: false,
      });
      setArticles((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const unique = more.filter((a) => !seen.has(a.id));
        return unique.length > 0 ? [...prev, ...unique] : prev;
      });
      setHasMoreRemote(more.length >= ARTICLES_PAGE_SIZE);
      setVisibleLatestCount(nextVisible);
    } catch {
      // Keep current grid intact if pagination request fails transiently
    } finally {
      setLoadingMore(false);
    }
  }, [articles.length, hasMoreRemote, loadingMore, visibleLatestCount]);

  // Fetch homepage data once on mount (never re-fetch when site SEO settings hydrate)
  useEffect(() => {
    loadHome(false);
  }, [loadHome]);

  // Apply SEO metadata reactively without triggering DB requests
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
  }, [settings.seo.default_title, settings.seo.default_description]);

  const board = useMemo(
    () =>
      authors
        .filter((a) => a.is_editorial_board)
        .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b)),
    [authors]
  );

  const homeConfig = useMemo(
    () => normalizeHomepageMediaSettings(settings.homepage_media),
    [settings.homepage_media]
  );
  const lead = useMemo(
    () =>
      articles.find((a) => a.is_featured && a.kind !== 'poem') ??
      articles.find((a) => a.kind !== 'poem') ??
      articles[0],
    [articles]
  );
  const heroCompanions = useMemo(
    () => articles.filter((a) => a.id !== lead?.id && a.kind !== 'poem').slice(0, 3),
    [articles, lead?.id]
  );
  const companionIds = useMemo(
    () => new Set([lead?.id, ...heroCompanions.map((c) => c.id)].filter(Boolean) as string[]),
    [lead?.id, heroCompanions]
  );
  const featured = useMemo(
    () =>
      articles
        .filter((a) => a.is_editors_pick && a.kind !== 'poem' && !companionIds.has(a.id))
        .slice(0, 8),
    [articles, companionIds]
  );
  const featuredIds = useMemo(
    () => new Set([...companionIds, ...featured.map((f) => f.id)]),
    [companionIds, featured]
  );
  const literaryHighlights = useMemo(
    () =>
      articles
        .filter((a) => !companionIds.has(a.id) && a.kind === 'poem')
        .slice(0, 10),
    [articles, companionIds]
  );
  const latestWorks = useMemo(
    () =>
      articles
        .filter(
          (a) =>
            !featuredIds.has(a.id) &&
            (a.kind === 'dialogue' || a.kind === 'dossier' || a.kind === 'investigation')
        )
        .slice(0, 8),
    [articles, featuredIds]
  );
  const worksIds = useMemo(() => new Set(latestWorks.map((w) => w.id)), [latestWorks]);
  // Strictly non-poem articles & studies only — never mix poems inside articles
  const allLatest = useMemo(
    () =>
      articles.filter(
        (a) => a.kind !== 'poem' && !featuredIds.has(a.id) && !worksIds.has(a.id)
      ),
    [articles, featuredIds, worksIds]
  );
  const latest = useMemo(
    () => allLatest.slice(0, visibleLatestCount),
    [allLatest, visibleLatestCount]
  );
  const followableProfiles = useMemo(() => {
    const items: Array<{
      type: 'poet' | 'figure';
      id: string;
      name: string;
      subtitle: string;
      slug: string;
      avatarUrl: string | null;
      badge?: VerificationBadgeType;
    }> = [];
    for (const p of poets.slice(0, 4)) {
      items.push({
        type: 'poet',
        id: p.id,
        name: p.full_name,
        subtitle: p.era || 'شاعر',
        slug: p.slug,
        avatarUrl: p.avatar_url || null,
        badge: badgeMap[`poet:${p.id}`],
      });
    }
    for (const f of figures.slice(0, 4)) {
      items.push({
        type: 'figure',
        id: f.id,
        name: f.full_name,
        subtitle: f.primary_role || f.nationality || 'شخصية',
        slug: f.slug,
        avatarUrl: f.avatar_url || null,
        badge: badgeMap[`figure:${f.id}`],
      });
    }
    return items;
  }, [poets, figures, badgeMap]);
  const canLoadMoreLatest = visibleLatestCount < allLatest.length || hasMoreRemote;

  const hasAnyMedia = homeConfig.showVideos && (videos.length > 0 || mediaPosts.length > 0);
  const hasAnyContent = articles.length > 0 || poets.length > 0 || figures.length > 0 || hasAnyMedia;

  const renderSection = (key: HomeSectionKey) => {
    if (key === 'audio' || key === 'podcasts') {
      return null;
    }

    if (key === 'videos') {
      if (!sectionEnabled('videos') || !homeConfig.showVideos || videos.length === 0) return null;
      return (
        <HomeVideosSection
          key="videos"
          videos={videos}
          featuredId={homeConfig.featuredVideoId}
        />
      );
    }

    if (key === 'poetry') {
      if (!sectionEnabled('iraqi_poetry')) return null;
      return (
        <section
          key="poetry"
          className="home-section-cv ios-card-lg p-6 sm:p-8 lg:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5 hairline"
        >
          <div className="space-y-2 max-w-2xl">
            <p className="editorial-kicker text-amber-800 dark:text-amber-300">
              مسار أدبي مستقل
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-ink leading-snug">
              ديوان الشعر الشعبي العراقي
            </h2>
            <p className="text-xs sm:text-sm text-ink-secondary leading-[1.85]">
              مساحة مخصّصة للقصيدة العراقية الشعبية بلهجتها وحروفها الأصيلة (گ، چ، ژ)، مستقلة تماماً عن قسم الشعر الفصيح مع إمكانية إرسال القصائد للمراجعة التحريرية.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {showButton('iraqi_poetry') && (
              <Link
                to="/iraqi-poetry"
                className="ios-tap inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-amber-700 text-white dark:bg-amber-500 dark:text-black text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                <span>تصفّح الديوان</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            )}
            {showButton('submit_poem') && (
              <Link
                to="/submit-poem?track=iraqi"
                className="ios-tap inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-medium text-ink hover:border-accent/40 hover:text-accent whitespace-nowrap"
              >
                <span>قدّم قصيدة</span>
              </Link>
            )}
          </div>
        </section>
      );
    }

    // key === 'articles'
    if (!sectionEnabled('articles') || articles.length === 0) return null;
    return (
      <div key="articles" className="space-y-9 sm:space-y-12">
        {/* Top Feature Cluster: Lead story + stacked compact companion stories in one balanced viewport */}
        {lead && (
          <section aria-label="أبرز المواد">
            <div
              className={`grid grid-cols-1 ${
                heroCompanions.length > 0 ? 'lg:grid-cols-12' : ''
              } gap-4 sm:gap-5 items-stretch`}
            >
              {/* Dominant Lead Feature */}
              <Link
                to={`/article/${lead.slug}`}
                className={`ios-tap group editorial-lead-card ios-card-lg overflow-hidden hairline flex flex-col ${
                  heroCompanions.length > 0 ? 'lg:col-span-7' : ''
                }`}
              >
                <div className="relative bg-surface-subtle overflow-hidden">
                  <EditorialCardCover
                    article={lead}
                    aspectClass="aspect-[16/10] sm:aspect-[16/9]"
                    className="h-full transition-transform duration-500 group-hover:scale-[1.02]"
                    poemVariant="card"
                    priority
                  />
                </div>
                <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs text-ink-muted">
                      <span className="editorial-kicker">
                        {lead.category?.name_ar || 'المقال الافتتاحي'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{kindLabel(lead.kind)}</span>
                      {lead.kind !== 'poem' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{lead.reading_time_minutes} د قراءة</span>
                        </>
                      )}
                    </div>
                    <h2
                      className={`text-xl sm:text-2xl lg:text-[1.72rem] font-bold text-ink leading-[1.32] group-hover:text-accent transition-colors line-clamp-2 ${
                        lead.kind === 'poem' ? 'font-poetry sm:text-3xl' : ''
                      }`}
                    >
                      {lead.title}
                    </h2>
                    {(lead.subtitle || lead.excerpt) && (
                      <p className="text-xs sm:text-sm text-ink-secondary leading-[1.78] line-clamp-2">
                        {lead.subtitle || lead.excerpt}
                      </p>
                    )}
                  </div>
                  <div className="pt-3 hairline-t text-xs text-ink-muted flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-ink truncate">
                        {lead.kind === 'poem'
                          ? resolvePoemPoetName(lead) || lead.author?.display_name || 'مجلة المساحة'
                          : lead.author?.display_name || 'هيئة التحرير'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="shrink-0">{formatArabicDate(lead.published_at)}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-accent font-semibold shrink-0 group-hover:-translate-x-0.5 transition-transform">
                      <span>اقرأ</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>

              {/* Desktop: Compact vertical companion stack beside the Lead (3 stories in 1 viewport) */}
              {heroCompanions.length > 0 && (
                <>
                  <div className="hidden lg:flex lg:col-span-5 flex-col gap-3.5 justify-between">
                    {heroCompanions.map((art) => {
                      const isPoem = art.kind === 'poem';
                      const byline = isPoem
                        ? resolvePoemPoetName(art) || art.author?.display_name || 'مجلة المساحة'
                        : art.author?.display_name || 'هيئة التحرير';
                      return (
                        <Link
                          key={art.id}
                          to={`/article/${art.slug}`}
                          className="ios-tap editorial-card-hover ios-card group flex-1 overflow-hidden grid grid-cols-12 items-stretch"
                        >
                          <div className="col-span-5 bg-surface-subtle overflow-hidden">
                            <EditorialCardCover
                              article={art}
                              aspectClass="aspect-[4/3] h-full"
                              poemVariant="compact"
                            />
                          </div>
                          <div className="col-span-7 p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
                            <p className="text-[10.5px] font-semibold text-accent truncate">
                              {isPoem
                                ? isIraqiPopularPoem(art)
                                  ? 'شعر شعبي عراقي'
                                  : art.poetry_type?.trim() || 'قصيدة'
                                : art.category?.name_ar || kindLabel(art.kind)}
                            </p>
                            <h3
                              className={`text-[14px] font-bold text-ink leading-[1.42] line-clamp-2 group-hover:text-accent transition-colors ${
                                isPoem ? 'font-poetry text-[15px]' : ''
                              }`}
                            >
                              {art.title}
                            </h3>
                            <p className="text-[10.5px] text-ink-muted flex items-center justify-between gap-2 min-w-0">
                              <span className="truncate font-medium text-ink-secondary">{byline}</span>
                              <span className="shrink-0">{formatArabicDate(art.published_at)}</span>
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                  </div>

                  {/* Mobile & Tablet: Horizontal swipeable rail for companion stories */}
                  <div className="lg:hidden">
                    <HorizontalEditorialRail ariaLabel="مواد بارزة أخرى" showArrows={false}>
                      {heroCompanions.map((art) => (
                        <div key={art.id} className="snap-start shrink-0 w-[72vw] sm:w-[44vw]">
                          <EditorialCard article={art} aspectClass="aspect-[16/10]" showExcerpt={false} />
                        </div>
                      ))}
                    </HorizontalEditorialRail>
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* 1. Latest Articles & Studies — strictly non-poem content */}
        {latest.length > 0 && (
          <section className="space-y-4">
            <EditorialSectionHeader
              kicker="الأحدث"
              title="أحدث المقالات والدراسات"
              subtitle="مقالات ودراسات وقراءات فكرية وثقافية مستقلة عن قسم القصائد"
              to={showButton('search') ? '/search' : undefined}
              linkLabel={showButton('search') ? 'الأرشيف والبحث' : undefined}
            />
            <HorizontalEditorialRail ariaLabel="أحدث المقالات والدراسات">
              {latest.map((art) => (
                <div
                  key={art.id}
                  className="snap-start shrink-0 w-[74vw] sm:w-[43vw] md:w-[31%] lg:w-[27.5%] flex"
                >
                  <EditorialCard article={art} aspectClass="aspect-[16/10]" className="w-full" />
                </div>
              ))}
              {canLoadMoreLatest && (
                <button
                  type="button"
                  onClick={handleLoadMoreArticles}
                  disabled={loadingMore}
                  className="ios-tap snap-start shrink-0 w-[52vw] sm:w-[32vw] md:w-[22%] lg:w-[19%] ios-card flex flex-col items-center justify-center gap-2.5 p-5 text-center text-ink-secondary hover:text-accent hover:border-accent/40 cursor-pointer disabled:opacity-60"
                >
                  {loadingMore ? (
                    <Loader2 className="w-5 h-5 animate-spin text-accent" />
                  ) : (
                    <ArrowLeft className="w-5 h-5 text-accent" />
                  )}
                  <span className="text-xs sm:text-sm font-bold text-ink">
                    {loadingMore ? 'جارٍ التحميل...' : 'عرض المزيد'}
                  </span>
                  <span className="text-[11px] text-ink-muted">تحميل دفعة أخرى من المنشورات</span>
                </button>
              )}
            </HorizontalEditorialRail>
          </section>
        )}

        {/* Editors' Picks — Horizontal Swipeable Numbered Strip */}
        {featured.length > 0 && (
          <section className="space-y-4">
            <EditorialSectionHeader
              kicker="مختارات"
              title="اختيارات هيئة التحرير"
              to={showButton('search') ? '/search' : undefined}
              linkLabel={showButton('search') ? 'عرض الكل' : undefined}
            />
            <HorizontalEditorialRail ariaLabel="اختيارات هيئة التحرير">
              {featured.map((art, idx) => {
                const isPoem = art.kind === 'poem';
                const byline = isPoem
                  ? resolvePoemPoetName(art) || art.author?.display_name || 'مجلة المساحة'
                  : art.author?.display_name || 'هيئة التحرير';
                return (
                  <Link
                    key={art.id}
                    to={`/article/${art.slug}`}
                    className="ios-tap editorial-card-hover ios-card group snap-start shrink-0 w-[76vw] sm:w-[45vw] md:w-[34%] lg:w-[30.5%] flex flex-col overflow-hidden"
                  >
                    <div className="overflow-hidden bg-surface-subtle">
                      <EditorialCardCover
                        article={art}
                        aspectClass="aspect-[16/9]"
                        poemVariant="compact"
                      />
                    </div>
                    <div className="p-4 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="font-semibold text-accent truncate">
                          {isPoem
                            ? isIraqiPopularPoem(art)
                              ? 'شعر شعبي عراقي'
                              : art.poetry_type?.trim() || 'قصيدة'
                            : art.category?.name_ar || kindLabel(art.kind)}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted/75 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <h3
                        className={`text-[15px] sm:text-base font-bold text-ink leading-[1.45] line-clamp-2 group-hover:text-accent transition-colors ${
                          isPoem ? 'font-poetry sm:text-lg' : ''
                        }`}
                      >
                        {art.title}
                      </h3>
                      {art.excerpt && (
                        <p className="text-xs text-ink-secondary leading-[1.75] line-clamp-2">
                          {art.excerpt}
                        </p>
                      )}
                      <div className="mt-auto pt-2.5 hairline-t text-[11px] text-ink-muted flex items-center justify-between gap-2">
                        <span className="font-medium text-ink-secondary truncate">{byline}</span>
                        <span className="shrink-0">{formatArabicDate(art.published_at)}</span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </HorizontalEditorialRail>
          </section>
        )}

        {/* 2. Latest Poems — strictly poems only */}
        <LiteraryHighlightsRail items={literaryHighlights} />

        {/* 3. Poets — independent encyclopedia section */}
        {sectionEnabled('poets') && poets.length > 0 && (
          <section className="home-section-cv space-y-4">
            <EditorialSectionHeader
              kicker="موسوعة الشعراء"
              title="الشعراء"
              subtitle="ملفات مستقلة للشعراء الفصحى والشعبي العراقي مع أعمالهم وسيرهم"
              to="/poets"
              linkLabel="جميع الشعراء"
            />
            <HorizontalEditorialRail ariaLabel="الشعراء">
              {poets.map((poet) => (
                <Link
                  key={poet.id}
                  to={`/poet/${poet.slug}`}
                  className="ios-tap ios-card p-4 snap-start shrink-0 w-[68vw] sm:w-[38vw] md:w-[29%] lg:w-[23%] flex items-center gap-3 group"
                >
                  <div className="w-12 h-12 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-base font-bold text-ink shrink-0">
                    {poet.avatar_url ? (
                      <img
                        src={poet.avatar_url}
                        alt={poet.full_name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      poet.full_name.slice(0, 1)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <h3 className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                        {poet.full_name}
                      </h3>
                      <VerificationBadge type={badgeMap[`poet:${poet.id}`]} size="sm" />
                    </div>
                    <p className="text-[11px] text-ink-muted truncate mt-0.5">
                      {[poet.era, poet.country].filter(Boolean).join(' · ') || 'شاعر'}
                    </p>
                  </div>
                </Link>
              ))}
            </HorizontalEditorialRail>
          </section>
        )}

        {/* 4. Figures — strictly cultural/historical figures (never labeled as poets) */}
        {sectionEnabled('figures') && figures.length > 0 && (
          <section className="home-section-cv space-y-4">
            <EditorialSectionHeader
              kicker="موسوعة الشخصيات"
              title="الشخصيات"
              subtitle="أعلام الفكر والتاريخ والأدب والثقافة بملفات توثيقية مستقلة"
              to="/figures"
              linkLabel="جميع الشخصيات"
            />
            <HorizontalEditorialRail ariaLabel="الشخصيات">
              {figures.map((fig) => (
                <Link
                  key={fig.id}
                  to={`/figure/${fig.slug}`}
                  className="ios-tap ios-card p-4 snap-start shrink-0 w-[68vw] sm:w-[38vw] md:w-[29%] lg:w-[23%] flex items-center gap-3 group"
                >
                  <div className="w-12 h-12 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-base font-bold text-ink shrink-0">
                    {fig.avatar_url ? (
                      <img
                        src={fig.avatar_url}
                        alt={fig.full_name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      fig.full_name.slice(0, 1)
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <h3 className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                        {fig.full_name}
                      </h3>
                      <VerificationBadge type={badgeMap[`figure:${fig.id}`]} size="sm" />
                    </div>
                    <p className="text-[11px] text-ink-muted truncate mt-0.5">
                      {[fig.primary_role, fig.nationality].filter(Boolean).join(' · ') || 'شخصية ثقافية'}
                    </p>
                  </div>
                </Link>
              ))}
            </HorizontalEditorialRail>
          </section>
        )}

        {/* 5. Latest Literary & Cultural Works + Curated Media Gallery */}
        {(latestWorks.length > 0 || mediaPosts.length > 0) && (
          <section className="home-section-cv space-y-5">
            <EditorialSectionHeader
              kicker="أعمال وملفات"
              title="أحدث الأعمال الأدبية والثقافية"
              subtitle="دراسات معمّقة وحوارات وملفات وسائط مصوّرة"
              to={showButton('videos') ? '/videos' : '/search'}
              linkLabel="استعراض المزيد"
            />
            {latestWorks.length > 0 && (
              <HorizontalEditorialRail ariaLabel="أحدث الأعمال الأدبية والثقافية">
                {latestWorks.map((art) => (
                  <div
                    key={art.id}
                    className="snap-start shrink-0 w-[74vw] sm:w-[43vw] md:w-[31%] lg:w-[27.5%] flex"
                  >
                    <EditorialCard article={art} aspectClass="aspect-[16/10]" className="w-full" />
                  </div>
                ))}
              </HorizontalEditorialRail>
            )}
            {mediaPosts.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {mediaPosts.slice(0, 4).map((mp) => (
                  <figure
                    key={mp.id}
                    className="rounded-xl overflow-hidden border border-hairline bg-surface flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-surface-subtle overflow-hidden">
                      <img
                        src={mp.thumbnail_url || mp.media_url}
                        alt={mp.alt_text || mp.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <figcaption className="p-2.5 text-xs font-medium text-ink line-clamp-1">
                      {mp.title}
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
          </section>
        )}

        {/* 6. Independent Quotes & Selected Verses */}
        {quotes.length > 0 && (
          <QuotesSection
            quotes={quotes}
            title="مختارات واقتباسات المجلة"
            className="home-section-cv"
          />
        )}

        {/* 8. Followable Poets & Figures */}
        {followableProfiles.length > 0 && (
          <section className="home-section-cv space-y-4">
            <EditorialSectionHeader
              kicker="متابعة"
              title="الشخصيات والشعراء الذين يمكن متابعتهم"
              subtitle="تابع ملفاتك المفضّلة لتصلك أبرز أعمالها واقتباساتها"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {followableProfiles.map((item) => (
                <div
                  key={`${item.type}:${item.id}`}
                  className="ios-card p-4 flex flex-col justify-between gap-3"
                >
                  <Link
                    to={item.type === 'poet' ? `/poet/${item.slug}` : `/figure/${item.slug}`}
                    className="flex items-center gap-3 group min-w-0"
                  >
                    <div className="w-11 h-11 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-sm font-bold text-ink shrink-0">
                      {item.avatarUrl ? (
                        <img
                          src={item.avatarUrl}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        item.name.slice(0, 1)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <p className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                          {item.name}
                        </p>
                        <VerificationBadge type={item.badge} size="sm" />
                      </div>
                      <p className="text-[11px] text-ink-muted truncate">{item.subtitle}</p>
                    </div>
                  </Link>
                  <FollowProfileButton
                    targetType={item.type}
                    targetId={item.id}
                    targetName={item.name}
                    compact
                  />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-9 sm:space-y-12 animate-soft-enter">
      {/* Compact Editorial Masthead Header */}
      <header className="pb-5 editorial-rule-subtle flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="editorial-kicker">
              {settings.general.identity || 'عراقية المنشأ · عربية الأفق · عالمية الاهتمامات'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatArabicDate(new Date().toISOString())}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-[2.85rem] font-bold tracking-tight text-ink leading-[1.18]">
            مجلة {settings.general.site_name || 'المساحة'}
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-[1.8]">
            {settings.general.tagline || 'مجلة ثقافية فكرية معاصرة'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {showButton('categories') && (
            <Link
              to="/categories"
              className="ios-tap inline-flex items-center gap-1.5 px-4 min-h-[42px] rounded-full bg-surface hairline text-xs font-medium text-ink hover:text-accent hover:border-accent/35 whitespace-nowrap"
            >
              <span>تصفّح الأقسام</span>
            </Link>
          )}
          {showButton('join') && (
            <Link
              to="/join"
              className="ios-tap inline-flex items-center gap-1.5 px-5 min-h-[42px] rounded-full bg-accent-soft text-xs font-semibold text-accent hover:opacity-90 whitespace-nowrap"
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>انضم إلينا</span>
            </Link>
          )}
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
              onClick={() => loadHome(true)}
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
      {!hasAnyContent && loading ? (
        <div
          className="ios-card p-6 sm:p-8 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ جلب أحدث المواد والمنشورات...</span>
        </div>
      ) : !hasAnyContent ? (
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
              {showButton('about') && (
                <Link
                  to="/about"
                  className="ios-tap px-5 min-h-[42px] rounded-full bg-surface-subtle text-xs font-semibold text-ink inline-flex items-center"
                >
                  من نحن
                </Link>
              )}
              {showButton('founder') && (
                <Link
                  to={FOUNDER_PROFILE_PATH}
                  className="ios-tap px-5 min-h-[42px] rounded-full bg-surface hairline text-xs font-medium text-ink-secondary inline-flex items-center"
                >
                  المؤسس
                </Link>
              )}
              {showButton('policies') && (
                <Link
                  to="/editorial-policy"
                  className="ios-tap px-5 min-h-[42px] rounded-full bg-surface hairline text-xs font-medium text-ink-secondary inline-flex items-center"
                >
                  سياسة النشر
                </Link>
              )}
            </div>
          </section>
        </div>
      ) : (
        homeConfig.sectionOrder.map((sectionKey) => renderSection(sectionKey))
      )}

      {/* Categories live in the sidebar drawer so the homepage stays pure editorial curation */}

      {/* Editorial Board — Horizontal Swipeable Rail */}
      {sectionEnabled('editorial_board') && board.length > 0 && (
        <section className="home-section-cv space-y-4">
          <EditorialSectionHeader
            kicker="التحرير"
            title="هيئة التحرير"
            to={showButton('editorial_board') ? '/editorial-board' : undefined}
            linkLabel={showButton('editorial_board') ? 'عرض الهيئة' : undefined}
          />
          <HorizontalEditorialRail ariaLabel="هيئة التحرير">
            {board.slice(0, 10).map((member) => (
              <Link
                key={member.id}
                to={`/author/${member.slug}`}
                className="ios-tap ios-card p-3.5 sm:p-4 snap-start shrink-0 w-[68vw] sm:w-[40vw] md:w-[30%] lg:w-[23.5%] flex items-center gap-3 group"
              >
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-sm sm:text-base font-bold text-ink shrink-0">
                  {member.avatar_url ? (
                    <img
                      src={member.avatar_url}
                      alt={member.display_name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    member.display_name.slice(0, 1)
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <h3 className="font-semibold text-xs sm:text-sm text-ink group-hover:text-accent truncate">
                      {member.display_name}
                    </h3>
                    <VerificationBadge type={badgeMap[`author:${member.id}`]} size="sm" />
                  </div>
                  <p className="text-[11px] text-accent mt-0.5 truncate">{member.title}</p>
                  {member.bio && (
                    <p className="hidden sm:block text-[11px] text-ink-muted line-clamp-1 mt-0.5">{member.bio}</p>
                  )}
                </div>
              </Link>
            ))}
          </HorizontalEditorialRail>
        </section>
      )}

      {/* Writers — Horizontal Swipeable Rail */}
      {sectionEnabled('authors') && authors.length > 0 && (
        <section className="home-section-cv space-y-4">
          <EditorialSectionHeader
            kicker="الأقلام"
            title="كتّاب المجلة"
            to={showButton('authors') ? '/authors' : undefined}
            linkLabel={showButton('authors') ? 'جميع الكتّاب' : undefined}
          />
          <HorizontalEditorialRail ariaLabel="كتّاب المجلة">
            {authors.slice(0, 14).map((a) => (
              <Link
                key={a.id}
                to={`/author/${a.slug}`}
                className="ios-tap ios-card p-3 sm:p-3.5 snap-start shrink-0 w-[58vw] sm:w-[32vw] md:w-[24%] lg:w-[19%] flex items-center gap-2.5 sm:gap-3 group"
              >
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-sm font-bold text-ink shrink-0">
                  {a.avatar_url ? (
                    <img
                      src={a.avatar_url}
                      alt={a.display_name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    a.display_name.slice(0, 1)
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <p className="font-semibold text-xs sm:text-sm text-ink truncate group-hover:text-accent">
                      {a.display_name}
                    </p>
                    <VerificationBadge type={badgeMap[`author:${a.id}`]} size="sm" />
                  </div>
                  <p className="text-[11px] text-ink-muted truncate">{a.title}</p>
                </div>
              </Link>
            ))}
          </HorizontalEditorialRail>
        </section>
      )}

      {/* Newsletter Card */}
      {sectionEnabled('newsletter') && settings.general.newsletter_enabled !== false && (
        <section className="home-section-cv ios-card-lg p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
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
