import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Calendar, Feather, Loader2 } from 'lucide-react';
import { fetchPublicPoetDetail, type PublishedPoemItem } from '../services/poetsService';
import type { PoetRecord } from '../lib/poetsConfig';
import { getWorkTypeLabel } from '../lib/encyclopediaConfig';
import { applyPageSeo, buildArabicSeoKeywords, buildPoetSchema } from '../lib/seo';
import { formatArabicDate } from '../lib/utils';
import { EmptyState } from '../components/ui/EmptyState';
import { VerificationBadge } from '../components/ui/VerificationBadge';
import { resolveVerificationBadge } from '../lib/verification';
import { FollowProfileButton } from '../components/ui/FollowProfileButton';
import { CorrectionSuggestionModal } from '../components/ui/CorrectionSuggestionModal';
import { QuotesSection } from '../components/editorial/QuotesSection';
import { ProfileMediaGallery } from '../components/editorial/ProfileMediaGallery';
import {
  fetchMediaPosts,
  fetchQuotes,
  fetchVerificationBadges,
  type MediaPostItem,
  type QuoteItem,
  type VerificationBadgeType,
} from '../services/platformService';

interface PublicWorkSummary {
  id: string;
  title: string;
  work_type: string;
  year_info: string;
  short_description: string;
  language: string;
}

type PoetTab = 'overview' | 'bio' | 'works' | 'poems' | 'media' | 'timeline';

