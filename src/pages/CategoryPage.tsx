import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { fetchArticles, fetchCategories } from '../services/contentService';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  EDITORIAL_CATEGORIES,
  getCategoryRoute,
  getCategoryVisual,
} from '../lib/editorialCategories';
import { canAccessAdmin, formatArabicDate, kindLabel } from '../lib/utils';
import { applyPageSeo, buildBreadcrumbSchema, buildCollectionSchema } from '../lib/seo';
import { useAuth } from '../contexts/AuthContext';
import { isIraqiPopularPoem, resolvePoemPoetName } from '../lib/poetryConfig';
import { EditorialImage } from '../components/ui/EditorialImage';
import { PoemCover } from '../components/articles/PoemCover';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { EmptyState } from '../components/ui/EmptyState';
import type { Article, Category } from '../types/database';

export function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const [category, setCategory] = useState<Category | null>(null);
  const [allCategories, setAllCategories] = useState<Category[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const visual = getCategoryVisual(slug);
  const fallbackSpec = EDITORIAL_CATEGORIES.find((c) => c.slug === slug);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    Promise.allSettled([
      fetchCategories(),
      fetchArticles({ categorySlug: slug, sortBy: 'latest' }),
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
  }, [slug, fallbackSpec?.name_ar, fallbackSpec?.description]);

  useEffect(() => {
    load();
  }, [load]);

  const railCategories =
    allCategories.length > 0
      ? allCategories
      : EDITORIAL_CATEGORIES.map((c) => ({ ...c, id: c.slug }));

  const title = category?.name_ar || fallbackSpec?.name_ar || 'مقالات المساحة';
  const description = category?.description || fallbackSpec?.description || '';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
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

      {/* Editorial Category Hero Header */}
      <header className={`ios-card-lg p-6 sm:p-8 bg-gradient-to-bl ${visual.gradientClass} flex items-start gap-4 sm:gap-5`}>
        <div
          className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl ${visual.tintBgClass} ${visual.accentTextClass} flex items-center justify-center shrink-0`}
        >
          <CategoryIcon name={visual.icon} className="w-6 h-6 sm:w-7 sm:h-7" />
        </div>
        <div className="space-y-1.5 min-w-0">
          <p className={`text-xs font-semibold ${visual.accentTextClass}`}>قسم تحريري</p>
          <h1 className="text-2xl sm:text-4xl font-bold text-ink">{title}</h1>
          {description && (
            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed max-w-2xl">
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
            onClick={load}
            className="ios-tap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hairline text-xs font-medium text-ink cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="ios-card h-72 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : articles.length === 0 ? (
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
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {articles.map((art) => (
            <Link
              key={art.id}
              to={`/article/${art.slug}`}
              className="ios-tap ios-card p-3.5 group space-y-3 flex flex-col"
            >
              {art.kind === 'poem' ? (
                <PoemCover
                  title={art.title}
                  poetName={resolvePoemPoetName(art)}
                  coverUrl={art.cover_image_url}
                  poetryType={art.poetry_type}
                  categorySlug={art.category?.slug || slug}
                  isIraqi={isIraqiPopularPoem(art)}
                  variant="card"
                  aspectClass="aspect-[4/3]"
                  showExcerpt={false}
                  showTextOnPhoto={false}
                  className="rounded-xl"
                />
              ) : (
                <EditorialImage
                  src={art.cover_image_url}
                  alt={art.title}
                  aspectClass="aspect-[4/3]"
                  className="rounded-xl"
                  categorySlug={art.category?.slug || slug}
                  categoryName={art.category?.name_ar || title}
                />
              )}
              <div className="px-1 pb-1 space-y-2 flex-1 flex flex-col">
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  <span className="text-accent font-medium">{kindLabel(art.kind)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatArabicDate(art.published_at)}</span>
                </div>
                <h2 className="text-xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {art.title}
                </h2>
                <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">{art.excerpt}</p>
                <p className="text-xs text-ink-muted pt-1 mt-auto">
                  {art.author?.display_name || 'هيئة التحرير'} · {art.reading_time_minutes} د
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
