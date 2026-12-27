import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  fetchFollowedAuthors,
  fetchFollowingFeed,
  fetchUserBookmarks,
  toggleBookmark,
} from '../services/interactionService';
import { formatArabicDate, kindLabel } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import type { Article, Author } from '../types/database';

export function LibraryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<'articles' | 'poems' | 'following'>('articles');
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; note: string; article: Article }>>([]);
  const [followedAuthors, setFollowedAuthors] = useState<Author[]>([]);
  const [followingFeed, setFollowingFeed] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!user || !isSupabaseConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bms, authors, feed] = await Promise.all([
        fetchUserBookmarks(user.id),
        fetchFollowedAuthors(user.id),
        fetchFollowingFeed(user.id),
      ]);
      setBookmarks(bms.filter((b) => Boolean(b.article)));
      setFollowedAuthors(authors);
      setFollowingFeed(feed);
    } catch {
      toast('تعذّر تحميل مكتبتك الخاصة.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    applyPageSeo({
      title: 'مكتبتي | المساحة',
      path: '/library',
      noindex: true,
    });
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleRemove = async (articleId: string) => {
    if (!user) return;
    try {
      await toggleBookmark(articleId, user.id, true);
      setBookmarks((prev) => prev.filter((b) => b.article.id !== articleId));
      toast('أُزيلت المادة من مكتبتك.', 'success');
    } catch {
      toast('تعذّر إزالة المادة.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="ios-card-lg p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold text-ink">مكتبتي الشخصية</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            سجّل دخولك للاطلاع على المقالات والقصائد المحفوظة والكتّاب الذين تتابعهم. المكتبة خاصة بك تماماً.
          </p>
          <Link to="/auth" className="ios-tap inline-flex items-center min-h-[44px] px-7 rounded-full bg-accent text-white text-sm font-semibold">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    );
  }

  const savedArticles = bookmarks.filter((b) => b.article.kind !== 'poem');
  const savedPoems = bookmarks.filter((b) => b.article.kind === 'poem');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <header className="space-y-1.5">
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">مكتبتي</h1>
        <p className="text-sm text-ink-muted">
          موادك المحفوظة وقائمة القراءة وأحدث ما ينشره الكتّاب الذين تتابعهم — خاصة بحسابك فقط.
        </p>
      </header>

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
        <button type="button" onClick={() => setTab('articles')} className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${tab === 'articles' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          المقالات ({savedArticles.length})
        </button>
        <button type="button" onClick={() => setTab('poems')} className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${tab === 'poems' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          القصائد ({savedPoems.length})
        </button>
        <button type="button" onClick={() => setTab('following')} className={`px-4 py-1.5 text-xs font-medium rounded-full cursor-pointer ${tab === 'following' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          من أتابع ({followedAuthors.length})
        </button>
      </div>

      {loading ? (
        <p className="text-sm text-ink-muted">جارٍ تحميل المكتبة...</p>
      ) : tab === 'articles' || tab === 'poems' ? (
        (() => {
          const list = tab === 'articles' ? savedArticles : savedPoems;
          if (list.length === 0) {
            return <p className="text-sm text-ink-muted py-8">لم تحفظ أي مواد في هذا القسم بعد.</p>;
          }
          return (
            <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
              {list.map((b) => (
                <div key={b.id} className="p-5 flex items-start justify-between gap-4">
                  <Link to={`/article/${b.article.slug}`} className="group space-y-1 flex-1 min-w-0">
                    <p className="text-xs text-ink-muted">
                      {kindLabel(b.article.kind)} · {b.article.author?.display_name || 'هيئة التحرير'} · {formatArabicDate(b.article.published_at)}
                    </p>
                    <h2 className="text-lg font-bold text-ink group-hover:text-accent">{b.article.title}</h2>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemove(b.article.id)}
                    aria-label="إزالة من المكتبة"
                    className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          );
        })()
      ) : (
        <div className="space-y-10">
          {followedAuthors.length === 0 ? (
            <p className="text-sm text-ink-muted">لا تتابع أي كاتب حالياً.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                {followedAuthors.map((a) => (
                  <Link key={a.id} to={`/author/${a.slug}`} className="px-4 py-2 rounded-lg bg-surface hairline text-sm text-ink hover:border-[var(--border-strong)]">
                    {a.display_name}
                  </Link>
                ))}
              </div>
              <div className="space-y-4">
                <h2 className="font-display text-2xl font-bold text-ink">أحدث مواد الكتّاب الذين تتابعهم</h2>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {followingFeed.map((art) => (
                    <Link key={art.id} to={`/article/${art.slug}`} className="block py-4 group space-y-1">
                      <p className="text-xs text-ink-muted">{art.author?.display_name} · {formatArabicDate(art.published_at)}</p>
                      <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{art.title}</h3>
                    </Link>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
