import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileJson,
  Loader2,
  RefreshCw,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import type { Article, Category } from '../../types/database';
import type { PoetRecord } from '../../lib/poetsConfig';
import {
  executeBulkPoetryImport,
  parseBulkPoetryJson,
  type BulkDuplicatePolicy,
  type BulkImportProgress,
  type BulkImportReport,
  type BulkPoetryParseResult,
} from '../../lib/bulkPoetryLibraryImport';
import { fetchAdminArticles, saveArticle } from '../../services/adminService';
import { fetchCategories } from '../../services/contentService';
import { createPoet, fetchStaffPoets, updatePoet } from '../../services/poetsService';

interface BulkPoetryLibraryImporterModalProps {
  open: boolean;
  onClose: () => void;
  existingPoems: Article[];
  onCompleted: () => void;
}

const PREVIEW_POETS_STEP = 40;
const PREVIEW_POEMS_PER_POET = 25;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BulkPoetryLibraryImporterModal: React.FC<BulkPoetryLibraryImporterModalProps> = ({
  open,
  onClose,
  existingPoems,
  onCompleted,
}) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loadingContext, setLoadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [existingPoets, setExistingPoets] = useState<PoetRecord[]>([]);
  const [existingArticles, setExistingArticles] = useState<Article[]>(existingPoems);
  const [categories, setCategories] = useState<Category[]>([]);

  const [fileName, setFileName] = useState<string | null>(null);
  const [fileSize, setFileSize] = useState<number>(0);
  const [rawJson, setRawJson] = useState<string | null>(null);
  const [readingFile, setReadingFile] = useState(false);

  const [duplicatePolicy, setDuplicatePolicy] = useState<BulkDuplicatePolicy>('skip');
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);
  const [expandedPoetKeys, setExpandedPoetKeys] = useState<Set<string>>(() => new Set());
  const [visiblePoetsLimit, setVisiblePoetsLimit] = useState(PREVIEW_POETS_STEP);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(() => new Set());

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<BulkImportProgress | null>(null);
  const [report, setReport] = useState<BulkImportReport | null>(null);

  const loadExistingContext = useCallback(async () => {
    setLoadingContext(true);
    setContextError(null);
    try {
      const [poetsRes, articlesRes, catsRes] = await Promise.allSettled([
        fetchStaffPoets(),
        fetchAdminArticles(),
        fetchCategories(true),
      ]);

      const issues: string[] = [];

      if (poetsRes.status === 'fulfilled') {
        setExistingPoets(poetsRes.value.poets || []);
        if (poetsRes.value.migrationRequired) {
          issues.push('جدول الشعراء يحتاج ترحيل قاعدة البيانات — قد لا تُربط ملفات الشعراء.');
        }
      } else {
        issues.push('تعذّر تحميل سجل الشعراء الحالي لفحص التكرار.');
      }

      if (articlesRes.status === 'fulfilled') {
        setExistingArticles(articlesRes.value || existingPoems);
      } else {
        setExistingArticles(existingPoems);
        issues.push('تعذّر تحديث قائمة القصائد من الخادم؛ سيتم فحص التكرار بالبيانات المحمّلة حالياً.');
      }

      if (catsRes.status === 'fulfilled') {
        setCategories(catsRes.value || []);
      } else {
        issues.push('تعذّر تحميل التصنيفات؛ تأكد من توفر تصنيفي «poetry» و«iraqi-popular-poetry».');
      }

      if (issues.length > 0) {
        setContextError(issues.join(' '));
      }
    } finally {
      setLoadingContext(false);
    }
  }, [existingPoems]);

  useEffect(() => {
    if (!open) return;
    setReport(null);
    setProgress(null);
    setOverwriteConfirmed(false);
    setDuplicatePolicy('skip');
    setVisiblePoetsLimit(PREVIEW_POETS_STEP);
    void loadExistingContext();
  }, [open, loadExistingContext]);

  const parseResult: BulkPoetryParseResult | null = useMemo(() => {
    if (rawJson === null) return null;
    return parseBulkPoetryJson(rawJson, {
      existingPoets,
      existingArticles,
    });
  }, [rawJson, existingPoets, existingArticles]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      toast('يرجى اختيار ملف بامتداد .json فقط.', 'error');
      e.target.value = '';
      return;
    }

    setReadingFile(true);
    setReport(null);
    setProgress(null);
    setExpandedPoetKeys(new Set());
    setBrokenImages(new Set());
    setVisiblePoetsLimit(PREVIEW_POETS_STEP);

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      setFileName(file.name);
      setFileSize(file.size);
      setRawJson(text);
      setReadingFile(false);
    };
    reader.onerror = () => {
      setReadingFile(false);
      toast('تعذّرت قراءة ملف JSON من الجهاز.', 'error');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const resetSelectedFile = () => {
    if (running) return;
    setFileName(null);
    setFileSize(0);
    setRawJson(null);
    setReport(null);
    setProgress(null);
    setExpandedPoetKeys(new Set());
    setOverwriteConfirmed(false);
    setDuplicatePolicy('skip');
  };

  const togglePoetExpanded = (key: string) => {
    setExpandedPoetKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const canStartImport =
    Boolean(parseResult?.ok) &&
    Boolean(user?.id) &&
    !running &&
    !readingFile &&
    !loadingContext &&
    (duplicatePolicy === 'skip' || overwriteConfirmed);

  const handleStartImport = async () => {
    if (!parseResult || !parseResult.ok || !user?.id) return;
    if (duplicatePolicy === 'update' && !overwriteConfirmed) {
      toast('يجب تأكيد خيار تحديث البيانات المكررة قبل البدء.', 'error');
      return;
    }

    setRunning(true);
    setReport(null);
    setProgress({
      phase: 'poets',
      processed: 0,
      total: parseResult.summary.totalPoets + parseResult.summary.totalPoems,
      currentLabel: 'جاري تجهيز الاستيراد...',
      percent: 0,
    });

    try {
      const res = await executeBulkPoetryImport({
        poets: parseResult.poets,
        categories,
        actorId: user.id,
        duplicatePolicy,
        allowOverwriteConfirmed: overwriteConfirmed,
        chunkSize: 5,
        onProgress: setProgress,
        deps: {
          createPoet: (payload) => createPoet(payload),
          updatePoet: (id, patch) => updatePoet(id, patch),
          savePoem: (payload) => saveArticle(payload),
        },
      });
      setReport(res);
      onCompleted();
      const summaryMsg = `اكتمل الاستيراد: أُضيف ${res.poetsAdded} شاعر و${res.poemsAdded} قصيدة${
        res.poemsUpdated + res.poetsUpdated > 0
          ? ` · حُدّث ${res.poetsUpdated} شاعر و${res.poemsUpdated} قصيدة`
          : ''
      }${res.poemsFailed + res.poetsFailed > 0 ? ` · فشل ${res.poetsFailed + res.poemsFailed}` : ''}`;
      toast(summaryMsg, res.poetsFailed + res.poemsFailed > 0 ? 'info' : 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء الاستيراد.', 'error');
    } finally {
      setRunning(false);
    }
  };

  if (!open) return null;

  const displayedPoets = parseResult ? parseResult.poets.slice(0, visiblePoetsLimit) : [];
  const hasDuplicates =
    (parseResult?.summary.duplicatePoets || 0) + (parseResult?.summary.duplicatePoems || 0) > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-poetry-import-title"
    >
      <div className="bg-surface border border-[var(--border-hairline)] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-[var(--border-hairline)] shrink-0">
          <div className="space-y-1">
            <h2
              id="bulk-poetry-import-title"
              className="text-base font-bold text-ink flex items-center gap-2"
            >
              <FileJson className="w-5 h-5 text-accent" />
              <span>استيراد جماعي للشعراء والقصائد</span>
            </h2>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              استورد ملف JSON واحداً يضم عدة شعراء ودواوينهم وقصائدهم مباشرة إلى نظام الشعر الحالي
              كمسودات كاملة، مع الحفاظ التام على التشكيل وفواصل الأسطر والحروف العراقية (گ، چ، ژ، پ).
            </p>
          </div>
          <button
            type="button"
            disabled={running}
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-1.5 text-ink-muted hover:text-ink hairline cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Context status */}
          {(loadingContext || contextError) && (
            <div
              className={`flex items-start justify-between gap-2 px-3 py-2 text-[11px] border ${
                contextError
                  ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300/70 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                  : 'bg-canvas hairline text-ink-muted'
              }`}
            >
              <div className="flex items-start gap-2">
                {loadingContext ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                )}
                <span>
                  {loadingContext
                    ? 'جاري تحميل الشعراء والقصائد والتصنيفات الحالية لفحص التكرار...'
                    : contextError}
                </span>
              </div>
              {!loadingContext && contextError && (
                <button
                  type="button"
                  onClick={() => void loadExistingContext()}
                  className="inline-flex items-center gap-1 font-semibold hover:underline shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>إعادة المحاولة</span>
                </button>
              )}
            </div>
          )}

          {/* File picker */}
          <div className="p-4 bg-canvas hairline flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-bold text-ink">
                {fileName ? `الملف المختار: ${fileName}` : 'اختر ملف JSON من جهازك'}
              </p>
              <p className="text-[11px] text-ink-muted">
                {fileName
                  ? `الحجم: ${formatBytes(fileSize)} — يمكنك معاينة المحتوى وفحص الأخطاء والتكرار قبل التنفيذ.`
                  : 'يدعم بنية { "poets": [ { "name", "era", "biography", "image", "diwans", "poems": [...] } ] } والمصفوفات المنظّمة أو المسطّحة.'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {fileName && !running && (
                <button
                  type="button"
                  onClick={resetSelectedFile}
                  className="px-3 py-1.5 text-xs font-semibold hairline text-ink-muted hover:text-ink cursor-pointer"
                >
                  مسح
                </button>
              )}
              <button
                type="button"
                disabled={running || readingFile}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {readingFile ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{fileName ? 'اختيار ملف آخر' : 'اختيار ملف .json'}</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Progress Bar */}
          {running && progress && (
            <div className="p-4 bg-canvas hairline space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-ink flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-accent animate-spin" />
                  <span>
                    {progress.phase === 'poets'
                      ? 'المرحلة 1/2: تجهيز وربط الشعراء'
                      : progress.phase === 'poems'
                        ? 'المرحلة 2/2: حفظ القصائد'
                        : 'اكتمل التنفيذ'}
                  </span>
                </span>
                <span className="font-mono text-ink-secondary">
                  {progress.percent}% ({progress.processed}/{progress.total})
                </span>
              </div>
              <div className="w-full h-2 bg-surface-subtle overflow-hidden">
                <div
                  className="h-full bg-accent transition-all duration-150"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <p className="text-[11px] text-ink-muted truncate">{progress.currentLabel}</p>
            </div>
          )}

          {/* Post-Import Report */}
          {report && (
            <div className="p-4 border border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تقرير ما بعد الاستيراد</span>
                </h3>
                <span className="text-[11px] text-ink-muted font-mono">
                  {(report.durationMs / 1000).toFixed(2)}s
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                <div className="bg-surface hairline p-2.5">
                  <div className="font-bold text-base text-emerald-700 dark:text-emerald-300">
                    {report.poetsAdded} / {report.poemsAdded}
                  </div>
                  <div className="text-[10px] text-ink-muted">مضاف (شعراء / قصائد)</div>
                </div>
                <div className="bg-surface hairline p-2.5">
                  <div className="font-bold text-base text-blue-700 dark:text-blue-300">
                    {report.poetsUpdated} / {report.poemsUpdated}
                  </div>
                  <div className="text-[10px] text-ink-muted">محدّث (شعراء / قصائد)</div>
                </div>
                <div className="bg-surface hairline p-2.5">
                  <div className="font-bold text-base text-amber-700 dark:text-amber-300">
                    {report.poetsSkipped} / {report.poemsSkipped}
                  </div>
                  <div className="text-[10px] text-ink-muted">متخطّى (شعراء / قصائد)</div>
                </div>
                <div className="bg-surface hairline p-2.5">
                  <div className="font-bold text-base text-rose-700 dark:text-rose-300">
                    {report.poetsFailed} / {report.poemsFailed}
                  </div>
                  <div className="text-[10px] text-ink-muted">فشل (شعراء / قصائد)</div>
                </div>
              </div>

              {report.missingCategories.length > 0 && (
                <p className="text-[11px] text-amber-800 dark:text-amber-300">
                  ملاحظة: لم يُعثر على التصنيفات التالية في قاعدة البيانات:{' '}
                  <code className="font-mono">{report.missingCategories.join(', ')}</code>. تم حفظ
                  القصائد كمسودات دون تصنيف.
                </p>
              )}

              {report.errors.length > 0 && (
                <div className="p-2.5 bg-surface hairline max-h-40 overflow-y-auto space-y-1 text-[11px]">
                  <p className="font-bold text-rose-700 dark:text-rose-300">
                    العناصر التي تعذّر حفظها ({report.errors.length}):
                  </p>
                  {report.errors.map((err, i) => (
                    <p key={i} className="text-ink-secondary">
                      <code className="font-mono text-rose-700 dark:text-rose-300">{err.path}</code>{' '}
                      — <strong>{err.label}</strong>: {err.message}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Parsed Summary, Validation, Policy & Preview */}
          {parseResult && !report && (
            <>
              {/* Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                <div className="bg-canvas hairline p-2.5">
                  <div className="font-bold text-base text-ink">{parseResult.summary.totalPoets}</div>
                  <div className="text-[10px] text-ink-muted">
                    شعراء ({parseResult.summary.newPoets} جديد · {parseResult.summary.duplicatePoets}{' '}
                    مكرر)
                  </div>
                </div>
                <div className="bg-canvas hairline p-2.5">
                  <div className="font-bold text-base text-ink">
                    {parseResult.summary.totalDiwans}
                  </div>
                  <div className="text-[10px] text-ink-muted">دواوين</div>
                </div>
                <div className="bg-canvas hairline p-2.5">
                  <div className="font-bold text-base text-ink">{parseResult.summary.totalPoems}</div>
                  <div className="text-[10px] text-ink-muted">
                    قصائد ({parseResult.summary.newPoems} جديدة ·{' '}
                    {parseResult.summary.duplicatePoems} مكررة)
                  </div>
                </div>
                <div className="bg-canvas hairline p-2.5">
                  <div
                    className={`font-bold text-base ${
                      parseResult.summary.errorCount > 0
                        ? 'text-rose-700 dark:text-rose-300'
                        : 'text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {parseResult.summary.errorCount}
                  </div>
                  <div className="text-[10px] text-ink-muted">أخطاء</div>
                </div>
                <div className="bg-canvas hairline p-2.5 col-span-2 sm:col-span-1">
                  <div
                    className={`font-bold text-base ${
                      parseResult.summary.warningCount > 0
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-ink-muted'
                    }`}
                  >
                    {parseResult.summary.warningCount}
                  </div>
                  <div className="text-[10px] text-ink-muted">تحذيرات</div>
                </div>
              </div>

              {/* Validation Errors */}
              {parseResult.errors.length > 0 && (
                <div className="p-3 border border-rose-300/80 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/20 space-y-1.5 text-[11px]">
                  <p className="font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      أخطاء التحقق في الملف ({parseResult.errors.length}) — لن تُستورد العناصر غير
                      الصالحة:
                    </span>
                  </p>
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                    {parseResult.errors.slice(0, 100).map((issue, idx) => (
                      <p key={idx} className="text-rose-900 dark:text-rose-200">
                        <code className="font-mono bg-rose-100/80 dark:bg-rose-900/40 px-1 py-0.5">
                          {issue.path}
                        </code>{' '}
                        — {issue.message}
                      </p>
                    ))}
                    {parseResult.errors.length > 100 && (
                      <p className="text-ink-muted">
                        ... و{parseResult.errors.length - 100} خطأ إضافي.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Validation Warnings */}
              {parseResult.warnings.length > 0 && (
                <div className="p-3 border border-amber-300/70 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20 space-y-1 text-[11px]">
                  <p className="font-bold text-amber-800 dark:text-amber-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>تحذيرات ({parseResult.warnings.length}):</span>
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-0.5 pr-1">
                    {parseResult.warnings.slice(0, 60).map((issue, idx) => (
                      <p key={idx} className="text-amber-900 dark:text-amber-200">
                        <code className="font-mono">{issue.path}</code> — {issue.message}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Duplicate Policy */}
              {parseResult.ok && (
                <div className="p-3.5 bg-canvas hairline space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-ink">سياسة التعامل مع العناصر المكررة</p>
                    {hasDuplicates && (
                      <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        تم اكتشاف {parseResult.summary.duplicatePoets} شاعر و
                        {parseResult.summary.duplicatePoems} قصيدة مكررة
                      </span>
                    )}
                  </div>
                  <div className="space-y-2 text-xs">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="bulk-dup-policy"
                        checked={duplicatePolicy === 'skip'}
                        onChange={() => {
                          setDuplicatePolicy('skip');
                          setOverwriteConfirmed(false);
                        }}
                        className="mt-1 accent-accent"
                      />
                      <span>
                        <strong className="text-ink">تخطي المكرر (الافتراضي — آمن)</strong>
                        <span className="block text-[11px] text-ink-muted">
                          تُحفظ البيانات الجديدة فقط، ولا يُعدّل أو يُستبدل أي شاعر أو قصيدة مسجّلة
                          مسبقاً.
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="bulk-dup-policy"
                        checked={duplicatePolicy === 'update'}
                        onChange={() => setDuplicatePolicy('update')}
                        className="mt-1 accent-accent"
                      />
                      <span>
                        <strong className="text-ink">تحديث البيانات الموجودة للمكرر</strong>
                        <span className="block text-[11px] text-ink-muted">
                          يحدّث حقول الشعراء والقصائد المطابقة في النظام الحالي ببيانات الملف الجديد.
                        </span>
                      </span>
                    </label>
                    {duplicatePolicy === 'update' && (
                      <label className="flex items-start gap-2 p-2.5 border border-amber-300/80 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overwriteConfirmed}
                          onChange={(e) => setOverwriteConfirmed(e.target.checked)}
                          className="mt-0.5 accent-accent"
                        />
                        <span className="text-amber-900 dark:text-amber-200 font-semibold">
                          أؤكد صراحةً موافقتي على تحديث واستبدال بيانات الشعراء والقصائد المكررة في
                          قاعدة البيانات الحالية.
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Preview List grouped by Poet */}
              {parseResult.poets.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-ink-muted">
                    <span className="font-bold text-ink">
                      معاينة البيانات قبل الاستيراد ({parseResult.poets.length} شاعر ·{' '}
                      {parseResult.summary.totalPoems} قصيدة)
                    </span>
                    <span>اضغط على أي شاعر لعرض قصائده</span>
                  </div>

                  <div className="divide-y divide-[var(--border-hairline)] hairline bg-canvas max-h-80 overflow-y-auto">
                    {displayedPoets.map((poet) => {
                      const poetKey = `${poet.path}:${poet.id}`;
                      const isExpanded = expandedPoetKeys.has(poetKey);
                      const showImage = Boolean(poet.image) && !brokenImages.has(poet.image);
                      const visiblePoems = poet.poems.slice(0, PREVIEW_POEMS_PER_POET);

                      return (
                        <div key={poetKey} className="p-3 space-y-2 text-xs">
                          <button
                            type="button"
                            onClick={() => togglePoetExpanded(poetKey)}
                            className="w-full flex items-start justify-between gap-3 text-right cursor-pointer"
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              {showImage ? (
                                <img
                                  src={poet.image}
                                  alt={poet.name}
                                  onError={() =>
                                    setBrokenImages((prev) => new Set(prev).add(poet.image))
                                  }
                                  className="w-9 h-9 object-cover hairline shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 bg-surface-subtle hairline flex items-center justify-center shrink-0">
                                  <User className="w-4 h-4 text-ink-muted" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-ink">{poet.name}</span>
                                  <span className="text-[10px] text-ink-muted">
                                    {poet.era}
                                    {poet.yearsLabel ? ` · ${poet.yearsLabel}` : ''}
                                    {poet.country && poet.country !== 'غير محدد'
                                      ? ` · ${poet.country}`
                                      : ''}
                                  </span>
                                  {poet.isDuplicate ? (
                                    <span className="text-[10px] px-1.5 py-0.5 border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200">
                                      مكرر
                                    </span>
                                  ) : (
                                    <span className="text-[10px] px-1.5 py-0.5 border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-800 dark:text-emerald-200">
                                      جديد
                                    </span>
                                  )}
                                </div>
                                {poet.shortBio && (
                                  <p className="text-[11px] text-ink-muted line-clamp-1">
                                    {poet.shortBio}
                                  </p>
                                )}
                                {poet.duplicateReason && (
                                  <p className="text-[10px] text-amber-700 dark:text-amber-300">
                                    {poet.duplicateReason}
                                  </p>
                                )}
                                {poet.diwans.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pt-0.5">
                                    {poet.diwans.slice(0, 6).map((dw, di) => (
                                      <span
                                        key={di}
                                        className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 bg-surface hairline text-ink-secondary"
                                      >
                                        <BookOpen className="w-2.5 h-2.5 text-accent" />
                                        {dw}
                                      </span>
                                    ))}
                                    {poet.diwans.length > 6 && (
                                      <span className="text-[10px] text-ink-muted">
                                        +{poet.diwans.length - 6} ديوان
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0 text-[11px] text-ink-muted">
                              <span>{poet.poems.length} قصيدة</span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                          </button>

                          {isExpanded && poet.poems.length > 0 && (
                            <div className="mr-11 border-r border-[var(--border-hairline)] pr-3 space-y-1.5 pt-1">
                              {visiblePoems.map((pm) => {
                                const lineCount = pm.text
                                  ? pm.text.split('\n').filter((l) => l.trim()).length
                                  : 0;
                                return (
                                  <div
                                    key={`${pm.path}:${pm.slug}`}
                                    className="p-2 bg-surface hairline flex flex-wrap items-center justify-between gap-2 text-[11px]"
                                  >
                                    <div className="min-w-0 flex-1 space-y-0.5">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-semibold text-ink">{pm.title}</span>
                                        {pm.isDuplicate ? (
                                          <span className="text-[10px] px-1 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200">
                                            مكررة
                                          </span>
                                        ) : (
                                          <span className="text-[10px] px-1 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                                            جديدة
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-ink-muted">
                                        {[
                                          pm.diwan ? `الديوان: ${pm.diwan}` : '',
                                          pm.type,
                                          pm.meter ? `البحر: ${pm.meter}` : '',
                                          pm.rhyme ? `القافية: ${pm.rhyme}` : '',
                                          pm.purpose ? `الغرض: ${pm.purpose}` : '',
                                          `${lineCount} سطر`,
                                        ]
                                          .filter(Boolean)
                                          .join(' · ')}
                                      </p>
                                      {pm.duplicateReason && (
                                        <p className="text-[10px] text-amber-700 dark:text-amber-300">
                                          {pm.duplicateReason}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                              {poet.poems.length > PREVIEW_POEMS_PER_POET && (
                                <p className="text-[10px] text-ink-muted">
                                  تُعرض أول {PREVIEW_POEMS_PER_POET} قصيدة في المعاينة؛ ستُستورد جميع
                                  القصائد ({poet.poems.length}).
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {parseResult.poets.length > visiblePoetsLimit && (
                    <button
                      type="button"
                      onClick={() => setVisiblePoetsLimit((prev) => prev + PREVIEW_POETS_STEP)}
                      className="w-full py-2 text-xs font-semibold hairline text-accent hover:bg-canvas cursor-pointer"
                    >
                      عرض المزيد من الشعراء ({parseResult.poets.length - visiblePoetsLimit} متبقٍ)
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-[var(--border-hairline)] shrink-0 bg-canvas">
          <p className="text-[11px] text-ink-muted">
            {report
              ? 'تمت المعالجة بأمان دون تعديل ملفات المكتبة الأساسية أو البيانات القديمة.'
              : 'تُحفظ جميع القصائد كمسودات (draft) مرتبطة بمعرّف الشاعر دون نشر تلقائي.'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={running}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold hairline text-ink hover:border-accent cursor-pointer disabled:opacity-40"
            >
              {report ? 'إغلاق' : 'إلغاء'}
            </button>
            {!report && (
              <button
                type="button"
                disabled={!canStartImport}
                onClick={() => void handleStartImport()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-45"
              >
                {running ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>
                  {running
                    ? 'جاري الاستيراد...'
                    : parseResult?.ok
                      ? `تنفيذ الاستيراد (${parseResult.summary.totalPoets} شاعر · ${parseResult.summary.totalPoems} قصيدة)`
                      : 'تنفيذ الاستيراد'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
