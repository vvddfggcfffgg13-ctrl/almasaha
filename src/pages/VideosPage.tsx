import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Film, Play, Youtube } from 'lucide-react';
import {
  fetchVideoSections,
  fetchVideos,
  peekVideoSections,
  peekVideos,
} from '../services/contentService';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EmptyState } from '../components/ui/EmptyState';
import { EditorialPageHeader } from '../components/editorial/EditorialCard';
import type { VideoItem, VideoSection } from '../types/database';

export function VideosPage() {
  const cachedVideos = peekVideos();
  const cachedSections = peekVideoSections();
  const [videos, setVideos] = useState<VideoItem[]>(() => cachedVideos ?? []);
  const [videoSections, setVideoSections] = useState<VideoSection[]>(() => cachedSections ?? []);
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(() => cachedVideos === undefined);

  useEffect(() => {
    applyPageSeo({
      title: 'المرئيات | مجلة المساحة',
      description: 'جميع الفيديوهات والوثائقيات والأمسيات المصوّرة المنشورة على مجلة المساحة، مرتّبة من الأحدث إلى الأقدم.',
      path: '/videos',
      jsonLd: buildCollectionSchema(
        'المرئيات',
        'الفيديوهات والوثائقيات والتقارير البصرية المنشورة على مجلة المساحة.',
        '/videos'
      ),
    });
    Promise.allSettled([fetchVideos(), fetchVideoSections()])
      .then(([vRes, sRes]) => {
        if (vRes.status === 'fulfilled') setVideos(vRes.value);
        if (sRes.status === 'fulfilled') setVideoSections(sRes.value);
      })
      .finally(() => setLoading(false));
  }, []);

  // Prefer independent video_sections; fallback to any section/category attached to videos
  const sections = useMemo(() => {
    const map = new Map<string, string>();
    for (const sec of videoSections) {
      if (sec.slug && sec.name_ar) {
        map.set(sec.slug, sec.name_ar);
      }
    }
    for (const v of videos) {
      if (v.video_section?.slug && v.video_section?.name_ar) {
        map.set(v.video_section.slug, v.video_section.name_ar);
      } else if (map.size === 0 && v.category?.slug && v.category?.name_ar) {
        map.set(v.category.slug, v.category.name_ar);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [videoSections, videos]);

  const sortedVideos = useMemo(() => {
    const seen = new Set<string>();
    return videos
      .filter((v) => {
        if (seen.has(v.id)) return false;
        seen.add(v.id);
        return v.is_published && (!v.status || v.status === 'published');
      })
      .sort((a, b) => {
        const ta = a.published_at ? new Date(a.published_at).getTime() : 0;
        const tb = b.published_at ? new Date(b.published_at).getTime() : 0;
        return tb - ta;
      });
  }, [videos]);

  const visibleVideos =
    selectedSection === 'all'
      ? sortedVideos
      : sortedVideos.filter(
          (v) =>
            v.video_section?.slug === selectedSection ||
            (!v.video_section && v.category?.slug === selectedSection)
        );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <EditorialPageHeader
        kicker="صورة ووثائقي"
        title="المرئيات"
        description="أفلام قصيرة وتقارير بصرية ولقاءات ثقافية مصوّرة، مرتّبة من الأحدث إلى الأقدم."
      />

      {sections.length > 0 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="أقسام المرئيات">
          <button
            type="button"
            role="tab"
            aria-selected={selectedSection === 'all'}
            onClick={() => setSelectedSection('all')}
            className={`ios-tap px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
              selectedSection === 'all'
                ? 'bg-accent text-white'
                : 'bg-surface-subtle text-ink-secondary hover:text-ink'
            }`}
          >
            الكل
          </button>
          {sections.map((sec) => (
            <button
              key={sec.slug}
              type="button"
              role="tab"
              aria-selected={selectedSection === sec.slug}
              onClick={() => setSelectedSection(sec.slug)}
              className={`ios-tap px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                selectedSection === sec.slug
                  ? 'bg-accent text-white'
                  : 'bg-surface-subtle text-ink-secondary hover:text-ink'
              }`}
            >
              {sec.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="ios-card h-64 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : visibleVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title="لا توجد مواد مرئية منشورة في هذا القسم"
          description="ستظهر المواد المرئية والوثائقية هنا فور نشرها من لوحة الإدارة."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {visibleVideos.map((vid) => {
            const sectionName = vid.video_section?.name_ar || vid.category?.name_ar || 'مرئيات';
            return (
              <Link
                key={vid.id}
                to={`/video/${vid.slug}`}
                className="ios-tap editorial-card-hover ios-card overflow-hidden group flex flex-col"
              >
                <div className="relative overflow-hidden bg-surface-subtle">
                  <EditorialImage
                    src={vid.cover_image_url}
                    alt={vid.cover_alt || vid.title}
                    aspectClass="aspect-video"
                  />
                  <div className="absolute inset-0 bg-black/20 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-white/92 text-ink flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
                      <Play className="w-4 h-4 mr-0.5 fill-current" />
                    </span>
                  </div>
                  {vid.duration_seconds > 0 && (
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-mono tabular-nums">
                      {formatDuration(vid.duration_seconds)}
                    </span>
                  )}
                </div>
                <div className="p-4 space-y-1.5 flex-1 flex flex-col">
                  <p className="text-[11px] text-ink-muted truncate flex items-center gap-1.5">
                    <span className="text-accent font-semibold truncate">{sectionName}</span>
                    {vid.production_year && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{vid.production_year}</span>
                      </>
                    )}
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
                  <h2 className="text-base font-bold text-ink leading-snug group-hover:text-accent transition-colors line-clamp-2">
                    {vid.title}
                  </h2>
                  {vid.description && (
                    <p className="text-xs text-ink-secondary leading-relaxed line-clamp-2">
                      {vid.description}
                    </p>
                  )}
                  <p className="mt-auto pt-2.5 hairline-t text-[11px] text-ink-muted">
                    {formatArabicDate(vid.published_at)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
