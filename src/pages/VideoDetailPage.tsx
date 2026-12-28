import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, Film, Play } from 'lucide-react';
import { fetchVideoBySlug, fetchVideos, peekVideoBySlug } from '../services/contentService';
import { useAuth } from '../contexts/AuthContext';
import { getMediaExtraMeta, parseKeywords } from '../lib/mediaMeta';
import {
  formatArabicDate,
  formatDuration,
  formatNumber,
  isEditorOrHigher,
} from '../lib/utils';
import { applyPageSeo, buildVideoSchema } from '../lib/seo';
import { ShareButtons } from '../components/ui/ShareButtons';
import { AlmasahaVideoPlayer } from '../components/media/AlmasahaVideoPlayer';
import { EditorialSectionHeader } from '../components/editorial/EditorialCard';
import type { VideoItem } from '../types/database';

export function VideoDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams] = useSearchParams();
  const isPreviewRequested = searchParams.get('preview') === '1';
  const { role } = useAuth();

  const canPreviewDraft = isPreviewRequested && isEditorOrHigher(role);
  const cachedVideo = slug && !canPreviewDraft ? peekVideoBySlug(slug) : undefined;

  const [video, setVideo] = useState<VideoItem | null>(() => cachedVideo ?? null);
  const [related, setRelated] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !cachedVideo);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    const nextCached = !canPreviewDraft ? peekVideoBySlug(slug) : undefined;
    if (nextCached) {
      setVideo(nextCached);
      setLoading(false);
    } else {
      setVideo(null);
      setRelated([]);
      setLoading(true);
    }
    fetchVideoBySlug(slug, { allowUnpublished: canPreviewDraft })
      .then((v) => {
        if (!active) return;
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
            .then((all) => {
              if (active) setRelated(all.filter((item) => item.id !== v.id).slice(0, 3));
            })
            .catch(() => {
              if (active) setRelated([]);
            });
        } else {
          applyPageSeo({
            title: 'المادة المرئية غير موجودة',
            path: `/video/${slug}`,
            noindex: true,
          });
        }
      })
      .catch(() => {
        if (active && !nextCached) setVideo(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, canPreviewDraft]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-6 animate-pulse" aria-busy="true">
        <div className="h-4 w-32 rounded bg-surface-subtle" />
        <div className="aspect-video w-full rounded-2xl bg-surface-subtle" />
        <div className="space-y-3 max-w-3xl">
          <div className="h-3.5 w-48 rounded bg-surface-subtle" />
          <div className="h-9 w-4/5 rounded bg-surface-subtle" />
          <div className="h-4 w-full rounded bg-surface-subtle" />
          <div className="h-4 w-2/3 rounded bg-surface-subtle" />
        </div>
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

      <AlmasahaVideoPlayer
        videoUrl={video.video_url}
        title={video.title}
        posterUrl={video.cover_image_url}
        provider={video.embed_provider}
        subtitle={video.category?.name_ar || 'المرئيات'}
      />

      <header className="space-y-4 max-w-3xl">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
          <span className="text-accent font-medium">{video.category?.name_ar || 'مرئيات'}</span>
          <span>·</span>
          <span>{formatArabicDate(video.published_at)}</span>
          {video.duration_seconds > 0 && (
            <>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {formatDuration(video.duration_seconds)}
              </span>
            </>
          )}
          {video.views_count > 0 && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Eye className="w-3.5 h-3.5" />
                <span>{formatNumber(video.views_count)} مشاهدة</span>
              </span>
            </>
          )}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink">{video.title}</h1>
        {meta.cover_caption && (
          <p className="text-xs text-ink-muted">{meta.cover_caption}</p>
        )}
        <p className="text-base text-ink-secondary leading-relaxed whitespace-pre-line">
          {video.description}
        </p>
        <ShareButtons
          title={video.title}
          description={video.description}
          path={`/video/${video.slug}`}
          label="مشاركة الفيديو:"
        />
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
          <EditorialSectionHeader
            kicker="المزيد من المرئيات"
            title="مرئيات أخرى"
          />
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {related.map((vid) => (
              <Link
                key={vid.id}
                to={`/video/${vid.slug}`}
                className="ios-tap editorial-card-hover ios-card p-2.5 sm:p-3 group space-y-2.5"
              >
                <div className="relative rounded-xl overflow-hidden aspect-video bg-surface-subtle">
                  {vid.cover_image_url ? (
                    <img
                      src={vid.cover_image_url}
                      alt={vid.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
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
                <h3 className="text-xs sm:text-sm font-bold text-ink group-hover:text-accent transition-colors line-clamp-2 px-1">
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
