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
import { EditorialCard } from '../components/editorial/EditorialCard';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { EmptyState } from '../components/ui/EmptyState';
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

      {/* Editorial Category Header */}
      <header className={`ios-card-lg p-6 sm:p-8 bg-gradient-to-bl ${visual.gradientClass} flex items-start gap-4 sm:gap-5`}>
        <div
          className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl ${visual.tintBgClass} ${visual.accentTextClass} flex items-center justify-center shrink-0`}
        >
          <CategoryIcon name={visual.icon} className="w-6 h-6 sm:w-7 sm:h-7" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <p className={`editorial-kicker ${visual.accentTextClass}`}>قسم تحريري</p>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-ink">{title}</h1>
          {description && (
            <p className="text-sm sm:text-base text-ink-secondary leading-[1.8] max-w-2xl">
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
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
          {articles.map((art, idx) => (
            <EditorialCard key={art.id} article={art} priority={idx < 3} />
          ))}
        </div>
      )}
    </div>
  );
}
