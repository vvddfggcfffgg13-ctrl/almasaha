import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Feather, PenLine, ScrollText, Search } from 'lucide-react';
import { fetchArticles, fetchAuthors } from '../services/contentService';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import {
  CLASSICAL_POETRY_TYPES,
  isIraqiPopularPoem,
  matchesClassicalPoetryFilter,
  normalizeClassicalPoetryForm,
  parsePoemLines,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import { PoemCover } from '../components/articles/PoemCover';
import type { Article, Author } from '../types/database';

export function PoetryPage() {
  const [allPoems, setAllPoems] = useState<Article[]>([]);
  const [poets, setPoets] = useState<Author[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);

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
    Promise.allSettled([fetchArticles({ kind: 'poem' }), fetchAuthors({ poetsOnly: true })])
      .then(([pRes, ptsRes]) => {
        if (pRes.status === 'fulfilled') setAllPoems(pRes.value);
        if (ptsRes.status === 'fulfilled') setPoets(ptsRes.value);
      })
      .finally(() => setLoading(false));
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
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
        <div className="max-w-3xl space-y-2">
          <p className="text-xs text-accent font-semibold">ديوان المساحة</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink">الشعر الفصيح والقصائد</h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            مساحة أدبية مستقلة تحتفي بالقصيدة العربية الفصيحة، العمودية وشعر التفعيلة (الحر) وقصيدة النثر، بتنسيق يليق بإيقاع البيت والسطر.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/submit-poem?track=classical"
            className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-accent text-white text-xs sm:text-sm font-semibold"
          >
            <PenLine className="w-4 h-4" />
            <span>قدّم قصيدة للمراجعة</span>
          </Link>
          <Link
            to="/iraqi-poetry"
            className="ios-tap inline-flex items-center gap-2 h-10 px-4 rounded-full bg-amber-500/12 border border-amber-700/25 text-xs sm:text-sm font-semibold text-amber-900 dark:text-amber-200 hover:border-amber-700/50 transition-colors"
          >
            <ScrollText className="w-4 h-4" />
            <span>الشعر الشعبي العراقي</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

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
      {loading ? (
        <div className="grid md:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div key={n} className="ios-card h-56 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : filteredPoems.length === 0 ? (
        <EmptyState
          icon={<Feather className="w-7 h-7" />}
          title="لا توجد قصائد حالياً"
          description={q ? 'لم تُعثر على قصائد مطابقة لبحثك.' : 'ستظهر القصائد الفصيحة المنشورة هنا فور إضافتها من لوحة التحرير.'}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filteredPoems.map((poem) => {
            const previewLines = parsePoemLines(poem.body_text || poem.excerpt || '')
              .filter((l) => l.type !== 'blank')
              .slice(0, 4)
              .map((l) => (l.type === 'hemistich' ? `${l.sadr}  …  ${l.ajuz}` : l.text));
            const poetName = resolvePoemPoetName(poem);
            return (
              <Link
                key={poem.id}
                to={`/article/${poem.slug}`}
                className="ios-tap ios-card-lg group overflow-hidden flex flex-col"
              >
                <PoemCover
                  title={poem.title}
                  poetName={poetName}
                  excerpt={poem.excerpt}
                  coverUrl={poem.cover_image_url}
                  poetryType={poem.poetry_type}
                  categorySlug={poem.category?.slug}
                  isIraqi={false}
                  variant="card"
                  showExcerpt={false}
                />
                <div className="p-6 sm:p-7 space-y-3 flex-1 flex flex-col">
                  <div className="poem-verse text-lg sm:text-xl text-ink-secondary space-y-1.5 flex-1">
                    {previewLines.map((line, i) => (
                      <p key={i} className="m-0 whitespace-pre-wrap leading-[2]">
                        {line}
                      </p>
                    ))}
                  </div>
                  <div className="pt-2.5 hairline-t flex items-center justify-between text-xs text-ink-muted">
                    <span className="font-medium text-accent">
                      {poem.poetry_type ? normalizeClassicalPoetryForm(poem.poetry_type) : 'قصيدة'}
                    </span>
                    <span className="inline-flex items-center gap-1 text-accent font-medium">
                      <span>قراءة القصيدة</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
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
                <Link
                  key={poet.id}
                  to={`/author/${poet.slug}`}
                  className="ios-tap ios-card group flex items-start gap-4 p-5"
                >
                  <div className="w-14 h-14 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-xl text-ink shrink-0 overflow-hidden">
                    {poet.avatar_url ? (
                      <img src={poet.avatar_url} alt={poet.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      poet.display_name.slice(0, 1)
                    )}
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
                      {poet.display_name}
                    </h3>
                    {poet.title && <p className="text-xs text-accent">{poet.title}</p>}
                    {poetTypes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {poetTypes.slice(0, 3).map((tp) => (
                          <span
                            key={tp}
                            className="px-2 py-0.5 rounded-full bg-surface-subtle text-ink-secondary text-[10px] font-medium"
                          >
                            {tp}
                          </span>
                        ))}
                      </div>
                    )}
                    {poet.bio && (
                      <p className="text-sm text-ink-secondary leading-relaxed pt-1 line-clamp-2">{poet.bio}</p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
