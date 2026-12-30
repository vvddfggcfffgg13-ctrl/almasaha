import { useCallback, useEffect, useState } from 'react';
import { Loader2, Pause, Play, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import type { EncyclopediaImportJob, FigureOriginScope } from '../../lib/figuresConfig';
import { createDomainJob, fetchDomainJobs, stepDomainJob } from '../../services/encyclopediaService';

interface DomainJobsPanelProps {
  domain: 'poets' | 'figures';
  mode?: 'jobs' | 'portraits';
}

export function DomainJobsPanel({ domain, mode = 'jobs' }: DomainJobsPanelProps) {
  const [jobs, setJobs] = useState<EncyclopediaImportJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scope, setScope] = useState<FigureOriginScope>('iraqi');
  const [autoPortraits, setAutoPortraits] = useState(true);
  const [autoPublish, setAutoPublish] = useState(false);

  const label = domain === 'poets' ? 'الشعراء والقصائد والأعمال' : 'الشخصيات وأعمالها';

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchDomainJobs(domain);
    setLoading(false);
    if (!res.ok) {
      setMigrationRequired(Boolean(res.migrationRequired));
      setError(res.error || 'تعذّر تحميل سجل المهام.');
      return;
    }
    setMigrationRequired(false);
    setJobs(res.jobs);
  }, [domain]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleStartJob = async (jobType: 'discover_import' | 'portrait_backfill') => {
    setCreating(true);
    setError(null);
    setNotice(null);
    const res = await createDomainJob(domain, {
      jobType,
      originScope: scope,
      autoFetchPortraits: autoPortraits,
      autoPublishVerified: autoPublish,
      discoverLimit: 15,
      batchSize: 4,
    });
    setCreating(false);
    if (!res.ok || !res.job) {
      setError(res.error || 'تعذّر إنشاء المهمة.');
      return;
    }
    setNotice(
      jobType === 'portrait_backfill'
        ? `أُنشئت مهمة فحص وإصلاح صور ${domain === 'poets' ? 'الشعراء' : 'الشخصيات'} (${res.job.total} عنصر).`
        : `أُنشئت مهمة اكتشاف واستيراد (${res.job.total} عنصر جديد).`
    );
    void loadJobs();
  };

  const handleAction = async (jobId: string, action: 'step' | 'pause' | 'resume' | 'retry_failed') => {
    setBusyId(jobId);
    setError(null);
    const res = await stepDomainJob(domain, jobId, action, 4);
    setBusyId(null);
    if (!res.ok || !res.job) {
      setError(res.error || 'تعذّر تنفيذ الإجراء.');
      return;
    }
    setJobs((prev) => prev.map((j) => (j.id === jobId ? res.job! : j)));
  };

  const displayedJobs =
    mode === 'portraits' ? jobs.filter((j) => j.job_type === 'portrait_backfill') : jobs;

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-ink">
            {mode === 'portraits'
              ? `فحص وإصلاح صور ${domain === 'poets' ? 'الشعراء' : 'الشخصيات'} فقط`
              : `سجل مهام ${label}`}
          </h3>
          <p className="text-xs text-ink-muted">
            {mode === 'portraits'
              ? 'يتحقق من صلاحية الصور الحالية دون استبدال أي صورة سليمة، ويصلح المفقودة أو المعطوبة فقط.'
              : 'مهام مستقلة مع إمكانية الإيقاف المؤقت والاستئناف وإعادة محاولة العناصر الفاشلة فقط.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadJobs()}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-surface hairline text-ink hover:border-accent cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {migrationRequired && (
        <div className="p-3 border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200">
          يتطلب سجل المهام تطبيق <code>014</code> ثم <code>015</code> في Supabase SQL Editor.
        </div>
      )}
      {error && <div className="p-3 border border-rose-500/35 bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200">{error}</div>}
      {notice && <div className="p-3 border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">{notice}</div>}

      <div className="p-4 border border-[var(--border-hairline)] bg-surface flex flex-wrap items-center gap-3">
        {mode === 'jobs' ? (
          <>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as FigureOriginScope)}
              className="min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
            >
              <option value="iraqi">عراقي</option>
              <option value="arab">عربي</option>
              <option value="global">عالمي</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
              <input type="checkbox" checked={autoPortraits} onChange={(e) => setAutoPortraits(e.target.checked)} />
              <span>جلب الصور تلقائياً</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
              <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
              <span>نشر التلقائي للملفات الموثوقة</span>
            </label>
            <button
              type="button"
              disabled={creating}
              onClick={() => void handleStartJob('discover_import')}
              className="px-4 py-2 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>إنشاء مهمة اكتشاف جديدة</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleStartJob('portrait_backfill')}
            className="px-4 py-2 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>بدء فحص وإصلاح الصور</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="p-8 flex justify-center text-ink-muted"><Loader2 className="w-5 h-5 animate-spin" /></div>
        ) : displayedJobs.length === 0 ? (
          <div className="p-6 border border-[var(--border-hairline)] bg-surface text-center text-xs text-ink-muted">
            لا توجد مهام مسجّلة ضمن هذا القسم حتى الآن.
          </div>
        ) : (
          displayedJobs.map((job) => (
            <div key={job.id} className="p-4 border border-[var(--border-hairline)] bg-surface space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-ink">{job.query || job.job_type}</p>
                  <p className="text-[11px] text-ink-muted">
                    الحالة: {job.status} · تمت معالجة {job.processed}/{job.total} · مستورد: {job.imported} · محدث: {job.updated} · مكرر/سليم متخطى: {job.skipped_duplicates} · فشل: {job.failed}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {job.status !== 'completed' && (
                    <button
                      type="button"
                      disabled={busyId === job.id}
                      onClick={() => void handleAction(job.id, 'step')}
                      className="px-3 py-1 bg-accent text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Play className="w-3 h-3" />
                      <span>متابعة دفعة</span>
                    </button>
                  )}
                  {job.status === 'running' && (
                    <button
                      type="button"
                      disabled={busyId === job.id}
                      onClick={() => void handleAction(job.id, 'pause')}
                      className="px-3 py-1 border border-[var(--border-hairline)] text-xs inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pause className="w-3 h-3" />
                      <span>إيقاف مؤقت</span>
                    </button>
                  )}
                  {job.failed > 0 && Array.isArray(job.error_items) && job.error_items.length > 0 && (
                    <button
                      type="button"
                      disabled={busyId === job.id}
                      onClick={() => void handleAction(job.id, 'retry_failed')}
                      className="px-3 py-1 border border-amber-500/40 text-amber-800 dark:text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>إعادة الفاشل ({job.error_items.length})</span>
                    </button>
                  )}
                </div>
              </div>
              {Array.isArray(job.items_log) && job.items_log.length > 0 && (
                <div className="max-h-36 overflow-y-auto border-t border-[var(--border-hairline)] pt-2 space-y-1 text-[11px] text-ink-secondary">
                  {job.items_log.slice(0, 8).map((entry, idx) => (
                    <div key={idx} className="flex justify-between gap-2">
                      <span className="font-semibold text-ink">{entry.name}</span>
                      <span className="truncate">{entry.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
