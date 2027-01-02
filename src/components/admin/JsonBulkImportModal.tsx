import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  getExactJsonTemplate,
  parseFiguresJsonImport,
  parsePoetsJsonImport,
  type BulkImportParseResult,
  type JsonImportKind,
  type ParsedImportRow,
  type PoetImportPayload,
} from '../../lib/encyclopediaJsonImport';
import type { FigureRecord } from '../../lib/figuresConfig';
import type { PoetRecord } from '../../lib/poetsConfig';
import {
  createStaffFigure,
  updateStaffFigure,
  type SaveFigurePayload,
} from '../../services/encyclopediaService';
import { createPoet, updatePoet } from '../../services/poetsService';
import { AdminAvatar, AdminButton, AdminModal, AdminNotice, AdminStatCard } from './ui/AdminUI';

interface JsonBulkImportModalProps {
  kind: JsonImportKind;
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
  existingFigures?: FigureRecord[];
  existingPoets?: PoetRecord[];
}

interface ImportRowOutcome {
  index: number;
  name: string;
  action: 'added' | 'updated' | 'skipped_duplicate' | 'skipped_invalid' | 'failed';
  reason: string;
}

interface ImportSummary {
  added: number;
  updated: number;
  skippedDuplicate: number;
  skippedInvalid: number;
  failed: number;
  details: ImportRowOutcome[];
}

const PREVIEW_LIMIT = 200;

