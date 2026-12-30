import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Feather,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  UserRound,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { computeFigureCompleteness, computePoetCompleteness } from '../../lib/profileCompleteness';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { PoetRecord } from '../../lib/poetsConfig';
import { enrichFigureApi, enrichPoetApi, fetchStaffFigures } from '../../services/encyclopediaService';
import { fetchStaffPoets } from '../../services/poetsService';
import {
  AdminAvatar,
  AdminButton,
  AdminCompletenessBar,
  AdminNotice,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
  articleStatusTone,
} from './ui/AdminUI';

type TargetDomain = 'poets' | 'figures';
type RunItemState = 'pending' | 'running' | 'completed' | 'failed';
type EnrichModeOption = 'missing_only' | 'works' | 'poems' | 'full';

interface NormalizedItem {
  id: string;
  name: string;
  subtitle: string;
  avatarUrl?: string | null;
  status: string;
  score: number;
  missingFields: string[];
  domain: TargetDomain;
}

const STORAGE_KEY = 'almasaha_batch_enrichment_v1';

interface PersistedBatchState {
  domain: TargetDomain;
  mode: EnrichModeOption;
  selectedIds: string[];
  statuses: Record<string, RunItemState>;
  errors: Record<string, string>;
}

/**
 * Unified Batch Missing-Info Enrichment Panel.
 * Client-side orchestration over EXISTING `enrichPoetApi` and `enrichFigureApi` endpoints.
 * Zero DB schema changes. NEVER auto-publishes any record.
 */
