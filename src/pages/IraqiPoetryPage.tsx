import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Feather, Loader2, PenLine, ScrollText, Search } from 'lucide-react';
import {
  fetchArticles,
  fetchAuthors,
  peekArticles,
  peekAuthors,
} from '../services/contentService';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { useSiteControl } from '../contexts/SiteControlContext';
import {
  IRAQI_POETRY_THEMES,
  IRAQI_POETRY_TYPES,
  isIraqiPopularPoem,
  parsePoemLines,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialAuthorCard } from '../components/editorial/EditorialCard';
import type { Article, Author } from '../types/database';

function getExcerptLines(body: string, maxLines = 4): string[] {
  return parsePoemLines(body)
    .filter((l) => l.type !== 'blank')
    .slice(0, maxLines)
    .map((l) => (l.type === 'hemistich' ? `${l.sadr}  …  ${l.ajuz}` : l.text));
}

export function IraqiPoetryPage() {
  const { showButton } = useSiteControl();
  const cachedPoems = peekArticles({ kind: 'poem' });
  const seededPoems =
    cachedPoems ??
    (peekArticles({ sortBy: 'latest', limit: 24, offset: 0, includeBody: false })?.filter(
      (a) => a.kind === 'poem'
    ) ?? []);
  const cachedPoets = peekAuthors({ poetsOnly: true });

  const [allPoems, setAllPoems] = useState<Article[]>(() => seededPoems);
  const [poets, setPoets] = useState<Author[]>(() => cachedPoets ?? []);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('الكل');
  const [themeFilter, setThemeFilter] = useState('الكل');
  const [poetFilter, setPoetFilter] = useState('الكل');
  const [sortBy, setSortBy] = useState<'alpha' | 'latest'>('alpha');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState<boolean>(() => cachedPoems === undefined);

  useEffect(() => {
    applyPageSeo({
      title: 'الشعر الشعبي العراقي | المساحة',
      description:
        'مساحة أدبية مستقلة للشعر الشعبي العراقي: القصيدة الشعبية العمودية والحرة، الأبوذية، الدارمي، الزهيري، النصاوي، العتابة.',
      path: '/iraqi-poetry',
      jsonLd: buildCollectionSchema(
        'الشعر الشعبي العراقي',
        'ديوان المساحة للشعر الشعبي العراقي بجميع أشكاله ومضامينه الوجدانية والإنسانية والوطنية والاجتماعية.',
        '/iraqi-poetry'
      ),
    });
    fetchArticles({ kind: 'poem', excludeUserSubmitted: true })
      .then((data) => setAllPoems(data))
      .catch(() => {})
      .finally(() => setLoading(false));
    fetchAuthors({ poetsOnly: true })
      .then((data) => setPoets(data))
      .catch(() => {});
  }, []);

  const iraqiPoems = useMemo(
    () => allPoems.filter((p) => isIraqiPopularPoem(p)),
    [allPoems]
  );

  // Map actual published poetry types per poet (zero fabricated bios or metadata)
  const poetTypesMap = useMemo(() => {
    const map = new Map<string, { count: number; types: Set<string> }>();
    for (const poem of iraqiPoems) {
      if (!poem.author_id) continue;
      const entry = map.get(poem.author_id) ?? { count: 0, types: new Set<string>() };
      entry.count += 1;
      if (poem.poetry_type?.trim()) entry.types.add(poem.poetry_type.trim());
      map.set(poem.author_id, entry);
    }
    return map;
  }, [iraqiPoems]);

  const iraqiPoets = useMemo(
    () => poets.filter((pt) => poetTypesMap.has(pt.id)),
    [poets, poetTypesMap]
  );

  const filterTypes = ['الكل', ...IRAQI_POETRY_TYPES.map((t) => t.value)];
  const filterThemes = ['الكل', ...IRAQI_POETRY_THEMES];
  const q = query.trim().toLowerCase();

  const poetOptions = useMemo(() => {
    const names = new Set<string>();
    for (const p of iraqiPoems) {
      const name = resolvePoemPoetName(p)?.trim();
      if (name) names.add(name);
    }
    return ['الكل', ...Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'))];
  }, [iraqiPoems]);

  const filteredPoems = useMemo(() => {
    const list = iraqiPoems.filter((p) => {
      const typeOk = typeFilter === 'الكل' || (p.poetry_type ?? '').trim() === typeFilter;
      const themeOk =
        themeFilter === 'الكل' ||
        (p.tags ?? []).some((tag) => (tag.name ?? '').includes(themeFilter)) ||
        (p.subtitle ?? '').includes(themeFilter) ||
        (p.excerpt ?? '').includes(themeFilter);
      const poetName = resolvePoemPoetName(p)?.trim() ?? '';
      const poetOk = poetFilter === 'الكل' || poetName === poetFilter;
      const textOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.body_text ?? '').toLowerCase().includes(q) ||
        (p.poetry_type ?? '').toLowerCase().includes(q) ||
        poetName.toLowerCase().includes(q);
      return typeOk && themeOk && poetOk && textOk;
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'alpha') return a.title.localeCompare(b.title, 'ar');
      const da = new Date(a.published_at || a.created_at || 0).getTime();
      const db = new Date(b.published_at || b.created_at || 0).getTime();
      return db - da;
    });
  }, [iraqiPoems, typeFilter, themeFilter, poetFilter, q, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [query, typeFilter, themeFilter, poetFilter, sortBy]);

  const PAGE_SIZE = 20;
  const totalPages = Math.max(1, Math.ceil(filteredPoems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagePoems = filteredPoems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      {/* Header */}
      <header className="pb-6 editorial-rule-subtle flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-2">
          <p className="editorial-kicker text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5" />
            <span>مسار أدبي مستقل</span>
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink leading-[1.22]">
            الشعر الشعبي العراقي
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-[1.85]">
            ديوان مستقل يحتفي بجماليات القصيدة العراقية الشعبية كما تُكتب وتُلقى تماماً بلهجتها
            وحروفها الأصيلة (گ، چ، ژ)، من الوجداني والغزلي والوطني إلى الاجتماعي والفلسفي والإنساني
            والتجارب الجديدة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {showButton('submit_poem') && (
            <Link
              to="/submit-poem?track=iraqi"
              className="ios-tap inline-flex items-center gap-2 h-10 px-5 rounded-full bg-accent text-white text-xs sm:text-sm font-semibold hover:opacity-95 transition-opacity whitespace-nowrap"
            >
              <PenLine className="w-4 h-4" />
              <span>قدّم قصيدتك للمراجعة</span>
            </Link>
          )}
          {showButton('poetry') && (
            <Link
              to="/poetry"
              className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-medium text-ink hover:border-accent/40 hover:text-accent transition-colors whitespace-nowrap"
            >
              <Feather className="w-4 h-4" />
              <span>الشعر الفصيح</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </header>

      {/* Forms Showcase */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-ink">أشكال الشعر الشعبي العراقي</h2>
          {typeFilter !== 'الكل' && (
            <button
              type="button"
              onClick={() => setTypeFilter('الكل')}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              عرض جميع الأشكال
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {IRAQI_POETRY_TYPES.map((item) => {
            const active = typeFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setTypeFilter(active ? 'الكل' : item.value)}
                className={`text-right rounded-2xl p-4 transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500/12 border border-amber-700/40 dark:border-amber-400/40'
                    : 'bg-surface hairline hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-sm font-bold text-ink">{item.label}</div>
                <p className="text-[11px] text-ink-muted leading-relaxed mt-1 line-clamp-2">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              placeholder="ابحث عن قصيدة، شاعر، بيت، أو شكل (أبوذية، دارمي...)"
              className="w-full min-h-[44px] pr-10 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={poetFilter}
              onChange={(e) => setPoetFilter(e.target.value)}
              aria-label="تصفية حسب الشاعر"
              className="min-h-[42px] px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink outline-none focus:border-accent cursor-pointer"
            >
              {poetOptions.map((p) => (
                <option key={p} value={p}>
                  {p === 'الكل' ? 'الشاعر: الكل' : p}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'alpha' | 'latest')}
              aria-label="ترتيب القصائد"
              className="min-h-[42px] px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink outline-none focus:border-accent cursor-pointer"
            >
              <option value="alpha">ترتيب: أبجدي</option>
              <option value="latest">ترتيب: الأحدث</option>
            </select>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
            {filterTypes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                  typeFilter === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

        {/* Themes row */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-semibold text-ink-muted shrink-0 ml-1">الأغراض:</span>
          {filterThemes.map((th) => (
            <button
              key={th}
              type="button"
              onClick={() => setThemeFilter(th)}
              className={`px-3 py-1 rounded-full text-[12px] whitespace-nowrap transition-colors cursor-pointer ${
                themeFilter === th
                  ? 'bg-amber-700 text-white border border-amber-700 dark:bg-amber-500 dark:text-black dark:border-amber-500'
                  : 'bg-surface hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {th}
            </button>
          ))}
        </div>
      </div>

      {/* Poems Grid */}
      {loading && filteredPoems.length === 0 ? (
        <div
          className="ios-card p-6 sm:p-8 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ تحميل قصائد الديوان العراقي...</span>
        </div>
      ) : !loading && filteredPoems.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="w-7 h-7" />}
          title="لا توجد قصائد منشورة في هذا التصنيف حالياً"
          description={
            q || typeFilter !== 'الكل' || themeFilter !== 'الكل'
              ? 'جرّب تغيير البحث أو اختيار شكل شعري أو غرض آخر.'
              : 'هذا القسم جاهز لاستقبال القصائد العراقية الشعبية. يمكنك إرسال قصيدتك لتُراجَع وتُنشر بعد موافقة هيئة التحرير.'
          }
          actionLabel="قدّم أول قصيدة"
          actionTo="/submit-poem?track=iraqi"
        />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
            <span>عدد القصائد: {filteredPoems.length}</span>
            {totalPages > 1 && (
              <span>
                صفحة {safePage} من {totalPages}
              </span>
            )}
          </div>
          <ol className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {pagePoems.map((poem) => {
              const previewLines = getExcerptLines(poem.body_text || poem.excerpt || '', 2);
              const poetName = resolvePoemPoetName(poem);
              return (
                <li key={poem.id}>
                  <Link
                    to={`/article/${poem.slug}`}
                    className="group block px-1 sm:px-2 py-5 sm:py-6 hover:bg-surface-subtle/40 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
                        <h3 className="font-poetry text-xl sm:text-[1.4rem] font-bold text-ink group-hover:text-accent transition-colors">
                          {poem.title}
                        </h3>
                        {poetName && (
                          <span className="text-xs sm:text-sm font-medium text-ink-secondary">
                            {poetName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="text-amber-800 dark:text-amber-300 font-semibold">
                          {poem.poetry_type || 'شعر شعبي عراقي'}
                        </span>
                        <span className="font-medium text-accent inline-flex items-center gap-1 opacity-80 group-hover:opacity-100">
                          <span>قراءة</span>
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                    {previewLines.length > 0 && (
                      <div
                        dir="rtl"
                        lang="ar-IQ"
                        className="poem-verse text-base sm:text-lg text-ink-secondary mt-2.5 space-y-1"
                      >
                        {previewLines.map((line, i) => (
                          <p key={i} className="m-0 whitespace-pre-wrap leading-[1.95]">
                            {line}
                          </p>
                        ))}
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>

          {totalPages > 1 && (
            <nav
              aria-label="التنقل بين صفحات القصائد الشعبية"
              className="pt-2 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="ios-tap inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-surface hairline text-xs font-medium text-ink disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>السابق</span>
              </button>
              <span className="text-xs text-ink-muted tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="ios-tap inline-flex items-center gap-1.5 px-4 h-9 rounded-full bg-surface hairline text-xs font-medium text-ink disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <span>التالي</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            </nav>
          )}
        </div>
      )}

      {/* Poets writing Iraqi popular poetry (only real authors with published works here) */}
      {iraqiPoets.length > 0 && (
        <section className="pt-8 hairline-t space-y-6">
          <h2 className="text-2xl font-bold text-ink">شعراء الشعر الشعبي العراقي</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {iraqiPoets.map((poet) => {
              const info = poetTypesMap.get(poet.id);
              const poetTypes = info ? Array.from(info.types) : [];
              return (
                <EditorialAuthorCard
                  key={poet.id}
                  author={poet}
                  metaLine={poetTypes.length > 0 ? poetTypes.slice(0, 3).join(' · ') : null}
                  footerLine={info ? `عدد القصائد المنشورة: ${info.count}` : null}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
