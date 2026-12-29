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
  NEWS_COUNTRIES,
  NEWS_SECTION_TABS,
  type NewsItem,
  type NewsSectionViewId,
} from '../lib/newsTypes';
import { applyPageSeo } from '../lib/seo';
import { NewsEditorialCover } from '../components/news/NewsEditorialCover';
import { HorizontalEditorialRail } from '../components/editorial/HorizontalEditorialRail';

export function NewsPage() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<NewsSectionViewId>('all');
  const [country, setCountry] = useState<string>('all');
  const [governorate, setGovernorate] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [lastRunAt, setLastRunAt] = useState<string | null>(null);

  useEffect(() => {
    applyPageSeo({
      title: 'أخبار المساحة | ALMASAHA NEWS',
      description: 'غرفة الأخبار المستقلة لمجلة المساحة — أخبار العراق والعالم العربي والعالم بتغطية يومية محدثة ومجانية للجميع.',
      path: '/news',
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchPublicNews({
        section,
        country: section === 'iraq' ? 'IQ' : country,
        governorate: section === 'iraq' || country === 'IQ' ? governorate : 'all',
        q: searchText,
      });
      setItems(res.items ?? []);
      setLastRunAt(res.lastRunAt ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحميل الأخبار حالياً.');
    } finally {
      setLoading(false);
    }
  }, [section, country, governorate, searchText]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void load();
    }, searchText ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [load, searchText]);

  const availableCountries = useMemo(() => {
    const fromItems = new Set(items.map((i) => i.countryCode).filter(Boolean) as string[]);
    return NEWS_COUNTRIES.filter((c) => c.code === 'IQ' || fromItems.has(c.code));
  }, [items]);

  const orderedUniqueItems = useMemo(() => {
    const seen = new Set<string>();
    const out: NewsItem[] = [];
    for (const item of items) {
      const key = item.id || item.slug;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    out.sort((a, b) => {
      const ta = new Date(a.publishedAtIraq || a.publishedAt || 0).getTime();
      const tb = new Date(b.publishedAtIraq || b.publishedAt || 0).getTime();
      return tb - ta;
    });
    return out;
  }, [items]);

  const breakingItems = useMemo(
    () => orderedUniqueItems.filter((i) => i.isBreaking).slice(0, 4),
    [orderedUniqueItems]
  );
  const lead = orderedUniqueItems[0] ?? null;
  const topCompanions = orderedUniqueItems.slice(1, 4);
  const restItems = orderedUniqueItems.slice(4);

  const groupedSections = useMemo(() => {
    if (section !== 'all' || searchText.trim() || country !== 'all') return [];
    const remaining = orderedUniqueItems.slice(4);
    if (remaining.length < 2) return [];

    const buckets: Array<{ id: NewsSectionViewId; title: string; items: NewsItem[] }> = [
      { id: 'iraq', title: 'أخبار العراق', items: [] },
      { id: 'arab', title: 'العالم العربي', items: [] },
      { id: 'politics', title: 'السياسة', items: [] },
      { id: 'economy', title: 'الاقتصاد', items: [] },
      { id: 'security', title: 'الأمن', items: [] },
      { id: 'technology', title: 'التكنولوجيا والعلوم', items: [] },
      { id: 'culture', title: 'الثقافة والفنون', items: [] },
      { id: 'sports', title: 'الرياضة', items: [] },
      { id: 'society', title: 'المجتمع والتعليم', items: [] },
      { id: 'world', title: 'أخبار دولية', items: [] },
    ];
    const bucketById = new Map(buckets.map((b) => [b.id, b]));
    const assigned = new Set<string>();

    for (const item of remaining) {
      let target: NewsSectionViewId | null = null;
      if (item.region === 'iraq' || item.countryCode === 'IQ') target = 'iraq';
      else if (item.category === 'politics') target = 'politics';
      else if (item.category === 'economy') target = 'economy';
      else if (item.category === 'security') target = 'security';
      else if (item.category === 'technology' || item.category === 'science') target = 'technology';
      else if (item.category === 'culture' || item.category === 'art' || item.category === 'literature') target = 'culture';
      else if (item.category === 'sports') target = 'sports';
      else if (item.category === 'society' || item.category === 'education' || item.category === 'health') target = 'society';
      else if (item.region === 'arab') target = 'arab';
      else target = 'world';

      const b = target ? bucketById.get(target) : null;
      if (b && !assigned.has(item.id)) {
        b.items.push(item);
        assigned.add(item.id);
      }
    }

    return buckets.filter((b) => b.items.length > 0);
  }, [orderedUniqueItems, section, searchText, country]);

  const filteredShelves = useMemo(() => {
    if (groupedSections.length > 0 || restItems.length === 0) return [];
    const CHUNK = 8;
    const shelves: Array<{ id: string; title: string; items: NewsItem[] }> = [];
    for (let i = 0; i < restItems.length; i += CHUNK) {
      const slice = restItems.slice(i, i + CHUNK);
      shelves.push({
        id: `shelf-${i}`,
        title: i === 0 ? 'أحدث الأخبار في هذا القسم' : 'المزيد من الأخبار',
        items: slice,
      });
    }
    return shelves;
  }, [groupedSections.length, restItems]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6 sm:space-y-8 animate-soft-enter">
      {/* Compact Masthead */}
      <header className="pb-4 editorial-rule-subtle flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-accent">
            <Newspaper className="w-3.5 h-3.5" />
            <span>ALMASAHA NEWS · غرفة أخبار مستقلة</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            أخبار المساحة
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
            تغطية صحفية محدثة للعراق والعالم العربي والعالم — متاحة مجاناً لجميع الزوار دون تسجيل دخول.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted shrink-0">
          {lastRunAt && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface hairline">
              <Clock className="w-3.5 h-3.5 text-accent" />
              <span>آخر تحديث: {formatIraqDisplay(lastRunAt)}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="ios-tap h-8 px-3 rounded-lg bg-surface hairline inline-flex items-center gap-1.5 font-medium text-ink hover:text-accent cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </header>

      {/* Breaking News Strip */}
      {breakingItems.length > 0 && section !== 'breaking' && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-bold shrink-0 w-fit">
            عاجل
          </span>
          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 overflow-hidden">
            {breakingItems.slice(0, 2).map((b) => (
              <Link
                key={b.id}
                to={`/news/${b.slug}`}
                className="text-sm font-bold text-ink hover:text-rose-600 truncate transition-colors"
              >
                {b.title}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Navigation Tabs + Search */}
      <section className="space-y-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 border-b border-[var(--border-hairline)]">
          {NEWS_SECTION_TABS.map((t) => {
            const active = section === t.id;
            const isBreak = t.id === 'breaking';
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setSection(t.id);
                  if (t.id !== 'iraq') setGovernorate('all');
                }}
                className={`ios-tap shrink-0 h-9 px-3.5 rounded-t-lg text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? isBreak
                      ? 'border-rose-600 text-rose-600 bg-rose-500/5'
                      : 'border-accent text-accent bg-accent-soft/50'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {t.labelAr}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ابحث في العناوين والأخبار والكلمات المفتاحية..."
              className="w-full h-10 pr-10 pl-4 rounded-xl bg-surface hairline text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          {section !== 'iraq' && (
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
          )}
          {(section === 'iraq' || country === 'IQ') && (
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
      </section>

      {/* Content */}
      {error ? (
        <div className="ios-card p-6 text-center space-y-3 border border-rose-500/25">
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="ios-tap h-9 px-5 rounded-lg bg-surface-subtle text-xs font-semibold text-ink cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="ios-card p-14 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>جارٍ تحميل أحدث الأخبار...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="ios-card-lg p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-accent-soft text-accent flex items-center justify-center">
            <Newspaper className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-ink">لا توجد أخبار منشورة في هذا القسم حالياً</h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            غرفة أخبار المساحة مهيأة وتعمل وفق نطاق التغطية ومصادر RSS المعتمدة. ستظهر الأخبار المؤهلة فور معالجتها ونشرها.
          </p>
        </div>
      ) : (
        <div className="space-y-8 sm:space-y-10">
          {/* 1. Balanced Top Stories Cluster: Lead + up to 3 compact companion stories in one viewport */}
          {lead && (
            <section aria-label="أبرز الأخبار">
              <div
                className={`grid grid-cols-1 ${
                  topCompanions.length > 0 ? 'lg:grid-cols-12' : ''
                } gap-4 sm:gap-5 items-stretch`}
              >
                <Link
                  to={`/news/${lead.slug}`}
                  className={`ios-tap group ios-card-lg overflow-hidden hover:border-accent/40 transition-colors flex flex-col ${
                    topCompanions.length > 0 ? 'lg:col-span-7' : ''
                  }`}
                >
                  <div className="bg-surface-subtle overflow-hidden aspect-[16/10] sm:aspect-[16/9]">
                    <NewsEditorialCover
                      item={lead}
                      variant="hero"
                      priority
                      className="group-hover:scale-[1.02] transition-transform duration-500"
                    />
                  </div>
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs text-ink-muted">
                        {lead.isBreaking && (
                          <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                        )}
                        <span className="font-bold text-accent">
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
                      <h2 className="text-xl sm:text-2xl font-bold text-ink leading-[1.32] group-hover:text-accent transition-colors line-clamp-2">
                        {lead.title}
                      </h2>
                      <p className="text-xs sm:text-sm text-ink-secondary leading-[1.75] line-clamp-2">
                        {lead.summary}
                      </p>
                    </div>
                    <div className="pt-2.5 hairline-t flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {lead.sourceName}
                          {lead.additionalSources && lead.additionalSources.length > 0
                            ? ` (+${lead.additionalSources.length} مصادر)`
                            : ''}
                        </span>
                      </span>
                      <span className="shrink-0">{formatIraqDisplay(lead.publishedAtIraq || lead.publishedAt)}</span>
                    </div>
                  </div>
                </Link>

                {/* Desktop companion stack beside the lead */}
                {topCompanions.length > 0 && (
                  <>
                    <div className="hidden lg:flex lg:col-span-5 flex-col gap-3.5 justify-between">
                      {topCompanions.map((item) => (
                        <Link
                          key={item.id}
                          to={`/news/${item.slug}`}
                          className="ios-tap group ios-card flex-1 overflow-hidden grid grid-cols-12 items-stretch hover:border-accent/40 transition-colors"
                        >
                          <div className="col-span-5 bg-surface-subtle overflow-hidden">
                            <NewsEditorialCover
                              item={item}
                              variant="card"
                              className="group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          </div>
                          <div className="col-span-7 p-3.5 flex flex-col justify-between gap-1.5 min-w-0">
                            <p className="text-[10.5px] text-ink-muted flex items-center gap-1.5 truncate">
                              {item.isBreaking && (
                                <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                              )}
                              <span className="font-bold text-accent truncate">
                                {getNewsCategoryLabel(item.category)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{item.governorateNameAr || item.countryNameAr}</span>
                            </p>
                            <h3 className="text-[14px] font-bold text-ink leading-[1.4] line-clamp-2 group-hover:text-accent transition-colors">
                              {item.title}
                            </h3>
                            <p className="text-[10.5px] text-ink-muted flex items-center justify-between gap-2 min-w-0">
                              <span className="truncate">{item.sourceName}</span>
                              <span className="shrink-0">{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                            </p>
                          </div>
                        </Link>
                      ))}
                    </div>

                    {/* Mobile & Tablet: Horizontal swipeable rail for top companions */}
                    <div className="lg:hidden">
                      <HorizontalEditorialRail ariaLabel="أخبار بارزة أخرى" showArrows={false}>
                        {topCompanions.map((item) => (
                          <Link
                            key={item.id}
                            to={`/news/${item.slug}`}
                            className="ios-tap group ios-card snap-start shrink-0 w-[74vw] sm:w-[44vw] overflow-hidden flex flex-col hover:border-accent/40 transition-colors"
                          >
                            <div className="aspect-[16/10] bg-surface-subtle overflow-hidden">
                              <NewsEditorialCover
                                item={item}
                                variant="card"
                                className="group-hover:scale-[1.03] transition-transform duration-300"
                              />
                            </div>
                            <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                              <p className="text-[10.5px] text-ink-muted flex items-center gap-1.5 truncate">
                                {item.isBreaking && (
                                  <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                                )}
                                <span className="font-bold text-accent truncate">
                                  {getNewsCategoryLabel(item.category)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{item.governorateNameAr || item.countryNameAr}</span>
                              </p>
                              <h3 className="text-[14px] font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                                {item.title}
                              </h3>
                              <p className="mt-auto pt-2 hairline-t flex items-center justify-between gap-2 text-[10.5px] text-ink-muted">
                                <span className="truncate">{item.sourceName}</span>
                                <span className="shrink-0">{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                              </p>
                            </div>
                          </Link>
                        ))}
                      </HorizontalEditorialRail>
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {/* 2. Independent Horizontal Swipeable Rails by Category / Region (mobile + desktop) */}
          {groupedSections.length > 0 ? (
            <div className="space-y-8 sm:space-y-10">
              {groupedSections.map((group) => (
                <section key={group.id} className="space-y-3 pt-5 hairline-t">
                  <div className="flex items-end justify-between gap-3">
                    <div className="space-y-0.5">
                      <h2 className="text-lg sm:text-xl font-bold text-ink">{group.title}</h2>
                      <p className="text-[11px] text-ink-muted">
                        {group.items.length} {group.items.length === 1 ? 'خبر' : 'أخبار'} · اسحب أفقياً للتصفّح
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection(group.id)}
                      className="text-xs font-semibold text-accent hover:opacity-80 cursor-pointer whitespace-nowrap"
                    >
                      عرض القسم ←
                    </button>
                  </div>
                  <HorizontalEditorialRail ariaLabel={group.title}>
                    {group.items.slice(0, 12).map((item) => (
                      <Link
                        key={item.id}
                        to={`/news/${item.slug}`}
                        className="ios-tap group ios-card snap-start shrink-0 w-[74vw] sm:w-[43vw] md:w-[31%] lg:w-[27.5%] overflow-hidden flex flex-col hover:border-accent/40 transition-colors"
                      >
                        <div className="aspect-[16/10] bg-surface-subtle overflow-hidden">
                          <NewsEditorialCover
                            item={item}
                            variant="card"
                            className="group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                        <div className="p-3.5 sm:p-4 flex-1 flex flex-col space-y-1.5">
                          <p className="text-[11px] text-ink-muted flex items-center gap-1.5 truncate">
                            {item.isBreaking && (
                              <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                            )}
                            <span className="font-bold text-accent truncate">
                              {getNewsCategoryLabel(item.category)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.governorateNameAr || item.countryNameAr}</span>
                          </p>
                          <h3 className="text-[14px] sm:text-[15px] font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                            {item.title}
                          </h3>
                          <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2 flex-1">
                            {item.summary}
                          </p>
                          <p className="pt-2 hairline-t flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-ink-muted">
                            <span className="truncate">{item.sourceName}</span>
                            <span className="shrink-0">{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                          </p>
                        </div>
                      </Link>
                    ))}
                  </HorizontalEditorialRail>
                </section>
              ))}
            </div>
          ) : filteredShelves.length > 0 ? (
            <div className="space-y-8">
              {filteredShelves.map((shelf) => (
                <section key={shelf.id} className="space-y-3 pt-5 hairline-t">
                  <div className="flex items-end justify-between gap-3">
                    <h2 className="text-lg sm:text-xl font-bold text-ink">{shelf.title}</h2>
                    <span className="text-[11px] text-ink-muted">اسحب أفقياً للتصفّح</span>
                  </div>
                  <HorizontalEditorialRail ariaLabel={shelf.title}>
                    {shelf.items.map((item) => (
                      <Link
                        key={item.id}
                        to={`/news/${item.slug}`}
                        className="ios-tap group ios-card snap-start shrink-0 w-[74vw] sm:w-[43vw] md:w-[31%] lg:w-[27.5%] overflow-hidden flex flex-col hover:border-accent/40 transition-colors"
                      >
                        <div className="aspect-[16/10] bg-surface-subtle overflow-hidden">
                          <NewsEditorialCover
                            item={item}
                            variant="card"
                            className="group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                        <div className="p-3.5 sm:p-4 flex-1 flex flex-col space-y-1.5">
                          <p className="flex items-center gap-1.5 text-[11px] text-ink-muted truncate">
                            {item.isBreaking && (
                              <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                            )}
                            <span className="font-bold text-accent truncate">
                              {getNewsCategoryLabel(item.category)}
                            </span>
                            {item.subcategory && (
                              <>
                                <span aria-hidden="true">/</span>
                                <span className="truncate">{getNewsSubcategoryLabel(item.category, item.subcategory)}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{item.governorateNameAr || item.countryNameAr}</span>
                          </p>
                          <h3 className="text-[14px] sm:text-[15px] font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                            {item.title}
                          </h3>
                          <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2 flex-1">
                            {item.summary}
                          </p>
                          <p className="pt-2 hairline-t flex items-center justify-between gap-2 text-[10.5px] sm:text-[11px] text-ink-muted">
                            <span className="truncate">
                              {item.sourceName}
                              {item.additionalSources && item.additionalSources.length > 0
                                ? ` (+${item.additionalSources.length})`
                                : ''}
                            </span>
                            <span className="shrink-0">{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}</span>
                          </p>
                        </div>
                      </Link>
                    ))}
                  </HorizontalEditorialRail>
                </section>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
