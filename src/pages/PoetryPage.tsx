import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Feather, Search } from 'lucide-react';
import { fetchArticles, fetchAuthors } from '../services/contentService';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';
import type { Article, Author } from '../types/database';

export function PoetryPage() {
  const [poems, setPoems] = useState<Article[]>([]);
  const [poets, setPoets] = useState<Author[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyPageSeo({
      title: 'الشعر والقصائد | المساحة',
      description: 'ديوان المساحة للشعراء والقصائد العمودية والتفعيلة وقصيدة النثر.',
      path: '/poetry',
      jsonLd: buildCollectionSchema('الشعر والقصائد', 'ديوان المساحة للشعراء والقصائد المعاصرة والكلاسيكية.', '/poetry'),
    });
    Promise.allSettled([fetchArticles({ kind: 'poem' }), fetchAuthors({ poetsOnly: true })])
      .then(([pRes, ptsRes]) => {
        if (pRes.status === 'fulfilled') setPoems(pRes.value);
        if (ptsRes.status === 'fulfilled') setPoets(ptsRes.value);
      })
      .finally(() => setLoading(false));
  }, []);

  const types = ['الكل', 'قصيدة نثر', 'تفعيلة', 'عمودي'];
  const q = query.trim().toLowerCase();

  const filteredPoems = poems.filter((p) => {
    const typeOk = typeFilter === 'الكل' || p.poetry_type === typeFilter;
    const textOk =
      !q ||
      p.title.toLowerCase().includes(q) ||
      (p.body_text ?? '').toLowerCase().includes(q) ||
      (p.author?.display_name ?? '').toLowerCase().includes(q);
    return typeOk && textOk;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <header className="max-w-3xl space-y-2">
        <p className="text-xs text-accent font-semibold">ديوان المساحة</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">الشعر والقصائد</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          مساحة أدبية مستقلة تحتفي بالقصيدة العربية، عمودية وتفعيلة وقصيدة نثر، بتنسيق يليق بإيقاع البيت والسطر.
        </p>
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
          description={q ? 'لم تُعثر على قصائد مطابقة لبحثك.' : 'ستظهر القصائد المنشورة هنا فور إضافتها من لوحة التحرير.'}
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filteredPoems.map((poem) => (
            <Link
              key={poem.id}
              to={`/article/${poem.slug}`}
              className="ios-tap ios-card-lg group p-7 sm:p-8 space-y-4"
            >
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="text-accent font-medium">{poem.poetry_type || 'قصيدة'}</span>
                <span aria-hidden="true">·</span>
                <span>{poem.author?.display_name || 'شاعر المساحة'}</span>
              </div>
              <h2 className="text-2xl font-bold text-ink group-hover:text-accent transition-colors">
                {poem.title}
              </h2>
              <div className="poem-verse text-xl text-ink-secondary line-clamp-5">
                {poem.body_text || poem.excerpt}
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Poets Directory */}
      {poets.length > 0 && (
        <section className="pt-8 hairline-t space-y-6">
          <h2 className="text-2xl font-bold text-ink">شعراء المساحة</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {poets.map((poet) => (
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
                  <p className="text-xs text-accent">{poet.title}</p>
                  <p className="text-sm text-ink-secondary leading-relaxed pt-1 line-clamp-2">{poet.bio}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
