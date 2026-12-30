import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileEdit,
  Feather,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { Article } from '../../types/database';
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
} from '../../lib/poetsConfig';
import { classifyNonPoetryContamination } from '../../lib/factCheckAudit';
import {
  createPoemBatch,
  fetchPoemBatches,
  fetchPoetsSourceStatus,
  stepPoemBatch,
  type AldiwanProbeStatus,
} from '../../services/poetsService';

const PLACEHOLDER_TITLE_RE =
  /^(بدون عنوان|عنوان غير محدد|غير محدد|غير معروف|مسودة جديدة|اختبار|تجربة|test|untitled|n\/a|unknown|placeholder)$/i;

const UNATTRIBUTED_POET_RE =
  /^(|شاعر غير محدد|غير محدد|غير معروف|مجهول|مجهول المؤلف|بدون مؤلف|unknown|anonymous)$/i;

function evaluateCandidateGuard(title: string, poetName: string, rawText: string): {
  blocked: boolean;
  reason: string | null;
} {
  const cleanTitle = title.trim();
  const cleanPoet = poetName.trim();
  if (!cleanTitle || !rawText.trim()) {
    return { blocked: true, reason: 'العنوان أو نص القصيدة مفقود.' };
  }
  if (PLACEHOLDER_TITLE_RE.test(cleanTitle)) {
    return { blocked: true, reason: 'عنوان مؤقت أو فارغ غير صالح للاستيراد في ديوان الشعر.' };
  }
  const contamination = classifyNonPoetryContamination(`${cleanTitle}\n${cleanPoet}`, rawText);
  if (contamination) {
    return { blocked: true, reason: `محجوب: ${contamination.label}` };
  }
  if (UNATTRIBUTED_POET_RE.test(cleanPoet)) {
    return { blocked: true, reason: 'يجب تحديد اسم الشاعر (يُمنع الاستيراد باسم «شاعر غير محدد» أو مجهول).' };
  }
  const nonEmptyLines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const compactChars = rawText.replace(/\s+/g, '').length;
  if (nonEmptyLines.length < 2 || compactChars < 24) {
    return { blocked: true, reason: 'النص قصير جداً أو مقتطف من سطر واحد — لا يُقبل كقصيدة كاملة.' };
  }
  return { blocked: false, reason: null };
}

interface PoemCandidateRow {
  id: string;
  selected: boolean;
  title: string;
  poetName: string;
  era: string;
  poemType: string;
  theme: string;
  meter: string;
  rawText: string;
  sourceUrl: string;
  deathYearGregorian: number | null;
  explicitLicense?: 'public_domain' | 'open_licensed' | 'original' | 'permission_required';
}

interface PoemBatchImporterProps {
  existingPoems: Article[];
  onOpenPoemInEditor: (article: Article) => void;
  onRefreshPoems: () => void;
}

