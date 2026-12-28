import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  Copy,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
} from 'lucide-react';
import { fetchPodcastEpisodeBySlug, fetchPodcastEpisodes } from '../services/contentService';
import { fetchUserPodcastState, toggleSaveEpisode } from '../services/interactionService';
import { useAudioPlayer } from '../contexts/AudioPlayerContext';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { formatSupabaseError, isSupabaseConfigured } from '../lib/supabase';
import { formatArabicDate, getEmbedUrl, sanitizeUrl } from '../lib/utils';
import { formatSecondsToTimecode, isYouTubePageUrl } from '../lib/mediaHelpers';
import { applyPageSeo } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { PodcastEpisode } from '../types/database';

export function PodcastEpisodeDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const {
    currentEpisode,
    isPlaying,
    isLoading: playerLoading,
    currentTime,
    duration,
    volume,
    audioError,
    playEpisode,
    togglePlay,
    seek,
    skip,
    setVolume,
  } = useAudioPlayer();

  const [episode, setEpisode] = useState<PodcastEpisode | null>(null);
  const [related, setRelated] = useState<PodcastEpisode[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetchPodcastEpisodeBySlug(slug)
      .then(async (ep) => {
        setEpisode(ep);
        if (ep) {
          applyPageSeo({
            title: `${ep.title} | بودكاست المساحة`,
            description: ep.description || `استمع إلى حلقة «${ep.title}» على مجلة المساحة.`,
            path: `/podcast/${ep.slug}`,
            image: ep.cover_image_url || ep.show?.cover_image_url || undefined,
            noindex: !ep.is_published,
          });
          const sameShow = await fetchPodcastEpisodes(ep.show_id).catch(() => []);
          setRelated(sameShow.filter((item) => item.id !== ep.id).slice(0, 4));
        } else {
          applyPageSeo({
            title: 'الحلقة غير موجودة | المساحة',
            path: `/podcast/${slug}`,
            noindex: true,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (user && isSupabaseConfigured) {
      fetchUserPodcastState(user.id)
        .then((st) => setSavedIds(st.savedEpisodeIds))
        .catch(() => {});
    }
  }, [user]);

  const handleSave = async () => {
    if (!episode) return;
    if (!isSupabaseConfigured || !user) {
      toast('سجّل دخولك لحفظ الحلقة للاستماع لاحقاً.', 'info');
      return;
    }
    const isSaved = savedIds.includes(episode.id);
    try {
      const next = await toggleSaveEpisode(episode.id, user.id, isSaved);
      setSavedIds((prev) => (next ? [...prev, episode.id] : prev.filter((id) => id !== episode.id)));
      toast(next ? 'حُفظت الحلقة للاستماع لاحقاً.' : 'أُزيلت الحلقة من المحفوظات.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر تحديث المحفوظات.'), 'error');
    }
  };

  const handleCopyLink = async () => {
    if (!episode) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/podcast/${episode.slug}`);
      toast('تم نسخ رابط الحلقة.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">
        جارٍ تحميل الحلقة...
      </div>
    );
  }

  if (!episode) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <Headphones className="w-10 h-10 text-ink-muted mx-auto" />
        <h1 className="font-display text-3xl text-ink">الحلقة الصوتية غير موجودة</h1>
        <p className="text-sm text-ink-secondary">
          قد تكون الحلقة قيد الإعداد (مسودة) أو تم حذفها.
        </p>
        <Link to="/podcasts" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى البودكاست
        </Link>
      </div>
    );
  }

  const safeAudio = sanitizeUrl(episode.audio_url);
  const isYouTube = Boolean(safeAudio && isYouTubePageUrl(safeAudio));
  const youtubeEmbed = isYouTube ? getEmbedUrl(safeAudio, 'youtube') : null;
  const isActive = currentEpisode?.id === episode.id;
  const displayDuration = isActive && duration > 0 ? duration : episode.duration_seconds || 0;
  const displayTime = isActive ? currentTime : 0;
  const cover = episode.cover_image_url || episode.show?.cover_image_url;
  const isSaved = savedIds.includes(episode.id);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8 animate-soft-enter">
      <Link to="/podcasts" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1.5">
        <ArrowRight className="w-3.5 h-3.5" /> العودة إلى البودكاست
      </Link>

      {/* Hero Card */}
      <div className="ios-card-lg p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row gap-6 items-start">
          <div className="w-36 h-36 sm:w-44 sm:h-44 shrink-0 rounded-2xl overflow-hidden bg-surface-subtle">
            <EditorialImage
              src={cover}
              alt={episode.title}
              aspectClass="aspect-square"
              className="rounded-2xl"
            />
          </div>
          <div className="flex-1 space-y-2.5 min-w-0">
            <p className="text-xs font-medium text-accent">
              {episode.show?.title || 'بودكاست المساحة'}
              {episode.episode_number ? ` · الحلقة ${episode.episode_number}` : ''}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink leading-snug">
              {episode.title}
            </h1>
            <p className="text-xs text-ink-muted">
              {episode.show?.host_name ? `تقديم: ${episode.show.host_name} · ` : ''}
              {formatArabicDate(episode.published_at)}
              {displayDuration > 0 && (
                <>
                  {' · '}
                  <span className="font-mono tabular-nums">
                    {formatSecondsToTimecode(displayDuration)}
                  </span>
                </>
              )}
            </p>
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSave}
                className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isSaved ? <BookmarkCheck className="w-4 h-4 text-accent" /> : <Bookmark className="w-4 h-4" />}
                <span>{isSaved ? 'محفوظة' : 'حفظ للاستماع'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>نسخ الرابط</span>
              </button>
            </div>
          </div>
        </div>

        {/* Player Section */}
        {youtubeEmbed ? (
          <div className="space-y-2">
            <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
              <iframe
                src={youtubeEmbed}
                title={episode.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
            <p className="text-[11px] text-ink-muted">
              مادة صوتية/مرئية مضمّنة رسمياً من YouTube دون تحميل خارجي.
            </p>
          </div>
        ) : safeAudio ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-canvas hairline space-y-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => (isActive ? togglePlay() : playEpisode(episode))}
                aria-label={isActive && isPlaying ? 'إيقاف مؤقت' : 'تشغيل الحلقة'}
                className="ios-tap w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                {isActive && playerLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : isActive && isPlaying ? (
                  <Pause className="w-5 h-5" />
                ) : (
                  <Play className="w-5 h-5 mr-0.5" />
                )}
              </button>
              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, displayDuration)}
                  value={displayTime}
                  onChange={(e) => {
                    if (!isActive) playEpisode(episode);
                    seek(Number(e.target.value));
                  }}
                  aria-label="شريط التقدم"
                  className="w-full accent-[var(--brand-accent)] cursor-pointer"
                />
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-muted">
                  <span>{formatSecondsToTimecode(displayTime)}</span>
                  <span>{formatSecondsToTimecode(displayDuration)}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-[var(--border-hairline)]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => (isActive ? skip(15) : playEpisode(episode))}
                  className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle text-xs text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+15ث</span>
                </button>
                <button
                  type="button"
                  onClick={() => (isActive ? skip(-15) : playEpisode(episode))}
                  className="ios-tap px-3 py-1.5 rounded-full bg-surface-subtle text-xs text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-15ث</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-ink-muted" />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="مستوى الصوت"
                  className="w-24 accent-[var(--brand-accent)] cursor-pointer"
                />
              </div>
            </div>

            {isActive && audioError && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{audioError}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-surface-subtle text-center text-sm text-ink-muted">
            لا يوجد ملف صوتي مرفق بهذه الحلقة حالياً.
          </div>
        )}

        {/* Description */}
        {episode.description && (
          <div className="pt-4 border-t border-[var(--border-hairline)] space-y-2">
            <h2 className="text-sm font-bold text-ink">عن هذه الحلقة</h2>
            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed whitespace-pre-line">
              {episode.description}
            </p>
          </div>
        )}
      </div>

      {/* Related Episodes */}
      {related.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-bold text-ink">حلقات أخرى من نفس البرنامج</h2>
          <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {related.map((ep) => (
              <Link
                key={ep.id}
                to={`/podcast/${ep.slug}`}
                className="p-4 flex items-center justify-between gap-4 hover:bg-surface-subtle/50 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="font-bold text-sm text-ink truncate">{ep.title}</p>
                  <p className="text-xs text-ink-muted">
                    {formatArabicDate(ep.published_at)} ·{' '}
                    <span className="font-mono tabular-nums">
                      {formatSecondsToTimecode(ep.duration_seconds)}
                    </span>
                  </p>
                </div>
                <Headphones className="w-4 h-4 text-accent shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
