import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Loader2, Search, UserRound } from 'lucide-react';
import {
  fetchFiguresTaxonomy,
  fetchPublicFigures,
  type TaxonomyCategorySummary,
} from '../services/encyclopediaService';
import {
  FIGURE_ORIGIN_SCOPES,
  getFigureScopeLabel,
  type FigureRecord,
} from '../lib/figuresConfig';
import {
  FIGURE_MAIN_TAXONOMY,
  getMainCategoryDef,
  getSubcategoryLabel,
} from '../lib/figuresTaxonomy';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import { EmptyState } from '../components/ui/EmptyState';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { buildBadgeLookup, resolveVerificationBadge } from '../lib/verification';
import { fetchVerificationBadges, type VerificationBadgeType } from '../services/platformService';

function resolvePrimaryCategory(f: FigureRecord): string {
  if (f.primary_category && FIGURE_MAIN_TAXONOMY.some((c) => c.id === f.primary_category)) {
    return f.primary_category;
  }
  const cats = f.categories || [];
  if (cats.includes('politics') || cats.includes('leadership')) return 'politics';
  if (cats.includes('literature')) return 'literature';
  if (cats.includes('philosophy')) return 'philosophy';
  if (cats.includes('science')) return 'science';
  if (cats.includes('history') || cats.includes('historian')) return 'history';
  if (cats.includes('arts') || cats.includes('cinema') || cats.includes('culture')) return 'arts';
  if (cats.includes('journalism')) return 'media';
  return 'misc';
}

