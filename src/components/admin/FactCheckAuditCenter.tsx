import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  Feather,
  FileText,
  KeyRound,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  AdminButton,
  AdminNotice,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';
import { fetchStaffPoets } from '../../services/poetsService';
import { fetchOwnerWorks, fetchStaffFigures } from '../../services/encyclopediaService';
import {
  POETRY_CLASSIFICATION_META,
  VERIFICATION_LEVEL_META,
  auditArticleRecord,
  auditFigureRecord,
  auditPoemRecord,
  auditPoetRecord,
  auditWorkRecord,
  buildAuditSummary,
  buildPoetryAuditReport,
  classifyPoetryOrWorkRecord,
  type AuditEntityDomain,
  type AuditRecordResult,
  type ClassifiedPoetryRecord,
  type PoetryRecordClassification,
  type VerificationLevel,
} from '../../lib/factCheckAudit';
import type { Article } from '../../types/database';
import type { PoetRecord } from '../../lib/poetsConfig';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { EncyclopediaWorkRecord } from '../../lib/encyclopediaConfig';

type DomainFilter = 'all' | AuditEntityDomain;

const DOMAIN_LABELS: Record<AuditEntityDomain, string> = {
  poet: 'شاعر',
  figure: 'شخصية',
  poem: 'قصيدة',
  work: 'عمل/مؤلف',
  article: 'مقال',
};

const LEVEL_ORDER: VerificationLevel[] = [
  'conflicting',
  'needs_human_review',
  'unverified',
  'no_source',
  'needs_completion',
  'partially_verified',
  'verified',
];

interface FactCheckAuditCenterProps {
  articles: Article[];
  onNavigateTab?: (tab: 'poets' | 'figures' | 'poems' | 'articles' | 'works' | 'reviews') => void;
}

