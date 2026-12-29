import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import {
  fetchArticles,
  fetchCategories,
  peekArticles,
  peekCategories,
} from '../services/contentService';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  EDITORIAL_CATEGORIES,
  getCategoryRoute,
  getCategoryVisual,
} from '../lib/editorialCategories';
import { canAccessAdmin } from '../lib/utils';
import { applyPageSeo, buildBreadcrumbSchema, buildCollectionSchema } from '../lib/seo';
import { useAuth } from '../contexts/AuthContext';
import { EditorialCard, EditorialCardCover } from '../components/editorial/EditorialCard';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { EmptyState } from '../components/ui/EmptyState';
import { formatArabicDate, kindLabel } from '../lib/utils';
import { resolvePoemPoetName } from '../lib/poetryConfig';
import { ArrowLeft } from 'lucide-react';
import type { Article, Category } from '../types/database';

export function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const getSeededCategoryArticles = (targetSlug?: string): Article[] => {
    const direct = peekArticles({ categorySlug: targetSlug, sortBy: 'latest', includeBody: false });
    if (direct !== undefined) return direct;
    if (!targetSlug) return [];
    const home = peekArticles({ sortBy: 'latest', limit: 24, offset: 0, includeBody: false });
    if (!home) return [];
    return home.filter((a) => a.category?.slug === targetSlug);
  };

  const cachedCats = peekCategories();
  const cachedArts = peekArticles({ categorySlug: slug, sortBy: 'latest', includeBody: false });
  const initialArticles = cachedArts ?? getSeededCategoryArticles(slug);

  const [category, setCategory] = useState<Category | null>(
    () => cachedCats?.find((c) => c.slug === slug) ?? null
  );
  const [allCategories, setAllCategories] = useState<Category[]>(() => cachedCats ?? []);
  const [articles, setArticles] = useState<Article[]>(() => initialArticles);
  const [loading, setLoading] = useState<boolean>(
    () => isSupabaseConfigured && cachedArts === undefined
  );
  const [error, setError] = useState('');

  const visual = getCategoryVisual(slug);
  const fallbackSpec = EDITORIAL_CATEGORIES.find((c) => c.slug === slug);

  const load = useCallback(
    (forceRefresh = false) => {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }

      const nextCachedCats = peekCategories();
      const nextCachedArts = peekArticles({
        categorySlug: slug,
        sortBy: 'latest',
        includeBody: false,
      });

      if (nextCachedCats) {
        setAllCategories(nextCachedCats);
        setCategory(nextCachedCats.find((c) => c.slug === slug) ?? null);
      }

      if (!forceRefresh && nextCachedArts !== undefined) {
        setArticles(nextCachedArts);
        setLoading(false);
      } else if (nextCachedArts === undefined) {
        const seeded = getSeededCategoryArticles(slug);
        if (seeded.length > 0) setArticles(seeded);
        setLoading(true);
      }
      setError('');

      Promise.allSettled([
        fetchCategories(false, { forceRefresh }),
        fetchArticles({ categorySlug: slug, sortBy: 'latest', includeBody: false, forceRefresh }),
      ])
        .then(([catsRes, artsRes]) => {
          if (catsRes.status === 'fulfilled') {
            setAllCategories(catsRes.value);
            const current = catsRes.value.find((c) => c.slug === slug) ?? null;
            setCategory(current);
            const name = current?.name_ar || fallbackSpec?.name_ar || 'القسم';
            const desc =
              current?.description ||
              fallbackSpec?.description ||
              `تصفّح المواد المنشورة في قسم ${name} بمجلة المساحة.`;
            const path = `/category/${slug}`;
            applyPageSeo({
              title: name,
              description: desc,
              path,
              jsonLd: [
                buildCollectionSchema(name, desc, path),
                buildBreadcrumbSchema([
                  { name: 'الرئيسية', path: '/' },
                  { name: 'الأقسام', path: '/categories' },
                  { name, path },
                ]),
              ],
            });
          } else {
            const name = fallbackSpec?.name_ar || 'القسم';
            const desc = fallbackSpec?.description || `مواد قسم ${name} في مجلة المساحة.`;
            applyPageSeo({
              title: name,
              description: desc,
              path: `/category/${slug}`,
              jsonLd: buildCollectionSchema(name, desc, `/category/${slug}`),
            });
          }
          if (artsRes.status === 'fulfilled') {
            setArticles(artsRes.value);
          } else {
            setError(formatSupabaseError(artsRes.reason, 'تعذّر تحميل مواد القسم.'));
          }
        })
        .finally(() => setLoading(false));
    },
    [slug, fallbackSpec?.name_ar, fallbackSpec?.description]
  );

  useEffect(() => {
    load(false);
  }, [load]);

  const railCategories =
    allCategories.length > 0
      ? allCategories
      : EDITORIAL_CATEGORIES.map((c) => ({ ...c, id: c.slug }));

  const title = category?.name_ar || fallbackSpec?.name_ar || 'مقالات المساحة';
  const description = category?.description || fallbackSpec?.description || '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      {/* Horizontal category selector rail */}
      <nav aria-label="أقسام المجلة" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {railCategories.map((c) => {
          const active = c.slug === slug;
          return (
            <Link
              key={c.id}
              to={getCategoryRoute(c.slug)}
              className={`ios-tap px-4 py-2 text-xs font-medium rounded-full whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-accent text-white'
                  : 'bg-surface hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {c.name_ar}
            </Link>
          );
        })}
      </nav>

      {/* Independent Broadsheet Category Header */}
      <header className="pb-6 editorial-rule-subtle flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className={`font-semibold inline-flex items-center gap-1.5 ${visual.accentTextClass}`}>
              <CategoryIcon name={visual.icon} className="w-3.5 h-3.5" />
              <span>قسم مستقل</span>
            </span>
            {articles.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{articles.length} مادة منشورة</span>
              </>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl lg:text-[2.6rem] font-bold tracking-tight text-ink leading-[1.2]">
            {title}
          </h1>
          {description && (
            <p className="text-sm sm:text-base text-ink-secondary leading-[1.85] max-w-2xl">
              {description}
            </p>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="ios-card p-4 border border-red-500/25 bg-red-500/5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-red-700 dark:text-red-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => load(true)}
            className="ios-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hairline text-xs font-medium text-ink cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}

      {loading && articles.length === 0 ? (
        <div
          className="ios-card p-6 sm:p-8 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ تحميل مواد القسم...</span>
        </div>
      ) : !loading && articles.length === 0 ? (
        <EmptyState
          icon={<CategoryIcon name={visual.icon} className="w-7 h-7" />}
          title={`قسم «${title}» جاهز للنشر`}
          description={
            isStaff
              ? 'لا توجد مواد منشورة في هذا القسم حالياً. يمكنك إضافة مادة جديدة ونشرها فوراً من لوحة الإدارة.'
              : 'لا توجد مواد منشورة في هذا القسم حالياً. ستظهر المقالات والدراسات هنا فور نشرها من هيئة التحرير.'
          }
          actionLabel={isStaff ? 'نشر مادة في المجلة' : 'استعرض جميع الأقسام'}
          actionTo={isStaff ? '/admin' : '/categories'}
        />
      ) : (
        <div className="space-y-8">
          {articles.length >= 3 && (
            <Link
              to={`/article/${articles[0].slug}`}
              className="ios-tap group block editorial-lead-card ios-card-lg overflow-hidden hairline"
            >
              <div className="grid lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-7 bg-surface-subtle overflow-hidden">
                  <EditorialCardCover
                    article={articles[0]}
                    aspectClass="aspect-[16/10]"
                    className="h-full transition-transform duration-500 group-hover:scale-[1.02]"
                    poemVariant="card"
                    priority
                  />
                </div>
                <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <p className="text-xs text-ink-muted flex items-center gap-2">
                      <span className={`font-semibold ${visual.accentTextClass}`}>الأبرز في القسم</span>
                      <span aria-hidden="true">·</span>
                      <span>{kindLabel(articles[0].kind)}</span>
                      {articles[0].kind !== 'poem' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{articles[0].reading_time_minutes} د</span>
                        </>
                      )}
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-bold text-ink leading-[1.3] line-clamp-3 group-hover:text-accent transition-colors">
                      {articles[0].title}
                    </h2>
                    {(articles[0].subtitle || articles[0].excerpt) && (
                      <p className="text-sm text-ink-secondary leading-[1.85] line-clamp-3">
                        {articles[0].subtitle || articles[0].excerpt}
                      </p>
                    )}
                  </div>
                  <div className="pt-3 hairline-t flex items-center justify-between gap-3 text-xs text-ink-muted">
                    <span className="font-semibold text-ink truncate">
                      {articles[0].kind === 'poem'
                        ? resolvePoemPoetName(articles[0]) || articles[0].author?.display_name || 'مجلة المساحة'
                        : articles[0].author?.display_name || 'هيئة التحرير'}
                      {' · '}
                      {formatArabicDate(articles[0].published_at)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-accent font-semibold shrink-0">
                      <span>اقرأ</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {(articles.length >= 3 ? articles.slice(1) : articles).map((art, idx) => (
              <EditorialCard key={art.id} article={art} priority={idx < 3} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
