import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Feather, PenLine, ScrollText, Search } from 'lucide-react';
import { fetchArticles, fetchAuthors } from '../services/contentService';
import { applyPageSeo, buildCollectionSchema } from '../lib/seo';
import {
  IRAQI_POETRY_THEMES,
  IRAQI_POETRY_TYPES,
  isIraqiPopularPoem,
  parsePoemLines,
  resolvePoemPoetName,
} from '../lib/poetryConfig';
import { EmptyState } from '../components/ui/EmptyState';
import { PoemCover } from '../components/articles/PoemCover';
import type { Article, Author } from '../types/database';

function getExcerptLines(body: string, maxLines = 4): string[] {
  return parsePoemLines(body)
    .filter((l) => l.type !== 'blank')
    .slice(0, maxLines)
    .map((l) => (l.type === 'hemistich' ? `${l.sadr}  …  ${l.ajuz}` : l.text));
}

export function IraqiPoetryPage() {
  const [allPoems, setAllPoems] = useState<Article[]>([]);
  const [poets, setPoets] = useState<Author[]>([]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('الكل');
  const [themeFilter, setThemeFilter] = useState('الكل');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    applyPageSeo({
      title: 'الشعر الشعبي العراقي | المساحة',
      description:
        'مساحة أدبية مستقلة للشعر الشعبي العراقي: القصيدة الشعبية العمودية والحرة، الأبوذية، الدارمي، الزهيري، النصاوي، العتابة.',
      path: '/iraqi-poetry',
      jsonLd: buildCollectionSchema(
        'الشعر الشعبي العراقي',
        'ديوان المساحة للشعر الشعبي العراقي بجميع أشكاله ومضامينه الوجدانية والإنسانية والوطنية والاجتماعية.',
        '/iraqi-poetry'
      ),
    });
    Promise.allSettled([fetchArticles({ kind: 'poem' }), fetchAuthors({ poetsOnly: true })])
      .then(([pRes, ptsRes]) => {
        if (pRes.status === 'fulfilled') setAllPoems(pRes.value);
        if (ptsRes.status === 'fulfilled') setPoets(ptsRes.value);
      })
      .finally(() => setLoading(false));
  }, []);

  const iraqiPoems = useMemo(
    () => allPoems.filter((p) => isIraqiPopularPoem(p)),
    [allPoems]
  );

  // Map actual published poetry types per poet (zero fabricated bios or metadata)
  const poetTypesMap = useMemo(() => {
    const map = new Map<string, { count: number; types: Set<string> }>();
    for (const poem of iraqiPoems) {
      if (!poem.author_id) continue;
      const entry = map.get(poem.author_id) ?? { count: 0, types: new Set<string>() };
      entry.count += 1;
      if (poem.poetry_type?.trim()) entry.types.add(poem.poetry_type.trim());
      map.set(poem.author_id, entry);
    }
    return map;
  }, [iraqiPoems]);

  const iraqiPoets = useMemo(
    () => poets.filter((pt) => poetTypesMap.has(pt.id)),
    [poets, poetTypesMap]
  );

  const filterTypes = ['الكل', ...IRAQI_POETRY_TYPES.map((t) => t.value)];
  const filterThemes = ['الكل', ...IRAQI_POETRY_THEMES];
  const q = query.trim().toLowerCase();

  const filteredPoems = useMemo(() => {
    return iraqiPoems.filter((p) => {
      const typeOk = typeFilter === 'الكل' || (p.poetry_type ?? '').trim() === typeFilter;
      const themeOk =
        themeFilter === 'الكل' ||
        (p.tags ?? []).some((tag) => (tag.name ?? '').includes(themeFilter)) ||
        (p.subtitle ?? '').includes(themeFilter) ||
        (p.excerpt ?? '').includes(themeFilter);
      const poetName = resolvePoemPoetName(p) ?? '';
      const textOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.body_text ?? '').toLowerCase().includes(q) ||
        (p.poetry_type ?? '').toLowerCase().includes(q) ||
        poetName.toLowerCase().includes(q);
      return typeOk && themeOk && textOk;
    });
  }, [iraqiPoems, typeFilter, themeFilter, q]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10 animate-soft-enter">
      {/* Header */}
      <header className="ios-card-lg p-6 sm:p-10 space-y-5 relative overflow-hidden">
        <div
          className="absolute inset-0 pointer-events-none opacity-80"
          style={{
            background:
              'linear-gradient(135deg, rgba(146,64,14,0.10) 0%, rgba(190,18,60,0.04) 45%, transparent 100%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <ScrollText className="w-4 h-4" />
              <span>مسار أدبي مستقل</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold text-ink leading-tight">
              الشعر الشعبي العراقي
            </h1>
            <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
              ديوان مستقل يحتفي بجماليات القصيدة العراقية الشعبية كما تُكتب وتُلقى تماماً بلهجتها
              وحروفها الأصيلة (گ، چ، ژ)، من الوجداني والغزلي والوطني إلى الاجتماعي والفلسفي والإنساني
              والتجارب الجديدة.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/submit-poem?track=iraqi"
              className="ios-tap inline-flex items-center gap-2 h-11 px-5 rounded-full bg-accent text-white text-sm font-semibold hover:opacity-95 transition-opacity"
            >
              <PenLine className="w-4 h-4" />
              <span>قدّم قصيدتك للمراجعة</span>
            </Link>
            <Link
              to="/poetry"
              className="ios-tap inline-flex items-center gap-2 h-11 px-4 rounded-full bg-surface border border-divider text-sm font-medium text-ink hover:border-accent/40 hover:text-accent transition-colors"
            >
              <Feather className="w-4 h-4" />
              <span>الشعر الفصيح</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Forms Showcase */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-ink">أشكال الشعر الشعبي العراقي</h2>
          {typeFilter !== 'الكل' && (
            <button
              type="button"
              onClick={() => setTypeFilter('الكل')}
              className="text-xs font-medium text-accent hover:underline cursor-pointer"
            >
              عرض جميع الأشكال
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {IRAQI_POETRY_TYPES.map((item) => {
            const active = typeFilter === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setTypeFilter(active ? 'الكل' : item.value)}
                className={`text-right rounded-2xl p-4 border transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500/12 border-amber-700/40 dark:border-amber-400/40'
                    : 'bg-surface-card border-divider hover:border-divider-strong'
                }`}
              >
                <div className="text-sm font-bold text-ink">{item.label}</div>
                <p className="text-[11px] text-ink-muted leading-relaxed mt-1 line-clamp-2">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 text-ink-muted absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="none"
              placeholder="ابحث عن قصيدة، شاعر، بيت، أو شكل (أبوذية، دارمي...)"
              className="w-full min-h-[44px] pr-10 pl-4 rounded-full bg-surface hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle overflow-x-auto no-scrollbar max-w-full">
            {filterTypes.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap cursor-pointer transition-colors ${
                  typeFilter === t ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Themes row */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          <span className="text-[11px] font-semibold text-ink-muted shrink-0 ml-1">الأغراض:</span>
          {filterThemes.map((th) => (
            <button
              key={th}
              type="button"
              onClick={() => setThemeFilter(th)}
              className={`px-3 py-1 rounded-full text-[12px] whitespace-nowrap border transition-colors cursor-pointer ${
                themeFilter === th
                  ? 'bg-amber-700 text-white border-amber-700 dark:bg-amber-500 dark:text-black dark:border-amber-500'
                  : 'bg-surface-card border-divider text-ink-secondary hover:text-ink'
              }`}
            >
              {th}
            </button>
          ))}
        </div>
      </div>

      {/* Poems Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 gap-5">
          {[1, 2].map((n) => (
            <div key={n} className="ios-card h-56 animate-pulse bg-surface-subtle" />
          ))}
        </div>
      ) : filteredPoems.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="w-7 h-7" />}
          title="لا توجد قصائد منشورة في هذا التصنيف حالياً"
          description={
            q || typeFilter !== 'الكل' || themeFilter !== 'الكل'
              ? 'جرّب تغيير البحث أو اختيار شكل شعري أو غرض آخر.'
              : 'هذا القسم جاهز لاستقبال القصائد العراقية الشعبية. يمكنك إرسال قصيدتك لتُراجَع وتُنشر بعد موافقة هيئة التحرير.'
          }
          actionLabel="قدّم أول قصيدة"
          actionTo="/submit-poem?track=iraqi"
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {filteredPoems.map((poem) => {
            const previewLines = getExcerptLines(poem.body_text || poem.excerpt || '', 4);
            const poetName = resolvePoemPoetName(poem);
            return (
              <Link
                key={poem.id}
                to={`/article/${poem.slug}`}
                className="ios-tap ios-card-lg group overflow-hidden flex flex-col"
              >
                <PoemCover
                  title={poem.title}
                  poetName={poetName}
                  excerpt={poem.excerpt}
                  coverUrl={poem.cover_image_url}
                  poetryType={poem.poetry_type}
                  categorySlug={poem.category?.slug}
                  isIraqi
                  variant="card"
                  showExcerpt={false}
                />
                <div className="p-6 sm:p-7 space-y-4 flex-1 flex flex-col justify-between">
                  <div
                    dir="rtl"
                    lang="ar-IQ"
                    className="poem-verse text-lg sm:text-xl text-ink-secondary space-y-1.5"
                  >
                    {previewLines.map((line, i) => (
                      <p key={i} className="m-0 whitespace-pre-wrap leading-[2]">
                        {line}
                      </p>
                    ))}
                  </div>
                  <div className="pt-3 border-t border-divider flex items-center justify-between text-xs">
                    <span className="text-amber-800 dark:text-amber-300 font-semibold">
                      {poem.poetry_type || 'شعر شعبي عراقي'}
                    </span>
                    <span className="font-medium text-accent inline-flex items-center gap-1">
                      <span>قراءة القصيدة كاملة</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Poets writing Iraqi popular poetry (only real authors with published works here) */}
      {iraqiPoets.length > 0 && (
        <section className="pt-8 hairline-t space-y-6">
          <h2 className="text-2xl font-bold text-ink">شعراء الشعر الشعبي العراقي</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {iraqiPoets.map((poet) => {
              const info = poetTypesMap.get(poet.id);
              const poetTypes = info ? Array.from(info.types) : [];
              return (
                <Link
                  key={poet.id}
                  to={`/author/${poet.slug}`}
                  className="ios-tap ios-card group flex items-start gap-4 p-5"
                >
                  <div className="w-14 h-14 rounded-full bg-surface-subtle hairline flex items-center justify-center font-bold text-xl text-ink shrink-0 overflow-hidden">
                    {poet.avatar_url ? (
                      <img
                        src={poet.avatar_url}
                        alt={poet.display_name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      poet.display_name.slice(0, 1)
                    )}
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <h3 className="font-bold text-base text-ink group-hover:text-accent transition-colors truncate">
                      {poet.display_name}
                    </h3>
                    {poet.title && <p className="text-xs text-accent">{poet.title}</p>}
                    {poetTypes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {poetTypes.slice(0, 3).map((tp) => (
                          <span
                            key={tp}
                            className="px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-800 dark:text-amber-300 text-[10px] font-medium"
                          >
                            {tp}
                          </span>
                        ))}
                      </div>
                    )}
                    {poet.bio && (
                      <p className="text-sm text-ink-secondary leading-relaxed pt-0.5 line-clamp-2">
                        {poet.bio}
                      </p>
                    )}
                    {info && (
                      <p className="text-[11px] text-ink-muted">
                        عدد القصائد المنشورة: {info.count}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
