import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Film,
  Headphones,
  Pause,
  Play,
  Plus,
} from 'lucide-react';
import {
  fetchPodcastEpisodes,
  fetchPodcastShows,
  peekPodcastEpisodes,
  peekPodcastShows,
} from '../services/contentService';
import {
  fetchUserPodcastState,
  toggleFollowPodcast,
  toggleSaveEpisode,
} from '../services/interactionService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import { classifyAudioUrl } from '../lib/mediaMeta';
import { getVisiblePodcastVideoUrl, isPodcastPlayableInAudioPlayer } from '../lib/podcastMeta';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import { AudioWaveBars } from '../components/audio/AudioWaveBars';
import { EditorialPageHeader, EditorialSectionHeader } from '../components/editorial/EditorialCard';
import type { PodcastEpisode, PodcastShow } from '../types/database';

export function PodcastsPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { currentEpisode, isPlaying, playEpisode, togglePlay } = useAudioPlayer();
  const cachedShows = peekPodcastShows();
  const cachedEpisodes = peekPodcastEpisodes();

  const [shows, setShows] = useState<PodcastShow[]>(() => cachedShows ?? []);
  const [episodes, setEpisodes] = useState<PodcastEpisode[]>(() => cachedEpisodes ?? []);
  const [selectedShowId, setSelectedShowId] = useState<string>('all');
  const [followedShowIds, setFollowedShowIds] = useState<string[]>([]);
  const [savedEpisodeIds, setSavedEpisodeIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(() => cachedEpisodes === undefined);

  useEffect(() => {
    applyPageSeo({
      title: 'البودكاست والحلقات الصوتية | المساحة',
      description: 'برامج صوتية وحوارات مفتوحة تُصغي للأفكار على مهل.',
      path: '/podcasts',
      jsonLd: buildCollectionSchema('البودكاست والحلقات الصوتية', 'برامج صوتية وحوارات مفتوحة في مجلة المساحة.', '/podcasts'),
    });
    Promise.all([fetchPodcastShows(), fetchPodcastEpisodes()])
      .then(([s, e]) => {
        setShows(s);
        setEpisodes(e);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (user && isSupabaseConfigured) {
      fetchUserPodcastState(user.id).then((st) => {
        setFollowedShowIds(st.followedShowIds);
        setSavedEpisodeIds(st.savedEpisodeIds);
      });
    }
  }, [user]);

  const handleFollowShow = async (showId: string) => {
    if (!isSupabaseConfigured || !user) {
      toast('سجّل دخولك بعد ربط Supabase لمتابعة البرامج الصوتية.', 'info');
      return;
    }
    const isFollowed = followedShowIds.includes(showId);
    try {
      const next = await toggleFollowPodcast(showId, user.id, isFollowed);
      setFollowedShowIds((prev) => (next ? [...prev, showId] : prev.filter((id) => id !== showId)));
      toast(next ? 'تمت متابعة البرنامج.' : 'تم إلغاء المتابعة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر التحديث.'), 'error');
    }
  };

  const handleSaveEpisode = async (episodeId: string) => {
    if (!isSupabaseConfigured || !user) {
      toast('سجّل دخولك بعد ربط Supabase لحفظ الحلقات.', 'info');
      return;
    }
    const isSaved = savedEpisodeIds.includes(episodeId);
    try {
      const next = await toggleSaveEpisode(episodeId, user.id, isSaved);
      setSavedEpisodeIds((prev) => (next ? [...prev, episodeId] : prev.filter((id) => id !== episodeId)));
      toast(next ? 'حُفظت الحلقة للاستماع لاحقاً.' : 'أُزيلت الحلقة من المحفوظات.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر التحديث.'), 'error');
    }
  };

  const visibleEpisodes =
    selectedShowId === 'all' ? episodes : episodes.filter((e) => e.show_id === selectedShowId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-12 animate-soft-enter">
      <EditorialPageHeader
        kicker="الصوت والبودكاست"
        title="حوارات تُصغي للأفكار على مهل"
        description="برامج وحلقات صوتية مع الكتّاب والمفكرين والفنانين. يرافقك المشغل المصغّر أثناء تنقلك بين صفحات المجلة."
      />

      {/* Shows */}
      {shows.length > 0 && (
        <section className="grid md:grid-cols-2 gap-5 pb-10 hairline-b">
          {shows.map((show) => {
            const followed = followedShowIds.includes(show.id);
            return (
              <div key={show.id} className="ios-card p-5 sm:p-6 flex flex-col sm:flex-row gap-5 items-start">
                <div className="w-28 h-28 shrink-0">
                  <EditorialImage src={show.cover_image_url} alt={show.title} aspectClass="aspect-square" className="rounded-2xl" />
                </div>
                <div className="space-y-2.5 flex-1">
                  <h2 className="text-xl font-bold text-ink">{show.title}</h2>
                  <p className="text-xs text-accent font-medium">تقديم: {show.host_name}</p>
                  <p className="text-sm text-ink-secondary leading-relaxed">{show.description}</p>
                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleFollowShow(show.id)}
                      className={`ios-tap px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        followed ? 'bg-surface-subtle text-ink' : 'bg-accent text-white'
                      }`}
                    >
                      {followed ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{followed ? 'متابَع' : 'متابعة البرنامج'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedShowId(selectedShowId === show.id ? 'all' : show.id)}
                      className="ios-tap px-4 py-1.5 rounded-full bg-surface-subtle text-xs text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      {selectedShowId === show.id ? 'عرض الكل' : 'حلقات البرنامج'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Episodes */}
      <section className="space-y-5">
        <EditorialSectionHeader
          kicker="الأرشيف الصوتي"
          title="الحلقات الصوتية"
          actions={
            selectedShowId !== 'all' ? (
              <button
                type="button"
                onClick={() => setSelectedShowId('all')}
                className="text-xs font-semibold text-accent hover:underline cursor-pointer"
              >
                عرض جميع الحلقات
              </button>
            ) : undefined
          }
        />

        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((n) => (
              <div key={n} className="ios-card h-28 animate-pulse bg-surface-subtle" />
            ))}
          </div>
        ) : visibleEpisodes.length === 0 ? (
          <EmptyState
            icon={<Headphones className="w-7 h-7" />}
            title="لا توجد حلقات منشورة بعد"
            description="عند نشر حلقات البودكاست من لوحة الإدارة ستظهر هنا للتشغيل المباشر."
          />
        ) : (
          <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {visibleEpisodes.map((ep) => {
              const active = currentEpisode?.id === ep.id;
              const saved = savedEpisodeIds.includes(ep.id);
              const hasDirectAudio = isPodcastPlayableInAudioPlayer(ep);
              const visibleVideoUrl = getVisiblePodcastVideoUrl(ep);
              const coverSrc = ep.cover_image_url || ep.show?.cover_image_url || null;

              return (
                <article
                  key={ep.id}
                  className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5"
                >
                  <div className="flex items-center gap-4 shrink-0">
                    {hasDirectAudio ? (
                      <button
                        type="button"
                        onClick={() => {
                          const kind = classifyAudioUrl(ep.audio_url);
                          if (kind === 'soundcloud' || kind === 'spotify' || kind === 'youtube') {
                            if (active && kind === 'soundcloud') togglePlay();
                            else playEpisode(ep);
                            return;
                          }
                          if (active) togglePlay();
                          else playEpisode(ep);
                        }}
                        aria-label={active && isPlaying ? 'إيقاف الحلقة' : 'تشغيل الحلقة'}
                        className={`ios-tap w-12 h-12 rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-accent text-white'
                            : 'bg-surface-subtle text-ink hover:bg-line'
                        }`}
                      >
                        {active && isPlaying ? (
                          <Pause className="w-4 h-4" />
                        ) : (
                          <Play className="w-4 h-4 mr-0.5" />
                        )}
                      </button>
                    ) : visibleVideoUrl ? (
                      <Link
                        to={`/podcast/${ep.slug}`}
                        aria-label="مشاهدة فيديو الحلقة"
                        className="ios-tap w-12 h-12 rounded-full bg-accent-soft text-accent inline-flex items-center justify-center shrink-0"
                      >
                        <Film className="w-5 h-5" />
                      </Link>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted inline-flex items-center justify-center shrink-0 opacity-60"
                      >
                        <Headphones className="w-5 h-5" />
                      </span>
                    )}

                    <Link
                      to={`/podcast/${ep.slug}`}
                      className="w-16 h-16 rounded-xl overflow-hidden bg-surface-subtle hairline shrink-0 block"
                    >
                      {coverSrc ? (
                        <img
                          src={coverSrc}
                          alt={ep.title}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Headphones className="w-6 h-6 text-ink-muted" />
                        </div>
                      )}
                    </Link>
                  </div>

                  <div className="flex-1 space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span className="text-accent font-medium">
                        {ep.show?.title || 'بودكاست المساحة'}
                      </span>
                      {ep.show?.host_name && <span>· {ep.show.host_name}</span>}
                      <span>· {formatArabicDate(ep.published_at)}</span>
                      {ep.duration_seconds > 0 && (
                        <span className="font-mono tabular-nums">
                          · {formatDuration(ep.duration_seconds)}
                        </span>
                      )}
                      {active && (
                        <AudioWaveBars isPlaying={isPlaying} variant="compact" className="mr-1" />
                      )}
                      {visibleVideoUrl && (
                        <Link
                          to={`/podcast/${ep.slug}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-subtle hairline text-ink text-[10px] font-semibold hover:text-accent"
                        >
                          <Film className="w-3 h-3 text-accent" />
                          <span>مشاهدة الفيديو</span>
                        </Link>
                      )}
                    </div>
                    <Link to={`/podcast/${ep.slug}`} className="block group">
                      <h3 className="text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors">
                        {ep.title}
                      </h3>
                    </Link>
                    <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">
                      {ep.description}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                    <Link
                      to={`/podcast/${ep.slug}`}
                      className="ios-tap px-3.5 py-2 rounded-full bg-accent-soft text-accent text-xs font-semibold"
                    >
                      تفاصيل الحلقة
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleSaveEpisode(ep.id)}
                      className="ios-tap px-3.5 py-2 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {saved ? (
                        <BookmarkCheck className="w-4 h-4 text-accent" />
                      ) : (
                        <Bookmark className="w-4 h-4" />
                      )}
                      <span>{saved ? 'محفوظة' : 'لاحقاً'}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
