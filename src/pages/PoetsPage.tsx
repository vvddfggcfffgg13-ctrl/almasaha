import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feather, Loader2, Search } from 'lucide-react';
import { fetchPublicPoets } from '../services/poetsService';
import { POET_COUNTRIES, POET_ERAS, POET_SCHOOLS, type PoetRecord } from '../lib/poetsConfig';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import { EmptyState } from '../components/ui/EmptyState';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { buildBadgeLookup, resolveVerificationBadge } from '../lib/verification';
import { fetchVerificationBadges, type VerificationBadgeType } from '../services/platformService';

export function PoetsPage() {
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaReady, setSchemaReady] = useState(true);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});
  const [query, setQuery] = useState('');
  const [eraFilter, setEraFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [schoolFilter, setSchoolFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'alpha' | 'recent'>('alpha');

  useEffect(() => {
    applyPageSeo({
      title: 'موسوعة الشعراء | المساحة',
      description:
        'موسوعة مستقلة لشعراء العراق والعرب من العصر الجاهلي حتى العصر المعاصر، مع سيرهم الأدبية وأبرز أعمالهم والقصائد المنشورة.',
      path: '/poets',
      jsonLd: buildCollectionSchema(
        'موسوعة الشعراء',
        'موسوعة مستقلة لشعراء العرب والعراق عبر العصور الأدبية.',
        '/poets'
      ),
    });

    fetchPublicPoets()
      .then((res) => {
        setPoets(res.poets);
        setSchemaReady(res.schemaReady);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'تعذّر تحميل موسوعة الشعراء حالياً.');
      })
      .finally(() => setLoading(false));
    fetchVerificationBadges('poet')
      .then((res) => setBadgeMap(buildBadgeLookup(res.items)))
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = poets.filter((p) => {
      if (eraFilter !== 'all' && p.era !== eraFilter) return false;
      if (countryFilter !== 'all' && p.country !== countryFilter) return false;
      if (schoolFilter !== 'all' && p.poetic_school !== schoolFilter) return false;
      if (!q) return true;
      return (
        p.full_name.toLowerCase().includes(q) ||
        (p.short_bio || '').toLowerCase().includes(q) ||
        (p.era || '').toLowerCase().includes(q) ||
        (p.country || '').toLowerCase().includes(q) ||
        (p.poetic_school || '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'recent') {
        const da = new Date(a.updated_at || a.created_at || 0).getTime();
        const db = new Date(b.updated_at || b.created_at || 0).getTime();
        return db - da;
      }
      return a.full_name.localeCompare(b.full_name, 'ar');
    });
  }, [poets, query, eraFilter, countryFilter, schoolFilter, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter" dir="rtl">
      <EditorialPageHeader
        kicker="الموسوعة الأدبية"
        title="الشعراء"
        description="موسوعة مستقلة تحتفي بشعراء العراق والعالم العربي عبر العصور: الجاهلي، صدر الإسلام، الأموي، العباسي، الأندلس، العصور اللاحقة، الحديث، والمعاصر."
        actions={
          <Link
            to="/poetry"
            className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap"
          >
            <Feather className="w-4 h-4 text-accent" />
            <span>ديوان القصائد</span>
          </Link>
        }
      />

      {/* Filter & Search Bar */}
      <div className="border-y border-[var(--border-hairline)] py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <label className="relative lg:col-span-2 block">
          <span className="sr-only">ابحث باسم الشاعر</span>
          <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم الشاعر أو العصر أو البلد أو المدرسة..."
            className="w-full min-h-[42px] pr-9 pl-3 bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </label>
        <select
          value={eraFilter}
          onChange={(e) => setEraFilter(e.target.value)}
          aria-label="تصفية حسب العصر"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع العصور</option>
          {POET_ERAS.filter((e) => e !== 'غير محدد').map((e) => (
            <option key={e} value={e}>
              {e}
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
          {POET_COUNTRIES.filter((c) => c !== 'غير محدد').map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={schoolFilter}
          onChange={(e) => setSchoolFilter(e.target.value)}
          aria-label="تصفية حسب المدرسة الشعرية"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="all">جميع المدارس</option>
          {POET_SCHOOLS.filter((s) => s !== 'غير محدد').map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as 'alpha' | 'recent')}
          aria-label="ترتيب الشعراء"
          className="min-h-[42px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
        >
          <option value="alpha">الترتيب: أبجدي</option>
          <option value="recent">الترتيب: الأحدث</option>
        </select>
      </div>

      {/* Results */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-ink-muted">
          <Loader2 className="w-6 h-6 animate-spin text-accent" />
          <span className="text-xs">جاري تحميل موسوعة الشعراء...</span>
        </div>
      ) : error ? (
        <EmptyState
          title="تعذّر تحميل الموسوعة حالياً"
          description={error}
          actionLabel="العودة لديوان الشعر"
          actionTo="/poetry"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={
            !schemaReady
              ? 'موسوعة الشعراء بانتظار التفعيل على قاعدة البيانات'
              : poets.length === 0
              ? 'لا يوجد شعراء منشورون بعد'
              : 'لم تُعثر نتائج مطابقة لخيارات التصفية'
          }
          description={
            !schemaReady
              ? 'ستظهر ملفات الشعراء المنشورة هنا فور تهيئة جدول الشعراء وإضافة البيانات التحريرية.'
              : poets.length === 0
              ? 'تعمل هيئة التحرير على مراجعة ونشر ملفات الشعراء العراقيين والعرب في الموسوعة.'
              : 'جرّب تغيير العصر أو البلد أو كلمات البحث.'
          }
          actionLabel="تصفّح ديوان الشعر الفصيح"
          actionTo="/poetry"
        />
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-ink-muted tabular-nums">
            عدد الشعراء المعروضين: {filtered.length}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((poet) => {
              const metaParts = [
                poet.era && poet.era !== 'غير محدد' ? poet.era : '',
                poet.country && poet.country !== 'غير محدد' ? poet.country : '',
                poet.birth_info || poet.death_info
                  ? `${poet.birth_info || '؟'} – ${poet.death_info || '؟'}`
                  : '',
              ].filter(Boolean);

              return (
                <Link
                  key={poet.id}
                  to={`/poet/${encodeURIComponent(poet.slug)}`}
                  className="group border border-[var(--border-hairline)] bg-surface hover:border-accent/60 transition-colors p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3.5">
                      {poet.avatar_url ? (
                        <img
                          src={poet.avatar_url}
                          alt={poet.full_name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-full object-cover shrink-0 hairline bg-surface-subtle"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-full shrink-0 bg-surface-subtle hairline flex items-center justify-center font-display text-lg text-ink">
                          {poet.full_name.slice(0, 1)}
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h2 className="font-display text-lg font-bold text-ink group-hover:text-accent transition-colors leading-snug truncate">
                            {poet.full_name}
                          </h2>
                          <VerificationBadge
                            type={resolveVerificationBadge({
                              explicitBadge: badgeMap[`poet:${poet.id}`] ?? null,
                              targetType: 'poet',
                              poetSchoolOrCountry: `${poet.poetic_school || ''} ${poet.era || ''}`,
                            })}
                            size="sm"
                          />
                        </div>
                        {metaParts.length > 0 && (
                          <p className="text-[11px] text-ink-muted leading-relaxed">
                            {metaParts.join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {poet.short_bio && (
                      <p className="text-xs text-ink-secondary leading-relaxed line-clamp-3">
                        {poet.short_bio}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-ink-muted pt-3 border-t border-[var(--border-hairline)]">
                    <span>{poet.poetic_school || 'ملف شاعر'}</span>
                    <span className="font-bold text-accent group-hover:-translate-x-0.5 transition-transform">
                      عرض السيرة ←
                    </span>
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
