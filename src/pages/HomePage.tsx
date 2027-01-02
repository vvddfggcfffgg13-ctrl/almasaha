import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ExternalLink,
  Eye,
  Film,
  Loader2,
  PenLine,
  Play,
  Quote,
  RefreshCw,
} from 'lucide-react';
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
import { formatSupabaseError, isSupabaseConfigured, supabase } from '../lib/supabase';
import { isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import { buildBadgeLookup, resolveVerificationBadge } from '../lib/verification';
import {
  canAccessAdmin,
  formatArabicDate,
  formatDuration,
  formatNumber,
  kindLabel,
} from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import {
  EditorialCard,
  EditorialCardCover,
  EditorialSectionHeader,
} from '../components/editorial/EditorialCard';
import { HorizontalEditorialRail } from '../components/editorial/HorizontalEditorialRail';
import { EditorialImage } from '../components/ui/EditorialImage';
import { NewsletterForm } from '../components/ui/NewsletterForm';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { FollowProfileButton } from '../components/ui/FollowProfileButton';
import { fetchPublicPoets } from '../services/poetsService';
import { fetchPublicFigures } from '../services/encyclopediaService';
import {
  fetchMediaPosts,
  fetchQuotes,
  fetchVerificationBadges,
  QUOTE_TYPE_LABELS,
  type MediaPostItem,
  type QuoteItem,
  type VerificationBadgeType,
} from '../services/platformService';
import { normalizeHomepageMediaSettings } from '../lib/homepageMediaSettings';
import type { Article, Author, VideoItem } from '../types/database';
import type { FigureRecord } from '../lib/figuresConfig';
import type { PoetRecord } from '../lib/poetsConfig';

interface LoadIssue {
  section: string;
  detail: string;
}

interface PublishedWorkSummary {
  id: string;
  owner_type: 'poet' | 'figure';
  poet_id: string | null;
  figure_id: string | null;
  title: string;
  work_type: string;
  year_info: string;
  short_description: string;
}

const WORK_TYPE_LABELS: Record<string, string> = {
  diwan: 'ديوان شعر',
  poetry_collection: 'مجموعة شعرية',
  book: 'كتاب',
  novel: 'رواية',
  study: 'دراسة',
  essay: 'مقالة / بحث',
  literary_collection: 'مجموعة أدبية',
  artwork: 'عمل فني',
  achievement: 'إنجاز ثقافي',
  historical_work: 'عمل تاريخي',
  other: 'عمل ثقافي',
};

function getEditorialOrder(author: Author): number {
  const n = Number(author.social_links?.editorial_order);
  return Number.isFinite(n) ? n : 9999;
}

const INITIAL_NON_POEM_FETCH = 24;
const INITIAL_POEMS_FETCH = 30;
const ARTICLES_PAGE_SIZE = 12;
const INITIAL_LATEST_VISIBLE = 12;
const MEDIA_INITIAL_LIMIT = 12;

function EmptyRailNotice({ message, to, actionLabel }: { message: string; to?: string; actionLabel?: string }) {
  return (
    <div className="ios-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-ink-muted">
      <p className="leading-relaxed">{message}</p>
      {to && actionLabel && (
        <Link
          to={to}
          className="ios-tap inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline shrink-0"
        >
          <span>{actionLabel}</span>
          <ArrowLeft className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
}

function PoemRailCard({ poem }: { poem: Article }) {
  const isIraqi = isIraqiPopularPoem(poem);
  const byline = resolvePoemPoetName(poem) || poem.author?.display_name || '';
  const trackLabel = isIraqi ? 'الشعر الشعبي العراقي' : 'الشعر الفصيح';
  const snippet = (poem.excerpt || poem.subtitle || '')
    .replace(/\b(telegram_bot|user_supplied|مقدّم من المحرر|مقدم من المحرر)\b/gi, '')
    .replace(/الملكية:\s*[^·|\n]+/g, '')
    .replace(/بحر\s+[\u0600-\u06FF]+/g, '')
    .replace(/القافية:\s*[^·|\n]+/g, '')
    .replace(/الروي:\s*[^·|\n]+/g, '')
    .trim();

  return (
    <Link
      to={`/article/${poem.slug}`}
      className="ios-tap editorial-card-hover ios-card group snap-start shrink-0 w-[72vw] sm:w-[42vw] md:w-[30.5%] lg:w-[23.5%] p-4 sm:p-5 flex flex-col justify-between gap-3"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[10.5px] font-semibold truncate ${
              isIraqi ? 'text-amber-700 dark:text-amber-300' : 'text-accent'
            }`}
          >
            {trackLabel}
          </span>
          <span className="text-[10px] text-ink-muted shrink-0">
            {formatArabicDate(poem.published_at)}
          </span>
        </div>
        <h3 className="font-poetry text-lg sm:text-[1.18rem] font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
          {poem.title}
        </h3>
        {snippet && (
          <p className="font-poetry text-xs sm:text-[13px] text-ink-secondary leading-[1.85] line-clamp-2">
            {snippet}
          </p>
        )}
      </div>
      <div className="pt-2.5 hairline-t flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span className="truncate font-medium text-ink-secondary">
          {byline || 'قصيدة منشورة'}
        </span>
        <span className="inline-flex items-center gap-1 text-accent font-semibold shrink-0">
          <span>قراءة</span>
          <ArrowLeft className="w-3 h-3" />
        </span>
      </div>
    </Link>
  );
}

export function HomePage() {
  const { settings } = useSiteSettings();
  const { sectionEnabled, showButton } = useSiteControl();
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const initialArticlesQuery = useMemo(
    () => ({
      excludeKind: 'poem' as const,
      sortBy: 'latest' as const,
      limit: INITIAL_NON_POEM_FETCH,
      offset: 0,
      includeBody: false,
    }),
    []
  );

  const initialPoemsQuery = useMemo(
    () => ({
      kind: 'poem' as const,
      sortBy: 'latest' as const,
      limit: INITIAL_POEMS_FETCH,
      offset: 0,
      includeBody: false,
    }),
    []
  );

  const [articles, setArticles] = useState<Article[]>(
    () => peekArticles(initialArticlesQuery) ?? []
  );
  const [poems, setPoems] = useState<Article[]>(
    () => peekArticles(initialPoemsQuery) ?? []
  );
  const [videos, setVideos] = useState<VideoItem[]>(
    () => peekVideos(undefined, { limit: MEDIA_INITIAL_LIMIT }) ?? []
  );
  const [authors, setAuthors] = useState<Author[]>(
    () => peekAuthors({ includeCounts: false }) ?? []
  );
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [works, setWorks] = useState<PublishedWorkSummary[]>([]);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [mediaPosts, setMediaPosts] = useState<MediaPostItem[]>([]);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});

  const hasInitialSnapshot = useMemo(() => {
    return (
      peekArticles(initialArticlesQuery) !== undefined ||
      peekArticles(initialPoemsQuery) !== undefined ||
      peekVideos(undefined, { limit: MEDIA_INITIAL_LIMIT }) !== undefined
    );
  }, [initialArticlesQuery, initialPoemsQuery]);

  const [loading, setLoading] = useState(() => isSupabaseConfigured && !hasInitialSnapshot);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreRemote, setHasMoreRemote] = useState(() => {
    const cached = peekArticles(initialArticlesQuery);
    return Boolean(cached && cached.length >= INITIAL_NON_POEM_FETCH);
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
        poems.length > 0 ||
        videos.length > 0 ||
        peekArticles(initialArticlesQuery) !== undefined;

      if (!hasVisibleData) {
        setLoading(true);
      }

      const fetchWorksPromise = supabase
        ? Promise.resolve(
            supabase
              .from('encyclopedia_works')
              .select('id,owner_type,poet_id,figure_id,title,work_type,year_info,short_description')
              .eq('status', 'published')
              .order('created_at', { ascending: false })
              .limit(12)
          )
            .then(({ data, error }) => {
              if (!mountedRef.current || seq !== loadSeqRef.current) return;
              if (!error && Array.isArray(data)) {
                setWorks(data as PublishedWorkSummary[]);
              }
            })
            .catch(() => {})
        : Promise.resolve();

      Promise.allSettled([
        // 1. Non-poem articles & studies fetched INDEPENDENTLY so poems never crowd them out
        fetchArticles({ ...initialArticlesQuery, forceRefresh }).then((data) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return data;
          setArticles((prev) => (data.length > 0 || prev.length === 0 || forceRefresh ? data : prev));
          setHasMoreRemote(data.length >= INITIAL_NON_POEM_FETCH);
          setLoading(false);
          return data;
        }),
        // 2. Poems fetched INDEPENDENTLY (classical + Iraqi popular)
        fetchArticles({ ...initialPoemsQuery, forceRefresh }).then((data) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return data;
          setPoems((prev) => (data.length > 0 || prev.length === 0 || forceRefresh ? data : prev));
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
            setPoets(Array.isArray(res.poets) ? res.poets.slice(0, 14) : []);
          })
          .catch(() => {}),
        fetchPublicFigures({ limit: 14, sort: 'recent' })
          .then((res) => {
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setFigures(Array.isArray(res.figures) ? res.figures.slice(0, 14) : []);
          })
          .catch(() => {}),
        fetchWorksPromise,
        fetchQuotes({ limit: 10 })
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
            if (!mountedRef.current || seq !== loadSeqRef.current) return;
            setBadgeMap(buildBadgeLookup(res.items));
          })
          .catch(() => {}),
      ])
        .then(([artsRes, poemsRes, authsRes, videosRes]) => {
          if (!mountedRef.current || seq !== loadSeqRef.current) return;
          const nextIssues: LoadIssue[] = [];
          if (artsRes.status === 'rejected') {
            nextIssues.push({ section: 'المقالات', detail: formatSupabaseError(artsRes.reason) });
          }
          if (poemsRes.status === 'rejected') {
            nextIssues.push({ section: 'القصائد', detail: formatSupabaseError(poemsRes.reason) });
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
    [initialArticlesQuery, initialPoemsQuery]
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
        excludeKind: 'poem',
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
      // Keep current rail intact if pagination request fails transiently
    } finally {
      setLoadingMore(false);
    }
  }, [articles.length, hasMoreRemote, loadingMore, visibleLatestCount]);

  useEffect(() => {
    loadHome(false);
  }, [loadHome]);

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
        : 'مجلة ثقافية فكرية معاصرة تهتم بالفكر والأدب والشعر والشخصيات الثقافية.';
    applyPageSeo({
      title: homeTitle,
      description: homeDesc,
      path: '/',
      type: 'website',
      siteJsonLdDescription: homeDesc,
      jsonLd: null,
    });
  }, [settings.seo.default_title, settings.seo.default_description]);

  const homeConfig = useMemo(
    () => normalizeHomepageMediaSettings(settings.homepage_media),
    [settings.homepage_media]
  );

  // Strictly non-poem articles & studies
  const nonPoemArticles = useMemo(
    () => articles.filter((a) => a.kind !== 'poem'),
    [articles]
  );

  const lead = useMemo(
    () =>
      nonPoemArticles.find((a) => a.is_featured) ??
      nonPoemArticles[0] ??
      null,
    [nonPoemArticles]
  );

  const heroCompanions = useMemo(
    () => nonPoemArticles.filter((a) => a.id !== lead?.id).slice(0, 3),
    [nonPoemArticles, lead?.id]
  );

  const companionIds = useMemo(
    () => new Set([lead?.id, ...heroCompanions.map((c) => c.id)].filter(Boolean) as string[]),
    [lead?.id, heroCompanions]
  );

  const editorsPicks = useMemo(
    () =>
      nonPoemArticles
        .filter((a) => a.is_editors_pick && !companionIds.has(a.id))
        .slice(0, 8),
    [nonPoemArticles, companionIds]
  );

  const editorsPickIds = useMemo(
    () => new Set(editorsPicks.map((p) => p.id)),
    [editorsPicks]
  );

  // Section 1: Latest Articles & Studies (strictly non-poem)
  const latestArticlesAll = useMemo(() => {
    const rest = nonPoemArticles.filter(
      (a) => !companionIds.has(a.id) && !editorsPickIds.has(a.id)
    );
    return rest.length > 0 ? rest : nonPoemArticles;
  }, [nonPoemArticles, companionIds, editorsPickIds]);

  const latestArticles = useMemo(
    () => latestArticlesAll.slice(0, visibleLatestCount),
    [latestArticlesAll, visibleLatestCount]
  );

  // Section 2 & 3: Classical vs Iraqi Popular Poetry (strictly separated)
  const classicalPoems = useMemo(
    () => poems.filter((p) => !isIraqiPopularPoem(p)),
    [poems]
  );
  const iraqiPoems = useMemo(
    () => poems.filter((p) => isIraqiPopularPoem(p)),
    [poems]
  );

  // Section 7: Editorial Board & Writers
  const board = useMemo(
    () =>
      authors
        .filter((a) => a.is_editorial_board)
        .sort((a, b) => getEditorialOrder(a) - getEditorialOrder(b)),
    [authors]
  );
  const writers = useMemo(
    () => authors.filter((a) => !a.is_editorial_board),
    [authors]
  );
  const writerCards = writers.length > 0 ? writers : authors;

  // Section 8: Literary works (published encyclopedia_works + dialogues/dossiers/investigations)
  const editorialWorks = useMemo(
    () =>
      nonPoemArticles
        .filter(
          (a) =>
            a.kind === 'dialogue' || a.kind === 'dossier' || a.kind === 'investigation'
        )
        .slice(0, 10),
    [nonPoemArticles]
  );

  const ownerNameLookup = useMemo(() => {
    const poetById = new Map<string, { name: string; slug: string }>();
    for (const p of poets) poetById.set(p.id, { name: p.full_name, slug: p.slug });
    const figById = new Map<string, { name: string; slug: string }>();
    for (const f of figures) figById.set(f.id, { name: f.full_name, slug: f.slug });
    return { poetById, figById };
  }, [poets, figures]);

  // Followable poets & figures with resolved badges
  const followableProfiles = useMemo(() => {
    const items: Array<{
      type: 'poet' | 'figure';
      id: string;
      name: string;
      subtitle: string;
      slug: string;
      avatarUrl: string | null;
      badge: VerificationBadgeType | null;
    }> = [];
    for (const p of poets.slice(0, 5)) {
      items.push({
        type: 'poet',
        id: p.id,
        name: p.full_name,
        subtitle: [p.era, p.country].filter(Boolean).join(' · ') || 'شاعر',
        slug: p.slug,
        avatarUrl: p.avatar_url || null,
        badge: resolveVerificationBadge({
          explicitBadge: badgeMap[`poet:${p.id}`],
          targetType: 'poet',
          poetSchoolOrCountry: `${p.poetic_school || ''} ${p.country || ''}`,
        }),
      });
    }
    for (const f of figures.slice(0, 5)) {
      items.push({
        type: 'figure',
        id: f.id,
        name: f.full_name,
        subtitle: [f.primary_role, f.nationality].filter(Boolean).join(' · ') || 'شخصية ثقافية',
        slug: f.slug,
        avatarUrl: f.avatar_url || null,
        badge: resolveVerificationBadge({
          explicitBadge: badgeMap[`figure:${f.id}`],
          targetType: 'figure',
        }),
      });
    }
    return items;
  }, [poets, figures, badgeMap]);

  const canLoadMoreLatest = visibleLatestCount < latestArticlesAll.length || hasMoreRemote;

  const hasInitialLoadedOnce =
    !loading ||
    nonPoemArticles.length > 0 ||
    poems.length > 0 ||
    poets.length > 0 ||
    figures.length > 0 ||
    videos.length > 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-10 sm:space-y-14 animate-soft-enter">
      {/* Clean Minimal Masthead Header — no internal identity/date strings */}
      <header className="pb-5 editorial-rule-subtle flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-ink leading-[1.18]">
            مجلة {settings.general.site_name || 'المساحة'}
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-[1.75]">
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

      {/* Honest diagnostic error panel if any real Supabase request failed */}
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

      {!hasInitialLoadedOnce ? (
        <div
          className="ios-card p-6 sm:p-8 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ جلب أحدث المواد والمنشورات...</span>
        </div>
      ) : (
        <>
          {/* Lead Feature Cluster (strictly non-poem articles & studies) */}
          {sectionEnabled('articles') && lead && (
            <section aria-label="أبرز المواد">
              <div
                className={`grid grid-cols-1 ${
                  heroCompanions.length > 0 ? 'lg:grid-cols-12' : ''
                } gap-4 sm:gap-5 items-stretch`}
              >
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
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{lead.reading_time_minutes} د قراءة</span>
                      </div>
                      <h2 className="text-xl sm:text-2xl lg:text-[1.72rem] font-bold text-ink leading-[1.32] group-hover:text-accent transition-colors line-clamp-2">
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
                          {lead.author?.display_name || 'هيئة التحرير'}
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

                {heroCompanions.length > 0 && (
                  <>
                    <div className="hidden lg:flex lg:col-span-5 flex-col gap-3.5 justify-between">
                      {heroCompanions.map((art) => (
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
                              {art.category?.name_ar || kindLabel(art.kind)}
                            </p>
                            <h3 className="text-[14px] font-bold text-ink leading-[1.42] line-clamp-2 group-hover:text-accent transition-colors">
                              {art.title}
                            </h3>
                            <p className="text-[10.5px] text-ink-muted flex items-center justify-between gap-2 min-w-0">
                              <span className="truncate font-medium text-ink-secondary">
                                {art.author?.display_name || 'هيئة التحرير'}
                              </span>
                              <span className="shrink-0">{formatArabicDate(art.published_at)}</span>
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>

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

          {/* 1. أحدث المقالات والدراسات (مستقلة تماماً عن الشعر) */}
          <section className="home-section-cv space-y-4" aria-label="أحدث المقالات والدراسات">
            <EditorialSectionHeader
              kicker="الفكر والدراسات"
              title="أحدث المقالات والدراسات"
              subtitle="مقالات ودراسات وقراءات فكرية وثقافية مستقلة عن قسم القصائد"
              to={showButton('categories') ? '/categories' : '/search'}
              linkLabel="عرض الكل"
            />
            {latestArticles.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="أحدث المقالات والدراسات">
                {latestArticles.map((art) => (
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
                    <span className="text-[11px] text-ink-muted">تحميل دفعة أخرى من المقالات</span>
                  </button>
                )}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لا توجد مقالات أو دراسات منشورة في هذا القسم حالياً."
                to={isStaff ? '/admin' : '/categories'}
                actionLabel={isStaff ? 'نشر مقال من الإدارة' : 'تصفّح الأقسام'}
              />
            )}
          </section>

          {/* مختارات هيئة التحرير (تُعرض عند وجودها فقط) */}
          {editorsPicks.length > 0 && (
            <section className="home-section-cv space-y-4">
              <EditorialSectionHeader
                kicker="مختارات"
                title="اختيارات هيئة التحرير"
                to={showButton('search') ? '/search' : undefined}
                linkLabel={showButton('search') ? 'عرض الكل' : undefined}
              />
              <HorizontalEditorialRail ariaLabel="اختيارات هيئة التحرير">
                {editorsPicks.map((art, idx) => (
                  <Link
                    key={art.id}
                    to={`/article/${art.slug}`}
                    className="ios-tap editorial-card-hover ios-card group snap-start shrink-0 w-[76vw] sm:w-[45vw] md:w-[34%] lg:w-[30.5%] flex flex-col overflow-hidden"
                  >
                    <div className="overflow-hidden bg-surface-subtle">
                      <EditorialCardCover article={art} aspectClass="aspect-[16/9]" poemVariant="compact" />
                    </div>
                    <div className="p-4 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="font-semibold text-accent truncate">
                          {art.category?.name_ar || kindLabel(art.kind)}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted/75 tabular-nums shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <h3 className="text-[15px] sm:text-base font-bold text-ink leading-[1.45] line-clamp-2 group-hover:text-accent transition-colors">
                        {art.title}
                      </h3>
                      <div className="mt-auto pt-2.5 hairline-t text-[11px] text-ink-muted flex items-center justify-between gap-2">
                        <span className="font-medium text-ink-secondary truncate">
                          {art.author?.display_name || 'هيئة التحرير'}
                        </span>
                        <span className="shrink-0">{formatArabicDate(art.published_at)}</span>
                      </div>
                    </div>
                  </Link>
                ))}
              </HorizontalEditorialRail>
            </section>
          )}

          {/* 2. الشعر الفصيح */}
          <section className="home-section-cv space-y-4" aria-label="الشعر الفصيح">
            <EditorialSectionHeader
              kicker="الديوان العربي"
              title="الشعر الفصيح"
              subtitle="قصائد عربية فصيحة مختارة ومنشورة عبر مسارها المستقل"
              to="/poetry"
              linkLabel="عرض الكل"
            />
            {classicalPoems.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="الشعر الفصيح">
                {classicalPoems.slice(0, 12).map((poem) => (
                  <PoemRailCard key={poem.id} poem={poem} />
                ))}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لا توجد قصائد فصيحة منشورة حالياً."
                to="/poetry"
                actionLabel="الانتقال إلى الديوان"
              />
            )}
          </section>

          {/* 3. الشعر الشعبي العراقي */}
          <section className="home-section-cv space-y-4" aria-label="الشعر الشعبي العراقي">
            <EditorialSectionHeader
              kicker="مسار أدبي مستقل"
              title="الشعر الشعبي العراقي"
              subtitle="مساحة مخصّصة للقصيدة العراقية الشعبية بلهجتها وحروفها الأصيلة (گ، چ، ژ)"
              to="/iraqi-poetry"
              linkLabel="عرض الكل"
              actions={
                showButton('submit_poem') ? (
                  <Link
                    to="/submit-poem?track=iraqi"
                    className="ios-tap inline-flex items-center h-9 px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink hover:text-accent hover:border-accent/40 whitespace-nowrap"
                  >
                    قدّم قصيدة
                  </Link>
                ) : undefined
              }
            />
            {iraqiPoems.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="الشعر الشعبي العراقي">
                {iraqiPoems.slice(0, 12).map((poem) => (
                  <PoemRailCard key={poem.id} poem={poem} />
                ))}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لا توجد قصائد شعر شعبي عراقي منشورة حالياً. يمكنك تقديم قصيدة للمراجعة التحريرية."
                to="/submit-poem?track=iraqi"
                actionLabel="قدّم قصيدة"
              />
            )}
          </section>

          {/* 4. موسوعة الشعراء */}
          {sectionEnabled('poets') && (
            <section className="home-section-cv space-y-4" aria-label="موسوعة الشعراء">
              <EditorialSectionHeader
                kicker="ملفات موثّقة"
                title="موسوعة الشعراء"
                subtitle="ملفات مستقلة للشعراء مع سيرهم وأعمالهم والقصائد المرتبطة بهم"
                to="/poets"
                linkLabel="عرض الكل"
              />
              {poets.length > 0 ? (
                <HorizontalEditorialRail ariaLabel="موسوعة الشعراء">
                  {poets.map((poet) => {
                    const resolvedBadge = resolveVerificationBadge({
                      explicitBadge: badgeMap[`poet:${poet.id}`],
                      targetType: 'poet',
                      poetSchoolOrCountry: `${poet.poetic_school || ''} ${poet.country || ''}`,
                    });
                    return (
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
                          <div className="flex items-center gap-1 min-w-0">
                            <h3 className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                              {poet.full_name}
                            </h3>
                            <VerificationBadge type={resolvedBadge} size="sm" />
                          </div>
                          <p className="text-[11px] text-ink-muted truncate mt-0.5">
                            {[poet.era, poet.country].filter(Boolean).join(' · ') || 'شاعر'}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </HorizontalEditorialRail>
              ) : (
                <EmptyRailNotice
                  message="لا توجد ملفات شعراء منشورة حالياً."
                  to="/poets"
                  actionLabel="استعراض موسوعة الشعراء"
                />
              )}
            </section>
          )}

          {/* 5. موسوعة الشخصيات */}
          {sectionEnabled('figures') && (
            <section className="home-section-cv space-y-4" aria-label="موسوعة الشخصيات">
              <EditorialSectionHeader
                kicker="أعلام وتراجم"
                title="موسوعة الشخصيات"
                subtitle="أعلام الفكر والتاريخ والأدب والثقافة بملفات توثيقية مستقلة"
                to="/figures"
                linkLabel="عرض الكل"
              />
              {figures.length > 0 ? (
                <HorizontalEditorialRail ariaLabel="موسوعة الشخصيات">
                  {figures.map((fig) => {
                    const resolvedBadge = resolveVerificationBadge({
                      explicitBadge: badgeMap[`figure:${fig.id}`],
                      targetType: 'figure',
                    });
                    return (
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
                          <div className="flex items-center gap-1 min-w-0">
                            <h3 className="font-semibold text-sm text-ink group-hover:text-accent truncate">
                              {fig.full_name}
                            </h3>
                            <VerificationBadge type={resolvedBadge} size="sm" />
                          </div>
                          <p className="text-[11px] text-ink-muted truncate mt-0.5">
                            {[fig.primary_role, fig.nationality].filter(Boolean).join(' · ') || 'شخصية ثقافية'}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </HorizontalEditorialRail>
              ) : (
                <EmptyRailNotice
                  message="لا توجد ملفات شخصيات منشورة حالياً."
                  to="/figures"
                  actionLabel="استعراض موسوعة الشخصيات"
                />
              )}
            </section>
          )}

          {/* 6. أحدث القصائد المنشورة */}
          <section className="home-section-cv space-y-4" aria-label="أحدث القصائد المنشورة">
            <EditorialSectionHeader
              kicker="إصدارات الديوان"
              title="أحدث القصائد المنشورة"
              subtitle="آخر القصائد الفصيحة والشعبية العراقية المنشورة في المجلة"
              to="/poetry"
              linkLabel="عرض الكل"
            />
            {poems.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="أحدث القصائد المنشورة">
                {poems.slice(0, 12).map((poem) => (
                  <PoemRailCard key={`latest-poem-${poem.id}`} poem={poem} />
                ))}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لم تُنشر قصائد بعد. يمكنك تصفّح الديوان أو إرسال نص جديد."
                to="/submit-poem"
                actionLabel="قدّم قصيدة"
              />
            )}
          </section>

          {/* 7. أبرز الكتّاب وهيئة التحرير */}
          {sectionEnabled('authors') && (
            <section className="home-section-cv space-y-6" aria-label="أبرز الكتّاب وهيئة التحرير">
              <div className="space-y-4">
                <EditorialSectionHeader
                  kicker="الأقلام"
                  title="أبرز الكتّاب"
                  subtitle="كتّاب ومحررو مجلة المساحة بملفاتهم وأعمالهم المنشورة"
                  to={showButton('authors') ? '/authors' : undefined}
                  linkLabel={showButton('authors') ? 'عرض الكل' : undefined}
                />
                {writerCards.length > 0 ? (
                  <HorizontalEditorialRail ariaLabel="أبرز الكتّاب">
                    {writerCards.slice(0, 14).map((a) => {
                      const resolvedBadge = resolveVerificationBadge({
                        explicitBadge: badgeMap[`author:${a.id}`],
                        targetType: 'author',
                        isEditorialBoard: Boolean(a.is_editorial_board),
                      });
                      return (
                        <Link
                          key={a.id}
                          to={`/author/${a.slug}`}
                          className="ios-tap ios-card p-3.5 sm:p-4 snap-start shrink-0 w-[64vw] sm:w-[34vw] md:w-[25%] lg:w-[21%] flex items-center gap-3 group"
                        >
                          <div className="w-11 h-11 rounded-full bg-surface-subtle hairline overflow-hidden flex items-center justify-center text-sm font-bold text-ink shrink-0">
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
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <p className="font-semibold text-xs sm:text-sm text-ink truncate group-hover:text-accent">
                                {a.display_name}
                              </p>
                              <VerificationBadge type={resolvedBadge} size="sm" />
                            </div>
                            <p className="text-[11px] text-ink-muted truncate">{a.title || 'كاتب'}</p>
                          </div>
                        </Link>
                      );
                    })}
                  </HorizontalEditorialRail>
                ) : (
                  <EmptyRailNotice
                    message="لا توجد ملفات كتّاب منشورة حالياً."
                    to="/authors"
                    actionLabel="استعراض الكتّاب"
                  />
                )}
              </div>

              {sectionEnabled('editorial_board') && board.length > 0 && (
                <div className="space-y-4">
                  <EditorialSectionHeader
                    kicker="التحرير"
                    title="هيئة التحرير"
                    to={showButton('editorial_board') ? '/editorial-board' : undefined}
                    linkLabel={showButton('editorial_board') ? 'عرض الهيئة' : undefined}
                  />
                  <HorizontalEditorialRail ariaLabel="هيئة التحرير">
                    {board.slice(0, 10).map((member) => {
                      const resolvedBadge = resolveVerificationBadge({
                        explicitBadge: badgeMap[`author:${member.id}`],
                        targetType: 'author',
                        isEditorialBoard: true,
                      });
                      return (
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
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <h3 className="font-semibold text-xs sm:text-sm text-ink group-hover:text-accent truncate">
                                {member.display_name}
                              </h3>
                              <VerificationBadge type={resolvedBadge} size="sm" />
                            </div>
                            <p className="text-[11px] text-accent mt-0.5 truncate">{member.title}</p>
                          </div>
                        </Link>
                      );
                    })}
                  </HorizontalEditorialRail>
                </div>
              )}
            </section>
          )}

          {/* 8. أحدث الأعمال الأدبية */}
          <section className="home-section-cv space-y-4" aria-label="أحدث الأعمال الأدبية">
            <EditorialSectionHeader
              kicker="إصدارات وملفات"
              title="أحدث الأعمال الأدبية"
              subtitle="دواوين ومؤلفات وملفات وحوارات وتحقيقات ثقافية منشورة"
              to="/search"
              linkLabel="عرض الكل"
            />
            {works.length > 0 || editorialWorks.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="أحدث الأعمال الأدبية">
                {works.map((work) => {
                  const owner =
                    work.owner_type === 'poet' && work.poet_id
                      ? ownerNameLookup.poetById.get(work.poet_id)
                      : work.figure_id
                      ? ownerNameLookup.figById.get(work.figure_id)
                      : undefined;
                  const targetUrl =
                    work.owner_type === 'poet' && owner
                      ? `/poet/${owner.slug}`
                      : owner
                      ? `/figure/${owner.slug}`
                      : '/search';
                  return (
                    <Link
                      key={`work-${work.id}`}
                      to={targetUrl}
                      className="ios-tap editorial-card-hover ios-card group snap-start shrink-0 w-[70vw] sm:w-[40vw] md:w-[29%] lg:w-[23.5%] p-4 sm:p-5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-semibold text-accent">
                            {WORK_TYPE_LABELS[work.work_type] || 'عمل أدبي'}
                          </span>
                          {work.year_info && (
                            <span className="text-ink-muted tabular-nums">{work.year_info}</span>
                          )}
                        </div>
                        <div className="flex items-start gap-2">
                          <BookOpen className="w-4 h-4 text-accent/70 shrink-0 mt-1" />
                          <h3 className="text-sm sm:text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                            {work.title}
                          </h3>
                        </div>
                        {work.short_description && (
                          <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                            {work.short_description}
                          </p>
                        )}
                      </div>
                      <div className="pt-2.5 hairline-t flex items-center justify-between text-[11px] text-ink-muted">
                        <span className="truncate font-medium text-ink-secondary">
                          {owner?.name || (work.owner_type === 'poet' ? 'شاعر' : 'شخصية ثقافية')}
                        </span>
                        <ArrowLeft className="w-3.5 h-3.5 text-accent shrink-0" />
                      </div>
                    </Link>
                  );
                })}
                {editorialWorks.map((art) => (
                  <div
                    key={`edwork-${art.id}`}
                    className="snap-start shrink-0 w-[74vw] sm:w-[43vw] md:w-[31%] lg:w-[26%] flex"
                  >
                    <EditorialCard article={art} aspectClass="aspect-[16/10]" className="w-full" />
                  </div>
                ))}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لا توجد أعمال أدبية أو ملفات منشورة في هذا القسم حالياً."
                to="/poets"
                actionLabel="تصفّح ملفات الشعراء"
              />
            )}
          </section>

          {/* 9. الاقتباسات والأبيات المختارة */}
          <section className="home-section-cv space-y-4" aria-label="الاقتباسات والأبيات المختارة">
            <EditorialSectionHeader
              kicker="شذرات وأبيات"
              title="الاقتباسات والأبيات المختارة"
              subtitle="مقاطع وأقوال وأبيات مختارة وموثّقة من أرشيف المجلة"
            />
            {quotes.length > 0 ? (
              <HorizontalEditorialRail ariaLabel="الاقتباسات والأبيات المختارة">
                {quotes.map((q) => {
                  const ownerBadge =
                    q.owner_type === 'poet' && q.poet_id
                      ? resolveVerificationBadge({
                          explicitBadge: badgeMap[`poet:${q.poet_id}`],
                          targetType: 'poet',
                        })
                      : q.owner_type === 'figure' && q.figure_id
                      ? resolveVerificationBadge({
                          explicitBadge: badgeMap[`figure:${q.figure_id}`],
                          targetType: 'figure',
                        })
                      : q.owner_type === 'author' && q.author_id
                      ? resolveVerificationBadge({
                          explicitBadge: badgeMap[`author:${q.author_id}`],
                          targetType: 'author',
                        })
                      : null;

                  return (
                    <blockquote
                      key={q.id}
                      className="ios-card snap-start shrink-0 w-[78vw] sm:w-[48vw] md:w-[36%] lg:w-[31%] p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-accent/40 transition-colors"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-accent bg-accent/10 px-2.5 py-0.5 rounded-full">
                            {QUOTE_TYPE_LABELS[q.quote_type] || 'مختارات'}
                          </span>
                          <Quote className="w-4 h-4 text-ink-muted/40" />
                        </div>
                        <p
                          className={`text-ink leading-loose whitespace-pre-line line-clamp-5 ${
                            q.quote_type === 'single_verse' ||
                            q.quote_type === 'short_verses' ||
                            q.quote_type === 'poem_excerpt'
                              ? 'font-poetry text-base sm:text-lg text-center py-1'
                              : 'text-sm sm:text-[15px]'
                          }`}
                        >
                          {q.body}
                        </p>
                      </div>
                      <footer className="pt-3 hairline-t flex items-center justify-between gap-2 text-xs text-ink-secondary">
                        <span className="inline-flex items-center gap-1 font-semibold text-ink truncate">
                          <span className="truncate">{q.owner_name_cache || 'مختارات المساحة'}</span>
                          <VerificationBadge type={ownerBadge} size="sm" />
                        </span>
                        {q.source_url ? (
                          <a
                            href={q.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-ink-muted hover:text-accent shrink-0"
                          >
                            <span className="truncate max-w-[110px]">{q.source_title || 'المصدر'}</span>
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </a>
                        ) : q.source_title ? (
                          <span className="text-ink-muted truncate max-w-[120px]">{q.source_title}</span>
                        ) : null}
                      </footer>
                    </blockquote>
                  );
                })}
              </HorizontalEditorialRail>
            ) : (
              <EmptyRailNotice
                message="لا توجد اقتباسات أو أبيات مختارة مضافة بعد."
                to={isStaff ? '/admin' : undefined}
                actionLabel={isStaff ? 'إضافة اقتباس من الإدارة' : undefined}
              />
            )}
          </section>

          {/* 10. المحتوى الثقافي والمرئيات المنشورة */}
          {sectionEnabled('videos') && homeConfig.showVideos && (
            <section className="home-section-cv space-y-5" aria-label="المحتوى الثقافي والمرئيات المنشورة">
              <EditorialSectionHeader
                kicker="المشاهدة الثقافية"
                icon={<Film className="w-3.5 h-3.5" />}
                title="المحتوى الثقافي والمرئيات المنشورة"
                subtitle="الفيديوهات الثقافية والأمسيات واللقاءات المصورة والوسائط المنتقاة"
                to={showButton('videos') ? '/videos' : undefined}
                linkLabel={showButton('videos') ? 'عرض الكل' : undefined}
              />
              {videos.length > 0 || mediaPosts.length > 0 ? (
                <div className="space-y-4">
                  {videos.length > 0 && (
                    <HorizontalEditorialRail ariaLabel="المرئيات المنشورة">
                      {videos.slice(0, 12).map((vid) => (
                        <Link
                          key={vid.id}
                          to={`/video/${vid.slug}`}
                          className="ios-tap editorial-card-hover group ios-card snap-start shrink-0 w-[72vw] sm:w-[42vw] md:w-[31%] lg:w-[27.5%] overflow-hidden flex flex-col"
                        >
                          <div className="relative aspect-video bg-surface-subtle overflow-hidden">
                            {vid.cover_image_url ? (
                              <EditorialImage
                                src={vid.cover_image_url}
                                alt={vid.title}
                                aspectClass="aspect-video"
                                className="w-full h-full"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center">
                                <Film className="w-7 h-7 text-ink-muted" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                              <span className="w-9 h-9 rounded-full bg-white/92 text-ink flex items-center justify-center shadow-md">
                                <Play className="w-4 h-4 mr-0.5 fill-current" />
                              </span>
                            </div>
                            {vid.duration_seconds > 0 && (
                              <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono tabular-nums">
                                {formatDuration(vid.duration_seconds)}
                              </span>
                            )}
                          </div>
                          <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                            {vid.category?.name_ar && (
                              <p className="text-[11px] font-medium text-accent truncate">
                                {vid.category.name_ar}
                              </p>
                            )}
                            <h3 className="text-sm font-bold text-ink group-hover:text-accent transition-colors leading-snug line-clamp-2">
                              {vid.title}
                            </h3>
                            <div className="mt-auto pt-2 hairline-t flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                              <span className="truncate">{formatArabicDate(vid.published_at)}</span>
                              {vid.views_count > 0 && (
                                <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                                  <Eye className="w-3 h-3" />
                                  <span>{formatNumber(vid.views_count)}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </Link>
                      ))}
                    </HorizontalEditorialRail>
                  )}

                  {mediaPosts.length > 0 && (
                    <HorizontalEditorialRail ariaLabel="الوسائط المنتقاة">
                      {mediaPosts.map((mp) => (
                        <figure
                          key={mp.id}
                          className="ios-card snap-start shrink-0 w-[64vw] sm:w-[36vw] md:w-[27%] lg:w-[23.5%] overflow-hidden flex flex-col"
                        >
                          <div className="aspect-[4/3] bg-surface-subtle overflow-hidden">
                            <img
                              src={mp.thumbnail_url || mp.media_url}
                              alt={mp.alt_text || mp.title}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <figcaption className="p-3 text-xs font-medium text-ink line-clamp-1">
                            {mp.title}
                          </figcaption>
                        </figure>
                      ))}
                    </HorizontalEditorialRail>
                  )}
                </div>
              ) : (
                <EmptyRailNotice
                  message="لا توجد مرئيات أو وسائط ثقافية منشورة حالياً."
                  to="/videos"
                  actionLabel="استعراض قسم المرئيات"
                />
              )}
            </section>
          )}

          {/* Followable Poets & Figures Rail */}
          {followableProfiles.length > 0 && (
            <section className="home-section-cv space-y-4">
              <EditorialSectionHeader
                kicker="متابعة"
                title="الشخصيات والشعراء الذين يمكن متابعتهم"
                subtitle="تابع ملفاتك المفضّلة لتصلك أبرز أعمالها واقتباساتها"
              />
              <HorizontalEditorialRail ariaLabel="الشخصيات والشعراء الذين يمكن متابعتهم">
                {followableProfiles.map((item) => (
                  <div
                    key={`${item.type}:${item.id}`}
                    className="ios-card snap-start shrink-0 w-[70vw] sm:w-[40vw] md:w-[29%] lg:w-[23.5%] p-4 flex flex-col justify-between gap-3"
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
                        <div className="flex items-center gap-1 min-w-0">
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
              </HorizontalEditorialRail>
            </section>
          )}
        </>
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
