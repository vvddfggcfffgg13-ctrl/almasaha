import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Feather, Loader2, PenLine, ScrollText, Search } from 'lucide-react';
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
  parsePoemLines,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialAuthorCard, EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { Article, Author } from '../types/database';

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
    fetchArticles({ kind: 'poem' })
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

  const filteredPoems = classicalPoems.filter((p) => {
    const typeOk =
      typeFilter === 'الكل' || matchesClassicalPoetryFilter(p.poetry_type, typeFilter);
    const poetName = resolvePoemPoetName(p) ?? '';
    const textOk =
      !q ||
      p.title.toLowerCase().includes(q) ||
      (p.body_text ?? '').toLowerCase().includes(q) ||
      poetName.toLowerCase().includes(q);
    return typeOk && textOk;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <EditorialPageHeader
        kicker="ديوان المساحة"
        title="الشعر الفصيح والقصائد"
        description="مساحة أدبية مستقلة تحتفي بالقصيدة العربية الفصيحة، العمودية وشعر التفعيلة (الحر) وقصيدة النثر، بتنسيق يليق بإيقاع البيت والسطر."
        actions={
          <>
            {showButton('submit_poem') && (
              <Link
                to="/submit-poem?track=classical"
                className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-accent text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
              >
                <PenLine className="w-4 h-4" />
                <span>قدّم قصيدة للمراجعة</span>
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

      {/* Search & Poetry Type Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن قصيدة أو شاعر..."
            className="w-full min-h-[44px] pr-10 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                typeFilter === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* Poems List */}
      {loading && filteredPoems.length === 0 ? (
        <div
          className="ios-card p-6 sm:p-8 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ تحميل القصائد الفصيحة...</span>
        </div>
      ) : !loading && filteredPoems.length === 0 ? (
        <EmptyState
          icon={<Feather className="w-7 h-7" />}
          title="لا توجد قصائد حالياً"
          description={q ? 'لم تُعثر على قصائد مطابقة لبحثك.' : 'ستظهر القصائد الفصيحة المنشورة هنا فور إضافتها من لوحة التحرير.'}
        />
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)] bg-surface">
          {filteredPoems.map((poem) => {
            const previewLines = parsePoemLines(poem.body_text || poem.excerpt || '')
              .filter((l) => l.type !== 'blank')
              .slice(0, 2)
              .map((l) => (l.type === 'hemistich' ? `${l.sadr}   ···   ${l.ajuz}` : l.text));
            const poetName = resolvePoemPoetName(poem);
            const formLabel = poem.poetry_type
              ? normalizeClassicalPoetryForm(poem.poetry_type)
              : 'قصيدة';
            return (
              <Link
                key={poem.id}
                to={`/article/${poem.slug}`}
                className="block py-5 px-3 sm:px-5 hover:bg-surface-subtle transition-colors group space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5">
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                      {poem.title}
                    </h2>
                    <p className="text-xs text-ink-muted">
                      {[poetName, formLabel].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-accent shrink-0">
                    <span>قراءة القصيدة</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </span>
                </div>
                {previewLines.length > 0 && (
                  <div className="poem-verse text-base sm:text-lg text-ink-secondary space-y-1 pr-3 border-r-2 border-[var(--border-hairline)] group-hover:border-accent/60 transition-colors">
                    {previewLines.map((line, i) => (
                      <p key={i} className="m-0 whitespace-pre-wrap leading-[2]">
                        {line}
                      </p>
                    ))}
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}

      {/* Poets Directory */}
      {poets.length > 0 && (
        <section className="pt-8 hairline-t space-y-6">
          <h2 className="text-2xl font-bold text-ink">شعراء المساحة</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {poets.map((poet) => {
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
