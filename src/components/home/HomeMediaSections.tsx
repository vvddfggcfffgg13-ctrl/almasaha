import { memo, useMemo, useState } from 'react';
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
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { useSiteControl } from '../../contexts/SiteControlContext';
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
import { EditorialSectionHeader } from '../editorial/EditorialCard';
import { HorizontalEditorialRail } from '../editorial/HorizontalEditorialRail';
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

export const HomeAudioWorksSection = memo(function HomeAudioWorksSection({
  works,
  featuredId,
}: HomeAudioWorksSectionProps) {
  const navigate = useNavigate();
  const { showButton } = useSiteControl();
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

  const displayList = filtered.filter((w) => w.id !== featuredWork?.id || activeTab !== 'all').slice(0, 12);

  return (
    <section className="home-section-cv space-y-5" aria-labelledby="home-audio-heading">
      <EditorialSectionHeader
        kicker="المكتبة الصوتية الفنية"
        icon={<Music className="w-3.5 h-3.5" />}
        title="الأغاني والصوتيات"
        subtitle="الأغاني المرخّصة، القصائد الصوتية، الشعر الفصيح المسموع، والشعر الشعبي العراقي."
        headingId="home-audio-heading"
        to={showButton('audio') ? '/audio' : undefined}
        linkLabel={showButton('audio') ? 'عرض الكل' : undefined}
        actions={
          playableFiltered.length > 1 ? (
            <button
              type="button"
              onClick={() => playQueue(playableFiltered, 0, 'الأغاني والصوتيات')}
              className="ios-tap h-9 px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>تشغيل الكل</span>
            </button>
          ) : undefined
        }
      />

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
        <div className="ios-card-lg editorial-lead-card overflow-hidden p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
          <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0 relative">
            {featuredWork.cover_image_url ? (
              <EditorialImage
                src={featuredWork.cover_image_url}
                alt={featuredWork.title}
                aspectClass="aspect-square"
                className="w-full h-full"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-accent/10">
                <Music className="w-8 h-8 text-accent/60" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-right space-y-2 w-full">
            <p className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px] text-ink-muted">
              <span className="editorial-kicker">
                عمل مميز
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-ink-secondary">
                {audioWorkTypeLabel(featuredWork.work_type)}
              </span>
            </p>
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

      {/* Audio Works Horizontal Swipeable Rail */}
      <HorizontalEditorialRail ariaLabel="الأغاني والصوتيات">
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
              className={`ios-card editorial-card-hover snap-start shrink-0 w-[64vw] sm:w-[38vw] md:w-[27%] lg:w-[22.5%] overflow-hidden flex flex-col ${
                isCurrent ? 'ring-2 ring-accent/45' : ''
              }`}
            >
              <div className="relative aspect-[4/3] bg-surface-subtle overflow-hidden">
                {work.cover_image_url ? (
                  <EditorialImage
                    src={work.cover_image_url}
                    alt={work.title}
                    aspectClass="aspect-[4/3]"
                    className="w-full h-full"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-4 sm:p-6 bg-gradient-to-br from-accent/15 to-surface-subtle">
                    <AnimatedAudioLogo
                      logoId={work.player_logo_id}
                      isPlaying={isThisPlaying}
                      size="sm"
                    />
                  </div>
                )}

                <span className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 px-2 py-0.5 rounded-full bg-slate-950/75 text-white text-[9px] sm:text-[10px] font-semibold max-w-[75%] truncate">
                  {audioWorkTypeLabel(work.work_type)}
                </span>

                {isCurrent && !visibleVideoUrl && (
                  <span className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 px-1.5 py-0.5 rounded-full bg-surface/95 hairline inline-flex items-center gap-1">
                    <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                  </span>
                )}

                {visibleVideoUrl && (
                  <Link
                    to={`/audio/${work.slug}`}
                    className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-950/80 text-white text-[9px] sm:text-[10px] font-semibold hover:bg-accent transition-colors"
                  >
                    <Film className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    <span className="hidden sm:inline">فيديو</span>
                  </Link>
                )}

                {(hasAudio || visibleVideoUrl) && (
                  <button
                    type="button"
                    onClick={() => handlePlayWork(work)}
                    aria-label={isThisPlaying ? `إيقاف ${work.title}` : `تشغيل ${work.title}`}
                    className="ios-tap absolute bottom-2 left-2 sm:bottom-2.5 sm:left-2.5 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-accent hover:bg-accent-hover text-white shadow-md inline-flex items-center justify-center cursor-pointer"
                  >
                    {isThisLoading ? (
                      <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                    ) : isThisPlaying ? (
                      <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    ) : hasAudio ? (
                      <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-0.5" />
                    ) : (
                      <Film className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    )}
                  </button>
                )}
              </div>

              <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-1 sm:gap-1.5">
                <Link
                  to={`/audio/${work.slug}`}
                  className="text-[13px] sm:text-[15px] font-bold text-ink hover:text-accent transition-colors leading-snug line-clamp-2"
                >
                  {work.title}
                </Link>
                {attr && (
                  <p className="text-[11px] sm:text-xs text-ink-secondary line-clamp-1">{attr}</p>
                )}
                <div className="mt-auto pt-2 hairline-t flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-ink-muted">
                  <span className="truncate">{formatArabicDate(work.published_at)}</span>
                  {work.duration_seconds > 0 && (
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDuration(work.duration_seconds)}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </HorizontalEditorialRail>
    </section>
  );
});

/* ========================= 2. البودكاست ========================= */

interface HomePodcastsSectionProps {
  episodes: PodcastEpisode[];
  featuredId?: string | null;
}

export const HomePodcastsSection = memo(function HomePodcastsSection({
  episodes,
  featuredId,
}: HomePodcastsSectionProps) {
  const navigate = useNavigate();
  const { showButton } = useSiteControl();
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
      ? episodes.slice(0, 12)
      : episodes.slice(0, 10);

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
    <section className="home-section-cv space-y-5" aria-labelledby="home-podcasts-heading">
      <EditorialSectionHeader
        kicker="الاستماع الثقافي"
        icon={<Headphones className="w-3.5 h-3.5" />}
        title="البودكاست"
        subtitle="حلقات وحوارات مسموعة حول الفكر والأدب والثقافة المعاصرة."
        headingId="home-podcasts-heading"
        to={showButton('podcasts') ? '/podcasts' : undefined}
        linkLabel={showButton('podcasts') ? 'عرض الكل' : undefined}
        actions={
          playableEpisodes.length > 1 ? (
            <button
              type="button"
              onClick={() => playQueue(playableEpisodes, 0, 'بودكاست المساحة')}
              className="ios-tap h-9 px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap"
            >
              <ListMusic className="w-3.5 h-3.5" />
              <span>تشغيل الحلقات</span>
            </button>
          ) : undefined
        }
      />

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
        <div className="ios-card-lg editorial-lead-card p-5 sm:p-6 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
          <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0">
            {featuredEpisode.cover_image_url || featuredEpisode.show?.cover_image_url ? (
              <EditorialImage
                src={featuredEpisode.cover_image_url || featuredEpisode.show?.cover_image_url || ''}
                alt={featuredEpisode.title}
                aspectClass="aspect-square"
                className="w-full h-full"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-accent/10">
                <Headphones className="w-8 h-8 text-accent/60" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-right space-y-1.5 w-full">
            <p className="editorial-kicker">
              حلقة مميزة
            </p>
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

      {/* Episode Cards Horizontal Swipeable Rail */}
      <HorizontalEditorialRail ariaLabel="حلقات البودكاست">
        {visibleList.map((ep) => {
          const isCurrent = currentEpisode?.id === ep.id;
          const isThisPlaying = isCurrent && isPlaying;
          const isThisLoading = isCurrent && isLoading;
          const visibleVideoUrl = getVisiblePodcastVideoUrl(ep);
          const cover = ep.cover_image_url || ep.show?.cover_image_url || null;

          return (
            <article
              key={ep.id}
              className={`ios-card editorial-card-hover snap-start shrink-0 w-[62vw] sm:w-[36vw] md:w-[26%] lg:w-[21.5%] overflow-hidden flex flex-col ${
                isCurrent ? 'ring-2 ring-accent/45' : ''
              }`}
            >
              <div className="relative aspect-square bg-surface-subtle overflow-hidden">
                <Link to={`/podcast/${ep.slug}`} className="block w-full h-full group">
                  {cover ? (
                    <img
                      src={cover}
                      alt={ep.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-accent/12 to-surface-subtle">
                      <Headphones className="w-9 h-9 sm:w-12 sm:h-12 text-accent/55" />
                    </div>
                  )}
                </Link>

                {isCurrent && (
                  <span className="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 px-1.5 py-0.5 rounded-full bg-surface/95 hairline inline-flex items-center gap-1">
                    <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                  </span>
                )}

                {visibleVideoUrl && (
                  <Link
                    to={`/podcast/${ep.slug}`}
                    className="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 inline-flex items-center gap-1 px-1.5 sm:px-2 py-0.5 rounded-full bg-slate-950/80 text-white text-[9px] sm:text-[10px] font-semibold hover:bg-accent transition-colors"
                  >
                    <Film className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    <span className="hidden sm:inline">فيديو</span>
                  </Link>
                )}

                <button
                  type="button"
                  onClick={() => handlePlay(ep)}
                  aria-label={isThisPlaying ? `إيقاف ${ep.title}` : `تشغيل ${ep.title}`}
                  className="ios-tap absolute bottom-2 left-2 sm:bottom-2.5 sm:left-2.5 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-accent hover:bg-accent-hover text-white shadow-md inline-flex items-center justify-center cursor-pointer"
                >
                  {isThisLoading ? (
                    <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                  ) : isThisPlaying ? (
                    <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  ) : (
                    <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-0.5" />
                  )}
                </button>
              </div>

              <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-1 sm:gap-1.5">
                {ep.show?.title && (
                  <p className="text-[10px] sm:text-[11px] font-semibold text-accent truncate">
                    {ep.show.title}
                  </p>
                )}
                <Link
                  to={`/podcast/${ep.slug}`}
                  className="text-[13px] sm:text-[15px] font-bold text-ink hover:text-accent transition-colors leading-snug line-clamp-2"
                >
                  {ep.title}
                </Link>
                {ep.description && (
                  <p className="hidden sm:block text-xs text-ink-muted line-clamp-2 leading-relaxed">
                    {ep.description}
                  </p>
                )}
                <div className="mt-auto pt-2 hairline-t flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-ink-muted">
                  <span className="truncate">{formatArabicDate(ep.published_at)}</span>
                  {ep.duration_seconds > 0 && (
                    <span className="font-mono tabular-nums shrink-0">
                      {formatDuration(ep.duration_seconds)}
                    </span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </HorizontalEditorialRail>
    </section>
  );
});

/* ========================= 3. المرئيات ========================= */

interface HomeVideosSectionProps {
  videos: VideoItem[];
  featuredId?: string | null;
}

export const HomeVideosSection = memo(function HomeVideosSection({
  videos,
  featuredId,
}: HomeVideosSectionProps) {
  const { showButton } = useSiteControl();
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

  const list = filtered.filter((v) => v.id !== featuredVideo?.id || activeCat !== 'all').slice(0, 12);

  return (
    <section className="home-section-cv space-y-5" aria-labelledby="home-videos-heading">
      <EditorialSectionHeader
        kicker="المشاهدة الثقافية"
        icon={<Film className="w-3.5 h-3.5" />}
        title="المرئيات"
        subtitle="الفيديوهات الثقافية والأدبية، الأمسيات واللقاءات المصورة."
        headingId="home-videos-heading"
        to={showButton('videos') ? '/videos' : undefined}
        linkLabel={showButton('videos') ? 'عرض الكل' : undefined}
      />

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
          className="ios-tap editorial-lead-card group block ios-card-lg overflow-hidden"
        >
          <div className="grid sm:grid-cols-12 items-stretch">
            <div className="sm:col-span-5 relative aspect-video bg-black overflow-hidden">
              {featuredVideo.cover_image_url ? (
                <EditorialImage
                  src={featuredVideo.cover_image_url}
                  alt={featuredVideo.title}
                  aspectClass="aspect-video"
                  className="w-full h-full"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-surface-subtle">
                  <Film className="w-10 h-10 text-ink-muted" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/95 text-ink flex items-center justify-center shadow-lg">
                  <Play className="w-5 h-5 mr-0.5 fill-current" />
                </span>
              </div>
              {featuredVideo.duration_seconds > 0 && (
                <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono tabular-nums">
                  {formatDuration(featuredVideo.duration_seconds)}
                </span>
              )}
            </div>
            <div className="sm:col-span-7 p-5 sm:p-7 flex flex-col justify-center space-y-2.5">
              <p className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                <span className="editorial-kicker">
                  فيديو مميز
                </span>
                {featuredVideo.category?.name_ar && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-medium text-ink-secondary">{featuredVideo.category.name_ar}</span>
                  </>
                )}
              </p>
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

      {/* Video Cards Horizontal Swipeable Rail */}
      <HorizontalEditorialRail ariaLabel="المرئيات">
        {list.map((vid) => (
          <Link
            key={vid.id}
            to={`/video/${vid.slug}`}
            className="ios-tap editorial-card-hover group ios-card snap-start shrink-0 w-[72vw] sm:w-[42vw] md:w-[31%] lg:w-[27.5%] overflow-hidden flex flex-col"
          >
            <div className="relative aspect-video bg-surface-subtle overflow-hidden">
              {vid.cover_image_url ? (
                <EditorialImage
                  src={vid.cover_image_url}
                  alt={vid.title}
                  aspectClass="aspect-video"
                  className="w-full h-full"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Film className="w-7 h-7 text-ink-muted" />
                </div>
              )}
              <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/92 text-ink flex items-center justify-center shadow-md">
                  <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 mr-0.5 fill-current" />
                </span>
              </div>
              {vid.duration_seconds > 0 && (
                <span className="absolute bottom-1.5 left-1.5 sm:bottom-2 sm:left-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] sm:text-[10px] font-mono tabular-nums">
                  {formatDuration(vid.duration_seconds)}
                </span>
              )}
            </div>

            <div className="p-2.5 sm:p-4 flex-1 flex flex-col gap-1 sm:gap-1.5">
              {vid.category?.name_ar && (
                <p className="text-[10px] sm:text-[11px] font-medium text-accent truncate">
                  {vid.category.name_ar}
                </p>
              )}
              <h3 className="text-[13px] sm:text-[15px] font-bold text-ink group-hover:text-accent transition-colors leading-snug line-clamp-2">
                {vid.title}
              </h3>
              {vid.description && (
                <p className="hidden sm:block text-xs text-ink-muted line-clamp-2 leading-relaxed">
                  {vid.description}
                </p>
              )}
              <div className="mt-auto pt-2 hairline-t flex items-center justify-between gap-1 text-[10px] sm:text-[11px] text-ink-muted">
                <span className="truncate">{formatArabicDate(vid.published_at)}</span>
                {vid.views_count > 0 && (
                  <span className="inline-flex items-center gap-1 tabular-nums shrink-0">
                    <Eye className="w-3 h-3" />
                    <span>{formatNumber(vid.views_count)}</span>
                  </span>
                )}
              </div>
            </div>
          </Link>
        ))}
      </HorizontalEditorialRail>

      {/* Real Most Viewed strip (horizontal rail, rendered only if views_count > 0 exists) */}
      {mostViewed.length > 0 && activeCat === 'all' && videos.length > 3 && (
        <div className="pt-1 space-y-3">
          <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
            <Eye className="w-4 h-4 text-accent" />
            <span>الأكثر مشاهدة</span>
          </h3>
          <HorizontalEditorialRail ariaLabel="الأكثر مشاهدة">
            {mostViewed.map((vid) => (
              <Link
                key={`mv-${vid.id}`}
                to={`/video/${vid.slug}`}
                className="ios-tap ios-card p-2.5 sm:p-3 snap-start shrink-0 w-[68vw] sm:w-[42vw] md:w-[31%] flex items-center gap-2.5 sm:gap-3 group"
              >
                <div className="w-16 sm:w-20 aspect-video rounded-lg overflow-hidden bg-surface-subtle shrink-0 relative">
                  {vid.cover_image_url ? (
                    <img
                      src={vid.cover_image_url}
                      alt={vid.title}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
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
                  <p className="text-[10px] sm:text-[11px] text-ink-muted tabular-nums">
                    {formatNumber(vid.views_count)} مشاهدة
                  </p>
                </div>
              </Link>
            ))}
          </HorizontalEditorialRail>
        </div>
      )}
    </section>
  );
});
