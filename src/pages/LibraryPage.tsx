import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Headphones, Music, Play, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useToast } from '../contexts/ToastContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { peekCached, setCached } from '../lib/dataCache';
import {
  fetchFollowedAuthors,
  fetchFollowingFeed,
  fetchUserBookmarks,
  fetchUserSavedEpisodes,
  toggleBookmark,
  toggleSaveEpisode,
} from '../services/interactionService';
import {
  audioWorkAttribution,
  audioWorkToPlayerEpisode,
  audioWorkTypeLabel,
  episodeToAudioWork,
  isAudioWorkEpisode,
} from '../lib/audioWorksConfig';
import { formatArabicDate, formatDuration, kindLabel } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { Article, Author, PodcastEpisode } from '../types/database';

type LibraryTab = 'articles' | 'poems' | 'audio' | 'podcasts' | 'following';

interface LibrarySnapshot {
  bookmarks: Array<{ id: string; note: string; article: Article }>;
  savedEpisodes: Array<{ id: string; episode: PodcastEpisode }>;
  followedAuthors: Author[];
  followingFeed: Article[];
}

const LIBRARY_CACHE_TTL_MS = 60_000;
const libraryCacheKey = (userId: string) => `priv:user:${userId}:library`;

export function LibraryPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { playEpisode } = useAudioPlayer();
  const [tab, setTab] = useState<LibraryTab>('articles');

  const initialCache = user?.id ? peekCached<LibrarySnapshot>(libraryCacheKey(user.id)) : undefined;
  const [bookmarks, setBookmarks] = useState<Array<{ id: string; note: string; article: Article }>>(
    () => initialCache?.bookmarks ?? []
  );
  const [savedEpisodes, setSavedEpisodes] = useState<Array<{ id: string; episode: PodcastEpisode }>>(
    () => initialCache?.savedEpisodes ?? []
  );
  const [followedAuthors, setFollowedAuthors] = useState<Author[]>(
    () => initialCache?.followedAuthors ?? []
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
      const [bms, eps, authors, feed] = await Promise.all([
        fetchUserBookmarks(user.id),
        fetchUserSavedEpisodes(user.id).catch(() => []),
        fetchFollowedAuthors(user.id),
        fetchFollowingFeed(user.id),
      ]);
      const cleanBookmarks = bms.filter((b) => Boolean(b.article));
      setBookmarks(cleanBookmarks);
      setSavedEpisodes(eps);
      setFollowedAuthors(authors);
      setFollowingFeed(feed);
      setHasLoaded(true);
      persistSnapshot(user.id, {
        bookmarks: cleanBookmarks,
        savedEpisodes: eps,
        followedAuthors: authors,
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
      setSavedEpisodes([]);
      setFollowedAuthors([]);
      setFollowingFeed([]);
      setHasLoaded(false);
      setLoading(false);
      return;
    }
    const cached = peekCached<LibrarySnapshot>(libraryCacheKey(user.id));
    if (cached) {
      setBookmarks(cached.bookmarks);
      setSavedEpisodes(cached.savedEpisodes);
      setFollowedAuthors(cached.followedAuthors);
      setFollowingFeed(cached.followingFeed);
      setHasLoaded(true);
      setLoading(false);
      load(true);
    } else {
      setBookmarks([]);
      setSavedEpisodes([]);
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
        savedEpisodes,
        followedAuthors,
        followingFeed,
      });
      toast('أُزيلت المادة من مكتبتك.', 'success');
    } catch {
      toast('تعذّر إزالة المادة.', 'error');
    }
  };

  const handleRemoveEpisode = async (episodeId: string) => {
    if (!user) return;
    try {
      await toggleSaveEpisode(episodeId, user.id, true);
      const nextEpisodes = savedEpisodes.filter((s) => s.episode.id !== episodeId);
      setSavedEpisodes(nextEpisodes);
      persistSnapshot(user.id, {
        bookmarks,
        savedEpisodes: nextEpisodes,
        followedAuthors,
        followingFeed,
      });
      toast('أُزيل العمل الصوتي من مكتبتك.', 'success');
    } catch {
      toast('تعذّر الإزالة.', 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div className="ios-card-lg p-10 text-center space-y-4">
          <h1 className="text-2xl font-bold text-ink">مكتبتي الشخصية</h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            سجّل دخولك للاطلاع على المقالات والقصائد والصوتيات وحلقات البودكاست المحفوظة والكتّاب الذين تتابعهم. المكتبة خاصة بك تماماً.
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
  const savedAudioWorks = savedEpisodes.filter((s) => isAudioWorkEpisode(s.episode));
  const savedPodcasts = savedEpisodes.filter((s) => !isAudioWorkEpisode(s.episode));

  const formatCount = (n: number) => (hasLoaded ? ` (${n})` : '');

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="حسابي"
        title="مكتبتي"
        description="موادك وصوتياتك المحفوظة وقائمة القراءة والاستماع وأحدث ما ينشره الكتّاب الذين تتابعهم — خاصة بحسابك فقط."
      />

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
        <button type="button" onClick={() => setTab('articles')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'articles' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          المقالات{formatCount(savedArticles.length)}
        </button>
        <button type="button" onClick={() => setTab('poems')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'poems' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          القصائد{formatCount(savedPoems.length)}
        </button>
        <button type="button" onClick={() => setTab('audio')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'audio' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          الأغاني والصوتيات{formatCount(savedAudioWorks.length)}
        </button>
        <button type="button" onClick={() => setTab('podcasts')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'podcasts' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          البودكاست{formatCount(savedPodcasts.length)}
        </button>
        <button type="button" onClick={() => setTab('following')} className={`px-4 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer ${tab === 'following' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'}`}>
          من أتابع{formatCount(followedAuthors.length)}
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
      ) : tab === 'audio' ? (
        savedAudioWorks.length === 0 ? (
          <p className="text-sm text-ink-muted py-8">لم تحفظ أي أعمال صوتية أو قصائد مسموعة بعد.</p>
        ) : (
          <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {savedAudioWorks.map(({ id, episode }) => {
              const work = episodeToAudioWork(episode);
              const attr = audioWorkAttribution(work);
              return (
                <div key={id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => playEpisode(audioWorkToPlayerEpisode(work))}
                    aria-label={`تشغيل ${work.title}`}
                    className="ios-tap w-11 h-11 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-accent hover:text-white transition-colors"
                  >
                    <Play className="w-4 h-4 mr-0.5" />
                  </button>
                  <Link to={`/audio/${work.slug}`} className="group space-y-0.5 flex-1 min-w-0">
                    <p className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5">
                      <Music className="w-3.5 h-3.5 text-accent" />
                      <span>{audioWorkTypeLabel(work.work_type)}</span>
                      {attr && <span>· {attr}</span>}
                      {work.duration_seconds > 0 && (
                        <span className="font-mono tabular-nums">· {formatDuration(work.duration_seconds)}</span>
                      )}
                    </p>
                    <h2 className="text-base font-bold text-ink group-hover:text-accent truncate">{work.title}</h2>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemoveEpisode(episode.id)}
                    aria-label="إزالة من المكتبة"
                    className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )
      ) : tab === 'podcasts' ? (
        savedPodcasts.length === 0 ? (
          <p className="text-sm text-ink-muted py-8">لم تحفظ أي حلقات بودكاست بعد.</p>
        ) : (
          <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {savedPodcasts.map(({ id, episode }) => (
              <div key={id} className="p-4 sm:p-5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => playEpisode(episode)}
                  aria-label={`تشغيل ${episode.title}`}
                  className="ios-tap w-11 h-11 rounded-xl bg-accent-soft text-accent inline-flex items-center justify-center shrink-0 cursor-pointer hover:bg-accent hover:text-white transition-colors"
                >
                  <Play className="w-4 h-4 mr-0.5" />
                </button>
                <Link to={`/podcast/${episode.slug}`} className="group space-y-0.5 flex-1 min-w-0">
                  <p className="text-xs text-ink-muted flex flex-wrap items-center gap-1.5">
                    <Headphones className="w-3.5 h-3.5 text-accent" />
                    <span>{episode.show?.title || 'بودكاست المساحة'}</span>
                    {episode.show?.host_name && <span>· {episode.show.host_name}</span>}
                    {episode.duration_seconds > 0 && (
                      <span className="font-mono tabular-nums">· {formatDuration(episode.duration_seconds)}</span>
                    )}
                  </p>
                  <h2 className="text-base font-bold text-ink group-hover:text-accent truncate">{episode.title}</h2>
                </Link>
                <button
                  type="button"
                  onClick={() => handleRemoveEpisode(episode.id)}
                  aria-label="إزالة من المكتبة"
                  className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )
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
