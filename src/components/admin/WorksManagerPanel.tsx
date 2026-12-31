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
import { evaluateWorkEligibility } from '../../lib/publishEligibility';
import { BulkActionBar } from './BulkActionBar';
import { BulkDeleteConfirmModal } from './BulkDeleteConfirmModal';
import { BulkPublishModal } from './BulkPublishModal';
import {
  AdminButton,
  AdminIconButton,
  AdminNotice,
  AdminPageHeader,
  AdminStatusLabel,
  AdminSurface,
  articleStatusTone,
} from './ui/AdminUI';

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

  // Bulk selection & manual publish modal
  const [selectedWorkIds, setSelectedWorkIds] = useState<Set<string>>(new Set());
  const [bulkPublishOpen, setBulkPublishOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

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
    <div className="space-y-5" dir="rtl">
      <AdminPageHeader
        title={heading}
        description="مفصولة بالكامل داخل جدول الأعمال المستقل مع منع التكرار وإخفاء المصادر عن الصفحات العامة."
        icon={<BookOpen className="w-5 h-5" />}
        actions={
          <AdminButton
            variant="secondary"
            size="sm"
            loading={loading}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={() => void loadWorks(selectedOwnerId || undefined)}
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
              يتطلب هذا القسم تطبيق <code>supabase/migrations/015_encyclopedia_separation_works_and_discovery_state.sql</code> في Supabase SQL Editor.
            </>
          }
        />
      )}

      {error && <AdminNotice tone="error" description={error} />}
      {notice && <AdminNotice tone="success" description={notice} />}

      {/* Owner selector + auto discover */}
      <AdminSurface padding="md" className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <label className="md:col-span-2 space-y-1.5">
            <span className="text-xs font-semibold text-ink">اختر {ownerLabel}</span>
            <select
              value={selectedOwnerId}
              onChange={(e) => {
                setSelectedOwnerId(e.target.value);
                setDiscovered([]);
              }}
              className="admin-select w-full min-h-[40px] px-3 text-xs"
            >
              <option value="">— عرض الكل أو اختر {ownerLabel} للإضافة والاكتشاف —</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.full_name}{o.english_name ? ` (${o.english_name})` : ''}
                </option>
              ))}
            </select>
          </label>
          <AdminButton
            variant="primary"
            size="md"
            loading={discovering}
            disabled={!selectedOwner}
            icon={<Search className="w-4 h-4" />}
            className="min-h-[40px]"
            onClick={() => void handleDiscover()}
          >
            اكتشاف الأعمال من المصادر المفتوحة
          </AdminButton>
        </div>

        {/* Manual Add Form */}
        <form onSubmit={(e) => void handleAddManual(e)} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-3 border-t admin-glass-divider">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان العمل أو الديوان أو الكتاب..."
            className="admin-input md:col-span-4 min-h-[38px] px-3 text-xs"
            required
          />
          <select
            value={workType}
            onChange={(e) => setWorkType(e.target.value as WorkType)}
            className="admin-select md:col-span-2 min-h-[38px] px-2.5 text-xs"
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
            className="admin-input md:col-span-1 min-h-[38px] px-2.5 text-xs tabular-nums"
          />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="admin-select md:col-span-1 min-h-[38px] px-2 text-xs"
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
            className="admin-input md:col-span-2 min-h-[38px] px-3 text-xs"
          />
          <AdminButton
            type="submit"
            variant="poetry"
            size="md"
            loading={saving}
            disabled={!selectedOwnerId}
            icon={<Plus className="w-3.5 h-3.5" />}
            className="md:col-span-2"
          >
            إضافة عمل
          </AdminButton>
        </form>
      </AdminSurface>

      {/* Connector Status Labels (Admin Only) */}
      {connectors.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] px-1">
          {connectors.map((c) => (
            <AdminStatusLabel
              key={c.id}
              tone={c.status === 'available' ? 'success' : c.status === 'needs_key' ? 'warning' : 'neutral'}
              label={`${c.name}: ${c.status === 'available' ? `${c.count ?? 0} نتيجة` : c.status === 'needs_key' ? 'يتطلب مفتاح' : 'غير متاح مؤقتاً'}`}
            />
          ))}
        </div>
      )}

      {/* Discovered Candidates */}
      {discovered.length > 0 && (
        <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
          <div className="px-4 py-3 bg-[var(--admin-subtle-bg)] text-xs font-bold text-ink flex items-center gap-2">
            <Globe className="w-4 h-4 text-accent" />
            <span>نتائج الاكتشاف ({discovered.length}) — المصدر ظاهر للإدارة فقط</span>
          </div>
          {discovered.map((c) => (
            <div key={`${c.sourceId}-${c.normalizedTitle}`} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--admin-glass-hover)] transition-colors">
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
                <AdminButton
                  variant="primary"
                  size="xs"
                  loading={importingTitle === c.title}
                  onClick={() => void handleImportCandidate(c)}
                >
                  استيراد كمسودة
                </AdminButton>
              )}
            </div>
          ))}
        </AdminSurface>
      )}

      {/* Bulk Selection Bar */}
      {works.length > 0 && (
        <BulkActionBar
          selectedCount={selectedWorkIds.size}
          visibleCount={works.length}
          draftsCount={works.filter((w) => w.status === 'draft').length}
          onSelectAll={() => setSelectedWorkIds(new Set(works.map((w) => w.id)))}
          onSelectDrafts={() =>
            setSelectedWorkIds(new Set(works.filter((w) => w.status === 'draft').map((w) => w.id)))
          }
          onClearSelection={() => setSelectedWorkIds(new Set())}
          onBulkPublish={() => setBulkPublishOpen(true)}
          onBulkDelete={() => setBulkDeleteOpen(true)}
        />
      )}

      {/* Existing Saved Works */}
      <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
        <div className="px-4 py-3 bg-[var(--admin-subtle-bg)] text-xs font-bold text-ink">
          الأعمال المسجّلة ({works.length})
        </div>
        {loading ? (
          <div className="p-8 flex justify-center text-ink-muted"><Loader2 className="w-5 h-5 animate-spin text-accent" /></div>
        ) : works.length === 0 ? (
          <div className="p-8 text-center text-xs text-ink-muted">لا توجد أعمال مسجّلة ضمن هذا النطاق بعد.</div>
        ) : (
          works.map((w) => {
            const isSelected = selectedWorkIds.has(w.id);
            return (
              <div
                key={w.id}
                className={`p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  isSelected ? 'bg-[var(--brand-accent-soft)]/45' : 'hover:bg-[var(--admin-glass-hover)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() =>
                      setSelectedWorkIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(w.id)) next.delete(w.id);
                        else next.add(w.id);
                        return next;
                      })
                    }
                    className="w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                    aria-label={`تحديد ${w.title}`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-ink">{w.title}</p>
                      <AdminStatusLabel
                        label={w.status === 'published' ? 'منشور' : w.status === 'in_review' ? 'للمراجعة' : 'مسودة'}
                        tone={articleStatusTone(w.status)}
                      />
                    </div>
                    <p className="text-[11px] text-ink-muted">
                      {[getWorkTypeLabel(w.work_type), w.year_info].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <AdminButton
                    variant={w.status === 'published' ? 'warning' : 'success'}
                    size="xs"
                    onClick={() => void togglePublish(w)}
                  >
                    {w.status === 'published' ? 'إرجاع لمسودة' : 'نشر'}
                  </AdminButton>
                  <AdminIconButton
                    label="حذف العمل"
                    variant="danger"
                    size="sm"
                    onClick={() => void handleDelete(w.id)}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </AdminIconButton>
                </div>
              </div>
            );
          })
        )}
      </AdminSurface>

      <BulkPublishModal
        open={bulkPublishOpen}
        onClose={() => setBulkPublishOpen(false)}
        sectionTitle={ownerType === 'poet' ? 'دواوين وأعمال الشعراء' : 'أعمال ومؤلفات الشخصيات'}
        results={works
          .filter((w) => selectedWorkIds.has(w.id))
          .map((w) => evaluateWorkEligibility(w, works))}
        onConfirmPublish={async (eligibleIds, onProgress) => {
          let published = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < eligibleIds.length; i++) {
            const id = eligibleIds[i];
            const res = await updateOwnerWork(ownerType, id, { status: 'published', verified: true });
            if (res.ok) published++;
            else {
              failed++;
              if (res.error) errors.push(res.error);
            }
            onProgress(i + 1, eligibleIds.length);
          }
          setSelectedWorkIds(new Set());
          await loadWorks(selectedOwnerId || undefined);
          return { published, failed, errors };
        }}
      />

      <BulkDeleteConfirmModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        title={ownerType === 'poet' ? 'حذف الدواوين والأعمال المحددة' : 'حذف الأعمال والمؤلفات المحددة'}
        description="سيتم حذف السجلات المحددة من سجل الأعمال نهائياً."
        mode="permanent"
        requirePhrase="حذف"
        items={works
          .filter((w) => selectedWorkIds.has(w.id))
          .map((w) => ({
            id: w.id,
            label: w.title,
            meta: getWorkTypeLabel(w.work_type),
          }))}
        onConfirmDelete={async (ids, onProgress) => {
          let succeeded = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const work = works.find((w) => w.id === id);
            const res = await deleteOwnerWork(ownerType, id);
            if (res.ok) succeeded++;
            else {
              failed++;
              errors.push(`${work?.title || id}: ${res.error || 'تعذّر الحذف.'}`);
            }
            onProgress(i + 1, ids.length);
          }
          setSelectedWorkIds(new Set());
          await loadWorks(selectedOwnerId || undefined);
          return { succeeded, failed, errors };
        }}
      />
    </div>
  );
}
