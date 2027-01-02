import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Feather, FolderOpen, Search, UserRound } from 'lucide-react';
import {
  fetchCategories,
  peekCategories,
  peekSearchAll,
  searchAll,
  type SearchResults,
} from '../services/contentService';
import { getWorkTypeLabel, type WorkType } from '../lib/encyclopediaConfig';
import { formatArabicDate, formatDuration } from '../lib/utils';
import { applyPageSeo } from '../lib/seo';
import type { Category } from '../types/database';
import {
  isIraqiPopularPoem,
  normalizeClassicalPoetryForm,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EditorialImage } from '../components/ui/EditorialImage';
import { EditorialAuthorCard, EditorialPageHeader } from '../components/editorial/EditorialCard';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { buildBadgeLookup, resolveVerificationBadge } from '../lib/verification';
import { fetchVerificationBadges, type VerificationBadgeType } from '../services/platformService';

const SUGGESTIONS = ['بغداد', 'الجواهري', 'السياب', 'الشعر الشعبي العراقي', 'الفلسفة', 'الرواية'];

type SearchFilterTab =
  | 'all'
  | 'poets'
  | 'figures'
  | 'authors'
  | 'members'
  | 'articles'
  | 'poems'
  | 'works'
  | 'categories'
  | 'videos';

