import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  Film,
  Headphones,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  fetchPodcastEpisodeBySlug,
  fetchPodcastEpisodes,
  peekPodcastEpisodeBySlug,
} from '../services/contentService';
import { fetchUserPodcastState, toggleSaveEpisode } from '../services/interactionService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import { classifyAudioUrl, getMediaExtraMeta, parseKeywords } from '../lib/mediaMeta';
import { getVisiblePodcastVideoUrl, isPodcastPlayableInAudioPlayer } from '../lib/podcastMeta';
import {
  formatArabicDate,
  formatDuration,
  isEditorOrHigher,
} from '../lib/utils';
import { applyPageSeo, buildPodcastEpisodeSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { ShareButtons } from '../components/ui/ShareButtons';
import { AlmasahaVideoPlayer } from '../components/media/AlmasahaVideoPlayer';
import { AnimatedAudioLogo } from '../components/audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../components/audio/AudioWaveBars';
import { getExternalPlatformLabel } from '../lib/mediaMeta';
import { EditorialSectionHeader } from '../components/editorial/EditorialCard';
import type { PodcastEpisode } from '../types/database';

export function PodcastEpisodeDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const isPreviewRequested = searchParams.get('preview') === '1';
  const { user, role } = useAuth();
  const { toast } = useToast();
  const {
    currentEpisode,
    isPlaying,
    isLoading: audioLoading,
    error: audioError,
    currentTime,
    duration,
    volume,
    playEpisode,
    togglePlay,
    retryAudio,
    seek,
    skip,
    setVolume,
  } = useAudioPlayer();

  const videoSectionRef = useRef<HTMLDivElement | null>(null);
  const canPreviewDraft = isPreviewRequested && isEditorOrHigher(role);
  const cachedEp = slug && !canPreviewDraft ? peekPodcastEpisodeBySlug(slug) : undefined;

  const [episode, setEpisode] = useState<PodcastEpisode | null>(() => cachedEp ?? null);
  const [related, setRelated] = useState<PodcastEpisode[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !cachedEp);
  const [videoExpanded, setVideoExpanded] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const nextCached = !canPreviewDraft ? peekPodcastEpisodeBySlug(slug) : undefined;
    if (nextCached) {
      setEpisode(nextCached);
      setLoading(false);
    } else {
      setEpisode(null);
      setRelated([]);
      setLoading(true);
    }
    fetchPodcastEpisodeBySlug(slug, { allowUnpublished: canPreviewDraft })
      .then((ep) => {
        if (!active) return;
        setEpisode(ep);
        if (ep) {
          const meta = getMediaExtraMeta('episode', ep.slug || ep.id);
          applyPageSeo({
            title: meta.seo_title || `${ep.title} | بودكاست المساحة`,
            description:
              meta.seo_description ||
              ep.description ||
              `استمع إلى حلقة «${ep.title}» من بودكاست مجلة المساحة.`,
            path: `/podcast/${ep.slug}`,
            image: ep.cover_image_url || ep.show?.cover_image_url,
            keywords: parseKeywords(meta.seo_keywords),
            noindex: !ep.is_published,
            jsonLd: ep.is_published ? buildPodcastEpisodeSchema(ep) : null,
          });
          fetchPodcastEpisodes(ep.show_id)
            .then((all) => {
              if (active) setRelated(all.filter((r) => r.id !== ep.id).slice(0, 4));
            })
            .catch(() => {
              if (active) setRelated([]);
            });
        } else {
          applyPageSeo({
            title: 'الحلقة غير موجودة',
            path: `/podcast/${slug}`,
            noindex: true,
          });
        }
      })
      .catch(() => {
        if (active && !nextCached) setEpisode(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, canPreviewDraft]);

  useEffect(() => {
    if (user && isSupabaseConfigured) {
      fetchUserPodcastState(user.id)
        .then((st) => setSavedIds(st.savedEpisodeIds))
        .catch(() => undefined);
    }
  }, [user]);

  const handleSave = async () => {
    if (!episode) return;
    if (!isSupabaseConfigured || !user) {
      toast('سجّل دخولك لحفظ الحلقات في مكتبتك.', 'info');
      return;
    }
    const isSaved = savedIds.includes(episode.id);
    try {
      const next = await toggleSaveEpisode(episode.id, user.id, isSaved);
      setSavedIds((prev) => (next ? [...prev, episode.id] : prev.filter((id) => id !== episode.id)));
      toast(next ? 'حُفظت الحلقة للاستماع لاحقاً.' : 'أُزيلت الحلقة من المحفوظات.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر التحديث.'), 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6 animate-pulse" aria-busy="true">
        <div className="h-4 w-32 rounded bg-surface-subtle" />
        <div className="ios-card-lg p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row gap-6 items-start">
            <div className="w-full max-w-[240px] aspect-square rounded-2xl bg-surface-subtle shrink-0 mx-auto md:mx-0" />
            <div className="flex-1 w-full space-y-3">
              <div className="h-3.5 w-48 rounded bg-surface-subtle" />
              <div className="h-9 w-4/5 rounded bg-surface-subtle" />
              <div className="h-4 w-full rounded bg-surface-subtle" />
              <div className="h-4 w-2/3 rounded bg-surface-subtle" />
            </div>
          </div>
          <div className="h-24 w-full rounded-2xl bg-surface-subtle" />
        </div>
      </div>
    );
  }

  if (!episode) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">الحلقة غير موجودة</h1>
        <p className="text-sm text-ink-muted">قد تكون الحلقة غير منشورة بعد أو تم تغيير رابطها.</p>
        <Link to="/podcasts" className="text-sm text-accent hover:underline inline-flex items-center gap-1.5">
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى البودكاست</span>
        </Link>
      </div>
    );
  }

  const meta = getMediaExtraMeta('episode', episode.slug || episode.id);
  const hasDirectAudio = isPodcastPlayableInAudioPlayer(episode);
  const sourceKind = classifyAudioUrl(episode.audio_url);
  const isExternalOnly =
    sourceKind === 'soundcloud' || sourceKind === 'spotify' || sourceKind === 'youtube';
  const visibleVideoUrl = getVisiblePodcastVideoUrl(episode);
  const isActive = currentEpisode?.id === episode.id;
  const activeTime = isActive ? currentTime : 0;
  const activeDuration =
    (isActive && duration > 0 ? duration : episode.duration_seconds) || 0;
  const progressMax = Math.max(1, activeDuration);
  const progressPct = Math.min(100, Math.max(0, (activeTime / progressMax) * 100));
  const volumePct = Math.min(100, Math.max(0, volume * 100));
  const coverSrc = episode.cover_image_url || episode.show?.cover_image_url || null;
  const saved = savedIds.includes(episode.id);

  const handleOpenVideo = () => {
    setVideoExpanded(true);
    setTimeout(() => {
      videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-10 animate-soft-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/podcasts" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1.5">
          <ArrowRight className="w-3.5 h-3.5" />
          <span>العودة إلى البودكاست</span>
        </Link>
        {!episode.is_published && (
          <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 text-xs font-semibold">
            معاينة مسودة — لا تظهر للزوار
          </span>
        )}
      </div>

      {/* Main Episode Card & Player */}
      <article className="ios-card-lg p-6 sm:p-8 space-y-6">
        <div className="flex flex-col md:flex-row gap-6 items-start">
          <div className="w-full max-w-[240px] shrink-0 mx-auto md:mx-0">
            <EditorialImage
              src={coverSrc}
              alt={meta.cover_alt || episode.title}
              aspectClass="aspect-square"
              className="rounded-2xl"
            />
            {meta.cover_caption && (
              <p className="mt-2 text-[11px] text-ink-muted text-center">{meta.cover_caption}</p>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span className="text-accent font-semibold">
                {episode.show?.title || 'بودكاست المساحة'}
              </span>
              {episode.episode_number && (
                <>
                  <span>·</span>
                  <span>الحلقة {episode.episode_number}</span>
                </>
              )}
              <span>·</span>
              <span>{formatArabicDate(episode.published_at)}</span>
              {episode.duration_seconds > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums">
                    {formatDuration(episode.duration_seconds)}
                  </span>
                </>
              )}
            </div>

            <h1 className="font-display text-2xl sm:text-4xl font-bold text-ink leading-tight">
              {episode.title}
            </h1>

            {meta.subtitle && (
              <p className="text-base sm:text-lg text-ink-secondary font-medium leading-relaxed">
                {meta.subtitle}
              </p>
            )}

            {episode.show?.host_name && (
              <p className="text-xs text-ink-muted">
                تقديم: <strong className="text-ink">{episode.show.host_name}</strong>
              </p>
            )}

            {episode.description && (
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed whitespace-pre-line">
                {episode.description}
              </p>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSave}
                className="ios-tap h-9 px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                {saved ? <BookmarkCheck className="w-4 h-4 text-accent" /> : <Bookmark className="w-4 h-4" />}
                <span>{saved ? 'محفوظة في مكتبتي' : 'حفظ للاستماع لاحقاً'}</span>
              </button>
              {visibleVideoUrl && (
                <button
                  type="button"
                  onClick={handleOpenVideo}
                  className="ios-tap h-9 px-4 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Film className="w-4 h-4 text-accent" />
                  <span>مشاهدة الفيديو</span>
                </button>
              )}
            </div>
            <div className="pt-2">
              <ShareButtons
                title={episode.title}
                description={episode.description}
                path={`/podcast/${episode.slug}`}
                label="مشاركة:"
              />
            </div>
          </div>
        </div>

        {/* Branded Audio-Only Player Section */}
        {hasDirectAudio ? (
          <div className="pt-5 hairline-t space-y-4">
            {isExternalOnly ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-surface-subtle/75 hairline space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
                  <div className="inline-flex items-center gap-2.5">
                    <AudioWaveBars isPlaying={isActive && isPlaying} variant="compact" />
                    <span className="text-xs font-semibold text-accent">
                      المشغّل الدائم · تضمين رسمي ({getExternalPlatformLabel(sourceKind)})
                    </span>
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    {isActive
                      ? 'مفتوح في المشغّل الثابت أسفل الشاشة'
                      : 'يستمر أثناء التنقّل بين الصفحات'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <AnimatedAudioLogo
                    logoId={episode.player_logo_id}
                    isPlaying={isActive && isPlaying}
                    size="md"
                    className="shrink-0 mx-auto sm:mx-0"
                  />
                  <div className="flex-1 space-y-2.5 text-center sm:text-right">
                    <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                      {episode.allow_official_embed === false
                        ? 'تم إيقاف التضمين الرسمي لهذه الحلقة من قِبل الإدارة. يمكنك فتحها في مصدرها الأصلي للاستماع.'
                        : isActive
                        ? 'تُعرض هذه الحلقة الآن داخل المشغّل الرسمي الثابت أسفل الشاشة ليبقى الصوت مستمراً أثناء تنقّلك بين صفحات المجلة.'
                        : `اضغط لتشغيل الحلقة مباشرة داخل المشغّل الرسمي الثابت أسفل الشاشة (${getExternalPlatformLabel(sourceKind)}) دون الحاجة لمغادرة الصفحة.`}
                    </p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      {episode.allow_official_embed !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isActive && sourceKind === 'soundcloud') {
                              togglePlay();
                            } else {
                              playEpisode(episode);
                            }
                          }}
                          className="ios-tap h-10 px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          {isActive && isPlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>إيقاف مؤقت</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 mr-0.5" />
                              <span>
                                {isActive && sourceKind !== 'soundcloud'
                                  ? 'إعادة التحميل في المشغّل الدائم'
                                  : 'تشغيل في المشغّل الدائم'}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                      {episode.show_source_link !== false && (
                        <a
                          href={episode.audio_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ios-tap h-10 px-4 rounded-full bg-surface hover:bg-surface-subtle hairline text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>فتح في المصدر الأصلي</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
            <div className="p-4 sm:p-5 rounded-2xl bg-surface-subtle/75 hairline space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 hairline-b">
                <div className="inline-flex items-center gap-2.5">
                  <AudioWaveBars isPlaying={isActive && isPlaying} variant="compact" />
                  <span className="text-xs font-semibold text-accent">
                    مشغّل المساحة الصوتي
                  </span>
                </div>
                <span className="text-[11px] text-ink-muted">
                  {isActive && isPlaying ? 'يستمر أثناء التصفح' : 'تشغيل صوتي مباشر'}
                </span>
              </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="flex items-center gap-3 shrink-0">
                    <AnimatedAudioLogo
                      logoId={episode.player_logo_id}
                      isPlaying={isActive && isPlaying}
                      size="md"
                    />
                    <button
                      type="button"
                      onClick={() => (isActive ? togglePlay() : playEpisode(episode))}
                      aria-label={isActive && isPlaying ? 'إيقاف مؤقت' : 'تشغيل الحلقة'}
                      className="ios-tap w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer shadow-sm"
                    >
                      {isActive && audioLoading ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : isActive && isPlaying ? (
                        <Pause className="w-6 h-6" />
                      ) : (
                        <Play className="w-6 h-6 mr-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex-1 w-full min-w-0 space-y-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (isActive ? skip(15) : playEpisode(episode))}
                        aria-label="تقديم 15 ثانية"
                        className="ios-tap p-1.5 rounded-full text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {formatDuration(activeTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={progressMax}
                        value={Math.min(activeTime, progressMax)}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          if (!isActive) playEpisode(episode);
                          seek(next);
                        }}
                        aria-label="شريط تقدم الصوت"
                        style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
                        className="almasaha-range flex-1"
                      />
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {formatDuration(activeDuration)}
                      </span>
                      <button
                        type="button"
                        onClick={() => (isActive ? skip(-15) : playEpisode(episode))}
                        aria-label="تأخير 15 ثانية"
                        className="ios-tap p-1.5 rounded-full text-ink-muted hover:text-ink hover:bg-surface cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-ink-muted">
                        {isActive && isPlaying ? 'جارٍ التشغيل الآن' : 'اضغط للتشغيل والاستماع'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVolume(volume > 0 ? 0 : 0.85)}
                          aria-label={volume > 0 ? 'كتم الصوت' : 'تشغيل الصوت'}
                          className="text-ink-muted hover:text-ink cursor-pointer"
                        >
                          {volume === 0 ? (
                            <VolumeX className="w-4 h-4" />
                          ) : (
                            <Volume2 className="w-4 h-4" />
                          )}
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={volume}
                          onChange={(e) => setVolume(Number(e.target.value))}
                          aria-label="مستوى الصوت"
                          style={{ '--range-pct': `${volumePct}%` } as CSSProperties}
                          className="almasaha-range w-20 sm:w-28"
                        />
                      </div>
                    </div>
                  </div>
                </div>

              {isActive && audioError && (
                <div className="p-3 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{audioError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={retryAudio}
                    className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إعادة المحاولة</span>
                  </button>
                </div>
              )}
            </div>
            )}
          </div>
        ) : !visibleVideoUrl ? (
          <div className="pt-5 hairline-t">
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs sm:text-sm text-amber-900 dark:text-amber-100 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                لا يوجد ملف صوتي مباشر مرفق لهذه الحلقة حالياً، كما أن عرض الفيديو معطّل من قِبل الإدارة.
              </span>
            </div>
          </div>
        ) : null}

        {/* Separate Optional Video Section (rendered ONLY when show_video === true) */}
        {visibleVideoUrl && (
          <div ref={videoSectionRef} className="pt-5 hairline-t space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <Film className="w-4 h-4 text-accent" />
                <span>عرض الفيديو المرفق</span>
              </h2>
              {hasDirectAudio && (
                <button
                  type="button"
                  onClick={() => setVideoExpanded((v) => !v)}
                  className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                >
                  {videoExpanded ? 'إخفاء قسم الفيديو' : 'مشاهدة الفيديو'}
                </button>
              )}
            </div>

            {(!hasDirectAudio || videoExpanded) && (
              <AlmasahaVideoPlayer
                videoUrl={visibleVideoUrl}
                title={episode.title}
                posterUrl={coverSrc}
                subtitle={episode.show?.host_name || episode.show?.title || undefined}
              />
            )}
          </div>
        )}

        {episode.show_source_link !== false && (meta.source_name || meta.source_url) && (
          <div className="pt-4 hairline-t flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>المصدر:</span>
            {meta.source_url ? (
              <a
                href={meta.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent hover:underline"
              >
                {meta.source_name || meta.source_url}
              </a>
            ) : (
              <span className="font-semibold text-ink">{meta.source_name}</span>
            )}
          </div>
        )}
      </article>

      {/* Related episodes */}
      {related.length > 0 && (
        <section className="space-y-5">
          <EditorialSectionHeader
            kicker="المزيد من البرنامج"
            title="حلقات أخرى من البرنامج"
          />
          <div className="grid sm:grid-cols-2 gap-4">
            {related.map((ep) => (
              <Link
                key={ep.id}
                to={`/podcast/${ep.slug}`}
                className="ios-tap editorial-card-hover ios-card p-4 flex items-center gap-4 group"
              >
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-surface-subtle shrink-0 hairline flex items-center justify-center">
                  {ep.cover_image_url || ep.show?.cover_image_url ? (
                    <img
                      src={ep.cover_image_url || ep.show?.cover_image_url || ''}
                      alt={ep.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Headphones className="w-6 h-6 text-ink-muted" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] text-ink-muted">
                    {formatArabicDate(ep.published_at)} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatDuration(ep.duration_seconds)}
                    </span>
                  </p>
                  <h3 className="text-sm font-bold text-ink group-hover:text-accent transition-colors line-clamp-2">
                    {ep.title}
                  </h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
