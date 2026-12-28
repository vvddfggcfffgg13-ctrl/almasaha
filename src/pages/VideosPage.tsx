import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Play } from 'lucide-react';
import { fetchCategories, fetchVideos } from '../services/contentService';
import { formatArabicDate } from '../lib/utils';
import { formatSecondsToTimecode } from '../lib/mediaHelpers';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import type { Category, VideoItem } from '../types/database';

function providerLabel(provider?: VideoItem['embed_provider']): string {
  if (provider === 'youtube') return 'YouTube';
  if (provider === 'vimeo') return 'Vimeo';
  if (provider === 'storage') return 'فيديو المجلة';
  return 'فيديو';
}

export function VideosPage() {
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyPageSeo({
      title: 'المرئيات والفيديو | المساحة',
      description: 'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من المساحة.',
      path: '/videos',
      jsonLd: buildCollectionSchema(
        'المرئيات والفيديو',
        'أفلام قصيرة وتقارير بصرية ولقاءات مصوّرة من مجلة المساحة.',
        '/videos'
      ),
    });
    Promise.all([fetchVideos(), fetchCategories(false)])
      .then(([v, c]) => {
        setVideos(v);
        setCategories(c);
      })
      .catch(() => setVideos([]))
      .finally(() => setLoading(false));
  }, []);

  const visibleVideos =
    selectedCat === 'all' ? videos : videos.filter((v) => v.category_id === selectedCat);

  const usedCategoryIds = new Set(videos.map((v) => v.category_id).filter(Boolean));
  const filterCategories = categories.filter((c) => usedCategoryIds.has(c.id));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <header className="max-w-3xl space-y-2">
        <p className="text-xs text-accent font-semibold">صورة ووثائقي</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-ink">المرئيات</h1>
        <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
          مقالات بصرية وأفلام قصيرة ولقاءات ثقافية مصوّرة توثّق العمارة والفن والمدينة والإنسان.
        </p>
      </header>

      {filterCategories.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('all')}
            className={`ios-tap min-h-[36px] px-4 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
              selectedCat === 'all'
                ? 'bg-accent text-white border-accent'
                : 'bg-surface text-ink-secondary border-divider hover:text-ink'
            }`}
          >
            الكل ({videos.length})
          </button>
          {filterCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`ios-tap min-h-[36px] px-4 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer border transition-colors ${
                selectedCat === cat.id
                  ? 'bg-accent text-white border-accent'
                  : 'bg-surface text-ink-secondary border-divider hover:text-ink'
              }`}
            >
              {cat.name_ar}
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
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {visibleVideos.map((vid) => (
            <Link
              key={vid.id}
              to={`/video/${vid.slug}`}
              className="ios-tap ios-card p-3.5 group space-y-3 flex flex-col"
            >
              <div className="relative">
                <EditorialImage
                  src={vid.cover_image_url}
                  alt={vid.title}
                  aspectClass="aspect-video"
                  className="rounded-xl"
                />
                <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <span className="w-11 h-11 rounded-full bg-black/55 text-white inline-flex items-center justify-center group-hover:bg-accent transition-colors">
                    <Play className="w-4 h-4 mr-0.5" />
                  </span>
                </span>
                {vid.duration_seconds > 0 && (
                  <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/75 text-white text-[11px] font-mono tabular-nums">
                    {formatSecondsToTimecode(vid.duration_seconds)}
                  </span>
                )}
              </div>
              <div className="px-1 pb-1 space-y-1.5 flex-1">
                <p className="text-xs text-ink-muted">
                  {vid.category?.name_ar || 'مرئيات'} · {providerLabel(vid.embed_provider)} ·{' '}
                  {formatArabicDate(vid.published_at)}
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
