import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight, Loader2, ScrollText, Search } from 'lucide-react';
import { fetchArticles, peekArticles } from '../services/contentService';
import { fetchPublicPoets } from '../services/poetsService';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { isPopularPoem, parsePoemLines, resolvePoemPoetName } from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import type { Article } from '../types/database';
import type { PoetRecord } from '../lib/poetsConfig';

function getExcerptLines(body: string, maxLines = 4): string[] {
  return parsePoemLines(body)
    .filter((l) => l.type !== 'blank')
    .slice(0, maxLines)
    .map((l) => (l.type === 'hemistich' ? `${l.sadr}  …  ${l.ajuz}` : l.text));
}

export function IraqiPoetryPage() {
  const cachedPoems = peekArticles({ kind: 'poem' });
  const seededPoems =
    cachedPoems ??
    (peekArticles({ sortBy: 'latest', limit: 24, offset: 0, includeBody: false })?.filter(
      (a) => a.kind === 'poem'
    ) ?? []);

  const [allPoems, setAllPoems] = useState<Article[]>(() => seededPoems);
  const [encyclopediaPoets, setEncyclopediaPoets] = useState<PoetRecord[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState<boolean>(() => cachedPoems === undefined);
  const trackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    applyPageSeo({
      title: 'الشعر الشعبي العراقي والعربي | المساحة',
      description: 'مختارات من القصائد الشعبية العراقية والعربية بنصوصها الأصلية.',
      path: '/iraqi-poetry',
      jsonLd: buildCollectionSchema(
        'الشعر الشعبي العراقي والعربي',
        'مختارات من القصائد الشعبية العراقية والعربية بنصوصها الأصلية.',
        '/iraqi-poetry'
      ),
    });

    fetchArticles({ kind: 'poem', excludeUserSubmitted: true })
      .then((data) => setAllPoems(data))
      .catch(() => {})
      .finally(() => setLoading(false));

    fetchPublicPoets()
      .then((res) => setEncyclopediaPoets(res.poets || []))
      .catch(() => {});
  }, []);

  const poetById = useMemo(() => {
    const map = new Map<string, PoetRecord>();
    for (const p of encyclopediaPoets) map.set(p.id, p);
    return map;
  }, [encyclopediaPoets]);

  const popularPoems = useMemo(
    () => allPoems.filter((p) => isPopularPoem(p)),
    [allPoems]
  );

  const poetLinkForPoem = (poem: Article): { href: string; name: string } | null => {
    const displayName = resolvePoemPoetName(poem)?.trim() || '';
    if (poem.poet_id) {
      const ep = poetById.get(poem.poet_id);
      if (ep?.slug) {
        return { href: `/poet/${ep.slug}`, name: displayName || ep.full_name };
      }
    }
    if (poem.author?.slug) {
      return { href: `/author/${poem.author.slug}`, name: displayName || poem.author.display_name };
    }
    return displayName ? { href: '', name: displayName } : null;
  };

  const q = query.trim().toLowerCase();

  const filteredPoems = useMemo(() => {
    const list = popularPoems.filter((p) => {
      if (!q) return true;
      const poetName = resolvePoemPoetName(p)?.trim() ?? '';
      return (
        p.title.toLowerCase().includes(q) ||
        poetName.toLowerCase().includes(q) ||
        (p.body_text ?? '').toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      const da = new Date(a.published_at || a.created_at || 0).getTime();
      const db = new Date(b.published_at || b.created_at || 0).getTime();
      return db - da;
    });
  }, [popularPoems, q]);

  const scrollTrack = (direction: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(320, el.clientWidth * 0.78);
    // In RTL containers, scrolling left/right uses negative/positive offset depending on direction
    el.scrollBy({
      left: direction === 'next' ? -step : step,
      behavior: 'smooth',
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 animate-soft-enter">
      {/* Minimal Header */}
      <header className="pb-6 editorial-rule-subtle flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl sm:text-4xl font-bold text-ink leading-[1.25]">
            الشعر الشعبي العراقي والعربي
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            قصائد شعبية بنصوصها الأصلية واللهجات العراقية والعربية دون تعديل.
          </p>
        </div>

        {/* Simple Search Box for Poems & Poets */}
        <div className="relative w-full md:w-80 shrink-0">
          <Search className="w-4 h-4 text-ink-muted absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            dir="rtl"
            lang="ar-IQ"
            spellCheck={false}
            autoCorrect="off"
            autoCapitalize="none"
            placeholder="ابحث عن قصيدة أو شاعر..."
            aria-label="ابحث عن قصيدة أو شاعر"
            className="w-full min-h-[44px] pr-11 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </div>
      </header>

      {/* Direct Poems Showcase (horizontal organized browsing) */}
      {loading && filteredPoems.length === 0 ? (
        <div
          className="ios-card p-10 flex items-center justify-center gap-2.5 text-sm text-ink-muted"
          aria-busy="true"
        >
          <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
          <span>جارٍ تحميل القصائد...</span>
        </div>
      ) : filteredPoems.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="w-7 h-7" />}
          title="لا توجد قصائد مطابقة حالياً"
          description={
            q
              ? 'جرّب البحث باسم قصيدة أو شاعر آخر.'
              : 'ستظهر القصائد الشعبية هنا فور نشرها في قاعدة البيانات.'
          }
          actionLabel="تصفّح موسوعة الشعراء"
          actionTo="/poets"
        />
      ) : (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-ink-muted tabular-nums">
              {filteredPoems.length} قصيدة
            </span>
            {filteredPoems.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollTrack('prev')}
                  aria-label="التمرير لليمين"
                  className="ios-tap w-9 h-9 rounded-full bg-surface hairline flex items-center justify-center text-ink hover:border-accent/50 hover:text-accent transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTrack('next')}
                  aria-label="التمرير لليسار"
                  className="ios-tap w-9 h-9 rounded-full bg-surface hairline flex items-center justify-center text-ink hover:border-accent/50 hover:text-accent transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <div
            ref={trackRef}
            dir="rtl"
            className="flex gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory pb-4 no-scrollbar"
          >
            {filteredPoems.map((poem) => {
              const previewLines = getExcerptLines(poem.body_text || poem.excerpt || '', 4);
              const poetMeta = poetLinkForPoem(poem);

              return (
                <article
                  key={poem.id}
                  className="snap-start shrink-0 w-[86%] sm:w-[46%] lg:w-[31%] ios-card p-5 sm:p-6 flex flex-col justify-between gap-5 hover:border-accent/40 transition-colors"
                >
                  <div className="space-y-3 min-w-0">
                    <h2 className="font-poetry text-xl sm:text-2xl font-bold text-ink leading-snug">
                      <Link
                        to={`/article/${poem.slug}`}
                        dir="rtl"
                        lang="ar-IQ"
                        className="hover:text-accent transition-colors"
                      >
                        {poem.title}
                      </Link>
                    </h2>

                    {poetMeta && (
                      <div className="text-xs sm:text-sm font-medium text-ink-secondary">
                        {poetMeta.href ? (
                          <Link
                            to={poetMeta.href}
                            className="hover:text-accent hover:underline transition-colors"
                          >
                            {poetMeta.name}
                          </Link>
                        ) : (
                          <span>{poetMeta.name}</span>
                        )}
                      </div>
                    )}

                    {previewLines.length > 0 && (
                      <Link
                        to={`/article/${poem.slug}`}
                        dir="rtl"
                        lang="ar-IQ"
                        className="block poem-verse text-sm sm:text-base text-ink-secondary leading-[2] space-y-1 pt-2 border-t border-[var(--border-hairline)]"
                      >
                        {previewLines.map((line, idx) => (
                          <p
                            key={idx}
                            className="m-0 whitespace-pre-wrap line-clamp-2"
                          >
                            {line}
                          </p>
                        ))}
                      </Link>
                    )}
                  </div>

                  <div className="pt-2">
                    <Link
                      to={`/article/${poem.slug}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                    >
                      <span>قراءة القصيدة كاملة</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
