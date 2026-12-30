import { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Globe, Loader2, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import {
  FIGURE_WORK_TYPES,
  POET_WORK_TYPES,
  getWorkTypeLabel,
  type DiscoveredWorkCandidate,
  type EncyclopediaWorkRecord,
  type SourceConnectorHealth,
  type WorkOwnerType,
  type WorkType,
} from '../../lib/encyclopediaConfig';
import {
  createOwnerWork,
  deleteOwnerWork,
  discoverOwnerWorks,
  fetchOwnerWorks,
  updateOwnerWork,
} from '../../services/encyclopediaService';

interface OwnerOption {
  id: string;
  full_name: string;
  english_name?: string;
}

interface WorksManagerPanelProps {
  ownerType: WorkOwnerType;
  owners: OwnerOption[];
}

export function WorksManagerPanel({ ownerType, owners }: WorksManagerPanelProps) {
  const workTypes = ownerType === 'poet' ? POET_WORK_TYPES : FIGURE_WORK_TYPES;
  const heading = ownerType === 'poet' ? 'دواوين الشعر والأعمال الأدبية للشعراء' : 'أعمال ومؤلفات وإنجازات الشخصيات';
  const ownerLabel = ownerType === 'poet' ? 'الشاعر' : 'الشخصية';

  const [selectedOwnerId, setSelectedOwnerId] = useState<string>('');
  const [works, setWorks] = useState<EncyclopediaWorkRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Manual add form
  const [title, setTitle] = useState('');
  const [workType, setWorkType] = useState<WorkType>(ownerType === 'poet' ? 'diwan' : 'book');
  const [yearInfo, setYearInfo] = useState('');
  const [description, setDescription] = useState('');
  const [language, setLanguage] = useState('ar');
  const [saving, setSaving] = useState(false);

  // Multi-source discovery
  const [discovering, setDiscovering] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredWorkCandidate[]>([]);
  const [connectors, setConnectors] = useState<SourceConnectorHealth[]>([]);
  const [importingTitle, setImportingTitle] = useState<string | null>(null);

  const selectedOwner = owners.find((o) => o.id === selectedOwnerId) || null;

  const loadWorks = async (ownerId?: string) => {
    setLoading(true);
    setError(null);
    const res = await fetchOwnerWorks(ownerType, ownerId || undefined);
    setLoading(false);
    if (!res.ok) {
      setMigrationRequired(Boolean(res.migrationRequired));
      setError(res.error || 'تعذّر تحميل سجل الأعمال.');
      return;
    }
    setMigrationRequired(false);
    setWorks(res.works);
  };

  useEffect(() => {
    void loadWorks(selectedOwnerId || undefined);
  }, [ownerType, selectedOwnerId]);

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOwnerId) {
      setError(`اختر ${ownerLabel} أولاً قبل إضافة العمل.`);
      return;
    }
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await createOwnerWork(ownerType, {
      owner_id: selectedOwnerId,
      title: title.trim(),
      work_type: workType,
      year_info: yearInfo.trim(),
      short_description: description.trim(),
      language,
      status: 'draft',
    });
    setSaving(false);
    if (!res.ok) {
      setError(res.error || 'تعذّر حفظ العمل.');
      return;
    }
    setTitle('');
    setYearInfo('');
    setDescription('');
    setNotice('تم حفظ العمل كمسودة بنجاح.');
    void loadWorks(selectedOwnerId);
  };

  const handleDiscover = async () => {
    if (!selectedOwner) {
      setError(`اختر ${ownerLabel} أولاً لاكتشاف أعماله تلقائياً.`);
      return;
    }
    setDiscovering(true);
    setError(null);
    setNotice(null);
    const res = await discoverOwnerWorks(ownerType, {
      ownerId: selectedOwner.id,
      ownerName: selectedOwner.full_name,
      englishName: selectedOwner.english_name,
      limit: 16,
    });
    setDiscovering(false);
    if (!res.ok) {
      setError(res.error || 'تعذّر البحث عن الأعمال.');
      return;
    }
    setDiscovered(res.works);
    setConnectors(res.connectors);
    if (res.works.length === 0) {
      setNotice('لم يُعثر على أعمال جديدة لهذا الاسم في المصادر المتاحة حالياً.');
    }
  };

  const handleImportCandidate = async (c: DiscoveredWorkCandidate) => {
    if (!selectedOwnerId) return;
    setImportingTitle(c.title);
    setError(null);
    const res = await createOwnerWork(ownerType, {
      owner_id: selectedOwnerId,
      title: c.title,
      work_type: c.workType,
      year_info: c.yearInfo,
      short_description: c.shortDescription,
      language: c.language,
      external_ref: c.externalRef || null,
      source_name: c.sourceName,
      source_url: c.sourceUrl || null,
      rights_status: c.rightsStatus,
      rights_note: c.rightsNote,
      status: 'draft',
    });
    setImportingTitle(null);
    if (!res.ok) {
      setError(res.error || 'تعذّر استيراد العمل.');
      return;
    }
    setDiscovered((prev) => prev.map((x) => (x.normalizedTitle === c.normalizedTitle ? { ...x, duplicate: true, duplicateReason: 'تم الاستيراد' } : x)));
    setNotice(`تم استيراد «${c.title}» كمسودة.`);
    void loadWorks(selectedOwnerId);
  };

  const togglePublish = async (w: EncyclopediaWorkRecord) => {
    const nextStatus = w.status === 'published' ? 'draft' : 'published';
    const res = await updateOwnerWork(ownerType, w.id, { status: nextStatus, verified: nextStatus === 'published' });
    if (!res.ok) {
      setError(res.error || 'تعذّر تحديث حالة النشر.');
      return;
    }
    setWorks((prev) => prev.map((x) => (x.id === w.id ? { ...x, status: nextStatus, verified: nextStatus === 'published' } : x)));
  };

  const handleDelete = async (id: string) => {
    const res = await deleteOwnerWork(ownerType, id);
    if (!res.ok) {
      setError(res.error || 'تعذّر حذف العمل.');
      return;
    }
    setWorks((prev) => prev.filter((x) => x.id !== id));
  };

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-ink flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent" />
            <span>{heading}</span>
          </h3>
          <p className="text-xs text-ink-muted">
            مفصولة بالكامل داخل جدول الأعمال المستقل مع منع التكرار وإخفاء المصادر عن الصفحات العامة.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadWorks(selectedOwnerId || undefined)}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-surface hairline text-ink hover:border-accent cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث</span>
        </button>
      </div>

      {migrationRequired && (
        <div className="p-3 border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200">
          يتطلب هذا القسم تطبيق <code>supabase/migrations/015_encyclopedia_separation_works_and_discovery_state.sql</code> في Supabase SQL Editor.
        </div>
      )}

      {error && <div className="p-3 border border-rose-500/35 bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200">{error}</div>}
      {notice && <div className="p-3 border border-emerald-500/35 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-200">{notice}</div>}

      {/* Owner selector + auto discover */}
      <div className="p-4 border border-[var(--border-hairline)] bg-surface space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <label className="md:col-span-2 space-y-1">
            <span className="text-xs font-semibold text-ink">اختر {ownerLabel}</span>
            <select
              value={selectedOwnerId}
              onChange={(e) => {
                setSelectedOwnerId(e.target.value);
                setDiscovered([]);
              }}
              className="w-full min-h-[40px] px-3 bg-surface hairline text-xs text-ink"
            >
              <option value="">— عرض الكل أو اختر {ownerLabel} للإضافة والاكتشاف —</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name}{o.english_name ? ` (${o.english_name})` : ''}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!selectedOwner || discovering}
            onClick={() => void handleDiscover()}
            className="min-h-[40px] px-4 inline-flex items-center justify-center gap-2 bg-accent text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {discovering ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>اكتشاف الأعمال من المصادر المفتوحة</span>
          </button>
        </div>

        {/* Manual Add Form */}
        <form onSubmit={(e) => void handleAddManual(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-3 border-t border-[var(--border-hairline)]">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان العمل أو الديوان أو الكتاب..."
            className="md:col-span-4 min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
            required
          />
          <select
            value={workType}
            onChange={(e) => setWorkType(e.target.value as WorkType)}
            className="md:col-span-2 min-h-[38px] px-2 bg-surface hairline text-xs text-ink"
          >
            {workTypes.map((wt) => (
              <option key={wt.id} value={wt.id}>{wt.label}</option>
            ))}
          </select>
          <input
            type="text"
            value={yearInfo}
            onChange={(e) => setYearInfo(e.target.value)}
            placeholder="السنة"
            className="md:col-span-1 min-h-[38px] px-2 bg-surface hairline text-xs text-ink"
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="md:col-span-1 min-h-[38px] px-2 bg-surface hairline text-xs text-ink"
          >
            <option value="ar">عربي</option>
            <option value="en">EN</option>
            <option value="multi">متعدد</option>
          </select>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="وصف موجز (اختياري)"
            className="md:col-span-2 min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
          />
          <button
            type="submit"
            disabled={saving || !selectedOwnerId}
            className="md:col-span-2 min-h-[38px] px-3 inline-flex items-center justify-center gap-1.5 bg-ink text-surface text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            <span>إضافة عمل</span>
          </button>
        </form>
      </div>

      {/* Connector Status Badges (Admin Only) */}
      {connectors.length > 0 && (
        <div className="flex flex-wrap gap-2 text-[11px]">
          {connectors.map((c) => (
            <span
              key={c.id}
              className={`px-2 py-1 border ${
                c.status === 'available'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : c.status === 'needs_key'
                  ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                  : 'border-stone-400/35 bg-surface-subtle text-ink-muted'
              }`}
            >
              {c.name}: {c.status === 'available' ? `${c.count ?? 0} نتيجة` : c.status === 'needs_key' ? 'يتطلب مفتاح' : 'غير متاح مؤقتاً'}
            </span>
          ))}
        </div>
      )}

      {/* Discovered Candidates */}
      {discovered.length > 0 && (
        <div className="border border-[var(--border-hairline)] bg-surface divide-y divide-[var(--border-hairline)]">
          <div className="px-4 py-2.5 bg-surface-subtle text-xs font-bold text-ink flex items-center gap-2">
            <Globe className="w-4 h-4 text-accent" />
            <span>نتائج الاكتشاف ({discovered.length}) — المصدر ظاهر للإدارة فقط</span>
          </div>
          {discovered.map((c) => (
            <div key={`${c.sourceId}-${c.normalizedTitle}`} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-bold text-ink">{c.title}</p>
                <p className="text-[11px] text-ink-muted">
                  {[getWorkTypeLabel(c.workType), c.yearInfo, `المصدر الداخلي: ${c.sourceName}`].filter(Boolean).join(' · ')}
                </p>
                {c.shortDescription && <p className="text-xs text-ink-secondary line-clamp-1">{c.shortDescription}</p>}
              </div>
              {c.duplicate ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {c.duplicateReason || 'مسجّل مسبقاً'}
                </span>
              ) : (
                <button
                  type="button"
                  disabled={importingTitle === c.title}
                  onClick={() => void handleImportCandidate(c)}
                  className="px-3 py-1.5 bg-accent text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {importingTitle === c.title ? 'جارٍ الاستيراد...' : 'استيراد كمسودة'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Existing Saved Works */}
      <div className="border border-[var(--border-hairline)] bg-surface divide-y divide-[var(--border-hairline)]">
        <div className="px-4 py-2.5 bg-surface-subtle text-xs font-bold text-ink">
          الأعمال المسجّلة ({works.length})
        </div>
        {loading ? (
          <div className="p-8 flex justify-center text-ink-muted"><Loader2 className="w-5 h-5 animate-spin" /></div>
        ) : works.length === 0 ? (
          <div className="p-6 text-center text-xs text-ink-muted">لا توجد أعمال مسجّلة ضمن هذا النطاق بعد.</div>
        ) : (
          works.map((w) => (
            <div key={w.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-bold text-ink">{w.title}</p>
                <p className="text-[11px] text-ink-muted">
                  {[
                    getWorkTypeLabel(w.work_type),
                    w.year_info,
                    w.status === 'published' ? 'منشور' : w.status === 'in_review' ? 'للمراجعة' : 'مسودة',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void togglePublish(w)}
                  className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                    w.status === 'published'
                      ? 'border-amber-500/35 text-amber-800 dark:text-amber-200'
                      : 'border-emerald-500/35 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  {w.status === 'published' ? 'إرجاع لمسودة' : 'نشر'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(w.id)}
                  className="p-1.5 text-rose-700 hover:bg-rose-500/10 cursor-pointer"
                  aria-label="حذف العمل"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
