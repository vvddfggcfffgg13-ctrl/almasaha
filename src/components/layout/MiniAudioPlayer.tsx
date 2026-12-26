import { Play, Pause, RotateCcw, RotateCw, Volume2, X } from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { formatDuration } from '../../lib/utils';

export function MiniAudioPlayer() {
  const {
    currentEpisode,
    isPlaying,
    currentTime,
    duration,
    volume,
    hasRealAudio,
    togglePlay,
    seek,
    skip,
    setVolume,
    closePlayer,
  } = useAudioPlayer();

  if (!currentEpisode) return null;

  return (
    <aside
      aria-label="مشغل البودكاست"
      className="fixed bottom-[72px] lg:bottom-4 left-3 right-3 lg:left-6 lg:right-[280px] z-40 glass-strong rounded-2xl px-4 py-2.5 flex items-center gap-3"
    >
      <button
        type="button"
        onClick={togglePlay}
        disabled={!hasRealAudio}
        aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
        className="ios-tap w-10 h-10 rounded-full bg-accent text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
      >
        {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 mr-0.5" />}
      </button>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink truncate">{currentEpisode.title}</p>
        <p className="text-xs text-ink-muted truncate">
          {currentEpisode.show?.title || 'بودكاست المساحة'}
          {!hasRealAudio && ' · لا يوجد ملف صوتي مرفق'}
        </p>
      </div>

      <div className="hidden md:flex items-center gap-2.5 w-64 lg:w-80 shrink-0">
        <button type="button" onClick={() => skip(15)} aria-label="تقديم 15 ثانية" className="text-ink-muted hover:text-ink cursor-pointer">
          <RotateCw className="w-4 h-4" />
        </button>
        <span className="text-[11px] font-mono tabular-nums text-ink-muted">{formatDuration(currentTime)}</span>
        <input
          type="range"
          min={0}
          max={Math.max(1, duration)}
          value={currentTime}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="شريط التقدم"
          className="flex-1 accent-[var(--brand-accent)] cursor-pointer"
        />
        <span className="text-[11px] font-mono tabular-nums text-ink-muted">{formatDuration(duration)}</span>
        <button type="button" onClick={() => skip(-15)} aria-label="تأخير 15 ثانية" className="text-ink-muted hover:text-ink cursor-pointer">
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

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

      <button
        type="button"
        onClick={closePlayer}
        aria-label="إغلاق المشغل"
        className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </aside>
  );
}
