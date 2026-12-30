import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  Filter,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type {
  AiDiagnosticEntry,
  AiErrorCategory,
  AiMonitorSnapshot,
  AiOperationTaskKind,
  AiProviderId,
  AiQuotaThreshold,
} from '../../lib/aiTypes';

export type AiMonitorTabView = 'usage' | 'quotas' | 'logs' | 'alerts';

const PROVIDER_LABELS: Record<AiProviderId, string> = {
  gemini: 'Google Gemini',
  openrouter: 'OpenRouter',
  cloudflare: 'Cloudflare Workers AI',
};

const TASK_LABELS: Record<AiOperationTaskKind, string> = {
  article: 'مقالات / دراسات',
  news: 'أخبار غرفة الأخبار',
  poem: 'شعر وقصائد',
  edit_text: 'تحرير وتعديل',
  proofread: 'تدقيق لغوي',
  rewrite: 'إعادة صياغة',
  summarize: 'تلخيص',
  image_generate: 'توليد صور',
  cover_generate: 'توليد أغلفة',
  ask: 'مساعد اسأل المساحة',
  media_query: 'بحث صور ذكي',
  test: 'اختبار اتصال',
  other: 'مهام أخرى',
};

const ALL_THRESHOLDS: AiQuotaThreshold[] = [50, 70, 85, 95, 100];

