import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Film,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
} from 'lucide-react';
import { fetchAudioWorks } from '../services/contentService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { classifyAudioUrl } from '../lib/mediaMeta';
import { buildRealPlaylists, isPlayableInGlobalPlayer } from '../lib/mediaPlaylists';
import {
  AUDIO_WORK_CATEGORIES,
  audioWorkAttribution,
  audioWorkToPlayerEpisode,
  audioWorkTypeLabel,
  getVisibleAudioWorkVideoUrl,
  hasPlayableAudio,
  type AudioWork,
  type AudioWorkType,
} from '../lib/audioWorksConfig';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { formatSupabaseError } from '../lib/supabase';
import { applyPageSeo, buildBreadcrumbSchema, buildCollectionSchema } from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialImage } from '../components/ui/EditorialImage';
import { AnimatedAudioLogo } from '../components/audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../components/audio/AudioWaveBars';

export function AudioWorksPage() {
  const {
    currentEpisode,
    isPlaying,
    isLoading: audioLoading,
    playEpisode,
    playQueue,
    togglePlay,
  } = useAudioPlayer();

  const [works, setWorks] = useState<AudioWork[]>([]);
  const [activeCategory, setActiveCategory] = useState<'all' | AudioWorkType>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    applyPageSeo({
      title: 'الأغاني والشعر الصوتي',
      description:
        'استمع إلى الأغاني المرخّصة والقصائد الصوتية والشعر الفصيح والشعر الشعبي العراقي والإلقاء والأمسيات الشعرية في مجلة المساحة.',
      path: '/audio',
      keywords: [
        'الأغاني والشعر الصوتي',
        'قصائد صوتية',
        'شعر فصيح مسموع',
        'شعر شعبي عراقي',
        'أمسيات شعرية',
        'مجلة المساحة',
      ],
      jsonLd: [
        buildCollectionSchema(
          'الأغاني والشعر الصوتي',
          'استمع إلى الأغاني المرخّصة والقصائد الصوتية والشعر الفصيح والشعر الشعبي العراقي والإلقاء والأمسيات الشعرية في مجلة المساحة.',
          '/audio'
        ),
        buildBreadcrumbSchema([
          { name: 'الرئيسية', path: '/' },
          { name: 'الأغاني والشعر الصوتي', path: '/audio' },
        ]),
      ],
    });

    setLoading(true);
    setError(null);
    fetchAudioWorks()
      .then((rows) => setWorks(rows))
      .catch((err) => setError(formatSupabaseError(err, 'تعذّر تحميل الأعمال الصوتية حالياً.')))
      .finally(() => setLoading(false));
  }, []);

  const filteredWorks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return works.filter((w) => {
      if (activeCategory !== 'all' && w.work_type !== activeCategory) return false;
      if (q) {
        const hay = `${w.title} ${w.poet_name} ${w.performer_name} ${w.description} ${audioWorkTypeLabel(w.work_type)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [works, activeCategory, search]);

  const playlists = useMemo(() => buildRealPlaylists(works, []), [works]);
  const playableFiltered = useMemo(
    () => filteredWorks.map(audioWorkToPlayerEpisode).filter(isPlayableInGlobalPlayer),
    [filteredWorks]
  );

  const handleCardPlay = (work: AudioWork) => {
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
    const idx = playableFiltered.findIndex((item) => item.id === work.id);
    if (playableFiltered.length > 1 && idx >= 0) {
      const title =
        activeCategory === 'all' ? 'الأغاني والشعر الصوتي' : audioWorkTypeLabel(activeCategory);
      playQueue(playableFiltered, idx, title);
    } else {
      playEpisode(playerEp);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Hero Header */}
      <header className="ios-card p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
            <Music className="w-4 h-4" />
            <span>المكتبة الصوتية الفنية</span>
          </p>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-ink">
            الأغاني والشعر الصوتي
          </h1>
          <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
            مساحة مستقلة للاستماع إلى الأغاني المرخّصة، والقصائد الصوتية، والشعر الفصيح المسموع،
            والشعر الشعبي العراقي، وتسجيلات الإلقاء والأمسيات الشعرية.
          </p>
        </div>

        <div className="relative w-full md:w-72 shrink-0">
          <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالعنوان أو الشاعر أو المؤدي..."
            aria-label="بحث في الأغاني والشعر الصوتي"
            className="w-full min-h-[42px] pr-10 pl-4 rounded-full bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
          />
        </div>
      </header>

      {/* Categories Filter */}
      <nav
        aria-label="تصنيفات الأغاني والشعر الصوتي"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
      >
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`ios-tap px-4 py-2 rounded-full text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors ${
            activeCategory === 'all'
              ? 'bg-accent text-white shadow-sm'
              : 'bg-surface-subtle text-ink-secondary hover:text-ink hairline'
          }`}
        >
          الكل ({works.length})
        </button>
        {AUDIO_WORK_CATEGORIES.map((cat) => {
          const count = works.filter((w) => w.work_type === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`ios-tap px-4 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
                activeCategory === cat.id
                  ? 'bg-accent text-white shadow-sm'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink hairline'
              }`}
            >
              {cat.label}
              {count > 0 && (
                <span className="mr-1.5 text-[11px] font-mono tabular-nums opacity-80">
                  ({count})
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Dynamic Ready Playlists (strictly built from real published works) */}
      {!loading && playlists.length > 0 && activeCategory === 'all' && !search.trim() && (
        <section className="space-y-3" aria-label="قوائم تشغيل جاهزة">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
              <ListMusic className="w-4 h-4 text-accent" />
              <span>قوائم تشغيل متواصلة</span>
            </h2>
            {playableFiltered.length > 1 && (
              <button
                type="button"
                onClick={() => playQueue(playableFiltered, 0, 'جميع الأعمال الصوتية')}
                className="text-xs font-semibold text-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>تشغيل الكل ({playableFiltered.length})</span>
              </button>
            )}
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {playlists.map((pl) => (
              <button
                key={pl.id}
                type="button"
                onClick={() => playQueue(pl.tracks, 0, pl.title)}
                className="ios-tap ios-card p-3.5 min-w-[210px] shrink-0 flex items-center gap-3 text-right hover:shadow-md transition-shadow cursor-pointer"
              >
                <span className="w-10 h-10 rounded-full bg-accent-soft text-accent inline-flex items-center justify-center shrink-0">
                  <Play className="w-4 h-4 mr-0.5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ink truncate">{pl.title}</p>
                  <p className="text-[11px] text-ink-muted truncate">
                    {pl.tracks.length} {pl.tracks.length === 1 ? 'مقطع' : 'مقاطع'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Error State */}
      {error && (
        <div className="ios-card p-5 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300 bg-rose-500/8">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card p-4 space-y-3 animate-pulse">
              <div className="aspect-square rounded-2xl bg-surface-subtle" />
              <div className="h-4 w-2/3 rounded bg-surface-subtle" />
              <div className="h-3 w-1/2 rounded bg-surface-subtle" />
            </div>
          ))}
        </div>
      ) : filteredWorks.length === 0 ? (
        <EmptyState
          icon={<Music className="w-8 h-8" />}
          title={works.length === 0 ? 'لا توجد أعمال صوتية منشورة بعد' : 'لا توجد نتائج مطابقة'}
          description={
            works.length === 0
              ? 'ستظهر هنا الأغاني والقصائد الصوتية والإلقاءات الشعرية فور نشرها من لوحة الإدارة.'
              : 'جرّب تغيير التصنيف أو كلمة البحث لاستعراض أعمال أخرى.'
          }
          actionLabel={works.length > 0 ? 'عرض جميع التصنيفات' : undefined}
          onAction={
            works.length > 0
              ? () => {
                  setActiveCategory('all');
                  setSearch('');
                }
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredWorks.map((work) => {
            const isCurrent = currentEpisode?.id === work.id;
            const isThisPlaying = isCurrent && isPlaying;
            const isThisLoading = isCurrent && audioLoading;
            const hasAudio = hasPlayableAudio(work);
            const visibleVideoUrl = getVisibleAudioWorkVideoUrl(work);
            const attr = audioWorkAttribution(work);

            return (
              <article
                key={work.id}
                className={`ios-card ${
                  work.cover_image_url ? 'overflow-hidden' : 'overflow-visible'
                } flex flex-col transition-all ${
                  isCurrent ? 'ring-2 ring-accent/45' : 'hover:shadow-md'
                }`}
              >
                {/* Cover Art + Direct Play Overlay */}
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
                        size="lg"
                      />
                    </div>
                  )}

                  {/* Category label */}
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-slate-950/65 backdrop-blur-xs text-white text-[11px] font-semibold">
                    {audioWorkTypeLabel(work.work_type)}
                  </span>

                  {isCurrent && !visibleVideoUrl && (
                    <span className="absolute top-3 left-3 px-2 py-1 rounded-full bg-surface/90 backdrop-blur-xs hairline inline-flex items-center">
                      <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                    </span>
                  )}

                  {/* Separate video option ONLY when admin enabled show_video === true */}
                  {visibleVideoUrl && (
                    <Link
                      to={`/audio/${work.slug}`}
                      className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-xs text-white text-[10px] font-semibold hover:bg-accent transition-colors"
                    >
                      <Film className="w-3 h-3" />
                      <span>فيديو</span>
                    </Link>
                  )}

                  {/* Direct Play Button on card */}
                  {hasAudio ? (
                    <button
                      type="button"
                      onClick={() => handleCardPlay(work)}
                      aria-label={isThisPlaying ? `إيقاف ${work.title}` : `تشغيل ${work.title}`}
                      className="ios-tap absolute bottom-3 left-3 w-12 h-12 rounded-full bg-accent hover:bg-accent-hover text-white shadow-lg inline-flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                    >
                      {isThisLoading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : isThisPlaying ? (
                        <Pause className="w-5 h-5" />
                      ) : (
                        <Play className="w-5 h-5 mr-0.5" />
                      )}
                    </button>
                  ) : visibleVideoUrl ? (
                    <Link
                      to={`/audio/${work.slug}`}
                      aria-label={`مشاهدة فيديو ${work.title}`}
                      className="ios-tap absolute bottom-3 left-3 w-12 h-12 rounded-full bg-accent hover:bg-accent-hover text-white shadow-lg inline-flex items-center justify-center transition-transform hover:scale-105"
                    >
                      <Film className="w-5 h-5" />
                    </Link>
                  ) : null}
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <Link
                    to={`/audio/${work.slug}`}
                    className="text-base font-bold text-ink hover:text-accent transition-colors line-clamp-2"
                  >
                    {work.title}
                  </Link>

                  {attr && <p className="text-xs font-medium text-ink-secondary line-clamp-1">{attr}</p>}

                  {work.description && (
                    <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                      {work.description}
                    </p>
                  )}

                  <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-[11px] text-ink-muted hairline-t">
                    <span>{formatArabicDate(work.published_at)}</span>
                    <div className="flex items-center gap-3">
                      {work.duration_seconds > 0 && (
                        <span className="font-mono tabular-nums">
                          {formatDuration(work.duration_seconds)}
                        </span>
                      )}
                      <Link
                        to={`/audio/${work.slug}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        التفاصيل
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
