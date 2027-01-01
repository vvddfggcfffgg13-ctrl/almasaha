import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileEdit,
  FileJson,
  Feather,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
  UserPlus,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { Article } from '../../types/database';
import { BulkPoetryLibraryImporterModal } from './BulkPoetryLibraryImporterModal';
import {
  classifyPoemRights,
  detectDuplicatePoem,
  detectPoemAttributionMismatch,
  normalizeForSearchComparison,
  parseImportedPoemText,
  POEM_IMPORT_THEMES,
  POEM_IMPORT_TYPES,
  POET_ERAS,
  RIGHTS_STATUS_META,
  type PoemImportBatch,
  type RightsStatus,
} from '../../lib/poetsConfig';
import { parsePoemJsonImport, type JsonPoetMeta } from '../../lib/poemJsonImport';
import { evaluatePoemImportGate } from '../../lib/poemVerification';
import {
  createPoemBatch,
  fetchPoemBatches,
  fetchPoetsSourceStatus,
  stepPoemBatch,
  type AldiwanProbeStatus,
} from '../../services/poetsService';
import { fetchPublicFigures } from '../../services/encyclopediaService';
import type { FigureRecord } from '../../lib/figuresConfig';

function evaluateCandidateGuard(title: string, poetName: string, rawText: string): {
  blocked: boolean;
  reason: string | null;
} {
  const gate = evaluatePoemImportGate({
    title,
    poetName,
    bodyText: rawText,
    requireBody: true,
  });
  return {
    blocked: !gate.allowed,
    reason: gate.allowed ? null : gate.reasons.join(' · '),
  };
}

interface PoemCandidateRow {
  id: string;
  selected: boolean;
  title: string;
  poetName: string;
  matchedPoetId?: string | null;
  matchedPoetName?: string | null;
  requestedFigureRef?: { id?: string; slug?: string; name?: string } | null;
  matchedFigureId?: string | null;
  matchedFigureName?: string | null;
  matchedFigureSlug?: string | null;
  figureMissing?: boolean;
  era: string;
  poemType: string;
  theme: string;
  meter: string;
  rhyme?: string;
  purpose?: string;
  rawText: string;
  sourceName?: string;
  sourceUrl: string;
  rightsStatus?: RightsStatus;
  rightsOwner?: string;
  rightsEvidenceUrl?: string;
  rightsNote?: string;
  autoPublishBlocked?: boolean;
  validationErrors?: string[];
  warnings?: string[];
  deathYearGregorian: number | null;
  explicitLicense?: string;
}

interface PoemBatchImporterProps {
  existingPoems: Article[];
  poets?: Array<{ id: string; full_name: string; english_name?: string; aliases?: string[]; slug?: string }>;
  onOpenPoemInEditor: (article: Article) => void;
  onRefreshPoems: () => void;
}