export function PoetProfilePage() {
  const { slug } = useParams();
  const [poet, setPoet] = useState<PoetRecord | null>(null);
  const [poems, setPoems] = useState<PublishedPoemItem[]>([]);
  const [publishedWorks, setPublishedWorks] = useState<PublicWorkSummary[]>([]);
  const [activeTab, setActiveTab] = useState<PoetTab>('overview');
  const [poemQuery, setPoemQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [badgeType, setBadgeType] = useState<VerificationBadgeType | null>(null);
  const [quotes, setQuotes] = useState<QuoteItem[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaPostItem[]>([]);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    setActiveTab('overview');
    fetchPublicPoetDetail(slug)
      .then((res) => {
        if (!active) return;
        setPoet(res.poet);
        setPoems(res.poems);
        setPublishedWorks(res.publishedWorks || []);
        const fallbackBadge = resolveVerificationBadge({
          explicitBadge: null,
          targetType: 'poet',
          poetSchoolOrCountry: `${res.poet.poetic_school || ''} ${res.poet.era || ''}`,
        });
        setBadgeType(fallbackBadge);
        fetchVerificationBadges('poet', [res.poet.id])
          .then((bRes) => {
            if (!active) return;
            const found = bRes.items.find((i) => i.target_id === res.poet.id);
            setBadgeType(
              resolveVerificationBadge({
                explicitBadge: found?.badge_type || null,
                targetType: 'poet',
                poetSchoolOrCountry: `${res.poet.poetic_school || ''} ${res.poet.era || ''}`,
              })
            );
          })
          .catch(() => {});
        fetchQuotes({ poetId: res.poet.id, limit: 20 })
          .then((qRes) => {
            if (!active || !qRes.schemaReady) return;
            setQuotes(qRes.items || []);
          })
          .catch(() => {});
        fetchMediaPosts({ poetId: res.poet.id, limit: 60 })
          .then((mRes) => {
            if (!active || !mRes.schemaReady) return;
            setMediaItems(mRes.items || []);
          })
          .catch(() => {});
        applyPageSeo({
          title: `${res.poet.full_name} — موسوعة الشعراء | المساحة`,
          description: res.poet.short_bio || `السيرة الأدبية والدواوين والقصائد للشاعر ${res.poet.full_name}.`,
          path: `/poet/${res.poet.slug}`,
          type: 'profile',
          image: res.poet.avatar_url,
          keywords: buildArabicSeoKeywords([
            res.poet.full_name,
            res.poet.english_name,
            res.poet.era,
            res.poet.country,
            res.poet.poetic_school,
            'قصائد',
            'ديوان',
            'موسوعة الشعراء',
          ]),
          modifiedTime: res.poet.updated_at,
          jsonLd: buildPoetSchema(res.poet),
        });
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذّر تحميل صفحة الشاعر.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const hasBio = Boolean(
    poet?.literary_biography ||
      poet?.early_life ||
      poet?.education ||
      poet?.social_literary_life ||
      poet?.poetic_beginnings ||
      poet?.development_stages ||
      poet?.style_characteristics ||
      poet?.era_context
  );
  const hasWorks = publishedWorks.length > 0 || Boolean(poet?.notable_works?.length);
  const hasTimeline = Boolean(poet?.timeline?.length || poet?.milestones?.length);

  const filteredPoems = useMemo(() => {
    const q = poemQuery.trim().toLowerCase();
    if (!q) return poems;
    return poems.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.excerpt || '').toLowerCase().includes(q) ||
        (p.poetry_type || '').toLowerCase().includes(q)
    );
  }, [poems, poemQuery]);

  const tabs = useMemo<Array<{ id: PoetTab; label: string }>>(() => {
    const list: Array<{ id: PoetTab; label: string }> = [{ id: 'overview', label: 'نظرة عامة' }];
    if (hasBio) list.push({ id: 'bio', label: 'السيرة والمسيرة الشعرية' });
    if (hasWorks) list.push({ id: 'works', label: 'الدواوين والمؤلفات' });
    list.push({ id: 'poems', label: `القصائد (${poems.length})` });
    if (mediaItems.length > 0) list.push({ id: 'media', label: `المعرض الإعلامي (${mediaItems.length})` });
    if (hasTimeline) list.push({ id: 'timeline', label: 'التسلسل الزمني' });
    return list;
  }, [hasBio, hasWorks, hasTimeline, poems.length, mediaItems.length]);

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
    { label: 'الاسم الأدبي', value: poet.literary_name || '' },
    { label: 'العصر', value: poet.era && poet.era !== 'غير محدد' ? poet.era : '' },
    { label: 'البلد', value: poet.country && poet.country !== 'غير محدد' ? poet.country : '' },
    { label: 'الميلاد', value: [poet.birth_info, poet.birth_place].filter(Boolean).join(' — ') },
    { label: 'الوفاة', value: [poet.death_info, poet.death_place].filter(Boolean).join(' — ') },
    { label: 'المدرسة الشعرية', value: poet.poetic_school && poet.poetic_school !== 'غير محدد' ? poet.poetic_school : '' },
    { label: 'التعليم', value: poet.education || '' },
    { label: 'الألقاب', value: (poet.aliases || []).slice(0, 5).join('، ') },
  ].filter((f) => Boolean(f.value.trim()));

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-soft-enter" dir="rtl">
      <div>
        <Link
          to="/poets"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-accent transition-colors"
        >
          <ArrowRight className="w-3.5 h-3.5" />
          <span>موسوعة الشعراء</span>
        </Link>
      </div>

      {/* Header */}
      <header className="border-b border-[var(--border-hairline)] pb-7 flex flex-col sm:flex-row items-start gap-6">
        <div className="shrink-0">
          {poet.avatar_url ? (
            <img
              src={poet.avatar_url}
              alt={poet.full_name}
              referrerPolicy="no-referrer"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover hairline bg-surface-subtle"
            />
          ) : (
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-surface-subtle hairline flex items-center justify-center font-display text-3xl text-ink">
              {poet.full_name.slice(0, 1)}
            </div>
          )}
        </div>
        <div className="space-y-2.5 min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-wider text-accent">موسوعة الشعراء</p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight">{poet.full_name}</h1>
            <VerificationBadge type={badgeType} size="lg" />
          </div>
          {(poet.english_name || poet.extra_info?.englishName) && (
            <p className="text-xs text-ink-muted font-mono" dir="ltr">
              {poet.english_name || poet.extra_info?.englishName}
            </p>
          )}
          {poet.short_bio && <p className="text-base text-ink-secondary leading-relaxed">{poet.short_bio}</p>}
          {poet.themes_covered && poet.themes_covered.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {poet.themes_covered.slice(0, 6).map((t) => (
                <span key={t} className="px-2 py-0.5 text-[11px] bg-surface-subtle hairline text-ink-secondary">
                  {t}
                </span>
              ))}
            </div>
          )}
          <div className="pt-2 flex flex-wrap items-center gap-2.5">
            <FollowProfileButton targetType="poet" targetId={poet.id} targetName={poet.full_name} />
            <CorrectionSuggestionModal
              targetType="poet"
              targetId={poet.id}
              targetTitle={poet.full_name}
              targetSlug={poet.slug}
              defaultField="السيرة الشخصية"
              compact
            />
          </div>
        </div>
      </header>

      {/* Tabs */}
      <nav className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]" aria-label="أقسام ملف الشاعر">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === t.id ? 'border-accent text-accent' : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {t.label}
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
          {poet.literary_biography && (
            <section className="space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">السيرة الأدبية</h2>
              <p className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">
                {poet.literary_biography.slice(0, 1200)}
              </p>
            </section>
          )}
        </div>
      )}

      {/* BIO & POETIC CAREER */}
      {activeTab === 'bio' && (
        <div className="space-y-7">
          {poet.literary_biography && (
            <section className="space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">السيرة الأدبية المفصّلة</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.literary_biography}</div>
            </section>
          )}
          {poet.early_life && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">النشأة والطفولة</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.early_life}</div>
            </section>
          )}
          {poet.poetic_beginnings && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">بداية التجربة الشعرية</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.poetic_beginnings}</div>
            </section>
          )}
          {poet.style_characteristics && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">الأسلوب والخصائص الشعرية</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.style_characteristics}</div>
            </section>
          )}
          {poet.development_stages && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">مراحل التطور الأدبي</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.development_stages}</div>
            </section>
          )}
          {poet.era_context && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">مكانته وعلاقته بالحركة الأدبية</h2>
              <div className="reading-prose text-ink-secondary whitespace-pre-line leading-loose">{poet.era_context}</div>
            </section>
          )}
          {poet.awards && poet.awards.length > 0 && (
            <section className="border-t border-[var(--border-hairline)] pt-6 space-y-2.5">
              <h2 className="font-display text-xl font-bold text-ink">الجوائز والتكريمات</h2>
              <ul className="space-y-1.5 text-sm text-ink-secondary list-disc pr-5">
                {poet.awards.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* DIWANS & WORKS */}
      {activeTab === 'works' && hasWorks && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink">الدواوين والأعمال الأدبية</h2>
          {publishedWorks.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {publishedWorks.map((w) => (
                <Link
                  key={w.id}
                  to={`/poets/work/${encodeURIComponent(w.id)}`}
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
              {poet.notable_works.map((work, i) => <li key={i}>{work}</li>)}
            </ul>
          )}
        </section>
      )}

      {/* POEMS */}
      {activeTab === 'poems' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
              <Feather className="w-5 h-5 text-accent" />
              <span>القصائد المنشورة</span>
            </h2>
            {poems.length > 2 && (
              <input
                type="search"
                value={poemQuery}
                onChange={(e) => setPoemQuery(e.target.value)}
                placeholder="ابحث داخل قصائد الشاعر..."
                className="min-h-[36px] px-3 bg-surface hairline text-xs text-ink outline-none focus:border-accent"
              />
            )}
          </div>
          {filteredPoems.length === 0 ? (
            <p className="text-xs text-ink-muted py-4">لا توجد قصائد منشورة مرتبطة بهذا الشاعر حتى الآن.</p>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
              {filteredPoems.map((poem) => (
                <Link
                  key={poem.id}
                  to={`/article/${encodeURIComponent(poem.slug)}`}
                  className="block p-5 hover:bg-surface-subtle transition-colors space-y-2"
                >
                  <h3 className="font-display text-lg font-bold text-ink">{poem.title}</h3>
                  {poem.excerpt && (
                    <p className="font-display text-sm text-ink-secondary leading-loose line-clamp-3">{poem.excerpt}</p>
                  )}
                  <p className="text-[11px] text-ink-muted">
                    {[poem.poetry_type || 'قصيدة', poem.published_at ? formatArabicDate(poem.published_at) : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TIMELINE */}
      {activeTab === 'timeline' && hasTimeline && (
        <section className="space-y-4">
          <h2 className="font-display text-xl font-bold text-ink flex items-center gap-2">
            <Calendar className="w-5 h-5 text-accent" />
            <span>التسلسل الزمني الأدبي</span>
          </h2>
          {poet.timeline && poet.timeline.length > 0 ? (
            <ol className="relative border-r border-[var(--border-hairline)] pr-6 space-y-5">
              {poet.timeline.map((item, idx) => (
                <li key={idx} className="space-y-0.5">
                  <span className="text-xs font-bold text-accent tabular-nums">{item.year}</span>
                  <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                  {item.description && <p className="text-xs text-ink-secondary">{item.description}</p>}
                </li>
              ))}
            </ol>
          ) : (
            <ul className="space-y-2 text-sm text-ink-secondary list-disc pr-5">
              {(poet.milestones || []).map((m, i) => <li key={i}>{m}</li>)}
            </ul>
          )}
        </section>
      )}

      {/* MEDIA GALLERY */}
      {activeTab === 'media' && mediaItems.length > 0 && (
        <ProfileMediaGallery
          items={mediaItems}
          ownerName={poet.full_name}
          title="المعرض الإعلامي"
        />
      )}

      {quotes.length > 0 && (
        <QuotesSection
          quotes={quotes}
          title={`اقتباسات وأبيات مختارة لـ ${poet.full_name}`}
          badgeType={badgeType}
        />
      )}
    </div>
  );
}
