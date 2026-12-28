import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Play, Youtube } from 'lucide-react';
import { fetchVideos, peekVideos } from '../services/contentService';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { VideoItem } from '../types/database';

export function VideosPage() {
  const cachedVideos = peekVideos();
  const [videos, setVideos] = useState<VideoItem[]>(() => cachedVideos ?? []);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(() => cachedVideos === undefined);

  useEffect(() => {
    applyPageSeo({
      title: 'المرئيات والفيديو | المساحة',
      description: 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من المساحة.',
      path: '/videos',
      jsonLd: buildCollectionSchema('المرئيات والفيديو', 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من مجلة المساحة.', '/videos'),
    });
    fetchVideos()
      .then(setVideos)
      .catch(() => {
        // Keep cached videos visible on transient refresh error
      })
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
      <EditorialPageHeader
        kicker="صورة ووثائقي"
        title="المرئيات"
        description="مقالات بصرية وأفلام قصيرة ولقاءات ثقافية مصوّرة توثّق العمارة والفن والمدينة والإنسان."
      />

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
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-56 sm:h-64 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : visibleVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title="لا توجد مواد مرئية منشورة حالياً"
          description="ستظهر المواد المرئية والوثائقية هنا فور نشرها من لوحة الإدارة."
        />
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 lg:gap-5">
          {visibleVideos.map((vid) => (
            <Link
              key={vid.id}
              to={`/video/${vid.slug}`}
              className="ios-tap editorial-card-hover ios-card overflow-hidden group flex flex-col"
            >
              <div className="relative overflow-hidden">
                <EditorialImage
                  src={vid.cover_image_url}
                  alt={vid.title}
                  aspectClass="aspect-video"
                />
                <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-white/92 text-ink flex items-center justify-center shadow-md">
                    <Play className="w-4 h-4 sm:w-5 sm:h-5 mr-0.5 fill-current" />
                  </span>
                </div>
                {vid.duration_seconds > 0 && (
                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono tabular-nums">
                    {formatDuration(vid.duration_seconds)}
                  </span>
                )}
              </div>
              <div className="p-3 sm:p-4 space-y-1.5 flex-1 flex flex-col">
                <p className="text-[10px] sm:text-xs text-ink-muted truncate flex items-center gap-1.5">
                  <span className="text-accent font-semibold truncate">
                    {vid.category?.name_ar || 'مرئيات'}
                  </span>
                  {vid.embed_provider === 'youtube' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <Youtube className="w-3 h-3 text-rose-500" />
                        YouTube
                      </span>
                    </>
                  )}
                </p>
                <h2 className="text-[13px] sm:text-base font-bold text-ink leading-snug group-hover:text-accent transition-colors line-clamp-2">
                  {vid.title}
                </h2>
                {vid.description && (
                  <p className="hidden sm:block text-xs text-ink-secondary leading-relaxed line-clamp-2">
                    {vid.description}
                  </p>
                )}
                <p className="mt-auto pt-2 hairline-t text-[10px] sm:text-[11px] text-ink-muted">
                  {formatArabicDate(vid.published_at)}
                </p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
