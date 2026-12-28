import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  Film,
  Headphones,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import {
  AUDIO_WORK_CATEGORIES,
  audioWorkAttribution,
  audioWorkToPlayerEpisode,
  audioWorkTypeLabel,
  getVisibleAudioWorkVideoUrl,
  hasPlayableAudio,
  type AudioWork,
  type AudioWorkType,
} from '../../lib/audioWorksConfig';
import {
  getVisiblePodcastVideoUrl,
  isPodcastPlayableInAudioPlayer,
} from '../../lib/podcastMeta';
import { classifyAudioUrl } from '../../lib/mediaMeta';
import { isPlayableInGlobalPlayer } from '../../lib/mediaPlaylists';
import { formatArabicDate, formatDuration, formatNumber } from '../../lib/utils';
import { EditorialImage } from '../ui/EditorialImage';
import { AnimatedAudioLogo } from '../audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../audio/AudioWaveBars';
import type { PodcastEpisode, VideoItem } from '../../types/database';

/* ========================= 1. الأغاني والصوتيات ========================= */

interface HomeAudioWorksSectionProps {
  works: AudioWork[];
  featuredId?: string | null;
}

const HOME_AUDIO_TABS: readonly { id: 'all' | AudioWorkType; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'songs', label: 'الأغاني' },
  { id: 'audio_poems', label: 'القصائد الصوتية' },
  { id: 'classical_poetry', label: 'الشعر الفصيح المسموع' },
  { id: 'iraqi_popular_poetry', label: 'الشعر الشعبي العراقي' },
  { id: 'recitals_evenings', label: 'الإلقاء والأمسيات الشعرية' },
];