export const PoemBatchImporter: React.FC<PoemBatchImporterProps> = ({
  existingPoems,
  poets = [],
  onOpenPoemInEditor,
  onRefreshPoems,
}) => {
  const { toast } = useToast();
  const [batches, setBatches] = useState<PoemImportBatch[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [aldiwanProbe, setAldiwanProbe] = useState<AldiwanProbeStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyBatchId, setBusyBatchId] = useState<string | null>(null);

  // Primary Diwan-style search state
  const [searchTitle, setSearchTitle] = useState('');
  const [searchPoet, setSearchPoet] = useState('');
  const [searchVerse, setSearchVerse] = useState('');
  const [filterEra, setFilterEra] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterTheme, setFilterTheme] = useState('all');
  const [selectedExistingId, setSelectedExistingId] = useState<string | null>(null);

  // Simple single poem & poet-collection staging
  const [batchName, setBatchName] = useState('');
  const [batchSize, setBatchSize] = useState(5);
  const [rawJsonInput, setRawJsonInput] = useState('');
  const [staged, setStaged] = useState<PoemCandidateRow[]>([]);
  const [singleTitle, setSingleTitle] = useState('');
  const [singlePoet, setSinglePoet] = useState('');
  const [singleEra, setSingleEra] = useState<string>('غير محدد');
  const [singleType, setSingleType] = useState<string>('غير محدد');
  const [singleTheme, setSingleTheme] = useState<string>('غير محدد');
  const [singleMeter, setSingleMeter] = useState('');
  const [singleSourceUrl, setSingleSourceUrl] = useState('');
  const [singleDeathYear, setSingleDeathYear] = useState('');
  const [singleLicense, setSingleLicense] = useState<string>('user_supplied');
  const [singleText, setSingleText] = useState('');
  const [creatingBatch, setCreatingBatch] = useState(false);

  // "استيراد شاعر" quick selector
  const [poetImportName, setPoetImportName] = useState('');
  const [previewStagedId, setPreviewStagedId] = useState<string | null>(null);
  const [jsonPoetSummary, setJsonPoetSummary] = useState<JsonPoetMeta[]>([]);
  const [jsonParseErrors, setJsonParseErrors] = useState<string[]>([]);
  const [jsonFormatLabel, setJsonFormatLabel] = useState<string | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [availableFigures, setAvailableFigures] = useState<FigureRecord[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, stRes, figRes] = await Promise.all([
        fetchPoemBatches(),
        fetchPoetsSourceStatus().catch(() => null),
        fetchPublicFigures({ limit: 200, sort: 'alpha' }).catch(() => null),
      ]);
      setBatches(bRes.batches);
      setMigrationRequired(Boolean(bRes.migrationRequired));
      if (stRes?.aldiwan) setAldiwanProbe(stRes.aldiwan);
      if (figRes && Array.isArray(figRes.figures)) setAvailableFigures(figRes.figures);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل حالة استيراد القصائد.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const existingRefs = useMemo(
    () =>
      existingPoems.map((p) => ({
        id: p.id,
        title: p.title,
        poet_name:
          (p as unknown as { poet_name?: string | null }).poet_name ||
          p.subtitle?.split('—')[0]?.trim() ||
          null,
        body_text: p.body_text || p.excerpt || null,
        slug: p.slug,
      })),
    [existingPoems]
  );

  // Clean Diwan-style search across existing poems inside ALMASAHA (`public.articles` kind='poem')
  const matchedExistingPoems = useMemo(() => {
    const qT = normalizeForSearchComparison(searchTitle);
    const qP = normalizeForSearchComparison(searchPoet);
    const qV = normalizeForSearchComparison(searchVerse);
    return existingPoems.filter((p) => {
      const poetName =
        (p as unknown as { poet_name?: string | null }).poet_name || p.subtitle || '';
      const body = p.body_text || p.excerpt || '';
      if (qT && !normalizeForSearchComparison(p.title).includes(qT)) return false;
      if (qP && !normalizeForSearchComparison(poetName).includes(qP)) return false;
      if (qV && !normalizeForSearchComparison(body).includes(qV)) return false;
      if (filterType !== 'all' && (p.poetry_type || '') !== filterType) return false;
      if (
        filterTheme !== 'all' &&
        !normalizeForSearchComparison(`${p.subtitle || ''} ${p.excerpt || ''}`).includes(
          normalizeForSearchComparison(filterTheme)
        )
      ) {
        return false;
      }
      if (
        filterEra !== 'all' &&
        !normalizeForSearchComparison(`${p.subtitle || ''} ${p.excerpt || ''}`).includes(
          normalizeForSearchComparison(filterEra)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [existingPoems, searchTitle, searchPoet, searchVerse, filterEra, filterType, filterTheme]);

  const selectedExistingPoem = useMemo(
    () => matchedExistingPoems.find((p) => p.id === selectedExistingId) || null,
    [matchedExistingPoems, selectedExistingId]
  );

  const handleAddSingleCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleTitle.trim() || !singleText.trim()) {
      toast('أدخل عنوان القصيدة ونص الأبيات على الأقل.', 'error');
      return;
    }
    const parsedYear = singleDeathYear.trim() ? Number(singleDeathYear.trim()) : null;
    const effectivePoet = singlePoet.trim() || poetImportName.trim() || 'شاعر غير محدد';
    const guard = evaluateCandidateGuard(singleTitle, effectivePoet, singleText);
    if (guard.blocked) {
      toast(guard.reason || 'هذا النص غير صالح للاستيراد في قسم الشعر.', 'error');
      return;
    }
    const row: PoemCandidateRow = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      selected: true,
      title: singleTitle.trim(),
      poetName: effectivePoet,
      era: singleEra,
      poemType: singleType,
      theme: singleTheme,
      // Never guess missing meter!
      meter: singleMeter.trim(),
      rawText: singleText.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
      sourceUrl: singleSourceUrl.trim(),
      rightsStatus: (singleLicense || 'user_supplied') as RightsStatus,
      deathYearGregorian: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
      explicitLicense: singleLicense || 'user_supplied',
    };
    setStaged((prev) => [row, ...prev]);
    setPreviewStagedId(row.id);
    setSingleTitle('');
    setSingleText('');
    setSingleMeter('');
    toast('أُضيفت القصيدة إلى القائمة النصية للمعاينة قبل الاستيراد.', 'success');
  };

  const applyParsedJson = (rawText: string) => {
    const result = parsePoemJsonImport(rawText, {
      defaultPoetName: poetImportName.trim() || undefined,
      existingPoets: poets,
      existingFigures: availableFigures,
      existingPoems: existingRefs,
    });
    setJsonParseErrors(result.fileErrors);
    setJsonPoetSummary(result.poets);
    setJsonFormatLabel(
      result.formatLabel
        ? `${result.formatLabel}${result.collectionType ? ` (${result.collectionType})` : ''}`
        : result.format === 'structured_object'
          ? 'صيغة منظّمة { poet, poems }'
          : result.format === 'structured_array'
            ? 'قائمة شعراء وقصائد منظّمة'
            : result.format === 'legacy_array'
              ? 'مصفوفة قصائد تقليدية'
              : null
    );
    if (result.poems.length === 0) {
      toast(result.fileErrors[0] || 'لم يُعثر على قصائد صالحة داخل JSON.', 'error');
      return;
    }

    const mapped: PoemCandidateRow[] = result.poems.map((p) => ({
      id: p.id,
      selected: p.selected,
      title: p.title,
      poetName: p.poetName,
      matchedPoetId: p.matchedPoetId,
      matchedPoetName: p.matchedPoetName,
      requestedFigureRef: p.requestedFigureRef,
      matchedFigureId: p.matchedFigureId,
      matchedFigureName: p.matchedFigureName,
      matchedFigureSlug: p.matchedFigureSlug,
      figureMissing: p.figureMissing,
      era: p.era,
      poemType: p.poemType,
      theme: p.theme,
      meter: p.meter,
      rhyme: p.rhyme,
      purpose: p.purpose,
      rawText: p.rawText,
      sourceName: p.sourceName,
      sourceUrl: p.sourceUrl,
      rightsStatus: p.rightsStatus,
      rightsOwner: p.rightsOwner,
      rightsEvidenceUrl: p.rightsEvidenceUrl,
      rightsNote: p.rightsNote,
      autoPublishBlocked: p.autoPublishBlocked,
      validationErrors: p.validationErrors,
      warnings: p.warnings,
      deathYearGregorian: p.deathYearGregorian,
      explicitLicense: p.rightsStatus || 'user_supplied',
    }));

    setStaged((prev) => [...mapped, ...prev]);
    if (mapped[0]) setPreviewStagedId(mapped[0].id);
    setRawJsonInput('');

    const notes: string[] = [`تم تحليل ${result.summary.totalPoems} قصيدة`];
    if (result.summary.blockedCount > 0) notes.push(`محجوب بالفحص: ${result.summary.blockedCount}`);
    if (result.summary.duplicateCount > 0) notes.push(`مكرر: ${result.summary.duplicateCount}`);
    if (result.summary.autoPublishStrippedCount > 0) {
      notes.push(`تم تحويل ${result.summary.autoPublishStrippedCount} عنصر قسراً إلى مسودة (منع النشر التلقائي)`);
    }
    toast(notes.join(' · '), result.summary.blockedCount > 0 ? 'info' : 'success');
  };

  const handleParseJsonBatch = () => {
    applyParsedJson(rawJsonInput);
  };

  const handleJsonFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      toast('حجم الملف يتجاوز 12 ميغابايت.', 'error');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      applyParsedJson(content);
    };
    reader.onerror = () => toast('تعذّرت قراءة ملف JSON.', 'error');
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const evaluatedStaged = useMemo(
    () =>
      staged.map((row) => {
        const parsed = parseImportedPoemText(row.rawText);
        const effectiveRightsStatus: RightsStatus =
          row.rightsStatus && row.rightsStatus !== 'unknown' && row.rightsStatus !== 'restricted'
            ? row.rightsStatus
            : 'user_supplied';
        const rights = row.rightsStatus
          ? {
              status: effectiveRightsStatus,
              note: row.rightsNote || RIGHTS_STATUS_META[effectiveRightsStatus].description,
              allowFullImport: true,
            }
          : classifyPoemRights({
              era: row.era === 'غير محدد' ? undefined : row.era,
              deathYearGregorian: row.deathYearGregorian,
              rightsStatus: row.explicitLicense || 'user_supplied',
            });
        const dup = detectDuplicatePoem(row.title, row.poetName, parsed.versesRaw, existingRefs);
        const mismatch = detectPoemAttributionMismatch(row.title, row.poetName, existingRefs);
        const hasBody = (parsed.versesRaw || row.rawText).trim().length >= 20;
        const guardRaw = evaluatePoemImportGate({
          title: row.title,
          poetName: row.poetName,
          bodyText: parsed.versesRaw || row.rawText,
          requireBody: hasBody,
        });
        const fatalValidation = (row.validationErrors || []).length > 0;
        const fatalReasons = [
          ...(row.validationErrors || []),
          ...guardRaw.reasons.filter((r) => !r.includes('اسم الشاعر غير محدد') && !(row.validationErrors || []).includes(r)),
        ];
        const guard = {
          blocked: fatalValidation || fatalReasons.length > 0,
          reason: fatalReasons.length > 0 ? fatalReasons.join(' · ') : null,
        };
        return { row, parsed, rights, dup, mismatch, guard };
      }),
    [staged, existingRefs]
  );

  const handleOpenStagedDraftDirectly = (row: PoemCandidateRow) => {
    // Preserve rawText verbatim (diacritics, line breaks, and Iraqi letters گ چ ژ پ)
    const fullRaw = (row.rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const metaParts = [
      row.poetName && row.poetName !== 'شاعر غير محدد' ? row.poetName : '',
      row.era !== 'غير محدد' ? row.era : '',
      row.theme !== 'غير محدد' ? row.theme : '',
      row.meter ? `البحر: ${row.meter}` : '',
    ].filter(Boolean);
    const effectiveRights: RightsStatus =
      row.rightsStatus && row.rightsStatus !== 'unknown' && row.rightsStatus !== 'restricted'
        ? row.rightsStatus
        : 'user_supplied';
    const draftArticle = {
      id: '',
      title: row.title,
      slug: '',
      subtitle: metaParts.join(' — '),
      excerpt: fullRaw.split('\n').filter((l) => l.trim()).slice(0, 2).join('\n'),
      body_text: fullRaw,
      kind: 'poem',
      poetry_type: row.poemType !== 'غير محدد' ? row.poemType : null,
      poet_id: row.matchedFigureId ? null : row.matchedPoetId || null,
      figure_id: row.matchedFigureId || null,
      rights_status: effectiveRights,
      rights_note: row.rightsNote || RIGHTS_STATUS_META[effectiveRights].description,
      internal_source_url: row.sourceUrl || null,
      status: 'draft',
    } as unknown as Article;
    onOpenPoemInEditor(draftArticle);
    toast('فُتحت القصيدة مباشرة في محرر الشعر كمسودة كاملة جاهزة للحفظ.', 'success');
  };

  const handleStartBatchImport = async (labelOverride?: string) => {
    const selected = evaluatedStaged.filter((e) => e.row.selected && !e.guard.blocked);
    if (selected.length === 0) {
      toast('اختر قصيدة صالحة واحدة على الأقل (العناصر المحجوبة بالفحص لا تُستورد).', 'error');
      return;
    }
    setCreatingBatch(true);
    try {
      const created = await createPoemBatch({
        query:
          labelOverride ||
          batchName.trim() ||
          (poetImportName.trim() ? `ديوان ${poetImportName.trim()}` : 'دفعة استيراد قصائد'),
        source: 'manual_paste',
        batchSize,
        filters: {
          era: filterEra,
          type: filterType,
          theme: filterTheme,
        },
        items: selected.map((s) => ({
          title: s.row.title,
          poetName: s.row.poetName,
          era: s.row.era,
          poemType: s.row.poemType,
          theme: s.row.theme,
          meter: s.row.meter,
          rhyme: s.row.rhyme,
          purpose: s.row.purpose,
          rawText: s.row.rawText,
          sourceName: s.row.sourceName || undefined,
          sourceUrl: s.row.sourceUrl || undefined,
          deathYearGregorian: s.row.deathYearGregorian,
          rightsStatus: s.rights.status || 'user_supplied',
          rights_status: s.rights.status || 'user_supplied',
          rightsOwner: s.row.rightsOwner || undefined,
          rightsEvidenceUrl: s.row.rightsEvidenceUrl || undefined,
          rightsNote: s.row.rightsNote || s.rights.note,
          explicitLicense: s.row.explicitLicense || s.rights.status || 'user_supplied',
        })),
      });
      setBatches((prev) => [created, ...prev]);
      setStaged((prev) => prev.filter((r) => !r.selected));
      toast(
        `حُفظت دفعة «${created.query}» (${created.total} قصيدة) — اضغط تشغيل/استئناف لحفظها كمسودات.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إنشاء دفعة القصائد.', 'error');
    } finally {
      setCreatingBatch(false);
    }
  };

  const handleBatchStep = async (batchId: string, action: 'step' | 'pause' = 'step') => {
    setBusyBatchId(batchId);
    try {
      const updated = await stepPoemBatch(batchId, { stepSize: batchSize, action });
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? { ...updated, blocked_rights: 0 } : b)));
      if (action === 'step') {
        onRefreshPoems();
        toast(
          `تقدّم الدفعة: ${updated.processed}/${updated.total} · مستوردة كمسودة: ${updated.succeeded} · مكرر: ${updated.skipped_duplicates} · اختلاف نسب: ${updated.attribution_warnings} · محجوب حقوقياً: 0`,
          'success'
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر متابعة دفعة القصائد.', 'error');
    } finally {
      setBusyBatchId(null);
    }
  };

  const handleConvertBatchItemToDraft = async (batchId: string, itemIndex: number) => {
    setBusyBatchId(batchId);
    try {
      const updated = await stepPoemBatch(batchId, { action: 'import_item', itemIndex });
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? { ...updated, blocked_rights: 0 } : b)));
      onRefreshPoems();
      toast('تم تحويل القصيدة مباشرة إلى مسودة في محرر الشعر.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحويل القصيدة إلى مسودة.', 'error');
    } finally {
      setBusyBatchId(null);
    }
  };

  const handleRetryFailedBatchItems = async (batch: PoemImportBatch) => {
    const failedTitles = new Set(
      (batch.items_log || [])
        .filter((e) => e.status === 'failed')
        .map((e) => normalizeForSearchComparison(e.title))
    );
    if (failedTitles.size === 0) {
      toast('لا توجد عناصر فاشلة لإعادة المحاولة في هذه الدفعة.', 'info');
      return;
    }
    const retryItems = (batch.items_queue || []).filter((q) =>
      failedTitles.has(normalizeForSearchComparison(String((q as Record<string, unknown>).title || '')))
    );
    if (retryItems.length === 0) {
      toast('لم تُعثر على بيانات العناصر الفاشلة الأصلية لإعادة المحاولة.', 'error');
      return;
    }
    setBusyBatchId(batch.id);
    try {
      const retryBatch = await createPoemBatch({
        query: `إعادة محاولة الفاشل — ${batch.query}`,
        source: batch.source || 'manual_paste',
        batchSize,
        filters: batch.filters || {},
        items: retryItems,
      });
      setBatches((prev) => [retryBatch, ...prev]);
      toast(`أُنشئت دفعة إعادة محاولة لـ ${retryBatch.total} عنصر فاشل فقط دون تكرار العناصر الناجحة.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر إنشاء دفعة إعادة المحاولة.', 'error');
    } finally {
      setBusyBatchId(null);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* 1. Primary Diwan-Style Search & Text List */}
      <section className="ios-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <Search className="w-4 h-4 text-accent" />
              <span>ابحث عن قصيدة لاستيرادها أو تحريرها</span>
            </h3>
            <p className="text-[11px] text-ink-muted">
              قائمة نصية صافية على طراز الدواوين الكلاسيكية — تُحفظ جميع القصائد كمسودات في محرر الشعر المعتمد مع الحفاظ التام على التشكيل والحروف العراقية (گ، چ، ژ، پ).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setBulkModalOpen(true)}
              aria-label="استيراد جماعي للشعراء والقصائد"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-accent text-white hover:opacity-95 cursor-pointer"
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>استيراد JSON</span>
            </button>
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold hairline text-ink hover:border-accent cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>
        </div>

        {/* Clean search inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            type="text"
            value={searchTitle}
            onChange={(e) => setSearchTitle(e.target.value)}
            placeholder="عنوان القصيدة..."
            className="min-h-[40px] px-3.5 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
          />
          <input
            type="text"
            value={searchPoet}
            onChange={(e) => setSearchPoet(e.target.value)}
            placeholder="اسم الشاعر..."
            className="min-h-[40px] px-3.5 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
          />
          <input
            type="text"
            value={searchVerse}
            onChange={(e) => setSearchVerse(e.target.value)}
            placeholder="عبارة أو شطر من الأبيات..."
            className="min-h-[40px] px-3.5 bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={filterEra}
            onChange={(e) => setFilterEra(e.target.value)}
            className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink"
          >
            <option value="all">جميع العصور</option>
            {POET_ERAS.map((e) => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink"
          >
            <option value="all">جميع أنواع القصيدة</option>
            {POEM_IMPORT_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={filterTheme}
            onChange={(e) => setFilterTheme(e.target.value)}
            className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink"
          >
            <option value="all">جميع الأغراض الشعرية</option>
            {POEM_IMPORT_THEMES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        {/* Honest source status note (compact, no jargon clutter) */}
        {aldiwanProbe && (
          <div className="flex items-start gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-300/60 dark:border-amber-800 px-3 py-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              حالة مصدر <code className="font-mono">aldiwan.net</code>:{' '}
              <strong>
                {aldiwanProbe.accessStatus === 'blocked_by_cloudflare'
                  ? 'محمي بتحدي Cloudflare (HTTP 403 — لا يتم تجاوز الحماية)'
                  : aldiwanProbe.accessStatus}
              </strong>
              . يمكنك استيراد القصائد التراثية أو المصرّح بها أدناه وفتحها مباشرة في محرر الشعر.
            </span>
          </div>
        )}

        {/* Clean Diwan-style text list of matched poems */}
        <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-ink-muted">
            <span>القصائد الموجودة في ديوان المساحة ({matchedExistingPoems.length} / {existingPoems.length})</span>
            {(searchTitle || searchPoet || searchVerse || filterEra !== 'all' || filterType !== 'all' || filterTheme !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTitle('');
                  setSearchPoet('');
                  setSearchVerse('');
                  setFilterEra('all');
                  setFilterType('all');
                  setFilterTheme('all');
                }}
                className="text-accent hover:underline cursor-pointer"
              >
                مسح التصفية
              </button>
            )}
          </div>
          {matchedExistingPoems.length === 0 ? (
            <p className="py-6 text-center text-xs text-ink-muted">
              لا توجد قصائد مطابقة حالياً. أضف نص القصيدة أدناه لفتحها فوراً في محرر الشعر.
            </p>
          ) : (
            <div className="bg-canvas hairline divide-y divide-[var(--border-hairline)] max-h-72 overflow-y-auto">
              {matchedExistingPoems.slice(0, 30).map((poem) => {
                const isSelected = selectedExistingId === poem.id;
                return (
                  <div
                    key={poem.id}
                    className={`px-4 py-3 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-accent-soft/40' : 'hover:bg-surface-subtle/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedExistingId(isSelected ? null : poem.id)}
                      className="flex-1 min-w-0 text-right cursor-pointer space-y-0.5"
                    >
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-bold text-sm text-ink">{poem.title}</span>
                        {poem.poetry_type && (
                          <span className="text-[11px] text-accent font-medium">{poem.poetry_type}</span>
                        )}
                        <span className="text-[10px] text-ink-muted">
                          {poem.status === 'published' ? 'منشورة' : 'مسودة'}
                        </span>
                      </div>
                      {poem.subtitle && (
                        <p className="text-[11px] text-ink-muted truncate">{poem.subtitle}</p>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPoemInEditor(poem)}
                      className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold hairline text-ink hover:border-accent cursor-pointer"
                    >
                      <FileEdit className="w-3.5 h-3.5 text-accent" />
                      <span>فتح في محرر الشعر</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {selectedExistingPoem && (
            <div className="p-4 bg-canvas hairline space-y-2">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
                <span className="text-xs font-bold text-ink">معاينة نصية: {selectedExistingPoem.title}</span>
                <button
                  type="button"
                  onClick={() => onOpenPoemInEditor(selectedExistingPoem)}
                  className="text-[11px] font-bold text-accent hover:underline cursor-pointer"
                >
                  تحرير القصيدة ←
                </button>
              </div>
              <pre
                dir="rtl"
                lang="ar-IQ"
                className="poem-verse text-sm text-ink-secondary whitespace-pre-wrap leading-[2] font-sans m-0 max-h-52 overflow-y-auto"
              >
                {selectedExistingPoem.body_text || selectedExistingPoem.excerpt || 'لا يوجد نص محفوظ بعد.'}
              </pre>
            </div>
          )}
        </div>
      </section>

      {/* 2. Simple "استيراد شاعر" / Add Poem directly (Diwan-style, zero JSON noise) */}
      <section className="ios-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
          <div className="space-y-0.5">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-accent" />
              <span>استيراد شاعر أو إضافة قصيدة جديدة</span>
            </h3>
            <p className="text-[11px] text-ink-muted">
              أدخل اسم الشاعر لإضافة قصيدة واحدة أو تجهيز جميع قصائد الشاعر لاستيرادها كمسودات مع فحص الحقوق والتكرار واختلاف النسب.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={poetImportName}
              onChange={(e) => {
                setPoetImportName(e.target.value);
                if (!singlePoet) setSinglePoet(e.target.value);
              }}
              placeholder="اسم الشاعر (مثال: الجواهري)"
              className="min-h-[34px] px-3 bg-canvas hairline text-xs text-ink"
            />
          </div>
        </div>

        <form onSubmit={handleAddSingleCandidate} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={singleTitle}
              onChange={(e) => setSingleTitle(e.target.value)}
              placeholder="عنوان القصيدة *"
              className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <input
              type="text"
              value={singlePoet}
              onChange={(e) => setSinglePoet(e.target.value)}
              placeholder="اسم الشاعر"
              className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <select
              value={singleEra}
              onChange={(e) => setSingleEra(e.target.value)}
              className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink"
            >
              {POET_ERAS.map((e) => (
                <option key={e} value={e}>
                  العصر: {e}
                </option>
              ))}
            </select>
            <select
              value={singleType}
              onChange={(e) => setSingleType(e.target.value)}
              className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink"
            >
              {POEM_IMPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  النوع: {t}
                </option>
              ))}
            </select>
            <select
              value={singleTheme}
              onChange={(e) => setSingleTheme(e.target.value)}
              className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink"
            >
              {POEM_IMPORT_THEMES.map((t) => (
                <option key={t} value={t}>
                  الغرض: {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={singleMeter}
              onChange={(e) => setSingleMeter(e.target.value)}
              placeholder="البحر (اتركه فارغاً إن غير مؤكد)"
              className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <input
              type="number"
              value={singleDeathYear}
              onChange={(e) => setSingleDeathYear(e.target.value)}
              placeholder="سنة وفاة الشاعر (ميلادي)"
              className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <select
              value={singleLicense}
              onChange={(e) => setSingleLicense(e.target.value)}
              className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink"
            >
              <option value="user_supplied">مقدّم من المستخدم (افتراضي)</option>
              <option value="permission_granted">بإذن صريح</option>
              <option value="public_domain">ملكية عامة / تراثي</option>
              <option value="open_licensed">مرخّص مفتوح</option>
              <option value="original">عمل أصلي</option>
            </select>
          </div>

          <input
            type="url"
            dir="ltr"
            value={singleSourceUrl}
            onChange={(e) => setSingleSourceUrl(e.target.value)}
            placeholder="رابط المصدر (اختياري — يُحفظ داخلياً فقط)"
            className="w-full min-h-[36px] px-3 bg-canvas hairline text-xs text-ink text-left"
          />

          <textarea
            rows={5}
            required
            dir="rtl"
            lang="ar-IQ"
            value={singleText}
            onChange={(e) => setSingleText(e.target.value)}
            placeholder="ألصق أبيات القصيدة (كل بيت في سطر، واستخدم ... أو *** أو Tab للفصل بين الصدر والعجز — تُحفظ الحروف العراقية گ چ ژ پ والتشكيل كما هي)..."
            className="w-full p-3.5 bg-canvas hairline text-sm text-ink leading-[2] poem-verse"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة للمعاينة والاستيراد</span>
            </button>
            <button
              type="button"
              disabled={!singleTitle.trim() || !singleText.trim()}
              onClick={() =>
                handleOpenStagedDraftDirectly({
                  id: 'direct',
                  selected: true,
                  title: singleTitle.trim(),
                  poetName: singlePoet.trim() || poetImportName.trim() || 'شاعر غير محدد',
                  era: singleEra,
                  poemType: singleType,
                  theme: singleTheme,
                  meter: singleMeter.trim(),
                  rawText: singleText.trim(),
                  sourceUrl: singleSourceUrl.trim(),
                  deathYearGregorian: null,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold hairline text-ink hover:border-accent cursor-pointer disabled:opacity-45"
            >
              <Feather className="w-3.5 h-3.5 text-accent" />
              <span>فتح مباشرة في محرر الشعر</span>
            </button>
          </div>
        </form>

        {/* Upgraded JSON Importer: File Upload + Paste (legacy array OR { poet, poems }) */}
        <details open className="border-t border-[var(--border-hairline)] pt-3 group">
          <summary className="text-[11px] font-semibold text-ink-secondary cursor-pointer inline-flex items-center gap-1 hover:text-ink list-none">
            <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
            <span>استيراد JSON (رفع ملف .json أو لصق — يدعم المصفوفة القديمة و{'{ poet, poems }'})</span>
          </summary>
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-ink-muted">
                تُحفظ جميع القصائد المستوردة مباشرة كمسودات كاملة مع بقاء النص كاملاً (التشكيل، فواصل الأسطر، والحروف العراقية گ چ ژ پ). القيمة الافتراضية للحقوق <code className="font-mono">user_supplied</code> ولا يتم حجب أي قصيدة بسبب الحقوق.
              </span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-canvas hairline text-xs font-semibold text-ink hover:border-accent cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5 text-accent" />
                <span>رفع ملف .json</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={5}
              dir="ltr"
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              placeholder={'{"poet":{"full_name":"مظفر النواب","era":"العصر الحديث","country":"العراق"},"poems":[{"title":"عنوان القصيدة","meter":"","rhyme":"","purpose":"","rights_status":"user_supplied","source_name":"","source_url":"","rawText":"شطر أول ... شطر ثانٍ"}]}'}
              className="w-full p-3 bg-canvas hairline text-[11px] font-mono text-ink text-left"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleParseJsonBatch}
                disabled={!rawJsonInput.trim()}
                className="px-3.5 py-1.5 text-xs font-semibold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                تحليل ومعاينة القائمة
              </button>
              {jsonFormatLabel && (
                <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  الصيغة المكتشفة: {jsonFormatLabel}
                </span>
              )}
            </div>
            {jsonParseErrors.length > 0 && (
              <div className="p-2.5 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-300/60 dark:border-rose-800 space-y-0.5">
                {jsonParseErrors.map((err, i) => (
                  <p key={i}>• {err}</p>
                ))}
              </div>
            )}
            {jsonPoetSummary.length > 0 && (
              <div className="p-2.5 bg-canvas hairline text-[11px] space-y-1">
                <p className="font-bold text-ink">ملخص الشعراء المكتشفين في الملف ({jsonPoetSummary.length}):</p>
                <div className="flex flex-wrap gap-2">
                  {jsonPoetSummary.map((pm, idx) => (
                    <span
                      key={idx}
                      className={`px-2 py-0.5 border ${
                        pm.matchedPoetId
                          ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/25 dark:text-emerald-200'
                          : 'border-amber-300 bg-amber-50/70 text-amber-800 dark:border-amber-800 dark:bg-amber-950/25 dark:text-amber-200'
                      }`}
                    >
                      {pm.full_name}: {pm.matchedPoetId ? `مطابق للشاعر «${pm.matchedPoetName}»` : 'شاعر جديد / غير مطابق بعد'}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </details>
      </section>

      {/* 3. Clean Diwan-Style Text List Preview of Staged Poems */}
      {evaluatedStaged.length > 0 && (
        <section className="ios-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-ink">
                قائمة القصائد الجاهزة للمعاينة والاستيراد ({evaluatedStaged.filter((x) => x.row.selected).length} من {evaluatedStaged.length})
              </h4>
              <p className="text-[11px] text-ink-muted">
                اختر أي قصيدة لمعاينة أبياتها أو فتحها مباشرة في محرر الشعر، أو استورد جميع قصائد الشاعر المحددة كمسودات.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                placeholder={poetImportName ? `ديوان ${poetImportName}` : 'اسم الدفعة'}
                className="min-h-[34px] px-2.5 bg-canvas hairline text-xs"
              />
              <button
                type="button"
                disabled={creatingBatch}
                onClick={() => void handleStartBatchImport()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {creatingBatch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>
                  {poetImportName.trim()
                    ? `استيراد جميع قصائد ${poetImportName.trim()}`
                    : 'استيراد جميع القصائد المحددة'}
                </span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] hairline bg-canvas">
            {evaluatedStaged.map(({ row, parsed, rights, dup, mismatch, guard }) => {
              const isOpen = previewStagedId === row.id;
              return (
                <div key={row.id} className={`p-3.5 space-y-2 text-xs ${guard.blocked ? 'bg-rose-50/40 dark:bg-rose-950/15' : ''}`}>
                  <div className="flex flex-wrap items-start gap-3">
                    <input
                      type="checkbox"
                      checked={!guard.blocked && row.selected}
                      disabled={guard.blocked}
                      onChange={(e) =>
                        setStaged((prev) =>
                          prev.map((r) => (r.id === row.id ? { ...r, selected: e.target.checked } : r))
                        )
                      }
                      className="mt-1 accent-accent disabled:opacity-40"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => setPreviewStagedId(isOpen ? null : row.id)}
                        className="text-right flex flex-wrap items-center gap-2 cursor-pointer"
                      >
                        <span className="font-bold text-sm text-ink hover:text-accent">{row.title}</span>
                        <span className="text-ink-secondary">{row.poetName}</span>
                        <span className={`text-[10px] px-1.5 py-0.5 border ${RIGHTS_STATUS_META[rights.status].tone}`}>
                          {RIGHTS_STATUS_META[rights.status].label}
                        </span>
                        <span className="text-[10px] text-ink-muted">
                          {parsed.hemistichPairs.length} بيت/سطر
                        </span>
                      </button>
                      <p className="text-[11px] text-ink-muted">
                        {[
                          row.era,
                          row.poemType,
                          row.purpose || row.theme,
                          row.meter ? `البحر: ${row.meter}` : '',
                          row.rhyme ? `القافية: ${row.rhyme}` : '',
                          row.sourceName ? `المصدر: ${row.sourceName}` : '',
                          row.matchedFigureId
                            ? `مرتبط بالشخصية: ${row.matchedFigureName}`
                            : row.matchedPoetId
                              ? `مرتبط بالشاعر: ${row.matchedPoetName}`
                              : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {(row.figureMissing || row.matchedFigureId) && (
                        <div className={`p-2 rounded-lg text-[11px] flex flex-wrap items-center gap-2 border ${
                          row.figureMissing
                            ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-300/80 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                            : 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300/70 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        }`}>
                          <span>
                            {row.figureMissing
                              ? `الشخصية «${row.requestedFigureRef?.name || row.requestedFigureRef?.slug || row.requestedFigureRef?.id}» غير موجودة في موسوعة الشخصيات:`
                              : `مرتبط بالشخصية «${row.matchedFigureName}»:`}
                          </span>
                          <select
                            value={row.matchedFigureId || ''}
                            onChange={(e) => {
                              const nextFigId = e.target.value;
                              const picked = availableFigures.find((f) => f.id === nextFigId);
                              setStaged((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        matchedFigureId: picked?.id || null,
                                        matchedFigureName: picked?.full_name || null,
                                        matchedFigureSlug: picked?.slug || null,
                                        matchedPoetId: picked ? null : r.matchedPoetId,
                                        matchedPoetName: picked ? null : r.matchedPoetName,
                                        poetName: picked ? picked.full_name : r.poetName,
                                        figureMissing: !picked && Boolean(r.requestedFigureRef),
                                      }
                                    : r
                                )
                              );
                            }}
                            className="min-h-[28px] px-2 rounded bg-canvas hairline text-[11px] text-ink"
                          >
                            <option value="">اختر شخصية موجودة...</option>
                            {availableFigures.map((fig) => (
                              <option key={fig.id} value={fig.id}>
                                {fig.full_name}
                              </option>
                            ))}
                          </select>
                          {row.figureMissing && (
                            <a
                              href="/admin?tab=figures"
                              target="_blank"
                              rel="noreferrer"
                              className="underline font-semibold"
                            >
                              إنشاء شخصية جديدة
                            </a>
                          )}
                        </div>
                      )}
                      {row.autoPublishBlocked && (
                        <p className="text-[11px] text-sky-700 dark:text-sky-300 font-medium">
                          تم منع النشر التلقائي — ستُحفظ كمسودة للمراجعة التحريرية.
                        </p>
                      )}
                      {guard.blocked && (
                        <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>{guard.reason}</span>
                        </p>
                      )}
                      {(row.warnings || []).length > 0 && !guard.blocked && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          {row.warnings!.join(' · ')}
                        </p>
                      )}
                      {dup.duplicate && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{dup.reason}</span>
                        </p>
                      )}
                      {mismatch.mismatch && (
                        <p className="text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{mismatch.reason}</span>
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenStagedDraftDirectly(row)}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold hairline text-ink hover:border-accent cursor-pointer"
                    >
                      <FileEdit className="w-3 h-3 text-accent" />
                      <span>تحويل إلى مسودة</span>
                    </button>
                  </div>

                  {isOpen && (
                    <pre
                      dir="rtl"
                      lang="ar-IQ"
                      className="mr-7 p-3 bg-surface hairline poem-verse text-sm text-ink-secondary whitespace-pre-wrap leading-[2] font-sans m-0 max-h-48 overflow-y-auto"
                    >
                      {row.rawText}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Persistent resumable batches (only shown prominently when active/exists) */}
      {(batches.length > 0 || migrationRequired) && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-ink">سجل دفعات الاستيراد القابلة للاستئناف ({batches.length})</h4>
            <label className="text-[11px] text-ink-muted flex items-center gap-1.5">
              <span>حجم الخطوة:</span>
              <input
                type="number"
                min={1}
                max={20}
                value={batchSize}
                onChange={(e) => setBatchSize(Math.min(20, Math.max(1, Number(e.target.value) || 5)))}
                className="w-12 min-h-[28px] px-1.5 bg-canvas hairline text-xs tabular-nums"
              />
            </label>
          </div>
          {migrationRequired && (
            <div className="text-[11px] text-rose-800 dark:text-rose-200 bg-rose-50/70 dark:bg-rose-950/25 border border-rose-300 dark:border-rose-800 p-3">
              جدول <code className="font-mono">public.poem_import_batches</code> غير مهيّأ بعد في قاعدة البيانات. طبّق{' '}
              <code className="font-mono">supabase/migrations/013_poets_encyclopedia.sql</code> في Supabase SQL Editor لتفعيل الاستيراد الدُفعي القابل للاستئناف.
            </div>
          )}
          {batches.map((b) => {
            const pct = b.total > 0 ? Math.min(100, Math.round((b.processed / b.total) * 100)) : 0;
            return (
              <div key={b.id} className="ios-card p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">{b.query}</p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      التقدّم: {b.processed}/{b.total} ({pct}%) · مستوردة كمسودة: {b.succeeded} · مكرر: {b.skipped_duplicates} · اختلاف نسب: {b.attribution_warnings} · محجوب حقوقياً: 0 · فشل: {b.failed}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {b.failed > 0 && (
                      <button
                        type="button"
                        disabled={busyBatchId === b.id}
                        onClick={() => void handleRetryFailedBatchItems(b)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-amber-300 text-amber-800 dark:border-amber-700 dark:text-amber-200 hover:bg-amber-50 dark:hover:bg-amber-950/30 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>إعادة محاولة الفاشل فقط ({b.failed})</span>
                      </button>
                    )}
                    {b.status === 'completed' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مكتملة</span>
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyBatchId === b.id}
                          onClick={() => void handleBatchStep(b.id, 'step')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold bg-accent text-white cursor-pointer disabled:opacity-50"
                        >
                          {busyBatchId === b.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          <span>تشغيل/استئناف</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyBatchId === b.id}
                          onClick={() => void handleBatchStep(b.id, 'pause')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold hairline text-ink cursor-pointer disabled:opacity-50"
                        >
                          <Pause className="w-3 h-3" />
                          <span>إيقاف مؤقت</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <div className="h-1.5 w-full bg-surface-subtle overflow-hidden">
                  <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                </div>
                {Array.isArray(b.items_log) && b.items_log.length > 0 && (
                  <div className="max-h-44 overflow-y-auto border-t border-[var(--border-hairline)] pt-2 space-y-1.5 text-[11px]">
                    {b.items_log.slice(0, 30).map((entry, idx) => {
                      const queueIdx = Array.isArray(b.items_queue)
                        ? b.items_queue.findIndex(
                            (q) =>
                              String((q as Record<string, unknown>).title || '').trim() === entry.title &&
                              String((q as Record<string, unknown>).poetName || (q as Record<string, unknown>).poet_name || '').trim() === entry.poetName
                          )
                        : -1;
                      const queueRaw = queueIdx >= 0 ? (b.items_queue[queueIdx] as Record<string, unknown>) : null;
                      return (
                        <div key={idx} className="flex flex-wrap items-center justify-between gap-2 text-ink-secondary">
                          <p className="min-w-0 flex-1">
                            <span className="font-bold text-ink">{entry.title}</span> ({entry.poetName}) — {entry.reason}
                          </p>
                          {entry.status !== 'imported' && queueIdx >= 0 && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={busyBatchId === b.id}
                                onClick={() => void handleConvertBatchItemToDraft(b.id, queueIdx)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
                              >
                                <FileEdit className="w-2.5 h-2.5" />
                                <span>تحويل إلى مسودة</span>
                              </button>
                              {queueRaw && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenStagedDraftDirectly({
                                      id: `batch-item-${queueIdx}`,
                                      selected: true,
                                      title: String(queueRaw.title || entry.title),
                                      poetName: String(queueRaw.poetName || queueRaw.poet_name || entry.poetName),
                                      era: String(queueRaw.era || 'غير محدد'),
                                      poemType: String(queueRaw.poemType || 'غير محدد'),
                                      theme: String(queueRaw.theme || 'غير محدد'),
                                      meter: String(queueRaw.meter || ''),
                                      rawText: String(queueRaw.rawText ?? queueRaw.bodyText ?? queueRaw.body_text ?? ''),
                                      sourceUrl: String(queueRaw.sourceUrl || queueRaw.source_url || ''),
                                      rightsStatus: 'user_supplied',
                                      deathYearGregorian:
                                        typeof queueRaw.deathYearGregorian === 'number'
                                          ? queueRaw.deathYearGregorian
                                          : null,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold hairline text-ink hover:border-accent cursor-pointer"
                                >
                                  <span>فتح بالمحرر</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      <BulkPoetryLibraryImporterModal
        open={bulkModalOpen}
        onClose={() => setBulkModalOpen(false)}
        existingPoems={existingPoems}
        onCompleted={() => {
          onRefreshPoems();
          void loadData();
        }}
      />
    </div>
  );
};
