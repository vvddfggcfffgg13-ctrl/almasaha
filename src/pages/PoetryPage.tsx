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
  CLASSICAL_POETRY_TYPES,
  isIraqiPopularPoem,
  matchesClassicalPoetryFilter,
  normalizeClassicalPoetryForm,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialAuthorCard, EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { Article, Author } from '../types/database';

const PAGE_SIZE = 20;

export function PoetryPage() {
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
  const [poetFilter, setPoetFilter] = useState('الكل');
  const [sortBy, setSortBy] = useState<'alpha' | 'latest' | 'poet'>('alpha');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState<boolean>(() => cachedPoems === undefined);

  useEffect(() => {
    applyPageSeo({
      title: 'الشعر الفصيح والقصائد | المساحة',
      description: 'ديوان المساحة للشعراء والقصائد العمودية وشعر التفعيلة (الحر) وقصيدة النثر.',
      path: '/poetry',
      jsonLd: buildCollectionSchema(
        'الشعر الفصيح والقصائد',
        'ديوان المساحة للشعراء والقصائد المعاصرة والكلاسيكية.',
        '/poetry'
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

  const classicalPoems = useMemo(
    () => allPoems.filter((p) => !isIraqiPopularPoem(p)),
    [allPoems]
  );

  const poetOptions = useMemo(() => {
    const names = new Set<string>();
    for (const p of classicalPoems) {
      const name = resolvePoemPoetName(p)?.trim();
      if (name) names.add(name);
    }
    return ['الكل', ...Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'))];
  }, [classicalPoems]);

  const poetTypesMap = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const poem of allPoems) {
      if (!poem.author_id || !poem.poetry_type?.trim()) continue;
      const set = map.get(poem.author_id) ?? new Set<string>();
      set.add(poem.poetry_type.trim());
      map.set(poem.author_id, set);
    }
    return map;
  }, [allPoems]);

  const types = ['الكل', ...CLASSICAL_POETRY_TYPES.map((t) => t.value)];
  const q = query.trim().toLowerCase();

  const filteredPoems = useMemo(() => {
    const matches = classicalPoems.filter((p) => {
      const typeOk =
        typeFilter === 'الكل' || matchesClassicalPoetryFilter(p.poetry_type, typeFilter);
      const poetName = resolvePoemPoetName(p)?.trim() ?? '';
      const poetOk = poetFilter === 'الكل' || poetName === poetFilter;
      const textOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.body_text ?? '').toLowerCase().includes(q) ||
        poetName.toLowerCase().includes(q);
      return typeOk && poetOk && textOk;
    });
    return [...matches].sort((a, b) => {
      if (sortBy === 'alpha') {
        return a.title.localeCompare(b.title, 'ar');
      }
      if (sortBy === 'poet') {
        const pa = resolvePoemPoetName(a) ?? 'ي';
        const pb = resolvePoemPoetName(b) ?? 'ي';
        const cmp = pa.localeCompare(pb, 'ar');
        return cmp !== 0 ? cmp : a.title.localeCompare(b.title, 'ar');
      }
      const da = new Date(a.published_at || a.created_at || 0).getTime();
      const db = new Date(b.published_at || b.created_at || 0).getTime();
      return db - da;
    });
  }, [classicalPoems, typeFilter, poetFilter, q, sortBy]);

  useEffect(() => {
    setPage(1);
  }, [query, typeFilter, poetFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredPoems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagePoems = filteredPoems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="ديوان المساحة"
        title="الشعر الفصيح والقصائد"
        description="فهرس أدبي صافٍ للقصيدة العربية الفصيحة — العمودية وشعر التفعيلة وقصيدة النثر — دون بطاقات أو أغلفة مكررة."
        actions={
          <>
            {showButton('submit_poem') && (
              <Link
                to="/submit-poem?track=classical"
                className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-accent text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                <PenLine className="w-4 h-4" />
                <span>قدّم قصيدة</span>
              </Link>
            )}
            {showButton('iraqi_poetry') && (
              <Link
                to="/iraqi-poetry"
                className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 hover:border-amber-700/50 transition-colors whitespace-nowrap"
              >
                <ScrollText className="w-4 h-4" />
                <span>الشعر الشعبي العراقي</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </Link>
            )}
            {showButton('poets') && (
              <Link
                to="/poets"
                className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-surface hairline text-xs sm:text-sm font-semibold text-ink hover:border-accent transition-colors whitespace-nowrap"
              >
                <Feather className="w-4 h-4 text-accent" />
                <span>موسوعة الشعراء</span>
              </Link>
            )}
          </>
        }
      />

      {/* Literary Filter Bar */}
      <div className="space-y-3 border-b border-[var(--border-hairline)] pb-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
          <div className="relative lg:col-span-5">
            <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن عنوان قصيدة أو شاعر..."
              className="w-full min-h-[42px] pr-10 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="تصفية حسب نوع الشعر"
            className="lg:col-span-2 min-h-[42px] px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink outline-none focus:border-accent cursor-pointer"
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t === 'الكل' ? 'النوع: الكل' : t}
              </option>
            ))}
          </select>
          <select
            value={poetFilter}
            onChange={(e) => setPoetFilter(e.target.value)}
            aria-label="تصفية حسب الشاعر"
            className="lg:col-span-3 min-h-[42px] px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink outline-none focus:border-accent cursor-pointer"
          >
            {poetOptions.map((p) => (
              <option key={p} value={p}>
                {p === 'الكل' ? 'الشاعر: الكل' : p}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'alpha' | 'latest' | 'poet')}
            aria-label="ترتيب القصائد"
            className="lg:col-span-2 min-h-[42px] px-3.5 rounded-full bg-surface hairline text-xs font-medium text-ink outline-none focus:border-accent cursor-pointer"
          >
            <option value="alpha">ترتيب: أبجدي</option>
            <option value="latest">ترتيب: الأحدث</option>
            <option value="poet">ترتيب: الشاعر</option>
          </select>
        </div>

        {!loading && filteredPoems.length > 0 && (
          <div className="flex items-center justify-between text-xs text-ink-muted tabular-nums">
            <span>عدد القصائد: {filteredPoems.length}</span>
            {totalPages > 1 && (
              <span>
                صفحة {safePage} من {totalPages}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Pure Literary Cardless Diwan Index */}
      {loading && filteredPoems.length === 0 ? (
        <div
          className="py-16 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ تحميل القصائد الفصيحة...</span>
        </div>
      ) : !loading && filteredPoems.length === 0 ? (
        <EmptyState
          icon={<Feather className="w-7 h-7" />}
          title="لا توجد قصائد مطابقة"
          description={
            q || poetFilter !== 'الكل' || typeFilter !== 'الكل'
              ? 'جرّب تغيير البحث أو الشاعر أو نوع الشعر.'
              : 'ستظهر القصائد الفصيحة المنشورة هنا فور إضافتها من لوحة التحرير.'
          }
        />
      ) : (
        <div className="space-y-6">
          <ol className="divide-y divide-[var(--border-hairline)]">
            {pagePoems.map((poem) => {
              const poetName = resolvePoemPoetName(poem);
              const formLabel = poem.poetry_type
                ? normalizeClassicalPoetryForm(poem.poetry_type)
                : '';
              const metaParts = [poetName, formLabel].filter(Boolean);
              return (
                <li key={poem.id}>
                  <Link
                    to={`/article/${poem.slug}`}
                    className="group flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 py-5 px-1 sm:px-2 hover:bg-surface-subtle/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-1">
                      <h2 className="font-poetry text-xl sm:text-[1.4rem] font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                        {poem.title}
                      </h2>
                      {metaParts.length > 0 && (
                        <p className="text-xs sm:text-[13px] text-ink-muted">
                          {metaParts.join(' · ')}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-accent shrink-0">
                      <span>قراءة القصيدة</span>
                      <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>

          {/* Pagination */}
          {totalPages > 1 && (
            <nav
              aria-label="التنقل بين صفحات القصائد"
              className="pt-4 border-t border-[var(--border-hairline)] flex items-center justify-between gap-3"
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

      {/* Poets Directory Link-Out */}
      {poets.length > 0 && (
        <section className="pt-8 hairline-t space-y-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-ink">شعراء المساحة</h2>
            <Link to="/poets" className="text-xs font-semibold text-accent hover:underline">
              الموسوعة الكاملة ←
            </Link>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {poets.slice(0, 6).map((poet) => {
              const poetTypes = Array.from(poetTypesMap.get(poet.id) ?? []);
              return (
                <EditorialAuthorCard
                  key={poet.id}
                  author={poet}
                  metaLine={poetTypes.length > 0 ? poetTypes.slice(0, 3).join(' · ') : null}
                />
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