export function HomeAudioWorksSection({ works, featuredId }: HomeAudioWorksSectionProps) {
  const navigate = useNavigate();
  const { currentEpisode, isPlaying, isLoading, playEpisode, playQueue, togglePlay } =
    useAudioPlayer();
  const [activeTab, setActiveTab] = useState<'all' | AudioWorkType>('all');

  const availableTabs = useMemo(() => {
    return HOME_AUDIO_TABS.filter((tab) => {
      if (tab.id === 'all') return true;
      return works.some((w) => w.work_type === tab.id);
    });
  }, [works]);

  const featuredWork = useMemo(() => {
    if (!featuredId) return null;
    return works.find((w) => w.id === featuredId && w.is_published) ?? null;
  }, [works, featuredId]);

  const filtered = useMemo(() => {
    if (activeTab === 'all') return works;
    return works.filter((w) => w.work_type === activeTab);
  }, [works, activeTab]);

  if (works.length === 0) return null;

  const playableFiltered = filtered
    .map(audioWorkToPlayerEpisode)
    .filter(isPlayableInGlobalPlayer);

  const handlePlayWork = (work: AudioWork) => {
    if (!hasPlayableAudio(work)) {
      navigate(`/audio/${work.slug}`);
      return;
    }
    const playerEp = audioWorkToPlayerEpisode(work);
    const kind = classifyAudioUrl(work.audio_url);
    if (kind === 'soundcloud' || kind === 'spotify' || kind === 'youtube') {
      if (currentEpisode?.id === work.id && kind === 'soundcloud') {
        togglePlay();
        return;
      }
      playEpisode(playerEp);
      return;
    }
    if (currentEpisode?.id === work.id) {
      togglePlay();
      return;
    }
    const queue = playableFiltered;
    const idx = queue.findIndex((item) => item.id === work.id);
    if (queue.length > 1 && idx >= 0) {
      const catLabel =
        activeTab === 'all'
          ? 'الأغاني والشعر الصوتي'
          : AUDIO_WORK_CATEGORIES.find((c) => c.id === activeTab)?.label || 'الأغاني والشعر الصوتي';
      playQueue(queue, idx, catLabel);
    } else {
      playEpisode(playerEp);
    }
  };

  const displayList = filtered.filter((w) => w.id !== featuredWork?.id || activeTab !== 'all').slice(0, 6);

  return (
    <section className="space-y-5" aria-labelledby="home-audio-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
            <Music className="w-3.5 h-3.5" />
            <span>المكتبة الصوتية الفنية</span>
          </p>
          <h2 id="home-audio-heading" className="text-xl sm:text-2xl font-bold text-ink">
            الأغاني والصوتيات
          </h2>
          <p className="text-xs text-ink-muted">
            الأغاني المرخّصة، القصائد الصوتية، الشعر الفصيح المسموع، والشعر الشعبي العراقي.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {playableFiltered.length > 1 && (
            <button
              type="button"
              onClick={() => playQueue(playableFiltered, 0, 'الأغاني والصوتيات')}
              className="ios-tap h-9 px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>تشغيل الكل</span>
            </button>
          )}
          <Link
            to="/audio"
            className="text-xs font-medium text-accent inline-flex items-center gap-1 px-2 py-1"
          >
            <span>عرض الكل</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Category tabs (only tabs with real published items appear) */}
      {availableTabs.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {availableTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`ios-tap px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === tab.id
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink hairline'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      )}

      {/* Pinned Featured Audio Work */}
      {featuredWork && activeTab === 'all' && (
        <div className="ios-card-lg overflow-hidden p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 border border-accent/20 bg-gradient-to-l from-accent/6 via-transparent to-transparent">
          <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0 relative">
            {featuredWork.cover_image_url ? (
              <EditorialImage
                src={featuredWork.cover_image_url}
                alt={featuredWork.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-accent/10">
                <Music className="w-10 h-10 text-accent/60" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-right space-y-2 w-full">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent text-white font-semibold">
                <Sparkles className="w-3 h-3" />
                <span>عمل مميز</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-surface-subtle text-ink-secondary font-medium">
                {audioWorkTypeLabel(featuredWork.work_type)}
              </span>
            </div>
            <Link to={`/audio/${featuredWork.slug}`} className="block group">
              <h3 className="text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors">
                {featuredWork.title}
              </h3>
            </Link>
            {audioWorkAttribution(featuredWork) && (
              <p className="text-xs text-ink-secondary">{audioWorkAttribution(featuredWork)}</p>
            )}
            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => handlePlayWork(featuredWork)}
                className="ios-tap h-10 px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {currentEpisode?.id === featuredWork.id && isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>إيقاف مؤقت</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 mr-0.5" />
                    <span>استمع الآن</span>
                  </>
                )}
              </button>
              <Link
                to={`/audio/${featuredWork.slug}`}
                className="ios-tap h-10 px-4 rounded-full bg-surface hairline text-xs font-medium text-ink hover:text-accent inline-flex items-center"
              >
                تفاصيل العمل
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Audio Works Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {displayList.map((work) => {
          const isCurrent = currentEpisode?.id === work.id;
          const isThisPlaying = isCurrent && isPlaying;
          const isThisLoading = isCurrent && isLoading;
          const attr = audioWorkAttribution(work);
          const hasAudio = hasPlayableAudio(work);
          const visibleVideoUrl = getVisibleAudioWorkVideoUrl(work);

          return (
            <article
              key={work.id}
              className={`ios-card ${
                work.cover_image_url ? 'overflow-hidden' : 'overflow-visible'
              } flex flex-col transition-shadow ${
                isCurrent ? 'ring-2 ring-accent/45' : 'hover:shadow-md'
              }`}
            >
              <div
                className={`relative aspect-[4/3] bg-surface-subtle ${
                  work.cover_image_url ? 'overflow-hidden' : 'overflow-visible rounded-t-[inherit]'
                }`}
              >
                {work.cover_image_url ? (
                  <EditorialImage
                    src={work.cover_image_url}
                    alt={work.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 rounded-t-[inherit] bg-gradient-to-br from-accent/15 to-surface-subtle overflow-visible">
                    <AnimatedAudioLogo
                      logoId={work.player_logo_id}
                      isPlaying={isThisPlaying}
                      size="md"
                    />
                  </div>
                )}

                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/65 backdrop-blur-xs text-white text-[10px] font-semibold">
                  {audioWorkTypeLabel(work.work_type)}
                </span>

                {isCurrent && !visibleVideoUrl && (
                  <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-surface/90 backdrop-blur-xs hairline inline-flex items-center gap-1.5">
                    <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                  </span>
                )}

                {visibleVideoUrl && (
                  <Link
                    to={`/audio/${work.slug}`}
                    className="absolute top-3 left-3 inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/75 backdrop-blur-xs text-white text-[10px] font-semibold hover:bg-accent transition-colors"
                  >
                    <Film className="w-3 h-3" />
                    <span>فيديو</span>
                  </Link>
                )}

                {(hasAudio || visibleVideoUrl) && (
                  <button
                    type="button"
                    onClick={() => handlePlayWork(work)}
                    aria-label={isThisPlaying ? `إيقاف ${work.title}` : `تشغيل ${work.title}`}
                    className="ios-tap absolute bottom-3 left-3 w-11 h-11 rounded-full bg-accent hover:bg-accent-hover text-white shadow-lg inline-flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                  >
                    {isThisLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isThisPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : hasAudio ? (
                      <Play className="w-4 h-4 mr-0.5" />
                    ) : (
                      <Film className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col gap-1.5">
                <Link
                  to={`/audio/${work.slug}`}
                  className="text-sm sm:text-base font-bold text-ink hover:text-accent transition-colors line-clamp-2"
                >
                  {work.title}
                </Link>
                {attr && (
                  <p className="text-xs text-ink-secondary line-clamp-1">{attr}</p>
                )}
                <div className="mt-auto pt-2.5 hairline-t flex items-center justify-between text-[11px] text-ink-muted">
                  <span>{formatArabicDate(work.published_at)}</span>
                  {work.duration_seconds > 0 && (
                    <span className="font-mono tabular-nums">
                      {formatDuration(work.duration_seconds)}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ========================= 2. البودكاست ========================= */

interface HomePodcastsSectionProps {
  episodes: PodcastEpisode[];
  featuredId?: string | null;
}

export function HomePodcastsSection({ episodes, featuredId }: HomePodcastsSectionProps) {
  const navigate = useNavigate();
  const { currentEpisode, isPlaying, isLoading, playEpisode, playQueue, togglePlay } =
    useAudioPlayer();
  const [mode, setMode] = useState<'latest' | 'featured' | 'all'>('latest');

  const featuredEpisode = useMemo(() => {
    if (!featuredId) return null;
    return episodes.find((ep) => ep.id === featuredId && ep.is_published) ?? null;
  }, [episodes, featuredId]);

  if (episodes.length === 0) return null;

  const playableEpisodes = episodes.filter(isPlayableInGlobalPlayer);

  const visibleList =
    mode === 'featured' && featuredEpisode
      ? [featuredEpisode]
      : mode === 'all'
      ? episodes.slice(0, 9)
      : episodes.slice(0, 4);

  const handlePlay = (ep: PodcastEpisode) => {
    if (!isPodcastPlayableInAudioPlayer(ep)) {
      navigate(`/podcast/${ep.slug}`);
      return;
    }
    const kind = classifyAudioUrl(ep.audio_url);
    if (kind === 'soundcloud' || kind === 'spotify' || kind === 'youtube') {
      if (currentEpisode?.id === ep.id && kind === 'soundcloud') {
        togglePlay();
        return;
      }
      playEpisode(ep);
      return;
    }
    if (currentEpisode?.id === ep.id) {
      togglePlay();
      return;
    }
    const idx = playableEpisodes.findIndex((item) => item.id === ep.id);
    if (playableEpisodes.length > 1 && idx >= 0) {
      playQueue(playableEpisodes, idx, 'بودكاست المساحة');
    } else {
      playEpisode(ep);
    }
  };

  return (
    <section className="space-y-5" aria-labelledby="home-podcasts-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
            <Headphones className="w-3.5 h-3.5" />
            <span>الاستماع الثقافي</span>
          </p>
          <h2 id="home-podcasts-heading" className="text-xl sm:text-2xl font-bold text-ink">
            البودكاست
          </h2>
          <p className="text-xs text-ink-muted">
            حلقات وحوارات مسموعة حول الفكر والأدب والثقافة المعاصرة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {playableEpisodes.length > 1 && (
            <button
              type="button"
              onClick={() => playQueue(playableEpisodes, 0, 'بودكاست المساحة')}
              className="ios-tap h-9 px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>تشغيل الحلقات</span>
            </button>
          )}
          <Link
            to="/podcasts"
            className="text-xs font-medium text-accent inline-flex items-center gap-1 px-2 py-1"
          >
            <span>عرض الكل</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Mode Switch */}
      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
        <button
          type="button"
          onClick={() => setMode('latest')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
            mode === 'latest' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
          }`}
        >
          أحدث الحلقات
        </button>
        {featuredEpisode && (
          <button
            type="button"
            onClick={() => setMode('featured')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
              mode === 'featured' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            الحلقة المميزة
          </button>
        )}
        <button
          type="button"
          onClick={() => setMode('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
            mode === 'all' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
          }`}
        >
          جميع الحلقات ({episodes.length})
        </button>
      </div>

      {/* Featured highlight when on latest mode */}
      {mode === 'latest' && featuredEpisode && (
        <div className="ios-card-lg p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-5 border border-accent/20 bg-gradient-to-l from-accent/6 via-transparent to-transparent">
          <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0">
            {featuredEpisode.cover_image_url || featuredEpisode.show?.cover_image_url ? (
              <EditorialImage
                src={featuredEpisode.cover_image_url || featuredEpisode.show?.cover_image_url || ''}
                alt={featuredEpisode.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-accent/10">
                <Headphones className="w-9 h-9 text-accent/60" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-right space-y-1.5 w-full">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent text-white text-[10px] font-semibold">
              <Sparkles className="w-3 h-3" />
              <span>حلقة مميزة</span>
            </span>
            <Link to={`/podcast/${featuredEpisode.slug}`} className="block group">
              <h3 className="text-lg font-bold text-ink group-hover:text-accent transition-colors">
                {featuredEpisode.title}
              </h3>
            </Link>
            {featuredEpisode.description && (
              <p className="text-xs text-ink-muted line-clamp-2">{featuredEpisode.description}</p>
            )}
            <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <button
                type="button"
                onClick={() => handlePlay(featuredEpisode)}
                className="ios-tap h-9 px-4 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {currentEpisode?.id === featuredEpisode.id && isPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>إيقاف مؤقت</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 mr-0.5" />
                    <span>استمع للحلقة</span>
                  </>
                )}
              </button>
              <Link
                to={`/podcast/${featuredEpisode.slug}`}
                className="ios-tap h-9 px-4 rounded-full bg-surface hairline text-xs font-medium text-ink hover:text-accent inline-flex items-center"
              >
                التفاصيل
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Episode Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {visibleList.map((ep) => {
          const isCurrent = currentEpisode?.id === ep.id;
          const isThisPlaying = isCurrent && isPlaying;
          const isThisLoading = isCurrent && isLoading;
          const visibleVideoUrl = getVisiblePodcastVideoUrl(ep);
          const cover = ep.cover_image_url || ep.show?.cover_image_url || null;

          return (
            <article
              key={ep.id}
              className={`ios-card p-4 flex items-start gap-4 transition-shadow ${
                isCurrent ? 'ring-2 ring-accent/45' : 'hover:shadow-md'
              }`}
            >
              <button
                type="button"
                onClick={() => handlePlay(ep)}
                aria-label={isThisPlaying ? `إيقاف ${ep.title}` : `تشغيل ${ep.title}`}
                className="ios-tap w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0 relative group cursor-pointer flex items-center justify-center"
              >
                {cover ? (
                  <img src={cover} alt={ep.title} className="w-full h-full object-cover" />
                ) : (
                  <Headphones className="w-7 h-7 text-accent/55" />
                )}
                <span className="absolute inset-0 bg-slate-950/35 flex items-center justify-center text-white group-hover:bg-slate-950/50 transition-colors">
                  {isThisLoading ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : isThisPlaying ? (
                    <Pause className="w-5 h-5" />
                  ) : (
                    <Play className="w-5 h-5 mr-0.5" />
                  )}
                </span>
              </button>

              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[11px] text-ink-muted truncate flex items-center gap-1.5">
                  {isCurrent && (
                    <AudioWaveBars isPlaying={isThisPlaying} variant="compact" className="shrink-0" />
                  )}
                  {ep.show?.title && <span className="text-accent font-semibold">{ep.show.title}</span>}
                  {ep.show?.host_name && <span>· {ep.show.host_name}</span>}
                </p>
                <Link
                  to={`/podcast/${ep.slug}`}
                  className="block text-sm sm:text-base font-bold text-ink hover:text-accent transition-colors line-clamp-2"
                >
                  {ep.title}
                </Link>
                {ep.description && (
                  <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                    {ep.description}
                  </p>
                )}
                <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>
                    {formatArabicDate(ep.published_at)}
                    {ep.duration_seconds > 0 && (
                      <span className="font-mono tabular-nums"> · {formatDuration(ep.duration_seconds)}</span>
                    )}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    {visibleVideoUrl && (
                      <Link
                        to={`/podcast/${ep.slug}`}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-ink-secondary hover:text-accent"
                      >
                        <Film className="w-3 h-3 text-accent" />
                        <span>فيديو</span>
                      </Link>
                    )}
                    <Link
                      to={`/podcast/${ep.slug}`}
                      className="font-semibold text-accent hover:underline shrink-0"
                    >
                      صفحة الحلقة
                    </Link>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/* ========================= 3. المرئيات ========================= */

interface HomeVideosSectionProps {
  videos: VideoItem[];
  featuredId?: string | null;
}

export function HomeVideosSection({ videos, featuredId }: HomeVideosSectionProps) {
  const [activeCat, setActiveCat] = useState<string>('all');

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of videos) {
      if (v.category?.slug && v.category?.name_ar) {
        map.set(v.category.slug, v.category.name_ar);
      }
    }
    return Array.from(map.entries()).map(([slug, label]) => ({ slug, label }));
  }, [videos]);

  const featuredVideo = useMemo(() => {
    if (!featuredId) return null;
    return videos.find((v) => v.id === featuredId && v.is_published) ?? null;
  }, [videos, featuredId]);

  const mostViewed = useMemo(() => {
    return [...videos]
      .filter((v) => v.views_count > 0)
      .sort((a, b) => b.views_count - a.views_count)
      .slice(0, 3);
  }, [videos]);

  if (videos.length === 0) return null;

  const filtered =
    activeCat === 'all'
      ? videos
      : videos.filter((v) => v.category?.slug === activeCat);

  const list = filtered.filter((v) => v.id !== featuredVideo?.id || activeCat !== 'all').slice(0, 6);

  return (
    <section className="space-y-5" aria-labelledby="home-videos-heading">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent">
            <Film className="w-3.5 h-3.5" />
            <span>المشاهدة الثقافية</span>
          </p>
          <h2 id="home-videos-heading" className="text-xl sm:text-2xl font-bold text-ink">
            المرئيات
          </h2>
          <p className="text-xs text-ink-muted">
            الفيديوهات الثقافية والأدبية، الأمسيات واللقاءات المصورة.
          </p>
        </div>

        <Link
          to="/videos"
          className="text-xs font-medium text-accent inline-flex items-center gap-1 shrink-0"
        >
          <span>عرض الكل</span>
          <ArrowLeft className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Real category filters (shown only when videos have multiple categories) */}
      {categories.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setActiveCat('all')}
            className={`ios-tap px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
              activeCat === 'all'
                ? 'bg-accent text-white shadow-sm'
                : 'bg-surface-subtle text-ink-secondary hover:text-ink hairline'
            }`}
          >
            الكل
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setActiveCat(cat.slug)}
              className={`ios-tap px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
                activeCat === cat.slug
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink hairline'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {/* Pinned Featured Video (never autoplays with sound) */}
      {featuredVideo && activeCat === 'all' && (
        <Link
          to={`/video/${featuredVideo.slug}`}
          className="ios-tap group block ios-card-lg overflow-hidden border border-accent/20"
        >
          <div className="grid md:grid-cols-12 items-stretch">
            <div className="md:col-span-7 relative aspect-video bg-black overflow-hidden">
              {featuredVideo.cover_image_url ? (
                <EditorialImage
                  src={featuredVideo.cover_image_url}
                  alt={featuredVideo.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-surface-subtle">
                  <Film className="w-12 h-12 text-ink-muted" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                <span className="w-14 h-14 rounded-full bg-white/95 text-ink flex items-center justify-center shadow-xl transition-transform group-hover:scale-105">
                  <Play className="w-6 h-6 mr-0.5 fill-current" />
                </span>
              </div>
              {featuredVideo.duration_seconds > 0 && (
                <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded-md bg-black/75 text-white text-[11px] font-mono tabular-nums">
                  {formatDuration(featuredVideo.duration_seconds)}
                </span>
              )}
            </div>
            <div className="md:col-span-5 p-5 sm:p-7 flex flex-col justify-center space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent text-white font-semibold">
                  <Sparkles className="w-3 h-3" />
                  <span>فيديو مميز</span>
                </span>
                {featuredVideo.category?.name_ar && (
                  <span className="text-accent font-medium">{featuredVideo.category.name_ar}</span>
                )}
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-ink group-hover:text-accent transition-colors leading-snug">
                {featuredVideo.title}
              </h3>
              {featuredVideo.description && (
                <p className="text-xs sm:text-sm text-ink-muted line-clamp-3 leading-relaxed">
                  {featuredVideo.description}
                </p>
              )}
              <div className="pt-2 flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                <span>{formatArabicDate(featuredVideo.published_at)}</span>
                {featuredVideo.views_count > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Eye className="w-3.5 h-3.5" />
                    <span>{formatNumber(featuredVideo.views_count)}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </Link>
      )}

      {/* Video Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {list.map((vid) => (
          <Link
            key={vid.id}
            to={`/video/${vid.slug}`}
            className="ios-tap group ios-card overflow-hidden flex flex-col hover:shadow-md transition-shadow"
          >
            <div className="relative aspect-video bg-surface-subtle overflow-hidden">
              {vid.cover_image_url ? (
                <EditorialImage
                  src={vid.cover_image_url}
                  alt={vid.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Film className="w-8 h-8 text-ink-muted" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                <span className="w-11 h-11 rounded-full bg-white/90 text-ink flex items-center justify-center shadow-md transition-transform group-hover:scale-105">
                  <Play className="w-4 h-4 mr-0.5 fill-current" />
                </span>
              </div>
              {vid.duration_seconds > 0 && (
                <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono tabular-nums">
                  {formatDuration(vid.duration_seconds)}
                </span>
              )}
            </div>

            <div className="p-4 flex-1 flex flex-col gap-1.5">
              {vid.category?.name_ar && (
                <p className="text-[11px] font-medium text-accent">{vid.category.name_ar}</p>
              )}
              <h3 className="text-sm sm:text-base font-bold text-ink group-hover:text-accent transition-colors line-clamp-2">
                {vid.title}
              </h3>
              {vid.description && (
                <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                  {vid.description}
                </p>
              )}
              <div className="mt-auto pt-2.5 hairline-t flex items-center justify-between text-[11px] text-ink-muted">
                <span>{formatArabicDate(vid.published_at)}</span>
                {vid.views_count > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Eye className="w-3 h-3" />
                    <span>{formatNumber(vid.views_count)}</span>
                  </span>
                )}
              </div>
            </div>
          </Link>
        ))}
      </div>

      {/* Real Most Viewed strip (only rendered if real views_count > 0 exists) */}
      {mostViewed.length > 0 && activeCat === 'all' && videos.length > 3 && (
        <div className="pt-3 space-y-3">
          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-accent" />
            <span>الأكثر مشاهدة</span>
          </h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {mostViewed.map((vid) => (
              <Link
                key={`mv-${vid.id}`}
                to={`/video/${vid.slug}`}
                className="ios-tap ios-card p-3 flex items-center gap-3 group"
              >
                <div className="w-16 aspect-video rounded-lg overflow-hidden bg-surface-subtle shrink-0 relative">
                  {vid.cover_image_url ? (
                    <img src={vid.cover_image_url} alt={vid.title} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Film className="w-4 h-4 text-ink-muted" />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-ink line-clamp-1 group-hover:text-accent">
                    {vid.title}
                  </p>
                  <p className="text-[11px] text-ink-muted tabular-nums">
                    {formatNumber(vid.views_count)} مشاهدة
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
