import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ChevronLeft, RefreshCw } from 'lucide-react';
import {
  fetchCategories,
  fetchCategoryArticleCounts,
  peekCategories,
  peekCategoryArticleCounts,
} from '../services/contentService';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  EDITORIAL_CATEGORIES,
  getCategoryRoute,
  getCategoryVisual,
} from '../lib/editorialCategories';
import { canAccessAdmin, formatNumber } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { useAuth } from '../contexts/AuthContext';
import { CategoryIcon } from '../components/ui/CategoryIcon';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { Category } from '../types/database';

export function CategoriesPage() {
  const { role } = useAuth();
  const isStaff = canAccessAdmin(role);

  const [categories, setCategories] = useState<Category[]>(() => peekCategories() ?? []);
  const [counts, setCounts] = useState<Record<string, number>>(
    () => peekCategoryArticleCounts() ?? {}
  );
  const [countsLoaded, setCountsLoaded] = useState<boolean>(
    () => peekCategoryArticleCounts() !== undefined
  );
  const [loading, setLoading] = useState<boolean>(
    () => isSupabaseConfigured && peekCategories() === undefined
  );
  const [error, setError] = useState('');

  const load = useCallback((forceRefresh = false) => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    if (peekCategories() === undefined || forceRefresh) {
      setLoading((prev) => prev || peekCategories() === undefined);
    }
    setError('');
    Promise.allSettled([
      fetchCategories(false, { forceRefresh }),
      fetchCategoryArticleCounts({ forceRefresh }),
    ])
      .then(([catsRes, countsRes]) => {
        if (catsRes.status === 'fulfilled') setCategories(catsRes.value);
        else setError(formatSupabaseError(catsRes.reason, 'تعذّر تحميل الأقسام.'));
        if (countsRes.status === 'fulfilled') {
          setCounts(countsRes.value);
          setCountsLoaded(true);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    applyPageSeo({
      title: 'الأقسام التحريرية',
      description: `تصفّح الأقسام الثقافية والفكرية والأدبية الـ ${EDITORIAL_CATEGORIES.length} في مجلة المساحة.`,
      path: '/categories',
      jsonLd: buildCollectionSchema(
        'الأقسام التحريرية',
        'خريطة الأقسام الثقافية والفكرية والأدبية في مجلة المساحة.',
        '/categories'
      ),
    });
    load();
  }, [load]);

  const list =
    categories.length > 0
      ? categories
      : EDITORIAL_CATEGORIES.map((c) => ({ ...c, id: c.slug, is_active: true }));
  const isUsingLiveCategories = categories.length > 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="خريطة المحتوى"
        title="الأقسام التحريرية"
        description={`${EDITORIAL_CATEGORIES.length} قسماً تغطي الفكر والفلسفة والأدب والشعر الفصيح والشعر الشعبي العراقي والنقد والحوارات والملفات الخاصة والدراسات.`}
      />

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

      {!loading && !isUsingLiveCategories && isStaff && (
        <div className="ios-card p-4 text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-3">
          <span>
            تُعرض حالياً خريطة الأقسام الـ {EDITORIAL_CATEGORIES.length} المرجعية. لتثبيتها فعلياً داخل قاعدة بيانات Supabase افتح لوحة الإدارة.
          </span>
          <Link to="/admin" className="ios-tap px-4 py-1.5 rounded-full bg-accent text-white font-semibold">
            تفعيل الأقسام في الإدارة
          </Link>
        </div>
      )}

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="ios-card h-32 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {list.map((cat) => {
            const visual = getCategoryVisual(cat.slug);
            const count = isUsingLiveCategories ? (counts[cat.id] ?? 0) : 0;
            return (
              <Link
                key={cat.id}
                to={getCategoryRoute(cat.slug)}
                className={`ios-tap ios-card p-6 bg-gradient-to-bl ${visual.gradientClass} flex flex-col justify-between gap-4 group`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`w-11 h-11 rounded-2xl ${visual.tintBgClass} ${visual.accentTextClass} flex items-center justify-center shrink-0`}
                  >
                    <CategoryIcon name={visual.icon} className="w-5 h-5" />
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                    {isUsingLiveCategories && countsLoaded && (
                      <span className="tabular-nums font-medium">
                        {count > 0 ? `${formatNumber(count)} مادة` : 'جديد'}
                      </span>
                    )}
                    <ChevronLeft className="w-4 h-4 group-hover:text-accent transition-colors" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-ink group-hover:text-accent transition-colors">
                    {cat.name_ar}
                  </h2>
                  {cat.description && (
                    <p className="text-xs sm:text-sm text-ink-muted leading-relaxed line-clamp-2">
                      {cat.description}
                    </p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
