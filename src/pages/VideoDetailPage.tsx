import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { fetchVideoBySlug } from '../services/contentService';
import {
  formatArabicDate,
  formatDuration,
  getEmbedUrl,
  sanitizeUrl,
} from '../lib/utils';
import { applyPageSeo, buildVideoSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { VideoItem } from '../types/database';

export function VideoDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [video, setVideo] = useState<VideoItem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    fetchVideoBySlug(slug)
      .then((v) => {
        setVideo(v);
        if (v) {
          applyPageSeo({
            title: v.title,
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

  if (loading) return <div className="max-w-4xl mx-auto px-4 py-20 text-center text-sm text-ink-muted">جارٍ التحميل...</div>;
  if (!video) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-24 text-center space-y-4">
        <h1 className="font-display text-3xl text-ink">المادة المرئية غير موجودة</h1>
        <Link to="/videos" className="text-sm text-accent hover:underline inline-flex items-center gap-1">
          <ArrowRight className="w-4 h-4" /> العودة إلى المرئيات
        </Link>
      </div>
    );
  }

  const safeUrl = sanitizeUrl(video.video_url);
  const embedUrl = safeUrl ? getEmbedUrl(safeUrl, video.embed_provider) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 animate-soft-enter">
      <Link to="/videos" className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1.5">
        <ArrowRight className="w-3.5 h-3.5" /> العودة إلى المرئيات
      </Link>

      <div className="rounded-2xl overflow-hidden bg-black aspect-video relative shadow-sm">
        {embedUrl ? (
          <iframe
            src={embedUrl}
            title={video.title}
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : safeUrl ? (
          <video controls poster={video.cover_image_url || undefined} src={safeUrl} className="w-full h-full" preload="metadata" />
        ) : (
          <div className="w-full h-full relative">
            <EditorialImage src={video.cover_image_url} alt={video.title} aspectClass="aspect-video" />
            <div className="absolute inset-0 bg-black/55 flex items-center justify-center p-6 text-center">
              <p className="text-sm text-white max-w-md leading-relaxed">
                لا يوجد ملف فيديو مرفق حالياً. يمكنك رفع الفيديو إلى Supabase Storage أو إضافة رابط تضمين صالح من لوحة الإدارة.
              </p>
            </div>
          </div>
        )}
      </div>

      <header className="space-y-3 max-w-3xl">
        <p className="text-xs text-ink-muted">
          <span className="text-accent">{video.category?.name_ar || 'مرئيات'}</span> ·{' '}
          {formatArabicDate(video.published_at)} ·{' '}
          <span className="font-mono tabular-nums">{formatDuration(video.duration_seconds)}</span>
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">{video.title}</h1>
        <p className="text-base text-ink-secondary leading-relaxed">{video.description}</p>
      </header>
    </div>
  );
}