export function BatchEnrichmentPanel({ defaultDomain = 'poets' }: { defaultDomain?: TargetDomain }) {
  const { toast } = useToast();
  const [domain, setDomain] = useState<TargetDomain>(defaultDomain);
  const [mode, setMode] = useState<EnrichModeOption>('missing_only');
  const [search, setSearch] = useState('');
  const [onlyIncomplete, setOnlyIncomplete] = useState(true);

  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [itemStates, setItemStates] = useState<Record<string, RunItemState>>({});
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [currentName, setCurrentName] = useState<string | null>(null);
  const [savedProgressFound, setSavedProgressFound] = useState(false);

  const pauseRef = useRef(false);
  const stopRef = useRef(false);

  const loadRecords = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [poetsRes, figuresRes] = await Promise.allSettled([
        fetchStaffPoets(),
        fetchStaffFigures(),
      ]);
      if (poetsRes.status === 'fulfilled' && !poetsRes.value.migrationRequired) {
        setPoets(poetsRes.value.poets || []);
      }
      if (figuresRes.status === 'fulfilled' && figuresRes.value.ok) {
        setFigures(figuresRes.value.figures || []);
      }
      if (
        (poetsRes.status === 'rejected' || poetsRes.value.migrationRequired) &&
        (figuresRes.status === 'rejected' || !figuresRes.value.ok)
      ) {
        setLoadError('تعذّر تحميل سجلات الشعراء والشخصيات حالياً.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedBatchState;
        const hasPending = Object.values(parsed.statuses || {}).some((s) => s === 'pending' || s === 'failed');
        if (parsed.selectedIds?.length && hasPending) {
          setSavedProgressFound(true);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const persistProgress = (
    nextDomain: TargetDomain,
    nextMode: EnrichModeOption,
    ids: string[],
    statuses: Record<string, RunItemState>,
    errors: Record<string, string>
  ) => {
    try {
      const payload: PersistedBatchState = {
        domain: nextDomain,
        mode: nextMode,
        selectedIds: ids,
        statuses,
        errors,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
  };

  const restoreSavedProgress = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as PersistedBatchState;
      setDomain(parsed.domain);
      setMode(parsed.mode);
      setSelectedIds(new Set(parsed.selectedIds || []));
      setItemStates(parsed.statuses || {});
      setItemErrors(parsed.errors || {});
      setSavedProgressFound(false);
      toast('تمت استعادة الجلسة السابقة. يمكنك المتابعة أو إعادة محاولة العناصر الفاشلة.', 'info');
    } catch {
      setSavedProgressFound(false);
    }
  };

  const allItems = useMemo<NormalizedItem[]>(() => {
    if (domain === 'poets') {
      return poets.map((p) => {
        const comp = computePoetCompleteness(
          p as unknown as Record<string, unknown>,
          (p.notable_works || []).length,
          p.published_poems_count || 0
        );
        const score = typeof p.completeness_score === 'number' && p.completeness_score > 0 ? p.completeness_score : comp.score;
        const missing = Array.isArray(p.missing_fields) && p.missing_fields.length > 0 ? p.missing_fields : comp.missingFields;
        return {
          id: p.id,
          name: p.full_name,
          subtitle: [p.era, p.country, p.poetic_school].filter(Boolean).join(' · ') || 'شاعر',
          avatarUrl: p.avatar_url,
          status: p.status,
          score,
          missingFields: missing,
          domain: 'poets' as const,
        };
      });
    }
    return figures.map((f) => {
      const comp = computeFigureCompleteness(
        f as unknown as Record<string, unknown>,
        (f.works || []).length
      );
      const score = typeof f.completeness_score === 'number' && f.completeness_score > 0 ? f.completeness_score : comp.score;
      const missing = Array.isArray(f.missing_fields) && f.missing_fields.length > 0 ? f.missing_fields : comp.missingFields;
      return {
        id: f.id,
        name: f.full_name,
        subtitle: [f.primary_role, f.nationality].filter(Boolean).join(' · ') || 'شخصية',
        avatarUrl: f.avatar_url,
        status: f.status,
        score,
        missingFields: missing,
        domain: 'figures' as const,
      };
    });
  }, [domain, poets, figures]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems
      .filter((item) => {
        if (onlyIncomplete && item.score >= 75 && item.missingFields.length === 0) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q) ||
          item.missingFields.some((m) => m.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => a.score - b.score);
  }, [allItems, search, onlyIncomplete]);

  const summary = useMemo(() => {
    const ids = Array.from(selectedIds);
    let completed = 0;
    let failed = 0;
    let pending = 0;
    for (const id of ids) {
      const s = itemStates[id];
      if (s === 'completed') completed++;
      else if (s === 'failed') failed++;
      else pending++;
    }
    return { total: ids.length, completed, failed, pending };
  }, [selectedIds, itemStates]);

  const handleSwitchDomain = (next: TargetDomain) => {
    if (running) return;
    setDomain(next);
    setSelectedIds(new Set());
    setItemStates({});
    setItemErrors({});
    if (next === 'figures' && mode === 'poems') {
      setMode('missing_only');
    }
  };

  const toggleAllVisible = () => {
    if (running) return;
    const allSelected = visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleItems.map((i) => i.id)));
    }
  };

  const toggleOne = (id: string) => {
    if (running) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const runQueue = async (targetIds: string[]) => {
    if (targetIds.length === 0) return;
    pauseRef.current = false;
    stopRef.current = false;
    setRunning(true);
    setPaused(false);

    const nextStates: Record<string, RunItemState> = { ...itemStates };
    const nextErrors: Record<string, string> = { ...itemErrors };
    for (const id of targetIds) {
      if (nextStates[id] !== 'completed') {
        nextStates[id] = 'pending';
        delete nextErrors[id];
      }
    }
    setItemStates({ ...nextStates });
    setItemErrors({ ...nextErrors });

    const allSel = Array.from(selectedIds);
    const byId = new Map(allItems.map((i) => [i.id, i]));
    let okCount = 0;
    let failCount = 0;

    for (const id of targetIds) {
      if (stopRef.current) break;
      while (pauseRef.current && !stopRef.current) {
        await new Promise((r) => setTimeout(r, 250));
      }
      if (stopRef.current) break;

      const item = byId.get(id);
      setCurrentName(item?.name || id);
      nextStates[id] = 'running';
      setItemStates({ ...nextStates });

      try {
        if (domain === 'poets') {
          const res = await enrichPoetApi(id, mode, mode !== 'poems', mode !== 'works');
          if (!res.ok) throw new Error(res.error || 'تعذّر استكمال بيانات الشاعر.');
        } else {
          const figMode = mode === 'poems' ? 'missing_only' : mode;
          const res = await enrichFigureApi(id, figMode, figMode === 'full' || figMode === 'missing_only' || figMode === 'works');
          if (!res.ok) throw new Error(res.error || 'تعذّر استكمال بيانات الشخصية.');
        }
        nextStates[id] = 'completed';
        delete nextErrors[id];
        okCount++;
      } catch (err) {
        nextStates[id] = 'failed';
        nextErrors[id] = err instanceof Error ? err.message : 'فشلت العملية.';
        failCount++;
      }

      setItemStates({ ...nextStates });
      setItemErrors({ ...nextErrors });
      persistProgress(domain, mode, allSel, nextStates, nextErrors);
    }

    setCurrentName(null);
    setRunning(false);
    setPaused(false);
    await loadRecords();
    if (stopRef.current) {
      toast('تم إيقاف عملية الاستكمال الجماعي. يمكنك الاستئناف في أي وقت.', 'info');
    } else {
      toast(
        `اكتملت الدفعة: ${okCount} مكتمل${failCount > 0 ? ` · ${failCount} تعذّر` : ''}. لم يُنشر أي عنصر تلقائياً.`,
        failCount > 0 ? 'info' : 'success'
      );
    }
  };

  const progressPct = summary.total > 0 ? Math.round(((summary.completed + summary.failed) / summary.total) * 100) : 0;
  const failedIds = Array.from(selectedIds).filter((id) => itemStates[id] === 'failed');
  const pendingIds = Array.from(selectedIds).filter(
    (id) => itemStates[id] !== 'completed' && itemStates[id] !== 'running'
  );

  return (
    <div className="space-y-4">
      <AdminNotice
        tone="info"
        title="استكمال النواقص دفعة واحدة — دون نشر تلقائي"
        description="تستدعي هذه الواجهة آلية الاستكمال الحالية على العناصر التي تحددها فقط، دون تعديل البيانات المعتمدة ودون نشر أي عنصر تلقائياً."
      />

      {savedProgressFound && !running && (
        <AdminNotice
          tone="warning"
          title="توجد جلسة استكمال غير مكتملة"
          description="تم العثور على عناصر متبقية أو فاشلة من تشغيل سابق."
          action={
            <div className="flex items-center gap-2">
              <AdminButton size="sm" variant="warning" onClick={restoreSavedProgress}>
                استعادة الجلسة
              </AdminButton>
              <AdminButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  try {
                    localStorage.removeItem(STORAGE_KEY);
                  } catch {
                    // ignore
                  }
                  setSavedProgressFound(false);
                }}
              >
                تجاهل
              </AdminButton>
            </div>
          }
        />
      )}

      {/* Controls & Progress */}
      <AdminSurface padding="md" className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <AdminSegmentedControl
              ariaLabel="نوع العناصر"
              value={domain}
              onChange={handleSwitchDomain}
              options={[
                { id: 'poets', label: 'الشعراء', count: poets.length, icon: <Feather className="w-3.5 h-3.5" /> },
                { id: 'figures', label: 'الشخصيات', count: figures.length, icon: <UserRound className="w-3.5 h-3.5" /> },
              ]}
            />
            <select
              value={mode}
              disabled={running}
              onChange={(e) => setMode(e.target.value as EnrichModeOption)}
              className="admin-select min-h-[38px] px-3 text-xs font-medium"
            >
              <option value="missing_only">استكمال النواقص فقط (آمن)</option>
              <option value="works">{domain === 'poets' ? 'الدواوين والأعمال' : 'الأعمال والمؤلفات'}</option>
              {domain === 'poets' && <option value="poems">استيراد وربط القصائد</option>}
              <option value="full">استكمال شامل</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!running ? (
              <>
                <AdminButton
                  variant="primary"
                  size="md"
                  disabled={pendingIds.length === 0}
                  icon={<Play className="w-3.5 h-3.5" />}
                  onClick={() => void runQueue(pendingIds)}
                >
                  {summary.completed > 0 && pendingIds.length > 0
                    ? `استئناف (${pendingIds.length})`
                    : `تشغيل على المحدد (${pendingIds.length})`}
                </AdminButton>
                {failedIds.length > 0 && (
                  <AdminButton
                    variant="warning"
                    size="md"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => void runQueue(failedIds)}
                  >
                    إعادة الفاشل ({failedIds.length})
                  </AdminButton>
                )}
              </>
            ) : (
              <>
                <AdminButton
                  variant="secondary"
                  size="md"
                  icon={paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                  onClick={() => {
                    pauseRef.current = !pauseRef.current;
                    setPaused(pauseRef.current);
                  }}
                >
                  {paused ? 'استئناف' : 'إيقاف مؤقت'}
                </AdminButton>
                <AdminButton
                  variant="danger"
                  size="md"
                  icon={<Square className="w-3.5 h-3.5" />}
                  onClick={() => {
                    stopRef.current = true;
                  }}
                >
                  إيقاف
                </AdminButton>
              </>
            )}
            <AdminButton
              variant="secondary"
              size="md"
              disabled={running}
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void loadRecords()}
            >
              تحديث
            </AdminButton>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <AdminStatCard label="المحدّد" value={summary.total} tone="accent" />
          <AdminStatCard label="مكتمل" value={summary.completed} tone="success" />
          <AdminStatCard label="فشل" value={summary.failed} tone={summary.failed > 0 ? 'danger' : 'default'} />
          <AdminStatCard label="متبقٍ" value={summary.pending} tone={summary.pending > 0 ? 'warning' : 'default'} />
        </div>

        {(running || summary.completed > 0 || summary.failed > 0) && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <span>
                {running
                  ? paused
                    ? 'العملية متوقفة مؤقتاً...'
                    : `جارٍ استكمال: ${currentName || '...'}`
                  : 'تقدّم الدفعة الحالية'}
              </span>
              <span className="font-bold tabular-nums text-ink">{progressPct}%</span>
            </div>
            <div className="h-2 rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Filter row */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t admin-glass-divider">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`ابحث في ${domain === 'poets' ? 'الشعراء' : 'الشخصيات'} أو النواقص...`}
              className="admin-input w-full min-h-[38px] pr-9 pl-3 text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer select-none px-1">
            <input
              type="checkbox"
              checked={onlyIncomplete}
              onChange={(e) => setOnlyIncomplete(e.target.checked)}
              className="accent-[var(--brand-accent)]"
            />
            <span>إظهار الملفات الناقصة فقط</span>
          </label>
          <AdminButton
            variant="secondary"
            size="sm"
            disabled={running || visibleItems.length === 0}
            onClick={toggleAllVisible}
          >
            {visibleItems.length > 0 && visibleItems.every((i) => selectedIds.has(i.id))
              ? 'إلغاء تحديد الظاهر'
              : `تحديد كل الظاهر (${visibleItems.length})`}
          </AdminButton>
        </div>
      </AdminSurface>

      {/* Item List */}
      {loadError ? (
        <AdminNotice tone="error" description={loadError} />
      ) : loading ? (
        <AdminSurface padding="lg" className="text-center text-xs text-ink-muted">
          جارٍ تحميل السجلات وفحص نسبة الاكتمال...
        </AdminSurface>
      ) : visibleItems.length === 0 ? (
        <AdminSurface padding="lg" className="text-center space-y-1">
          <p className="text-sm font-bold text-ink">لا توجد عناصر مطابقة</p>
          <p className="text-xs text-ink-muted">
            جميع الملفات المعروضة مكتملة أو لا تطابق عبارة البحث.
          </p>
        </AdminSurface>
      ) : (
        <AdminSurface padding="none" className="overflow-hidden divide-y admin-glass-divider">
          {visibleItems.map((item) => {
            const checked = selectedIds.has(item.id);
            const runState = itemStates[item.id];
            const errMsg = itemErrors[item.id];
            return (
              <div
                key={item.id}
                onClick={() => toggleOne(item.id)}
                className={`p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                  checked ? 'bg-[var(--brand-accent-soft)]/50' : 'hover:bg-[var(--admin-glass-hover)]/60'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={running}
                    onChange={() => {}}
                    className="w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                    aria-label={`تحديد ${item.name}`}
                  />
                  <AdminAvatar src={item.avatarUrl} name={item.name} size="md" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span className="text-sm font-bold text-ink truncate">{item.name}</span>
                      <AdminStatusLabel
                        label={
                          item.status === 'published'
                            ? 'منشور'
                            : item.status === 'in_review'
                            ? 'قيد المراجعة'
                            : item.status === 'archived'
                            ? 'مؤرشف'
                            : 'مسودة'
                        }
                        tone={articleStatusTone(item.status)}
                      />
                    </div>
                    <p className="text-[11px] text-ink-muted truncate">{item.subtitle}</p>
                    <AdminCompletenessBar score={item.score} missingFields={item.missingFields} />
                    {errMsg && (
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        سبب التعذّر: {errMsg}
                      </p>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex items-center gap-2 self-end sm:self-center">
                  {runState === 'running' && (
                    <span className="text-xs font-semibold text-accent inline-flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      جارٍ الاستكمال
                    </span>
                  )}
                  {runState === 'completed' && (
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" />
                      مكتمل
                    </span>
                  )}
                  {runState === 'failed' && (
                    <span className="text-xs font-semibold text-rose-700 dark:text-rose-300 inline-flex items-center gap-1">
                      <XCircle className="w-4 h-4" />
                      تعذّر
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </AdminSurface>
      )}
    </div>
  );
}
