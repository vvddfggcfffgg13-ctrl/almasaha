import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAuthors } from '../services/contentService';
import { formatNumber, updateDocumentSeo } from '../lib/utils';
import type { Author } from '../types/database';

export function AuthorsPage() {
  const [authors, setAuthors] = useState<Author[]>([]);
  const [filter, setFilter] = useState<'all' | 'board' | 'poets'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateDocumentSeo('كتّاب المساحة | المساحة', 'الأقلام والباحثون والشعراء الذين يشكّلون هوية مجلة المساحة.');
    fetchAuthors().then(setAuthors).finally(() => setLoading(false));
  }, []);

  const filtered = authors.filter((a) => {
    if (filter === 'board') return a.is_editorial_board;
    if (filter === 'poets') return a.is_poet;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 animate-soft-enter">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pb-8 hairline-b">
        <div className="space-y-3 max-w-2xl">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">كتّاب المساحة</h1>
          <p className="text-base text-ink-secondary leading-relaxed">
            أصوات عراقية وعربية تكتب في الأدب والفكر والفنون والسينما والعلوم والشؤون العامة.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-surface-subtle">
          {([
            { id: 'all', label: 'الجميع' },
            { id: 'board', label: 'هيئة التحرير' },
            { id: 'poets', label: 'الشعراء' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                filter === t.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <p className="text-sm text-ink-muted">جارٍ تحميل قائمة الكتّاب...</p>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-8">
          {filtered.map((author) => (
            <Link
              key={author.id}
              to={`/author/${author.slug}`}
              className="group p-6 rounded-xl bg-surface hairline hover:border-[var(--border-strong)] transition-colors space-y-4"
            >
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-2xl text-ink shrink-0 overflow-hidden">
                  {author.avatar_url ? (
                    <img src={author.avatar_url} alt={author.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    author.display_name.slice(0, 1)
                  )}
                </div>
                <div>
                  <h2 className="font-semibold text-lg text-ink group-hover:text-accent transition-colors">
                    {author.display_name}
                  </h2>
                  <p className="text-xs text-accent">{author.title}</p>
                </div>
              </div>
              <p className="text-sm text-ink-secondary leading-relaxed">{author.bio}</p>
              <p className="text-xs text-ink-muted pt-3 hairline-t tabular-nums">
                {formatNumber(author.followers_count ?? 0)} متابع · {author.articles_count ?? 0} مادة
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
