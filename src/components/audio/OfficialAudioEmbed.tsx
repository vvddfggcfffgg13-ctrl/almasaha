import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, Loader2 } from 'lucide-react';
import {
  classifyAudioUrl,
  getExternalPlatformLabel,
  getSpotifyEmbedUrl,
  getYouTubeEmbedUrl,
} from '../../lib/mediaMeta';
import { loadSoundCloudWidgetApi, resolveSoundCloudTrack } from '../../lib/soundcloud';
import { useAudioPlayer } from '../../contexts/AudioPlayerContext';
import { AnimatedAudioLogo } from './AnimatedAudioLogo';
import { AudioWaveBars } from './AudioWaveBars';

interface OfficialAudioEmbedProps {
  url: string;
  title: string;
  logoId?: number | null;
  allowOfficialEmbed?: boolean;
  showSourceLink?: boolean;
}

/**
 * Policy-compliant official embed player for external audio platforms
 * (SoundCloud, Spotify, YouTube) that require their own visible player/branding.
 *
 * - Never extracts unauthorized audio streams.
 * - Never hides mandatory platform attribution or controls.
 * - Never fakes wave motion when playback state cannot be verified.
 * - Automatically pauses ALMASAHA's centralized HTML5 player when playing so
 *   two audio sources never play at the same time.
 */
