import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import { fetchAuthors, peekAuthors } from '../services/contentService';
import { formatNumber } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialAuthorCard, EditorialPageHeader } from '../components/editorial/EditorialCard';
import { buildBadgeLookup } from '../lib/verification';
import { fetchVerificationBadges, type VerificationBadgeType } from '../services/platformService';
import type { Author } from '../types/database';

export function AuthorsPage() {
  const cachedAuthors = peekAuthors();
  const [authors, setAuthors] = useState<Author[]>(() => cachedAuthors ?? []);
  const [filter, setFilter] = useState<'all' | 'board' | 'poets'>('all');
  const [loading, setLoading] = useState<boolean>(() => cachedAuthors === undefined);
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});

  useEffect(() => {
    applyPageSeo({
      title: 'كتّاب المساحة | المساحة',
      description: 'الأقلام والباحثون والشعراء الذين يشكّلون هوية مجلة المساحة.',
      path: '/authors',
      jsonLd: buildCollectionSchema('كتّاب المساحة', 'الأقلام والباحثون والشعراء في مجلة المساحة.', '/authors'),
    });
    fetchAuthors()
      .then(setAuthors)
      .catch(() => {
        // Preserve already-rendered cached list if refresh fails transiently
      })
      .finally(() => setLoading(false));
    fetchVerificationBadges('author')
      .then((res) => setBadgeMap(buildBadgeLookup(res.items)))
      .catch(() => {});
  }, []);

  const filtered = authors.filter((a) => {
    if (filter === 'board') return a.is_editorial_board;
    if (filter === 'poets') return a.is_poet;
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="أصوات المجلة"
        title="كتّاب المساحة"
        description="أصوات عراقية وعربية تكتب في الأدب والفكر والفنون والسينما والعلوم والشؤون العامة."
        actions={
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
            {([
              { id: 'all', label: 'الجميع' },
              { id: 'board', label: 'هيئة التحرير' },
              { id: 'poets', label: 'الشعراء' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer transition-colors whitespace-nowrap ${
                  filter === t.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      />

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
            <EditorialAuthorCard
              key={author.id}
              author={author}
              badgeType={badgeMap[`author:${author.id}`] ?? null}
              footerLine={`${formatNumber(author.followers_count ?? 0)} متابع · ${author.articles_count ?? 0} مادة`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
