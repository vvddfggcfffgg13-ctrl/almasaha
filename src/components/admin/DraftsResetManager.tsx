import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Download,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  AdminButton,
  AdminModal,
  AdminNotice,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';
import { deleteArticle } from '../../services/adminService';
import { deletePoet, fetchStaffPoets } from '../../services/poetsService';
import {
  deleteOwnerWork,
  deleteStaffFigure,
  fetchOwnerWorks,
  fetchStaffFigures,
} from '../../services/encyclopediaService';
import type { Article } from '../../types/database';
import type { PoetRecord } from '../../lib/poetsConfig';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { EncyclopediaWorkRecord } from '../../lib/encyclopediaConfig';

type ResetSectionKey = 'poemDrafts' | 'articleDrafts' | 'poetDrafts' | 'figureDrafts' | 'workDrafts';

const CONFIRM_PHRASE = 'تصفير المسودات';
const BACKUP_META_KEY = 'almasaha_last_drafts_backup_v1';

interface BackupMeta {
  createdAt: string;
  filename: string;
  counts: Record<ResetSectionKey, number>;
  total: number;
}

interface DraftsResetManagerProps {
  open: boolean;
  onClose: () => void;
  actorId: string;
  articles: Article[];
  onResetComplete: () => Promise<void> | void;
}

