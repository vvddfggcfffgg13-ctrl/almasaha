import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Loader2, UserRound } from 'lucide-react';
import {
  fetchPublicFigureBySlug,
  type LinkedFigureArticle,
  type PublicPublishedWork,
} from '../services/encyclopediaService';
import { getWorkTypeLabel } from '../lib/encyclopediaConfig';
import { getFigureScopeLabel, type FigureRecord } from '../lib/figuresConfig';
import {
  getDisciplineProfileConfig,
  getMainCategoryDef,
  getSubcategoryLabel,
} from '../lib/figuresTaxonomy';
import { applyPageSeo, buildArabicSeoKeywords, buildFigureSchema } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import { EmptyState } from '../components/ui/EmptyState';

type TabKey = 'overview' | 'bio' | 'works' | 'positions' | 'achievements' | 'timeline' | 'articles';

const TAB_LABELS: Record<TabKey, string> = {
  overview: 'نظرة عامة',
  bio: 'السيرة والمسيرة',
  works: 'الأعمال والمؤلفات',
  positions: 'المناصب والمسؤوليات',
  achievements: 'الإنجازات والجوائز',
  timeline: 'التسلسل الزمني',
  articles: 'المقالات المرتبطة',
};

export function FigureProfilePage() {
  const { slug } = useParams();
  const [figure, setFigure] = useState<FigureRecord | null>(null);
  const [articles, setArticles] = useState<LinkedFigureArticle[]>([]);
  const [publishedWorks, setPublishedWorks] = useState<PublicPublishedWork[]>([]);
  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    setActiveTab('overview');
    fetchPublicFigureBySlug(slug)
      .then((res) => {
        if (!active) return;
        if (!res.ok || !res.figure) {
          setError(res.error || 'ملف الشخصية غير متاح.');
          return;
        }
        setFigure(res.figure);
        setArticles(res.articles);
        setPublishedWorks(res.publishedWorks || []);
        applyPageSeo({
          title: `${res.figure.full_name} — موسوعة الشخصيات | المساحة`,
          description:
            res.figure.short_bio ||
            `الملف الموسوعي الكامل والأعمال والتسلسل الزمني لـ ${res.figure.full_name}.`,
          path: `/figure/${res.figure.slug}`,
          type: 'profile',
          image: res.figure.avatar_url,
          keywords: buildArabicSeoKeywords([
            res.figure.full_name,
            res.figure.english_name,
            res.figure.primary_role,
            res.figure.nationality,
            'سيرة ذاتية',
            'موسوعة الشخصيات',
          ]),
          modifiedTime: res.figure.updated_at,
          jsonLd: buildFigureSchema(res.figure),
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذّر تحميل صفحة الشخصية.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const primaryCatDef = getMainCategoryDef(figure?.primary_category);
  const layout = getDisciplineProfileConfig(figure?.primary_category);

  const hasBio = Boolean(figure?.biography || figure?.early_life || figure?.education || figure?.career);
  const hasWorks = publishedWorks.length > 0 || Boolean(figure?.works?.length);
  const hasPositions = Boolean(figure?.positions?.length);
  const hasAchievements = Boolean(
    figure?.achievements?.length || figure?.awards?.length || figure?.ideas_theories?.length || figure?.notable_events?.length
  );
  const hasTimeline = Boolean(figure?.timeline?.length || figure?.milestones?.length);
  const hasArticles = articles.length > 0;

  const availableTabs = useMemo<TabKey[]>(() => {
    if (!figure) return ['overview'];
    return layout.tabsOrder.filter((t) => {
      if (t === 'overview') return true;
      if (t === 'bio') return hasBio;
      if (t === 'works') return hasWorks;
      if (t === 'positions') return layout.showPositionsTab && hasPositions;
      if (t === 'achievements') return hasAchievements;
      if (t === 'timeline') return hasTimeline;
      if (t === 'articles') return hasArticles;
      return false;
    });
  }, [figure, layout, hasBio, hasWorks, hasPositions, hasAchievements, hasTimeline, hasArticles]);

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
    { label: 'التصنيف الرئيسي', value: primaryCatDef.label },
    { label: 'النطاق', value: getFigureScopeLabel(figure.origin_scope) },
    { label: 'الجنسية / البلد', value: figure.nationality || '' },
    { label: 'الصفة والتخصص', value: figure.primary_role || '' },
    { label: 'الميلاد', value: [figure.birth_info, figure.birth_place].filter(Boolean).join(' — ') },
    { label: 'الوفاة', value: [figure.death_info, figure.death_place].filter(Boolean).join(' — ') },
    { label: 'التعليم', value: figure.education || '' },
    { label: 'الأسماء البديلة', value: (figure.aliases || []).slice(0, 5).join('، ') },
  ].filter((f) => Boolean(f.value.trim()));

  const subLabels = (figure.subcategories || [])
    .filter((s) => s !== 'under_review')
    .map((s) => ({ id: s, label: getSubcategoryLabel(primaryCatDef.id, s) }));

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-soft-enter" dir="rtl">
      {/* Breadcrumb staying strictly inside Figures Encyclopedia */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-ink-muted">
        <Link to="/figures" className="inline-flex items-center gap-1 hover:text-accent transition-colors">
          <ArrowRight className="w-3.5 h-3.5" />
          <span>موسوعة الشخصيات</span>
        </Link>
        <span>/</span>
        <Link to={`/figures/category/${primaryCatDef.id}`} className="hover:text-accent transition-colors">
          {primaryCatDef.label}
        </Link>
      </div>

      {/* Header */}
      <header className="border-b border-[var(--border-hairline)] pb-7 flex flex-col sm:flex-row items-start gap-6">
        <div className="shrink-0">
          {figure.avatar_url ? (
            <img
              src={figure.avatar_url}
              alt={figure.full_name}
              referrerPolicy="no-referrer"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover hairline bg-surface-subtle"
            />
          ) : (
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
              <UserRound className="w-10 h-10" />
            </div>
          )}
        </div>

        <div className="space-y-2.5 min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-wider text-accent">
            {primaryCatDef.label} · {getFigureScopeLabel(figure.origin_scope)}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight">{figure.full_name}</h1>
          {(figure.english_name || figure.original_name) && (
            <p className="text-xs font-mono text-ink-muted" dir="ltr">
              {figure.english_name || figure.original_name}
            </p>
          )}
          {figure.short_bio && <p className="text-base text-ink-secondary leading-relaxed">{figure.short_bio}</p>}
          {subLabels.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {subLabels.map((s) => (
                <Link
                  key={s.id}
                  to={`/figures/category/${primaryCatDef.id}/${s.id}`}
                  className="px-2.5 py-0.5 text-[11px] font-medium bg-surface-subtle hairline text-ink-secondary hover:border-accent hover:text-accent transition-colors"
                >
                  {s.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Adaptive Tabs (Only populated sections shown) */}
      <nav className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]" aria-label="أقسام الملف">
        {availableTabs.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveTab(t)}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === t ? 'border-accent text-accent' : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {TAB_LABELS[t]}
          </button>
        ))}
      </nav>

      {/* OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-8">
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
          {figure.biography && (
            <section className="space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">السيرة الموجزة</h2>
              <p className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
                {figure.biography.slice(0, 1200)}
              </p>
            </section>
          )}
        </div>
      )}

      {/* BIO */}
      {activeTab === 'bio' && (
        <div className="space-y-7">
          {figure.biography && (
            <section className="space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">السيرة الذاتية المفصّلة</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{figure.biography}</div>
            </section>
          )}
          {figure.early_life && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">النشأة والطفولة</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{figure.early_life}</div>
            </section>
          )}
          {figure.education && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">التعليم والدراسة</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{figure.education}</div>
            </section>
          )}
          {figure.career && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">المسيرة المهنية</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{figure.career}</div>
            </section>
          )}
        </div>
      )}

      {/* POSITIONS */}
      {activeTab === 'positions' && hasPositions && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">المناصب والمسؤوليات</h2>
          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {(figure.positions || []).map((pos, idx) => (
              <div key={idx} className="p-4 flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-bold text-ink">{pos.title}</span>
                {pos.period && <span className="text-xs text-ink-muted tabular-nums">{pos.period}</span>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* WORKS */}
      {activeTab === 'works' && hasWorks && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">{layout.worksHeading}</h2>
          {publishedWorks.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {publishedWorks.map((w) => (
                <Link
                  key={w.id}
                  to={`/figures/work/${encodeURIComponent(w.id)}`}
                  className="block border border-[var(--border-hairline)] bg-surface p-4 hover:border-accent transition-colors space-y-1"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-ink">{w.title}</h3>
                    {w.year_info && <span className="text-xs text-ink-muted tabular-nums">{w.year_info}</span>}
                  </div>
                  <p className="text-[11px] font-medium text-accent">{getWorkTypeLabel(w.work_type)}</p>
                  {w.short_description && <p className="text-xs text-ink-secondary line-clamp-2">{w.short_description}</p>}
                </Link>
              ))}
            </div>
          ) : (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-ink-secondary list-disc pr-5">
              {figure.works.map((w, i) => (
                <li key={i}>
                  <span className="text-ink font-medium">{w.title}</span>
                  {w.year ? <span className="text-xs text-ink-muted"> ({w.year})</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* ACHIEVEMENTS & IDEAS & AWARDS */}
      {activeTab === 'achievements' && hasAchievements && (
        <div className="space-y-7">
          {figure.achievements?.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-xl font-bold text-ink">{layout.achievementsHeading}</h2>
              <ul className="space-y-2 text-sm text-ink-secondary list-disc pr-5 leading-relaxed">
                {figure.achievements.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </section>
          )}
          {layout.showIdeasSection && figure.ideas_theories && figure.ideas_theories.length > 0 && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-3">
              <h2 className="font-display text-xl font-bold text-ink">{layout.ideasHeading}</h2>
              <div className="space-y-2 text-sm text-ink-secondary leading-loose">
                {figure.ideas_theories.map((idea, i) => <p key={i}>{idea}</p>)}
              </div>
            </section>
          )}
          {figure.awards?.length > 0 && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-3">
              <h2 className="font-display text-xl font-bold text-ink">الجوائز والتكريمات</h2>
              <ul className="space-y-1.5 text-sm text-ink-secondary list-disc pr-5">
                {figure.awards.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </section>
          )}
          {layout.showEventsSection && figure.notable_events && figure.notable_events.length > 0 && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-3">
              <h2 className="font-display text-xl font-bold text-ink">أبرز الأحداث المرتبطة</h2>
              <ul className="space-y-1.5 text-sm text-ink-secondary list-disc pr-5">
                {figure.notable_events.map((ev, i) => <li key={i}>{ev}</li>)}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* TIMELINE */}
      {activeTab === 'timeline' && hasTimeline && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
            <Calendar className="w-5 h-5 text-accent" />
            <span>التسلسل الزمني والمحطات</span>
          </h2>
          {figure.timeline && figure.timeline.length > 0 ? (
            <ol className="relative border-r border-[var(--border-hairline)] pr-6 space-y-5">
              {figure.timeline.map((item, idx) => (
                <li key={idx} className="space-y-0.5">
                  <span className="text-xs font-bold text-accent tabular-nums">{item.year}</span>
                  <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                  {item.description && <p className="text-xs text-ink-secondary">{item.description}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <ul className="space-y-2 text-sm text-ink-secondary list-disc pr-5">
              {(figure.milestones || []).map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          )}
        </section>
      )}

      {/* ARTICLES */}
      {activeTab === 'articles' && hasArticles && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent" />
            <span>المقالات والحوارات المرتبطة ({articles.length})</span>
          </h2>
          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
            {articles.map((art) => (
              <Link
                key={art.id}
                to={`/article/${encodeURIComponent(art.slug)}`}
                className="block p-4 hover:bg-surface-subtle transition-colors space-y-1"
              >
                <h3 className="font-display text-base font-bold text-ink">{art.title}</h3>
                {art.excerpt && <p className="text-xs text-ink-secondary line-clamp-2">{art.excerpt}</p>}
                {art.published_at && <p className="text-[11px] text-ink-muted">{formatArabicDate(art.published_at)}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
