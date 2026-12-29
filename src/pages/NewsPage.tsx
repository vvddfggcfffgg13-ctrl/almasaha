import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { fetchPublicNews } from '../services/newsService';
import { sanitizeNewsPlainText } from '../lib/newsMediaSanitizer';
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

function cleanText(raw: string | null | undefined, maxChars?: number): string {
  return sanitizeNewsPlainText(raw || '', maxChars);
}

/**
 * Pure broadsheet newspaper front page for ALMASAHA NEWS.
 * Zero rounded card boxes, zero drop shadows, zero pills — structured purely
 * with crisp 1px hairline rules, generous whitespace, wide photography, and
 * authoritative Arabic typographic hierarchy.
 */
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
      description:
        'غرفة الأخبار المستقلة لمجلة المساحة — أخبار العراق والعالم العربي والعالم بتغطية يومية محدثة ومجانية للجميع.',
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
    () => orderedUniqueItems.filter((i) => i.isBreaking).slice(0, 3),
    [orderedUniqueItems]
  );
  const lead = orderedUniqueItems[0] ?? null;
  const topCompanions = orderedUniqueItems.slice(1, 5);
  const restItems = orderedUniqueItems.slice(5);

  const groupedSections = useMemo(() => {
    if (section !== 'all' || searchText.trim() || country !== 'all') return [];
    const remaining = orderedUniqueItems.slice(5);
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8 animate-soft-enter">
      {/* Broadsheet Masthead */}
      <header className="border-t-2 border-b border-[var(--border-hairline)] pt-5 pb-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-accent">
            ALMASAHA NEWS
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-ink leading-tight">
            أخبار المساحة
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
            تغطية صحفية محدثة للعراق والعالم العربي والعالم بتوقيت بغداد — متاحة مجاناً للجميع.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted shrink-0">
          {lastRunAt && (
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-accent" />
              <span>آخر تحديث: {formatIraqDisplay(lastRunAt)}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 font-semibold text-ink hover:text-accent transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
      </header>

      {/* Breaking Wire (hairline strip, zero rounded box) */}
      {breakingItems.length > 0 && section !== 'breaking' && (
        <div className="border-b border-[var(--border-hairline)] pb-3 flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-4 text-sm">
          <span className="text-xs font-extrabold tracking-wide text-rose-600 dark:text-rose-400 shrink-0">
            عاجل
          </span>
          <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:flex-wrap sm:items-baseline gap-x-4 gap-y-1">
            {breakingItems.map((b, idx) => (
              <Link
                key={b.id}
                to={`/news/${b.slug}`}
                className="font-bold text-ink hover:text-rose-600 transition-colors truncate"
              >
                {idx > 0 && <span className="hidden sm:inline text-ink-muted ml-4">·</span>}
                {cleanText(b.title, 180)}
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Section Navigation (flat underline bar) & Hairline Filters */}
      <section className="space-y-4">
        <nav
          aria-label="أقسام الأخبار"
          className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-[var(--border-hairline)]"
        >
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
                className={`shrink-0 pb-2.5 text-xs sm:text-[13px] font-bold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? isBreak
                      ? 'border-rose-600 text-rose-600 dark:text-rose-400'
                      : 'border-accent text-ink'
                    : 'border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {t.labelAr}
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center gap-4 border-b border-[var(--border-hairline)] pb-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="ابحث في العناوين والأخبار..."
              className="w-full h-9 pr-6 pl-2 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 shrink-0">
            {section !== 'iraq' && (
              <select
                aria-label="تصفية حسب الدولة"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                  if (e.target.value !== 'IQ') setGovernorate('all');
                }}
                className="h-9 bg-transparent text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink focus:outline-none cursor-pointer"
              >
                <option value="all">كل الدول</option>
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
                className="h-9 bg-transparent text-xs sm:text-sm font-medium text-ink-secondary hover:text-ink focus:outline-none cursor-pointer"
              >
                <option value="all">كل المحافظات</option>
                {IRAQ_GOVERNORATES.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nameAr}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </section>

      {/* Main Content */}
      {error ? (
        <div className="py-12 border-b border-[var(--border-hairline)] text-center space-y-3">
          <p className="text-sm font-semibold text-rose-600 dark:text-rose-400">{error}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="text-xs font-bold text-ink underline underline-offset-4 hover:text-accent cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : loading && items.length === 0 ? (
        <div className="py-20 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>جارٍ تحميل أحدث الأخبار...</span>
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 border-b border-[var(--border-hairline)] text-center space-y-2.5">
          <h2 className="text-lg font-bold text-ink">لا توجد أخبار منشورة في هذا القسم حالياً</h2>
          <p className="text-sm text-ink-muted max-w-md mx-auto leading-relaxed">
            ستظهر الأخبار المؤهلة فور جلبها ومعالجتها من المصادر المعتمدة.
          </p>
        </div>
      ) : (
        <div className="space-y-12">
          {/* Tier 1 & Tier 2: Editorial Front-Page Lead + Companion Column */}
          {lead && (
            <section
              aria-label="أبرز الأخبار"
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-0 border-b border-[var(--border-hairline)] pb-10"
            >
              {/* Tier 1: Lead Story */}
              <article
                className={
                  topCompanions.length > 0
                    ? 'lg:col-span-7 lg:pl-8'
                    : 'lg:col-span-12'
                }
              >
                <Link to={`/news/${lead.slug}`} className="group block space-y-4">
                  <div className="aspect-[16/9] w-full overflow-hidden bg-surface-subtle">
                    <NewsEditorialCover
                      item={lead}
                      variant="hero"
                      priority
                      className="group-hover:scale-[1.015] transition-transform duration-500"
                    />
                  </div>
                  <div className="space-y-2.5">
                    <p className="text-[11px] sm:text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1">
                      {lead.isBreaking && (
                        <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                      )}
                      <span className="font-bold text-accent">
                        {getNewsCategoryLabel(lead.category)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lead.governorateNameAr || lead.countryNameAr}</span>
                    </p>
                    <h2 className="text-2xl sm:text-3xl font-extrabold text-ink leading-[1.28] text-balance group-hover:text-accent transition-colors">
                      {cleanText(lead.title)}
                    </h2>
                    <p className="text-sm sm:text-[15px] text-ink-secondary leading-[1.8] line-clamp-3">
                      {cleanText(lead.summary, 320)}
                    </p>
                    <p className="pt-1 text-xs text-ink-muted flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                      <span className="font-semibold text-ink-secondary">
                        {lead.sourceName}
                        {lead.additionalSources && lead.additionalSources.length > 0
                          ? ` (+${lead.additionalSources.length})`
                          : ''}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatIraqDisplay(lead.publishedAtIraq || lead.publishedAt)}</span>
                    </p>
                  </div>
                </Link>
              </article>

              {/* Tier 2: Hairline-Divided Companion Column */}
              {topCompanions.length > 0 && (
                <div className="lg:col-span-5 lg:border-r lg:border-[var(--border-hairline)] lg:pr-8 divide-y divide-[var(--border-hairline)] border-t lg:border-t-0 border-[var(--border-hairline)]">
                  {topCompanions.map((item) => (
                    <article key={item.id} className="py-4 first:pt-4 lg:first:pt-0 last:pb-0">
                      <Link
                        to={`/news/${item.slug}`}
                        className="group grid grid-cols-12 gap-4 items-start"
                      >
                        <div className="col-span-8 space-y-1.5 min-w-0">
                          <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1.5 truncate">
                            {item.isBreaking && (
                              <span className="font-bold text-rose-600 dark:text-rose-400">عاجل ·</span>
                            )}
                            <span className="font-bold text-accent">
                              {getNewsCategoryLabel(item.category)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {item.governorateNameAr || item.countryNameAr}
                            </span>
                          </p>
                          <h3 className="text-[15px] sm:text-base font-bold text-ink leading-[1.4] line-clamp-3 group-hover:text-accent transition-colors">
                            {cleanText(item.title)}
                          </h3>
                          <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1.5 tabular-nums">
                            <span className="truncate">{item.sourceName}</span>
                            <span aria-hidden="true">·</span>
                            <span className="shrink-0">
                              {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
                            </span>
                          </p>
                        </div>
                        <div className="col-span-4 aspect-[16/10] bg-surface-subtle overflow-hidden">
                          <NewsEditorialCover
                            item={item}
                            variant="compact"
                            className="group-hover:scale-[1.03] transition-transform duration-300"
                          />
                        </div>
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Tier 3: Category / Section Bands (Broadsheet columns, zero cards) */}
          {groupedSections.length > 0 ? (
            <div className="space-y-12">
              {groupedSections.map((group) => (
                <section key={group.id} className="space-y-6">
                  <div className="flex items-baseline justify-between gap-3 border-b-2 border-[var(--border-hairline)] pb-2.5">
                    <h2 className="text-xl sm:text-2xl font-extrabold text-ink">{group.title}</h2>
                    <button
                      type="button"
                      onClick={() => setSection(group.id)}
                      className="text-xs font-bold text-accent hover:opacity-80 cursor-pointer whitespace-nowrap"
                    >
                      عرض القسم ←
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8">
                    {group.items.slice(0, 6).map((item) => (
                      <article
                        key={item.id}
                        className="border-b border-[var(--border-hairline)] pb-6 flex flex-col gap-3"
                      >
                        <Link to={`/news/${item.slug}`} className="group space-y-3 block">
                          <div className="aspect-[16/10] w-full overflow-hidden bg-surface-subtle">
                            <NewsEditorialCover
                              item={item}
                              variant="card"
                              className="group-hover:scale-[1.02] transition-transform duration-300"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1.5">
                              {item.isBreaking && (
                                <span className="font-bold text-rose-600 dark:text-rose-400">
                                  عاجل ·
                                </span>
                              )}
                              <span className="font-bold text-accent">
                                {getNewsCategoryLabel(item.category)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{item.governorateNameAr || item.countryNameAr}</span>
                            </p>
                            <h3 className="text-base sm:text-[17px] font-bold text-ink leading-[1.4] line-clamp-2 group-hover:text-accent transition-colors">
                              {cleanText(item.title)}
                            </h3>
                            <p className="text-xs sm:text-[13px] text-ink-secondary leading-[1.75] line-clamp-2">
                              {cleanText(item.summary, 200)}
                            </p>
                            <p className="pt-1 text-[11px] text-ink-muted flex items-center justify-between gap-2 tabular-nums">
                              <span className="truncate">{item.sourceName}</span>
                              <span className="shrink-0">
                                {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
                              </span>
                            </p>
                          </div>
                        </Link>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : restItems.length > 0 ? (
            <section className="space-y-6">
              <div className="border-b-2 border-[var(--border-hairline)] pb-2.5 flex items-baseline justify-between gap-3">
                <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
                  أحدث الأخبار
                </h2>
                <span className="text-xs text-ink-muted tabular-nums">
                  {restItems.length} خبر
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-8">
                {restItems.map((item) => (
                  <article
                    key={item.id}
                    className="border-b border-[var(--border-hairline)] pb-6"
                  >
                    <Link to={`/news/${item.slug}`} className="group block space-y-3">
                      <div className="aspect-[16/10] w-full overflow-hidden bg-surface-subtle">
                        <NewsEditorialCover
                          item={item}
                          variant="card"
                          className="group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[11px] text-ink-muted flex flex-wrap items-center gap-x-1.5">
                          {item.isBreaking && (
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              عاجل ·
                            </span>
                          )}
                          <span className="font-bold text-accent">
                            {getNewsCategoryLabel(item.category)}
                          </span>
                          {item.subcategory && (
                            <>
                              <span aria-hidden="true">/</span>
                              <span>
                                {getNewsSubcategoryLabel(item.category, item.subcategory)}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{item.governorateNameAr || item.countryNameAr}</span>
                        </p>
                        <h3 className="text-base sm:text-[17px] font-bold text-ink leading-[1.4] line-clamp-2 group-hover:text-accent transition-colors">
                          {cleanText(item.title)}
                        </h3>
                        <p className="text-xs sm:text-[13px] text-ink-secondary leading-[1.75] line-clamp-2">
                          {cleanText(item.summary, 200)}
                        </p>
                        <p className="pt-1 text-[11px] text-ink-muted flex items-center justify-between gap-2 tabular-nums">
                          <span className="truncate">
                            {item.sourceName}
                            {item.additionalSources && item.additionalSources.length > 0
                              ? ` (+${item.additionalSources.length})`
                              : ''}
                          </span>
                          <span className="shrink-0">
                            {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)}
                          </span>
                        </p>
                      </div>
                    </Link>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