export function DraftsResetManager({
  open,
  onClose,
  actorId,
  articles,
  onResetComplete,
}: DraftsResetManagerProps) {
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [poetWorks, setPoetWorks] = useState<EncyclopediaWorkRecord[]>([]);
  const [figureWorks, setFigureWorks] = useState<EncyclopediaWorkRecord[]>([]);

  // Safe defaults: article & poem drafts selected; encyclopedia drafts are opt-in
  const [selectedSections, setSelectedSections] = useState<Record<ResetSectionKey, boolean>>({
    poemDrafts: true,
    articleDrafts: true,
    poetDrafts: false,
    figureDrafts: false,
    workDrafts: false,
  });

  const [backupDownloaded, setBackupDownloaded] = useState(false);
  const [lastBackupMeta, setLastBackupMeta] = useState<BackupMeta | null>(null);
  const [confirmInput, setConfirmInput] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, currentLabel: '' });
  const [resultReport, setResultReport] = useState<{
    deleted: Record<ResetSectionKey, number>;
    failed: string[];
    remainingDrafts: number;
  } | null>(null);

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [poetsRes, figuresRes, pWorksRes, fWorksRes] = await Promise.all([
        fetchStaffPoets().catch(() => ({ poets: [] as PoetRecord[], migrationRequired: true })),
        fetchStaffFigures().catch(() => ({ ok: false, figures: [] as FigureRecord[] })),
        fetchOwnerWorks('poet').catch(() => ({ ok: false, works: [] as EncyclopediaWorkRecord[] })),
        fetchOwnerWorks('figure').catch(() => ({ ok: false, works: [] as EncyclopediaWorkRecord[] })),
      ]);
      setPoets(poetsRes.migrationRequired ? [] : poetsRes.poets || []);
      setFigures(figuresRes.ok ? figuresRes.figures || [] : []);
      setPoetWorks(pWorksRes.ok ? pWorksRes.works || [] : []);
      setFigureWorks(fWorksRes.ok ? fWorksRes.works || [] : []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذّر فحص جميع أقسام المسودات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setBackupDownloaded(false);
    setConfirmInput('');
    setResultReport(null);
    try {
      const raw = localStorage.getItem(BACKUP_META_KEY);
      if (raw) setLastBackupMeta(JSON.parse(raw) as BackupMeta);
    } catch {
      setLastBackupMeta(null);
    }
    void loadSnapshot();
  }, [open, loadSnapshot]);

  // Strict status === 'draft' filtering — NEVER touches published, in_review, or archived
  const targets = useMemo(() => {
    const poemDrafts = articles.filter((a) => a.kind === 'poem' && a.status === 'draft');
    const articleDrafts = articles.filter((a) => a.kind !== 'poem' && a.status === 'draft');
    const poetDrafts = poets.filter((p) => p.status === 'draft');
    const figureDrafts = figures.filter((f) => f.status === 'draft');
    const workDrafts = [...poetWorks, ...figureWorks].filter((w) => w.status === 'draft');
    return { poemDrafts, articleDrafts, poetDrafts, figureDrafts, workDrafts };
  }, [articles, poets, figures, poetWorks, figureWorks]);

  const protectedCounts = useMemo(() => {
    const publishedArticles = articles.filter((a) => a.kind !== 'poem' && a.status === 'published').length;
    const publishedPoems = articles.filter((a) => a.kind === 'poem' && a.status === 'published').length;
    const inReviewItems = articles.filter((a) => a.status === 'in_review').length;
    const publishedPoets = poets.filter((p) => p.status === 'published').length;
    const publishedFigures = figures.filter((f) => f.status === 'published').length;
    const publishedWorks = [...poetWorks, ...figureWorks].filter((w) => w.status === 'published').length;
    return {
      publishedArticles,
      publishedPoems,
      inReviewItems,
      publishedPoets,
      publishedFigures,
      publishedWorks,
    };
  }, [articles, poets, figures, poetWorks, figureWorks]);

  const selectedTotal = useMemo(() => {
    return (Object.keys(selectedSections) as ResetSectionKey[]).reduce((sum, key) => {
      return sum + (selectedSections[key] ? targets[key].length : 0);
    }, 0);
  }, [selectedSections, targets]);

  const handleDownloadBackup = () => {
    const nowIso = new Date().toISOString();
    const dateStamp = nowIso.slice(0, 10);
    const filename = `almasaha-drafts-backup-${dateStamp}.json`;

    const payload = {
      schema: 'almasaha.drafts_backup.v1',
      createdAt: nowIso,
      actorId,
      note: 'نسخة احتياطية قابلة للاستعادة لجميع المسودات المحددة فقط قبل التصفير. لا تمس المحتوى المنشور أو قيد المراجعة.',
      counts: {
        poemDrafts: selectedSections.poemDrafts ? targets.poemDrafts.length : 0,
        articleDrafts: selectedSections.articleDrafts ? targets.articleDrafts.length : 0,
        poetDrafts: selectedSections.poetDrafts ? targets.poetDrafts.length : 0,
        figureDrafts: selectedSections.figureDrafts ? targets.figureDrafts.length : 0,
        workDrafts: selectedSections.workDrafts ? targets.workDrafts.length : 0,
      },
      data: {
        poemDrafts: selectedSections.poemDrafts ? targets.poemDrafts : [],
        articleDrafts: selectedSections.articleDrafts ? targets.articleDrafts : [],
        poetDrafts: selectedSections.poetDrafts ? targets.poetDrafts : [],
        figureDrafts: selectedSections.figureDrafts ? targets.figureDrafts : [],
        workDrafts: selectedSections.workDrafts ? targets.workDrafts : [],
      },
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    const meta: BackupMeta = {
      createdAt: nowIso,
      filename,
      counts: payload.counts,
      total:
        payload.counts.poemDrafts +
        payload.counts.articleDrafts +
        payload.counts.poetDrafts +
        payload.counts.figureDrafts +
        payload.counts.workDrafts,
    };
    setLastBackupMeta(meta);
    try {
      localStorage.setItem(BACKUP_META_KEY, JSON.stringify(meta));
    } catch {
      // ignore storage quota errors; file download already succeeded
    }
    setBackupDownloaded(true);
  };

  const canExecute =
    !running &&
    !loading &&
    selectedTotal > 0 &&
    backupDownloaded &&
    confirmInput.trim() === CONFIRM_PHRASE;

  const handleExecuteReset = async () => {
    if (!canExecute) return;
    setRunning(true);
    setResultReport(null);
    const deleted: Record<ResetSectionKey, number> = {
      poemDrafts: 0,
      articleDrafts: 0,
      poetDrafts: 0,
      figureDrafts: 0,
      workDrafts: 0,
    };
    const failed: string[] = [];
    let done = 0;
    const total = selectedTotal;

    const runStep = async (label: string, key: ResetSectionKey, fn: () => Promise<void>) => {
      setProgress({ done, total, currentLabel: label });
      try {
        await fn();
        deleted[key] += 1;
      } catch (err) {
        failed.push(`${label}: ${err instanceof Error ? err.message : 'تعذّر الحذف'}`);
      } finally {
        done += 1;
        setProgress({ done, total, currentLabel: label });
      }
    };

    try {
      if (selectedSections.poemDrafts) {
        for (const item of targets.poemDrafts) {
          if (item.status !== 'draft') continue;
          await runStep(`مسودة قصيدة: ${item.title}`, 'poemDrafts', async () => {
            await deleteArticle(item.id, actorId);
          });
        }
      }
      if (selectedSections.articleDrafts) {
        for (const item of targets.articleDrafts) {
          if (item.status !== 'draft') continue;
          await runStep(`مسودة مقال: ${item.title}`, 'articleDrafts', async () => {
            await deleteArticle(item.id, actorId);
          });
        }
      }
      if (selectedSections.poetDrafts) {
        for (const item of targets.poetDrafts) {
          if (item.status !== 'draft') continue;
          await runStep(`مسودة شاعر: ${item.full_name}`, 'poetDrafts', async () => {
            await deletePoet(item.id);
          });
        }
      }
      if (selectedSections.figureDrafts) {
        for (const item of targets.figureDrafts) {
          if (item.status !== 'draft') continue;
          await runStep(`مسودة شخصية: ${item.full_name}`, 'figureDrafts', async () => {
            const res = await deleteStaffFigure(item.id);
            if (!res.ok) throw new Error(res.error || 'فشل الحذف');
          });
        }
      }
      if (selectedSections.workDrafts) {
        for (const item of targets.workDrafts) {
          if (item.status !== 'draft') continue;
          await runStep(`مسودة عمل: ${item.title}`, 'workDrafts', async () => {
            const res = await deleteOwnerWork(item.owner_type, item.id);
            if (!res.ok) throw new Error(res.error || 'فشل الحذف');
          });
        }
      }

      await onResetComplete();
      await loadSnapshot();
      setResultReport({
        deleted,
        failed,
        remainingDrafts: failed.length,
      });
      setConfirmInput('');
    } finally {
      setRunning(false);
    }
  };

  const sectionRows: Array<{
    key: ResetSectionKey;
    label: string;
    description: string;
    count: number;
  }> = [
    {
      key: 'poemDrafts',
      label: 'مسودات القصائد',
      description: 'حالة status = draft فقط · لا يشمل القصائد المنشورة أو قيد المراجعة.',
      count: targets.poemDrafts.length,
    },
    {
      key: 'articleDrafts',
      label: 'مسودات المقالات والأخبار',
      description: 'حالة status = draft فقط · لا يشمل المقالات المنشورة.',
      count: targets.articleDrafts.length,
    },
    {
      key: 'poetDrafts',
      label: 'مسودات الشعراء (اختياري)',
      description: 'ملفات الشعراء بحالة مسودة فقط · لا يحذف الشعراء المنشورين.',
      count: targets.poetDrafts.length,
    },
    {
      key: 'figureDrafts',
      label: 'مسودات الشخصيات (اختياري)',
      description: 'ملفات الشخصيات بحالة مسودة فقط · لا يحذف الشخصيات المنشورة.',
      count: targets.figureDrafts.length,
    },
    {
      key: 'workDrafts',
      label: 'مسودات الأعمال والمؤلفات (اختياري)',
      description: 'أعمال الشعراء والشخصيات بحالة مسودة فقط.',
      count: targets.workDrafts.length,
    },
  ];

  return (
    <AdminModal
      open={open}
      onClose={() => {
        if (!running) onClose();
      }}
      title="تصفير المسودات الحالية والبدء من جديد"
      description="أداة آمنة خاصة بالمؤسس والإدارة: تحذف المسودات المحددة فقط بعد تنزيل نسخة احتياطية كاملة قابلة للاستعادة."
      size="lg"
      footer={
        <>
          <AdminButton variant="secondary" onClick={onClose} disabled={running}>
            إغلاق
          </AdminButton>
          <AdminButton
            variant="danger"
            icon={<Trash2 className="w-3.5 h-3.5" />}
            disabled={!canExecute}
            loading={running}
            onClick={() => void handleExecuteReset()}
          >
            تنفيذ تصفير المسودات ({selectedTotal})
          </AdminButton>
        </>
      }
    >
      <div className="space-y-4">
        <AdminNotice
          tone="success"
          title="محتوى محمي لن يُمسّ إطلاقاً"
          description={
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 tabular-nums">
              <span>مقالات منشورة: {protectedCounts.publishedArticles}</span>
              <span>قصائد منشورة: {protectedCounts.publishedPoems}</span>
              <span>قيد المراجعة: {protectedCounts.inReviewItems}</span>
              <span>شعراء منشورون: {protectedCounts.publishedPoets}</span>
              <span>شخصيات منشورة: {protectedCounts.publishedFigures}</span>
              <span>أعمال منشورة: {protectedCounts.publishedWorks}</span>
              <span>مكتبة الوسائط والملفات المشتركة: محمية بالكامل</span>
            </div>
          }
        />

        {loadError && (
          <AdminNotice tone="warning" title="تنبيه عند القراءة" description={loadError} />
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-ink">1. حدد أقسام المسودات المطلوب تصفيرها</h4>
            <AdminButton
              variant="ghost"
              size="xs"
              icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
              onClick={() => void loadSnapshot()}
              disabled={loading || running}
            >
              تحديث الأعداد
            </AdminButton>
          </div>
          <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
            {sectionRows.map((row) => (
              <label
                key={row.key}
                className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-[var(--admin-glass-hover)] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <input
                    type="checkbox"
                    checked={selectedSections[row.key]}
                    disabled={running}
                    onChange={(e) => {
                      setBackupDownloaded(false);
                      setSelectedSections((prev) => ({ ...prev, [row.key]: e.target.checked }));
                    }}
                    className="mt-0.5 rounded border-divider accent-accent w-4 h-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-ink">{row.label}</p>
                    <p className="text-[11px] text-ink-muted leading-relaxed">{row.description}</p>
                  </div>
                </div>
                <span className="text-sm font-bold tabular-nums text-ink shrink-0">
                  {loading ? '—' : row.count}
                </span>
              </label>
            ))}
          </AdminSurface>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-ink">2. تنزيل النسخة الاحتياطية الإلزامية قبل الحذف</h4>
          <AdminSurface padding="sm" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <ArchiveRestore className="w-4 h-4 text-accent shrink-0" />
                <p className="text-xs font-semibold text-ink">
                  ملف JSON كامل لجميع المسودات المحددة ({selectedTotal} سجل)
                </p>
              </div>
              {lastBackupMeta && (
                <p className="text-[11px] text-ink-muted">
                  آخر نسخة احتياطية: {lastBackupMeta.filename} ({lastBackupMeta.total} سجل)
                </p>
              )}
            </div>
            <AdminButton
              variant={backupDownloaded ? 'success' : 'primary'}
              size="sm"
              icon={backupDownloaded ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Download className="w-3.5 h-3.5" />}
              disabled={selectedTotal === 0 || running}
              onClick={handleDownloadBackup}
            >
              {backupDownloaded ? 'تم تنزيل النسخة الاحتياطية' : 'تنزيل نسخة احتياطية الآن'}
            </AdminButton>
          </AdminSurface>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-ink">3. التأكيد النهائي الصريح</h4>
          <AdminSurface padding="sm" className="space-y-2">
            <p className="text-[11.5px] text-ink-secondary leading-relaxed">
              للموافقة على حذف <strong className="tabular-nums text-ink">{selectedTotal}</strong> مسودة محددة فقط (مع بقاء جميع المنشورات وقيد المراجعة والوسائط دون أي تغيير)، اكتب العبارة التالية:
              <span className="font-bold text-rose-700 dark:text-rose-300 mx-1">{CONFIRM_PHRASE}</span>
            </p>
            <input
              type="text"
              value={confirmInput}
              disabled={!backupDownloaded || running || selectedTotal === 0}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={backupDownloaded ? CONFIRM_PHRASE : 'نزّل النسخة الاحتياطية أولاً لتفعيل التأكيد'}
              className="w-full h-10 px-3.5 rounded-xl border border-[var(--admin-glass-border)] bg-[var(--admin-input-bg)] text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-rose-500/35 disabled:opacity-50"
            />
          </AdminSurface>
        </div>

        {running && (
          <AdminSurface padding="sm" className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-ink truncate">{progress.currentLabel || 'جارٍ التصفير...'}</span>
              <span className="tabular-nums font-bold text-accent">
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-rose-600 transition-[width] duration-200"
                style={{ width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%` }}
              />
            </div>
          </AdminSurface>
        )}

        {resultReport && (
          <AdminNotice
            tone={resultReport.failed.length > 0 ? 'warning' : 'success'}
            title={
              resultReport.failed.length > 0
                ? 'اكتمل التصفير مع وجود أخطاء جزئية'
                : 'تم تصفير المسودات المحددة بنجاح'
            }
            description={
              <div className="space-y-1.5 mt-1">
                <div className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                  <span>قصائد حُذفت: {resultReport.deleted.poemDrafts}</span>
                  <span>مقالات حُذفت: {resultReport.deleted.articleDrafts}</span>
                  <span>شعراء حُذفوا: {resultReport.deleted.poetDrafts}</span>
                  <span>شخصيات حُذفت: {resultReport.deleted.figureDrafts}</span>
                  <span>أعمال حُذفت: {resultReport.deleted.workDrafts}</span>
                </div>
                <div className="flex items-center gap-2">
                  <AdminStatusLabel
                    tone={resultReport.remainingDrafts === 0 ? 'success' : 'warning'}
                    label={
                      resultReport.remainingDrafts === 0
                        ? 'عدد المسودات المحددة المتبقية الآن: 0'
                        : `تعذّر حذف ${resultReport.remainingDrafts} سجل`
                    }
                  />
                </div>
                {resultReport.failed.length > 0 && (
                  <ul className="list-disc pr-4 text-[11px] space-y-0.5">
                    {resultReport.failed.slice(0, 5).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                )}
              </div>
            }
          />
        )}

        <div className="flex items-start gap-2 text-[11px] text-ink-muted">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <p>
            لا تقوم هذه الأداة بإسقاط أي جدول أو مسح قاعدة البيانات؛ بل تحذف السجلات التي حالتها{' '}
            <code className="px-1 rounded bg-[var(--admin-subtle-bg)]">draft</code> فقط عبر مسارات الحذف المحمية بصلاحيات الإدارة.
          </p>
        </div>
        {selectedTotal === 0 && !loading && (
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
            <span>لا توجد مسودات حالية ضمن الأقسام المحددة.</span>
          </div>
        )}
      </div>
    </AdminModal>
  );
}
