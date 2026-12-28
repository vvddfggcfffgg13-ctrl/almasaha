import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ListMusic,
  Loader2,
  Maximize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { isAudioWorkEpisode } from '../../lib/audioWorksConfig';
import { formatDuration } from '../../lib/utils';

export function MiniAudioPlayer() {
  const {
    currentEpisode,
    queue,
    hasPrev,
    hasNext,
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
    setExpanded,
    retryAudio,
    seek,
    skip,
    setVolume,
    closePlayer,
  } = useAudioPlayer();

  if (!currentEpisode) return null;

  const progressMax = Math.max(1, duration || currentEpisode.duration_seconds || 1);
  const isWork = isAudioWorkEpisode(currentEpisode);
  const detailPath = isWork ? `/audio/${currentEpisode.slug}` : `/podcast/${currentEpisode.slug}`;
  const subtitleParts: string[] = [];
  if (currentEpisode.show?.title) subtitleParts.push(currentEpisode.show.title);
  if (
    currentEpisode.show?.host_name &&
    currentEpisode.show.host_name !== currentEpisode.show.title
  ) {
    subtitleParts.push(currentEpisode.show.host_name);
  }
  const subtitle = subtitleParts.join(' · ') || (isWork ? 'الأغاني والشعر الصوتي' : 'بودكاست المساحة');

  return (
    <aside
      aria-label={isWork ? 'مشغل الأغاني والشعر الصوتي' : 'مشغل البودكاست'}
      className="fixed bottom-[72px] lg:bottom-4 left-3 right-3 lg:left-6 lg:right-6 max-w-5xl mx-auto z-40 glass-strong rounded-2xl px-3.5 sm:px-4 py-2.5 space-y-2 shadow-lg"
    >
      <div className="flex items-center gap-2.5 sm:gap-3">
        {/* Previous (RTL: SkipForward points right / back in sequence visually) */}
        {queue.length > 1 && (
          <button
            type="button"
            onClick={prevTrack}
            disabled={!hasPrev && currentTime <= 4}
            aria-label="المقطع السابق"
            className="hidden sm:inline-flex ios-tap w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-35 cursor-pointer shrink-0"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        )}

        {/* Primary Play / Pause */}
        <button
          type="button"
          onClick={togglePlay}
          disabled={!hasRealAudio}
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          className="ios-tap w-10 h-10 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 mr-0.5" />
          )}
        </button>

        {/* Next */}
        {queue.length > 1 && (
          <button
            type="button"
            onClick={nextTrack}
            disabled={!hasNext}
            aria-label="المقطع التالي"
            className="hidden sm:inline-flex ios-tap w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-35 cursor-pointer shrink-0"
          >
            <SkipBack className="w-4 h-4" />
          </button>
        )}

        {/* Cover (clickable to work page without stopping playback) */}
        {currentEpisode.cover_image_url && (
          <Link to={detailPath} className="hidden sm:block shrink-0" aria-label={`فتح صفحة ${currentEpisode.title}`}>
            <img
              src={currentEpisode.cover_image_url}
              alt={currentEpisode.title}
              className="w-10 h-10 rounded-xl object-cover hairline hover:opacity-90 transition-opacity"
            />
          </Link>
        )}

        {/* Title & Attribution (clickable to detail page without interrupting audio) */}
        <Link to={detailPath} className="min-w-0 flex-1 group">
          <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
            {currentEpisode.title}
          </p>
          <p className="text-xs text-ink-muted truncate">{subtitle}</p>
        </Link>

        {/* Desktop Seek Bar */}
        <div className="hidden md:flex items-center gap-2 w-56 lg:w-64 shrink-0">
          <button
            type="button"
            onClick={() => skip(15)}
            disabled={!hasRealAudio}
            aria-label="تقديم 15 ثانية"
            className="text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono tabular-nums text-ink-muted">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={progressMax}
            value={Math.min(currentTime, progressMax)}
            disabled={!hasRealAudio}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="شريط التقدم"
            className="flex-1 accent-[var(--brand-accent)] cursor-pointer disabled:opacity-40"
          />
          <span className="text-[11px] font-mono tabular-nums text-ink-muted">
            {formatDuration(duration || currentEpisode.duration_seconds || 0)}
          </span>
          <button
            type="button"
            onClick={() => skip(-15)}
            disabled={!hasRealAudio}
            aria-label="تأخير 15 ثانية"
            className="text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Volume */}
        <div className="hidden xl:flex items-center gap-1.5 shrink-0">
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
            className="w-16 accent-[var(--brand-accent)] cursor-pointer"
          />
        </div>

        {/* Expand Player / Queue */}
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="توسيع المشغل وعرض القائمة"
          title="توسيع المشغل"
          className="ios-tap h-8 px-2 rounded-full inline-flex items-center gap-1 text-ink-secondary hover:text-accent hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          {queue.length > 1 ? (
            <>
              <ListMusic className="w-4 h-4" />
              <span className="text-[11px] font-mono tabular-nums">{queue.length}</span>
            </>
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>

        {/* Close */}
        <button
          type="button"
          onClick={closePlayer}
          aria-label="إغلاق المشغل وإيقاف الصوت"
          className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Compact mobile seek bar */}
      {hasRealAudio && (
        <div className="flex md:hidden items-center gap-2">
          {queue.length > 1 && (
            <button
              type="button"
              onClick={prevTrack}
              disabled={!hasPrev && currentTime <= 4}
              aria-label="المقطع السابق"
              className="text-ink-muted hover:text-ink p-1 disabled:opacity-35"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="text-[10px] font-mono tabular-nums text-ink-muted">
            {formatDuration(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={progressMax}
            value={Math.min(currentTime, progressMax)}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="شريط التقدم"
            className="flex-1 accent-[var(--brand-accent)]"
          />
          <span className="text-[10px] font-mono tabular-nums text-ink-muted">
            {formatDuration(duration || currentEpisode.duration_seconds || 0)}
          </span>
          {queue.length > 1 && (
            <button
              type="button"
              onClick={nextTrack}
              disabled={!hasNext}
              aria-label="المقطع التالي"
              className="text-ink-muted hover:text-ink p-1 disabled:opacity-35"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{error}</span>
          </span>
          {hasRealAudio ? (
            <button
              type="button"
              onClick={retryAudio}
              className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>إعادة المحاولة</span>
            </button>
          ) : (
            <Link to={detailPath} className="font-semibold hover:underline shrink-0">
              {isWork ? 'فتح العمل الصوتي' : 'فتح الحلقة'}
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}
