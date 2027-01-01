import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  MANUAL_SOURCE_ENTITY_LABELS,
  MANUAL_SOURCE_STATUS_LABELS,
  MANUAL_SOURCE_TYPE_LABELS,
  isValidClientHttpUrl,
  type ManualSourceEntityType,
  type ManualSourceLink,
  type ManualSourceRecord,
  type ManualSourceStatus,
  type ManualSourceType,
} from '../../lib/manualSources';
import {
  createManualSource,
  deleteManualSource,
  fetchManualSources,
  probeManualSource,
  updateManualSource,
} from '../../services/manualSourcesService';
import {
  AdminButton,
  AdminNotice,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
} from './ui/AdminUI';

function statusTone(status: ManualSourceStatus): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'active') return 'success';
  if (status === 'blocked') return 'warning';
  if (status === 'unreachable') return 'danger';
  if (status === 'archived') return 'neutral';
  return 'info';
}

export function ManualSourcesSection() {
  const [sources, setSources] = useState<ManualSourceRecord[]>([]);
  const [backend, setBackend] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ManualSourceType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ManualSourceStatus>('all');
  const [notice, setNotice] = useState<{ tone: 'success' | 'warning' | 'error' | 'info'; text: string } | null>(null);

  // Add / Edit form
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [siteUrl, setSiteUrl] = useState('');
  const [pageUrl, setPageUrl] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [sourceType, setSourceType] = useState<ManualSourceType>('website');
  const [notes, setNotes] = useState('');
  const [accessedAt, setAccessedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<ManualSourceStatus>('pending');
  const [isPrimary, setIsPrimary] = useState(true);
  const [links, setLinks] = useState<ManualSourceLink[]>([]);

  // Inline entity link builder
  const [linkType, setLinkType] = useState<ManualSourceEntityType>('poet');
  const [linkLabel, setLinkLabel] = useState('');
  const [linkId, setLinkId] = useState('');
  const [linkPrimary, setLinkPrimary] = useState(true);

  const loadSources = useCallback(async () => {
    setLoading(true);
    const res = await fetchManualSources();
    setLoading(false);
    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر تحميل المصادر اليدوية.' });
      return;
    }
    setSources(res.sources);
    setBackend(res.backend || null);
  }, []);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setSiteUrl('');
    setPageUrl('');
    setItemTitle('');
    setAuthor('');
    setSourceType('website');
    setNotes('');
    setAccessedAt(new Date().toISOString().slice(0, 10));
    setStatus('pending');
    setIsPrimary(true);
    setLinks([]);
    setLinkLabel('');
    setLinkId('');
    setLinkPrimary(true);
  };

  const openEdit = (src: ManualSourceRecord) => {
    setEditingId(src.id);
    setName(src.name);
    setSiteUrl(src.siteUrl);
    setPageUrl(src.pageUrl);
    setItemTitle(src.itemTitle);
    setAuthor(src.author);
    setSourceType(src.sourceType);
    setNotes(src.notes);
    setAccessedAt(src.accessedAt || new Date().toISOString().slice(0, 10));
    setStatus(src.status);
    setIsPrimary(src.isPrimary);
    setLinks(src.links || []);
    setFormOpen(true);
  };

  const handleAddLink = () => {
    const label = linkLabel.trim();
    const id = linkId.trim() || label;
    if (!label && !id) return;
    setLinks((prev) => [
      ...prev,
      {
        entityType: linkType,
        entityId: id,
        entityLabel: label || id,
        isPrimary: linkPrimary,
      },
    ]);
    setLinkLabel('');
    setLinkId('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!name.trim()) {
      setNotice({ tone: 'error', text: 'اسم المصدر مطلوب.' });
      return;
    }
    const targetPage = pageUrl.trim() || siteUrl.trim();
    if (!isValidClientHttpUrl(targetPage)) {
      setNotice({
        tone: 'error',
        text: 'صيغة الرابط غير صالحة — أدخل رابطاً يبدأ بـ https:// أو http:// (يُقبل أي موقع خارجي عام).',
      });
      return;
    }
    if (siteUrl.trim() && !isValidClientHttpUrl(siteUrl.trim())) {
      setNotice({ tone: 'error', text: 'رابط الموقع غير صالح — يجب أن يبدأ بـ https:// أو http://.' });
      return;
    }

    setSaving(true);
    const payload = {
      name: name.trim(),
      siteUrl: siteUrl.trim(),
      pageUrl: targetPage,
      itemTitle: itemTitle.trim(),
      author: author.trim(),
      sourceType,
      notes: notes.trim(),
      accessedAt,
      status,
      isPrimary,
      links,
    };

    const res = editingId
      ? await updateManualSource(editingId, payload)
      : await createManualSource(payload);
    setSaving(false);

    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر حفظ المصدر اليدوي.' });
      return;
    }
    if (res.sources) setSources(res.sources);
    setNotice({
      tone: 'success',
      text: editingId ? 'تم تحديث المصدر اليدوي بنجاح.' : 'تمت إضافة المصدر اليدوي بنجاح.',
    });
    resetForm();
    setFormOpen(false);
  };

  const handleDelete = async (src: ManualSourceRecord) => {
    const res = await deleteManualSource(src.id);
    if (!res.ok) {
      setNotice({ tone: 'error', text: res.error || 'تعذّر حذف المصدر.' });
      return;
    }
    if (res.sources) setSources(res.sources);
    else setSources((prev) => prev.filter((s) => s.id !== src.id));
    setNotice({ tone: 'info', text: `تم حذف المصدر «${src.name}».` });
  };

  const handleProbe = async (src: ManualSourceRecord) => {
    setProbingId(src.id);
    const res = await probeManualSource({ id: src.id, url: src.pageUrl || src.siteUrl });
    setProbingId(null);
    if (!res.ok || !res.probe) {
      setNotice({ tone: 'warning', text: res.error || 'تعذّر فحص الرابط حالياً.' });
      return;
    }
    if (res.sources) setSources(res.sources);
    setNotice({
      tone:
        res.probe.kind === 'valid'
          ? 'success'
          : res.probe.kind === 'blocked'
            ? 'warning'
            : res.probe.kind === 'invalid_url'
              ? 'error'
              : 'info',
      text: res.probe.note,
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sources.filter((s) => {
      if (typeFilter !== 'all' && s.sourceType !== typeFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.itemTitle.toLowerCase().includes(q) ||
        s.author.toLowerCase().includes(q) ||
        s.pageUrl.toLowerCase().includes(q) ||
        s.notes.toLowerCase().includes(q) ||
        (s.links || []).some((l) => l.entityLabel.toLowerCase().includes(q))
      );
    });
  }, [sources, search, typeFilter, statusFilter]);

  const counts = useMemo(
    () => ({
      total: sources.length,
      active: sources.filter((s) => s.status === 'active').length,
      primary: sources.filter((s) => s.isPrimary).length,
      blockedOrUnreachable: sources.filter((s) => s.status === 'blocked' || s.status === 'unreachable').length,
    }),
    [sources]
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <AdminStatCard label="إجمالي المصادر اليدوية" value={counts.total} icon={<Link2 className="w-4 h-4" />} />
        <AdminStatCard label="مصادر أساسية" value={counts.primary} tone="accent" icon={<Star className="w-4 h-4" />} />
        <AdminStatCard label="مؤكدة ومتاحة" value={counts.active} tone="success" icon={<CheckCircle2 className="w-4 h-4" />} />
        <AdminStatCard label="محمية / غير مستجيبة حالياً" value={counts.blockedOrUnreachable} icon={<RefreshCw className="w-4 h-4" />} />
      </div>

      {backend === 'memory' && (
        <AdminNotice
          tone="warning"
          description="المصادر تُحفظ مؤقتاً في الذاكرة المحلية لهذه المعاينة لعدم توفر متغيرات Supabase. عند الربط بـ Supabase تُحفظ دائماً في جدول site_settings."
        />
      )}

      {notice && <AdminNotice tone={notice.tone} description={notice.text} />}

      <AdminSurface padding="sm" className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم المصدر أو العنوان أو الرابط أو العنصر المرتبط..."
            className="admin-input w-full min-h-[36px] pr-9 pl-3 text-xs"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'all' | ManualSourceType)}
          className="admin-select min-h-[36px] px-2.5 text-xs"
        >
          <option value="all">جميع الأنواع</option>
          {(Object.keys(MANUAL_SOURCE_TYPE_LABELS) as ManualSourceType[]).map((t) => (
            <option key={t} value={t}>
              {MANUAL_SOURCE_TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ManualSourceStatus)}
          className="admin-select min-h-[36px] px-2.5 text-xs"
        >
          <option value="all">جميع الحالات</option>
          {(Object.keys(MANUAL_SOURCE_STATUS_LABELS) as ManualSourceStatus[]).map((st) => (
            <option key={st} value={st}>
              {MANUAL_SOURCE_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <AdminButton
          variant="primary"
          size="sm"
          icon={formOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          onClick={() => {
            if (formOpen) {
              resetForm();
              setFormOpen(false);
            } else {
              resetForm();
              setFormOpen(true);
            }
          }}
        >
          {formOpen ? 'إغلاق النموذج' : 'إضافة مصدر يدوي'}
        </AdminButton>
      </AdminSurface>

      {formOpen && (
        <AdminSurface padding="md">
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <h3 className="text-sm font-bold text-ink">
              {editingId ? 'تعديل المصدر اليدوي' : 'إضافة مصدر يدوي جديد (أي رابط موقع عام)'}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">اسم المصدر *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="مثال: معجم البابطين / مكتبة جامعة بغداد"
                  className="admin-input w-full min-h-[36px] px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">رابط الصفحة الأصلية *</label>
                <input
                  type="url"
                  dir="ltr"
                  required
                  value={pageUrl}
                  onChange={(e) => setPageUrl(e.target.value)}
                  placeholder="https://example.com/article"
                  className="admin-input w-full min-h-[36px] px-3 text-xs text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">رابط الموقع الرئيسي (اختياري)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={siteUrl}
                  onChange={(e) => setSiteUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="admin-input w-full min-h-[36px] px-3 text-xs text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">عنوان المادة أو المرجع</label>
                <input
                  type="text"
                  value={itemTitle}
                  onChange={(e) => setItemTitle(e.target.value)}
                  placeholder="مثال: ترجمة الجواهري"
                  className="admin-input w-full min-h-[36px] px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">المؤلف / الناشر (اختياري)</label>
                <input
                  type="text"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  className="admin-input w-full min-h-[36px] px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">نوع المصدر</label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value as ManualSourceType)}
                  className="admin-select w-full min-h-[36px] px-3 text-xs"
                >
                  {(Object.keys(MANUAL_SOURCE_TYPE_LABELS) as ManualSourceType[]).map((t) => (
                    <option key={t} value={t}>
                      {MANUAL_SOURCE_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">تاريخ الاطلاع / التحقق</label>
                <input
                  type="date"
                  value={accessedAt}
                  onChange={(e) => setAccessedAt(e.target.value)}
                  className="admin-input w-full min-h-[36px] px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-ink-muted">حالة المصدر</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ManualSourceStatus)}
                  className="admin-select w-full min-h-[36px] px-3 text-xs"
                >
                  {(Object.keys(MANUAL_SOURCE_STATUS_LABELS) as ManualSourceStatus[]).map((st) => (
                    <option key={st} value={st}>
                      {MANUAL_SOURCE_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs font-semibold text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="w-4 h-4 accent-[var(--brand-accent)]"
                />
                <span>تصنيف كمصدر أساسي (Primary)</span>
              </label>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-ink-muted">وصف أو ملاحظات تحريرية</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات التوثيق أو الطبعة أو رقم الصفحة..."
                className="admin-input w-full p-2.5 text-xs"
              />
            </div>

            {/* Link source to entities (poet, poem, figure, article, news) */}
            <div className="p-3 bg-surface-subtle border border-[var(--border-hairline)] space-y-2.5">
              <p className="text-[11.5px] font-bold text-ink">ربط المصدر بمحتوى داخل المجلة (اختياري — متعدد)</p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={linkType}
                  onChange={(e) => setLinkType(e.target.value as ManualSourceEntityType)}
                  className="admin-select min-h-[34px] px-2.5 text-xs"
                >
                  {(Object.keys(MANUAL_SOURCE_ENTITY_LABELS) as ManualSourceEntityType[]).map((et) => (
                    <option key={et} value={et}>
                      {MANUAL_SOURCE_ENTITY_LABELS[et]}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  placeholder="اسم الشاعر / القصيدة / الشخصية / المقال..."
                  className="admin-input flex-1 min-w-[180px] min-h-[34px] px-2.5 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={linkId}
                  onChange={(e) => setLinkId(e.target.value)}
                  placeholder="slug أو ID (اختياري)"
                  className="admin-input w-40 min-h-[34px] px-2.5 text-xs text-left"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={linkPrimary}
                    onChange={(e) => setLinkPrimary(e.target.checked)}
                    className="w-3.5 h-3.5 accent-[var(--brand-accent)]"
                  />
                  <span>أساسي</span>
                </label>
                <AdminButton type="button" variant="secondary" size="xs" onClick={handleAddLink}>
                  إضافة رابط
                </AdminButton>
              </div>
              {links.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {links.map((lk, idx) => (
                    <span
                      key={`${lk.entityType}-${lk.entityId}-${idx}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] bg-canvas hairline text-ink"
                    >
                      <span className="font-semibold text-accent">{MANUAL_SOURCE_ENTITY_LABELS[lk.entityType]}:</span>
                      <span>{lk.entityLabel}</span>
                      <span className="text-[10px] text-ink-muted">({lk.isPrimary ? 'أساسي' : 'مساند'})</span>
                      <button
                        type="button"
                        onClick={() => setLinks((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-600 hover:opacity-80 cursor-pointer"
                        aria-label="إزالة الربط"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AdminButton type="submit" variant="primary" size="sm" loading={saving}>
                {editingId ? 'حفظ التعديلات' : 'حفظ المصدر اليدوي'}
              </AdminButton>
              <AdminButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  resetForm();
                  setFormOpen(false);
                }}
              >
                إلغاء
              </AdminButton>
            </div>
          </form>
        </AdminSurface>
      )}

      {loading ? (
        <AdminSurface padding="lg" className="flex items-center justify-center gap-2 text-xs text-ink-muted">
          <Loader2 className="w-4 h-4 animate-spin text-accent" />
          <span>جارٍ تحميل المصادر اليدوية...</span>
        </AdminSurface>
      ) : filtered.length === 0 ? (
        <AdminSurface padding="lg" className="text-center space-y-2">
          <Link2 className="w-7 h-7 mx-auto text-ink-muted opacity-50" />
          <p className="text-sm font-bold text-ink">لا توجد مصادر يدوية مطابقة</p>
          <p className="text-xs text-ink-muted">
            أضف أي موقع أو أرشيف أو مرجع خارجي يدوياً واربطه بالشعراء أو القصائد أو الشخصيات أو المقالات أو الأخبار.
          </p>
        </AdminSurface>
      ) : (
        <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
          {filtered.map((src) => (
            <div key={src.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-ink">{src.name}</span>
                  <AdminStatusLabel label={MANUAL_SOURCE_STATUS_LABELS[src.status]} tone={statusTone(src.status)} />
                  <span className="text-[11px] text-ink-muted">
                    {src.isPrimary ? 'مصدر أساسي' : 'مصدر مساند'} · {MANUAL_SOURCE_TYPE_LABELS[src.sourceType]}
                  </span>
                  {src.httpStatus && (
                    <span className="text-[10.5px] font-mono text-ink-muted">HTTP {src.httpStatus}</span>
                  )}
                </div>
                {src.itemTitle && (
                  <p className="text-xs text-ink-secondary">
                    {src.itemTitle}
                    {src.author ? ` — ${src.author}` : ''}
                  </p>
                )}
                <p className="text-[11px] text-ink-muted truncate" dir="ltr">
                  {src.pageUrl}
                </p>
                {src.notes && <p className="text-[11px] text-ink-muted">{src.notes}</p>}
                {src.checkNote && (
                  <p className="text-[10.5px] text-ink-muted">آخر فحص: {src.checkNote}</p>
                )}
                {src.links && src.links.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {src.links.map((lk, idx) => (
                      <span
                        key={`${lk.entityType}-${lk.entityId}-${idx}`}
                        className="px-2 py-0.5 text-[10.5px] bg-surface-subtle border border-[var(--border-hairline)] text-ink-secondary"
                      >
                        {MANUAL_SOURCE_ENTITY_LABELS[lk.entityType]}: {lk.entityLabel}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <a
                  href={src.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-[var(--admin-glass-border)] text-[11px] font-semibold text-ink-secondary hover:text-accent whitespace-nowrap"
                >
                  <span>فتح الرابط</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
                <AdminButton
                  variant="secondary"
                  size="xs"
                  loading={probingId === src.id}
                  icon={<RefreshCw className="w-3 h-3" />}
                  onClick={() => void handleProbe(src)}
                >
                  فحص الرابط
                </AdminButton>
                <AdminButton
                  variant="secondary"
                  size="xs"
                  icon={<Pencil className="w-3 h-3" />}
                  onClick={() => openEdit(src)}
                >
                  تعديل
                </AdminButton>
                <AdminButton
                  variant="danger"
                  size="xs"
                  icon={<Trash2 className="w-3 h-3" />}
                  onClick={() => void handleDelete(src)}
                >
                  حذف
                </AdminButton>
              </div>
            </div>
          ))}
        </AdminSurface>
      )}
    </div>
  );
}