export function FiguresPage() {
  const { mainId, subId } = useParams<{ mainId?: string; subId?: string }>();
  const activeMainDef = mainId ? getMainCategoryDef(mainId) : null;

  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyCategorySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaReady, setSchemaReady] = useState(true);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});

  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'iraqi' | 'arab' | 'global'>('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'alpha' | 'recent'>('alpha');

  useEffect(() => {
    const title = subId && mainId
      ? `${getSubcategoryLabel(mainId, subId)} — ${activeMainDef?.label} | موسوعة الشخصيات`
      : activeMainDef
      ? `${activeMainDef.label} | موسوعة الشخصيات`
      : 'موسوعة الشخصيات | المساحة';
    const desc =
      activeMainDef?.description ||
      'موسوعة شاملة للشخصيات العراقية والعربية والعالمية عبر 11 تصنيفاً رئيسياً وتصنيفات فرعية متخصصة.';
    applyPageSeo({
      title,
      description: desc,
      path: subId && mainId ? `/figures/category/${mainId}/${subId}` : mainId ? `/figures/category/${mainId}` : '/figures',
      jsonLd: buildCollectionSchema(title, desc, '/figures'),
    });
  }, [mainId, subId, activeMainDef]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([fetchPublicFigures({ limit: 300 }), fetchFiguresTaxonomy()])
      .then(([figRes, taxRes]) => {
        if (!active) return;
        if (!figRes.ok && figRes.error) {
          setError(figRes.error);
          if (figRes.migrationRequired) setSchemaReady(false);
        } else {
          setFigures(figRes.figures);
          setSchemaReady(figRes.schemaReady !== false);
        }
        if (taxRes.ok) setTaxonomy(taxRes.categories);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذّر تحميل موسوعة الشخصيات حالياً.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    fetchVerificationBadges('figure')
      .then((bRes) => {
        if (active) setBadgeMap(buildBadgeLookup(bRes.items));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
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
      if (mainId && resolvePrimaryCategory(f) !== mainId) return false;
      if (subId && !(f.subcategories || []).includes(subId)) return false;
      if (scopeFilter !== 'all' && f.origin_scope !== scopeFilter) return false;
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
  }, [figures, mainId, subId, query, scopeFilter, countryFilter, periodFilter, sortBy]);

  const taxMap = useMemo(() => {
    const m = new Map<string, TaxonomyCategorySummary>();
    for (const c of taxonomy) m.set(c.id, c);
    return m;
  }, [taxonomy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter" dir="rtl">
      {mainId && (
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-muted">
          <Link to="/figures" className="inline-flex items-center gap-1 hover:text-accent">
            <ArrowRight className="w-3.5 h-3.5" />
            <span>موسوعة الشخصيات</span>
          </Link>
          <span>/</span>
          <Link to={`/figures/category/${mainId}`} className={subId ? 'hover:text-accent' : 'text-accent'}>
            {activeMainDef?.label}
          </Link>
          {subId && (
            <>
              <span>/</span>
              <span className="text-accent">{getSubcategoryLabel(mainId, subId)}</span>
            </>
          )}
        </div>
      )}

      <EditorialPageHeader
        kicker={mainId ? 'تصنيف موسوعي مستقل' : 'الموسوعة المعرفية'}
        title={subId && mainId ? getSubcategoryLabel(mainId, subId) : activeMainDef?.label || 'الشخصيات'}
        description={
          activeMainDef?.description ||
          'موسوعة مستقلة للشخصيات العراقية والعربية والعالمية، مصنّفة موضوعياً ضمن 11 مجالاً رئيسياً وتصنيفات فرعية متخصصة.'
        }
      />

      {/* 11-Category Taxonomy Grid (root view) */}
      {!mainId && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-ink">تصفّح حسب التصنيف الموضوعي</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {FIGURE_MAIN_TAXONOMY.map((cat) => {
              const live = taxMap.get(cat.id);
              return (
                <Link
                  key={cat.id}
                  to={`/figures/category/${cat.id}`}
                  className="group p-4 bg-surface hairline hover:border-accent transition-colors space-y-1.5 flex flex-col justify-between"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink group-hover:text-accent transition-colors">
                      {cat.label}
                    </h3>
                    <span className="text-xs text-ink-muted tabular-nums">{live?.count ?? 0}</span>
                  </div>
                  <p className="text-[11px] text-ink-secondary line-clamp-2 leading-relaxed">{cat.description}</p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Subcategories Bar (inside a main category page) */}
      {mainId && activeMainDef && activeMainDef.subcategories.length > 0 && (
        <nav className="flex flex-wrap gap-2 border-b border-[var(--border-hairline)] pb-4" aria-label="التصنيفات الفرعية">
          <Link
            to={`/figures/category/${mainId}`}
            className={`px-3 py-1.5 text-xs font-semibold border transition-colors ${
              !subId ? 'border-accent bg-accent text-white' : 'border-[var(--border-hairline)] bg-surface text-ink hover:border-accent'
            }`}
          >
            الكل في {activeMainDef.shortLabel}
          </Link>
          {activeMainDef.subcategories.map((sub) => {
            const subLive = taxMap.get(mainId)?.subcategories.find((s) => s.id === sub.id);
            const active = subId === sub.id;
            return (
              <Link
                key={sub.id}
                to={`/figures/category/${mainId}/${sub.id}`}
                className={`px-3 py-1.5 text-xs font-semibold border transition-colors ${
                  active ? 'border-accent bg-accent text-white' : 'border-[var(--border-hairline)] bg-surface text-ink hover:border-accent'
                }`}
              >
                {sub.label}
                {typeof subLive?.count === 'number' && subLive.count > 0 ? ` (${subLive.count})` : ''}
              </Link>
            );
          })}
        </nav>
      )}

      {/* Scope Tabs */}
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
                active ? 'border-accent text-accent' : 'border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter & Search Bar */}
      <div className="border-b border-[var(--border-hairline)] pb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <label className="relative lg:col-span-2 block">
          <span className="sr-only">ابحث باسم الشخصية أو التخصص أو البلد</span>
          <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث بالاسم أو التخصص أو الجنسية..."
            className="w-full min-h-[42px] pr-9 pl-3 bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </label>

        <select
          value={countryFilter}
          onChange={(e) => setCountryFilter(e.target.value)}
          aria-label="تصفية حسب البلد"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع البلدان</option>
          {availableCountries.map((c) => (
            <option key={c} value={c}>{c}</option>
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
          actionLabel="العودة إلى الرئيسية"
          actionTo="/"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            !schemaReady
              ? 'موسوعة الشخصيات بانتظار تهيئة قاعدة البيانات'
              : 'لا توجد شخصيات منشورة ضمن هذا التصنيف بعد'
          }
          description={
            !schemaReady
              ? 'ستظهر الشخصيات المصنّفة هنا فور تطبيق ترحيلات قاعدة البيانات ونشر الملفات التحريرية.'
              : 'جرّب العودة إلى جميع التصنيفات أو تعديل كلمات البحث.'
          }
          actionLabel={mainId ? 'العودة إلى جميع التصنيفات' : 'العودة إلى الرئيسية'}
          actionTo={mainId ? '/figures' : '/'}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span className="tabular-nums">عدد الشخصيات المعروضة: {filtered.length}</span>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {filtered.map((figure) => {
              const years =
                figure.birth_info || figure.death_info
                  ? `${figure.birth_info || '؟'} – ${figure.death_info || '؟'}`
                  : '';
              const primaryCat = resolvePrimaryCategory(figure);
              const metaLine = [
                getMainCategoryDef(primaryCat).shortLabel,
                getFigureScopeLabel(figure.origin_scope),
                figure.nationality || '',
                years,
              ]
                .filter(Boolean)
                .join(' · ');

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
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h2 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                            {figure.full_name}
                          </h2>
                          <VerificationBadge
                            type={resolveVerificationBadge({
                              explicitBadge: badgeMap[`figure:${figure.id}`] ?? null,
                              targetType: 'figure',
                            })}
                            size="md"
                          />
                        </div>
                        {figure.english_name && (
                          <p className="text-[11px] font-mono text-ink-muted" dir="ltr">{figure.english_name}</p>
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
