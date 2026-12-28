import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Copy } from 'lucide-react';
import { fetchVideoBySlug } from '../services/contentService';
import { useToast } from '../contexts/ToastContext';
import { formatArabicDate, getEmbedUrl, sanitizeUrl } from '../lib/utils';
import { formatSecondsToTimecode } from '../lib/mediaHelpers';
import { applyPageSeo, buildVideoSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { VideoItem } from '../types/database';

export function VideoDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { toast } = useToast();
  const [video, setVideo] = useState<VideoItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    setVideoError(false);
    fetchVideoBySlug(slug)
      .then((v) => {
        setVideo(v);
        if (v) {
          applyPageSeo({
            title: `${v.title} | مرئيات المساحة`,
            description: v.description || `شاهد «${v.title}» على مجلة المساحة.`,
            path: `/video/${v.slug}`,
            image: v.cover_image_url,
            noindex: !v.is_published,
            jsonLd: v.is_published ? buildVideoSchema(v) : null,
          });
        } else {
          applyPageSeo({
            title: 'المادة المرئية غير موجودة',
            path: `/video/${slug}`,
            noindex: true,
          });
        }
      })
      .finally(() => setLoading(false));
  }, [slug]);

  const handleCopyLink = async () => {
    if (!video) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/video/${video.slug}`);
      toast('تم نسخ رابط الفيديو.', 'success');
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
        <p className="text-sm text-ink-secondary">
          قد تكون المادة المرئية قيد الإعداد (مسودة) أو تم حذفها.
        </p>
        <Link to="/videos" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى المرئيات
        </Link>
      </div>
    );
  }

  const safeUrl = sanitizeUrl(video.video_url);
  const embedUrl = safeUrl ? getEmbedUrl(safeUrl, video.embed_provider) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-7 animate-soft-enter">
      <div className="flex items-center justify-between gap-3">
        <Link to="/videos" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1.5">
          <ArrowRight className="w-3.5 h-3.5" /> العودة إلى المرئيات
        </Link>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="ios-tap min-h-[34px] px-3.5 rounded-full bg-surface-subtle text-xs font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>نسخ الرابط</span>
        </button>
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
        ) : safeUrl && !videoError ? (
          <video
            controls
            playsInline
            poster={video.cover_image_url || undefined}
            src={safeUrl}
            onError={() => setVideoError(true)}
            className="w-full h-full"
            preload="metadata"
          />
        ) : (
          <div className="w-full h-full relative">
            <EditorialImage src={video.cover_image_url} alt={video.title} aspectClass="aspect-video" />
            <div className="absolute inset-0 bg-black/65 flex items-center justify-center p-6 text-center">
              <div className="space-y-2 max-w-md text-white">
                <AlertTriangle className="w-7 h-7 mx-auto text-amber-300" />
                <p className="text-sm leading-relaxed">
                  {videoError
                    ? 'تعذّر تشغيل ملف الفيديو. تحقق من صلاحية الرابط أو صيغة الملف.'
                    : 'لا يوجد ملف فيديو مرفق حالياً.'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <header className="space-y-3 max-w-3xl">
        <p className="text-xs text-ink-muted">
          <span className="text-accent font-semibold">{video.category?.name_ar || 'مرئيات'}</span> ·{' '}
          {formatArabicDate(video.published_at)}
          {video.duration_seconds > 0 && (
            <>
              {' · '}
              <span className="font-mono tabular-nums">
                {formatSecondsToTimecode(video.duration_seconds)}
              </span>
            </>
          )}
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-snug">
          {video.title}
        </h1>
        <p className="text-base text-ink-secondary leading-relaxed whitespace-pre-line">
          {video.description}
        </p>
      </header>
    </div>
  );
}
