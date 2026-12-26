import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchVideos } from '../services/contentService';
import { formatArabicDate, formatDuration, updateDocumentSeo } from '../lib/utils';
import { EditorialImage } from '../components/ui/EditorialImage';
import type { VideoItem } from '../types/database';

export function VideosPage() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    updateDocumentSeo('المرئيات والفيديو | المساحة', 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من المساحة.');
    fetchVideos().then(setVideos).finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12 animate-soft-enter">
      <header className="max-w-3xl space-y-4 pb-8 hairline-b">
        <p className="text-xs text-accent font-medium">صورة ووثائقي</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold text-ink">المرئيات</h1>
        <p className="text-base text-ink-secondary leading-relaxed">
          مقالات بصرية وأفلام قصيرة ولقاءات ثقافية مصوّرة توثّق العمارة والفن والمدينة والإنسان.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-ink-muted">جارٍ تحميل المواد المرئية...</p>
      ) : videos.length === 0 ? (
        <p className="text-sm text-ink-muted">لا توجد مواد مرئية منشورة حالياً.</p>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-9">
          {videos.map((vid) => (
            <Link key={vid.id} to={`/video/${vid.slug}`} className="group space-y-3">
              <div className="relative">
                <EditorialImage src={vid.cover_image_url} alt={vid.title} aspectClass="aspect-video" className="rounded-lg" />
                <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono tabular-nums">
                  {formatDuration(vid.duration_seconds)}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                {vid.category?.name_ar || 'مرئيات'} · {formatArabicDate(vid.published_at)}
              </p>
              <h2 className="font-display text-2xl font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                {vid.title}
              </h2>
              <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">{vid.description}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
