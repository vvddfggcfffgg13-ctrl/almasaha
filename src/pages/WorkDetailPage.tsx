import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, BookOpen, Loader2 } from 'lucide-react';
import { fetchPublicWorkDetail, type PublicPublishedWork } from '../services/encyclopediaService';
import { getWorkTypeLabel, type WorkOwnerType } from '../lib/encyclopediaConfig';
import { applyPageSeo, buildArabicSeoKeywords, buildWorkSchema } from '../lib/seo';
import { EmptyState } from '../components/ui/EmptyState';

interface WorkDetailPageProps {
  ownerType: WorkOwnerType;
}

export function WorkDetailPage({ ownerType }: WorkDetailPageProps) {
  const { id } = useParams();
  const [work, setWork] = useState<(PublicPublishedWork & { owner_type: WorkOwnerType; owner_id: string }) | null>(null);
  const [owner, setOwner] = useState<{ id: string; slug: string; full_name: string; avatar_url: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isPoet = ownerType === 'poet';
  const backPath = isPoet ? '/poets' : '/figures';
  const backLabel = isPoet ? 'موسوعة الشعراء' : 'موسوعة الشخصيات';

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetchPublicWorkDetail(ownerType, id)
      .then((res) => {
        if (!active) return;
        if (!res.ok || !res.work) {
          setError(res.error || 'ملف العمل غير متاح.');
          return;
        }
        setWork(res.work);
        setOwner(res.owner || null);
        applyPageSeo({
          title: `${res.work.title} — ${backLabel} | المساحة`,
          description: res.work.short_description || `بطاقة عمل ضمن ${backLabel} في مجلة المساحة.`,
          path: isPoet ? `/poets/work/${res.work.id}` : `/figures/work/${res.work.id}`,
          type: 'article',
          keywords: buildArabicSeoKeywords([
            res.work.title,
            res.owner?.full_name,
            backLabel,
            res.work.work_type,
          ]),
          jsonLd: buildWorkSchema(res.work, res.owner || null, ownerType),
        });
      })
      .catch(() => {
        if (active) setError('تعذّر تحميل تفاصيل العمل.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ownerType, id, backLabel, isPoet]);

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-20 flex flex-col items-center gap-3 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-accent" />
        <span className="text-xs">جارٍ تحميل ملف العمل...</span>
      </div>
    );
  }

  if (error || !work) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <EmptyState
          title="ملف العمل غير متاح"
          description={error || 'لم يتم العثور على هذا العمل أو لم يُنشر بعد.'}
          actionLabel={`العودة إلى ${backLabel}`}
          actionTo={backPath}
        />
      </div>
    );
  }

  const ownerProfilePath = owner
    ? isPoet
      ? `/poet/${encodeURIComponent(owner.slug)}`
      : `/figure/${encodeURIComponent(owner.slug)}`
    : backPath;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 animate-soft-enter" dir="rtl">
      <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-ink-muted">
        <Link to={backPath} className="inline-flex items-center gap-1.5 hover:text-accent transition-colors">
          <ArrowRight className="w-3.5 h-3.5" />
          <span>{backLabel}</span>
        </Link>
        {owner && (
          <>
            <span>/</span>
            <Link to={ownerProfilePath} className="hover:text-accent transition-colors">
              {owner.full_name}
            </Link>
          </>
        )}
      </div>

      <header className="border-b border-[var(--border-hairline)] pb-6 space-y-3">
        <p className="text-[11px] font-semibold tracking-wider text-accent inline-flex items-center gap-1.5">
          <BookOpen className="w-3.5 h-3.5" />
          <span>{getWorkTypeLabel(work.work_type)}</span>
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-ink leading-tight">{work.title}</h1>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 pt-3 text-sm">
          {work.year_info && (
            <div className="border-b border-[var(--border-hairline)] pb-2 flex justify-between gap-4">
              <dt className="text-ink-muted">سنة الصدور</dt>
              <dd className="text-ink tabular-nums">{work.year_info}</dd>
            </div>
          )}
          <div className="border-b border-[var(--border-hairline)] pb-2 flex justify-between gap-4">
            <dt className="text-ink-muted">اللغة</dt>
            <dd className="text-ink">{work.language === 'ar' ? 'العربية' : work.language === 'en' ? 'الإنجليزية' : work.language}</dd>
          </div>
          {owner && (
            <div className="border-b border-[var(--border-hairline)] pb-2 flex justify-between gap-4 sm:col-span-2">
              <dt className="text-ink-muted">{isPoet ? 'الشاعر' : 'صاحب العمل'}</dt>
              <dd>
                <Link to={ownerProfilePath} className="text-accent font-semibold hover:underline">
                  {owner.full_name}
                </Link>
              </dd>
            </div>
          )}
        </dl>
      </header>

      {work.short_description && (
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold text-ink">نبذة عن العمل</h2>
          <p className="reading-prose text-ink-secondary leading-loose whitespace-pre-line">{work.short_description}</p>
        </section>
      )}
    </div>
  );
}
