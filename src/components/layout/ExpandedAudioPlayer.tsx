import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  Headphones,
  ListMusic,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { isAudioWorkEpisode } from '../../lib/audioWorksConfig';
import { formatDuration } from '../../lib/utils';
import { ShareButtons } from '../ui/ShareButtons';

export function ExpandedAudioPlayer() {
  const {
    currentEpisode,
    queue,
    queueTitle,
    currentIndex,
    hasPrev,
    hasNext,
    autoAdvance,
    isExpanded,
    isPlaying,
    isLoading,
    error,
    currentTime,
    duration,
    volume,
    hasRealAudio,
    togglePlay,
    nextTrack,
    prevTrack,
    jumpToQueueIndex,
    removeFromQueue,
    clearQueue,
    setAutoAdvance,
    setExpanded,
    retryAudio,
    seek,
    skip,
    setVolume,
    closePlayer,
  } = useAudioPlayer();

  useEffect(() => {
    if (!isExpanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isExpanded, setExpanded]);

  if (!isExpanded || !currentEpisode) return null;

  const isWork = isAudioWorkEpisode(currentEpisode);
  const detailPath = isWork ? `/audio/${currentEpisode.slug}` : `/podcast/${currentEpisode.slug}`;
  const coverUrl = currentEpisode.cover_image_url || currentEpisode.show?.cover_image_url || null;
  const totalDuration = duration || currentEpisode.duration_seconds || 0;
  const progressMax = Math.max(1, totalDuration);

  const attributionParts: string[] = [];
  if (currentEpisode.show?.title) attributionParts.push(currentEpisode.show.title);
  if (
    currentEpisode.show?.host_name &&
    currentEpisode.show.host_name !== currentEpisode.show.title
  ) {
    attributionParts.push(currentEpisode.show.host_name);
  }
  const attribution = attributionParts.join(' · ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/60 backdrop-blur-sm animate-soft-enter"
      role="dialog"
      aria-modal="true"
      aria-label="المشغل الصوتي الموسّع"
      onClick={(e) => {
        if (e.target === e.currentTarget) setExpanded(false);
      }}
    >
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col bg-surface border border-[var(--border-hairline)] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
        {/* Top bar */}
        <header className="px-5 py-3.5 hairline-b flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="تصغير المشغل"
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-canvas hairline inline-flex items-center justify-center text-ink cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>

          <div className="min-w-0 text-center">
            <p className="text-[11px] font-semibold text-accent">
              {queueTitle || (isWork ? 'الأغاني والشعر الصوتي' : 'بودكاست المساحة')}
            </p>
            {queue.length > 1 && (
              <p className="text-[10px] text-ink-muted font-mono tabular-nums">
                {currentIndex + 1} / {queue.length}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={closePlayer}
            aria-label="إغلاق المشغل وإيقاف الصوت"
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-rose-500/12 hover:text-rose-600 hairline inline-flex items-center justify-center text-ink-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Now Playing */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5">
            <Link
              to={detailPath}
              onClick={() => setExpanded(false)}
              className="w-40 sm:w-44 aspect-square rounded-2xl overflow-hidden bg-surface-subtle hairline shrink-0 flex items-center justify-center hover:opacity-95 transition-opacity"
            >
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={currentEpisode.title}
                  className="w-full h-full object-cover"
                />
              ) : isWork ? (
                <Music className="w-12 h-12 text-accent/55" />
              ) : (
                <Headphones className="w-12 h-12 text-accent/55" />
              )}
            </Link>

            <div className="min-w-0 flex-1 text-center sm:text-right space-y-2.5 w-full">
              <span className="inline-block px-3 py-1 rounded-full bg-accent-soft text-accent text-[11px] font-semibold">
                {isWork ? currentEpisode.show?.title || 'عمل صوتي' : 'حلقة بودكاست'}
              </span>

              <Link
                to={detailPath}
                onClick={() => setExpanded(false)}
                className="block group"
              >
                <h2 className="text-xl sm:text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {currentEpisode.title}
                </h2>
              </Link>

              {attribution && (
                <p className="text-xs sm:text-sm text-ink-secondary">{attribution}</p>
              )}

              <div className="pt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <Link
                  to={detailPath}
                  onClick={() => setExpanded(false)}
                  className="ios-tap h-8 px-3.5 rounded-full bg-surface-subtle hover:bg-canvas hairline text-xs font-medium text-ink inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isWork ? 'فتح صفحة العمل' : 'فتح صفحة الحلقة'}</span>
                </Link>
              </div>
            </div>
          </div>

          {/* Seek & Main Controls */}
          <div className="p-4 rounded-2xl bg-surface-subtle/75 hairline space-y-4">
            <div className="space-y-1.5">
              <input
                type="range"
                min={0}
                max={progressMax}
                value={Math.min(currentTime, progressMax)}
                disabled={!hasRealAudio}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="شريط تقدم الصوت"
                className="w-full accent-[var(--brand-accent)] cursor-pointer disabled:opacity-40"
              />
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-ink-muted">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(totalDuration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 sm:gap-5">
              <button
                type="button"
                onClick={prevTrack}
                disabled={queue.length <= 1 && currentTime <= 4}
                aria-label="المقطع السابق"
                className="ios-tap w-10 h-10 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink disabled:opacity-35 cursor-pointer"
              >
                <SkipForward className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => skip(15)}
                disabled={!hasRealAudio}
                aria-label="تقديم 15 ثانية"
                className="ios-tap w-9 h-9 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink-secondary disabled:opacity-35 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={!hasRealAudio}
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                className="ios-tap w-14 h-14 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shadow-md disabled:opacity-45 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-6 h-6 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-6 h-6" />
                ) : (
                  <Play className="w-6 h-6 mr-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => skip(-15)}
                disabled={!hasRealAudio}
                aria-label="تأخير 15 ثانية"
                className="ios-tap w-9 h-9 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink-secondary disabled:opacity-35 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={nextTrack}
                disabled={!hasNext}
                aria-label="المقطع التالي"
                className="ios-tap w-10 h-10 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink disabled:opacity-35 cursor-pointer"
              >
                <SkipBack className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 hairline-t">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setVolume(volume > 0 ? 0 : 0.85)}
                  aria-label={volume > 0 ? 'كتم الصوت' : 'إعادة الصوت'}
                  className="text-ink-muted hover:text-ink cursor-pointer"
                >
                  {volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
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

              <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="accent-[var(--brand-accent)] w-4 h-4 cursor-pointer"
                />
                <span>تشغيل التالي تلقائياً</span>
              </label>
            </div>

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-xs">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{error}</span>
                </span>
                {hasRealAudio && (
                  <button
                    type="button"
                    onClick={retryAudio}
                    className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>إعادة المحاولة</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Share */}
          <div className="flex items-center justify-center sm:justify-start">
            <ShareButtons
              title={currentEpisode.title}
              description={currentEpisode.description}
              path={detailPath}
              label="مشاركة المقطع:"
            />
          </div>

          {/* Active Queue List */}
          {queue.length > 0 && (
            <section className="space-y-2.5 pt-2 hairline-t">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-accent" />
                  <span>قائمة التشغيل الحالية ({queue.length})</span>
                </h3>
                {queue.length > 1 && (
                  <button
                    type="button"
                    onClick={clearQueue}
                    className="text-xs text-ink-muted hover:text-rose-600 cursor-pointer"
                  >
                    إبقاء المقطع الحالي فقط
                  </button>
                )}
              </div>

              <div className="divide-y divide-[var(--border-hairline)] rounded-2xl bg-surface-subtle/50 hairline overflow-hidden">
                {queue.map((item, idx) => {
                  const isActive = item.id === currentEpisode.id;
                  const itemIsWork = isAudioWorkEpisode(item);
                  return (
                    <div
                      key={`${item.id}-${idx}`}
                      className={`p-3 flex items-center gap-3 transition-colors ${
                        isActive ? 'bg-accent-soft/65' : 'hover:bg-surface-subtle'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => (isActive ? togglePlay() : jumpToQueueIndex(idx))}
                        aria-label={isActive && isPlaying ? `إيقاف ${item.title}` : `تشغيل ${item.title}`}
                        className={`ios-tap w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center cursor-pointer ${
                          isActive
                            ? 'bg-accent text-white'
                            : 'bg-surface hairline text-ink hover:text-accent'
                        }`}
                      >
                        {isActive && isPlaying ? (
                          <Pause className="w-3.5 h-3.5" />
                        ) : (
                          <Play className="w-3.5 h-3.5 mr-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => jumpToQueueIndex(idx)}
                        className="min-w-0 flex-1 text-right cursor-pointer"
                      >
                        <p className={`text-sm truncate ${isActive ? 'font-bold text-accent' : 'font-medium text-ink'}`}>
                          {item.title}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate">
                          {item.show?.title || (itemIsWork ? 'عمل صوتي' : 'بودكاست')}
                          {item.duration_seconds > 0 ? ` · ${formatDuration(item.duration_seconds)}` : ''}
                        </p>
                      </button>

                      {queue.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeFromQueue(item.id)}
                          aria-label={`إزالة ${item.title} من القائمة`}
                          className="p-1.5 rounded-full text-ink-muted hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
