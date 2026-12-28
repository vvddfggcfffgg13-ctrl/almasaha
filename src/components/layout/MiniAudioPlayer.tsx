import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Headphones,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  X,
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { formatSecondsToTimecode } from '../../lib/mediaHelpers';

export function MiniAudioPlayer() {
  const {
    currentEpisode,
    isPlaying,
    isLoading,
    currentTime,
    duration,
    volume,
    hasRealAudio,
    isYouTubeEpisode,
    audioError,
    togglePlay,
    seek,
    skip,
    setVolume,
    closePlayer,
  } = useAudioPlayer();

  if (!currentEpisode) return null;

  const cover = currentEpisode.cover_image_url || currentEpisode.show?.cover_image_url;

  return (
    <aside
      aria-label="مشغل البودكاست"
      className="fixed bottom-[72px] lg:bottom-4 left-3 right-3 lg:left-6 lg:right-[280px] z-40 glass-strong rounded-2xl px-3.5 sm:px-4 py-2.5 space-y-2 shadow-lg"
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          disabled={!hasRealAudio}
          aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          className="ios-tap w-10 h-10 rounded-full bg-accent text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="w-4 h-4" />
          ) : (
            <Play className="w-4 h-4 mr-0.5" />
          )}
        </button>

        {cover ? (
          <img
            src={cover}
            alt={currentEpisode.title}
            className="w-10 h-10 rounded-lg object-cover shrink-0 bg-surface-subtle hidden sm:block"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-surface-subtle text-ink-muted hidden sm:inline-flex items-center justify-center shrink-0">
            <Headphones className="w-4 h-4" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <Link
            to={`/podcast/${currentEpisode.slug}`}
            className="block text-sm font-semibold text-ink truncate hover:text-accent transition-colors"
          >
            {currentEpisode.title}
          </Link>
          <p className="text-[11px] text-ink-muted truncate">
            {currentEpisode.show?.title || 'بودكاست المساحة'}
            {currentEpisode.show?.host_name ? ` · ${currentEpisode.show.host_name}` : ''}
            {isYouTubeEpisode && ' · مضمّن عبر YouTube'}
          </p>
        </div>

        {/* Desktop controls */}
        {hasRealAudio && (
          <div className="hidden md:flex items-center gap-2 w-64 lg:w-72 shrink-0">
            <button
              type="button"
              onClick={() => skip(15)}
              aria-label="تقديم 15 ثانية"
              className="text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-ink-muted">
              {formatSecondsToTimecode(currentTime)}
            </span>
            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              value={currentTime}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="شريط التقدم"
              className="flex-1 accent-[var(--brand-accent)] cursor-pointer"
            />
            <span className="text-[11px] font-mono tabular-nums text-ink-muted">
              {formatSecondsToTimecode(duration)}
            </span>
            <button
              type="button"
              onClick={() => skip(-15)}
              aria-label="تأخير 15 ثانية"
              className="text-ink-muted hover:text-ink cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        )}

        {hasRealAudio && (
          <div className="hidden xl:flex items-center gap-2 shrink-0">
            <Volume2 className="w-4 h-4 text-ink-muted" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="مستوى الصوت"
              className="w-20 accent-[var(--brand-accent)] cursor-pointer"
            />
          </div>
        )}

        <button
          type="button"
          onClick={closePlayer}
          aria-label="إغلاق المشغل"
          className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mobile Progress Bar */}
      {hasRealAudio && (
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={() => skip(15)}
            aria-label="تقديم 15 ثانية"
            className="p-1 text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
            {formatSecondsToTimecode(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            value={currentTime}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="شريط التقدم"
            className="flex-1 min-w-0 accent-[var(--brand-accent)] cursor-pointer"
          />
          <span className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
            {formatSecondsToTimecode(duration)}
          </span>
          <button
            type="button"
            onClick={() => skip(-15)}
            aria-label="تأخير 15 ثانية"
            className="p-1 text-ink-muted hover:text-ink cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Error Message */}
      {audioError && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded-xl px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{audioError}</span>
          </span>
          {isYouTubeEpisode && (
            <Link
              to={`/podcast/${currentEpisode.slug}`}
              className="font-semibold text-accent whitespace-nowrap shrink-0 hover:underline"
            >
              فتح الحلقة
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}
