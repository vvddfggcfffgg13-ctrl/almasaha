import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Calendar,
  ExternalLink,
  Film,
  Loader2,
  Mic2,
  Music,
  Pause,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  fetchAudioWorkBySlug,
  fetchAudioWorks,
  peekAudioWorkBySlug,
} from '../services/contentService';
import { fetchUserPodcastState, toggleSaveEpisode } from '../services/interactionService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import {
  audioWorkAttribution,
  audioWorkToPlayerEpisode,
  audioWorkTypeLabel,
  getVisibleAudioWorkVideoUrl,
  hasPlayableAudio,
  type AudioWork,
} from '../lib/audioWorksConfig';
import { classifyAudioUrl } from '../lib/mediaMeta';
import {
  formatArabicDate,
  formatDuration,
  isEditorOrHigher,
} from '../lib/utils';
import { applyPageSeo, buildAudioWorkSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import { ShareButtons } from '../components/ui/ShareButtons';
import { AlmasahaVideoPlayer } from '../components/media/AlmasahaVideoPlayer';
import { AnimatedAudioLogo } from '../components/audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../components/audio/AudioWaveBars';
import { getExternalPlatformLabel } from '../lib/mediaMeta';
import { EditorialSectionHeader } from '../components/editorial/EditorialCard';

export function AudioWorkDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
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
  const cachedWork = slug && !canPreviewDraft ? peekAudioWorkBySlug(slug) : undefined;

  const [work, setWork] = useState<AudioWork | null>(() => cachedWork ?? null);
  const [related, setRelated] = useState<AudioWork[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !cachedWork);
  const [videoExpanded, setVideoExpanded] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const nextCached = !canPreviewDraft ? peekAudioWorkBySlug(slug) : undefined;
    if (nextCached) {
      setWork(nextCached);
      setLoading(false);
    } else {
      setWork(null);
      setRelated([]);
      setLoading(true);
    }
    fetchAudioWorkBySlug(slug, { allowUnpublished: canPreviewDraft })
      .then((item) => {
        if (!active) return;
        setWork(item);
        if (item) {
          const attr = audioWorkAttribution(item);
          applyPageSeo({
            title: `${item.title} | الأغاني والشعر الصوتي`,
            description:
              item.description ||
              `استمع إلى «${item.title}»${attr ? ` — ${attr}` : ''} في قسم الأغاني والشعر الصوتي بمجلة المساحة.`,
            path: `/audio/${item.slug}`,
            image: item.cover_image_url,
            noindex: !item.is_published,
            jsonLd: item.is_published ? buildAudioWorkSchema(item) : null,
          });

          fetchAudioWorks(item.work_type)
            .then((sameType) => {
              if (!active) return;
              const filtered = sameType.filter((r) => r.id !== item.id);
              if (filtered.length >= 3) {
                setRelated(filtered.slice(0, 4));
              } else {
                fetchAudioWorks()
                  .then((all) => {
                    if (active) setRelated(all.filter((r) => r.id !== item.id).slice(0, 4));
                  })
                  .catch(() => {
                    if (active) setRelated(filtered);
                  });
              }
            })
            .catch(() => {
              if (active) setRelated([]);
            });
        } else {
          applyPageSeo({
            title: 'العمل الصوتي غير موجود',
            path: `/audio/${slug}`,
            noindex: true,
          });
        }
      })
      .catch(() => {
        if (active && !nextCached) setWork(null);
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
    } else {
      setSavedIds([]);
    }
  }, [user]);

  const handleSave = async () => {
    if (!work) return;
    if (!isSupabaseConfigured || !user) {
      toast('سجّل دخولك لحفظ الأعمال الصوتية في مكتبتك.', 'info');
      return;
    }
    const isSaved = savedIds.includes(work.id);
    try {
      const next = await toggleSaveEpisode(work.id, user.id, isSaved);
      setSavedIds((prev) => (next ? [...prev, work.id] : prev.filter((id) => id !== work.id)));
      toast(next ? 'حُفظ العمل الصوتي في مكتبتك.' : 'أُزيل العمل الصوتي من مكتبتك.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث المحفوظات.'), 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 animate-pulse" aria-busy="true">
        <div className="h-4 w-40 rounded bg-surface-subtle" />
        <div className="ios-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row gap-6 items-start">
            <div className="w-full sm:w-52 aspect-square rounded-2xl bg-surface-subtle shrink-0" />
            <div className="flex-1 w-full space-y-3">
              <div className="h-6 w-28 rounded-full bg-surface-subtle" />
              <div className="h-8 w-4/5 rounded bg-surface-subtle" />
              <div className="h-4 w-1/2 rounded bg-surface-subtle" />
              <div className="h-4 w-2/3 rounded bg-surface-subtle" />
            </div>
          </div>
          <div className="h-24 w-full rounded-2xl bg-surface-subtle" />
        </div>
      </div>
    );
  }

  if (!work) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <EmptyState
          icon={<Music className="w-8 h-8" />}
          title="العمل الصوتي غير موجود"
          description="ربما لم يُنشر هذا العمل بعد أو أن الرابط غير صحيح."
          actionLabel="العودة إلى الأغاني والشعر الصوتي"
          actionTo="/audio"
        />
      </div>
    );
  }

  const hasAudio = hasPlayableAudio(work);
  const sourceKind = classifyAudioUrl(work.audio_url);
  const isExternalOnly =
    sourceKind === 'soundcloud' || sourceKind === 'spotify' || sourceKind === 'youtube';
  const visibleVideoUrl = getVisibleAudioWorkVideoUrl(work);
  const isCurrent = currentEpisode?.id === work.id;
  const isThisPlaying = isCurrent && isPlaying;
  const isThisLoading = isCurrent && audioLoading;
  const displayTime = isCurrent ? currentTime : 0;
  const displayDuration = (isCurrent ? duration : 0) || work.duration_seconds || 0;
  const progressMax = Math.max(1, displayDuration);
  const progressPct = Math.min(100, Math.max(0, (displayTime / progressMax) * 100));
  const volumePct = Math.min(100, Math.max(0, volume * 100));

  const handlePrimaryPlay = () => {
    if (!hasAudio) return;
    if (isCurrent) {
      togglePlay();
    } else {
      playEpisode(audioWorkToPlayerEpisode(work));
    }
  };

  const handleOpenVideo = () => {
    setVideoExpanded(true);
    setTimeout(() => {
      videoSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const isSaved = savedIds.includes(work.id);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Back breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/audio"
          className="ios-tap inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-ink-secondary hover:text-accent transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
          <span>الأغاني والشعر الصوتي</span>
        </Link>

        <button
          type="button"
          onClick={handleSave}
          className="ios-tap min-h-[36px] px-3.5 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          {isSaved ? <BookmarkCheck className="w-4 h-4 text-accent" /> : <Bookmark className="w-4 h-4" />}
          <span>{isSaved ? 'محفوظ في مكتبتي' : 'حفظ في المكتبة'}</span>
        </button>
      </div>

      {/* Draft preview banner */}
      {!work.is_published && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-3.5 flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-100">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>وضع معاينة المسودة — هذا العمل غير ظاهر للزوار حالياً.</span>
        </div>
      )}

      {/* Main Card */}
      <article className="ios-card overflow-hidden">
        <div className="p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-start">
          {/* Cover */}
          <div className="w-full sm:w-52 aspect-square rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0">
            {work.cover_image_url ? (
              <EditorialImage
                src={work.cover_image_url}
                alt={work.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-accent/15 to-surface-subtle">
                <Music className="w-14 h-14 text-accent/55" />
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-accent-soft text-accent text-xs font-semibold">
                {audioWorkTypeLabel(work.work_type)}
              </span>
              {visibleVideoUrl && (
                <button
                  type="button"
                  onClick={handleOpenVideo}
                  className="ios-tap inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-subtle hover:bg-surface hairline text-ink text-xs font-semibold cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5 text-accent" />
                  <span>مشاهدة الفيديو</span>
                </button>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink leading-snug">
              {work.title}
            </h1>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-secondary">
              {work.poet_name && (
                <p className="inline-flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-accent shrink-0" />
                  <span>
                    الشاعر: <strong className="text-ink font-semibold">{work.poet_name}</strong>
                  </span>
                </p>
              )}
              {work.performer_name && (
                <p className="inline-flex items-center gap-2">
                  <Mic2 className="w-4 h-4 text-accent shrink-0" />
                  <span>
                    المؤدي: <strong className="text-ink font-semibold">{work.performer_name}</strong>
                  </span>
                </p>
              )}
              {work.composer_name && (
                <p className="inline-flex items-center gap-2">
                  <Music className="w-4 h-4 text-accent shrink-0" />
                  <span>
                    الملحن: <strong className="text-ink font-semibold">{work.composer_name}</strong>
                  </span>
                </p>
              )}
              {work.guest_name && (
                <p className="inline-flex items-center gap-2">
                  <UserRound className="w-4 h-4 text-accent shrink-0" />
                  <span>
                    بمشاركة: <strong className="text-ink font-semibold">{work.guest_name}</strong>
                  </span>
                </p>
              )}
              {work.production_year && (
                <p className="inline-flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-accent shrink-0" />
                  <span className="font-mono tabular-nums">
                    إنتاج: <strong className="text-ink font-semibold">{work.production_year}</strong>
                  </span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
              <span>تاريخ النشر: {formatArabicDate(work.published_at)}</span>
              {work.duration_seconds > 0 && (
                <span className="font-mono tabular-nums">
                  المدة: {formatDuration(work.duration_seconds)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Branded Audio-Only Player Section */}
        <div className="px-6 sm:px-8 pb-6 sm:pb-8 space-y-5">
          {hasAudio ? (
            isExternalOnly ? (
              <div className="rounded-2xl bg-surface-subtle/80 hairline p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
                  <div className="inline-flex items-center gap-2.5">
                    <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                    <span className="text-xs font-semibold text-accent">
                      المشغّل الدائم · تضمين رسمي ({getExternalPlatformLabel(sourceKind)})
                    </span>
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    {isCurrent
                      ? 'مفتوح في المشغّل الثابت أسفل الشاشة'
                      : 'يستمر أثناء التنقّل بين الصفحات'}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                  <AnimatedAudioLogo
                    logoId={work.player_logo_id}
                    isPlaying={isThisPlaying}
                    size="md"
                    className="shrink-0 mx-auto sm:mx-0"
                  />
                  <div className="flex-1 space-y-2.5 text-center sm:text-right">
                    <p className="text-xs sm:text-sm text-ink-secondary leading-relaxed">
                      {work.allow_official_embed === false
                        ? 'تم إيقاف التضمين الرسمي لهذا العمل من قِبل الإدارة. يمكنك فتحه في مصدره الأصلي للاستماع.'
                        : isCurrent
                        ? 'يعرض هذا العمل الآن داخل المشغّل الرسمي الثابت أسفل الشاشة ليبقى الصوت مستمراً أثناء تنقّلك بين صفحات المجلة.'
                        : `اضغط لتشغيل العمل مباشرة داخل المشغّل الرسمي الثابت أسفل الشاشة (${getExternalPlatformLabel(sourceKind)}) دون الحاجة لمغادرة الصفحة.`}
                    </p>
                    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
                      {work.allow_official_embed !== false && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isCurrent && sourceKind === 'soundcloud') {
                              togglePlay();
                            } else {
                              playEpisode(audioWorkToPlayerEpisode(work));
                            }
                          }}
                          className="ios-tap h-10 px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          {isThisPlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>إيقاف مؤقت</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 mr-0.5" />
                              <span>
                                {isCurrent && sourceKind !== 'soundcloud'
                                  ? 'إعادة التحميل في المشغّل الدائم'
                                  : 'تشغيل في المشغّل الدائم'}
                              </span>
                            </>
                          )}
                        </button>
                      )}
                      {work.show_source_link !== false && (
                        <a
                          href={work.audio_url}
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
            <div className="rounded-2xl bg-surface-subtle/80 hairline p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 hairline-b">
                <div className="inline-flex items-center gap-2.5">
                  <AudioWaveBars isPlaying={isThisPlaying} variant="compact" />
                  <span className="text-xs font-semibold text-accent">
                    مشغّل المساحة الصوتي
                  </span>
                </div>
                <span className="text-[11px] text-ink-muted">
                  {isThisPlaying ? 'يستمر أثناء التصفح' : 'تشغيل صوتي مباشر'}
                </span>
              </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="flex items-center gap-3 shrink-0">
                    <AnimatedAudioLogo
                      logoId={work.player_logo_id}
                      isPlaying={isThisPlaying}
                      size="md"
                    />
                    <button
                      type="button"
                      onClick={handlePrimaryPlay}
                      aria-label={isThisPlaying ? 'إيقاف مؤقت' : 'تشغيل العمل'}
                      className="ios-tap w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer shadow-md"
                    >
                      {isThisLoading ? (
                        <Loader2 className="w-6 h-6 animate-spin" />
                      ) : isThisPlaying ? (
                        <Pause className="w-6 h-6" />
                      ) : (
                        <Play className="w-6 h-6 mr-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="flex-1 w-full min-w-0 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isCurrent}
                        onClick={() => skip(15)}
                        aria-label="تقديم 15 ثانية"
                        className="text-ink-muted hover:text-ink disabled:opacity-40 cursor-pointer p-1"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {formatDuration(displayTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={progressMax}
                        value={Math.min(displayTime, progressMax)}
                        onChange={(e) => {
                          if (!isCurrent) {
                            playEpisode(audioWorkToPlayerEpisode(work));
                          } else {
                            seek(Number(e.target.value));
                          }
                        }}
                        aria-label="شريط تقدم الصوت"
                        style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
                        className="almasaha-range flex-1"
                      />
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {formatDuration(displayDuration)}
                      </span>
                      <button
                        type="button"
                        disabled={!isCurrent}
                        onClick={() => skip(-15)}
                        aria-label="تأخير 15 ثانية"
                        className="text-ink-muted hover:text-ink disabled:opacity-40 cursor-pointer p-1"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-ink-muted">
                        {isThisPlaying ? 'جارٍ التشغيل الآن...' : 'اضغط تشغيل للاستماع'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setVolume(volume > 0 ? 0 : 0.85)}
                          aria-label={volume > 0 ? 'كتم الصوت' : 'إعادة الصوت'}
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
                          className="almasaha-range w-20 sm:w-24"
                        />
                      </div>
                    </div>
                  </div>
                </div>

              {isCurrent && audioError && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-100 text-xs">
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
            )
          ) : !visibleVideoUrl ? (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center gap-2.5 text-xs sm:text-sm text-amber-900 dark:text-amber-100">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                لا يوجد ملف صوتي مباشر مرفق لهذا العمل حالياً، كما أن عرض الفيديو معطّل من قِبل الإدارة.
              </span>
            </div>
          ) : null}

          {/* Separate Optional Video Section (rendered ONLY when show_video === true) */}
          {visibleVideoUrl && (
            <div ref={videoSectionRef} className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                  <Film className="w-4 h-4 text-accent" />
                  <span>عرض الفيديو المرفق</span>
                </h2>
                {hasAudio && (
                  <button
                    type="button"
                    onClick={() => setVideoExpanded((v) => !v)}
                    className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                  >
                    {videoExpanded ? 'إخفاء قسم الفيديو' : 'مشاهدة الفيديو'}
                  </button>
                )}
              </div>

              {(!hasAudio || videoExpanded) && (
                <AlmasahaVideoPlayer
                  videoUrl={visibleVideoUrl}
                  title={work.title}
                  posterUrl={work.cover_image_url}
                  subtitle={audioWorkAttribution(work) || audioWorkTypeLabel(work.work_type)}
                />
              )}
            </div>
          )}
        </div>

        {/* Description, Lyrics, Share & Source Attribution */}
        <div className="px-6 sm:px-8 pb-8 pt-5 hairline-t space-y-5">
          {work.description && (
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-ink">عن العمل</h2>
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed whitespace-pre-line">
                {work.description}
              </p>
            </div>
          )}

          {work.lyrics && (
            <div className="space-y-2 p-5 rounded-2xl bg-surface-subtle/60 hairline">
              <h2 className="text-sm font-bold text-ink">الكلمات / النص الشعري</h2>
              <p className="font-poem text-base sm:text-lg text-ink leading-[2.1] whitespace-pre-line">
                {work.lyrics}
              </p>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <ShareButtons
              title={work.title}
              description={work.description || audioWorkAttribution(work)}
              path={`/audio/${work.slug}`}
              label="مشاركة العمل:"
            />
          </div>

          {work.show_source_link !== false && (work.source_name || work.source_url) && (
            <div className="pt-3 hairline-t flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>المصدر:</span>
              {work.source_url ? (
                <a
                  href={work.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-accent hover:underline"
                >
                  {work.source_name || work.source_url}
                </a>
              ) : (
                <span className="font-semibold text-ink">{work.source_name}</span>
              )}
            </div>
          )}
        </div>
      </article>

      {/* Related Works */}
      {related.length > 0 && (
        <section className="space-y-5">
          <EditorialSectionHeader
            kicker="استماع متصل"
            title="أعمال ذات صلة"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {related.map((item) => {
              const attr = audioWorkAttribution(item);
              const isRelCurrent = currentEpisode?.id === item.id;
              const isRelPlaying = isRelCurrent && isPlaying;
              return (
                <div
                  key={item.id}
                  className="ios-card editorial-card-hover p-3.5 flex items-center gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!hasPlayableAudio(item)) {
                        navigate(`/audio/${item.slug}`);
                        return;
                      }
                      const relKind = classifyAudioUrl(item.audio_url);
                      if (relKind === 'soundcloud' && isRelCurrent) {
                        togglePlay();
                        return;
                      }
                      if (isRelCurrent && relKind !== 'spotify' && relKind !== 'youtube') {
                        togglePlay();
                      } else {
                        playEpisode(audioWorkToPlayerEpisode(item));
                      }
                    }}
                    aria-label={isRelPlaying ? `إيقاف ${item.title}` : `تشغيل ${item.title}`}
                    className="ios-tap w-12 h-12 rounded-xl overflow-hidden bg-surface-subtle hairline relative shrink-0 cursor-pointer flex items-center justify-center group"
                  >
                    {item.cover_image_url ? (
                      <img
                        src={item.cover_image_url}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Music className="w-5 h-5 text-accent/60" />
                    )}
                    <span className="absolute inset-0 bg-slate-950/40 flex items-center justify-center text-white opacity-90 group-hover:opacity-100">
                      {isRelPlaying ? (
                        <Pause className="w-4 h-4" />
                      ) : (
                        <Play className="w-4 h-4 mr-0.5" />
                      )}
                    </span>
                  </button>

                  <Link to={`/audio/${item.slug}`} className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-bold text-ink truncate hover:text-accent transition-colors">
                      {item.title}
                    </p>
                    <p className="text-xs text-ink-muted truncate">
                      {attr || audioWorkTypeLabel(item.work_type)}
                    </p>
                  </Link>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