export function JsonBulkImportModal({
  kind,
  open,
  onClose,
  onImported,
  existingFigures = [],
  existingPoets = [],
}: JsonBulkImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [parseResult, setParseResult] = useState<
    BulkImportParseResult<SaveFigurePayload | PoetImportPayload> | null
  >(null);
  const [overwriteExisting, setOverwriteExisting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; currentName: string }>({
    done: 0,
    total: 0,
    currentName: '',
  });
  const [summary, setSummary] = useState<ImportSummary | null>(null);

  const isFigures = kind === 'figures';
  const sectionLabel = isFigures ? 'الشخصيات' : 'الشعراء';

  const resetState = () => {
    setFileName('');
    setParseResult(null);
    setOverwriteExisting(false);
    setProgress({ done: 0, total: 0, currentName: '' });
    setSummary(null);
    setDragging(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (importing) return;
    resetState();
    onClose();
  };

  const processFile = async (file: File) => {
    setSummary(null);
    setOverwriteExisting(false);
    setFileName(file.name);

    if (!file.name.toLowerCase().endsWith('.json') && file.type && !file.type.includes('json')) {
      setParseResult({
        ok: false,
        parseError: 'يرجى اختيار ملف بصيغة JSON (.json).',
        totalCount: 0,
        readyCount: 0,
        duplicateExistingCount: 0,
        duplicateInFileCount: 0,
        invalidCount: 0,
        unknownKeysSummary: [],
        rows: [],
      });
      return;
    }

    try {
      const rawText = await file.text();
      const parsed = isFigures
        ? parseFiguresJsonImport(rawText, existingFigures)
        : parsePoetsJsonImport(rawText, existingPoets);
      setParseResult(parsed);
    } catch {
      setParseResult({
        ok: false,
        parseError: 'تعذّرت قراءة الملف من الجهاز. تأكد من ترميز UTF-8 وصلاحية الملف.',
        totalCount: 0,
        readyCount: 0,
        duplicateExistingCount: 0,
        duplicateInFileCount: 0,
        invalidCount: 0,
        unknownKeysSummary: [],
        rows: [],
      });
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleDownloadTemplate = () => {
    const content = getExactJsonTemplate(kind);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = isFigures ? 'almasaha-figures-template.json' : 'almasaha-poets-template.json';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const actionableCount = useMemo(() => {
    if (!parseResult || !parseResult.ok) return 0;
    return (
      parseResult.readyCount + (overwriteExisting ? parseResult.duplicateExistingCount : 0)
    );
  }, [parseResult, overwriteExisting]);

  const handleConfirmImport = async () => {
    if (!parseResult || !parseResult.ok || importing || actionableCount === 0) return;

    setImporting(true);
    setSummary(null);

    const rows = parseResult.rows;
    const result: ImportSummary = {
      added: 0,
      updated: 0,
      skippedDuplicate: 0,
      skippedInvalid: 0,
      failed: 0,
      details: [],
    };

    setProgress({ done: 0, total: rows.length, currentName: '' });

    try {
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        setProgress({ done: i, total: rows.length, currentName: row.displayName });

        if (row.status === 'invalid' || !row.payload) {
          result.skippedInvalid++;
          result.details.push({
            index: row.index,
            name: row.displayName,
            action: 'skipped_invalid',
            reason: row.errors.join(' · ') || 'سجل غير صالح.',
          });
          setProgress({ done: i + 1, total: rows.length, currentName: row.displayName });
          continue;
        }

        if (row.status === 'duplicate_in_file') {
          result.skippedDuplicate++;
          result.details.push({
            index: row.index,
            name: row.displayName,
            action: 'skipped_duplicate',
            reason: row.duplicateTarget?.reason || 'مكرر داخل الملف.',
          });
          setProgress({ done: i + 1, total: rows.length, currentName: row.displayName });
          continue;
        }

        if (row.status === 'duplicate_existing') {
          if (!overwriteExisting || !row.duplicateTarget?.id) {
            result.skippedDuplicate++;
            result.details.push({
              index: row.index,
              name: row.displayName,
              action: 'skipped_duplicate',
              reason: row.duplicateTarget?.reason || 'موجود مسبقاً في النظام.',
            });
            setProgress({ done: i + 1, total: rows.length, currentName: row.displayName });
            continue;
          }

          try {
            if (isFigures) {
              const res = await updateStaffFigure(
                row.duplicateTarget.id,
                row.payload as SaveFigurePayload
              );
              if (res.ok) {
                result.updated++;
                result.details.push({
                  index: row.index,
                  name: row.displayName,
                  action: 'updated',
                  reason: `تم تحديث السجل الموجود «${row.duplicateTarget.name}».`,
                });
              } else {
                result.failed++;
                result.details.push({
                  index: row.index,
                  name: row.displayName,
                  action: 'failed',
                  reason: res.error || 'تعذّر تحديث السجل الموجود.',
                });
              }
            } else {
              await updatePoet(row.duplicateTarget.id, row.payload as Partial<PoetRecord>);
              result.updated++;
              result.details.push({
                index: row.index,
                name: row.displayName,
                action: 'updated',
                reason: `تم تحديث السجل الموجود «${row.duplicateTarget.name}».`,
              });
            }
          } catch (err) {
            result.failed++;
            result.details.push({
              index: row.index,
              name: row.displayName,
              action: 'failed',
              reason: err instanceof Error ? err.message : 'تعذّر تحديث السجل الموجود.',
            });
          }

          setProgress({ done: i + 1, total: rows.length, currentName: row.displayName });
          continue;
        }

        // Ready record -> create using existing API without forcing duplicates
        try {
          if (isFigures) {
            const res = await createStaffFigure(row.payload as SaveFigurePayload);
            if (res.ok) {
              result.added++;
              result.details.push({
                index: row.index,
                name: row.displayName,
                action: 'added',
                reason: 'تمت الإضافة بنجاح.',
              });
            } else if (res.error && res.error.includes('مسجّل')) {
              result.skippedDuplicate++;
              result.details.push({
                index: row.index,
                name: row.displayName,
                action: 'skipped_duplicate',
                reason: res.error,
              });
            } else {
              result.failed++;
              result.details.push({
                index: row.index,
                name: row.displayName,
                action: 'failed',
                reason: res.error || 'تعذّر حفظ السجل.',
              });
            }
          } else {
            await createPoet(row.payload as PoetImportPayload);
            result.added++;
            result.details.push({
              index: row.index,
              name: row.displayName,
              action: 'added',
              reason: 'تمت الإضافة بنجاح.',
            });
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'تعذّر حفظ السجل.';
          if (msg.includes('مشابه') || msg.includes('مسجّل مسبقاً') || msg.includes('409')) {
            result.skippedDuplicate++;
            result.details.push({
              index: row.index,
              name: row.displayName,
              action: 'skipped_duplicate',
              reason: msg,
            });
          } else {
            result.failed++;
            result.details.push({
              index: row.index,
              name: row.displayName,
              action: 'failed',
              reason: msg,
            });
          }
        }

        setProgress({ done: i + 1, total: rows.length, currentName: row.displayName });
      }

      setSummary(result);
      if (result.added > 0 || result.updated > 0) {
        await onImported();
      }
    } finally {
      setImporting(false);
    }
  };

  const renderRowBadge = (row: ParsedImportRow<SaveFigurePayload | PoetImportPayload>) => {
    if (row.status === 'ready') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          جديد
        </span>
      );
    }
    if (row.status === 'duplicate_existing') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-500/12 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-3 h-3" />
          {overwriteExisting ? 'موجود (سيُحدّث)' : 'مكرر في النظام'}
        </span>
      );
    }
    if (row.status === 'duplicate_in_file') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-500/12 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="w-3 h-3" />
          مكرر بالملف
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-rose-500/12 text-rose-700 dark:text-rose-300">
        <XCircle className="w-3 h-3" />
        خطأ
      </span>
    );
  };

  const previewRows = parseResult?.ok ? parseResult.rows.slice(0, PREVIEW_LIMIT) : [];
  const summaryIssues = summary
    ? summary.details.filter((d) => d.action !== 'added' && d.action !== 'updated')
    : [];

  return (
    <AdminModal
      open={open}
      onClose={handleClose}
      title={`استيراد ${sectionLabel} من JSON`}
      description={`ارفع ملف JSON مطابقاً تماماً لحقول نموذج ${sectionLabel} الحالي. ستظهر معاينة كاملة وفحص التكرار والأخطاء قبل بدء الاستيراد.`}
      size="lg"
      footer={
        summary ? (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <AdminButton variant="secondary" size="md" onClick={resetState}>
              استيراد ملف آخر
            </AdminButton>
            <AdminButton variant="primary" size="md" onClick={handleClose}>
              إغلاق
            </AdminButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
            <AdminButton
              variant="secondary"
              size="sm"
              disabled={importing}
              icon={<Download className="w-3.5 h-3.5" />}
              onClick={handleDownloadTemplate}
            >
              تحميل نموذج JSON
            </AdminButton>
            <div className="flex items-center gap-2">
              <AdminButton variant="secondary" size="md" disabled={importing} onClick={handleClose}>
                إلغاء
              </AdminButton>
              <AdminButton
                variant="primary"
                size="md"
                loading={importing}
                disabled={!parseResult?.ok || actionableCount === 0}
                icon={<Upload className="w-4 h-4" />}
                onClick={() => void handleConfirmImport()}
              >
                {importing
                  ? `جارٍ الاستيراد (${progress.done}/${progress.total})...`
                  : `تأكيد وبدء الاستيراد (${actionableCount})`}
              </AdminButton>
            </div>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {/* Upload / Dropzone */}
        {!summary && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!importing) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`rounded-2xl border border-dashed p-5 text-center transition-colors ${
              dragging
                ? 'border-accent bg-accent/5'
                : 'border-[var(--admin-border)] bg-[var(--admin-subtle-bg)]/50'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              disabled={importing}
              className="sr-only"
              id={`json-bulk-import-${kind}`}
            />
            <FileJson className="w-8 h-8 mx-auto text-accent mb-2" />
            <p className="text-sm font-bold text-ink">
              {fileName ? `الملف المختار: ${fileName}` : `اختر ملف JSON لقائمة ${sectionLabel}`}
            </p>
            <p className="text-xs text-ink-muted mt-1">
              يدعم الترميز UTF-8 واللغة العربية (بما فيها الحروف العراقية گ چ ژ پ) وروابط الصور ضمن الحقول الحالية.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <label
                htmlFor={`json-bulk-import-${kind}`}
                className={`ios-tap inline-flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                  importing
                    ? 'opacity-50 pointer-events-none bg-[var(--admin-subtle-bg)] text-ink-muted'
                    : 'bg-accent text-white hover:opacity-95'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{fileName ? 'اختيار ملف آخر' : 'اختيار ملف من الجهاز'}</span>
              </label>
            </div>
          </div>
        )}

        {/* Parse error */}
        {parseResult && !parseResult.ok && (
          <AdminNotice
            tone="error"
            title="تعذّر تحليل ملف JSON"
            description={parseResult.parseError || 'يرجى التحقق من بنية الملف وإعادة المحاولة.'}
          />
        )}

        {/* Live progress */}
        {importing && progress.total > 0 && (
          <div className="rounded-xl border border-[var(--admin-border)] bg-[var(--admin-subtle-bg)]/60 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-ink truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-accent shrink-0" />
                جارٍ معالجة: {progress.currentName || '...'}
              </span>
              <span className="tabular-nums text-ink-muted shrink-0">
                {progress.done} / {progress.total}
              </span>
            </div>
            <div className="h-2 rounded-full bg-[var(--admin-subtle-bg)] overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-200"
                style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Result Summary */}
        {summary && (
          <div className="space-y-3.5">
            <AdminNotice
              tone={summary.failed > 0 ? 'warning' : 'success'}
              title={`اكتمل استيراد ${sectionLabel}`}
              description={`تمت إضافة ${summary.added} سجل${summary.updated > 0 ? ` · تحديث ${summary.updated}` : ''} · تخطي ${summary.skippedDuplicate + summary.skippedInvalid} · فشل ${summary.failed}.`}
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <AdminStatCard label="تمت إضافتها" value={summary.added} tone="success" />
              {summary.updated > 0 && (
                <AdminStatCard label="تم تحديثها" value={summary.updated} tone="accent" />
              )}
              <AdminStatCard
                label="تم تخطيها (مكررة)"
                value={summary.skippedDuplicate}
                tone={summary.skippedDuplicate > 0 ? 'warning' : 'default'}
              />
              <AdminStatCard
                label="غير صالحة / فشلت"
                value={summary.skippedInvalid + summary.failed}
                tone={summary.skippedInvalid + summary.failed > 0 ? 'danger' : 'default'}
              />
            </div>

            {summaryIssues.length > 0 && (
              <div className="rounded-xl border border-[var(--admin-border)] overflow-hidden">
                <div className="px-3 py-2 text-xs font-bold text-ink bg-[var(--admin-subtle-bg)]/80 border-b border-[var(--admin-border)]">
                  تفاصيل السجلات المتخطّاة أو الفاشلة ({summaryIssues.length})
                </div>
                <div className="max-h-60 overflow-y-auto divide-y admin-glass-divider">
                  {summaryIssues.map((item) => (
                    <div key={`${item.index}-${item.action}`} className="px-3 py-2 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-ink">
                          #{item.index} — {item.name}
                        </span>
                        <span className="text-[10px] font-semibold text-ink-muted">
                          {item.action === 'skipped_duplicate'
                            ? 'مكرر'
                            : item.action === 'skipped_invalid'
                            ? 'غير صالح'
                            : 'فشل الحفظ'}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-muted">{item.reason}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Preview */}
        {!summary && parseResult?.ok && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <AdminStatCard label="إجمالي السجلات" value={parseResult.totalCount} tone="accent" />
              <AdminStatCard label="جاهزة للإضافة" value={parseResult.readyCount} tone="success" />
              <AdminStatCard
                label="مكررة"
                value={parseResult.duplicateExistingCount + parseResult.duplicateInFileCount}
                tone={
                  parseResult.duplicateExistingCount + parseResult.duplicateInFileCount > 0
                    ? 'warning'
                    : 'default'
                }
              />
              <AdminStatCard
                label="بها أخطاء"
                value={parseResult.invalidCount}
                tone={parseResult.invalidCount > 0 ? 'danger' : 'default'}
              />
            </div>

            {parseResult.unknownKeysSummary.length > 0 && (
              <AdminNotice
                tone="info"
                title="تم رصد حقول غير مطابقة للنموذج الحالي"
                description={`سيتم تجاهل هذه الحقول تلقائياً دون تعديل قاعدة البيانات: ${parseResult.unknownKeysSummary.join('، ')}`}
              />
            )}

            {parseResult.duplicateExistingCount > 0 && (
              <label className="flex items-start gap-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 px-3 py-2.5 cursor-pointer text-xs">
                <input
                  type="checkbox"
                  checked={overwriteExisting}
                  disabled={importing}
                  onChange={(e) => setOverwriteExisting(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <div className="space-y-0.5">
                  <span className="font-bold text-ink">
                    تحديث السجلات المكررة الموجودة مسبقاً ({parseResult.duplicateExistingCount})
                  </span>
                  <p className="text-[11px] text-ink-muted">
                    الوضع الافتراضي آمن (غير مفعّل): يتم تخطي أي سجل مكرر تلقائياً ولا يتم الكتابة فوق البيانات الموجودة إلا إذا فعّلت هذا الخيار يدوياً.
                  </p>
                </div>
              </label>
            )}

            <div className="rounded-xl border border-[var(--admin-border)] overflow-hidden">
              <div className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-[var(--admin-subtle-bg)]/80 border-b border-[var(--admin-border)]">
                <span className="font-bold text-ink">
                  معاينة السجلات قبل الاستيراد
                </span>
                {parseResult.rows.length > PREVIEW_LIMIT && (
                  <span className="text-[11px] text-ink-muted">
                    يُعرض أول {PREVIEW_LIMIT} من {parseResult.rows.length} (سيُستورد الكل عند التأكيد)
                  </span>
                )}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y admin-glass-divider">
                {previewRows.map((row) => (
                  <div key={row.index} className="px-3 py-2.5 flex items-start gap-2.5 text-xs">
                    <span className="text-[11px] tabular-nums text-ink-muted w-7 shrink-0 pt-1">
                      #{row.index}
                    </span>
                    <AdminAvatar
                      src={row.avatarUrl}
                      name={row.displayName}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-ink truncate block">
                            {row.displayName}
                          </span>
                          {row.secondaryMeta && (
                            <span className="text-[11px] text-ink-muted truncate block">
                              {row.secondaryMeta}
                            </span>
                          )}
                        </div>
                        {renderRowBadge(row)}
                      </div>
                      {row.duplicateTarget && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {row.duplicateTarget.reason}
                        </p>
                      )}
                      {row.errors.length > 0 && (
                        <p className="text-[11px] text-rose-700 dark:text-rose-300">
                          {row.errors.join(' · ')}
                        </p>
                      )}
                      {row.warnings.length > 0 && (
                        <p className="text-[11px] text-ink-muted">
                          {row.warnings.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminModal>
  );
}
