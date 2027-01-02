import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  Film,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
  Youtube,
} from 'lucide-react';
import {
  detectVideoProvider,
  getVimeoEmbedUrl,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  type VideoProviderKind,
} from '../../lib/mediaMeta';
import { formatDuration, sanitizeUrl } from '../../lib/utils';

interface AlmasahaVideoPlayerProps {
  videoUrl: string;
  title: string;
  posterUrl?: string | null;
  provider?: VideoProviderKind | null;
  subtitle?: string;
  /** Compact chrome for inline playback inside homepage cards. */
  compact?: boolean;
  /**
   * When true, activates playback immediately on mount.
   * ONLY pass true when mounting as a direct response to a user clicking a video cover.
   */
  autoStartOnMount?: boolean;
  /** Optional close button handler for inline/compact mode. */
  onClose?: () => void;
}

function withAutoplayIfRequested(embedUrl: string, shouldAutoplay: boolean): string {
  if (!shouldAutoplay) return embedUrl;
  try {
    const parsed = new URL(embedUrl);
    parsed.searchParams.set('autoplay', '1');
    return parsed.toString();
  } catch {
    const sep = embedUrl.includes('?') ? '&' : '?';
    return `${embedUrl}${sep}autoplay=1`;
  }
}

/**
 * Branded ALMASAHA Video Player — strictly separated from the global audio-only player.
 * - Never autoplays passively on page load.
 * - Uses official privacy-enhanced embeds for YouTube (youtube-nocookie) and Vimeo.
 * - Provides ALMASAHA-styled custom controls for direct/storage MP4/WebM/MOV files:
 *   play/pause, seek ±10s, progress scrubber, duration, mute/volume, fullscreen, retry on error.
 */
