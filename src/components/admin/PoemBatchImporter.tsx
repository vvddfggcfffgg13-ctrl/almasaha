import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileEdit,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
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
import {
  createPoemBatch,
  fetchPoemBatches,
  fetchPoetsSourceStatus,
  stepPoemBatch,
  type AldiwanProbeStatus,
} from '../../services/poetsService';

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

  // Search / filter state (across internal poems + staged batch)
  const [searchTitle, setSearchTitle] = useState('');
  const [searchPoet, setSearchPoet] = useState('');
  const [searchVerse, setSearchVerse] = useState('');
  const [filterEra, setFilterEra] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterTheme, setFilterTheme] = useState('all');

  // Batch staging state
  const [batchName, setBatchName] = useState('دفعة قصائد قيد المراجعة');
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
  const [singleLicense, setSingleLicense] = useState<'' | 'public_domain' | 'open_licensed' | 'original' | 'permission_required'>('');
  const [singleText, setSingleText] = useState('');
  const [creatingBatch, setCreatingBatch] = useState(false);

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
      toast(err instanceof Error ? err.message : 'تعذّر تحميل دفعات استيراد القصائد.', 'error');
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
        poet_name: (p as unknown as { poet_name?: string | null }).poet_name || p.subtitle?.split('—')[0]?.trim() || null,
        body_text: p.body_text || p.excerpt || null,
        slug: p.slug,
      })),
    [existingPoems]
  );

  // Live filter across existing poems inside ALMASAHA (`public.articles` kind='poem')
  const matchedExistingPoems = useMemo(() => {
    const qT = normalizeForSearchComparison(searchTitle);
    const qP = normalizeForSearchComparison(searchPoet);
    const qV = normalizeForSearchComparison(searchVerse);
    return existingPoems.filter((p) => {
      const poetName = (p as unknown as { poet_name?: string | null }).poet_name || p.subtitle || '';
      const body = p.body_text || p.excerpt || '';
      if (qT && !normalizeForSearchComparison(p.title).includes(qT)) return false;
      if (qP && !normalizeForSearchComparison(poetName).includes(qP)) return false;
      if (qV && !normalizeForSearchComparison(body).includes(qV)) return false;
      if (filterType !== 'all' && (p.poetry_type || '') !== filterType) return false;
      if (filterTheme !== 'all' && !normalizeForSearchComparison(`${p.subtitle || ''} ${p.excerpt || ''}`).includes(normalizeForSearchComparison(filterTheme))) {
        return false;
      }
      if (filterEra !== 'all' && !normalizeForSearchComparison(`${p.subtitle || ''} ${p.excerpt || ''}`).includes(normalizeForSearchComparison(filterEra))) {
        return false;
      }
      return true;
    });
  }, [existingPoems, searchTitle, searchPoet, searchVerse, filterEra, filterType, filterTheme]);

  const handleAddSingleCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleTitle.trim() || !singleText.trim()) {
      toast('أدخل عنوان القصيدة ونص الأبيات على الأقل.', 'error');
      return;
    }
    const parsedYear = singleDeathYear.trim() ? Number(singleDeathYear.trim()) : null;
    const row: PoemCandidateRow = {
      id: `st-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      selected: true,
      title: singleTitle.trim(),
      poetName: singlePoet.trim() || 'شاعر غير محدد',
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
    setSingleTitle('');
    setSingleText('');
    setSingleMeter('');
    toast('أُضيفت القصيدة إلى جدول المعاينة والفرز قبل الاستيراد.', 'success');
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
          poetName: String(obj.poetName || obj.poet_name || obj.poet || 'شاعر غير محدد').trim(),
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
      setStaged((prev) => [...rows.filter((r) => r.title && r.rawText), ...prev]);
      setRawJsonInput('');
      toast(`تم تحميل ${rows.filter((r) => r.title && r.rawText).length} قصيدة إلى جدول المعاينة.`, 'success');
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
        return { row, parsed, rights, dup, mismatch };
      }),
    [staged, existingRefs]
  );

  const handleStartBatchImport = async () => {
    const selected = evaluatedStaged.filter((e) => e.row.selected);
    if (selected.length === 0) {
      toast('اختر قصيدة واحدة على الأقل للاستيراد.', 'error');
      return;
    }
    setCreatingBatch(true);
    try {
      const created = await createPoemBatch({
        query: batchName.trim() || 'دفعة استيراد قصائد',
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
      toast(`أُنشئت دفعة استيراد (${created.total} قصيدة) جاهزة للتشغيل كمسودات داخل قسم القصائد.`, 'success');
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
          `تقدّم الدفعة: ${updated.processed}/${updated.total} · مستوردة كمسودة: ${updated.succeeded} · مكرر: ${updated.skipped_duplicates} · اختلاف نسب: ${updated.attribution_warnings} · محجوب حقوقياً: ${updated.blocked_rights}`,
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
      {/* Header notice */}
      <div className="ios-card p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-ink flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent" />
            <span>استيراد القصائد (دفعات قابلة للاستئناف داخل نظام القصائد الحالي)</span>
          </h3>
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>تحديث</span>
          </button>
        </div>
        <p className="text-[11px] text-ink-muted leading-relaxed">
          تُحفظ جميع القصائد المستوردة كمسودات داخل جدول <code className="font-mono">public.articles</code> (<code className="font-mono">kind=poem</code>) وتُفتح مباشرة في محرر القصائد المعتمد دون أي نظام موازٍ. لا يُخمَّن البحر أو العصر أو النسب عند نقص البيانات، وتُحفظ بيانات المصدر والحقوق داخلياً فقط.
        </p>
        {aldiwanProbe && (
          <div className="flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-300/60 dark:border-amber-800 p-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              حالة مصدر aldiwan.net: <strong>{aldiwanProbe.accessStatus === 'blocked_by_cloudflare' ? 'محمي بتحدي Cloudflare (HTTP 403 — بدون تجاوز للحماية)' : aldiwanProbe.accessStatus}</strong> — استخدم الاستيراد المنظّم بالنص أو JSON للمصادر المسموح بها أو التراثية.
            </span>
          </div>
        )}
        {migrationRequired && (
          <div className="text-[11px] text-rose-800 dark:text-rose-200 bg-rose-50/70 dark:bg-rose-950/25 border border-rose-300 dark:border-rose-800 p-2.5">
            جدول <code className="font-mono">public.poem_import_batches</code> غير مهيّأ بعد في قاعدة البيانات. طبّق <code className="font-mono">supabase/migrations/013_poets_encyclopedia.sql</code> في Supabase SQL Editor لتفعيل تتبّع الدفعات القابلة للاستئناف.
          </div>
        )}
      </div>

      {/* 1. Search existing poems */}
      <section className="ios-card p-4 space-y-3">
        <h4 className="text-xs font-bold text-ink flex items-center gap-1.5">
          <Search className="w-3.5 h-3.5 text-accent" />
          <span>بحث وفرز القصائد الحالية في المجلة ({matchedExistingPoems.length} / {existingPoems.length})</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={searchTitle}
            onChange={(e) => setSearchTitle(e.target.value)}
            placeholder="عنوان القصيدة..."
            className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink"
          />
          <input
            type="text"
            value={searchPoet}
            onChange={(e) => setSearchPoet(e.target.value)}
            placeholder="اسم الشاعر..."
            className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink"
          />
          <input
            type="text"
            value={searchVerse}
            onChange={(e) => setSearchVerse(e.target.value)}
            placeholder="عبارة أو شطر من القصيدة..."
            className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select value={filterEra} onChange={(e) => setFilterEra(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
            <option value="all">جميع العصور</option>
            {POET_ERAS.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
          <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
            <option value="all">جميع أنواع القصيدة</option>
            {POEM_IMPORT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={filterTheme} onChange={(e) => setFilterTheme(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
            <option value="all">جميع الأغراض الشعرية</option>
            {POEM_IMPORT_THEMES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        {(searchTitle || searchPoet || searchVerse || filterEra !== 'all' || filterType !== 'all' || filterTheme !== 'all') && (
          <div className="border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] max-h-56 overflow-y-auto">
            {matchedExistingPoems.length === 0 ? (
              <p className="p-3 text-[11px] text-ink-muted text-center">لا توجد قصائد مطابقة في السجل الحالي.</p>
            ) : (
              matchedExistingPoems.slice(0, 20).map((poem) => (
                <div key={poem.id} className="p-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-ink truncate">{poem.title}</p>
                    <p className="text-[11px] text-ink-muted truncate">
                      {poem.subtitle || '—'} · {poem.status === 'published' ? 'منشورة' : 'مسودة'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPoemInEditor(poem)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer"
                  >
                    <FileEdit className="w-3 h-3" />
                    <span>فتح في المحرر</span>
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* 2. Stage single poem or JSON batch */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleAddSingleCandidate} className="ios-card p-4 space-y-3">
          <h4 className="text-xs font-bold text-ink">إضافة قصيدة إلى جدول المعاينة (تحفظ الحروف العراقية گ چ ژ پ)</h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input type="text" required value={singleTitle} onChange={(e) => setSingleTitle(e.target.value)} placeholder="عنوان القصيدة *" className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink" />
            <input type="text" value={singlePoet} onChange={(e) => setSinglePoet(e.target.value)} placeholder="اسم الشاعر" className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink" />
            <select value={singleEra} onChange={(e) => setSingleEra(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
              {POET_ERAS.map((e) => <option key={e} value={e}>العصر: {e}</option>)}
            </select>
            <select value={singleType} onChange={(e) => setSingleType(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
              {POEM_IMPORT_TYPES.map((t) => <option key={t} value={t}>النوع: {t}</option>)}
            </select>
            <select value={singleTheme} onChange={(e) => setSingleTheme(e.target.value)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
              {POEM_IMPORT_THEMES.map((t) => <option key={t} value={t}>الغرض: {t}</option>)}
            </select>
            <input type="text" value={singleMeter} onChange={(e) => setSingleMeter(e.target.value)} placeholder="البحر (اتركه فارغاً إن غير مؤكد)" className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink" />
            <input type="number" value={singleDeathYear} onChange={(e) => setSingleDeathYear(e.target.value)} placeholder="سنة وفاة الشاعر (ميلادي)" className="min-h-[36px] px-3 bg-canvas hairline text-xs text-ink" />
            <select value={singleLicense} onChange={(e) => setSingleLicense(e.target.value as typeof singleLicense)} className="min-h-[36px] px-2.5 bg-canvas hairline text-xs text-ink">
              <option value="">تصنيف الحقوق تلقائياً</option>
              <option value="public_domain">ملكية عامة / تراثي</option>
              <option value="open_licensed">مرخّص مفتوح</option>
              <option value="original">عمل أصلي / تصريح مباشر</option>
              <option value="permission_required">محمي (يتطلب إذناً)</option>
            </select>
          </div>
          <input type="url" dir="ltr" value={singleSourceUrl} onChange={(e) => setSingleSourceUrl(e.target.value)} placeholder="رابط المصدر (داخلي فقط)" className="w-full min-h-[36px] px-3 bg-canvas hairline text-xs text-ink text-left" />
          <textarea
            rows={5}
            required
            value={singleText}
            onChange={(e) => setSingleText(e.target.value)}
            placeholder="الصق أبيات القصيدة (كل بيت بسطر، استخدم ... أو *** أو Tab للفصل بين الصدر والعجز)..."
            className="w-full p-3 bg-canvas hairline text-xs text-ink leading-relaxed"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-ink text-bg cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>إضافة للمعاينة</span>
          </button>
        </form>

        <div className="ios-card p-4 space-y-3">
          <h4 className="text-xs font-bold text-ink">استيراد دفعة JSON منظّمة (مع فحص الحقوق والتكرار واختلاف النسب)</h4>
          <textarea
            rows={9}
            dir="ltr"
            value={rawJsonInput}
            onChange={(e) => setRawJsonInput(e.target.value)}
            placeholder={'[{"title":"عنوان القصيدة","poetName":"اسم الشاعر","era":"العصر العباسي","poemType":"قصيدة عمودية","theme":"الحكمة","meter":"","rawText":"شطر أول ... شطر ثانٍ"}]'}
            className="w-full p-3 bg-canvas hairline text-[11px] font-mono text-ink text-left"
          />
          <button type="button" onClick={handleParseJsonBatch} disabled={!rawJsonInput.trim()} className="px-4 py-1.5 text-xs font-bold border border-[var(--border-hairline)] text-ink hover:border-accent cursor-pointer disabled:opacity-50">
            تحليل JSON وإضافة للمعاينة
          </button>
        </div>
      </section>

      {/* 3. Preview & checkbox selection table */}
      {evaluatedStaged.length > 0 && (
        <section className="ios-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-ink">معاينة الدفعة قبل الاستيراد ({evaluatedStaged.filter((x) => x.row.selected).length} محددة من {evaluatedStaged.length})</h4>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input type="text" value={batchName} onChange={(e) => setBatchName(e.target.value)} placeholder="اسم الدفعة" className="min-h-[34px] px-2.5 bg-canvas hairline text-xs" />
              <label className="text-[11px] text-ink-muted flex items-center gap-1">
                حجم الدفعة:
                <input type="number" min={1} max={20} value={batchSize} onChange={(e) => setBatchSize(Math.min(20, Math.max(1, Number(e.target.value) || 5)))} className="w-14 min-h-[34px] px-2 bg-canvas hairline text-xs tabular-nums" />
              </label>
              <button
                type="button"
                disabled={creatingBatch}
                onClick={() => void handleStartBatchImport()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold bg-accent text-white hover:opacity-95 cursor-pointer disabled:opacity-50"
              >
                {creatingBatch ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>إنشاء دفعة الاستيراد</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)]">
            {evaluatedStaged.map(({ row, parsed, rights, dup, mismatch }) => (
              <div key={row.id} className="p-3 flex items-start gap-3 text-xs">
                <input
                  type="checkbox"
                  checked={row.selected}
                  onChange={(e) =>
                    setStaged((prev) =>
                      prev.map((r) => (r.id === row.id ? { ...r, selected: e.target.checked } : r))
                    )
                  }
                  className="mt-1 accent-accent"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-ink">{row.title}</span>
                    <span className="text-ink-muted">{row.poetName}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 border ${RIGHTS_STATUS_META[rights.status].tone}`}>
                      {RIGHTS_STATUS_META[rights.status].label}
                    </span>
                    <span className="text-[10px] text-ink-muted">{parsed.hemistichPairs.length} بيت/سطر</span>
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {[row.era, row.poemType, row.theme, row.meter ? `البحر: ${row.meter}` : 'البحر: غير محدد'].join(' · ')}
                  </p>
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
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Persistent resumable poem batches */}
      <section className="space-y-3">
        <h4 className="text-xs font-bold text-ink">الدفعات المحفوظة والقابلة للاستئناف ({batches.length})</h4>
        {batches.length === 0 ? (
          <div className="ios-card p-6 text-center text-xs text-ink-muted">
            لا توجد دفعات استيراد قصائد محفوظة حالياً.
          </div>
        ) : (
          batches.map((b) => {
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
                          {busyBatchId === b.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                          <span>تشغيل/استئناف ({b.batch_size})</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyBatchId === b.id}
                          onClick={() => void handleBatchStep(b.id, 'pause')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-ink cursor-pointer disabled:opacity-50"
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
          })
        )}
      </section>
    </div>
  );
};
