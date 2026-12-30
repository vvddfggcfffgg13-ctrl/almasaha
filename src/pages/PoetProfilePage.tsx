import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Feather, Loader2 } from 'lucide-react';
import { fetchPublicPoetDetail, type PublishedPoemItem } from '../services/poetsService';
import type { PoetRecord } from '../lib/poetsConfig';
import { applyPageSeo } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import { EmptyState } from '../components/ui/EmptyState';

export function PoetProfilePage() {
  const { slug } = useParams();
  const [poet, setPoet] = useState<PoetRecord | null>(null);
  const [poems, setPoems] = useState<PublishedPoemItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicPoetDetail(slug)
      .then((res) => {
        if (!active) return;
        setPoet(res.poet);
        setPoems(res.poems);
        applyPageSeo({
          title: `${res.poet.full_name} — موسوعة الشعراء | المساحة`,
          description: res.poet.short_bio || `السيرة الأدبية والقصائد المنشورة للشاعر ${res.poet.full_name}.`,
          path: `/poet/${res.poet.slug}`,
          image: res.poet.avatar_url,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذّر تحميل صفحة الشاعر.');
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
      <div className="max-w-4xl mx-auto px-4 py-20 flex flex-col items-center justify-center gap-3 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
        <span className="text-xs">جاري تحميل ملف الشاعر...</span>
      </div>
    );
  }

  if (error || !poet) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          title="ملف الشاعر غير متاح"
          description={error || 'لم يتم العثور على هذا الشاعر أو لم يُنشر بعد.'}
          actionLabel="العودة إلى موسوعة الشعراء"
          actionTo="/poets"
        />
      </div>
    );
  }

  const facts: Array<{ label: string; value: string }> = [
    { label: 'العصر', value: poet.era && poet.era !== 'غير محدد' ? poet.era : '' },
    { label: 'البلد', value: poet.country && poet.country !== 'غير محدد' ? poet.country : '' },
    { label: 'الميلاد', value: poet.birth_info || '' },
    { label: 'الوفاة', value: poet.death_info || '' },
    { label: 'المدرسة الشعرية', value: poet.poetic_school || '' },
  ].filter((f) => Boolean(f.value.trim()));

  const extraEntries = Object.entries(poet.extra_info || {}).filter(
    ([k, v]) => k !== 'license' && k !== 'normalizedName' && typeof v === 'string' && v.trim()
  );

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10 animate-soft-enter" dir="rtl">
      <div>
        <Link
          to="/poets"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>موسوعة الشعراء</span>
        </Link>
      </div>

      {/* Editorial Header */}
      <header className="border-b border-[var(--border-hairline)] pb-8 flex flex-col sm:flex-row items-start gap-6">
        <div className="shrink-0 space-y-1.5">
          {poet.avatar_url ? (
            <img
              src={poet.avatar_url}
              alt={poet.full_name}
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-full object-cover hairline bg-surface-subtle"
            />
          ) : (
            <div className="w-24 h-24 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-3xl text-ink">
              {poet.full_name.slice(0, 1)}
            </div>
          )}
          {poet.avatar_url && poet.portrait_source_name && (
            <p className="text-[10px] text-ink-muted max-w-[120px] leading-snug">
              المصدر: {poet.portrait_source_name}
            </p>
          )}
        </div>
        <div className="space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-semibold tracking-wider text-accent">موسوعة الشعراء</p>
            {poet.linked_figure_slug && (
              <Link
                to={`/figure/${encodeURIComponent(poet.linked_figure_slug)}`}
                className="text-[11px] font-semibold text-accent hover:underline"
              >
                الملف الشامل في الشخصيات ←
              </Link>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight">
            {poet.full_name}
          </h1>
          {(poet.english_name || poet.extra_info?.englishName) && (
            <p className="text-xs text-ink-muted font-mono" dir="ltr">
              {poet.english_name || poet.extra_info?.englishName}
            </p>
          )}
          {poet.short_bio && (
            <p className="text-base text-ink-secondary leading-relaxed">{poet.short_bio}</p>
          )}
          {facts.length > 0 && (
            <p className="text-xs text-ink-muted">
              {facts.map((f) => `${f.label}: ${f.value}`).join(' · ')}
            </p>
          )}
        </div>
      </header>

      {/* Literary Biography */}
      {poet.literary_biography && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">السيرة الأدبية</h2>
          <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
            {poet.literary_biography}
          </div>
        </section>
      )}

      {/* Notable Works */}
      {Array.isArray(poet.notable_works) && poet.notable_works.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">أبرز الأعمال والدواوين</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-ink-secondary list-disc pr-5">
            {poet.notable_works.map((work, i) => (
              <li key={i}>{work}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Additional Relevant Information */}
      {extraEntries.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">معلومات إضافية</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-xs">
            {extraEntries.map(([key, val]) => (
              <div key={key} className="border-b border-[var(--border-hairline)] pb-2 flex justify-between gap-4">
                <dt className="text-ink-muted font-semibold">{key}</dt>
                <dd className="text-ink">{val}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* Linked Published Poems ONLY */}
      <section className="border-t border-[var(--border-hairline)] pt-7 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
            <Feather className="w-5 h-5 text-accent" />
            <span>القصائد المنشورة</span>
          </h2>
          <span className="text-xs text-ink-muted tabular-nums">{poems.length}</span>
        </div>

        {poems.length === 0 ? (
          <p className="text-xs text-ink-muted py-4">
            لا توجد قصائد منشورة مرتبطة بهذا الشاعر حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {poems.map((poem) => (
              <Link
                key={poem.id}
                to={`/article/${encodeURIComponent(poem.slug)}`}
                className="block p-4 hover:bg-surface-subtle transition-colors space-y-1"
              >
                <h3 className="font-display text-base font-bold text-ink">{poem.title}</h3>
                {poem.excerpt && (
                  <p className="text-xs text-ink-secondary line-clamp-2">{poem.excerpt}</p>
                )}
                <p className="text-[11px] text-ink-muted">
                  {[
                    poem.poetry_type || 'قصيدة',
                    poem.published_at ? formatArabicDate(poem.published_at) : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
