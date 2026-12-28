import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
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
    isPlaying,
    isLoading,
    error,
    currentTime,
    duration,
    volume,
    hasRealAudio,
    togglePlay,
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

  return (
    <aside
      aria-label={isWork ? 'مشغل الأغاني والشعر الصوتي' : 'مشغل البودكاست'}
      className="fixed bottom-[72px] lg:bottom-4 left-3 right-3 lg:left-6 lg:right-6 max-w-5xl mx-auto z-40 glass-strong rounded-2xl px-3.5 sm:px-4 py-2.5 space-y-2"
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

        {currentEpisode.cover_image_url && (
          <img
            src={currentEpisode.cover_image_url}
            alt={currentEpisode.title}
            className="hidden sm:block w-10 h-10 rounded-xl object-cover shrink-0 hairline"
          />
        )}

        <Link
          to={detailPath}
          className="min-w-0 flex-1 group"
        >
          <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors">
            {currentEpisode.title}
          </p>
          <p className="text-xs text-ink-muted truncate">
            {currentEpisode.show?.title || (isWork ? 'الأغاني والشعر الصوتي' : 'بودكاست المساحة')}
            {currentEpisode.show?.host_name ? ` · ${currentEpisode.show.host_name}` : ''}
          </p>
        </Link>

        <div className="hidden md:flex items-center gap-2.5 w-64 lg:w-72 shrink-0">
          <button
            type="button"
            onClick={() => skip(15)}
            disabled={!hasRealAudio}
            aria-label="تقديم 15 ثانية"
            className="text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <RotateCw className="w-4 h-4" />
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
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <div className="hidden xl:flex items-center gap-2 shrink-0">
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
            className="w-20 accent-[var(--brand-accent)] cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={closePlayer}
          aria-label="إغلاق المشغل"
          className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Compact mobile seek bar */}
      {hasRealAudio && (
        <div className="flex md:hidden items-center gap-2">
          <button
            type="button"
            onClick={() => skip(15)}
            aria-label="تقديم 15 ثانية"
            className="text-ink-muted hover:text-ink p-1"
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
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
          <button
            type="button"
            onClick={() => skip(-15)}
            aria-label="تأخير 15 ثانية"
            className="text-ink-muted hover:text-ink p-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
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
            <Link
              to={detailPath}
              className="font-semibold hover:underline shrink-0"
            >
              {isWork ? 'فتح العمل الصوتي' : 'فتح الحلقة'}
            </Link>
          )}
        </div>
      )}
    </aside>
  );
}
