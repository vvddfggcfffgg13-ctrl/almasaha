import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ExternalLink,
  Globe,
  Images,
  Loader2,
  MapPin,
  Newspaper,
  Tag,
  Video,
  X,
} from 'lucide-react';
import { fetchPublicNewsDetail } from '../services/newsService';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  getNewsSubcategoryLabel,
  type NewsGalleryImage,
  type NewsItem,
} from '../lib/newsTypes';
import { applyPageSeo } from '../lib/seo';
import { ShareButtons } from '../components/ui/ShareButtons';
import { NewsEditorialCover } from '../components/news/NewsEditorialCover';
import { NewsVideoPlayer } from '../components/news/NewsVideoPlayer';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function NewsDetailPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const [item, setItem] = useState<NewsItem | null>(null);
  const [related, setRelated] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<NewsGalleryImage | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxImage]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicNewsDetail(slug)
      .then((res) => {
        if (!active) return;
        setItem(res.item);
        setRelated(res.related ?? []);
        applyPageSeo({
          title: `${res.item.title} | أخبار المساحة`,
          description: res.item.summary,
          path: `/news/${res.item.slug}`,
          image: res.item.coverUrl || res.item.imageUrl || `/api/news/${res.item.slug}/cover.svg`,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذّر العثور على هذا الخبر.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
        <Loader2 className="w-5 h-5 animate-spin text-accent" />
        <span>جارٍ تحميل الخبر...</span>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
          <Newspaper className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-ink">{error || 'الخبر غير موجود'}</h1>
        <Link
          to="/news"
          className="ios-tap inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-accent text-white text-sm font-semibold"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى أخبار المساحة</span>
        </Link>
      </div>
    );
  }

  const bodyBlocks = item.body
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const hasMeaningfulUpdate =
    Boolean(item.sourceUpdatedAt) &&
    !Number.isNaN(Date.parse(item.sourceUpdatedAt!)) &&
    !Number.isNaN(Date.parse(item.publishedAt)) &&
    Date.parse(item.sourceUpdatedAt!) - Date.parse(item.publishedAt) > 5 * 60_000;

  const isIncompleteText =
    item.fullTextStatus === 'partial' ||
    item.fullTextStatus === 'rss_only' ||
    item.fullTextStatus === 'restricted_copyright' ||
    item.fullTextStatus === 'failed';

  const safeGalleryImages = (item.galleryImages ?? []).filter((g) => isSafeHttpUrl(g.url));

  const articleVideos = (
    item.videos && item.videos.length > 0
      ? item.videos
      : item.video?.url
      ? [item.video]
      : []
  ).filter((v) => Boolean(v?.url));

  const incompleteNoticeLabel =
    item.fullTextStatus === 'restricted_copyright'
      ? 'النص الكامل مقيّد بحقوق النشر لدى المصدر الأصلي'
      : item.fullTextStatus === 'failed'
      ? 'تعذّر جلب النص الكامل من المصدر الأصلي'
      : item.fullTextStatus === 'partial'
      ? 'يتوفر جزء من نص الخبر من المصدر'
      : 'يتوفر مقتطف خلاصة المصدر حالياً';

  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 animate-soft-enter">
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/news"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-4 h-4" />
          <span>جميع أخبار المساحة</span>
        </Link>
        <span className="text-xs font-semibold text-accent">ALMASAHA NEWS</span>
      </div>

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          {item.isBreaking && (
            <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">عاجل</span>
          )}
          <span className="font-bold text-accent">
            {getNewsCategoryLabel(item.category)}
          </span>
          {item.subcategory && (
            <>
              <span aria-hidden="true">/</span>
              <span className="text-ink-secondary">
                {getNewsSubcategoryLabel(item.category, item.subcategory)}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Globe className="w-3.5 h-3.5" />
            {item.countryNameAr}
          </span>
          {item.governorateNameAr && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-ink-secondary">
                <MapPin className="w-3.5 h-3.5" />
                {item.governorateNameAr}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            {formatIraqDisplay(item.publishedAtIraq || item.publishedAt)} بتوقيت العراق
          </span>
          {hasMeaningfulUpdate && item.sourceUpdatedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-ink-secondary">
                آخر تحديث: {formatIraqDisplay(item.sourceUpdatedAt)}
              </span>
            </>
          )}
          {articleVideos.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-accent">
                <Video className="w-3.5 h-3.5" />
                {articleVideos.length > 1 ? `يتضمن ${articleVideos.length} فيديوهات` : 'يتضمن فيديو'}
              </span>
            </>
          )}
        </div>

        <h1 className="text-2xl sm:text-4xl font-bold text-ink leading-[1.3]">
          {item.title}
        </h1>

        <p className="text-base sm:text-lg text-ink-secondary leading-[1.85] border-r-2 border-accent pr-4">
          {item.summary}
        </p>

        <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-ink-muted">
            المصدر: <strong className="text-ink">{item.sourceName}</strong>
          </div>
          <ShareButtons title={item.title} description={item.summary} path={`/news/${item.slug}`} />
        </div>
      </header>

      {/* Main editorial image inline (NO card wrapper) */}
      <figure className="space-y-2">
        <div className="w-full aspect-[16/9] rounded-xl overflow-hidden bg-surface-subtle">
          <NewsEditorialCover item={item} variant="detail" priority />
        </div>
        {(item.imageSourceName || item.imageLicense || item.imageIsIllustrative || item.imageOriginUrl) && (
          <figcaption className="px-0.5 text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2">
            <span>
              {item.imageIsIllustrative ? 'صورة توضيحية' : ''}
              {item.imageIsIllustrative && item.imageSourceName ? ' · ' : ''}
              {item.imageSourceName ? `المصدر: ${item.imageSourceName}` : ''}
              {item.imageLicense ? ` · ${item.imageLicense}` : ''}
            </span>
            {item.imageOriginUrl && isSafeHttpUrl(item.imageOriginUrl) && (
              <a
                href={item.imageOriginUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 text-accent hover:underline"
              >
                <span>مصدر الصورة</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </figcaption>
        )}
      </figure>

      {/* Inline article video(s) directly inside the page (NO separate cards) */}
      {articleVideos.length > 0 && (
        <div className="space-y-6">
          {articleVideos.map((vid, idx) => (
            <NewsVideoPlayer key={`${vid.url}-${idx}`} item={item} video={vid} />
          ))}
        </div>
      )}

      {/* Honest completeness note when full text could not be fetched or is copyright-restricted */}
      {isIncompleteText && (
        <aside className="rounded-xl p-4 bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-bold">{incompleteNoticeLabel}</p>
              <p className="text-amber-800/90 dark:text-amber-200/85 leading-relaxed">
                {item.fullTextNote || 'يُعرض المتاح حالياً من المصدر دون حذف أو ادعاء الاكتمال. يمكنك قراءة النص الكامل عبر الرابط الأصلي.'}
              </p>
            </div>
          </div>
          {isSafeHttpUrl(item.sourceUrl) && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="ios-tap shrink-0 inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
            >
              <span>قراءة الخبر كاملاً بالمصدر</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </aside>
      )}

      {/* Full structured article body (preserves all paragraphs & ## subheadings) */}
      <div className="ios-card-lg p-6 sm:p-9 space-y-5 text-[15px] sm:text-base text-ink leading-[2]">
        {bodyBlocks.length > 0 ? (
          bodyBlocks.map((block, idx) => {
            if (block.startsWith('## ')) {
              return (
                <h2
                  key={idx}
                  className="text-lg sm:text-xl font-bold text-ink pt-3 pb-1 border-b border-[var(--border-hairline)] leading-snug"
                >
                  {block.replace(/^##\s+/, '')}
                </h2>
              );
            }
            if (block.startsWith('### ')) {
              return (
                <h3 key={idx} className="text-base sm:text-lg font-bold text-ink pt-2 leading-snug">
                  {block.replace(/^###\s+/, '')}
                </h3>
              );
            }
            return (
              <p key={idx} className="whitespace-pre-line">
                {block}
              </p>
            );
          })
        ) : (
          <p className="whitespace-pre-line">{item.body}</p>
        )}
      </div>

      {/* Inline borderless photo gallery inside the article itself (NO card boxes) */}
      {safeGalleryImages.length > 0 && (
        <section className="space-y-4 pt-2" aria-label="صور إضافية من الحدث">
          <h2 className="text-base font-bold text-ink inline-flex items-center gap-2 border-b border-[var(--border-hairline)] pb-2 w-full">
            <Images className="w-4 h-4 text-accent" />
            <span>صور أخرى من الحدث ({safeGalleryImages.length})</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {safeGalleryImages.map((img, i) => (
              <figure key={`${img.url}-${i}`} className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setLightboxImage(img)}
                  className="block w-full aspect-[16/10] rounded-lg overflow-hidden bg-surface-subtle cursor-pointer group"
                >
                  <img
                    src={img.url}
                    alt={img.alt || img.caption || item.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>
                {(img.caption || img.alt || img.sourceName || img.license) && (
                  <figcaption className="text-[11px] text-ink-muted leading-relaxed px-0.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="line-clamp-2">{img.caption || img.alt}</span>
                    <span className="shrink-0">
                      {img.sourceName || ''}
                      {img.license ? ` · ${img.license}` : ''}
                    </span>
                  </figcaption>
                )}
              </figure>
            ))}
          </div>
        </section>
      )}

      {/* Fact Attributions */}
      {item.factAttributions && item.factAttributions.length > 0 && (
        <section className="ios-card p-5 space-y-2.5">
          <h2 className="text-sm font-bold text-ink">نسبة الوقائع والمصادر</h2>
          <ul className="space-y-1.5 text-xs text-ink-secondary list-disc pr-5">
            {item.factAttributions.map((f, i) => (
              <li key={i}>
                {f.claim}{' '}
                <span className="text-ink-muted">({f.sourceName})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Attribution & keywords */}
      <footer className="ios-card p-5 space-y-4">
        {item.keywords.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <Tag className="w-4 h-4 text-ink-muted" />
            {item.keywords.map((kw) => (
              <span
                key={kw}
                className="text-xs text-ink-secondary px-2.5 py-1 rounded-lg bg-surface-subtle"
              >
                {kw}
              </span>
            ))}
          </div>
        )}
        {item.additionalSources && item.additionalSources.length > 0 && (
          <div className="pt-3 hairline-t space-y-2 text-xs">
            <p className="font-semibold text-ink-secondary">مصادر إضافية غطّت الخبر ذاته:</p>
            <div className="flex flex-wrap gap-2">
              {item.additionalSources.map((src, i) =>
                isSafeHttpUrl(src.url) ? (
                  <a
                    key={i}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-subtle text-ink hover:text-accent"
                  >
                    <span>{src.name}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ) : (
                  <span key={i} className="px-2.5 py-1 rounded-lg bg-surface-subtle text-ink-secondary">
                    {src.name}
                  </span>
                )
              )}
            </div>
          </div>
        )}
        <div className="pt-3 hairline-t flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span>تمت الصياغة التحريرية مع الحفاظ التام على الوقائع الموثّقة في المصدر الأصلي.</span>
          {isSafeHttpUrl(item.sourceUrl) && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
            >
              <span>الاطلاع على المصدر الأصلي</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </footer>

      {related.length > 0 && (
        <section className="space-y-4 pt-4">
          <h2 className="text-lg font-bold text-ink">أخبار ذات صلة</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {related.map((r) => (
              <Link
                key={r.id}
                to={`/news/${r.slug}`}
                className="ios-tap ios-card overflow-hidden grid grid-cols-12 hover:border-accent/35 transition-colors"
              >
                <div className="col-span-4 aspect-[16/10] sm:aspect-auto sm:min-h-[84px] bg-surface-subtle overflow-hidden">
                  <NewsEditorialCover item={r} variant="compact" />
                </div>
                <div className="col-span-8 p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold text-accent">
                    {getNewsCategoryLabel(r.category)} · {r.governorateNameAr || r.countryNameAr}
                  </p>
                  <h3 className="text-sm font-bold text-ink leading-snug line-clamp-2">{r.title}</h3>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="عرض الصورة بالحجم الكامل"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full rounded-2xl overflow-hidden bg-[#0B1220] border border-white/15"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="إغلاق"
              className="absolute top-3 left-3 z-10 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center cursor-pointer hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.alt || lightboxImage.caption || item.title}
              referrerPolicy="no-referrer"
              className="w-full max-h-[78vh] object-contain bg-black"
            />
            {(lightboxImage.caption || lightboxImage.alt || lightboxImage.sourceName) && (
              <div className="px-4 py-3 text-xs text-white/85 flex flex-wrap items-center justify-between gap-2">
                <span>{lightboxImage.caption || lightboxImage.alt}</span>
                {lightboxImage.sourceName && (
                  <span className="text-white/60">المصدر: {lightboxImage.sourceName}</span>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
