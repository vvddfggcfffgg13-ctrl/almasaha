import { useState } from 'react';
import { ExternalLink, Play, AlertCircle } from 'lucide-react';
import {
  getNewsCategoryLabel,
  type NewsItem,
  type NewsVideoInfo,
} from '../../lib/newsTypes';

function isSafeHttpUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeHttpsUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function buildAutoplayEmbedUrl(raw: string): string | null {
  if (!isSafeHttpsUrl(raw)) return null;
  try {
    const u = new URL(raw);
    u.searchParams.set('autoplay', '1');
    return u.toString();
  } catch {
    return null;
  }
}

function formatDuration(seconds: number | null | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function getProviderLabel(provider: NewsVideoInfo['provider']): string {
  switch (provider) {
    case 'youtube':
      return 'YouTube';
    case 'vimeo':
      return 'Vimeo';
    case 'dailymotion':
      return 'Dailymotion';
    case 'direct':
      return 'فيديو مباشر';
    default:
      return 'رابط خارجي';
  }
}

/**
 * Inline editorial video player displayed directly inside the news article flow
 * (NO separate card box, border chrome, or header bar).
 */
export function NewsVideoPlayer({
  item,
  video,
}: {
  item: Pick<NewsItem, 'title' | 'category' | 'imageUrl' | 'sourceName' | 'sourceUrl'>;
  video: NewsVideoInfo;
}) {
  const [playing, setPlaying] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);

  const safeWatchUrl = isSafeHttpUrl(video.url)
    ? video.url
    : isSafeHttpUrl(item.sourceUrl)
    ? item.sourceUrl
    : null;
  const safeEmbedUrl =
    video.embeddable && video.provider !== 'direct'
      ? buildAutoplayEmbedUrl(video.embedUrl || '')
      : null;
  const safeDirectUrl =
    video.embeddable && video.provider === 'direct' && isSafeHttpUrl(video.url)
      ? video.url
      : null;
  const canPlayInline = Boolean(safeEmbedUrl || safeDirectUrl);

  const rawThumb = !thumbFailed ? video.thumbnailUrl || item.imageUrl : null;
  const safeThumb = isSafeHttpUrl(rawThumb) ? rawThumb : null;
  const durationLabel = formatDuration(video.durationSeconds);
  const coverTitle = video.title || video.coverMeta?.headline || item.title;
  const coverCategory = video.coverMeta?.categoryLabel || getNewsCategoryLabel(item.category);
  const coverSource = video.sourceName || video.coverMeta?.sourceLabel || item.sourceName;

  if (!safeWatchUrl && !canPlayInline) {
    return null;
  }

  return (
    <figure className="w-full space-y-2" aria-label="فيديو مرفق بالخبر">
      <div className="relative w-full aspect-[16/9] bg-[#0B1220] rounded-xl overflow-hidden">
        {playing && safeDirectUrl ? (
          <video
            src={safeDirectUrl}
            poster={safeThumb || undefined}
            controls
            autoPlay
            playsInline
            preload="metadata"
            className="w-full h-full object-contain bg-black"
          />
        ) : playing && safeEmbedUrl ? (
          <iframe
            src={safeEmbedUrl}
            title={coverTitle}
            className="w-full h-full border-0"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            loading="lazy"
          />
        ) : (
          <div className="relative w-full h-full flex flex-col justify-between p-4 sm:p-6 select-none">
            {safeThumb ? (
              <>
                <img
                  src={safeThumb}
                  alt={coverTitle}
                  referrerPolicy="no-referrer"
                  onError={() => setThumbFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#070B14]/88 via-[#070B14]/35 to-[#070B14]/40" />
              </>
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#0B1220]" />
            )}

            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold tracking-wide text-white/90 drop-shadow">
                ALMASAHA · {coverCategory}
              </span>
              {durationLabel && (
                <span className="px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-semibold tabular-nums">
                  {durationLabel}
                </span>
              )}
            </div>

            <div className="relative z-10 flex flex-col items-center justify-center text-center gap-3 my-auto">
              {canPlayInline ? (
                <button
                  type="button"
                  onClick={() => setPlaying(true)}
                  aria-label={`تشغيل الفيديو: ${coverTitle}`}
                  className="ios-tap group flex items-center gap-2.5 px-5 py-3 rounded-full bg-white/95 hover:bg-white text-[#0B1220] font-bold text-sm shadow-xl cursor-pointer transition-transform hover:scale-[1.03]"
                >
                  <span className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center">
                    <Play className="w-4 h-4 fill-current mr-[-2px]" />
                  </span>
                  <span>تشغيل الفيديو</span>
                </button>
              ) : (
                <div className="max-w-md bg-black/70 backdrop-blur-sm rounded-xl px-4 py-3.5 space-y-2.5 text-white">
                  <p className="flex items-center justify-center gap-1.5 text-xs font-medium text-amber-300">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{video.nonEmbeddableReason || 'هذا الفيديو غير متاح للتضمين داخل الصفحة من مصدره.'}</span>
                  </p>
                  {safeWatchUrl && (
                    <a
                      href={safeWatchUrl}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="ios-tap inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-accent text-white text-xs font-bold hover:opacity-95"
                    >
                      <span>مشاهدة الفيديو في المصدر الأصلي</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <p className="relative z-10 text-white font-semibold text-sm sm:text-base leading-snug line-clamp-2 drop-shadow">
              {coverTitle}
            </p>
          </div>
        )}
      </div>

      {/* Subtle inline caption / attribution line (no card footer) */}
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted px-0.5">
        <span>
          {getProviderLabel(video.provider)}
          {coverSource ? ` · ${coverSource}` : ''}
          {video.license ? ` · ${video.license}` : ''}
        </span>
        {safeWatchUrl && (
          <a
            href={safeWatchUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-flex items-center gap-1 text-accent hover:underline font-medium"
          >
            <span>المصدر الأصلي</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </figcaption>
    </figure>
  );
}
