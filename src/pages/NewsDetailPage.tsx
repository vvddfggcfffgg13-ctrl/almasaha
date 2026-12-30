import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { fetchPublicNewsDetail } from '../services/newsService';
import {
  isValidHttpImageUrl,
  resolveCanonicalNewsCover,
  sanitizeNewsImageUrl,
  sanitizeNewsPlainText,
} from '../lib/newsMediaSanitizer';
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

/**
 * Pure broadsheet article reading page for ALMASAHA NEWS.
 * Zero rounded card boxes, zero drop shadows, zero thick accent sidebars, zero pills.
 * Sanitizes title, summary, body, and image URLs so raw HTML/JSON/Markdown/long URLs
 * never leak to readers.
 */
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
        const cleanTitle = sanitizeNewsPlainText(res.item.title);
        const cleanSummary = sanitizeNewsPlainText(res.item.summary, 300);
        const canonicalCover = resolveCanonicalNewsCover(res.item);
        const ogImage = canonicalCover.url || canonicalCover.fallbackSvgUrl;
        applyPageSeo({
          title: `${cleanTitle} | أخبار المساحة`,
          description: cleanSummary,
          path: `/news/${res.item.slug}`,
          image: ogImage,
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
      <div className="max-w-3xl mx-auto px-4 py-24 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        <span>جارٍ تحميل الخبر...</span>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center space-y-5">
        <h1 className="text-xl font-bold text-ink">{error || 'الخبر غير موجود'}</h1>
        <Link
          to="/news"
          className="inline-flex items-center gap-2 text-sm font-bold text-accent underline underline-offset-4 hover:opacity-80"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة إلى أخبار المساحة</span>
        </Link>
      </div>
    );
  }

  const displayTitle = sanitizeNewsPlainText(item.title);
  const displaySummary = sanitizeNewsPlainText(item.summary);
  const displayBody = sanitizeNewsPlainText(item.body);

  const bodyBlocks = displayBody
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

  const safeGalleryImages = (item.galleryImages ?? [])
    .map((g) => {
      const url = sanitizeNewsImageUrl(g.url);
      return url && isValidHttpImageUrl(url) ? { ...g, url } : null;
    })
    .filter((g): g is NewsGalleryImage => Boolean(g));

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
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-soft-enter">
      {/* Top Breadcrumb Rule */}
      <div className="border-t-2 border-b border-[var(--border-hairline)] py-2.5 flex items-center justify-between gap-2 text-xs">
        <Link
          to="/news"
          className="inline-flex items-center gap-1.5 font-bold text-ink-secondary hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>أخبار المساحة</span>
        </Link>
        <span className="font-bold tracking-[0.16em] uppercase text-accent text-[11px]">
          ALMASAHA NEWS
        </span>
      </div>

      {/* Article Header */}
      <header className="space-y-5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted tabular-nums">
          {item.isBreaking && (
            <>
              <span className="font-extrabold text-rose-600 dark:text-rose-400">عاجل</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="font-bold text-accent">{getNewsCategoryLabel(item.category)}</span>
          {item.subcategory && (
            <>
              <span aria-hidden="true">/</span>
              <span className="text-ink-secondary">
                {getNewsSubcategoryLabel(item.category, item.subcategory)}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>{item.governorateNameAr || item.countryNameAr}</span>
          <span aria-hidden="true">·</span>
          <span>{formatIraqDisplay(item.publishedAtIraq || item.publishedAt)} بتوقيت بغداد</span>
          {hasMeaningfulUpdate && item.sourceUpdatedAt && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-ink-secondary">
                تحديث: {formatIraqDisplay(item.sourceUpdatedAt)}
              </span>
            </>
          )}
        </p>

        <h1 className="text-2xl sm:text-4xl font-extrabold text-ink leading-[1.28] text-balance">
          {displayTitle}
        </h1>

        {item.subtitle && (
          <p className="text-base sm:text-xl font-medium text-ink-secondary leading-[1.6]">
            {sanitizeNewsPlainText(item.subtitle)}
          </p>
        )}

        {displaySummary && (
          <p className="border-t border-b border-[var(--border-hairline)] py-4 text-base sm:text-lg text-ink-secondary leading-[1.85]">
            {displaySummary}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted">
          <span className="flex flex-wrap items-center gap-x-2">
            <span>
              المصدر: <strong className="text-ink font-bold">{item.sourceName}</strong>
            </span>
            {item.authorName && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  إعداد: <strong className="text-ink font-semibold">{sanitizeNewsPlainText(item.authorName)}</strong>
                </span>
              </>
            )}
          </span>
          <ShareButtons
            title={displayTitle}
            description={displaySummary}
            path={`/news/${item.slug}`}
          />
        </div>
      </header>

      {/* Lead Photograph */}
      <figure className="space-y-2">
        <div className="w-full aspect-[16/9] overflow-hidden bg-surface-subtle">
          <NewsEditorialCover item={item} variant="detail" priority />
        </div>
        {(item.imageSourceName ||
          item.imageLicense ||
          item.imageIsIllustrative ||
          item.imageOriginUrl) && (
          <figcaption className="text-xs text-ink-muted flex flex-wrap items-center justify-between gap-2 pt-0.5 italic">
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
                className="not-italic inline-flex items-center gap-1 text-accent hover:underline"
              >
                <span>مصدر الصورة</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </figcaption>
        )}
      </figure>

      {/* Inline Video(s) */}
      {articleVideos.length > 0 && (
        <div className="space-y-6">
          {articleVideos.map((vid, idx) => (
            <NewsVideoPlayer key={`${vid.url}-${idx}`} item={item} video={vid} />
          ))}
        </div>
      )}

      {/* Honest Partial/Copyright Notice (hairline-separated, zero box shadow) */}
      {isIncompleteText && (
        <aside className="border-t border-b border-amber-600/40 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-1 text-amber-900 dark:text-amber-200">
            <p className="font-bold">{incompleteNoticeLabel}</p>
            <p className="opacity-85 leading-relaxed">
              {item.fullTextNote ||
                'يُعرض المتاح حالياً من المصدر دون حذف أو ادعاء الاكتمال. يمكنك قراءة النص الكامل عبر الرابط الأصلي.'}
            </p>
          </div>
          {isSafeHttpUrl(item.sourceUrl) && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="shrink-0 inline-flex items-center gap-1.5 font-bold text-amber-800 dark:text-amber-300 underline underline-offset-4 hover:opacity-80"
            >
              <span>قراءة النص كاملاً بالمصدر</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </aside>
      )}

      {/* Prose Body (Open paper, comfortable reading measure) */}
      <div className="space-y-5 text-[16px] sm:text-[17px] text-ink leading-[2.05]">
        {bodyBlocks.length > 0 ? (
          bodyBlocks.map((block, idx) => {
            if (block.startsWith('## ')) {
              return (
                <h2
                  key={idx}
                  className="text-xl sm:text-2xl font-bold text-ink pt-4 pb-1.5 border-b border-[var(--border-hairline)] leading-snug"
                >
                  {block.replace(/^##\s+/, '')}
                </h2>
              );
            }
            if (block.startsWith('### ')) {
              return (
                <h3 key={idx} className="text-lg font-bold text-ink pt-2 leading-snug">
                  {block.replace(/^###\s+/, '')}
                </h3>
              );
            }
            if (block.startsWith('> ')) {
              return (
                <blockquote
                  key={idx}
                  className="border-r-2 border-accent pr-4 py-1 text-ink-secondary italic leading-[1.9]"
                >
                  {block.replace(/^>\s+/gm, '')}
                </blockquote>
              );
            }
            return (
              <p key={idx} className="whitespace-pre-line">
                {block}
              </p>
            );
          })
        ) : (
          <p className="whitespace-pre-line">{displayBody || displaySummary}</p>
        )}
      </div>

      {/* Borderless Photo Gallery */}
      {safeGalleryImages.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-[var(--border-hairline)]">
          <h2 className="text-base font-bold text-ink">
            صور إضافية من الحدث ({safeGalleryImages.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {safeGalleryImages.map((img, i) => (
              <figure key={`${img.url}-${i}`} className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setLightboxImage(img)}
                  className="block w-full aspect-[16/10] overflow-hidden bg-surface-subtle cursor-pointer group"
                >
                  <img
                    src={img.url}
                    alt={sanitizeNewsPlainText(img.alt || img.caption || displayTitle)}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </button>
                {(img.caption || img.alt || img.sourceName || img.license) && (
                  <figcaption className="text-[11px] text-ink-muted leading-relaxed flex flex-wrap items-center justify-between gap-2 italic">
                    <span className="line-clamp-2">
                      {sanitizeNewsPlainText(img.caption || img.alt || '')}
                    </span>
                    <span className="shrink-0 not-italic">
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
        <section className="pt-5 border-t border-[var(--border-hairline)] space-y-2.5">
          <h2 className="text-sm font-bold text-ink">نسبة الوقائع والمصادر</h2>
          <ul className="space-y-1.5 text-xs sm:text-[13px] text-ink-secondary list-disc pr-5 leading-relaxed">
            {item.factAttributions.map((f, i) => (
              <li key={i}>
                {sanitizeNewsPlainText(f.claim)}{' '}
                <span className="text-ink-muted">({f.sourceName})</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Article Footer: Keywords, Additional Sources & Original Source Link */}
      <footer className="pt-5 border-t border-[var(--border-hairline)] space-y-4 text-xs">
        {item.keywords.length > 0 && (
          <p className="text-ink-secondary leading-relaxed">
            <span className="font-bold text-ink ml-2">الكلمات المفتاحية:</span>
            {item.keywords.map((kw, idx) => (
              <span key={kw}>
                {idx > 0 && <span className="text-ink-muted mx-1.5">·</span>}
                <span>{kw}</span>
              </span>
            ))}
          </p>
        )}

        {item.additionalSources && item.additionalSources.length > 0 && (
          <p className="text-ink-secondary leading-relaxed">
            <span className="font-bold text-ink ml-2">مصادر إضافية:</span>
            {item.additionalSources.map((src, i) => (
              <span key={`${src.name}-${i}`}>
                {i > 0 && <span className="text-ink-muted mx-1.5">·</span>}
                {isSafeHttpUrl(src.url) ? (
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="underline underline-offset-4 hover:text-accent"
                  >
                    {src.name}
                  </a>
                ) : (
                  <span>{src.name}</span>
                )}
              </span>
            ))}
          </p>
        )}

        <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3 text-ink-muted">
          <span>تمت الصياغة التحريرية مع الحفاظ التام على الوقائع الموثّقة في المصدر الأصلي.</span>
          {isSafeHttpUrl(item.sourceUrl) && (
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1.5 font-bold text-accent underline underline-offset-4 hover:opacity-80"
            >
              <span>الاطلاع على المصدر الأصلي</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </footer>

      {/* Related Stories (Hairline-divided broadsheet list, ZERO cards) */}
      {related.length > 0 && (
        <section className="pt-6 border-t-2 border-[var(--border-hairline)] space-y-4">
          <h2 className="text-lg font-extrabold text-ink">أخبار ذات صلة</h2>
          <div className="divide-y divide-[var(--border-hairline)]">
            {related.map((r) => (
              <Link
                key={r.id}
                to={`/news/${r.slug}`}
                className="group py-4 grid grid-cols-12 gap-4 items-start"
              >
                <div className="col-span-8 sm:col-span-9 space-y-1">
                  <p className="text-[11px] font-bold text-accent">
                    {getNewsCategoryLabel(r.category)} · {r.governorateNameAr || r.countryNameAr}
                  </p>
                  <h3 className="text-sm sm:text-base font-bold text-ink leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                    {sanitizeNewsPlainText(r.title)}
                  </h3>
                  <p className="text-[11px] text-ink-muted tabular-nums">
                    {r.sourceName} · {formatIraqDisplay(r.publishedAtIraq || r.publishedAt)}
                  </p>
                </div>
                <div className="col-span-4 sm:col-span-3 aspect-[16/10] bg-surface-subtle overflow-hidden">
                  <NewsEditorialCover
                    item={r}
                    variant="compact"
                    className="group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="عرض الصورة بالحجم الكامل"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-[#0B1220] border border-white/15"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="إغلاق"
              className="absolute top-3 left-3 z-10 w-9 h-9 bg-black/75 text-white flex items-center justify-center cursor-pointer hover:bg-black"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={lightboxImage.url}
              alt={sanitizeNewsPlainText(lightboxImage.alt || lightboxImage.caption || displayTitle)}
              referrerPolicy="no-referrer"
              className="w-full max-h-[78vh] object-contain bg-black"
            />
            {(lightboxImage.caption || lightboxImage.alt || lightboxImage.sourceName) && (
              <div className="px-4 py-3 text-xs text-white/85 flex flex-wrap items-center justify-between gap-2">
                <span>{sanitizeNewsPlainText(lightboxImage.caption || lightboxImage.alt || '')}</span>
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
