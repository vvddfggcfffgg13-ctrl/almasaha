import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import {
  fetchCategories,
  peekCategories,
  peekSearchAll,
  searchAll,
  type SearchResults,
} from '../services/contentService';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import type { Category } from '../types/database';

import {
  isIraqiPopularPoem,
  normalizeClassicalPoetryForm,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { PoemCover } from '../components/articles/PoemCover';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EditorialAuthorCard, EditorialPageHeader } from '../components/editorial/EditorialCard';

const SUGGESTIONS = ['بغداد', 'الشعر', 'الشعر الشعبي العراقي', 'الأبوذية', 'الدارمي', 'الزهيري', 'الفلسفة'];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = params.get('q') ?? '';
  const activeParamQ = params.get('q') ?? '';
  const initialCached = peekSearchAll(activeParamQ, undefined);

  const [query, setQuery] = useState(initialQ);
  const [typeFilter, setTypeFilter] = useState<'all' | 'articles' | 'poems' | 'authors' | 'podcasts' | 'videos'>('all');
  const [catSlug, setCatSlug] = useState('');
  const [categories, setCategories] = useState<Category[]>(() => peekCategories() ?? []);
  const [results, setResults] = useState<SearchResults>(
    () =>
      initialCached ?? {
        articles: [],
        poems: [],
        authors: [],
        categories: [],
        episodes: [],
        videos: [],
      }
  );
  const [loading, setLoading] = useState<boolean>(() => !initialCached);
  const [hasSearched, setHasSearched] = useState<boolean>(() => Boolean(initialCached));

  useEffect(() => {
    applyPageSeo({
      title: 'البحث في المساحة | المساحة',
      description: 'ابحث في المقالات والقصائد والشعراء والكتّاب والبودكاست والمرئيات.',
      path: '/search',
      robots: 'noindex, follow',
    });
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const cached = peekSearchAll(activeParamQ, catSlug || undefined);
    if (cached) {
      setResults(cached);
      setHasSearched(true);
      setLoading(false);
    } else {
      setLoading(true);
    }
    searchAll(activeParamQ, catSlug || undefined)
      .then((res) => {
        if (active) {
          setResults(res);
          setHasSearched(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeParamQ, catSlug]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setParams(query.trim() ? { q: query.trim() } : {});
  };

  const totalCount =
    results.articles.length +
    results.poems.length +
    results.authors.length +
    results.episodes.length +
    results.videos.length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <div className="space-y-5">
        <EditorialPageHeader
          kicker="الأرشيف"
          title="البحث الشامل"
          description="ابحث في المقالات والقصائد والشعراء والكتّاب وحلقات البودكاست والمرئيات."
        />
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-4 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث عن مقال، قصيدة، كاتب، بودكاست، أو موضوع..."
              className="w-full min-h-[48px] pr-11 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <select
            value={catSlug}
            onChange={(e) => setCatSlug(e.target.value)}
            aria-label="تصفية حسب القسم"
            className="min-h-[48px] px-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          >
            <option value="">جميع الأقسام</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name_ar}</option>
            ))}
          </select>
          <button
            type="submit"
            className="ios-tap min-h-[48px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer"
          >
            بحث
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>اقتراحات:</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuery(s);
                setParams({ q: s });
              }}
              className="px-3 py-1 rounded-full bg-surface-subtle text-ink-secondary hover:text-accent cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
        {([
          { id: 'all', label: hasSearched ? `الكل (${totalCount})` : 'الكل' },
          { id: 'articles', label: hasSearched ? `مقالات (${results.articles.length})` : 'مقالات' },
          { id: 'poems', label: hasSearched ? `قصائد (${results.poems.length})` : 'قصائد' },
          { id: 'authors', label: hasSearched ? `كتّاب (${results.authors.length})` : 'كتّاب' },
          { id: 'podcasts', label: hasSearched ? `بودكاست (${results.episodes.length})` : 'بودكاست' },
          { id: 'videos', label: hasSearched ? `مرئيات (${results.videos.length})` : 'مرئيات' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer transition-colors ${
              typeFilter === tab.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading || !hasSearched ? (
        <div className="space-y-4 py-2" aria-busy="true" aria-label="جارٍ تحميل نتائج البحث">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="py-4 flex items-center gap-4 border-b border-[var(--border-hairline)] animate-pulse">
              <div className="w-24 sm:w-32 aspect-[4/3] rounded-xl bg-surface-subtle shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/3 rounded bg-surface-subtle" />
                <div className="h-5 w-3/4 rounded bg-surface-subtle" />
                <div className="h-3.5 w-full rounded bg-surface-subtle" />
              </div>
            </div>
          ))}
        </div>
      ) : totalCount === 0 ? (
        <div className="ios-card-lg p-12 text-center space-y-2">
          <p className="text-xl font-bold text-ink">لا توجد نتائج مطابقة</p>
          <p className="text-sm text-ink-muted">جرّب كلمات مفتاحية أقصر أو اختر قسماً آخر.</p>
        </div>
      ) : (
        <div className="space-y-10">
          {(typeFilter === 'all' || typeFilter === 'articles') && results.articles.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">المقالات</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.articles.map((art) => (
                  <Link key={art.id} to={`/article/${art.slug}`} className="py-4 group flex items-center gap-4">
                    <div className="w-24 sm:w-32 shrink-0">
                      <EditorialImage
                        src={art.cover_image_url}
                        alt={art.title}
                        aspectClass="aspect-[4/3]"
                        className="rounded-xl"
                        categorySlug={art.category?.slug}
                        categoryName={art.category?.name_ar}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-ink-muted">
                        {art.category?.name_ar} · {art.author?.display_name} · {formatArabicDate(art.published_at)}
                      </p>
                      <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{art.title}</h3>
                      <p className="text-sm text-ink-secondary line-clamp-2">{art.excerpt}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(typeFilter === 'all' || typeFilter === 'poems') && results.poems.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">القصائد</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.poems.map((p) => {
                  const iraqi = isIraqiPopularPoem(p);
                  const poetName = resolvePoemPoetName(p);
                  return (
                    <Link key={p.id} to={`/article/${p.slug}`} className="py-4 group flex items-center gap-4">
                      <div className="w-24 sm:w-32 shrink-0">
                        <PoemCover
                          title={p.title}
                          poetName={poetName}
                          coverUrl={p.cover_image_url}
                          poetryType={p.poetry_type}
                          categorySlug={p.category?.slug}
                          isIraqi={iraqi}
                          variant="compact"
                          aspectClass="aspect-[4/3]"
                          showExcerpt={false}
                          showTextOnPhoto={false}
                          className="rounded-xl"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs text-ink-muted">
                          <span className={iraqi ? 'text-amber-800 dark:text-amber-300 font-semibold' : ''}>
                            {p.poetry_type
                              ? iraqi
                                ? p.poetry_type
                                : normalizeClassicalPoetryForm(p.poetry_type)
                              : iraqi
                              ? 'شعر شعبي عراقي'
                              : 'قصيدة'}
                          </span>
                          {iraqi ? ' · شعر شعبي عراقي' : ''}
                          {poetName ? ` · ${poetName}` : ''}
                        </p>
                        <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{p.title}</h3>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {(typeFilter === 'all' || typeFilter === 'authors') && results.authors.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">الكتّاب والشعراء</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {results.authors.map((a) => (
                  <EditorialAuthorCard key={a.id} author={a} />
                ))}
              </div>
            </section>
          )}

          {(typeFilter === 'all' || typeFilter === 'podcasts') && results.episodes.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">حلقات البودكاست</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.episodes.map((ep) => (
                  <Link
                    key={ep.id}
                    to={`/podcast/${ep.slug}`}
                    className="py-4 group flex items-center gap-4"
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-surface-subtle hairline overflow-hidden shrink-0">
                      {ep.cover_image_url || ep.show?.cover_image_url ? (
                        <img
                          src={ep.cover_image_url || ep.show?.cover_image_url || ''}
                          alt={ep.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs font-semibold text-ink-muted">
                          بودكاست
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-ink-muted">
                        {ep.show?.title} · <span className="font-mono tabular-nums">{formatDuration(ep.duration_seconds)}</span>
                      </p>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors">
                        {ep.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(typeFilter === 'all' || typeFilter === 'videos') && results.videos.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">المرئيات</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.videos.map((v) => (
                  <Link key={v.id} to={`/video/${v.slug}`} className="py-4 group flex items-center gap-4">
                    <div className="w-24 sm:w-32 shrink-0">
                      <EditorialImage
                        src={v.cover_image_url}
                        alt={v.title}
                        aspectClass="aspect-video"
                        className="rounded-xl"
                        categorySlug={v.category?.slug}
                        categoryName={v.category?.name_ar}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-ink-muted">
                        {v.category?.name_ar} · <span className="tabular-nums">{formatDuration(v.duration_seconds)}</span>
                      </p>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors">
                        {v.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
