import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, ExternalLink, Feather, Loader2, UserRound } from 'lucide-react';
import {
  fetchPublicFigureBySlug,
  type LinkedFigureArticle,
  type LinkedFigurePoem,
} from '../services/encyclopediaService';
import {
  getFigureCategoryLabel,
  getFigureScopeLabel,
  type FigureRecord,
} from '../lib/figuresConfig';
import { applyPageSeo } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import { EmptyState } from '../components/ui/EmptyState';

export function FigureProfilePage() {
  const { slug } = useParams();
  const [figure, setFigure] = useState<FigureRecord | null>(null);
  const [articles, setArticles] = useState<LinkedFigureArticle[]>([]);
  const [poems, setPoems] = useState<LinkedFigurePoem[]>([]);
  const [linkedPoet, setLinkedPoet] = useState<{ id: string; slug: string; full_name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicFigureBySlug(slug)
      .then((res) => {
        if (!active) return;
        if (!res.ok || !res.figure) {
          setError(res.error || 'ملف الشخصية غير متاح.');
          return;
        }
        setFigure(res.figure);
        setArticles(res.articles);
        setPoems(res.poems);
        setLinkedPoet(res.linkedPoet);
        applyPageSeo({
          title: `${res.figure.full_name} — موسوعة الشخصيات | المساحة`,
          description:
            res.figure.short_bio ||
            `السيرة الموسوعية والأعمال والمقالات المرتبطة بـ ${res.figure.full_name}.`,
          path: `/figure/${res.figure.slug}`,
          image: res.figure.avatar_url,
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'تعذّر تحميل صفحة الشخصية.');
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
        <span className="text-xs">جارٍ تحميل ملف الشخصية...</span>
      </div>
    );
  }

  if (error || !figure) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <EmptyState
          title="ملف الشخصية غير متاح"
          description={error || 'لم يتم العثور على هذه الشخصية أو لم تُنشر بعد.'}
          actionLabel="العودة إلى موسوعة الشخصيات"
          actionTo="/figures"
        />
      </div>
    );
  }

  const facts: Array<{ label: string; value: string }> = [
    { label: 'النطاق', value: getFigureScopeLabel(figure.origin_scope) },
    { label: 'الجنسية / البلد', value: figure.nationality || '' },
    { label: 'مكان الميلاد', value: figure.birth_place || '' },
    { label: 'الميلاد', value: figure.birth_info || '' },
    { label: 'الوفاة', value: figure.death_info || '' },
    { label: 'الصفة الأساسية', value: figure.primary_role || '' },
  ].filter((f) => Boolean(f.value.trim()));

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-10 animate-soft-enter" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/figures"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>موسوعة الشخصيات</span>
        </Link>

        {linkedPoet && (
          <Link
            to={`/poet/${encodeURIComponent(linkedPoet.slug)}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
          >
            <Feather className="w-3.5 h-3.5" />
            <span>صفحة الشاعر في موسوعة الشعراء</span>
          </Link>
        )}
      </div>

      {/* Editorial Header */}
      <header className="border-b border-[var(--border-hairline)] pb-8 flex flex-col sm:flex-row items-start gap-6">
        <div className="shrink-0 space-y-1.5">
          {figure.avatar_url ? (
            <img
              src={figure.avatar_url}
              alt={figure.full_name}
              referrerPolicy="no-referrer"
              className="w-28 h-28 sm:w-32 sm:h-32 rounded-full object-cover hairline bg-surface-subtle"
            />
          ) : (
            <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
              <UserRound className="w-12 h-12" />
            </div>
          )}
          {figure.avatar_url && figure.portrait_source_name && (
            <p className="text-[10px] text-ink-muted max-w-[140px] leading-snug">
              المصدر: {figure.portrait_source_name}
              {figure.portrait_license ? ` (${figure.portrait_license})` : ''}
            </p>
          )}
        </div>

        <div className="space-y-3 min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-wider text-accent">
            موسوعة الشخصيات · {getFigureScopeLabel(figure.origin_scope)}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight">
            {figure.full_name}
          </h1>
          {figure.english_name && (
            <p className="text-xs font-mono text-ink-muted" dir="ltr">
              {figure.english_name}
            </p>
          )}
          {figure.short_bio && (
            <p className="text-base text-ink-secondary leading-relaxed">{figure.short_bio}</p>
          )}
          {figure.categories?.length > 0 && (
            <p className="text-xs font-medium text-ink-muted">
              المجالات: {figure.categories.map((c) => getFigureCategoryLabel(c)).join(' · ')}
            </p>
          )}
        </div>
      </header>

      {/* Core Facts Table */}
      {facts.length > 0 && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-x-10 gap-y-3 text-sm">
          {facts.map((fact) => (
            <div key={fact.label} className="border-b border-[var(--border-hairline)] pb-2.5 flex justify-between gap-4">
              <span className="text-ink-muted font-medium shrink-0">{fact.label}</span>
              <span className="text-ink text-left">{fact.value}</span>
            </div>
          ))}
        </section>
      )}

      {/* Biography */}
      {figure.biography && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">السيرة الذاتية</h2>
          <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
            {figure.biography}
          </div>
        </section>
      )}

      {figure.early_life && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">النشأة والتعليم</h2>
          <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
            {figure.early_life}
          </div>
        </section>
      )}

      {figure.career && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">المسيرة المهنية والفكرية</h2>
          <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
            {figure.career}
          </div>
        </section>
      )}

      {figure.milestones?.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">أبرز المحطات</h2>
          <ul className="space-y-2 text-sm text-ink-secondary list-disc pr-5 leading-relaxed">
            {figure.milestones.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </section>
      )}

      {figure.achievements?.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">الإنجازات والتأثير</h2>
          <ul className="space-y-2 text-sm text-ink-secondary list-disc pr-5 leading-relaxed">
            {figure.achievements.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      {figure.works?.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">أبرز الأعمال والمؤلفات</h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-ink-secondary list-disc pr-5">
            {figure.works.map((w, i) => (
              <li key={i}>
                <span className="text-ink font-medium">{w.title}</span>
                {w.year ? <span className="text-xs text-ink-muted"> ({w.year})</span> : null}
                {w.type ? <span className="text-xs text-ink-muted"> — {w.type}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      )}

      {figure.awards?.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">الجوائز والتكريمات</h2>
          <ul className="space-y-1.5 text-sm text-ink-secondary list-disc pr-5">
            {figure.awards.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Linked Poems (when unified with a poet profile) */}
      {poems.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
              <Feather className="w-5 h-5 text-accent" />
              <span>القصائد المنشورة</span>
            </h2>
            <span className="text-xs text-ink-muted tabular-nums">{poems.length}</span>
          </div>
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
                  {[poem.poetry_type || 'قصيدة', poem.published_at ? formatArabicDate(poem.published_at) : '']
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Linked Articles & Dialogues */}
      <section className="border-t border-[var(--border-hairline)] pt-7 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent" />
            <span>المقالات والحوارات المرتبطة</span>
          </h2>
          <span className="text-xs text-ink-muted tabular-nums">{articles.length}</span>
        </div>

        {articles.length === 0 ? (
          <p className="text-xs text-ink-muted py-3">
            لا توجد مقالات أو دراسات مرتبطة بهذه الشخصية حتى الآن.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {articles.map((art) => (
              <Link
                key={art.id}
                to={`/article/${encodeURIComponent(art.slug)}`}
                className="block p-4 hover:bg-surface-subtle transition-colors space-y-1"
              >
                <h3 className="font-display text-base font-bold text-ink">{art.title}</h3>
                {art.excerpt && (
                  <p className="text-xs text-ink-secondary line-clamp-2">{art.excerpt}</p>
                )}
                {art.published_at && (
                  <p className="text-[11px] text-ink-muted">{formatArabicDate(art.published_at)}</p>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Sources & References */}
      {figure.references_list?.length > 0 && (
        <section className="border-t border-[var(--border-hairline)] pt-7 space-y-3">
          <h2 className="font-display text-lg font-bold text-ink">المصادر والمراجع</h2>
          <ul className="space-y-2 text-xs text-ink-secondary">
            {figure.references_list.map((ref, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-ink">{ref.sourceName}:</span>
                <span>{ref.title}</span>
                {ref.license && <span className="text-ink-muted">({ref.license})</span>}
                {ref.url && (
                  <a
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-accent hover:underline"
                  >
                    <span>الرابط</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