export const PoemBatchImporter: React.FC<PoemBatchImporterProps> = ({
  existingPoems,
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
  const [singleLicense, setSingleLicense] = useState<
    '' | 'public_domain' | 'open_licensed' | 'original' | 'permission_required'
  >('');
  const [singleText, setSingleText] = useState('');
  const [creatingBatch, setCreatingBatch] = useState(false);

  // "استيراد شاعر" quick selector
  const [poetImportName, setPoetImportName] = useState('');
  const [previewStagedId, setPreviewStagedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, stRes] = await Promise.all([
        fetchPoemBatches(),
        fetchPoetsSourceStatus().catch(() => null),
      ]);
      setBatches(bRes.batches);
      setMigrationRequired(Boolean(bRes.migrationRequired));
      if (stRes?.aldiwan) setAldiwanProbe(stRes.aldiwan);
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
      rawText: singleText.trim(),
      sourceUrl: singleSourceUrl.trim(),
      deathYearGregorian: parsedYear && Number.isFinite(parsedYear) ? parsedYear : null,
      explicitLicense: singleLicense || undefined,
    };
    setStaged((prev) => [row, ...prev]);
    setPreviewStagedId(row.id);
    setSingleTitle('');
    setSingleText('');
    setSingleMeter('');
    toast('أُضيفت القصيدة إلى القائمة النصية للمعاينة قبل الاستيراد.', 'success');
  };

  const handleParseJsonBatch = () => {
    try {
      const parsed = JSON.parse(rawJsonInput) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        toast('أدخل مصفوفة JSON غير فارغة من القصائد.', 'error');
        return;
      }
      const rows: PoemCandidateRow[] = parsed.map((raw, idx) => {
        const obj = raw as Record<string, unknown>;
        return {
          id: `json-${Date.now()}-${idx}`,
          selected: true,
          title: String(obj.title || '').trim(),
          poetName: String(
            obj.poetName || obj.poet_name || obj.poet || poetImportName || 'شاعر غير محدد'
          ).trim(),
          era: String(obj.era || 'غير محدد').trim(),
          poemType: String(obj.poemType || obj.type || 'غير محدد').trim(),
          theme: String(obj.theme || 'غير محدد').trim(),
          meter: typeof obj.meter === 'string' ? obj.meter.trim() : '',
          rawText: String(obj.rawText || obj.body || obj.text || '').trim(),
          sourceUrl: typeof obj.sourceUrl === 'string' ? obj.sourceUrl.trim() : '',
          deathYearGregorian:
            typeof obj.deathYearGregorian === 'number' ? obj.deathYearGregorian : null,
          explicitLicense: obj.explicitLicense as PoemCandidateRow['explicitLicense'],
        };
      });
      const validRows = rows.filter((r) => r.title && r.rawText).map((r) => {
        const g = evaluateCandidateGuard(r.title, r.poetName, r.rawText);
        return g.blocked ? { ...r, selected: false } : r;
      });
      const blockedCount = validRows.filter((r) => !r.selected).length;
      setStaged((prev) => [...validRows, ...prev]);
      if (validRows[0]) setPreviewStagedId(validRows[0].id);
      setRawJsonInput('');
      toast(
        blockedCount > 0
          ? `أُضيف ${validRows.length} عنصر للمعاينة (حُجب تلقائياً ${blockedCount} سجل غير صالح/غير شعري/مقتطف).`
          : `تمت إضافة ${validRows.length} قصيدة إلى القائمة النصية للمعاينة.`,
        blockedCount > 0 ? 'info' : 'success'
      );
    } catch {
      toast('صيغة JSON غير صالحة.', 'error');
    }
  };

  const evaluatedStaged = useMemo(
    () =>
      staged.map((row) => {
        const parsed = parseImportedPoemText(row.rawText);
        const rights = classifyPoemRights({
          era: row.era === 'غير محدد' ? undefined : row.era,
          deathYearGregorian: row.deathYearGregorian,
          explicitLicense: row.explicitLicense,
        });
        const dup = detectDuplicatePoem(row.title, row.poetName, parsed.versesRaw, existingRefs);
        const mismatch = detectPoemAttributionMismatch(row.title, row.poetName, existingRefs);
        const guard = evaluateCandidateGuard(row.title, row.poetName, parsed.versesRaw || row.rawText);
        return { row, parsed, rights, dup, mismatch, guard };
      }),
    [staged, existingRefs]
  );

  const handleOpenStagedDraftDirectly = (row: PoemCandidateRow) => {
    const parsed = parseImportedPoemText(row.rawText);
    const metaParts = [
      row.poetName && row.poetName !== 'شاعر غير محدد' ? row.poetName : '',
      row.era !== 'غير محدد' ? row.era : '',
      row.theme !== 'غير محدد' ? row.theme : '',
      row.meter ? `البحر: ${row.meter}` : '',
    ].filter(Boolean);
    const draftArticle = {
      id: '',
      title: row.title,
      slug: '',
      subtitle: metaParts.join(' — '),
      excerpt: parsed.versesRaw.split('\n').slice(0, 2).join('\n'),
      body_text: parsed.versesRaw,
      kind: 'poem',
      poetry_type: row.poemType !== 'غير محدد' ? row.poemType : null,
      status: 'draft',
    } as unknown as Article;
    onOpenPoemInEditor(draftArticle);
    toast('فُتحت القصيدة مباشرة في محرر الشعر كمسودة جديدة للمراجعة والحفظ.', 'success');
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
          rawText: s.row.rawText,
          sourceUrl: s.row.sourceUrl || undefined,
          deathYearGregorian: s.row.deathYearGregorian,
          explicitLicense: s.row.explicitLicense,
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
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      if (action === 'step') {
        onRefreshPoems();
        toast(
          `تقدّم الدفعة: ${updated.processed}/${updated.total} · مسودات جديدة: ${updated.succeeded} · مكرر: ${updated.skipped_duplicates} · اختلاف نسب: ${updated.attribution_warnings} · محجوب حقوقياً: ${updated.blocked_rights}`,
          'success'
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر متابعة دفعة القصائد.', 'error');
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
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold hairline text-ink hover:border-accent cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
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
              onChange={(e) => setSingleLicense(e.target.value as typeof singleLicense)}
              className="min-h-[38px] px-2.5 bg-canvas hairline text-xs text-ink"
            >
              <option value="">تصنيف الحقوق تلقائياً</option>
              <option value="public_domain">ملكية عامة / تراثي</option>
              <option value="open_licensed">مرخّص مفتوح</option>
              <option value="original">عمل أصلي / تصريح مباشر</option>
              <option value="permission_required">محمي (يتطلب إذناً)</option>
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

        {/* Expandable advanced JSON input tucked cleanly out of the way */}
        <details className="border-t border-[var(--border-hairline)] pt-3 group">
          <summary className="text-[11px] font-semibold text-ink-secondary cursor-pointer inline-flex items-center gap-1 hover:text-ink list-none">
            <ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />
            <span>خيارات متقدمة: لصق مجموعة قصائد شاعر (JSON)</span>
          </summary>
          <div className="mt-3 space-y-2">
            <textarea
              rows={5}
              dir="ltr"
              value={rawJsonInput}
              onChange={(e) => setRawJsonInput(e.target.value)}
              placeholder={'[{"title":"عنوان القصيدة","poetName":"اسم الشاعر","era":"العصر العباسي","poemType":"قصيدة عمودية","theme":"الحكمة","meter":"","rawText":"شطر أول ... شطر ثانٍ"}]'}
              className="w-full p-3 bg-canvas hairline text-[11px] font-mono text-ink text-left"
            />
            <button
              type="button"
              onClick={handleParseJsonBatch}
              disabled={!rawJsonInput.trim()}
              className="px-3.5 py-1.5 text-xs font-semibold hairline text-ink hover:border-accent cursor-pointer disabled:opacity-50"
            >
              إضافة القائمة للمعاينة
            </button>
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
                          row.theme,
                          row.meter ? `البحر: ${row.meter}` : 'البحر: غير محدد',
                        ].join(' · ')}
                      </p>
                      {guard.blocked && (
                        <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>{guard.reason}</span>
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
                      <span>فتح في محرر الشعر</span>
                    </button>
                  </div>

                  {isOpen && (
                    <pre
                      dir="rtl"
                      lang="ar-IQ"
                      className="mr-7 p-3 bg-surface hairline poem-verse text-sm text-ink-secondary whitespace-pre-wrap leading-[2] font-sans m-0 max-h-48 overflow-y-auto"
                    >
                      {parsed.versesRaw}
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
                      التقدّم: {b.processed}/{b.total} ({pct}%) · مستوردة كمسودة: {b.succeeded} · مكرر: {b.skipped_duplicates} · اختلاف نسب: {b.attribution_warnings} · محجوب حقوقياً: {b.blocked_rights} · فشل: {b.failed}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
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
                  <div className="max-h-36 overflow-y-auto border-t border-[var(--border-hairline)] pt-2 space-y-1 text-[11px]">
                    {b.items_log.slice(0, 15).map((entry, idx) => (
                      <p key={idx} className="text-ink-secondary">
                        <span className="font-bold text-ink">{entry.title}</span> ({entry.poetName}) — {entry.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
};