export function OfficialAudioEmbed({
  url,
  title,
  logoId,
  allowOfficialEmbed = true,
  showSourceLink = true,
}: OfficialAudioEmbedProps) {
  const { pauseAudio } = useAudioPlayer();
  const kind = classifyAudioUrl(url);
  const platformLabel = getExternalPlatformLabel(kind);

  const scIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [scLoading, setScLoading] = useState(kind === 'soundcloud' && allowOfficialEmbed);
  const [scWidgetUrl, setScWidgetUrl] = useState<string | null>(null);
  const [scError, setScError] = useState<string | null>(null);
  const [scAuthor, setScAuthor] = useState<string | null>(null);
  const [isVerifiedPlaying, setIsVerifiedPlaying] = useState(false);

  useEffect(() => {
    setIsVerifiedPlaying(false);
    if (kind !== 'soundcloud' || !allowOfficialEmbed) {
      setScLoading(false);
      setScWidgetUrl(null);
      setScError(null);
      return;
    }

    let cancelled = false;
    setScLoading(true);
    setScError(null);

    void resolveSoundCloudTrack(url, { color: '#2563eb' })
      .then((res) => {
        if (cancelled) return;
        if (res.ok && res.playable && res.widgetUrl) {
          setScWidgetUrl(res.widgetUrl);
          setScAuthor(res.authorName || null);
          setScError(null);
        } else {
          setScWidgetUrl(null);
          setScError(
            res.error || 'تعذّر تحميل التضمين الرسمي لهذا العمل. يمكنك فتحه في مصدره الأصلي.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setScLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url, kind, allowOfficialEmbed]);

  // Bind official SoundCloud Widget API events so our animated logo responds ONLY to real playback
  useEffect(() => {
    const iframe = scIframeRef.current;
    if (kind !== 'soundcloud' || !scWidgetUrl || !iframe) return;

    let cancelled = false;
    void loadSoundCloudWidgetApi().then((SC) => {
      if (cancelled || !SC?.Widget || !scIframeRef.current) return;
      try {
        const widget = SC.Widget(scIframeRef.current);
        const E = SC.Widget.Events;

        widget.bind(E.PLAY, () => {
          if (cancelled) return;
          pauseAudio();
          setIsVerifiedPlaying(true);
        });
        widget.bind(E.PAUSE, () => {
          if (cancelled) return;
          setIsVerifiedPlaying(false);
        });
        widget.bind(E.FINISH, () => {
          if (cancelled) return;
          setIsVerifiedPlaying(false);
        });
        widget.bind(E.ERROR, () => {
          if (cancelled) return;
          setIsVerifiedPlaying(false);
        });
      } catch {
        // Ignore cross-origin widget binding failures gracefully
      }
    });

    return () => {
      cancelled = true;
    };
  }, [kind, scWidgetUrl, pauseAudio]);

  const spotifyEmbedUrl = kind === 'spotify' ? getSpotifyEmbedUrl(url) : null;
  const youtubeEmbedUrl = kind === 'youtube' ? getYouTubeEmbedUrl(url) : null;

  const canRenderEmbed =
    allowOfficialEmbed &&
    ((kind === 'soundcloud' && Boolean(scWidgetUrl) && !scError) ||
      (kind === 'spotify' && Boolean(spotifyEmbedUrl)) ||
      (kind === 'youtube' && Boolean(youtubeEmbedUrl)));

  const statusText = isVerifiedPlaying
    ? 'حركة بصرية متزامنة مع التشغيل'
    : 'يتطلب هذا المصدر مشغّله الرسمي';

  return (
    <div className="rounded-2xl bg-surface-subtle/80 hairline p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 hairline-b">
        <div className="inline-flex items-center gap-2.5 min-w-0">
          <AudioWaveBars isPlaying={isVerifiedPlaying} variant="compact" />
          <span className="text-xs font-semibold text-accent truncate">
            مشغّل المساحة · تضمين رسمي ({platformLabel})
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="hidden sm:inline">{statusText}</span>
          {showSourceLink && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              <span>فتح في المصدر الأصلي</span>
            </a>
          )}
        </div>
      </div>

      {/* ALMASAHA animated logo header — stays calm when paused or when playback state is unavailable */}
      <div className="flex items-center gap-3.5">
        <AnimatedAudioLogo
          logoId={logoId}
          isPlaying={isVerifiedPlaying}
          size="md"
          className="shrink-0"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-bold text-ink truncate">{title}</p>
          <p className="text-xs text-ink-muted leading-relaxed">
            {allowOfficialEmbed
              ? `يُعرض التضمين الرسمي لمنصة ${platformLabel}${scAuthor ? ` (${scAuthor})` : ''} احتراماً لحقوق الاستضافة والعناصر الإلزامية للمصدر.`
              : 'تم إيقاف التضمين الرسمي لهذا العمل من قِبل الإدارة. يمكنك الاستماع عبر الرابط الأصلي.'}
          </p>
        </div>
      </div>

      {/* Official Visible Embed */}
      {allowOfficialEmbed ? (
        kind === 'soundcloud' ? (
          scLoading ? (
            <div className="p-4 rounded-xl bg-surface hairline flex items-center gap-2.5 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
              <span>جارٍ تحميل المشغّل الرسمي...</span>
            </div>
          ) : canRenderEmbed && scWidgetUrl ? (
            <div className="rounded-xl overflow-hidden hairline bg-surface">
              <iframe
                ref={scIframeRef}
                title={`المشغّل الرسمي — ${title}`}
                src={scWidgetUrl}
                allow="autoplay; encrypted-media"
                className="w-full h-[126px] border-0 block"
              />
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{scError || 'لا يتيح هذا العمل التضمين الرسمي حالياً.'}</span>
              </span>
              {showSourceLink && (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح في المصدر الأصلي</span>
                </a>
              )}
            </div>
          )
        ) : kind === 'spotify' ? (
          canRenderEmbed && spotifyEmbedUrl ? (
            <div
              className="rounded-xl overflow-hidden hairline bg-surface"
              onClick={() => pauseAudio()}
            >
              <iframe
                title={`المشغّل الرسمي — ${title}`}
                src={`${spotifyEmbedUrl}?utm_source=generator`}
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
                className="w-full h-[152px] border-0 block"
              />
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-amber-500/12 text-amber-900 dark:text-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>رابط Spotify المختصر لا يدعم التضمين التلقائي. استخدم رابط open.spotify.com الكامل أو افتح المصدر الأصلي.</span>
              </span>
              {showSourceLink && (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>فتح في المصدر الأصلي</span>
                </a>
              )}
            </div>
          )
        ) : kind === 'youtube' && youtubeEmbedUrl ? (
          <div
            className="aspect-video w-full rounded-xl overflow-hidden bg-black hairline"
            onClick={() => pauseAudio()}
          >
            <iframe
              title={`المشغّل الرسمي — ${title}`}
              src={youtubeEmbedUrl}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              loading="lazy"
              className="w-full h-full border-0 block"
            />
          </div>
        ) : null
      ) : null}
    </div>
  );
}