function diagCategoryBadge(category: AiErrorCategory): { label: string; cls: string } {
  switch (category) {
    case 'ok':
      return { label: 'نجاح تبديل', cls: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300' };
    case 'key':
      return { label: 'المفتاح', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' };
    case 'billing':
      return { label: 'الفوترة', cls: 'bg-rose-500/12 text-rose-700 dark:text-rose-300' };
    case 'quota':
      return { label: 'الحصة', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'model':
      return { label: 'النموذج', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'network':
      return { label: 'الشبكة', cls: 'bg-sky-500/12 text-sky-700 dark:text-sky-300' };
    case 'timeout':
      return { label: 'المهلة', cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300' };
    case 'format':
      return { label: 'الصيغة', cls: 'bg-purple-500/12 text-purple-700 dark:text-purple-300' };
    default:
      return { label: 'خادم المزود', cls: 'bg-surface-subtle text-ink-secondary' };
  }
}

function fmtUsd(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  if (value === 0) return '$0.00';
  if (value < 0.01) return `$${value.toFixed(6)}`;
  return `$${value.toFixed(4)}`;
}

function fmtNum(value?: number | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US');
}

function fmtDateTime(iso?: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('ar-IQ', { timeZone: 'Asia/Baghdad' });
  } catch {
    return iso;
  }
}

function SourceBadge({ source }: { source: 'official' | 'internal' }) {
  return source === 'official' ? (
    <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
      بيانات رسمية من المزود
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-md bg-sky-500/12 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
      عدّاد داخلي للمساحة
    </span>
  );
}

interface AiUsageMonitorSectionProps {
  activeView: AiMonitorTabView;
  snapshot: AiMonitorSnapshot | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  diagnosticLogs: AiDiagnosticEntry[];
  savingAlerts: boolean;
  clearingLogs: boolean;
  onRefresh: (forceOfficial?: boolean) => void;
  onUpdateAlerts: (patch: {
    enabled?: boolean;
    thresholds?: AiQuotaThreshold[];
    providers?: { gemini?: boolean; openrouter?: boolean; cloudflare?: boolean };
  }) => void;
  onClearLogs: () => void;
}

export function AiUsageMonitorSection({
  activeView,
  snapshot,
  loading,
  refreshing,
  error,
  diagnosticLogs,
  savingAlerts,
  clearingLogs,
  onRefresh,
  onUpdateAlerts,
  onClearLogs,
}: AiUsageMonitorSectionProps) {
  const [filterProvider, setFilterProvider] = useState<'all' | AiProviderId>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'ok' | 'error'>('all');
  const [filterTask, setFilterTask] = useState<'all' | AiOperationTaskKind>('all');
  const [showDiagLogs, setShowDiagLogs] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredLogs = useMemo(() => {
    const items = snapshot?.logs ?? [];
    return items.filter((entry) => {
      if (filterProvider !== 'all' && entry.provider !== filterProvider) return false;
      if (filterStatus === 'ok' && !entry.ok) return false;
      if (filterStatus === 'error' && entry.ok) return false;
      if (filterTask !== 'all' && entry.taskType !== filterTask) return false;
      return true;
    });
  }, [snapshot?.logs, filterProvider, filterStatus, filterTask]);

  const maxDailyTotal = useMemo(() => {
    const vals = (snapshot?.dailyHistory ?? []).map((d) => d.total);
    return Math.max(1, ...vals);
  }, [snapshot?.dailyHistory]);

  if (loading && !snapshot) {
    return (
      <div className="admin-glass-panel p-8 text-center text-xs text-ink-muted flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-accent" />
        <span>جارٍ تحميل بيانات مراقبة الاستهلاك والحصص الرسمية...</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Unified Header Bar inside the monitor views */}
      <section className="admin-glass-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              {activeView === 'usage' && <BarChart3 className="w-4 h-4 text-accent" />}
              {activeView === 'quotas' && <DollarSign className="w-4 h-4 text-accent" />}
              {activeView === 'logs' && <Activity className="w-4 h-4 text-accent" />}
              {activeView === 'alerts' && <Bell className="w-4 h-4 text-accent" />}
              <span>
                {activeView === 'usage' && 'مراقبة استهلاك الموارد (AI Usage Monitor)'}
                {activeView === 'quotas' && 'التكاليف والحصص الرسمية وأوقات التصفير'}
                {activeView === 'logs' && 'سجل عمليات الذكاء الاصطناعي'}
                {activeView === 'alerts' && 'تنبيهات استهلاك الحصة الرسمية (للمؤسس فقط)'}
              </span>
            </h3>
            {snapshot && (
              <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-[10px] font-medium text-ink-muted">
                {snapshot.storageBackend === 'site_settings'
                  ? 'مخزّن في Supabase'
                  : snapshot.storageBackend === 'cloudflare_kv'
                  ? 'مخزّن في Cloudflare KV'
                  : 'ذاكرة مؤقتة محلية'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-ink-muted leading-relaxed">
            {snapshot
              ? `توقيت العراق الحالي: ${snapshot.baghdadNowLabel} · اليوم: ${snapshot.baghdadTodayKey}`
              : 'مخصص للمؤسس الأعلى فقط — لا يظهر للزوار أو المستخدمين العاديين.'}
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => onRefresh(true)}
          className="ios-tap min-h-[36px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'جارٍ التحديث الحي...' : 'فحص رسمي مباشر'}</span>
        </button>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => onRefresh(false)} className="underline font-semibold cursor-pointer">
            إعادة المحاولة
          </button>
        </div>
      )}

      {!snapshot ? null : (
        <>
          {/* ======================== VIEW 1: USAGE ======================== */}
          {activeView === 'usage' && (
            <>
              {/* Active Official Quota Alerts Banner (if any) */}
              {snapshot.activeAlerts.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1.5">
                  <p className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>تنبيهات حصة رسمية نشطة ({snapshot.activeAlerts.length})</span>
                  </p>
                  {snapshot.activeAlerts.slice(0, 3).map((a) => (
                    <p key={a.id} className="text-[11px] text-amber-900/90 dark:text-amber-100/90">
                      • <strong>{a.providerLabel}</strong> ({a.percentUsed}% ≥ {a.threshold}%): {a.messageAr}
                    </p>
                  ))}
                </div>
              )}

              {/* Unified Internal Summary Cards */}
              <section className="admin-glass-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-ink">الملخص الموحد لجميع المزودين</h4>
                  <SourceBadge source="internal" />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-3 rounded-xl bg-surface/65 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-ink tabular-nums">{fmtNum(snapshot.internalTotals.todayRequests)}</p>
                    <p className="text-[11px] text-ink-muted">طلبات اليوم (العراق)</p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface/65 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-ink tabular-nums">{fmtNum(snapshot.internalTotals.allRequests)}</p>
                    <p className="text-[11px] text-ink-muted">إجمالي الطلبات المسجلة</p>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-500/10 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {fmtNum(snapshot.internalTotals.successCount)}
                    </p>
                    <p className="text-[11px] text-ink-muted">ناجحة</p>
                  </div>
                  <div className="p-3 rounded-xl bg-rose-500/10 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-rose-700 dark:text-rose-300 tabular-nums">
                      {fmtNum(snapshot.internalTotals.errorCount)}
                    </p>
                    <p className="text-[11px] text-ink-muted">فاشلة</p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface/65 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-ink tabular-nums">
                      {snapshot.internalTotals.tokensReportedRequests > 0
                        ? fmtNum(snapshot.internalTotals.reportedTokens)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-ink-muted">رموز مُبلّغ عنها</p>
                  </div>
                  <div className="p-3 rounded-xl bg-surface/65 hairline text-center space-y-0.5">
                    <p className="text-lg font-bold text-ink tabular-nums">
                      {snapshot.internalTotals.costReportedRequests > 0
                        ? fmtUsd(snapshot.internalTotals.reportedCostUsd)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-ink-muted">تكلفة مُبلّغ عنها</p>
                  </div>
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-accent" />
                  <span>
                    هذه الأرقام عدّاد داخلي لما سجلته منظومة المساحة فعلياً فقط. لا تُخترع أي رموز أو
                    تكاليف غير مُرجعة من المزود نفسه.
                  </span>
                </p>
              </section>

              {/* Per-Provider Side-by-Side (Official vs Internal) */}
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
                {(['gemini', 'openrouter', 'cloudflare'] as AiProviderId[]).map((pid) => {
                  const bucket = snapshot.internalByProvider[pid];
                  const today = snapshot.todayByProvider[pid];
                  const offCf = pid === 'cloudflare' ? snapshot.official.cloudflare : null;
                  const offOr = pid === 'openrouter' ? snapshot.official.openrouter : null;
                  const offGm = pid === 'gemini' ? snapshot.official.gemini : null;

                  return (
                    <div key={pid} className="admin-glass-panel p-4 sm:p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-ink">{PROVIDER_LABELS[pid]}</h4>
                        <span className="px-2 py-0.5 rounded-md bg-surface-subtle text-[10px] font-semibold text-ink-secondary tabular-nums">
                          اليوم: {today.requests}
                        </span>
                      </div>

                      {/* Official Block */}
                      <div className="p-3 rounded-xl bg-surface/60 hairline space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <SourceBadge source="official" />
                        </div>
                        {offCf && (
                          offCf.available ? (
                            <div className="space-y-1 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="text-ink-muted">Neurons اليوم</span>
                                <span className="font-bold text-ink tabular-nums">
                                  {fmtNum(offCf.neuronsUsed)} / {fmtNum(offCf.neuronsLimit)}
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    (offCf.percentUsed ?? 0) >= 85
                                      ? 'bg-rose-500'
                                      : (offCf.percentUsed ?? 0) >= 50
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, offCf.percentUsed ?? 0))}%` }}
                                />
                              </div>
                              <p className="text-[11px] text-ink-muted">
                                متبقي: {fmtNum(offCf.neuronsRemaining)} · النسبة: {offCf.percentUsed ?? 0}%
                              </p>
                            </div>
                          ) : (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                              {offCf.reasonAr || 'البيانات غير متاحة من المزود حالياً'}
                            </p>
                          )
                        )}
                        {offOr && (
                          offOr.available ? (
                            <div className="space-y-1 text-xs">
                              <div className="flex items-center justify-between">
                                <span className="text-ink-muted">استهلاك المفتاح</span>
                                <span className="font-bold text-ink tabular-nums">{fmtUsd(offOr.usageUsd)}</span>
                              </div>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-ink-muted">الحد / المتبقي</span>
                                <span className="text-ink tabular-nums">
                                  {offOr.limitUsd != null ? fmtUsd(offOr.limitUsd) : 'غير محدد'} /{' '}
                                  {offOr.limitRemainingUsd != null ? fmtUsd(offOr.limitRemainingUsd) : '—'}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                              {offOr.reasonAr || 'البيانات غير متاحة من المزود حالياً'}
                            </p>
                          )
                        )}
                        {offGm && (
                          <p className="text-[11px] text-ink-muted leading-relaxed">
                            {offGm.reasonAr}
                          </p>
                        )}
                      </div>

                      {/* Internal Counter Block */}
                      <div className="p-3 rounded-xl bg-surface/60 hairline space-y-1.5 text-xs">
                        <SourceBadge source="internal" />
                        <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                          <span className="text-ink-muted">الإجمالي: <strong className="text-ink tabular-nums">{bucket.requests}</strong></span>
                          <span className="text-ink-muted">الناجحة: <strong className="text-emerald-700 dark:text-emerald-300 tabular-nums">{bucket.successCount}</strong></span>
                          <span className="text-ink-muted">الأخطاء: <strong className="text-rose-700 dark:text-rose-300 tabular-nums">{bucket.errorCount}</strong></span>
                          <span className="text-ink-muted">تحويل احتياطي: <strong className="text-ink tabular-nums">{bucket.fallbackCount}</strong></span>
                        </div>
                        {bucket.tokensReportedRequests > 0 && (
                          <p className="text-[11px] text-ink-muted">
                            الرموز المبلّغ عنها: <strong className="text-ink tabular-nums">{fmtNum(bucket.reportedTotalTokens)}</strong>
                          </p>
                        )}
                        {bucket.neuronsReportedRequests > 0 && (
                          <p className="text-[11px] text-ink-muted">
                            Neurons مبلّغ عنها: <strong className="text-ink tabular-nums">{fmtNum(bucket.reportedNeurons)}</strong>
                          </p>
                        )}
                        {bucket.costReportedRequests > 0 && (
                          <p className="text-[11px] text-ink-muted">
                            تكلفة مبلّغ عنها: <strong className="text-ink tabular-nums">{fmtUsd(bucket.reportedCostUsd)}</strong>
                          </p>
                        )}
                        {bucket.lastErrorSummary && (
                          <p className="text-[10px] text-rose-700 dark:text-rose-300 leading-relaxed pt-1 border-t border-hairline">
                            آخر خطأ: {bucket.lastErrorSummary}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </section>

              {/* 14-day Iraq Daily Breakdown Bar Chart */}
              <section className="admin-glass-panel p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-ink">الطلبات اليومية لآخر 14 يوماً (بتوقيت العراق)</h4>
                    <p className="text-[11px] text-ink-muted">تفصيل حسب المزود بالاعتماد على عدّاد المساحة الداخلي.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-ink-muted">
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-sky-500" />Gemini</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-violet-500" />OpenRouter</span>
                    <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />Cloudflare</span>
                  </div>
                </div>
                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[520px] grid grid-cols-14 gap-1.5 items-end h-32 pt-2">
                    {snapshot.dailyHistory.map((d) => {
                      const heightPct = d.total > 0 ? Math.max(8, Math.round((d.total / maxDailyTotal) * 100)) : 2;
                      const gPct = d.total > 0 ? (d.gemini / d.total) * 100 : 0;
                      const oPct = d.total > 0 ? (d.openrouter / d.total) * 100 : 0;
                      const cPct = d.total > 0 ? (d.cloudflare / d.total) * 100 : 0;
                      return (
                        <div key={d.dateKey} className="flex flex-col items-center gap-1 h-full justify-end" title={`${d.dateKey}: ${d.total} طلب (Gemini ${d.gemini} / OpenRouter ${d.openrouter} / CF ${d.cloudflare})`}>
                          <span className="text-[9px] text-ink-muted tabular-nums">{d.total > 0 ? d.total : ''}</span>
                          <div className="w-full rounded-t-md bg-surface-subtle overflow-hidden flex flex-col-reverse" style={{ height: `${heightPct}%` }}>
                            {d.gemini > 0 && <div className="w-full bg-sky-500" style={{ height: `${gPct}%` }} />}
                            {d.openrouter > 0 && <div className="w-full bg-violet-500" style={{ height: `${oPct}%` }} />}
                            {d.cloudflare > 0 && <div className="w-full bg-amber-500" style={{ height: `${cPct}%` }} />}
                          </div>
                          <span className="text-[9px] text-ink-muted font-mono tabular-nums" dir="ltr">
                            {d.dateKey.slice(5)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Breakdown by Model & by Task */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <section className="admin-glass-panel p-5 space-y-3">
                  <h4 className="text-xs font-bold text-ink">الاستهلاك حسب النموذج</h4>
                  {snapshot.byModel.length === 0 ? (
                    <p className="text-xs text-ink-muted py-4 text-center">لم تُسجّل عمليات بعد.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-right">
                        <thead>
                          <tr className="text-ink-muted border-b border-hairline">
                            <th className="py-2 pl-2 font-medium">النموذج</th>
                            <th className="py-2 px-2 font-medium">المزود</th>
                            <th className="py-2 px-2 font-medium">الطلبات</th>
                            <th className="py-2 pr-2 font-medium">الأخطاء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {snapshot.byModel.slice(0, 12).map((row) => (
                            <tr key={`${row.provider}:${row.model}`}>
                              <td className="py-2 pl-2 font-mono text-ink truncate max-w-[180px]" dir="ltr">{row.model}</td>
                              <td className="py-2 px-2 text-ink-secondary">{row.provider}</td>
                              <td className="py-2 px-2 tabular-nums font-bold text-ink">{row.requests}</td>
                              <td className="py-2 pr-2 tabular-nums text-rose-700 dark:text-rose-300">{row.errors}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="admin-glass-panel p-5 space-y-3">
                  <h4 className="text-xs font-bold text-ink">الاستهلاك حسب نوع المهمة</h4>
                  {snapshot.byTask.length === 0 ? (
                    <p className="text-xs text-ink-muted py-4 text-center">لم تُسجّل مهام بعد.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-right">
                        <thead>
                          <tr className="text-ink-muted border-b border-hairline">
                            <th className="py-2 pl-2 font-medium">المهمة</th>
                            <th className="py-2 px-2 font-medium">الطلبات</th>
                            <th className="py-2 pr-2 font-medium">الأخطاء</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-hairline">
                          {snapshot.byTask.map((row) => (
                            <tr key={row.taskType}>
                              <td className="py-2 pl-2 text-ink font-medium">{TASK_LABELS[row.taskType] ?? row.taskType}</td>
                              <td className="py-2 px-2 tabular-nums font-bold text-ink">{row.requests}</td>
                              <td className="py-2 pr-2 tabular-nums text-rose-700 dark:text-rose-300">{row.errors}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            </>
          )}

          {/* ======================== VIEW 2: QUOTAS ======================== */}
          {activeView === 'quotas' && (
            <div className="space-y-4">
              {/* Cloudflare Workers AI Official Quota */}
              <section className="admin-glass-panel p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-ink">Cloudflare Workers AI — الحصة اليومية المجانية</h4>
                  <SourceBadge source="official" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                    <p className="text-[11px] text-ink-muted">الحصة المجانية اليومية</p>
                    <p className="text-base font-bold text-ink tabular-nums">
                      {fmtNum(snapshot.official.cloudflare.neuronsLimit)} Neurons / يوم
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                    <p className="text-[11px] text-ink-muted">وقت التصفير القادم (توقيت العراق)</p>
                    <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span>{snapshot.resetInfo.cloudflare.resetBaghdadLabel}</span>
                    </p>
                    <p className="text-[10px] text-ink-muted">{snapshot.resetInfo.cloudflare.resetCountdownLabel}</p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-surface/65 hairline space-y-1">
                    <p className="text-[11px] text-ink-muted">المستهلك الرسمي اليوم</p>
                    <p className="text-base font-bold text-ink tabular-nums">
                      {snapshot.official.cloudflare.available
                        ? `${fmtNum(snapshot.official.cloudflare.neuronsUsed)} (${snapshot.official.cloudflare.percentUsed ?? 0}%)`
                        : 'غير متاح حالياً'}
                    </p>
                  </div>
                </div>
                {snapshot.official.cloudflare.available ? (
                  <div className="space-y-2">
                    <div className="h-2.5 rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          (snapshot.official.cloudflare.percentUsed ?? 0) >= 85
                            ? 'bg-rose-500'
                            : (snapshot.official.cloudflare.percentUsed ?? 0) >= 50
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, snapshot.official.cloudflare.percentUsed ?? 0))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-ink-secondary">
                      المتبقي: <strong>{fmtNum(snapshot.official.cloudflare.neuronsRemaining)}</strong> Neurons · طلبات اليوم الرسمية:{' '}
                      <strong>{fmtNum(snapshot.official.cloudflare.requests)}</strong> · الإدخال/الإخراج:{' '}
                      {fmtNum(snapshot.official.cloudflare.inputTokens)} / {fmtNum(snapshot.official.cloudflare.outputTokens)}
                    </p>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {snapshot.official.cloudflare.reasonAr || 'البيانات غير متاحة من المزود حالياً'}
                  </div>
                )}
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {snapshot.official.cloudflare.propagationNoteAr} (00:00 UTC = 03:00 صباحاً بتوقيت بغداد).
                </p>
              </section>

              {/* OpenRouter Official Billing / Key Quota */}
              <section className="admin-glass-panel p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-ink">OpenRouter — الرصيد واستهلاك المفتاح الرسمي</h4>
                  <SourceBadge source="official" />
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 leading-relaxed flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{snapshot.official.openrouter.billingWarningAr}</span>
                </div>
                {snapshot.official.openrouter.available ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-surface/65 hairline space-y-0.5">
                      <p className="text-[10px] text-ink-muted">استهلاك اليوم</p>
                      <p className="text-sm font-bold text-ink tabular-nums">{fmtUsd(snapshot.official.openrouter.usageDailyUsd)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-surface/65 hairline space-y-0.5">
                      <p className="text-[10px] text-ink-muted">استهلاك الشهر</p>
                      <p className="text-sm font-bold text-ink tabular-nums">{fmtUsd(snapshot.official.openrouter.usageMonthlyUsd)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-surface/65 hairline space-y-0.5">
                      <p className="text-[10px] text-ink-muted">حد المفتاح / المتبقي</p>
                      <p className="text-sm font-bold text-ink tabular-nums">
                        {snapshot.official.openrouter.limitUsd != null ? fmtUsd(snapshot.official.openrouter.limitUsd) : 'بلا حد'} /{' '}
                        {snapshot.official.openrouter.limitRemainingUsd != null ? fmtUsd(snapshot.official.openrouter.limitRemainingUsd) : '—'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-surface/65 hairline space-y-0.5">
                      <p className="text-[10px] text-ink-muted">رصيد الحساب المتبقي</p>
                      <p className="text-sm font-bold text-ink tabular-nums">
                        {snapshot.official.openrouter.accountRemainingUsd != null
                          ? fmtUsd(snapshot.official.openrouter.accountRemainingUsd)
                          : 'غير متاح'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {snapshot.official.openrouter.reasonAr || 'البيانات غير متاحة من المزود حالياً'}
                  </p>
                )}
              </section>

              {/* Google Gemini Official Status (Honest) */}
              <section className="admin-glass-panel p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-ink">Google Gemini — حالة الحصة والفوترة الرسمية</h4>
                  <SourceBadge source="official" />
                </div>
                <div className="p-3.5 rounded-xl bg-surface/65 hairline text-xs text-ink-secondary leading-relaxed space-y-1.5">
                  <p className="font-semibold text-ink">البيانات غير متاحة من المزود حالياً</p>
                  <p>{snapshot.official.gemini.reasonAr}</p>
                  {snapshot.official.gemini.lastRateLimitAt && (
                    <p className="text-amber-800 dark:text-amber-300">
                      آخر تجاوز مسجّل لحد الطلبات (HTTP 429): {fmtDateTime(snapshot.official.gemini.lastRateLimitAt)}
                    </p>
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ======================== VIEW 3: LOGS ======================== */}
          {activeView === 'logs' && (
            <div className="space-y-4">
              <section className="admin-glass-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Filter className="w-3.5 h-3.5 text-ink-muted" />
                    <select
                      value={filterProvider}
                      onChange={(e) => setFilterProvider(e.target.value as 'all' | AiProviderId)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                    >
                      <option value="all">كل المزودين</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="cloudflare">Cloudflare Workers AI</option>
                    </select>
                    <select
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value as 'all' | 'ok' | 'error')}
                      className="min-h-[34px] px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                    >
                      <option value="all">كل الحالات</option>
                      <option value="ok">ناجحة فقط</option>
                      <option value="error">فاشلة فقط</option>
                    </select>
                    <select
                      value={filterTask}
                      onChange={(e) => setFilterTask(e.target.value as 'all' | AiOperationTaskKind)}
                      className="min-h-[34px] px-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                    >
                      <option value="all">كل المهام</option>
                      {(Object.keys(TASK_LABELS) as AiOperationTaskKind[]).map((tk) => (
                        <option key={tk} value={tk}>{TASK_LABELS[tk]}</option>
                      ))}
                    </select>
                  </div>

                  {snapshot.logs.length > 0 && (
                    confirmClear ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={clearingLogs}
                          onClick={() => {
                            setConfirmClear(false);
                            onClearLogs();
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          تأكيد المسح
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClear(false)}
                          className="min-h-[34px] px-2.5 rounded-lg admin-glass-subtle-btn text-xs cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClear(true)}
                        className="min-h-[34px] px-3 rounded-lg text-rose-600 hover:bg-rose-500/10 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>مسح السجل</span>
                      </button>
                    )
                  )}
                </div>

                {filteredLogs.length === 0 ? (
                  <p className="text-xs text-ink-muted py-6 text-center">
                    لا توجد عمليات مطابقة للفلتر المحدد.
                  </p>
                ) : (
                  <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-[11px] text-right">
                      <thead className="sticky top-0 bg-surface/95 backdrop-blur-sm">
                        <tr className="text-ink-muted border-b border-hairline">
                          <th className="py-2 pl-2 font-medium">الوقت (العراق)</th>
                          <th className="py-2 px-2 font-medium">المزود</th>
                          <th className="py-2 px-2 font-medium">النموذج</th>
                          <th className="py-2 px-2 font-medium">المهمة / الأداة</th>
                          <th className="py-2 px-2 font-medium">الحالة</th>
                          <th className="py-2 px-2 font-medium">الرموز / Neurons</th>
                          <th className="py-2 px-2 font-medium">التكلفة</th>
                          <th className="py-2 pr-2 font-medium">ملاحظة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {filteredLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-surface/40">
                            <td className="py-2 pl-2 text-ink-muted whitespace-nowrap">{fmtDateTime(log.at)}</td>
                            <td className="py-2 px-2 font-medium text-ink whitespace-nowrap">{log.provider}</td>
                            <td className="py-2 px-2 font-mono text-ink-secondary max-w-[150px] truncate" dir="ltr">{log.model}</td>
                            <td className="py-2 px-2 text-ink whitespace-nowrap">
                              {TASK_LABELS[log.taskType] ?? log.taskType}
                              <span className="block text-[10px] text-ink-muted">{log.surface}</span>
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                  log.ok
                                    ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {log.ok ? 'نجح' : 'فشل'}
                              </span>
                            </td>
                            <td className="py-2 px-2 tabular-nums text-ink-secondary whitespace-nowrap">
                              {log.totalTokens != null
                                ? `${fmtNum(log.totalTokens)} tok`
                                : log.neurons != null
                                ? `${fmtNum(log.neurons)} N`
                                : '—'}
                            </td>
                            <td className="py-2 px-2 tabular-nums text-ink-secondary whitespace-nowrap">
                              {log.costUsd != null ? fmtUsd(log.costUsd) : '—'}
                            </td>
                            <td className="py-2 pr-2 text-ink-muted max-w-[200px] truncate">
                              {log.errorSummary || (log.fallbackUsed ? 'تحويل احتياطي' : log.latencyMs ? `${log.latencyMs}ms` : '—')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="text-[10px] text-ink-muted">
                  لا يُحفظ في هذا السجل أي مفتاح API أو رمز وصول أو نص خاص أو موجهات مستخدمين.
                </p>
              </section>

              {/* Preserved Existing Diagnostic & Failover Log */}
              <section className="admin-glass-panel p-5 space-y-3">
                <button
                  type="button"
                  onClick={() => setShowDiagLogs((p) => !p)}
                  className="w-full flex items-center justify-between gap-3 text-right cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <h4 className="text-xs font-bold text-ink">
                      سجل تشخيص الأخطاء والتبديل التلقائي ({diagnosticLogs.length})
                    </h4>
                    <p className="text-[11px] text-ink-muted">
                      تفاصيل أعطال المزودين ومحاولات التحويل الاحتياطي دون أي أسرار.
                    </p>
                  </div>
                  {showDiagLogs ? <ChevronUp className="w-4 h-4 text-ink-muted" /> : <ChevronDown className="w-4 h-4 text-ink-muted" />}
                </button>
                {showDiagLogs && (
                  diagnosticLogs.length === 0 ? (
                    <p className="text-xs text-ink-muted py-3 text-center">لا توجد أحداث تشخيص مسجلة حالياً.</p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {diagnosticLogs.map((log) => {
                        const badge = diagCategoryBadge(log.errorCategory);
                        return (
                          <div key={log.id} className="p-3 rounded-xl bg-surface/65 hairline space-y-1 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${badge.cls}`}>{badge.label}</span>
                                <span className="font-bold text-ink">{log.keyLabel}</span>
                                <span className="text-[10px] text-ink-muted font-mono" dir="ltr">{log.provider} · {log.model}</span>
                              </div>
                              <span className="text-[10px] text-ink-muted">{fmtDateTime(log.at)}</span>
                            </div>
                            <p className="text-[11px] text-ink-secondary leading-relaxed">{log.message}</p>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}
              </section>
            </div>
          )}

          {/* ======================== VIEW 4: ALERTS ======================== */}
          {activeView === 'alerts' && (
            <div className="space-y-4">
              {/* Live Official Alerts */}
              <section className="admin-glass-panel p-5 space-y-3">
                <h4 className="text-sm font-bold text-ink">التنبيهات النشطة حالياً</h4>
                {snapshot.activeAlerts.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-500/8 border border-emerald-500/20 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>لا توجد تنبيهات حصة رسمية مُتجاوزة حالياً.</span>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {snapshot.activeAlerts.map((a) => (
                      <div
                        key={a.id}
                        className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                          a.severity === 'critical'
                            ? 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
                            : a.severity === 'warning'
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200'
                            : 'bg-sky-500/10 border-sky-500/30 text-sky-900 dark:text-sky-200'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold">
                            {a.providerLabel} — {a.percentUsed}% (العتبة: {a.threshold}%)
                          </span>
                          <SourceBadge source="official" />
                        </div>
                        <p className="text-[11px]">{a.messageAr}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Alert Rules Configuration */}
              <section className="admin-glass-panel p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-ink">عتبات تنبيه المؤسس الأعلى</h4>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      تُفعَّل التنبيهات فقط عند توفر نسبة استهلاك رسمية موثوقة من المزود (مثل Cloudflare أو OpenRouter).
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={savingAlerts}
                      checked={snapshot.alertsConfig.enabled}
                      onChange={(e) => onUpdateAlerts({ enabled: e.target.checked })}
                      className="rounded accent-[var(--brand-accent)]"
                    />
                    <span>تفعيل التنبيهات</span>
                  </label>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink-secondary">نِسب التنبيه المفعّلة</p>
                  <div className="flex flex-wrap gap-2">
                    {ALL_THRESHOLDS.map((th) => {
                      const active = snapshot.alertsConfig.thresholds.includes(th);
                      return (
                        <button
                          key={th}
                          type="button"
                          disabled={savingAlerts}
                          onClick={() => {
                            const next = active
                              ? snapshot.alertsConfig.thresholds.filter((x) => x !== th)
                              : [...snapshot.alertsConfig.thresholds, th].sort((a, b) => a - b);
                            onUpdateAlerts({ thresholds: next });
                          }}
                          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-bold tabular-nums cursor-pointer transition-colors disabled:opacity-50 ${
                            active
                              ? 'bg-accent text-white shadow-sm'
                              : 'bg-surface hairline text-ink-secondary hover:text-ink'
                          }`}
                        >
                          {th}%
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-ink-secondary">المزودون الخاضعون للتنبيه</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {(['cloudflare', 'openrouter', 'gemini'] as AiProviderId[]).map((pid) => {
                      const checked = snapshot.alertsConfig.providers[pid];
                      return (
                        <label
                          key={pid}
                          className="p-3 rounded-xl bg-surface/65 hairline flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div>
                            <span className="text-xs font-bold text-ink block">{PROVIDER_LABELS[pid]}</span>
                            <span className="text-[10px] text-ink-muted block">
                              {pid === 'gemini' ? 'بانتظار توفر API رسمي للنسبة' : 'نسبة رسمية متاحة عند الضبط'}
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            disabled={savingAlerts}
                            checked={checked}
                            onChange={(e) =>
                              onUpdateAlerts({
                                providers: { ...snapshot.alertsConfig.providers, [pid]: e.target.checked },
                              })
                            }
                            className="rounded accent-[var(--brand-accent)]"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  );
}
