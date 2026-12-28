import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AlertCircle,
  Film,
  Maximize,
  Minimize,
  Pause,
  Play,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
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
}

/**
 * Branded ALMASAHA Video Player — strictly separated from the global audio-only player.
 * - Never autoplays without explicit user interaction.
 * - Pauses any active central audio playback when the user starts playing a video.
 * - Uses official privacy-enhanced embeds for YouTube (youtube-nocookie) and Vimeo.
 * - Provides ALMASAHA-styled custom controls for direct/storage MP4/WebM/MOV files.
 */
export function AlmasahaVideoPlayer({
  videoUrl,
  title,
  posterUrl,
  provider,
  subtitle,
}: AlmasahaVideoPlayerProps) {
  const { pauseAudio } = useAudioPlayer();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const safeUrl = sanitizeUrl(videoUrl);
  const resolvedProvider: VideoProviderKind = provider || detectVideoProvider(safeUrl);
  const youtubeEmbed = resolvedProvider === 'youtube' ? getYouTubeEmbedUrl(safeUrl) : null;
  const vimeoEmbed = resolvedProvider === 'vimeo' ? getVimeoEmbedUrl(safeUrl) : null;
  const isEmbed = resolvedProvider === 'youtube' || resolvedProvider === 'vimeo';
  const embedSrc = youtubeEmbed || vimeoEmbed;

  const fallbackThumb =
    posterUrl?.trim() || (resolvedProvider === 'youtube' ? getYouTubeThumbnailUrl(safeUrl) : null);

  // Embed iframe only loads after explicit user click (never autoplays or loads passively)
  const [embedActivated, setEmbedActivated] = useState(false);

  // Direct HTML5 video state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    setEmbedActivated(false);
    setLoadError(false);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [safeUrl]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!safeUrl) {
    return (
      <div className="ios-card p-6 flex items-center gap-3 text-sm text-ink-muted">
        <AlertCircle className="w-5 h-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>رابط الفيديو غير صالح أو غير متاح حالياً.</span>
      </div>
    );
  }

  const handleActivateEmbed = () => {
    pauseAudio();
    setEmbedActivated(true);
  };

  const toggleVideoPlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      pauseAudio();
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
      className="ios-card overflow-hidden border border-[var(--border-hairline)] shadow-sm"
      aria-label={`مشغل فيديو المساحة: ${title}`}
    >
      {/* Branded header strip */}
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
        <span className="text-[11px] text-ink-muted font-medium">
          {resolvedProvider === 'youtube'
            ? 'تضمين YouTube الرسمي'
            : resolvedProvider === 'vimeo'
            ? 'تضمين Vimeo الرسمي'
            : 'فيديو مباشر'}
        </span>
      </div>

      {/* Viewport */}
      {isEmbed ? (
        !embedSrc ? (
          <div className="aspect-video bg-surface-subtle flex flex-col items-center justify-center p-6 text-center gap-2 text-sm text-ink-secondary">
            <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
            <span>رابط التضمين غير صالح حالياً.</span>
          </div>
        ) : embedActivated ? (
          <div className="aspect-video w-full bg-black">
            <iframe
              src={embedSrc}
              title={title}
              className="w-full h-full"
              allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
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
                className="w-full h-full object-cover opacity-80 group-hover:scale-[1.02] transition-transform duration-300"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-slate-950/25 flex flex-col items-center justify-center gap-3 p-4">
              <span className="w-16 h-16 rounded-full bg-accent text-white shadow-xl inline-flex items-center justify-center group-hover:scale-105 transition-transform">
                <Play className="w-7 h-7 mr-0.5 fill-current" />
              </span>
              <span className="text-xs sm:text-sm font-semibold text-white bg-slate-950/55 backdrop-blur-xs px-4 py-1.5 rounded-full">
                اضغط لتحميل ومشاهدة الفيديو
              </span>
            </div>
          </button>
        )
      ) : loadError ? (
        <div className="aspect-video bg-surface-subtle flex flex-col items-center justify-center p-6 text-center gap-2 text-sm text-ink-secondary">
          <AlertCircle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
          <span>تعذّر تحميل ملف الفيديو. تحقق من صلاحية الرابط أو اتصال الشبكة.</span>
        </div>
      ) : (
        <div className="bg-black">
          <div className="relative aspect-video w-full bg-black">
            <video
              ref={videoRef}
              src={safeUrl}
              poster={fallbackThumb || undefined}
              playsInline
              preload="metadata"
              onClick={toggleVideoPlay}
              onPlay={() => {
                pauseAudio();
                setIsPlaying(true);
              }}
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
                <span className="w-16 h-16 rounded-full bg-accent text-white shadow-xl inline-flex items-center justify-center hover:scale-105 transition-transform">
                  <Play className="w-7 h-7 mr-0.5 fill-current" />
                </span>
              </button>
            )}
          </div>

          {/* ALMASAHA Branded Control Bar */}
          <div className="px-3.5 sm:px-4 py-2.5 bg-surface hairline-t flex flex-wrap items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={toggleVideoPlay}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              className="ios-tap w-9 h-9 rounded-full bg-accent hover:bg-accent-hover text-white inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 mr-0.5" />}
            </button>

            <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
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
              className="almasaha-range flex-1 min-w-[90px]"
            />

            <span className="text-[11px] font-mono tabular-nums text-ink-muted shrink-0">
              {formatDuration(duration)}
            </span>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={isMuted ? 'إعادة الصوت' : 'كتم الصوت'}
                className="text-ink-muted hover:text-ink cursor-pointer p-1"
              >
                {isMuted || volume === 0 ? (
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
                value={isMuted ? 0 : volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="مستوى صوت الفيديو"
                style={{ '--range-pct': `${(isMuted ? 0 : volume) * 100}%` } as CSSProperties}
                className="almasaha-range w-16"
              />
            </div>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              className="ios-tap w-8 h-8 rounded-full text-ink-secondary hover:text-ink hover:bg-surface-subtle inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize className="w-4 h-4" />
              ) : (
                <Maximize className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
