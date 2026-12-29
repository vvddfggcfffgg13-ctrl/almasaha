import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Newspaper,
  Tag,
} from 'lucide-react';
import { fetchPublicNewsDetail } from '../services/newsService';
import {
  formatIraqDisplay,
  getNewsCategoryLabel,
  getNewsSubcategoryLabel,
  type NewsItem,
} from '../lib/newsTypes';
import { applyPageSeo } from '../lib/seo';
import { ShareButtons } from '../components/ui/ShareButtons';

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
          image: res.item.coverUrl || res.item.imageUrl || undefined,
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

  const displayMedia = item.coverUrl || item.imageUrl || '';
  const paragraphs = item.body
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean);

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

      {displayMedia && (
        <figure className="rounded-2xl overflow-hidden bg-surface-subtle hairline">
          <img
            src={displayMedia}
            alt={item.imageAlt || item.title}
            referrerPolicy="no-referrer"
            className="w-full aspect-[16/9] object-cover"
          />
          {(item.imageSourceName || item.imageLicense || item.imageIsIllustrative) && (
            <figcaption className="px-4 py-2 text-[11px] text-ink-muted flex flex-wrap items-center justify-between gap-2 bg-surface">
              <span>
                {item.imageIsIllustrative ? 'صورة توضيحية' : ''}
                {item.imageIsIllustrative && item.imageSourceName ? ' · ' : ''}
                {item.imageSourceName ? `المصدر: ${item.imageSourceName}` : ''}
              </span>
              {item.imageLicense && <span>{item.imageLicense}</span>}
            </figcaption>
          )}
        </figure>
      )}

      <div className="ios-card-lg p-6 sm:p-9 space-y-5 text-[15px] sm:text-base text-ink leading-[2]">
        {paragraphs.length > 0 ? (
          paragraphs.map((p, idx) => <p key={idx}>{p}</p>)
        ) : (
          <p>{item.body}</p>
        )}
      </div>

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
                {(r.coverUrl || r.imageUrl) && (
                  <div className="col-span-4 aspect-[16/10] sm:aspect-auto bg-surface-subtle overflow-hidden">
                    <img
                      src={r.coverUrl || r.imageUrl || ''}
                      alt={r.imageAlt || r.title}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}
                <div className={`${r.coverUrl || r.imageUrl ? 'col-span-8' : 'col-span-12'} p-4 space-y-1.5`}>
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
    </article>
  );
}