const EMPTY_RESULTS: SearchResults = {
  articles: [],
  poems: [],
  poets: [],
  figures: [],
  works: [],
  authors: [],
  members: [],
  categories: [],
  episodes: [],
  videos: [],
};

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const activeParamQ = params.get('q') ?? '';
  const initialCached = peekSearchAll(activeParamQ, undefined);

  const [query, setQuery] = useState(activeParamQ);
  const [debouncedQ, setDebouncedQ] = useState(activeParamQ);
  const [typeFilter, setTypeFilter] = useState<SearchFilterTab>('all');
  const [catSlug, setCatSlug] = useState('');
  const [categories, setCategories] = useState<Category[]>(() => peekCategories() ?? []);
  const [results, setResults] = useState<SearchResults>(() => initialCached ?? EMPTY_RESULTS);
  const [loading, setLoading] = useState<boolean>(() => !initialCached);
  const [hasSearched, setHasSearched] = useState<boolean>(() => Boolean(initialCached));
  const [badgeMap, setBadgeMap] = useState<Record<string, VerificationBadgeType>>({});

  useEffect(() => {
    applyPageSeo({
      title: 'البحث الشامل | المساحة',
      description: 'ابحث في المقالات والقصائد والشعراء والشخصيات والدواوين والأعمال الأدبية والكتّاب والأقسام والمرئيات.',
      path: '/search',
      robots: 'noindex, follow',
    });
    fetchCategories().then(setCategories).catch(() => {});
    fetchVerificationBadges()
      .then((res) => setBadgeMap(buildBadgeLookup(res.items)))
      .catch(() => {});
  }, []);

  // Keep input in sync when navigating from header / bottom nav
  useEffect(() => {
    setQuery(activeParamQ);
    setDebouncedQ(activeParamQ);
  }, [activeParamQ]);

  // Fast live search-as-you-type with 260ms debounce
  useEffect(() => {
    const trimmed = query.trim();
    const timer = window.setTimeout(() => {
      setDebouncedQ(trimmed);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let active = true;
    const cached = peekSearchAll(debouncedQ, catSlug || undefined);
    if (cached) {
      setResults(cached);
      setHasSearched(true);
      setLoading(false);
    } else {
      setLoading(true);
    }
    searchAll(debouncedQ, catSlug || undefined)
      .then((res) => {
        if (active) {
          setResults(res);
          setHasSearched(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [debouncedQ, catSlug]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    setDebouncedQ(trimmed);
    setParams(trimmed ? { q: trimmed } : {});
  };

  const totalCount =
    results.articles.length +
    results.poems.length +
    results.poets.length +
    results.figures.length +
    results.works.length +
    results.authors.length +
    results.members.length +
    results.categories.length +
    results.videos.length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-soft-enter">
      <div className="space-y-5">
        <EditorialPageHeader
          kicker="الأرشيف والموسوعة والمجتمع"
          title="البحث الشامل عن الأشخاص والمحتوى"
          description="ابحث عن الشعراء والكتّاب والفنانين والمفكرين والسياسيين والصحفيين والباحثين والشخصيات العامة والأعضاء المسجلين والقصائد والمقالات."
        />
        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم الكامل، اللقب، الاسم البديل، أو @اسم المستخدم..."
              className="w-full min-h-[48px] pr-11 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <select
            value={catSlug}
            onChange={(e) => setCatSlug(e.target.value)}
            aria-label="تصفية حسب القسم"
            className="min-h-[48px] px-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
          >
            <option value="">جميع الأقسام</option>
            {categories.map((c) => (
              <option key={c.id} value={c.slug}>{c.name_ar}</option>
            ))}
          </select>
          <button
            type="submit"
            className="ios-tap min-h-[48px] px-7 rounded-full bg-accent hover:bg-accent-hover text-white text-sm font-semibold cursor-pointer"
          >
            بحث
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <span>اقتراحات سريعة:</span>
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuery(s);
                setDebouncedQ(s);
                setParams({ q: s });
              }}
              className="px-3 py-1 rounded-full bg-surface-subtle text-ink-secondary hover:text-accent cursor-pointer transition-colors"
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
        {([
          { id: 'all', label: hasSearched ? `الكل (${totalCount})` : 'الكل' },
          { id: 'poets', label: hasSearched ? `شعراء (${results.poets.length})` : 'شعراء' },
          { id: 'figures', label: hasSearched ? `شخصيات موسوعية (${results.figures.length})` : 'شخصيات موسوعية' },
          { id: 'authors', label: hasSearched ? `كتّاب (${results.authors.length})` : 'كتّاب' },
          { id: 'members', label: hasSearched ? `مستخدمون وقرّاء (${results.members.length})` : 'مستخدمون وقرّاء' },
          { id: 'articles', label: hasSearched ? `مقالات (${results.articles.length})` : 'مقالات' },
          { id: 'poems', label: hasSearched ? `قصائد (${results.poems.length})` : 'قصائد' },
          { id: 'works', label: hasSearched ? `دواوين وأعمال (${results.works.length})` : 'دواوين وأعمال' },
          { id: 'categories', label: hasSearched ? `أقسام (${results.categories.length})` : 'أقسام' },
          { id: 'videos', label: hasSearched ? `مرئيات (${results.videos.length})` : 'مرئيات' },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTypeFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer transition-colors ${
              typeFilter === tab.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading || !hasSearched ? (
        <div className="space-y-4 py-2" aria-busy="true" aria-label="جارٍ تحميل نتائج البحث">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="py-4 flex items-center gap-4 border-b border-[var(--border-hairline)] animate-pulse">
              <div className="w-24 sm:w-32 aspect-[4/3] rounded-xl bg-surface-subtle shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-1/3 rounded bg-surface-subtle" />
                <div className="h-5 w-3/4 rounded bg-surface-subtle" />
                <div className="h-3.5 w-full rounded bg-surface-subtle" />
              </div>
            </div>
          ))}
        </div>
      ) : totalCount === 0 ? (
        <div className="ios-card-lg p-12 text-center space-y-2">
          <p className="text-xl font-bold text-ink">لا توجد نتائج مطابقة</p>
          <p className="text-sm text-ink-muted">جرّب كلمات مفتاحية أقصر أو بدّل التصفية حسب نوع المحتوى.</p>
        </div>
      ) : (
        <div className="space-y-10">
          {/* Poets — strictly separated */}
          {(typeFilter === 'all' || typeFilter === 'poets') && results.poets.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
                <Feather className="w-5 h-5 text-accent" />
                <span>الشعراء</span>
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {results.poets.map((poet) => (
                  <Link
                    key={poet.id}
                    to={`/poet/${poet.slug}`}
                    className="ios-tap editorial-card-hover ios-card group flex items-start gap-4 p-4"
                  >
                    <div className="w-12 h-12 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-base text-ink shrink-0 overflow-hidden">
                      {poet.avatar_url ? (
                        <img
                          src={poet.avatar_url}
                          alt={poet.full_name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        poet.full_name.slice(0, 1)
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] font-semibold text-accent">
                        شخصية موسوعية · شاعر{poet.era ? ` · ${poet.era}` : ''}{poet.country ? ` · ${poet.country}` : ''}
                      </p>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
                          {poet.full_name}
                        </h3>
                        <VerificationBadge
                          type={resolveVerificationBadge({
                            explicitBadge: badgeMap[`poet:${poet.id}`] ?? null,
                            targetType: 'poet',
                            poetSchoolOrCountry: `${poet.country || ''} ${poet.era || ''}`,
                          })}
                          size="sm"
                        />
                      </div>
                      {poet.short_bio && (
                        <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">{poet.short_bio}</p>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Figures — strictly separated from poets */}
          {(typeFilter === 'all' || typeFilter === 'figures') && results.figures.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
                <UserRound className="w-5 h-5 text-accent" />
                <span>الشخصيات الثقافية والأدبية</span>
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {results.figures.map((fig) => (
                  <Link
                    key={fig.id}
                    to={`/figure/${fig.slug}`}
                    className="ios-tap editorial-card-hover ios-card group flex items-start gap-4 p-4"
                  >
                    <div className="w-12 h-12 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-base text-ink shrink-0 overflow-hidden">
                      {fig.avatar_url ? (
                        <img
                          src={fig.avatar_url}
                          alt={fig.full_name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        fig.full_name.slice(0, 1)
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] font-semibold text-accent">
                        شخصية موسوعية{fig.primary_role ? ` · ${fig.primary_role}` : ''}{fig.nationality ? ` · ${fig.nationality}` : ''}
                      </p>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
                          {fig.full_name}
                        </h3>
                        <VerificationBadge
                          type={resolveVerificationBadge({
                            explicitBadge: badgeMap[`figure:${fig.id}`] ?? null,
                            targetType: 'figure',
                          })}
                          size="sm"
                        />
                      </div>
                      {fig.short_bio && (
                        <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">{fig.short_bio}</p>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Articles — keep full editorial covers */}
          {(typeFilter === 'all' || typeFilter === 'articles') && results.articles.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">المقالات</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.articles.map((art) => (
                  <Link key={art.id} to={`/article/${art.slug}`} className="py-4 group flex items-center gap-4">
                    <div className="w-24 sm:w-32 shrink-0">
                      <EditorialImage
                        src={art.cover_image_url}
                        alt={art.title}
                        aspectClass="aspect-[4/3]"
                        className="rounded-xl"
                        categorySlug={art.category?.slug}
                        categoryName={art.category?.name_ar}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-ink-muted">
                        مقال · {art.category?.name_ar} · {art.author?.display_name} · {formatArabicDate(art.published_at)}
                      </p>
                      <h3 className="font-display text-xl font-bold text-ink group-hover:text-accent">{art.title}</h3>
                      <p className="text-sm text-ink-secondary line-clamp-2">{art.excerpt}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Poems — strictly cardless & coverless literary rows */}
          {(typeFilter === 'all' || typeFilter === 'poems') && results.poems.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">القصائد</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.poems.map((p) => {
                  const iraqi = isIraqiPopularPoem(p);
                  const poetName = resolvePoemPoetName(p);
                  return (
                    <Link
                      key={p.id}
                      to={`/article/${p.slug}`}
                      className="py-4 group flex items-baseline justify-between gap-4 hover:bg-surface-subtle/30 px-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs text-ink-muted">
                          <span className={iraqi ? 'text-amber-800 dark:text-amber-300 font-semibold' : 'text-accent font-medium'}>
                            {p.poetry_type
                              ? iraqi
                                ? p.poetry_type
                                : normalizeClassicalPoetryForm(p.poetry_type)
                              : iraqi
                              ? 'شعر شعبي عراقي'
                              : 'قصيدة'}
                          </span>
                          {iraqi ? ' · شعر شعبي عراقي' : ''}
                          {poetName ? ` · ${poetName}` : ''}
                          {p.is_user_submitted ? ' · مشاركة عضو' : ''}
                        </p>
                        <h3 className="font-poetry text-xl font-bold text-ink group-hover:text-accent transition-colors">
                          {p.title}
                        </h3>
                      </div>
                      <span className="text-xs font-medium text-accent shrink-0">قراءة ←</span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Diwans & Literary Works — distinct from poems */}
          {(typeFilter === 'all' || typeFilter === 'works') && results.works.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-accent" />
                <span>الدواوين والأعمال الأدبية</span>
              </h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.works.map((work) => {
                  const targetHref = work.owner_slug
                    ? work.owner_type === 'poet'
                      ? `/poet/${work.owner_slug}`
                      : `/figure/${work.owner_slug}`
                    : work.owner_type === 'poet'
                      ? '/poets'
                      : '/figures';
                  return (
                    <Link
                      key={work.id}
                      to={targetHref}
                      className="py-4 group flex items-baseline justify-between gap-4 hover:bg-surface-subtle/30 px-2 -mx-2 rounded-lg transition-colors"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs text-ink-muted">
                          <span className="text-accent font-semibold">
                            {getWorkTypeLabel(work.work_type as WorkType)}
                          </span>
                          {work.owner_name ? ` · ${work.owner_name}` : ''}
                          {work.year_info ? ` · ${work.year_info}` : ''}
                        </p>
                        <h3 className="font-bold text-lg text-ink group-hover:text-accent transition-colors">
                          {work.title}
                        </h3>
                        {work.short_description && (
                          <p className="text-xs text-ink-secondary line-clamp-1">{work.short_description}</p>
                        )}
                      </div>
                      <span className="text-xs font-medium text-ink-muted group-hover:text-accent shrink-0">
                        {work.owner_type === 'poet' ? 'ملف الشاعر ←' : 'ملف الشخصية ←'}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* Authors */}
          {(typeFilter === 'all' || typeFilter === 'authors') && results.authors.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">الكتّاب والأدباء</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {results.authors.map((a) => (
                  <EditorialAuthorCard
                    key={a.id}
                    author={a}
                    metaLine="كاتب معتمد في المجلة"
                    badgeType={badgeMap[`author:${a.id}`] ?? null}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Registered Members & Readers — strictly separated from encyclopedic figures */}
          {(typeFilter === 'all' || typeFilter === 'members') && results.members.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
                  <UserRound className="w-5 h-5 text-ink-muted" />
                  <span>المستخدمون والقرّاء المسجلون</span>
                </h2>
                <span className="text-[11px] text-ink-muted">حسابات أعضاء المجتمع</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                {results.members.map((m) => (
                  <Link
                    key={m.id}
                    to={`/member/${encodeURIComponent(m.username || m.id)}`}
                    className="ios-tap editorial-card-hover ios-card group flex items-start gap-4 p-4"
                  >
                    <div className="w-12 h-12 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-base text-ink shrink-0 overflow-hidden">
                      {m.avatar_url ? (
                        <img
                          src={m.avatar_url}
                          alt={m.full_name}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        m.full_name.slice(0, 1)
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[11px] font-medium text-ink-muted">
                        عضو مسجل في المجلة{m.username ? <span className="mr-1 font-mono" dir="ltr">@{m.username}</span> : null}
                      </p>
                      <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
                        {m.full_name}
                      </h3>
                      {m.bio && (
                        <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">{m.bio}</p>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Categories */}
          {(typeFilter === 'all' || typeFilter === 'categories') && results.categories.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink flex items-center gap-2">
                <FolderOpen className="w-5 h-5 text-accent" />
                <span>الأقسام</span>
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {results.categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={`/category/${cat.slug}`}
                    className="ios-tap ios-card p-4 hover:border-accent/50 transition-colors space-y-1"
                  >
                    <p className="text-[11px] font-semibold text-accent">قسم تحريري</p>
                    <h3 className="font-bold text-base text-ink">{cat.name_ar}</h3>
                    {cat.description && (
                      <p className="text-xs text-ink-secondary line-clamp-2">{cat.description}</p>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Videos */}
          {(typeFilter === 'all' || typeFilter === 'videos') && results.videos.length > 0 && (
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-bold text-ink">المرئيات</h2>
              <div className="divide-y divide-[var(--border-hairline)]">
                {results.videos.map((v) => (
                  <Link key={v.id} to={`/video/${v.slug}`} className="py-4 group flex items-center gap-4">
                    <div className="w-24 sm:w-32 shrink-0">
                      <EditorialImage
                        src={v.cover_image_url}
                        alt={v.title}
                        aspectClass="aspect-video"
                        className="rounded-xl"
                        categorySlug={v.category?.slug}
                        categoryName={v.category?.name_ar}
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-xs text-ink-muted">
                        فيديو · {v.category?.name_ar} · <span className="tabular-nums">{formatDuration(v.duration_seconds)}</span>
                      </p>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-ink group-hover:text-accent transition-colors">
                        {v.title}
                      </h3>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
