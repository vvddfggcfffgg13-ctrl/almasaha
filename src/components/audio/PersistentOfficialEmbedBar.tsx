import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2 } from 'lucide-react';
import {
  classifyAudioUrl,
  getSpotifyEmbedUrl,
  getYouTubeEmbedUrl,
} from '../../lib/mediaMeta';
import {
  loadSoundCloudWidgetApi,
  resolveSoundCloudTrack,
  type SCWidgetInstance,
} from '../../lib/soundcloud';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import type { PodcastEpisode } from '../../types/database';

interface PersistentOfficialEmbedBarProps {
  episode: PodcastEpisode;
}

/**
 * Visible, policy-compliant official embed bar hosted inside the app-level
 * Global Persistent Player dock.
 *
 * - Mounted once at the application root (outside <Routes>), so navigating
 *   between Home, Poetry, Articles, Profile, etc. never unmounts the iframe
 *   or cuts playback.
 * - Never hides mandatory platform attribution or controls.
 * - Never extracts unauthorized audio streams.
 * - Binds SoundCloud Widget API events/controls bidirectionally so ALMASAHA's
 *   animated logo and card play/pause buttons reflect verified real playback.
 */
export function PersistentOfficialEmbedBar({ episode }: PersistentOfficialEmbedBarProps) {
  const {
    shouldAutoPlayEmbed,
    embedPlayNonce,
    volume,
    reportExternalPlaybackState,
    registerExternalController,
  } = useAudioPlayer();

  const kind = classifyAudioUrl(episode.audio_url);
  const showSourceLink = episode.show_source_link !== false;
  const allowEmbed = episode.allow_official_embed !== false;

  const scIframeRef = useRef<HTMLIFrameElement | null>(null);
  const scWidgetRef = useRef<SCWidgetInstance | null>(null);
  const volumeRef = useRef(volume);
  const [scLoading, setScLoading] = useState(kind === 'soundcloud' && allowEmbed);
  const [scWidgetUrl, setScWidgetUrl] = useState<string | null>(null);
  const [scError, setScError] = useState<string | null>(null);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  // Resolve SoundCloud track via official public oEmbed endpoint
  useEffect(() => {
    if (kind !== 'soundcloud' || !allowEmbed) {
      setScLoading(false);
      setScWidgetUrl(null);
      setScError(null);
      registerExternalController(null);
      return;
    }

    let cancelled = false;
    setScLoading(true);
    setScError(null);
    reportExternalPlaybackState({ isLoading: shouldAutoPlayEmbed, isPlaying: false, error: null });

    void resolveSoundCloudTrack(episode.audio_url, { color: '#2563eb' })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.playable && res.widgetUrl) {
          // Ensure auto_play reflects the explicit user gesture on card Play click
          let finalUrl = res.widgetUrl;
          try {
            const parsed = new URL(res.widgetUrl);
            parsed.searchParams.set('auto_play', shouldAutoPlayEmbed ? 'true' : 'false');
            parsed.searchParams.set('visual', 'false');
            parsed.searchParams.set('show_user', 'true');
            finalUrl = parsed.toString();
          } catch {
            // Keep original resolved URL
          }
          setScWidgetUrl(finalUrl);
          setScError(null);
        } else {
          const msg =
            res.error || 'تعذّر تحميل التضمين الرسمي لهذا العمل. يمكنك فتحه في مصدره الأصلي.';
          setScWidgetUrl(null);
          setScError(msg);
          reportExternalPlaybackState({ isLoading: false, isPlaying: false, error: msg });
        }
      })
      .finally(() => {
        if (!cancelled) setScLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // Re-run only when track URL or embed permission changes (NOT on route transitions!)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode.audio_url, kind, allowEmbed, embedPlayNonce]);

  // Bind official SoundCloud Widget API events & expose bidirectional controller
  useEffect(() => {
    if (kind !== 'soundcloud' || !allowEmbed || !scWidgetUrl || !scIframeRef.current) {
      return;
    }

    let cancelled = false;
    void loadSoundCloudWidgetApi().then((SC) => {
      if (cancelled || !SC?.Widget || !scIframeRef.current) return;
      try {
        const widget = SC.Widget(scIframeRef.current);
        scWidgetRef.current = widget;
        const E = SC.Widget.Events;

        widget.bind(E.READY, () => {
          if (cancelled) return;
          try {
            widget.setVolume(Math.round(volumeRef.current * 100));
            widget.getDuration((durMs) => {
              if (!cancelled && Number.isFinite(durMs) && durMs > 0) {
                reportExternalPlaybackState({ duration: Math.round(durMs / 1000) });
              }
            });
            if (shouldAutoPlayEmbed) {
              widget.play();
            }
          } catch {
            // Ignore widget timing quirks
          }
          reportExternalPlaybackState({ isLoading: false });
        });

        widget.bind(E.PLAY, () => {
          if (cancelled) return;
          reportExternalPlaybackState({ isPlaying: true, isLoading: false, error: null });
        });

        widget.bind(E.PAUSE, () => {
          if (cancelled) return;
          reportExternalPlaybackState({ isPlaying: false, isLoading: false });
        });

        widget.bind(E.FINISH, () => {
          if (cancelled) return;
          reportExternalPlaybackState({ isPlaying: false, isLoading: false, currentTime: 0 });
        });

        widget.bind(E.PLAY_PROGRESS, (data?: unknown) => {
          if (cancelled || !data || typeof data !== 'object') return;
          const posMs = Number((data as { currentPosition?: number }).currentPosition);
          if (Number.isFinite(posMs) && posMs >= 0) {
            reportExternalPlaybackState({ currentTime: posMs / 1000 });
          }
        });

        widget.bind(E.ERROR, () => {
          if (cancelled) return;
          reportExternalPlaybackState({
            isPlaying: false,
            isLoading: false,
            error: 'تعذّر تشغيل هذا المقطع عبر المشغّل الرسمي. جرّب فتحه في مصدره الأصلي.',
          });
        });

        registerExternalController({
          togglePlay: () => {
            try {
              widget.toggle();
            } catch {
              // ignore
            }
          },
          pause: () => {
            try {
              widget.pause();
            } catch {
              // ignore
            }
          },
          seek: (sec: number) => {
            try {
              widget.seekTo(Math.max(0, sec * 1000));
            } catch {
              // ignore
            }
          },
          setVolume: (vol: number) => {
            try {
              widget.setVolume(Math.round(Math.max(0, Math.min(1, vol)) * 100));
            } catch {
              // ignore
            }
          },
        });
      } catch {
        reportExternalPlaybackState({ isLoading: false, isPlaying: false });
      }
    });

    return () => {
      cancelled = true;
      scWidgetRef.current = null;
      registerExternalController(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, allowEmbed, scWidgetUrl]);

  // Ensure non-SoundCloud embeds clear external controller
  useEffect(() => {
    if (kind !== 'soundcloud') {
      registerExternalController(null);
    }
  }, [kind, registerExternalController]);

  if (!allowEmbed) {
    return null;
  }

  if (kind === 'soundcloud') {
    if (scLoading) {
      return (
        <div className="px-3 py-2.5 rounded-xl bg-surface/80 hairline flex items-center gap-2 text-xs text-ink-muted">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
          <span>جارٍ تجهيز مشغّل SoundCloud الرسمي...</span>
        </div>
      );
    }
    if (scError || !scWidgetUrl) {
      return (
        <div className="px-3 py-2 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{scError || 'لا يتيح هذا المقطع التضمين الرسمي حالياً.'}</span>
          </span>
          {showSourceLink && (
            <a
              href={episode.audio_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>فتح في المصدر الأصلي</span>
            </a>
          )}
        </div>
      );
    }
    return (
      <div className="rounded-xl overflow-hidden hairline bg-surface">
        <iframe
          ref={scIframeRef}
          title={`المشغّل الرسمي — ${episode.title}`}
          src={scWidgetUrl}
          allow="autoplay; encrypted-media"
          className="w-full h-[96px] border-0 block"
        />
      </div>
    );
  }

  if (kind === 'spotify') {
    const embedUrl = getSpotifyEmbedUrl(episode.audio_url);
    if (!embedUrl) {
      return (
        <div className="px-3 py-2 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>رابط Spotify المختصر لا يدعم التضمين المباشر داخل المشغّل الدائم.</span>
          </span>
          {showSourceLink && (
            <a
              href={episode.audio_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline shrink-0"
            >
              <ExternalLink className="w-3 h-3" />
              <span>فتح في المصدر الأصلي</span>
            </a>
          )}
        </div>
      );
    }
    return (
      <div className="rounded-xl overflow-hidden hairline bg-surface">
        <iframe
          title={`المشغّل الرسمي — ${episode.title}`}
          src={`${embedUrl}?utm_source=generator`}
          allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
          loading="lazy"
          className="w-full h-[80px] border-0 block"
        />
      </div>
    );
  }

  if (kind === 'youtube') {
    const embedUrl = getYouTubeEmbedUrl(episode.audio_url, {
      autoPlay: shouldAutoPlayEmbed,
    });
    if (!embedUrl) return null;
    return (
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="aspect-video w-full sm:w-56 rounded-xl overflow-hidden bg-black hairline shrink-0">
          <iframe
            key={`${episode.id}-${embedPlayNonce}`}
            title={`المشغّل الرسمي — ${episode.title}`}
            src={embedUrl}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0 block"
          />
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed hidden sm:block">
          يستمر تشغيل YouTube الرسمي داخل هذا الشريط أثناء تنقّلك بين صفحات المجلة، مع الحفاظ على عناصر المصدر الإلزامية.
        </p>
      </div>
    );
  }

  return null;
}
