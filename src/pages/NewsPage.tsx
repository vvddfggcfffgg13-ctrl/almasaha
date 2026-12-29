import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Newspaper,
  RefreshCw,
  Search,
} from 'lucide-react';
import { fetchPublicNews } from '../services/newsService';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  getNewsSubcategoryLabel,
  IRAQ_GOVERNORATES,
  NEWS_CATEGORIES,
  NEWS_COUNTRIES,
  type NewsItem,
} from '../lib/newsTypes';
import { applyPageSeo } from '../lib/seo';

export function NewsPage() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>('all');
  const [country, setCountry] = useState<string>('all');
  const [governorate, setGovernorate] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);
  const [enabledCategories, setEnabledCategories] = useState<string[]>([]);

  useEffect(() => {
    applyPageSeo({
      title: 'أخبار المساحة | ALMASAHA NEWS',
      description: 'غرفة الأخبار المستقلة لمجلة المساحة — أخبار العراق والعالم العربي والعالم بأسلوب صحفي موثوق ومجاني للجميع.',
      path: '/news',
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPublicNews({
        category,
        country,
        governorate: country === 'IQ' ? governorate : 'all',
        q: searchText,
      });
      setItems(res.items ?? []);
      setLastRunAt(res.lastRunAt ?? null);
      setEnabledCategories(res.enabledCategories ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحميل الأخبار حالياً.');
    } finally {
      setLoading(false);
    }
  }, [category, country, governorate, searchText]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, searchText ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, searchText]);

  const categoryTabs = useMemo(() => {
    const allowed = new Set(enabledCategories.length > 0 ? enabledCategories : NEWS_CATEGORIES.map((c) => c.id));
    if (items.length === 0) return NEWS_CATEGORIES.filter((c) => allowed.has(c.id));
    const populated = new Set(items.map((i) => i.category));
    return NEWS_CATEGORIES.filter((c) => allowed.has(c.id) && (populated.has(c.id) || c.id === category));
  }, [enabledCategories, items, category]);

  const availableCountries = useMemo(() => {
    const fromItems = new Set(items.map((i) => i.countryCode).filter(Boolean) as string[]);
    return NEWS_COUNTRIES.filter((c) => c.code === 'IQ' || fromItems.has(c.code));
  }, [items]);

  const lead = items[0] ?? null;
  const rest = items.slice(1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 animate-soft-enter">
      {/* Masthead */}
      <header className="pb-6 editorial-rule-subtle flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
            <Newspaper className="w-4 h-4" />
            <span>ALMASAHA NEWS · غرفة أخبار مستقلة</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
            أخبار المساحة
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            تغطية إخبارية مستقلة ومنفصلة تماماً عن مواد المجلة الثقافية، متاحة مجاناً لجميع الزوار دون تسجيل دخول.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted shrink-0">
          {lastRunAt && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface hairline">
              <Clock className="w-3.5 h-3.5 text-accent" />
              <span>آخر تحديث: {formatIraqDisplay(lastRunAt)}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="ios-tap h-8 px-3 rounded-full bg-surface hairline inline-flex items-center gap-1.5 font-medium text-ink hover:text-accent cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </header>

      {/* Filters */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ابحث في الأخبار والعناوين والكلمات المفتاحية..."
              className="w-full h-10 pr-10 pl-4 rounded-xl bg-surface hairline text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          <select
            aria-label="تصفية حسب الدولة"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              if (e.target.value !== 'IQ') setGovernorate('all');
            }}
            className="h-10 px-3 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            <option value="all">كل الدول ضمن النطاق</option>
            {availableCountries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.nameAr}
              </option>
            ))}
          </select>
          {country === 'IQ' && (
            <select
              aria-label="تصفية حسب المحافظة العراقية"
              value={governorate}
              onChange={(e) => setGovernorate(e.target.value)}
              className="h-10 px-3 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            >
              <option value="all">كل المحافظات العراقية</option>
              {IRAQ_GOVERNORATES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.nameAr}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setCategory('all')}
            className={`ios-tap shrink-0 h-8 px-3.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
              category === 'all'
                ? 'bg-accent text-white shadow-sm'
                : 'bg-surface hairline text-ink-secondary hover:text-ink'
            }`}
          >
            الكل
          </button>
          {categoryTabs.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`ios-tap shrink-0 h-8 px-3.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                category === cat.id
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {cat.labelAr}
            </button>
          ))}
        </div>
      </section>

      {/* Content */}
      {error ? (
        <div className="ios-card p-6 text-center space-y-3 border border-rose-500/25">
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="ios-tap h-9 px-5 rounded-full bg-surface-subtle text-xs font-semibold text-ink cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="ios-card p-12 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>جارٍ تحميل أحدث الأخبار...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="ios-card-lg p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
            <Newspaper className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-ink">لا توجد أخبار منشورة حالياً</h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            غرفة أخبار المساحة مهيأة وتعمل وفق نطاق التغطية ومصادر RSS المعتمدة من إدارة المجلة. ستظهر الأخبار المؤهلة فور معالجتها ونشرها.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {/* Lead news story */}
          {lead && (
            <Link
              to={`/news/${lead.slug}`}
              className="ios-tap group block ios-card-lg overflow-hidden hover:border-accent/35 transition-colors"
            >
              <div className={`grid ${lead.imageUrl ? 'md:grid-cols-12' : ''} items-stretch`}>
                {lead.imageUrl && (
                  <div className="md:col-span-5 bg-surface-subtle overflow-hidden aspect-[16/10] md:aspect-auto">
                    <img
                      src={lead.imageUrl}
                      alt={lead.title}
                      loading="eager"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  </div>
                )}
                <div className={`${lead.imageUrl ? 'md:col-span-7' : ''} p-6 sm:p-8 flex flex-col justify-center space-y-3`}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <span className="font-semibold text-accent">
                      {getNewsCategoryLabel(lead.category)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Globe className="w-3.5 h-3.5" />
                      {lead.countryNameAr}
                    </span>
                    {lead.governorateNameAr && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-ink-secondary">
                          <MapPin className="w-3.5 h-3.5" />
                          {lead.governorateNameAr}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-ink leading-[1.35] group-hover:text-accent transition-colors">
                    {lead.title}
                  </h2>
                  <p className="text-sm text-ink-secondary leading-[1.85] line-clamp-3">
                    {lead.summary}
                  </p>
                  <div className="pt-3 hairline-t flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        المصدر: {lead.sourceName}
                        {lead.additionalSources && lead.additionalSources.length > 0
                          ? ` (+${lead.additionalSources.length} مصادر)`
                          : ''}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-2">
                      {lead.subcategory && (
                        <span className="text-ink-secondary">
                          {getNewsSubcategoryLabel(lead.category, lead.subcategory)}
                        </span>
                      )}
                      <span>{formatIraqDisplay(lead.publishedAtIraq || lead.publishedAt)}</span>
                    </span>
                  </div>
                </div>
              </div>
            </Link>
          )}

          {/* Grid of remaining news */}
          {rest.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {rest.map((item) => (
                <Link
                  key={item.id}
                  to={`/news/${item.slug}`}
                  className="ios-tap group ios-card overflow-hidden flex flex-col hover:border-accent/35 transition-colors"
                >
                  {item.imageUrl && (
                    <div className="aspect-[16/10] bg-surface-subtle overflow-hidden">
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                  )}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                      <span className="font-semibold text-accent">
                        {getNewsCategoryLabel(item.category)}
                      </span>
                      {item.subcategory && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span>{getNewsSubcategoryLabel(item.category, item.subcategory)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{item.governorateNameAr || item.countryNameAr}</span>
                    </div>
                    <h3 className="text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                      {item.title}
                    </h3>
                    <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2 flex-1">
                      {item.summary}
                    </p>
                    <div className="pt-2.5 hairline-t flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="truncate">
                        {item.sourceName}
                        {item.additionalSources && item.additionalSources.length > 0
                          ? ` (+${item.additionalSources.length})`
                          : ''}
                      </span>
                      <span className="shrink-0">{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
