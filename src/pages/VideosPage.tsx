import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film } from 'lucide-react';
import { fetchVideos } from '../services/contentService';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import type { VideoItem } from '../types/database';

export function VideosPage() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyPageSeo({
      title: 'المرئيات والفيديو | المساحة',
      description: 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من المساحة.',
      path: '/videos',
      jsonLd: buildCollectionSchema('المرئيات والفيديو', 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من مجلة المساحة.', '/videos'),
    });
    fetchVideos()
      .then(setVideos)
      .catch(() => setVideos([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <header className="max-w-3xl space-y-2">
        <p className="text-xs text-accent font-semibold">صورة ووثائقي</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">المرئيات</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          مقالات بصرية وأفلام قصيرة ولقاءات ثقافية مصوّرة توثّق العمارة والفن والمدينة والإنسان.
        </p>
      </header>

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-64 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : videos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title="لا توجد مواد مرئية منشورة حالياً"
          description="ستظهر المواد المرئية والوثائقية هنا فور نشرها من لوحة الإدارة."
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {videos.map((vid) => (
            <Link key={vid.id} to={`/video/${vid.slug}`} className="ios-tap ios-card p-3.5 group space-y-3">
              <div className="relative">
                <EditorialImage src={vid.cover_image_url} alt={vid.title} aspectClass="aspect-video" className="rounded-xl" />
                <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[11px] font-mono tabular-nums">
                  {formatDuration(vid.duration_seconds)}
                </span>
              </div>
              <div className="px-1 pb-1 space-y-1.5">
                <p className="text-xs text-ink-muted">
                  {vid.category?.name_ar || 'مرئيات'} · {formatArabicDate(vid.published_at)}
                </p>
                <h2 className="text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {vid.title}
                </h2>
                <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">{vid.description}</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
