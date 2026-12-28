import { useEffect, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ExternalLink,
  ListMusic,
  Loader2,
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
import { getPlayerLogoById } from '../../lib/playerLogos';
import { formatDuration } from '../../lib/utils';
import { AnimatedAudioLogo } from '../audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../audio/AudioWaveBars';

/**
 * Expanded ALMASAHA-branded centralized audio player panel.
 * Centers the work's selected programmatic animated logo and coordinated audio waves.
 * Strictly displays NO external platform widgets, branding, or video media.
 */
export function ExpandedAudioPlayer() {
  const {
    currentEpisode,
    queue,
    queueTitle,
    currentIndex,
    hasNext,
    autoAdvance,
    isExpanded,
    isPlaying,
    isLoading,
    error,
    currentTime,
    duration,
    volume,
    hasPlayableAudio,
    canToggleCurrent,
    isExternalOnly,
    externalSourceUrl,
    isRealAudioReactive,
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
  const totalDuration = duration || currentEpisode.duration_seconds || 0;
  const progressMax = Math.max(1, totalDuration);
  const progressPct = Math.min(100, Math.max(0, (currentTime / progressMax) * 100));
  const volumePct = Math.min(100, Math.max(0, volume * 100));

  const rawHost = currentEpisode.show?.host_name?.trim() || '';
  const rawShow = currentEpisode.show?.title?.trim() || '';
  const kindLabel = isWork ? rawShow || 'صوتيات' : 'بودكاست';
  const performerLine =
    rawHost && rawHost !== rawShow && rawHost !== 'الأغاني والشعر الصوتي' ? rawHost : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/55 backdrop-blur-sm animate-soft-enter"
      role="dialog"
      aria-modal="true"
      aria-label="مشغّل المساحة الصوتي الموسّع"
      onClick={(e) => {
        if (e.target === e.currentTarget) setExpanded(false);
      }}
    >
      <div className="w-full max-w-xl max-h-[92vh] flex flex-col glass-strong bg-surface border border-[var(--border-hairline)] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden">
        {/* Top bar */}
        <header className="px-5 py-3.5 hairline-b flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded(false)}
            aria-label="تصغير المشغّل"
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-canvas hairline inline-flex items-center justify-center text-ink cursor-pointer"
          >
            <ChevronDown className="w-5 h-5" />
          </button>

          <div className="min-w-0 text-center">
            <div className="inline-flex items-center gap-2 justify-center">
              <AudioWaveBars isPlaying={isPlaying} variant="compact" className="shrink-0" />
              <p className="text-[11px] font-semibold text-accent truncate">
                {queueTitle || `مشغّل المساحة · ${kindLabel}`}
              </p>
            </div>
            {queue.length > 1 && (
              <p className="text-[10px] text-ink-muted font-mono tabular-nums mt-0.5">
                {currentIndex + 1} / {queue.length}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={closePlayer}
            aria-label="إغلاق المشغّل وإيقاف الصوت"
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-rose-500/12 hover:text-rose-600 hairline inline-flex items-center justify-center text-ink-muted cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Animated Logo Centerpiece */}
          <div className="flex flex-col items-center justify-center gap-4 pt-1">
            <div className="relative p-4 sm:p-5 rounded-[2.25rem] bg-surface-subtle/70 hairline overflow-visible">
              <AnimatedAudioLogo
                logoId={currentEpisode.player_logo_id}
                isPlaying={isPlaying}
                size="xl"
              />
            </div>

            <AudioWaveBars isPlaying={isPlaying} variant="wide" />

            <div className="text-center space-y-1.5 max-w-md">
              <p className="text-[10px] text-ink-muted">
                {isPlaying
                  ? isRealAudioReactive
                    ? 'حركة متفاعلة مع الصوت المباشر'
                    : 'حركة بصرية متزامنة مع حالة التشغيل'
                  : 'الحركة متوقفة مؤقتاً'}
              </p>

              <Link
                to={detailPath}
                onClick={() => setExpanded(false)}
                className="block group"
              >
                <h2 className="text-xl sm:text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {currentEpisode.title}
                </h2>
              </Link>

              {performerLine && (
                <p className="text-sm text-ink-secondary">{performerLine}</p>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              <Link
                to={detailPath}
                onClick={() => setExpanded(false)}
                className="ios-tap h-8 px-3.5 rounded-full bg-surface-subtle hover:bg-canvas hairline text-xs font-medium text-ink inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isWork ? 'فتح صفحة العمل' : 'فتح صفحة الحلقة'}</span>
              </Link>
              {isExternalOnly && externalSourceUrl && currentEpisode.show_source_link !== false && (
                <a
                  href={externalSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ios-tap h-8 px-3.5 rounded-full bg-surface-subtle hover:bg-canvas hairline text-xs font-medium text-accent inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح في المصدر الأصلي</span>
                </a>
              )}
            </div>
          </div>

          {/* Seek & Main Audio Controls */}
          <div className="p-4 sm:p-5 rounded-2xl bg-surface-subtle/80 hairline space-y-5">
            <div className="space-y-2">
              <input
                type="range"
                min={0}
                max={progressMax}
                value={Math.min(currentTime, progressMax)}
                disabled={!hasPlayableAudio}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="شريط تقدم الصوت"
                style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
                className="almasaha-range w-full"
              />
              <div className="flex items-center justify-between text-xs font-mono tabular-nums text-ink-muted">
                <span>{formatDuration(currentTime)}</span>
                <span>{formatDuration(totalDuration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3 sm:gap-5">
              {queue.length > 1 && (
                <button
                  type="button"
                  onClick={prevTrack}
                  aria-label="المقطع السابق"
                  className="ios-tap w-10 h-10 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink cursor-pointer"
                >
                  <SkipForward className="w-5 h-5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => skip(15)}
                disabled={!hasPlayableAudio}
                aria-label="تقديم 15 ثانية"
                className="ios-tap w-9 h-9 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink-secondary disabled:opacity-35 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlay}
                disabled={!canToggleCurrent}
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
                disabled={!hasPlayableAudio}
                aria-label="تأخير 15 ثانية"
                className="ios-tap w-9 h-9 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink-secondary disabled:opacity-35 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {queue.length > 1 && (
                <button
                  type="button"
                  onClick={nextTrack}
                  disabled={!hasNext}
                  aria-label="المقطع التالي"
                  className="ios-tap w-10 h-10 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink disabled:opacity-35 cursor-pointer"
                >
                  <SkipBack className="w-5 h-5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 hairline-t">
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
                  style={{ '--range-pct': `${volumePct}%` } as CSSProperties}
                  className="almasaha-range w-28"
                />
              </div>

              {queue.length > 1 && (
                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoAdvance}
                    onChange={(e) => setAutoAdvance(e.target.checked)}
                    className="accent-[var(--brand-accent)] w-4 h-4 cursor-pointer"
                  />
                  <span>تشغيل التالي تلقائياً</span>
                </label>
              )}
            </div>

            {error && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-xs">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="leading-snug">{error}</span>
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  {isExternalOnly && externalSourceUrl && (
                    <a
                      href={externalSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>فتح في المصدر الأصلي</span>
                    </a>
                  )}
                  {hasPlayableAudio && (
                    <button
                      type="button"
                      onClick={retryAudio}
                      className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>إعادة المحاولة</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Active Queue List */}
          {queue.length > 1 && (
            <section className="space-y-2.5 pt-2 hairline-t">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                  <ListMusic className="w-4 h-4 text-accent" />
                  <span>قائمة التشغيل ({queue.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={clearQueue}
                  className="text-xs text-ink-muted hover:text-rose-600 cursor-pointer"
                >
                  إبقاء المقطع الحالي فقط
                </button>
              </div>

              <div className="divide-y divide-[var(--border-hairline)] rounded-2xl bg-surface-subtle/50 hairline overflow-hidden">
                {queue.map((item, idx) => {
                  const isActive = item.id === currentEpisode.id;
                  const itemLogo = getPlayerLogoById(item.player_logo_id);
                  const itemHost = item.show?.host_name?.trim() || '';
                  const itemShow = item.show?.title?.trim() || '';
                  const itemArtist =
                    itemHost && itemHost !== itemShow && itemHost !== 'الأغاني والشعر الصوتي'
                      ? itemHost
                      : '';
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
                          {itemArtist ? `${itemArtist} · ` : ''}
                          {item.duration_seconds > 0 ? `${formatDuration(item.duration_seconds)} · ` : ''}
                          شعار {itemLogo.code}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => removeFromQueue(item.id)}
                        aria-label={`إزالة ${item.title} من القائمة`}
                        className="p-1.5 rounded-full text-ink-muted hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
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
