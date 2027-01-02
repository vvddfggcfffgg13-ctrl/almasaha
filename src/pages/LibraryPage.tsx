import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { peekCached, setCached } from '../lib/dataCache';
import {
  fetchFollowedAuthors,
  fetchFollowingFeed,
  fetchUserBookmarks,
  toggleBookmark,
} from '../services/interactionService';
import { formatArabicDate, kindLabel } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { fetchMyProfileFollows } from '../services/platformService';
import { fetchPublicPoets } from '../services/poetsService';
import { fetchPublicFigures } from '../services/encyclopediaService';
import type { Article, Author } from '../types/database';
import type { PoetRecord } from '../lib/poetsConfig';
import type { FigureRecord } from '../lib/figuresConfig';

type LibraryTab = 'articles' | 'poems' | 'following';

interface LibrarySnapshot {
  bookmarks: Array<{ id: string; note: string; article: Article }>;
  followedAuthors: Author[];
  followedPoets: PoetRecord[];
  followedFigures: FigureRecord[];
  followingFeed: Article[];
}

const LIBRARY_CACHE_TTL_MS = 60_000;
const libraryCacheKey = (userId: string) => `priv:user:${userId}:library`;

export function LibraryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<LibraryTab>('articles');

  const initialCache = user?.id ? peekCached<LibrarySnapshot>(libraryCacheKey(user.id)) : undefined;
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; note: string; article: Article }>>(
    () => initialCache?.bookmarks ?? []
  );
  const [followedAuthors, setFollowedAuthors] = useState<Author[]>(
    () => initialCache?.followedAuthors ?? []
  );
  const [followedPoets, setFollowedPoets] = useState<PoetRecord[]>(
    () => initialCache?.followedPoets ?? []
  );
  const [followedFigures, setFollowedFigures] = useState<FigureRecord[]>(
    () => initialCache?.followedFigures ?? []
  );
  const [followingFeed, setFollowingFeed] = useState<Article[]>(
    () => initialCache?.followingFeed ?? []
  );
  const [loading, setLoading] = useState<boolean>(() => Boolean(user?.id) && !initialCache);
  const [hasLoaded, setHasLoaded] = useState<boolean>(() => Boolean(initialCache));

  const persistSnapshot = (userId: string, next: LibrarySnapshot) => {
    setCached(libraryCacheKey(userId), next, { maxAgeMs: LIBRARY_CACHE_TTL_MS });
  };

  const load = async (silent = false) => {
    if (!user || !isSupabaseConfigured) {
      setLoading(false);
      setHasLoaded(true);
      return;
    }
    if (!silent) {
      setLoading(true);
    }
    try {
      const [bms, authors, feed, profileFollowsRes, allPoetsRes, allFiguresRes] = await Promise.all([
        fetchUserBookmarks(user.id),
        fetchFollowedAuthors(user.id),
        fetchFollowingFeed(user.id),
        fetchMyProfileFollows().catch(() => ({ ok: false, schemaReady: false, items: [] })),
        fetchPublicPoets().catch(() => ({ poets: [] as PoetRecord[] })),
        fetchPublicFigures({ limit: 200 }).catch(() => ({ figures: [] as FigureRecord[] })),
      ]);
      const poetIds = new Set(
        (profileFollowsRes.items || [])
          .filter((i) => i.target_type === 'poet')
          .map((i) => i.target_id)
      );
      const figureIds = new Set(
        (profileFollowsRes.items || [])
          .filter((i) => i.target_type === 'figure')
          .map((i) => i.target_id)
      );
      const fPoets = (allPoetsRes.poets || []).filter((p) => poetIds.has(p.id));
      const fFigures = (allFiguresRes.figures || []).filter((f) => figureIds.has(f.id));
      const cleanBookmarks = bms.filter((b) => Boolean(b.article));
      setBookmarks(cleanBookmarks);
      setFollowedAuthors(authors);
      setFollowedPoets(fPoets);
      setFollowedFigures(fFigures);
      setFollowingFeed(feed);
      setHasLoaded(true);
      persistSnapshot(user.id, {
        bookmarks: cleanBookmarks,
        followedAuthors: authors,
        followedPoets: fPoets,
        followedFigures: fFigures,
        followingFeed: feed,
      });
    } catch {
      if (!silent) {
        toast('تعذّر تحميل مكتبتك الخاصة.', 'error');
      }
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
    if (!user?.id) {
      setBookmarks([]);
      setFollowedAuthors([]);
      setFollowingFeed([]);
      setHasLoaded(false);
      setLoading(false);
      return;
    }
    const cached = peekCached<LibrarySnapshot>(libraryCacheKey(user.id));
    if (cached) {
      setBookmarks(cached.bookmarks);
      setFollowedAuthors(cached.followedAuthors);
      setFollowingFeed(cached.followingFeed);
      setHasLoaded(true);
      setLoading(false);
      load(true);
    } else {
      setBookmarks([]);
      setFollowedAuthors([]);
      setFollowingFeed([]);
      setHasLoaded(false);
      load(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleRemoveArticle = async (articleId: string) => {
    if (!user) return;
    try {
      await toggleBookmark(articleId, user.id, true);
      const nextBookmarks = bookmarks.filter((b) => b.article.id !== articleId);
      setBookmarks(nextBookmarks);
      persistSnapshot(user.id, {
        bookmarks: nextBookmarks,
        followedAuthors,
        followedPoets,
        followedFigures,
        followingFeed,
      });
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

  const formatCount = (n: number) => (hasLoaded ? ` (${n})` : '');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="حسابي"
        title="مكتبتي"
        description="مقالاتك وقصائدك المحفوظة وقائمة القراءة وأحدث ما ينشره الكتّاب الذين تتابعهم — خاصة بحسابك فقط."
      />

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
        <button type="button" onClick={() => setTab('articles')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'articles' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          المقالات<span className="tabular-nums">{formatCount(savedArticles.length)}</span>
        </button>
        <button type="button" onClick={() => setTab('poems')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'poems' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          القصائد<span className="tabular-nums">{formatCount(savedPoems.length)}</span>
        </button>
        <button type="button" onClick={() => setTab('following')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'following' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          من أتابع<span className="tabular-nums">{formatCount(followedAuthors.length + followedPoets.length + followedFigures.length)}</span>
        </button>
      </div>

      {loading && !hasLoaded ? (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="p-5 flex items-center justify-between gap-4">
              <div className="space-y-2.5 flex-1">
                <div className="h-3 w-40 rounded-md bg-surface-subtle animate-pulse" />
                <div className="h-5 w-3/4 rounded-md bg-surface-subtle animate-pulse" />
              </div>
              <div className="w-9 h-9 rounded-full bg-surface-subtle animate-pulse shrink-0" />
            </div>
          ))}
        </div>
      ) : tab === 'articles' || tab === 'poems' ? (
        (() => {
          const list = tab === 'articles' ? savedArticles : savedPoems;
          if (hasLoaded && list.length === 0) {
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
                    onClick={() => handleRemoveArticle(b.article.id)}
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
          {followedAuthors.length === 0 && followedPoets.length === 0 && followedFigures.length === 0 ? (
            <p className="text-sm text-ink-muted">لا تتابع أي كاتب أو شاعر أو شخصية حالياً.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-3">
                {followedAuthors.map((a) => (
                  <Link
                    key={`author-${a.id}`}
                    to={`/author/${a.slug}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-surface hairline text-sm text-ink hover:border-[var(--border-strong)]"
                  >
                    <span>{a.display_name}</span>
                    <VerificationBadge
                      type={resolveVerificationBadge({
                        explicitBadge: null,
                        targetType: 'author',
                        isEditorialBoard: Boolean(a.is_editorial_board),
                        isPublishedAuthor: true,
                      })}
                      size="sm"
                    />
                  </Link>
                ))}
                {followedPoets.map((p) => (
                  <Link
                    key={`poet-${p.id}`}
                    to={`/poet/${p.slug}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-surface hairline text-sm text-ink hover:border-[var(--border-strong)]"
                  >
                    <span>{p.full_name}</span>
                    <VerificationBadge
                      type={resolveVerificationBadge({
                        explicitBadge: null,
                        targetType: 'poet',
                        poetSchoolOrCountry: `${p.poetic_school || ''} ${p.era || ''}`,
                      })}
                      size="sm"
                    />
                  </Link>
                ))}
                {followedFigures.map((f) => (
                  <Link
                    key={`figure-${f.id}`}
                    to={`/figure/${f.slug}`}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-surface hairline text-sm text-ink hover:border-[var(--border-strong)]"
                  >
                    <span>{f.full_name}</span>
                    <VerificationBadge
                      type={resolveVerificationBadge({
                        explicitBadge: null,
                        targetType: 'figure',
                      })}
                      size="sm"
                    />
                  </Link>
                ))}
              </div>
              {followingFeed.length > 0 && (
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
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
