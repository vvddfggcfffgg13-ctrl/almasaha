import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';
import { fetchArticles, fetchAuthors } from '../services/contentService';
import { updateDocumentSeo } from '../lib/utils';
import type { Article, Author } from '../types/database';

export function PoetryPage() {
  const [poems, setPoems] = useState<Article[]>([]);
  const [poets, setPoets] = useState<Author[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateDocumentSeo('الشعر والقصائد | المساحة', 'ديوان المساحة للشعراء والقصائد المعاصرة والكلاسيكية.');
    Promise.all([fetchArticles({ kind: 'poem' }), fetchAuthors({ poetsOnly: true })])
      .then(([p, pts]) => {
        setPoems(p);
        setPoets(pts);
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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-14 animate-soft-enter">
      <header className="max-w-3xl space-y-4">
        <p className="text-xs text-accent font-medium">ديوان المساحة</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">الشعر والقصائد</h1>
        <p className="text-base text-ink-secondary leading-relaxed">
          مساحة أدبية مستقلة تحتفي بالقصيدة العربية، عمودية وتفعيلة وقصيدة نثر، وتقدّم الشعراء بتنسيق يليق بإيقاع البيت والسطر.
        </p>
      </header>

      {/* Search & Poetry Type Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 hairline-b">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث عن قصيدة أو شاعر..."
            className="w-full min-h-[42px] pr-10 pl-4 rounded-lg bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          />
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-subtle overflow-x-auto no-scrollbar">
          {types.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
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
        <p className="text-sm text-ink-muted">جارٍ تحميل القصائد...</p>
      ) : filteredPoems.length === 0 ? (
        <p className="text-sm text-ink-muted py-8">لم تُعثر على قصائد مطابقة لبحثك.</p>
      ) : (
        <div className="grid md:grid-cols-2 gap-10">
          {filteredPoems.map((poem) => (
            <Link
              key={poem.id}
              to={`/article/${poem.slug}`}
              className="group p-8 rounded-xl bg-surface hairline hover:border-[var(--border-strong)] transition-colors space-y-5"
            >
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span className="text-accent">{poem.poetry_type || 'قصيدة'}</span>
                <span aria-hidden="true">·</span>
                <span>{poem.author?.display_name}</span>
              </div>
              <h2 className="font-display text-3xl font-bold text-ink group-hover:text-accent transition-colors">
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
        <section className="pt-12 hairline-t space-y-8">
          <h2 className="font-display text-3xl font-bold text-ink">شعراء المساحة</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
            {poets.map((poet) => (
              <Link
                key={poet.id}
                to={`/author/${poet.slug}`}
                className="group flex items-start gap-4 p-5 rounded-xl bg-surface-subtle/60 hover:bg-surface-subtle transition-colors"
              >
                <div className="w-14 h-14 rounded-full bg-surface hairline flex items-center justify-center font-display text-2xl text-ink shrink-0 overflow-hidden">
                  {poet.avatar_url ? (
                    <img src={poet.avatar_url} alt={poet.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    poet.display_name.slice(0, 1)
                  )}
                </div>
                <div className="space-y-1">
                  <h3 className="font-semibold text-base text-ink group-hover:text-accent transition-colors">
                    {poet.display_name}
                  </h3>
                  <p className="text-xs text-ink-muted">{poet.title}</p>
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