export function AlmasahaVideoPlayer({
  videoUrl,
  title,
  posterUrl,
  provider,
  subtitle,
  compact = false,
  autoStartOnMount = false,
  onClose,
}: AlmasahaVideoPlayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const safeUrl = sanitizeUrl(videoUrl);
  const resolvedProvider: VideoProviderKind = provider || detectVideoProvider(safeUrl);
  const youtubeEmbed = resolvedProvider === 'youtube' ? getYouTubeEmbedUrl(safeUrl) : null;
  const vimeoEmbed = resolvedProvider === 'vimeo' ? getVimeoEmbedUrl(safeUrl) : null;
  const isEmbed = resolvedProvider === 'youtube' || resolvedProvider === 'vimeo';
  const baseEmbedSrc = youtubeEmbed || vimeoEmbed;
  const embedSrc = baseEmbedSrc
    ? withAutoplayIfRequested(baseEmbedSrc, autoStartOnMount)
    : null;

  const fallbackThumb =
    posterUrl?.trim() || (resolvedProvider === 'youtube' ? getYouTubeThumbnailUrl(safeUrl) : null);

  // Embed iframe only loads after explicit user click (or when mounted by clicking a cover)
  const [embedActivated, setEmbedActivated] = useState(autoStartOnMount);

  // Direct HTML5 video state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadAttempt, setReloadAttempt] = useState(0);

  useEffect(() => {
    setEmbedActivated(autoStartOnMount);
    setLoadError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setReloadAttempt(0);
  }, [safeUrl, autoStartOnMount]);

  useEffect(() => {
    if (!autoStartOnMount || isEmbed || loadError) return;
    const el = videoRef.current;
    if (!el) return;
    el.play().catch(() => {
      // Browser may block programmatic play without fresh gesture; user can tap Play cleanly
    });
  }, [autoStartOnMount, isEmbed, loadError, reloadAttempt, safeUrl]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!safeUrl) {
    return (
      <div className="ios-card p-5 flex items-center justify-between gap-3 text-xs sm:text-sm text-ink-muted">
        <div className="flex items-center gap-2.5 min-w-0">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="truncate">رابط الفيديو غير صالح أو غير متاح حالياً.</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق المشغل"
            className="ios-tap w-8 h-8 rounded-full bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  const handleActivateEmbed = () => {
    setEmbedActivated(true);
  };

  const handleRetry = () => {
    setLoadError(false);
    setCurrentTime(0);
    setIsPlaying(false);
    setReloadAttempt((prev) => prev + 1);
    window.setTimeout(() => {
      const el = videoRef.current;
      if (!el) return;
      el.load();
      el.play().catch(() => {
        // Wait for manual play click if browser prevents auto-retry play
      });
    }, 50);
  };

  const toggleVideoPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {
        setLoadError(true);
      });
    } else {
      el.pause();
    }
  };

  const handleSeek = (next: number) => {
    const el = videoRef.current;
    if (!el) return;
    const maxVal = duration || el.duration || next;
    const clamped = Math.max(0, Math.min(next, maxVal));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const seekBy = (deltaSeconds: number) => {
    const el = videoRef.current;
    const base = el ? el.currentTime : currentTime;
    handleSeek(base + deltaSeconds);
  };

  const handleVolumeChange = (next: number) => {
    const el = videoRef.current;
    const clamped = Math.max(0, Math.min(1, next));
    setVolume(clamped);
    setIsMuted(clamped === 0);
    if (el) {
      el.volume = clamped;
      el.muted = clamped === 0;
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (el) el.muted = nextMuted;
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => undefined);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      ref={containerRef}
      className={
        compact
          ? 'w-full overflow-hidden bg-black flex flex-col'
          : 'ios-card overflow-hidden border border-[var(--border-hairline)] shadow-sm'
      }
      aria-label={`مشغل فيديو المساحة: ${title}`}
    >
      {/* Branded header strip (full mode only, compact mode puts close button on overlay) */}
      {!compact && (
        <div className="px-4 py-2.5 bg-surface-subtle/75 hairline-b flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-2 min-w-0">
            {resolvedProvider === 'youtube' ? (
              <Youtube className="w-4 h-4 text-rose-500 shrink-0" />
            ) : (
              <Film className="w-4 h-4 text-accent shrink-0" />
            )}
            <span className="font-semibold text-ink">مشغل المساحة المرئي</span>
            {subtitle && (
              <>
                <span className="text-ink-muted">·</span>
                <span className="text-ink-muted truncate">{subtitle}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-ink-muted font-medium">
              {resolvedProvider === 'youtube'
                ? 'تضمين YouTube الرسمي'
                : resolvedProvider === 'vimeo'
                ? 'تضمين Vimeo الرسمي'
                : 'فيديو مباشر'}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق المشغل"
                className="ios-tap w-7 h-7 rounded-full hover:bg-surface inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Viewport */}
      {isEmbed ? (
        !embedSrc ? (
          <div className="aspect-video bg-surface-subtle flex flex-col items-center justify-center p-4 sm:p-6 text-center gap-2 text-xs sm:text-sm text-ink-secondary relative">
            {compact && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق المشغل"
                className="absolute top-2 left-2 w-7 h-7 rounded-full bg-surface/90 text-ink inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <AlertCircle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-600 dark:text-amber-400" />
            <span>رابط التضمين غير صالح حالياً.</span>
          </div>
        ) : embedActivated ? (
          <div className="relative aspect-video w-full bg-black">
            {compact && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق المشغل"
                className="absolute top-2 left-2 z-10 w-7 h-7 rounded-full bg-black/70 hover:bg-black/90 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <iframe
              key={`${embedSrc}-${reloadAttempt}`}
              src={embedSrc}
              title={title}
              className="w-full h-full"
              allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={handleActivateEmbed}
            aria-label={`تشغيل فيديو ${title}`}
            className="group relative aspect-video w-full bg-slate-950 overflow-hidden block cursor-pointer text-center"
          >
            {fallbackThumb && (
              <img
                src={fallbackThumb}
                alt={title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-85 group-hover:scale-[1.02] transition-transform duration-300"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-slate-950/20 flex flex-col items-center justify-center gap-2.5 p-4">
              <span className={`${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-full bg-accent text-white shadow-xl inline-flex items-center justify-center group-hover:scale-105 transition-transform`}>
                <Play className={`${compact ? 'w-5 h-5' : 'w-7 h-7'} mr-0.5 fill-current`} />
              </span>
              {!compact && (
                <span className="text-xs sm:text-sm font-semibold text-white bg-slate-950/55 px-4 py-1.5 rounded-full">
                  اضغط لتحميل ومشاهدة الفيديو
                </span>
              )}
            </div>
          </button>
        )
      ) : loadError ? (
        <div className="relative aspect-video bg-surface-subtle flex flex-col items-center justify-center p-4 sm:p-6 text-center gap-2.5 text-xs sm:text-sm text-ink-secondary">
          {compact && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المشغل"
              className="absolute top-2 left-2 w-7 h-7 rounded-full bg-surface text-ink inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <AlertCircle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-600 dark:text-amber-400" />
          <span className="leading-relaxed">تعذّر تحميل ملف الفيديو. تحقق من صلاحية الرابط أو الاتصال.</span>
          <button
            type="button"
            onClick={handleRetry}
            className="ios-tap inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      ) : (
        <div className="bg-black">
          <div className="relative aspect-video w-full bg-black">
            {compact && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق المشغل"
                className="absolute top-2 left-2 z-10 w-7 h-7 rounded-full bg-black/70 hover:bg-black/90 text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <video
              key={`${safeUrl}-${reloadAttempt}`}
              ref={videoRef}
              src={safeUrl}
              poster={fallbackThumb || undefined}
              playsInline
              preload={autoStartOnMount ? 'auto' : 'metadata'}
              onClick={toggleVideoPlay}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onLoadedMetadata={(e) => {
                if (Number.isFinite(e.currentTarget.duration)) {
                  setDuration(e.currentTarget.duration);
                }
              }}
              onError={() => setLoadError(true)}
              className="w-full h-full object-contain cursor-pointer"
            />
            {!isPlaying && (
              <button
                type="button"
                onClick={toggleVideoPlay}
                aria-label={`تشغيل فيديو ${title}`}
                className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/35 transition-colors cursor-pointer"
              >
                <span className={`${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-full bg-accent text-white shadow-xl inline-flex items-center justify-center hover:scale-105 transition-transform`}>
                  <Play className={`${compact ? 'w-5 h-5' : 'w-7 h-7'} mr-0.5 fill-current`} />
                </span>
              </button>
            )}
          </div>

          {/* ALMASAHA Branded Control Bar */}
          <div className={`${compact ? 'px-2.5 py-1.5 gap-1.5' : 'px-3.5 sm:px-4 py-2.5 gap-2 sm:gap-2.5'} bg-surface hairline-t flex items-center flex-wrap`}>
            <button
              type="button"
              onClick={toggleVideoPlay}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              className={`ios-tap ${compact ? 'w-7 h-7' : 'w-9 h-9'} rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer`}
            >
              {isPlaying ? (
                <Pause className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              ) : (
                <Play className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} mr-0.5`} />
              )}
            </button>

            <button
              type="button"
              onClick={() => seekBy(-10)}
              aria-label="تقديم 10 ثوانٍ للخلف"
              title="الرجوع 10 ثوانٍ"
              className={`ios-tap ${compact ? 'w-6 h-6' : 'w-8 h-8'} rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer`}
            >
              <RotateCcw className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
            </button>

            <button
              type="button"
              onClick={() => seekBy(10)}
              aria-label="تقديم 10 ثوانٍ للأمام"
              title="التقديم 10 ثوانٍ"
              className={`ios-tap ${compact ? 'w-6 h-6' : 'w-8 h-8'} rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer`}
            >
              <RotateCw className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
            </button>

            <span className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
              {formatDuration(currentTime)}
            </span>

            <input
              type="range"
              min={0}
              max={Math.max(1, duration)}
              value={Math.min(currentTime, Math.max(1, duration))}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="شريط تقدم الفيديو"
              style={{ '--range-pct': `${progressPct}%` } as CSSProperties}
              className="almasaha-range flex-1 min-w-[60px]"
            />

            <span className="text-[10px] font-mono tabular-nums text-ink-muted shrink-0">
              {formatDuration(duration)}
            </span>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'إعادة الصوت' : 'كتم الصوت'}
                className="text-ink-muted hover:text-ink cursor-pointer p-1"
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                ) : (
                  <Volume2 className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
                )}
              </button>
              {!compact && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  aria-label="مستوى صوت الفيديو"
                  style={{ '--range-pct': `${(isMuted ? 0 : volume) * 100}%` } as CSSProperties}
                  className="almasaha-range hidden sm:block w-16"
                />
              )}
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              className={`ios-tap ${compact ? 'w-6 h-6' : 'w-8 h-8'} rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer`}
            >
              {isFullscreen ? (
                <Minimize className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              ) : (
                <Maximize className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
