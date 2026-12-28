import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { fetchCategories, searchAll, type SearchResults } from '../services/contentService';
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

const SUGGESTIONS = ['بغداد', 'الشعر', 'الشعر الشعبي العراقي', 'الأبوذية', 'الدارمي', 'الزهيري', 'الفلسفة'];

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const initialQ = params.get('q') ?? '';
  const [query, setQuery] = useState(initialQ);
  const [typeFilter, setTypeFilter] = useState<'all' | 'articles' | 'poems' | 'authors' | 'podcasts' | 'videos'>('all');
  const [catSlug, setCatSlug] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [results, setResults] = useState<SearchResults>({
    articles: [],
    poems: [],
    authors: [],
    categories: [],
    episodes: [],
    videos: [],
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    applyPageSeo({
      title: 'البحث في المساحة | المساحة',
      description: 'ابحث في المقالات والقصائد والشعراء والكتّاب والبودكاست والمرئيات.',
      path: '/search',
      robots: 'noindex, follow',
    });
    fetchCategories().then(setCategories);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    searchAll(params.get('q') ?? '', catSlug || undefined)
      .then((res) => {
        if (active) setResults(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [params, catSlug]);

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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      <header className="space-y-4">
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">البحث الشامل</h1>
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
      </header>

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
        {([
          { id: 'all', label: `الكل (${totalCount})` },
          { id: 'articles', label: `مقالات (${results.articles.length})` },
          { id: 'poems', label: `قصائد (${results.poems.length})` },
          { id: 'authors', label: `كتّاب (${results.authors.length})` },
          { id: 'podcasts', label: `بودكاست (${results.episodes.length})` },
          { id: 'videos', label: `مرئيات (${results.videos.length})` },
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

      {loading ? (
        <p className="text-sm text-ink-muted py-6">جارٍ البحث...</p>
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
                  <Link key={a.id} to={`/author/${a.slug}`} className="p-4 rounded-lg bg-surface hairline hover:border-[var(--border-strong)] space-y-1">
                    <h3 className="font-semibold text-base text-ink">{a.display_name}</h3>
                    <p className="text-xs text-accent">{a.title}</p>
                    <p className="text-xs text-ink-secondary line-clamp-2">{a.bio}</p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(typeFilter === 'all' || typeFilter === 'podcasts') && results.episodes.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">حلقات البودكاست</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.episodes.map((ep) => (
                  <Link key={ep.id} to="/podcasts" className="block py-4 group space-y-1">
                    <p className="text-xs text-ink-muted">
                      {ep.show?.title} · <span className="font-mono tabular-nums">{formatDuration(ep.duration_seconds)}</span>
                    </p>
                    <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{ep.title}</h3>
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
                  <Link key={v.id} to={`/video/${v.slug}`} className="block py-4 group space-y-1">
                    <p className="text-xs text-ink-muted">{v.category?.name_ar} · {formatDuration(v.duration_seconds)}</p>
                    <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{v.title}</h3>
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
