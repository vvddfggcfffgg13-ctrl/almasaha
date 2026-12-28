import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Play, Youtube } from 'lucide-react';
import { fetchVideos } from '../services/contentService';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import type { VideoItem } from '../types/database';

export function VideosPage() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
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

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of videos) {
      if (v.category?.slug && v.category?.name_ar) {
        map.set(v.category.slug, v.category.name_ar);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [videos]);

  const visibleVideos =
    selectedCategory === 'all'
      ? videos
      : videos.filter((v) => v.category?.slug === selectedCategory);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      <header className="max-w-3xl space-y-2">
        <p className="text-xs text-accent font-semibold">صورة ووثائقي</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">المرئيات</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          مقالات بصرية وأفلام قصيرة ولقاءات ثقافية مصوّرة توثّق العمارة والفن والمدينة والإنسان.
        </p>
      </header>

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`ios-tap px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-accent text-white'
                : 'bg-surface-subtle text-ink-secondary hover:text-ink'
            }`}
          >
            الكل
          </button>
          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              onClick={() => setSelectedCategory(cat.slug)}
              className={`ios-tap px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                selectedCategory === cat.slug
                  ? 'bg-accent text-white'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-64 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : visibleVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title="لا توجد مواد مرئية منشورة حالياً"
          description="ستظهر المواد المرئية والوثائقية هنا فور نشرها من لوحة الإدارة."
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleVideos.map((vid) => (
            <Link
              key={vid.id}
              to={`/video/${vid.slug}`}
              className="ios-tap ios-card p-3.5 group space-y-3 flex flex-col"
            >
              <div className="relative rounded-xl overflow-hidden">
                <EditorialImage
                  src={vid.cover_image_url}
                  alt={vid.title}
                  aspectClass="aspect-video"
                  className="rounded-xl"
                />
                <div className="absolute inset-0 bg-black/20 group-hover:bg-black/35 transition-colors flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-white/90 text-ink flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                    <Play className="w-5 h-5 mr-0.5 fill-current" />
                  </span>
                </div>
                {vid.embed_provider === 'youtube' && (
                  <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                    <Youtube className="w-3 h-3 text-rose-400" />
                    YouTube
                  </span>
                )}
                {vid.duration_seconds > 0 && (
                  <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[11px] font-mono tabular-nums">
                    {formatDuration(vid.duration_seconds)}
                  </span>
                )}
              </div>
              <div className="px-1 pb-1 space-y-1.5 flex-1">
                <p className="text-xs text-ink-muted">
                  <span className="text-accent font-medium">
                    {vid.category?.name_ar || 'مرئيات'}
                  </span>{' '}
                  · {formatArabicDate(vid.published_at)}
                </p>
                <h2 className="text-lg font-bold text-ink leading-snug group-hover:text-accent transition-colors">
                  {vid.title}
                </h2>
                <p className="text-sm text-ink-secondary leading-relaxed line-clamp-2">
                  {vid.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
