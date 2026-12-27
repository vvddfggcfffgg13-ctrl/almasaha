import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { fetchAuthors } from '../services/contentService';
import { formatNumber } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';
import type { Author } from '../types/database';

export function AuthorsPage() {
  const [authors, setAuthors] = useState<Author[]>([]);
  const [filter, setFilter] = useState<'all' | 'board' | 'poets'>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyPageSeo({
      title: 'كتّاب المساحة | المساحة',
      description: 'الأقلام والباحثون والشعراء الذين يشكّلون هوية مجلة المساحة.',
      path: '/authors',
      jsonLd: buildCollectionSchema('كتّاب المساحة', 'الأقلام والباحثون والشعراء في مجلة المساحة.', '/authors'),
    });
    fetchAuthors()
      .then(setAuthors)
      .catch(() => setAuthors([]))
      .finally(() => setLoading(false));
  }, []);

  const filtered = authors.filter((a) => {
    if (filter === 'board') return a.is_editorial_board;
    if (filter === 'poets') return a.is_poet;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-xs font-semibold text-accent">أصوات المجلة</p>
          <h1 className="text-3xl sm:text-4xl font-bold text-ink">كتّاب المساحة</h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            أصوات عراقية وعربية تكتب في الأدب والفكر والفنون والسينما والعلوم والشؤون العامة.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle self-start">
          {([
            { id: 'all', label: 'الجميع' },
            { id: 'board', label: 'هيئة التحرير' },
            { id: 'poets', label: 'الشعراء' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer transition-colors ${
                filter === t.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-44 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="w-7 h-7" />}
          title="لا يوجد كتّاب في هذا التصنيف حالياً"
          description="يمكن إضافة الكتّاب وأعضاء هيئة التحرير مباشرة من لوحة الإدارة."
        />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((author) => (
            <Link
              key={author.id}
              to={`/author/${author.slug}`}
              className="ios-tap ios-card group p-6 space-y-4 flex flex-col"
            >
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-2xl text-ink shrink-0 overflow-hidden">
                  {author.avatar_url ? (
                    <img src={author.avatar_url} alt={author.display_name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    author.display_name.slice(0, 1)
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="font-bold text-lg text-ink group-hover:text-accent transition-colors truncate">
                    {author.display_name}
                  </h2>
                  <p className="text-xs text-accent truncate">{author.title}</p>
                </div>
              </div>
              <p className="text-sm text-ink-secondary leading-relaxed line-clamp-3 flex-1">{author.bio}</p>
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
