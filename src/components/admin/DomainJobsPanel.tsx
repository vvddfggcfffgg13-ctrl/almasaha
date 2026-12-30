import { useCallback, useEffect, useState } from 'react';
import { Loader2, Pause, Play, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import type { EncyclopediaImportJob, FigureOriginScope } from '../../lib/figuresConfig';
import { createDomainJob, fetchDomainJobs, stepDomainJob } from '../../services/encyclopediaService';
import {
  AdminButton,
  AdminNotice,
  AdminPageHeader,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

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
      <AdminPageHeader
        title={
          mode === 'portraits'
            ? `فحص وإصلاح صور ${domain === 'poets' ? 'الشعراء' : 'الشخصيات'} فقط`
            : `سجل مهام ${label}`
        }
        description={
          mode === 'portraits'
            ? 'يتحقق من صلاحية الصور الحالية دون استبدال أي صورة سليمة، ويصلح المفقودة أو المعطوبة فقط.'
            : 'مهام مستقلة مع إمكانية الإيقاف المؤقت والاستئناف وإعادة محاولة العناصر الفاشلة فقط.'
        }
        actions={
          <AdminButton
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void loadJobs()}
          >
            تحديث
          </AdminButton>
        }
      />

      {migrationRequired && (
        <AdminNotice
          tone="warning"
          description={
            <>
              يتطلب سجل المهام تطبيق <code>014</code> ثم <code>015</code> في Supabase SQL Editor.
            </>
          }
        />
      )}
      {error && <AdminNotice tone="error" description={error} />}
      {notice && <AdminNotice tone="success" description={notice} />}

      <AdminSurface padding="sm" className="flex flex-wrap items-center gap-3">
        {mode === 'jobs' ? (
          <>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as FigureOriginScope)}
              className="admin-select min-h-[38px] px-3 text-xs"
            >
              <option value="iraqi">عراقي</option>
              <option value="arab">عربي</option>
              <option value="global">عالمي</option>
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
              <input type="checkbox" checked={autoPortraits} onChange={(e) => setAutoPortraits(e.target.checked)} />
              <span>جلب الصور تلقائياً</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
              <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
              <span>نشر تلقائي للملفات الموثوقة</span>
            </label>
            <AdminButton
              variant="primary"
              size="md"
              loading={creating}
              icon={<Sparkles className="w-3.5 h-3.5" />}
              onClick={() => void handleStartJob('discover_import')}
            >
              إنشاء مهمة اكتشاف جديدة
            </AdminButton>
          </>
        ) : (
          <AdminButton
            variant="primary"
            size="md"
            loading={creating}
            icon={<Sparkles className="w-3.5 h-3.5" />}
            onClick={() => void handleStartJob('portrait_backfill')}
          >
            بدء فحص وإصلاح الصور
          </AdminButton>
        )}
      </AdminSurface>

      <div className="space-y-3">
        {loading ? (
          <AdminSurface padding="lg" className="flex justify-center text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin text-accent" />
          </AdminSurface>
        ) : displayedJobs.length === 0 ? (
          <AdminSurface padding="lg" className="text-center text-xs text-ink-muted">
            لا توجد مهام مسجّلة ضمن هذا القسم حتى الآن.
          </AdminSurface>
        ) : (
          displayedJobs.map((job) => {
            const pct = job.total > 0 ? Math.min(100, Math.round((job.processed / job.total) * 100)) : 0;
            const tone =
              job.status === 'completed'
                ? 'success'
                : job.status === 'running'
                ? 'info'
                : job.status === 'paused'
                ? 'warning'
                : job.status === 'failed'
                ? 'danger'
                : 'neutral';
            return (
              <AdminSurface key={job.id} padding="md" className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-ink">{job.query || job.job_type}</p>
                      <AdminStatusLabel label={job.status} tone={tone} />
                    </div>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      المعالجة: {job.processed}/{job.total} ({pct}%) · مستورد: {job.imported} · محدث: {job.updated} · متخطى: {job.skipped_duplicates} · فشل: {job.failed}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {job.status !== 'completed' && (
                      <AdminButton
                        variant="primary"
                        size="xs"
                        loading={busyId === job.id}
                        icon={<Play className="w-3 h-3" />}
                        onClick={() => void handleAction(job.id, 'step')}
                      >
                        متابعة دفعة
                      </AdminButton>
                    )}
                    {job.status === 'running' && (
                      <AdminButton
                        variant="warning"
                        size="xs"
                        disabled={busyId === job.id}
                        icon={<Pause className="w-3 h-3" />}
                        onClick={() => void handleAction(job.id, 'pause')}
                      >
                        إيقاف مؤقت
                      </AdminButton>
                    )}
                    {job.failed > 0 && Array.isArray(job.error_items) && job.error_items.length > 0 && (
                      <AdminButton
                        variant="danger"
                        size="xs"
                        disabled={busyId === job.id}
                        icon={<RotateCcw className="w-3 h-3" />}
                        onClick={() => void handleAction(job.id, 'retry_failed')}
                      >
                        إعادة الفاشل ({job.error_items.length})
                      </AdminButton>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
                  <div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${pct}%` }} />
                </div>
                {Array.isArray(job.items_log) && job.items_log.length > 0 && (
                  <div className="max-h-36 overflow-y-auto border-t admin-glass-divider pt-2 space-y-1 text-[11px] text-ink-secondary">
                    {job.items_log.slice(0, 8).map((entry, idx) => (
                      <div key={idx} className="flex justify-between gap-2">
                        <span className="font-semibold text-ink">{entry.name}</span>
                        <span className="truncate">{entry.reason}</span>
                      </div>
                    ))}
                  </div>
                )}
              </AdminSurface>
            );
          })
        )}
      </div>
    </div>
  );
}