export function FactCheckAuditCenter({ articles, onNavigateTab }: FactCheckAuditCenterProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [works, setWorks] = useState<EncyclopediaWorkRecord[]>([]);

  const [domainFilter, setDomainFilter] = useState<DomainFilter>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | VerificationLevel>('all');
  const [classificationFilter, setClassificationFilter] = useState<'all' | PoetryRecordClassification>('all');
  const [criticalOnly, setCriticalOnly] = useState(false);
  const [search, setSearch] = useState('');

  const runAuditLoad = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [poetsRes, figuresRes, pWorksRes, fWorksRes] = await Promise.all([
        fetchStaffPoets().catch(() => ({ poets: [] as PoetRecord[], migrationRequired: true })),
        fetchStaffFigures().catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
        fetchOwnerWorks('poet').catch(() => ({ ok: false, works: [] as EncyclopediaWorkRecord[] })),
        fetchOwnerWorks('figure').catch(() => ({ ok: false, works: [] as EncyclopediaWorkRecord[] })),
      ]);
      setPoets(poetsRes.migrationRequired ? [] : poetsRes.poets || []);
      setFigures(figuresRes.ok ? figuresRes.figures || [] : []);
      setWorks([
        ...(pWorksRes.ok ? pWorksRes.works || [] : []),
        ...(fWorksRes.ok ? fWorksRes.works || [] : []),
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تشغيل الفحص الشامل على الخادم الحالي.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runAuditLoad();
  }, [runAuditLoad]);

  const allResults = useMemo<AuditRecordResult[]>(() => {
    const poems = articles.filter((a) => a.kind === 'poem');
    const editorialArticles = articles.filter((a) => a.kind !== 'poem');

    const out: AuditRecordResult[] = [
      ...poets.map((p) => auditPoetRecord(p, poets, works, poems)),
      ...figures.map((f) => auditFigureRecord(f, figures, works)),
      ...poems.map((pm) => auditPoemRecord(pm, poets, poems)),
      ...works.map((w) => auditWorkRecord(w, works, poets, figures)),
      ...editorialArticles.map((art) => auditArticleRecord(art, articles)),
    ];

    return out.sort((a, b) => {
      const pa = VERIFICATION_LEVEL_META[a.level].priority;
      const pb = VERIFICATION_LEVEL_META[b.level].priority;
      if (pa !== pb) return pa - pb;
      return b.issues.length - a.issues.length;
    });
  }, [articles, poets, figures, works]);

  const summary = useMemo(() => buildAuditSummary(allResults), [allResults]);

  const poetryClassified = useMemo<ClassifiedPoetryRecord[]>(() => {
    const poemById = new Map(articles.filter((a) => a.kind === 'poem').map((a) => [a.id, a]));
    const workById = new Map(works.map((w) => [w.id, w]));
    return allResults
      .filter((r) => r.domain === 'poem' || r.domain === 'work')
      .map((r) =>
        classifyPoetryOrWorkRecord(
          r,
          r.domain === 'poem' ? poemById.get(r.id)?.body_text || '' : '',
          r.domain === 'work' ? workById.get(r.id)?.work_type : undefined
        )
      );
  }, [allResults, articles, works]);

  const classificationCounts = useMemo(
    () => buildPoetryAuditReport(poetryClassified),
    [poetryClassified]
  );

  const classificationById = useMemo(
    () => new Map(poetryClassified.map((c) => [`${c.domain}-${c.id}`, c])),
    [poetryClassified]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allResults.filter((item) => {
      if (domainFilter !== 'all' && item.domain !== domainFilter) return false;
      if (levelFilter !== 'all' && item.level !== levelFilter) return false;
      if (classificationFilter !== 'all') {
        const cls = classificationById.get(`${item.domain}-${item.id}`);
        if (!cls || cls.classification !== classificationFilter) return false;
      }
      if (criticalOnly && !item.issues.some((i) => i.severity === 'critical')) return false;
      if (q) {
        const hay = [item.title, item.subtitle, ...item.issues.map((i) => i.message)].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allResults, domainFilter, levelFilter, classificationFilter, classificationById, criticalOnly, search]);

  const handleExportReport = () => {
    const nowIso = new Date().toISOString();
    const payload = {
      schema: 'almasaha.fact_check_audit.v2',
      generatedAt: nowIso,
      summary,
      poetryClassificationSummary: classificationCounts,
      poetryClassifications: poetryClassified,
      records: allResults,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `almasaha-audit-report-${nowIso.slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink">مركز تدقيق الحقائق والموثوقية</h3>
          <p className="text-xs text-ink-muted leading-relaxed">
            فحص حي غير مدمّر للشعراء والشخصيات والقصائد والأعمال والمقالات: كشف التواريخ الشاذة أو المقلوبة، النصوص المقتطعة أو الدخيلة، أخطاء التصنيف (مثل تصنيف مغنٍ أو ملحن كشاعر)، وضعف المصادر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AdminButton
            variant="secondary"
            size="sm"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => void runAuditLoad()}
            disabled={loading}
          >
            إعادة الفحص
          </AdminButton>
          <AdminButton
            variant="soft"
            size="sm"
            icon={<Download className="w-3.5 h-3.5" />}
            onClick={handleExportReport}
            disabled={allResults.length === 0}
          >
            تصدير تقرير التدقيق
          </AdminButton>
        </div>
      </div>

      {error && <AdminNotice tone="warning" title="تنبيه عند الاتصال" description={error} />}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <AdminStatCard
          label="إجمالي المفحوص"
          value={summary.total}
          loading={loading}
          icon={<ShieldCheck className="w-4 h-4" />}
        />
        <AdminStatCard
          label="موثّق"
          value={summary.byLevel.verified}
          loading={loading}
          tone="success"
          icon={<CheckCircle2 className="w-4 h-4" />}
          onClick={() => setLevelFilter(levelFilter === 'verified' ? 'all' : 'verified')}
        />
        <AdminStatCard
          label="متعارض / مراجعة بشرية"
          value={summary.byLevel.conflicting + summary.byLevel.needs_human_review}
          loading={loading}
          tone="danger"
          icon={<ShieldAlert className="w-4 h-4" />}
          onClick={() => setCriticalOnly((v) => !v)}
        />
        <AdminStatCard
          label="أخطاء وتعارضات التواريخ"
          value={summary.byCategory.dates}
          loading={loading}
          tone={summary.byCategory.dates > 0 ? 'danger' : 'default'}
          icon={<CalendarClock className="w-4 h-4" />}
        />
        <AdminStatCard
          label="تنبيهات التصنيف والنسبة"
          value={summary.byCategory.classification + summary.byCategory.attribution}
          loading={loading}
          tone={summary.byCategory.classification + summary.byCategory.attribution > 0 ? 'warning' : 'default'}
          icon={<Users className="w-4 h-4" />}
        />
        <AdminStatCard
          label="نصوص دخيلة / بلا مصدر"
          value={summary.byCategory.contamination + summary.byLevel.no_source}
          loading={loading}
          tone={summary.byCategory.contamination > 0 ? 'danger' : 'warning'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
      </div>

      {/* Verification Status Breakdown Strip */}
      <AdminSurface padding="sm" className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setLevelFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors ${
            levelFilter === 'all'
              ? 'bg-accent text-white'
              : 'bg-[var(--admin-subtle-bg)] text-ink-secondary hover:text-ink'
          }`}
        >
          الكل ({summary.total})
        </button>
        {LEVEL_ORDER.map((lvl) => {
          const meta = VERIFICATION_LEVEL_META[lvl];
          const active = levelFilter === lvl;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(active ? 'all' : lvl)}
              className={`px-3 py-1.5 rounded-lg text-[11.5px] font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-accent text-white'
                  : 'bg-[var(--admin-subtle-bg)] text-ink-secondary hover:text-ink'
              }`}
            >
              {meta.label} ({summary.byLevel[lvl]})
            </button>
          );
        })}
      </AdminSurface>

      {/* Non-destructive 9-bucket Poetry & Diwan Classification Audit */}
      <AdminSurface padding="sm" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-xs font-bold text-ink">
            تصنيف القصائد والدواوين والسجلات (تدقيق آلي غير مدمّر — لا يحذف ولا يعدّل أي سجل تلقائياً)
          </p>
          {classificationFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setClassificationFilter('all')}
              className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
            >
              إلغاء فلتر التصنيف
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(POETRY_CLASSIFICATION_META) as PoetryRecordClassification[]).map((key) => {
            const meta = POETRY_CLASSIFICATION_META[key];
            const active = classificationFilter === key;
            const count = classificationCounts[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => setClassificationFilter(active ? 'all' : key)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer tabular-nums ${
                  active
                    ? 'bg-accent text-white'
                    : 'bg-[var(--admin-subtle-bg)] text-ink-secondary hover:text-ink'
                }`}
              >
                {meta.label} ({count})
              </button>
            );
          })}
        </div>
      </AdminSurface>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <AdminSegmentedControl<DomainFilter>
          size="sm"
          ariaLabel="تصفية حسب القسم"
          value={domainFilter}
          onChange={setDomainFilter}
          options={[
            { id: 'all', label: 'الكل', count: allResults.length },
            { id: 'poet', label: 'الشعراء', count: poets.length, icon: <Feather className="w-3 h-3" /> },
            { id: 'figure', label: 'الشخصيات', count: figures.length, icon: <Users className="w-3 h-3" /> },
            { id: 'poem', label: 'القصائد', count: articles.filter((a) => a.kind === 'poem').length, icon: <BookOpen className="w-3 h-3" /> },
            { id: 'work', label: 'الأعمال', count: works.length },
            { id: 'article', label: 'المقالات', count: articles.filter((a) => a.kind !== 'poem').length, icon: <FileText className="w-3 h-3" /> },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-initial sm:w-64">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم أو سبب التنبيه..."
              className="w-full h-9 pr-9 pl-3 rounded-xl border border-[var(--admin-glass-border)] bg-[var(--admin-input-bg)] text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/35"
            />
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={criticalOnly}
              onChange={(e) => setCriticalOnly(e.target.checked)}
              className="rounded accent-rose-600 w-3.5 h-3.5"
            />
            <span>الحرجة فقط</span>
          </label>
        </div>
      </div>

      {/* Results List */}
      <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-bold text-ink">
              {allResults.length === 0 ? 'لا توجد سجلات محمّلة للفحص حالياً' : 'لا توجد سجلات مطابقة للفلاتر'}
            </p>
            <p className="text-xs text-ink-muted">
              {allResults.length === 0
                ? 'عند اتصال لوحة الإدارة بقاعدة البيانات ستظهر هنا جميع نتائج التدقيق الآلي مباشرة.'
                : 'جرّب تغيير القسم أو حالة التحقق لعرض بقية السجلات.'}
            </p>
          </div>
        ) : (
          filtered.slice(0, 100).map((item) => {
            const meta = VERIFICATION_LEVEL_META[item.level];
            const targetTab =
              item.domain === 'poet'
                ? 'poets'
                : item.domain === 'figure'
                ? 'figures'
                : item.domain === 'poem'
                ? 'poems'
                : item.domain === 'work'
                ? 'works'
                : 'articles';
            return (
              <div key={`${item.domain}-${item.id}`} className="px-4 py-3.5 space-y-2 hover:bg-[var(--admin-glass-hover)] transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-ink-muted">
                        {DOMAIN_LABELS[item.domain]}
                      </span>
                      <span className="text-sm font-bold text-ink truncate">{item.title}</span>
                      <AdminStatusLabel label={meta.label} tone={meta.tone} />
                    </div>
                    <p className="text-[11.5px] text-ink-muted">
                      {item.subtitle} · الحالة: {item.status} · الثقة: {item.confidenceLabel}
                    </p>
                  </div>
                  {onNavigateTab && (
                    <AdminButton
                      variant="ghost"
                      size="xs"
                      icon={<ExternalLink className="w-3 h-3" />}
                      onClick={() => onNavigateTab(targetTab)}
                    >
                      فتح القسم
                    </AdminButton>
                  )}
                </div>

                {item.issues.length > 0 && (
                  <ul className="space-y-1 pr-3 border-r-2 border-[var(--admin-glass-border)]">
                    {item.issues.map((issue, idx) => (
                      <li
                        key={`${issue.code}-${idx}`}
                        className={`text-[11.5px] leading-relaxed ${
                          issue.severity === 'critical'
                            ? 'text-rose-700 dark:text-rose-300 font-semibold'
                            : issue.severity === 'warning'
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-ink-muted'
                        }`}
                      >
                        {issue.message}
                      </li>
                    ))}
                  </ul>
                )}

                {item.sources.length > 0 && (
                  <p className="text-[11px] text-ink-muted truncate" title={item.sources.join(' | ')}>
                    مصادر داخلية (للإدارة فقط): {item.sources.slice(0, 2).join(' · ')}
                    {item.sources.length > 2 ? ` (+${item.sources.length - 2})` : ''}
                  </p>
                )}
              </div>
            );
          })
        )}
      </AdminSurface>
      {filtered.length > 100 && (
        <p className="text-[11px] text-ink-muted text-center">
          يُعرض أول 100 نتيجة من أصل {filtered.length}. استخدم التصدير للاطلاع على التقرير الكامل.
        </p>
      )}

      {/* Honest Sources & API Keys Card */}
      <AdminSurface padding="md" className="space-y-3">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-accent shrink-0" />
          <h4 className="text-xs font-bold text-ink">حالة المصادر الموثوقة والمفاتيح الخارجية المطلوبة</h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11.5px] text-ink-secondary leading-relaxed">
          <div className="rounded-xl bg-[var(--admin-subtle-bg)] p-3 space-y-1">
            <p className="font-bold text-ink">مصادر مفتوحة تعمل دون مفاتيح API:</p>
            <p>
              Wikidata، ويكيبيديا العربية والإنجليزية (CC BY-SA 4.0)، ويكي مصدر العربي والإنجليزي، PoetryDB، Open Library، Internet Archive، Gutendex، Library of Congress، Gallica (BnF).
            </p>
          </div>
          <div className="rounded-xl bg-amber-500/8 border border-amber-500/20 p-3 space-y-1">
            <p className="font-bold text-amber-900 dark:text-amber-200">حالة موقع الديوان (aldiwan.net):</p>
            <p>
              لا يوفّر الموقع واجهة API رسمية عامة، ويفرض حماية Cloudflare (HTTP 403). تلتزم ALMASAHA بعدم تجاوز الحماية الآلية أو اختلاق مفاتيح غير رسمية.
            </p>
          </div>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          مفاتيح اختيارية لتوسيع البحث العالمي (تُضاف في Cloudflare Secrets على الخادم فقط ولا تُعرض في الواجهة):{' '}
          <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">EUROPEANA_API_KEY</code>،{' '}
          <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">SMITHSONIAN_API_KEY</code>،{' '}
          <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">DPLA_API_KEY</code>،{' '}
          <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">GOOGLE_BOOKS_API_KEY</code>،{' '}
          <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">WORLDCAT_API_KEY</code>.
        </p>
      </AdminSurface>
    </div>
  );
}
