import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feather, Loader2, Search, UserRound } from 'lucide-react';
import { fetchPublicFigures } from '../services/encyclopediaService';
import {
  FIGURE_CATEGORIES,
  FIGURE_ORIGIN_SCOPES,
  getFigureCategoryLabel,
  getFigureScopeLabel,
  type FigureRecord,
} from '../lib/figuresConfig';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import { EmptyState } from '../components/ui/EmptyState';

export function FiguresPage() {
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaReady, setSchemaReady] = useState(true);

  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'iraqi' | 'arab' | 'global'>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'alpha' | 'recent'>('alpha');

  useEffect(() => {
    applyPageSeo({
      title: 'موسوعة الشخصيات | المساحة',
      description:
        'موسوعة شاملة للشخصيات العراقية والعربية والعالمية في الأدب والشعر والفكر والفلسفة والعلوم والسياسة والتاريخ والفنون والإعلام.',
      path: '/figures',
      jsonLd: buildCollectionSchema(
        'موسوعة الشخصيات',
        'موسوعة شاملة للشخصيات العراقية والعربية والعالمية عبر المجالات الأدبية والفكرية والعلمية والتاريخية والفنية.',
        '/figures'
      ),
    });

    fetchPublicFigures({ limit: 200 })
      .then((res) => {
        if (!res.ok && res.error) {
          setError(res.error);
          if (res.migrationRequired) setSchemaReady(false);
        } else {
          setFigures(res.figures);
          setSchemaReady(res.schemaReady !== false);
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'تعذّر تحميل موسوعة الشخصيات حالياً.');
      })
      .finally(() => setLoading(false));
  }, []);

  const availableCountries = useMemo(() => {
    const set = new Set<string>();
    for (const f of figures) {
      if (f.nationality && f.nationality.trim()) set.add(f.nationality.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [figures]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = figures.filter((f) => {
      if (scopeFilter !== 'all' && f.origin_scope !== scopeFilter) return false;
      if (categoryFilter !== 'all' && !f.categories.includes(categoryFilter as FigureRecord['categories'][number])) {
        return false;
      }
      if (countryFilter !== 'all' && f.nationality !== countryFilter) return false;
      if (periodFilter !== 'all') {
        const span = `${f.birth_info || ''} ${f.death_info || ''}`;
        if (periodFilter === 'classical' && !/\b([1-9][0-9]{2}|1[0-7][0-9]{2})\b/.test(span)) return false;
        if (periodFilter === 'modern' && !/\b(18[0-9]{2}|19[0-7][0-9])\b/.test(span)) return false;
        if (periodFilter === 'contemporary' && !/\b(19[89][0-9]|20[0-2][0-9])\b/.test(span)) return false;
      }
      if (!q) return true;
      return (
        f.full_name.toLowerCase().includes(q) ||
        (f.english_name || '').toLowerCase().includes(q) ||
        (f.primary_role || '').toLowerCase().includes(q) ||
        (f.nationality || '').toLowerCase().includes(q) ||
        (f.short_bio || '').toLowerCase().includes(q) ||
        (f.aliases || []).some((a) => a.toLowerCase().includes(q))
      );
    });

    if (sortBy === 'recent') {
      return [...list].sort((a, b) => Date.parse(b.updated_at || '') - Date.parse(a.updated_at || ''));
    }
    return [...list].sort((a, b) => a.full_name.localeCompare(b.full_name, 'ar'));
  }, [figures, query, scopeFilter, categoryFilter, countryFilter, periodFilter, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter" dir="rtl">
      <EditorialPageHeader
        kicker="الموسوعة الشاملة"
        title="الشخصيات"
        description="موسوعة معرفية جامعة لشخصيات عراقية وعربية وعالمية مؤثرة في الأدب والشعر والفكر والفلسفة والعلوم والسياسة والتاريخ والفنون والسينما والصحافة."
        actions={
          <Link
            to="/poets"
            className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap"
          >
            <Feather className="w-4 h-4 text-accent" />
            <span>موسوعة الشعراء</span>
          </Link>
        }
      />

      {/* Scope Tabs (Clean underline navigation — no pill clutter) */}
      <div className="flex flex-wrap items-center gap-6 border-b border-[var(--border-hairline)]">
        {[
          { id: 'all' as const, label: 'الكل' },
          ...FIGURE_ORIGIN_SCOPES.map((s) => ({ id: s.id, label: s.label })),
        ].map((tab) => {
          const active = scopeFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScopeFilter(tab.id)}
              className={`pb-3 text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-accent text-accent'
                  : 'border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="border-b border-[var(--border-hairline)] pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <label className="relative lg:col-span-2 block">
          <span className="sr-only">ابحث باسم الشخصية أو المجال أو البلد</span>
          <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم أو المجال أو الجنسية..."
            className="w-full min-h-[42px] pr-9 pl-3 bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </label>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="تصفية حسب المجال"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع المجالات</option>
          {FIGURE_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          aria-label="تصفية حسب البلد"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع البلدان</option>
          {availableCountries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          value={periodFilter}
          onChange={(e) => setPeriodFilter(e.target.value)}
          aria-label="تصفية حسب الحقبة"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع الحقب</option>
          <option value="classical">التاريخية والكلاسيكية</option>
          <option value="modern">العصر الحديث</option>
          <option value="contemporary">المعاصرة</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value === 'recent' ? 'recent' : 'alpha')}
          aria-label="ترتيب النتائج"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="alpha">ترتيب أبجدي</option>
          <option value="recent">الأحدث تحديثاً</option>
        </select>
      </div>

      {/* Results */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-ink-muted">
          <Loader2 className="w-6 h-6 animate-spin text-accent" />
          <span className="text-xs">جارٍ تحميل موسوعة الشخصيات...</span>
        </div>
      ) : error ? (
        <EmptyState
          title="تعذّر تحميل موسوعة الشخصيات حالياً"
          description={error}
          actionLabel="تصفّح موسوعة الشعراء"
          actionTo="/poets"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            !schemaReady
              ? 'موسوعة الشخصيات بانتظار تهيئة قاعدة البيانات'
              : figures.length === 0
              ? 'لا توجد شخصيات منشورة بعد'
              : 'لم تُعثر نتائج مطابقة لخيارات البحث والتصفية'
          }
          description={
            !schemaReady
              ? 'ستظهر ملفات الشخصيات العراقية والعربية والعالمية هنا فور تهيئة Migration 014 ونشر الملفات التحريرية.'
              : figures.length === 0
              ? 'تعمل هيئة التحرير على مراجعة ونشر ملفات الشخصيات في الموسوعة.'
              : 'جرّب تغيير النطاق أو المجال أو كلمات البحث.'
          }
          actionLabel="تصفّح ملفات الشخصيات التحريرية"
          actionTo="/category/iraqi-arab-figures"
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="tabular-nums">عدد الشخصيات المعروضة: {filtered.length}</span>
            <Link
              to="/category/iraqi-arab-figures"
              className="text-accent hover:underline font-medium"
            >
              الدراسات والمقالات المنشورة عن الشخصيات ←
            </Link>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {filtered.map((figure) => {
              const years =
                figure.birth_info || figure.death_info
                  ? `${figure.birth_info || '؟'} – ${figure.death_info || '؟'}`
                  : '';
              const metaLine = [
                getFigureScopeLabel(figure.origin_scope),
                figure.nationality || '',
                years,
              ]
                .filter(Boolean)
                .join(' · ');
              const categoryText = (figure.categories || [])
                .slice(0, 3)
                .map((c) => getFigureCategoryLabel(c))
                .join('، ');

              return (
                <Link
                  key={figure.id}
                  to={`/figure/${encodeURIComponent(figure.slug)}`}
                  className="group py-5 flex items-start gap-4 sm:gap-5 hover:bg-surface-subtle/50 px-2 sm:px-3 transition-colors"
                >
                  {figure.avatar_url ? (
                    <img
                      src={figure.avatar_url}
                      alt={figure.full_name}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover shrink-0 hairline bg-surface-subtle"
                    />
                  ) : (
                    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full shrink-0 bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
                      <UserRound className="w-6 h-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                          {figure.full_name}
                        </h2>
                        {figure.english_name && (
                          <p className="text-[11px] font-mono text-ink-muted" dir="ltr">
                            {figure.english_name}
                          </p>
                        )}
                      </div>
                      <span className="text-xs font-semibold text-accent shrink-0 group-hover:-translate-x-0.5 transition-transform">
                        الملف الكامل ←
                      </span>
                    </div>

                    <p className="text-xs text-ink-muted leading-relaxed">
                      {[figure.primary_role, metaLine].filter(Boolean).join(' · ')}
                    </p>

                    {figure.short_bio && (
                      <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2 max-w-4xl">
                        {figure.short_bio}
                      </p>
                    )}

                    {categoryText && (
                      <p className="text-[11px] text-ink-muted">{categoryText}</p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
