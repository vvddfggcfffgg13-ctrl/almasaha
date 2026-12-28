import type { CSSProperties } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  ExternalLink,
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
import { AnimatedAudioLogo } from '../audio/AnimatedAudioLogo';
import { AudioWaveBars } from '../audio/AudioWaveBars';
import { PersistentOfficialEmbedBar } from '../audio/PersistentOfficialEmbedBar';
import { getExternalPlatformLabel } from '../../lib/mediaMeta';

/**
 * Persistent ALMASAHA-branded centralized audio player bar.
 * Displays the work's selected animated audio logo and coordinated wave equalizer.
 * Strictly renders NO external platform players, logos, widgets, or video media.
 */
export function MiniAudioPlayer() {
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');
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
    sourceKind,
    hasPlayableAudio,
    canToggleCurrent,
    isExternalOnly,
    externalSourceUrl,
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

  const showOfficialEmbedBar = isExternalOnly && currentEpisode.allow_official_embed !== false;
  const showSourceLink = currentEpisode.show_source_link !== false;
  const platformLabel = isExternalOnly ? getExternalPlatformLabel(sourceKind) : '';

  const totalDuration = duration || currentEpisode.duration_seconds || 0;
  const progressMax = Math.max(1, totalDuration);
  const progressPct = Math.min(100, Math.max(0, (currentTime / progressMax) * 100));
  const volumePct = Math.min(100, Math.max(0, volume * 100));

  const isWork = isAudioWorkEpisode(currentEpisode);
  const detailPath = isWork ? `/audio/${currentEpisode.slug}` : `/podcast/${currentEpisode.slug}`;

  const rawHost = currentEpisode.show?.host_name?.trim() || '';
  const rawShow = currentEpisode.show?.title?.trim() || '';
  const kindLabel = isWork ? rawShow || 'صوتيات' : 'بودكاست';
  const performerLine =
    rawHost && rawHost !== rawShow && rawHost !== 'الأغاني والشعر الصوتي' ? rawHost : '';

  return (
    <aside
      aria-label={isWork ? 'مشغّل المساحة الصوتي' : 'مشغّل بودكاست المساحة'}
      className={`fixed ${
        isAdminRoute ? 'bottom-4' : 'bottom-[72px] lg:bottom-4'
      } left-3 right-3 lg:left-6 lg:right-6 max-w-5xl mx-auto z-40 glass-strong rounded-2xl border border-[var(--border-hairline)] px-3 sm:px-4.5 py-2.5 space-y-2 shadow-xl`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3.5">
        {/* Work's selected animated audio logo */}
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="فتح المشغّل الموسّع"
          className="ios-tap shrink-0 cursor-pointer rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <AnimatedAudioLogo
            logoId={currentEpisode.player_logo_id}
            isPlaying={isPlaying}
            size="sm"
          />
        </button>

        {/* Track info + coordinated audio waves */}
        <Link to={detailPath} className="min-w-0 flex-1 group">
          <div className="flex items-center gap-2 mb-0.5">
            <AudioWaveBars isPlaying={isPlaying} variant="compact" className="shrink-0" />
            <span className="text-[10px] font-semibold text-accent truncate">
              المساحة · {isExternalOnly ? `${kindLabel} · تضمين رسمي (${platformLabel})` : kindLabel}
            </span>
          </div>
          <p className="text-sm font-semibold text-ink truncate group-hover:text-accent transition-colors leading-tight">
            {currentEpisode.title}
          </p>
          {performerLine && (
            <p className="text-[11px] text-ink-muted truncate leading-tight mt-0.5">
              {performerLine}
            </p>
          )}
        </Link>

        {/* Transport controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {queue.length > 1 && (
            <button
              type="button"
              onClick={prevTrack}
              disabled={!hasPrev && currentTime <= 4}
              aria-label="المقطع السابق"
              className="hidden sm:inline-flex ios-tap w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-35 cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}

          {(hasPlayableAudio || canToggleCurrent) && (
            <button
              type="button"
              onClick={togglePlay}
              disabled={!canToggleCurrent}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              className="ios-tap w-10 h-10 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 shadow-sm"
            >
              {isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4 mr-0.5" />
              )}
            </button>
          )}

          {queue.length > 1 && (
            <button
              type="button"
              onClick={nextTrack}
              disabled={!hasNext}
              aria-label="المقطع التالي"
              className="hidden sm:inline-flex ios-tap w-8 h-8 rounded-full items-center justify-center text-ink-secondary hover:text-ink hover:bg-surface-subtle disabled:opacity-35 cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Desktop Seek Bar */}
        <div className="hidden md:flex items-center gap-2 w-56 lg:w-64 shrink-0">
          <button
            type="button"
            onClick={() => skip(15)}
            disabled={!hasPlayableAudio}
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
            disabled={!hasPlayableAudio}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="شريط تقدم الصوت"
            style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
            className="almasaha-range flex-1"
          />
          <span className="text-[11px] font-mono tabular-nums text-ink-muted">
            {formatDuration(totalDuration)}
          </span>
          <button
            type="button"
            onClick={() => skip(-15)}
            disabled={!hasPlayableAudio}
            aria-label="تأخير 15 ثانية"
            className="text-ink-muted hover:text-ink cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Volume */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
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
            className="almasaha-range w-16"
          />
        </div>

        {/* Expand */}
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-label="توسيع المشغّل"
          title="توسيع المشغّل"
          className="ios-tap h-8 px-2 rounded-full inline-flex items-center gap-1 text-ink-secondary hover:text-accent hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <Maximize2 className="w-4 h-4" />
          {queue.length > 1 && (
            <span className="text-[11px] font-mono tabular-nums">{queue.length}</span>
          )}
        </button>

        {/* Close */}
        <button
          type="button"
          onClick={closePlayer}
          aria-label="إغلاق المشغّل وإيقاف الصوت"
          className="ios-tap w-8 h-8 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-subtle cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Visible official embed bar when source requires its official player (persists across routes) */}
      {showOfficialEmbedBar && (
        <PersistentOfficialEmbedBar episode={currentEpisode} />
      )}

      {/* Compact mobile seek bar */}
      {hasPlayableAudio && (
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
            aria-label="شريط تقدم الصوت"
            style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
            className="almasaha-range flex-1"
          />
          <span className="text-[10px] font-mono tabular-nums text-ink-muted">
            {formatDuration(totalDuration)}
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
            <span className="leading-snug">{error}</span>
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {isExternalOnly && externalSourceUrl && showSourceLink && (
              <a
                href={externalSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold hover:underline"
              >
                <ExternalLink className="w-3 h-3" />
                <span>فتح في المصدر الأصلي</span>
              </a>
            )}
            {hasPlayableAudio ? (
              <button
                type="button"
                onClick={retryAudio}
                className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>إعادة المحاولة</span>
              </button>
            ) : !isExternalOnly ? (
              <Link to={detailPath} className="font-semibold hover:underline">
                {isWork ? 'فتح العمل الصوتي' : 'فتح الحلقة'}
              </Link>
            ) : null}
          </div>
        </div>
      )}
    </aside>
  );
}
