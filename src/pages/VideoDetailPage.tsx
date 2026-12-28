import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Film, Play, Share2 } from 'lucide-react';
import { fetchVideoBySlug, fetchVideos } from '../services/contentService';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { getMediaExtraMeta, parseKeywords } from '../lib/mediaMeta';
import {
  formatArabicDate,
  formatDuration,
  getEmbedUrl,
  isEditorOrHigher,
  sanitizeUrl,
  shareContent,
} from '../lib/utils';
import { applyPageSeo, buildVideoSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { VideoItem } from '../types/database';

export function VideoDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const isPreviewRequested = searchParams.get('preview') === '1';
  const { role } = useAuth();
  const { toast } = useToast();

  const [video, setVideo] = useState<VideoItem | null>(null);
  const [related, setRelated] = useState<VideoItem[]>([]);
  const [videoLoadError, setVideoLoadError] = useState(false);
  const [loading, setLoading] = useState(true);

  const canPreviewDraft = isPreviewRequested && isEditorOrHigher(role);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setVideoLoadError(false);
    fetchVideoBySlug(slug, { allowUnpublished: canPreviewDraft })
      .then((v) => {
        setVideo(v);
        if (v) {
          const meta = getMediaExtraMeta('video', v.slug || v.id);
          applyPageSeo({
            title: meta.seo_title || v.title,
            description:
              meta.seo_description || v.description || `شاهد «${v.title}» على مجلة المساحة.`,
            path: `/video/${v.slug}`,
            image: v.cover_image_url,
            keywords: parseKeywords(meta.seo_keywords),
            noindex: !v.is_published,
            jsonLd: v.is_published ? buildVideoSchema(v) : null,
          });
          fetchVideos()
            .then((all) => setRelated(all.filter((item) => item.id !== v.id).slice(0, 3)))
            .catch(() => setRelated([]));
        } else {
          applyPageSeo({
            title: 'المادة المرئية غير موجودة',
            path: `/video/${slug}`,
            noindex: true,
          });
        }
      })
      .catch(() => setVideo(null))
      .finally(() => setLoading(false));
  }, [slug, canPreviewDraft]);

  const handleShare = async () => {
    if (!video) return;
    try {
      const res = await shareContent(video.title, video.description || '', `/video/${video.slug}`);
      toast(res === 'copied' ? 'تم نسخ رابط الفيديو.' : 'تمت مشاركة الفيديو.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">
        جارٍ التحميل...
      </div>
    );
  }

  if (!video) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">المادة المرئية غير موجودة</h1>
        <p className="text-sm text-ink-muted">قد يكون الفيديو غير منشور بعد أو تم تغيير رابطه.</p>
        <Link to="/videos" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى المرئيات
        </Link>
      </div>
    );
  }

  const meta = getMediaExtraMeta('video', video.slug || video.id);
  const safeUrl = sanitizeUrl(video.video_url);
  const embedUrl = safeUrl ? getEmbedUrl(safeUrl, video.embed_provider) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8 animate-soft-enter">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/videos" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1.5">
          <ArrowRight className="w-3.5 h-3.5" /> العودة إلى المرئيات
        </Link>
        {!video.is_published && (
          <span className="px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 text-xs font-semibold">
            معاينة مسودة — لا تظهر للزوار
          </span>
        )}
      </div>

      <div className="rounded-2xl overflow-hidden bg-black aspect-video relative shadow-sm">
        {embedUrl ? (
          <iframe
            src={embedUrl}
            title={video.title}
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : safeUrl && !videoLoadError ? (
          <video
            controls
            playsInline
            poster={video.cover_image_url || undefined}
            src={safeUrl}
            onError={() => setVideoLoadError(true)}
            className="w-full h-full"
            preload="metadata"
          />
        ) : (
          <div className="w-full h-full relative">
            <EditorialImage
              src={video.cover_image_url}
              alt={meta.cover_alt || video.title}
              aspectClass="aspect-video"
            />
            <div className="absolute inset-0 bg-black/65 flex flex-col items-center justify-center p-6 text-center gap-2">
              <AlertCircle className="w-7 h-7 text-amber-300" />
              <p className="text-sm text-white max-w-md leading-relaxed">
                {videoLoadError
                  ? 'تعذّر تحميل ملف الفيديو. تحقق من صلاحية الرابط أو اتصال الشبكة.'
                  : 'لا يوجد ملف فيديو مرفق حالياً.'}
              </p>
            </div>
          </div>
        )}
      </div>

      <header className="space-y-3 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-muted">
            <span className="text-accent font-medium">{video.category?.name_ar || 'مرئيات'}</span> ·{' '}
            {formatArabicDate(video.published_at)}
            {video.duration_seconds > 0 && (
              <>
                {' · '}
                <span className="font-mono tabular-nums">
                  {formatDuration(video.duration_seconds)}
                </span>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={handleShare}
            className="ios-tap h-8 px-3.5 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>مشاركة</span>
          </button>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">{video.title}</h1>
        {meta.cover_caption && (
          <p className="text-xs text-ink-muted">{meta.cover_caption}</p>
        )}
        <p className="text-base text-ink-secondary leading-relaxed whitespace-pre-line">
          {video.description}
        </p>
        {(meta.source_name || meta.source_url) && (
          <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span>المصدر:</span>
            {meta.source_url ? (
              <a
                href={meta.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-accent hover:underline"
              >
                {meta.source_name || meta.source_url}
              </a>
            ) : (
              <span className="font-semibold text-ink">{meta.source_name}</span>
            )}
          </div>
        )}
      </header>

      {related.length > 0 && (
        <section className="pt-8 hairline-t space-y-5">
          <h2 className="text-xl font-bold text-ink">مرئيات أخرى</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {related.map((vid) => (
              <Link
                key={vid.id}
                to={`/video/${vid.slug}`}
                className="ios-tap ios-card p-3 group space-y-2.5"
              >
                <div className="relative rounded-xl overflow-hidden aspect-video bg-surface-subtle">
                  {vid.cover_image_url ? (
                    <img
                      src={vid.cover_image_url}
                      alt={vid.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Film className="w-6 h-6 text-ink-muted" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-black/15 flex items-center justify-center">
                    <span className="w-9 h-9 rounded-full bg-white/90 text-ink flex items-center justify-center">
                      <Play className="w-4 h-4 mr-0.5 fill-current" />
                    </span>
                  </div>
                </div>
                <h3 className="text-sm font-bold text-ink group-hover:text-accent transition-colors line-clamp-2 px-1">
                  {vid.title}
                </h3>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
