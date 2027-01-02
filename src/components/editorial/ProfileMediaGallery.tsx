import React, { useMemo, useState } from 'react';
import {
  ExternalLink,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  X,
} from 'lucide-react';
import {
  MEDIA_SUBTYPE_OPTIONS,
  MEDIA_TYPE_LABELS,
  type MediaPostItem,
} from '../../services/platformService';

interface ProfileMediaGalleryProps {
  items: MediaPostItem[];
  ownerName: string;
  title?: string;
}

const SUBTYPE_LABEL_MAP = new Map<string, string>(
  MEDIA_SUBTYPE_OPTIONS.filter((o) => o.value).map((o) => [o.value, o.label])
);

function getEmbedVideoUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(v)}`;
      if (u.pathname.startsWith('/embed/')) return rawUrl;
    }
    if (u.hostname === 'youtu.be') {
      const id = u.pathname.replace('/', '').trim();
      if (id) return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`;
    }
    if (u.hostname.includes('vimeo.com')) {
      const parts = u.pathname.split('/').filter(Boolean);
      const id = parts[parts.length - 1];
      if (id && /^\d+$/.test(id)) return `https://player.vimeo.com/video/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const ProfileMediaGallery: React.FC<ProfileMediaGalleryProps> = ({
  items,
  ownerName,
  title = 'المعرض الإعلامي',
}) => {
  const [filter, setFilter] = useState<'all' | 'image' | 'video' | 'audio' | 'document'>('all');
  const [lightboxItem, setLightboxItem] = useState<MediaPostItem | null>(null);

  const safeItems = useMemo(
    () => items.filter((item) => item && isSafeHttpUrl(item.media_url)),
    [items]
  );

  const counts = useMemo(() => {
    const c = { image: 0, video: 0, audio: 0, document: 0 };
    for (const item of safeItems) {
      if (item.media_type in c) c[item.media_type] += 1;
    }
    return c;
  }, [safeItems]);

  const filtered = useMemo(
    () => (filter === 'all' ? safeItems : safeItems.filter((i) => i.media_type === filter)),
    [safeItems, filter]
  );

  if (safeItems.length === 0) return null;

  const images = filtered.filter((i) => i.media_type === 'image');
  const videos = filtered.filter((i) => i.media_type === 'video');
  const audios = filtered.filter((i) => i.media_type === 'audio');
  const docs = filtered.filter((i) => i.media_type === 'document');

  const metaLine = (item: MediaPostItem) => {
    const parts: string[] = [];
    if (item.media_subtype && SUBTYPE_LABEL_MAP.has(item.media_subtype)) {
      parts.push(SUBTYPE_LABEL_MAP.get(item.media_subtype)!);
    }
    if (item.media_date) parts.push(item.media_date);
    if (item.creator_credit) parts.push(`تصوير / إعداد: ${item.creator_credit}`);
    if (item.source_credit) parts.push(`المصدر: ${item.source_credit}`);
    return parts;
  };

  return (
    <section className="space-y-6" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-ink">{title}</h2>
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full text-xs">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors whitespace-nowrap ${
              filter === 'all' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            الكل ({safeItems.length})
          </button>
          {counts.image > 0 && (
            <button
              type="button"
              onClick={() => setFilter('image')}
              className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors whitespace-nowrap ${
                filter === 'image' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              صور ({counts.image})
            </button>
          )}
          {counts.video > 0 && (
            <button
              type="button"
              onClick={() => setFilter('video')}
              className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors whitespace-nowrap ${
                filter === 'video' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              فيديو ({counts.video})
            </button>
          )}
          {counts.audio > 0 && (
            <button
              type="button"
              onClick={() => setFilter('audio')}
              className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors whitespace-nowrap ${
                filter === 'audio' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              صوتيات ({counts.audio})
            </button>
          )}
          {counts.document > 0 && (
            <button
              type="button"
              onClick={() => setFilter('document')}
              className={`px-3 py-1 rounded-full font-medium cursor-pointer transition-colors whitespace-nowrap ${
                filter === 'document' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              وثائق ({counts.document})
            </button>
          )}
        </div>
      </div>

      {/* Images Grid with Lightbox */}
      {images.length > 0 && (
        <div className="space-y-3">
          {filter === 'all' && (
            <h3 className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-accent" />
              <span>الصور ({images.length})</span>
            </h3>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {images.map((item) => {
              const meta = metaLine(item);
              return (
                <figure
                  key={item.id}
                  className="rounded-2xl overflow-hidden bg-surface hairline flex flex-col group"
                >
                  <button
                    type="button"
                    onClick={() => setLightboxItem(item)}
                    className="block aspect-[4/3] w-full bg-surface-subtle overflow-hidden cursor-zoom-in"
                    aria-label={`عرض الصورة: ${item.title}`}
                  >
                    <img
                      src={item.thumbnail_url || item.media_url}
                      alt={item.alt_text || item.title || ownerName}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  </button>
                  <figcaption className="p-3.5 space-y-1 flex-1 flex flex-col">
                    <p className="text-sm font-bold text-ink line-clamp-2">{item.title}</p>
                    {item.caption && (
                      <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2">
                        {item.caption}
                      </p>
                    )}
                    {meta.length > 0 && (
                      <p className="text-[11px] text-ink-muted pt-1 mt-auto">
                        {meta.join(' · ')}
                      </p>
                    )}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </div>
      )}

      {/* Videos */}
      {videos.length > 0 && (
        <div className="space-y-3">
          {filter === 'all' && (
            <h3 className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5 text-accent" />
              <span>المقابلات والمرئيات ({videos.length})</span>
            </h3>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {videos.map((item) => {
              const embedUrl = getEmbedVideoUrl(item.media_url);
              const meta = metaLine(item);
              const isDirectVideo = /\.(mp4|webm|ogg|mov)(\?|$)/i.test(item.media_url);
              return (
                <article
                  key={item.id}
                  className="rounded-2xl overflow-hidden bg-surface hairline flex flex-col"
                >
                  <div className="aspect-video w-full bg-black/90 overflow-hidden">
                    {embedUrl ? (
                      <iframe
                        src={embedUrl}
                        title={item.title}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="w-full h-full border-0"
                      />
                    ) : isDirectVideo ? (
                      <video
                        controls
                        preload="metadata"
                        poster={item.thumbnail_url || undefined}
                        src={item.media_url}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <a
                        href={item.media_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-full flex flex-col items-center justify-center gap-2 text-white/90 hover:text-white p-4 text-center"
                      >
                        <Film className="w-8 h-8" />
                        <span className="text-xs font-medium inline-flex items-center gap-1">
                          مشاهدة الفيديو في المصدر <ExternalLink className="w-3.5 h-3.5" />
                        </span>
                      </a>
                    )}
                  </div>
                  <div className="p-3.5 space-y-1">
                    <p className="text-sm font-bold text-ink">{item.title}</p>
                    {item.caption && <p className="text-xs text-ink-secondary leading-relaxed">{item.caption}</p>}
                    {meta.length > 0 && <p className="text-[11px] text-ink-muted pt-1">{meta.join(' · ')}</p>}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Audio Recordings */}
      {audios.length > 0 && (
        <div className="space-y-3">
          {filter === 'all' && (
            <h3 className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
              <FileAudio className="w-3.5 h-3.5 text-accent" />
              <span>التسجيلات الصوتية ({audios.length})</span>
            </h3>
          )}
          <div className="space-y-3">
            {audios.map((item) => {
              const meta = metaLine(item);
              return (
                <article
                  key={item.id}
                  className="rounded-2xl bg-surface hairline p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-bold text-ink">{item.title}</p>
                      {item.caption && <p className="text-xs text-ink-secondary leading-relaxed">{item.caption}</p>}
                      {meta.length > 0 && <p className="text-[11px] text-ink-muted">{meta.join(' · ')}</p>}
                    </div>
                    <a
                      href={item.media_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-accent hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>فتح</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                  <audio controls preload="metadata" src={item.media_url} className="w-full h-10" />
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Documents & Press Materials */}
      {docs.length > 0 && (
        <div className="space-y-3">
          {filter === 'all' && (
            <h3 className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-accent" />
              <span>الوثائق والمواد الصحفية ({docs.length})</span>
            </h3>
          )}
          <div className="divide-y divide-[var(--border-hairline)] rounded-2xl bg-surface hairline overflow-hidden">
            {docs.map((item) => {
              const meta = metaLine(item);
              return (
                <a
                  key={item.id}
                  href={item.media_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 flex items-start justify-between gap-3 hover:bg-surface-subtle/50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-accent-soft text-accent flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-bold text-ink">{item.title}</p>
                      {item.caption && <p className="text-xs text-ink-secondary line-clamp-2">{item.caption}</p>}
                      {meta.length > 0 && <p className="text-[11px] text-ink-muted">{meta.join(' · ')}</p>}
                    </div>
                  </div>
                  <span className="text-xs font-medium text-accent inline-flex items-center gap-1 shrink-0">
                    <span>عرض</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </span>
                </a>
              );
            })}
          </div>
        </div>
      )}

      {/* Lightbox Modal for Images */}
      {lightboxItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title}
          onClick={() => setLightboxItem(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-4xl w-full max-h-[90vh] flex flex-col gap-3"
          >
            <div className="flex items-center justify-between text-white">
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">{lightboxItem.title}</p>
                <p className="text-[11px] text-white/70">
                  {[MEDIA_TYPE_LABELS[lightboxItem.media_type], ...metaLine(lightboxItem)].join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden rounded-2xl bg-black/40">
              <img
                src={lightboxItem.media_url}
                alt={lightboxItem.alt_text || lightboxItem.title}
                referrerPolicy="no-referrer"
                className="max-h-[74vh] max-w-full object-contain"
              />
            </div>
            {lightboxItem.caption && (
              <p className="text-xs text-white/85 text-center leading-relaxed">
                {lightboxItem.caption}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
