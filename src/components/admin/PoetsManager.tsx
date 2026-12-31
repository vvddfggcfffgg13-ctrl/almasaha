import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Feather,
  Image as ImageIcon,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import { UnifiedPoetSearchPanel } from './UnifiedPoetSearchPanel';
import {
  createPoet,
  createPoetBatch,
  deletePoet,
  fetchPoetBatches,
  fetchPoetsSourceStatus,
  fetchStaffPoets,
  relinkPoemsToPoets,
  searchExternalPoets,
  stepPoetBatch,
  updatePoet,
  type AldiwanProbeStatus,
  type PoetsSchemaDiagnostics,
} from '../../services/poetsService';
import { fetchFounderMediaLibrary, importMediaImage } from '../../services/mediaStudioService';
import type { FounderMediaLibraryItem } from '../../lib/mediaStudioTypes';
import {
  POET_COUNTRIES,
  POET_ERAS,
  POET_SCHOOLS,
  RIGHTS_STATUS_META,
  type ExternalPoetCandidate,
  type PoetImportBatch,
  type PoetRecord,
  type PoetStatus,
  type RightsStatus,
} from '../../lib/poetsConfig';
import { PORTRAIT_STATUS_META } from '../../lib/figuresConfig';
import type {
  PoetOriginScope,
  PoetPeriodFilter,
  PoetStyleFilter,
  PoetsOnlyStats,
  SourceConnectorHealth,
} from '../../lib/encyclopediaConfig';
import {
  discoverPoetsOnlyApi,
  enrichPoetApi,
  fetchPoetsOnlyStats,
  type EnrichModeClient,
  type SeparatedPoetCandidate,
} from '../../services/encyclopediaService';
import { computePoetCompleteness } from '../../lib/profileCompleteness';
import { evaluatePoetEligibility } from '../../lib/publishEligibility';
import { BulkActionBar } from './BulkActionBar';
import { BulkDeleteConfirmModal } from './BulkDeleteConfirmModal';
import { BulkPublishModal } from './BulkPublishModal';
import { PortraitAutoFinder } from './PortraitAutoFinder';
import { WorksManagerPanel } from './WorksManagerPanel';
import { PoemsDiscoveryPanel } from './PoemsDiscoveryPanel';
import { DomainJobsPanel } from './DomainJobsPanel';
import {
  AdminAvatar,
  AdminButton,
  AdminCompletenessBar,
  AdminIconButton,
  AdminNotice,
  AdminPageHeader,
  AdminSegmentedControl,
  AdminStatCard,
  AdminStatusLabel,
  AdminSurface,
  articleStatusTone,
} from './ui/AdminUI';

const STATUS_LABELS: Record<PoetStatus, string> = {
  draft: 'مسودة',
  in_review: 'قيد المراجعة',
  published: 'منشور',
  archived: 'مؤرشف',
};

type SearchCandidateWithDup = ExternalPoetCandidate & {
  duplicateMatch?: {
    exact: boolean;
    score: number;
    poet: { id: string; full_name: string; slug: string };
  } | null;
};

export const PoetsManager: React.FC = () => {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<
    'list' | 'discover' | 'poems' | 'works' | 'search' | 'batch' | 'jobs' | 'portraits' | 'create'
  >('list');
  const [poetOnlyStats, setPoetOnlyStats] = useState<PoetsOnlyStats | null>(null);
  const [discScope, setDiscScope] = useState<PoetOriginScope>('iraqi');
  const [discPeriod, setDiscPeriod] = useState<PoetPeriodFilter>('all');
  const [discStyle, setDiscStyle] = useState<PoetStyleFilter>('all');
  const [discLoading, setDiscLoading] = useState(false);
  const [discResults, setDiscResults] = useState<SeparatedPoetCandidate[]>([]);
  const [discSkippedPub, setDiscSkippedPub] = useState(0);
  const [discConnectors, setDiscConnectors] = useState<SourceConnectorHealth[]>([]);
  const [discImportingRef, setDiscImportingRef] = useState<string | null>(null);
  const [poets, setPoets] = useState<PoetRecord[]>([]);
  const [batches, setBatches] = useState<PoetImportBatch[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [schemaDiag, setSchemaDiag] = useState<PoetsSchemaDiagnostics | null>(null);
  const [loading, setLoading] = useState(true);
  const [probe, setProbe] = useState<AldiwanProbeStatus | null>(null);
  const [listQuery, setListQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PoetStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [enrichBusyKey, setEnrichBusyKey] = useState<string | null>(null);
  const [selectedPoetIds, setSelectedPoetIds] = useState<Set<string>>(new Set());
  const [bulkPublishOpen, setBulkPublishOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchSource, setSearchSource] = useState<'unified' | 'wikipedia_ar' | 'aldiwan'>('unified');
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<SearchCandidateWithDup[]>([]);
  const [wikiError, setWikiError] = useState<string | null>(null);
  const [noMatchMessage, setNoMatchMessage] = useState<string | null>(null);

  // Manual Create / Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formEnglishName, setFormEnglishName] = useState('');
  const [formShortBio, setFormShortBio] = useState('');
  const [formBio, setFormBio] = useState('');
  const [formEra, setFormEra] = useState<string>('العصر العباسي');
  const [formCountry, setFormCountry] = useState<string>('العراق');
  const [formBirth, setFormBirth] = useState('');
  const [formDeath, setFormDeath] = useState('');
  const [formSchool, setFormSchool] = useState('');
  const [formWorks, setFormWorks] = useState('');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formAvatarUrl, setFormAvatarUrl] = useState('');
  const [formAvatarSourceInput, setFormAvatarSourceInput] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [libraryPickerOpen, setLibraryPickerOpen] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryItems, setLibraryItems] = useState<FounderMediaLibraryItem[]>([]);
  const [relinkingPoems, setRelinkingPoems] = useState(false);
  const [formRights, setFormRights] = useState<RightsStatus>('user_supplied');
  const [formRightsNote, setFormRightsNote] = useState('');
  const [formStatus, setFormStatus] = useState<PoetStatus>('draft');

  // Batch JSON import state
  const [batchName, setBatchName] = useState('دفعة شعراء العراق والعرب');
  const [batchJson, setBatchJson] = useState('');
  const [batchBusyId, setBatchBusyId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [poetsRes, statusRes, statsRes] = await Promise.all([
        fetchStaffPoets(),
        fetchPoetsSourceStatus().catch(() => null),
        fetchPoetsOnlyStats().catch(() => null),
      ]);
      setPoets(poetsRes.poets);
      if (statsRes?.ok && statsRes.stats) setPoetOnlyStats(statsRes.stats);
      setMigrationRequired(Boolean(poetsRes.migrationRequired));
      if (poetsRes.schema) setSchemaDiag(poetsRes.schema);
      else if (statusRes?.schema) setSchemaDiag(statusRes.schema);
      if (statusRes?.aldiwan) setProbe(statusRes.aldiwan);
      if (!poetsRes.migrationRequired) {
        const b = await fetchPoetBatches().catch(() => []);
        setBatches(b);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل موسوعة الشعراء.', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormEnglishName('');
    setFormShortBio('');
    setFormBio('');
    setFormEra('العصر العباسي');
    setFormCountry('العراق');
    setFormBirth('');
    setFormDeath('');
    setFormSchool('');
    setFormWorks('');
    setFormSourceUrl('');
    setFormAvatarUrl('');
    setFormAvatarSourceInput('');
    setFormRights('user_supplied');
    setFormRightsNote('');
    setFormStatus('draft');
  };

  const handleEditStart = (p: PoetRecord) => {
    setEditingId(p.id);
    setFormName(p.full_name);
    setFormEnglishName(p.english_name || p.extra_info?.englishName || '');
    setFormShortBio(p.short_bio || '');
    setFormBio(p.literary_biography || '');
    setFormEra(p.era || 'غير محدد');
    setFormCountry(p.country || 'غير محدد');
    setFormBirth(p.birth_info || '');
    setFormDeath(p.death_info || '');
    setFormSchool(p.poetic_school || '');
    setFormWorks(Array.isArray(p.notable_works) ? p.notable_works.join('\n') : '');
    setFormSourceUrl(p.source_url || '');
    setFormAvatarUrl(p.avatar_url || '');
    setFormAvatarSourceInput('');
    setFormRights(p.rights_status || 'user_supplied');
    setFormRightsNote(p.rights_note || '');
    setFormStatus(p.status || 'draft');
    setSubTab('create');
  };

  const handleAvatarFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('حجم الصورة يتجاوز الحد المسموح (8MB).', 'error');
      e.target.value = '';
      return;
    }
    setUploadingAvatar(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة.'));
        reader.readAsDataURL(file);
      });
      const res = await importMediaImage({
        mode: 'manual_upload',
        fileName: file.name,
        mimeType: file.type,
        dataBase64: dataUrl,
        title: `صورة الشاعر ${formName || file.name}`,
        attributionText: 'رفع يدوي لصورة الشاعر',
        rightsCategory: 'user_uploaded',
      });
      if (res.ok && res.publicUrl) {
        setFormAvatarUrl(res.publicUrl);
        toast(
          res.duplicate
            ? 'الصورة موجودة مسبقاً في مكتبة المساحة (SHA-256) وتم ربطها بالملف.'
            : 'تم رفع صورة الشاعر إلى تخزين المجلة بنجاح.',
          'success'
        );
      } else {
        toast(res.error || 'فشل رفع صورة الشاعر.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر رفع الصورة.', 'error');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleAvatarUrlImport = async () => {
    const target = formAvatarSourceInput.trim();
    if (!target) return;
    setUploadingAvatar(true);
    try {
      const res = await importMediaImage({
        mode: 'direct_url',
        url: target,
        title: `صورة الشاعر ${formName || 'شاعر'}`,
        attributionText: `مستوردة من مصدر خارجي: ${target}`,
        rightsCategory: 'rights_unclear',
      });
      if (res.ok && res.publicUrl) {
        setFormAvatarUrl(res.publicUrl);
        setFormAvatarSourceInput('');
        toast('تم استيراد صورة الشاعر إلى تخزين المجلة بنجاح — تحقّق من حقوق الصورة قبل النشر.', 'success');
      } else {
        toast(res.error || 'فشل استيراد الصورة من الرابط.', 'error');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر استيراد الصورة من الرابط.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleOpenLibraryPicker = async () => {
    const nextOpen = !libraryPickerOpen;
    setLibraryPickerOpen(nextOpen);
    if (!nextOpen || libraryItems.length > 0) return;
    setLibraryLoading(true);
    try {
      const items = await fetchFounderMediaLibrary();
      setLibraryItems(items);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل مكتبة الوسائط المشتركة.', 'error');
    } finally {
      setLibraryLoading(false);
    }
  };

  const handleRelinkPoems = async () => {
    setRelinkingPoems(true);
    try {
      const res = await relinkPoemsToPoets();
      toast(
        `تم فحص ${res.scanned} قصيدة: رُبطت ${res.linked} قصيدة بدقة · غامضة (تُركت دون ربط خاطئ): ${res.ambiguous} · غير مطابقة: ${res.unmatched}.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر فحص وربط القصائد.', 'error');
    } finally {
      setRelinkingPoems(false);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searchSource === 'unified') return;
    setSearching(true);
    setWikiError(null);
    setNoMatchMessage(null);
    setCandidates([]);
    try {
      const res = await searchExternalPoets(searchQuery.trim(), searchSource);
      if (res.aldiwanProbe) setProbe(res.aldiwanProbe);
      setCandidates(res.candidates || []);
      if (res.wikipediaError) setWikiError(res.wikipediaError);
      if (res.noExactMatchMessage) setNoMatchMessage(res.noExactMatchMessage);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر البحث عن الشعراء.', 'error');
    } finally {
      setSearching(false);
    }
  };

  const handleImportCandidate = async (c: SearchCandidateWithDup) => {
    setBusyId(c.sourceRef);
    try {
      const created = await createPoet({
        full_name: c.fullName,
        english_name: c.englishName || undefined,
        short_bio: c.shortBio,
        literary_biography: c.literaryBiography,
        era: c.era,
        country: c.country,
        birth_info: c.birthInfo,
        death_info: c.deathInfo,
        poetic_school: c.poeticSchool,
        notable_works: c.notableWorks,
        extra_info: c.extraInfo,
        status: 'draft',
        source_name: c.source,
        source_url: c.sourceUrl || null,
        source_ref: c.sourceRef,
        rights_status: c.rightsStatus,
        rights_note: c.rightsNote,
        verified: false,
      });
      setPoets((prev) => [created, ...prev]);
      toast(`تم استيراد "${created.full_name}" كمسودة للمراجعة التحريرية.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر استيراد الشاعر.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast('الاسم الكامل للشاعر مطلوب.', 'error');
      return;
    }
    setBusyId('save-form');
    try {
      const payload = {
        full_name: formName.trim(),
        english_name: formEnglishName.trim() || undefined,
        short_bio: formShortBio.trim(),
        literary_biography: formBio.trim(),
        era: formEra,
        country: formCountry,
        birth_info: formBirth.trim(),
        death_info: formDeath.trim(),
        poetic_school: formSchool.trim(),
        notable_works: formWorks
          .split('\n')
          .map((w) => w.trim())
          .filter(Boolean),
        source_url: formSourceUrl.trim() || null,
        avatar_url: formAvatarUrl.trim() || null,
        rights_status: formRights,
        rights_note: formRightsNote.trim() || null,
        status: formStatus,
      };
      if (editingId) {
        const updated = await updatePoet(editingId, payload);
        setPoets((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        toast('تم تحديث ملف الشاعر بنجاح.', 'success');
      } else {
        const created = await createPoet({ ...payload, source_name: 'manual' });
        setPoets((prev) => [created, ...prev]);
        toast('تم إنشاء ملف الشاعر في الموسوعة.', 'success');
      }
      resetForm();
      setSubTab('list');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ ملف الشاعر.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (poet: PoetRecord, nextStatus: PoetStatus) => {
    setBusyId(poet.id);
    try {
      const updated = await updatePoet(poet.id, { status: nextStatus });
      setPoets((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      toast(`تم تغيير حالة "${poet.full_name}" إلى: ${STATUS_LABELS[nextStatus]}.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث الحالة.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (poet: PoetRecord) => {
    setBusyId(poet.id);
    try {
      await deletePoet(poet.id);
      setPoets((prev) => prev.filter((p) => p.id !== poet.id));
      toast(`تم حذف ملف "${poet.full_name}".`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف الملف.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const parsed = JSON.parse(batchJson) as unknown;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        toast('أدخل مصفوفة JSON غير فارغة من سجلات الشعراء.', 'error');
        return;
      }
      setBatchBusyId('create');
      const created = await createPoetBatch({
        query: batchName.trim() || 'دفعة استيراد شعراء',
        source: 'manual_json',
        items: parsed as Array<Record<string, unknown>>,
      });
      setBatches((prev) => [created, ...prev]);
      setBatchJson('');
      toast(`تم إنشاء دفعة (${created.total} شاعر) جاهزة للتنفيذ التدريجي القابل للاستئناف.`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'صيغة JSON غير صالحة.', 'error');
    } finally {
      setBatchBusyId(null);
    }
  };

  const handleStepBatch = async (batchId: string, action: 'step' | 'pause' = 'step') => {
    setBatchBusyId(batchId);
    try {
      const updated = await stepPoetBatch(batchId, { stepSize: 5, action });
      setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      if (action === 'step') {
        const refreshed = await fetchStaffPoets().catch(() => null);
        if (refreshed) setPoets(refreshed.poets);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ خطوة الدفعة.', 'error');
    } finally {
      setBatchBusyId(null);
    }
  };

  const stats = {
    total: poets.length,
    published: poets.filter((p) => p.status === 'published').length,
    draft: poets.filter((p) => p.status === 'draft').length,
    inReview: poets.filter((p) => p.status === 'in_review').length,
  };

  const filteredPoets = poets.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    const q = listQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.full_name.toLowerCase().includes(q) ||
      (p.era || '').toLowerCase().includes(q) ||
      (p.country || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <AdminPageHeader
        title="موسوعة الشعراء المستقلة"
        description="مستقلة تماماً عن قسم الشخصيات وعن حسابات الكتّاب المسجلين. جميع الشعراء المستوردون يدخلون بحالة مسودة للمراجعة التحريرية والحقوقية قبل النشر."
        icon={<Feather className="w-5 h-5" />}
        actions={
          <>
            <Link
              to="/poets"
              target="_blank"
              className="ios-tap h-8 px-3 rounded-xl admin-glass-subtle-btn text-xs font-semibold text-accent inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>معاينة الموسوعة</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
            <AdminButton
              variant="secondary"
              size="sm"
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void loadAll()}
            >
              تحديث
            </AdminButton>
          </>
        }
      />

      {(migrationRequired || (schemaDiag && !schemaDiag.ready)) && (
        <AdminNotice
          tone="warning"
          title="مخطط موسوعة الشعراء في قاعدة البيانات غير مكتمل بعد"
          description={
            <div className="space-y-1">
              <p>
                {schemaDiag?.messageAr ||
                  'يرجى تطبيق ملف الترحيل الإضافي الآمن supabase/migrations/013_poets_encyclopedia.sql في Supabase SQL Editor لتفعيل الحفظ الفعلي ودفعات الاستيراد.'}
              </p>
              {schemaDiag && (schemaDiag.missingTables.length > 0 || schemaDiag.missingColumns.length > 0) && (
                <div className="text-[11px] font-mono space-y-0.5 pt-1">
                  {schemaDiag.missingTables.length > 0 && (
                    <div>جداول مفقودة: {schemaDiag.missingTables.join(' , ')}</div>
                  )}
                  {schemaDiag.missingColumns.length > 0 && (
                    <div>أعمدة مفقودة: {schemaDiag.missingColumns.join(' , ')}</div>
                  )}
                </div>
              )}
            </div>
          }
        />
      )}

      {/* Honest aldiwan access status banner */}
      {probe && (
        <AdminNotice
          tone={probe.accessStatus === 'accessible' ? 'success' : 'info'}
          title={`حالة مصدر الديوان (aldiwan.net): ${
            probe.accessStatus === 'accessible'
              ? 'متاح (HTTP 200)'
              : probe.accessStatus === 'blocked_by_cloudflare'
              ? 'محمي بتحدي Cloudflare (HTTP 403 — بدون تجاوز للحماية)'
              : `غير متاح (${probe.httpStatus ?? 'اتصال'})`
          }`}
          description={
            <span>
              {probe.messageAr} — <span className="opacity-80">البدائل المصرّحة: ويكيبيديا العربية (CC BY-SA 4.0) · إضافة/لصق يدوي</span>
            </span>
          }
        />
      )}

      {/* Independent Poets-Only Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <AdminStatCard label="إجمالي الشعراء" value={poetOnlyStats?.totalPoets ?? stats.total} loading={loading && !poetOnlyStats} />
        <AdminStatCard label="منشورون" value={poetOnlyStats?.publishedPoets ?? stats.published} tone="success" loading={loading && !poetOnlyStats} />
        <AdminStatCard label="شعراء عراقيون" value={poetOnlyStats?.iraqiPoets ?? '—'} loading={loading && !poetOnlyStats} />
        <AdminStatCard label="عرب / عالميون" value={poetOnlyStats ? `${poetOnlyStats.arabPoets} / ${poetOnlyStats.globalPoets}` : '—'} loading={loading && !poetOnlyStats} />
        <AdminStatCard label="قصائد / أعمال" value={poetOnlyStats ? `${poetOnlyStats.poemsTotal} / ${poetOnlyStats.poetWorksTotal}` : '—'} tone="accent" loading={loading && !poetOnlyStats} />
        <AdminStatCard label="صور ناقصة / فشل" value={poetOnlyStats ? `${poetOnlyStats.missingImages} / ${poetOnlyStats.failedJobs}` : '—'} tone={poetOnlyStats && poetOnlyStats.failedJobs > 0 ? 'warning' : 'default'} loading={loading && !poetOnlyStats} />
      </div>

      {/* Sub-navigation */}
      <AdminSegmentedControl
        ariaLabel="أقسام موسوعة الشعراء"
        value={subTab}
        onChange={(next) => {
          if (next === 'create' && !editingId) resetForm();
          setSubTab(next);
        }}
        options={[
          { id: 'list', label: 'إدارة الشعراء', count: poets.length },
          { id: 'discover', label: 'اكتشاف الشعراء' },
          { id: 'poems', label: 'اكتشاف القصائد' },
          { id: 'works', label: 'الدواوين والأعمال' },
          { id: 'search', label: 'بحث يدوي' },
          { id: 'batch', label: 'دفعات JSON', count: batches.length },
          { id: 'jobs', label: 'سجل المهام' },
          { id: 'portraits', label: 'فحص الصور' },
          { id: 'create', label: editingId ? 'تعديل شاعر' : 'إضافة شاعر' },
        ]}
      />

      {/* TAB: LIST */}
      {subTab === 'list' && (
        <div className="space-y-3.5">
          <AdminSurface padding="sm" className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={listQuery}
                onChange={(e) => setListQuery(e.target.value)}
                placeholder="بحث بالاسم أو العصر أو البلد..."
                className="admin-input w-full min-h-[38px] pr-9 pl-3 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="admin-select min-h-[38px] px-3 text-xs"
            >
              <option value="all">جميع الحالات</option>
              <option value="draft">مسودة</option>
              <option value="in_review">قيد المراجعة</option>
              <option value="published">منشور</option>
              <option value="archived">مؤرشف</option>
            </select>
            <AdminButton
              variant="secondary"
              size="md"
              loading={relinkingPoems}
              icon={<Link2 className="w-3.5 h-3.5 text-accent" />}
              onClick={() => void handleRelinkPoems()}
              title="فحص القصائد السابقة وربطها تلقائياً بملفات الشعراء عند المطابقة الدقيقة فقط"
            >
              ربط القصائد بالشعراء
            </AdminButton>
          </AdminSurface>

          {filteredPoets.length > 0 && (
            <BulkActionBar
              selectedCount={selectedPoetIds.size}
              visibleCount={filteredPoets.length}
              draftsCount={filteredPoets.filter((p) => p.status === 'draft').length}
              onSelectAll={() => setSelectedPoetIds(new Set(filteredPoets.map((p) => p.id)))}
              onSelectDrafts={() =>
                setSelectedPoetIds(new Set(filteredPoets.filter((p) => p.status === 'draft').map((p) => p.id)))
              }
              onClearSelection={() => setSelectedPoetIds(new Set())}
              onBulkPublish={() => setBulkPublishOpen(true)}
              onBulkDelete={() => setBulkDeleteOpen(true)}
            />
          )}

          {filteredPoets.length === 0 ? (
            <AdminSurface padding="lg" className="text-center space-y-2">
              <Feather className="w-7 h-7 mx-auto text-ink-muted opacity-50" />
              <p className="text-sm font-bold text-ink">لا توجد ملفات شعراء مطابقة حالياً</p>
              <p className="text-xs text-ink-muted">
                ابدأ من تبويب «بحث يدوي» أو «اكتشاف الشعراء» أو «إضافة شاعر».
              </p>
            </AdminSurface>
          ) : (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {filteredPoets.map((p) => {
                const isSelected = selectedPoetIds.has(p.id);
                const comp = computePoetCompleteness(
                  p as unknown as Record<string, unknown>,
                  (p.notable_works || []).length,
                  p.published_poems_count || 0
                );
                const score = typeof p.completeness_score === 'number' && p.completeness_score > 0 ? p.completeness_score : comp.score;
                const missing = Array.isArray(p.missing_fields) && p.missing_fields.length > 0 ? p.missing_fields : comp.missingFields;
                return (
                  <div
                    key={p.id}
                    className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                      isSelected ? 'bg-[var(--brand-accent-soft)]/45' : 'hover:bg-[var(--admin-glass-hover)]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() =>
                          setSelectedPoetIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(p.id)) next.delete(p.id);
                            else next.add(p.id);
                            return next;
                          })
                        }
                        className="mt-2.5 w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                        aria-label={`تحديد الشاعر ${p.full_name}`}
                      />
                      <AdminAvatar src={p.avatar_url} name={p.full_name} size="lg" shape="circle" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-bold text-sm sm:text-[15px] text-ink">{p.full_name}</span>
                          {(p.english_name || p.extra_info?.englishName) && (
                            <span className="text-[11px] text-ink-muted" dir="ltr">
                              ({p.english_name || p.extra_info?.englishName})
                            </span>
                          )}
                          <AdminStatusLabel label={STATUS_LABELS[p.status]} tone={articleStatusTone(p.status)} />
                          {p.slug && p.status === 'published' && (
                            <Link
                              to={`/poet/${p.slug}`}
                              target="_blank"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline"
                            >
                              <span>صفحة الشاعر</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted">
                          {[
                            p.era,
                            p.country,
                            p.poetic_school,
                            typeof p.published_poems_count === 'number' && p.published_poems_count > 0
                              ? `${p.published_poems_count} قصيدة`
                              : '',
                            Array.isArray(p.notable_works) && p.notable_works.length > 0
                              ? `${p.notable_works.length} عمل`
                              : '',
                            p.source_name ? `المصدر الداخلي: ${p.source_name}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <AdminCompletenessBar score={score} missingFields={missing} compact />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {(['missing_only', 'works', 'poems'] as EnrichModeClient[]).map((mode) => (
                        <AdminButton
                          key={mode}
                          variant="soft"
                          size="xs"
                          loading={enrichBusyKey === `${p.id}:${mode}`}
                          disabled={Boolean(enrichBusyKey)}
                          onClick={async () => {
                            setEnrichBusyKey(`${p.id}:${mode}`);
                            try {
                              const r = await enrichPoetApi(p.id, mode, mode !== 'poems', mode !== 'works');
                              if (!r.ok) {
                                toast(r.error || 'تعذّر استكمال بيانات الشاعر.', 'error');
                              } else {
                                toast(
                                  `تم تحديث «${p.full_name}»${r.worksSaved ? ` (+${r.worksSaved} ديوان/عمل)` : ''}${r.poemsSaved ? ` (+${r.poemsSaved} قصيدة)` : ''}${r.completeness ? ` — الاكتمال: ${r.completeness.score}%` : ''}.`,
                                  'success'
                                );
                                await loadAll();
                              }
                            } finally {
                              setEnrichBusyKey(null);
                            }
                          }}
                        >
                          {mode === 'missing_only'
                            ? 'استكمال النواقص'
                            : mode === 'works'
                            ? 'الدواوين'
                            : 'القصائد'}
                        </AdminButton>
                      ))}
                      {p.status !== 'published' && (
                        <AdminButton
                          variant="success"
                          size="xs"
                          loading={busyId === p.id}
                          onClick={() => void handleStatusChange(p, 'published')}
                        >
                          نشر
                        </AdminButton>
                      )}
                      {p.status === 'draft' && (
                        <AdminButton
                          variant="secondary"
                          size="xs"
                          disabled={busyId === p.id}
                          onClick={() => void handleStatusChange(p, 'in_review')}
                        >
                          للمراجعة
                        </AdminButton>
                      )}
                      {p.status === 'published' && (
                        <AdminButton
                          variant="warning"
                          size="xs"
                          disabled={busyId === p.id}
                          onClick={() => void handleStatusChange(p, 'draft')}
                        >
                          إلغاء النشر
                        </AdminButton>
                      )}
                      <AdminButton
                        variant="secondary"
                        size="xs"
                        onClick={() => handleEditStart(p)}
                      >
                        تعديل
                      </AdminButton>
                      <AdminIconButton
                        label={`حذف ${p.full_name}`}
                        variant="danger"
                        size="sm"
                        disabled={busyId === p.id}
                        onClick={() => void handleDelete(p)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </AdminIconButton>
                    </div>
                  </div>
                );
              })}
            </AdminSurface>
          )}
        </div>
      )}

      {/* TAB: SEARCH & SINGLE IMPORT */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <AdminSurface padding="sm" className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-ink-muted font-semibold">مصدر البحث (منفصل تماماً بدون خلط):</span>
            <AdminSegmentedControl
              size="sm"
              ariaLabel="مصدر البحث عن الشعراء"
              value={searchSource}
              onChange={(val) => {
                setSearchSource(val);
                setCandidates([]);
                setNoMatchMessage(null);
              }}
              options={[
                { id: 'unified', label: 'بحث موحّد ومقارنة المصادر' },
                { id: 'wikipedia_ar', label: 'ويكيبيديا العربية (CC BY-SA 4.0)' },
                { id: 'aldiwan', label: 'الديوان (aldiwan.net)' },
              ]}
            />
          </AdminSurface>

          {searchSource === 'unified' ? (
            <UnifiedPoetSearchPanel
              onSaved={(savedPoet) => {
                setPoets((prev) => {
                  const idx = prev.findIndex((p) => p.id === savedPoet.id);
                  if (idx >= 0) {
                    const next = [...prev];
                    next[idx] = savedPoet;
                    return next;
                  }
                  return [savedPoet, ...prev];
                });
              }}
            />
          ) : (
            <>
          <form onSubmit={(e) => void handleSearch(e)} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="اكتب اسم الشاعر بدقة (مثال: المتنبي، بدر شاكر السياب، نازك الملائكة، الجواهري)..."
              className="admin-input flex-1 min-h-[42px] px-3.5 text-sm"
            />
            <AdminButton
              type="submit"
              variant="primary"
              size="lg"
              loading={searching}
              disabled={!searchQuery.trim()}
              icon={<Search className="w-4 h-4" />}
            >
              بحث ومعاينة
            </AdminButton>
          </form>

          {wikiError && <AdminNotice tone="error" description={wikiError} />}

          {noMatchMessage && candidates.length === 0 && (
            <AdminNotice tone="warning" description={noMatchMessage} />
          )}

          {candidates.length > 0 && (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {candidates.map((c) => {
                const rights = RIGHTS_STATUS_META[c.rightsStatus];
                const portraitMeta = c.portraitStatus ? PORTRAIT_STATUS_META[c.portraitStatus] : null;
                const previewImg = c.portraitThumbUrl || c.portraitUrl || null;
                return (
                  <div key={`${c.source}-${c.sourceRef}`} className="p-4 flex gap-3 items-start">
                    {previewImg ? (
                      <img
                        src={previewImg}
                        alt={c.fullName}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-14 h-16 object-cover object-top bg-canvas hairline shrink-0"
                      />
                    ) : (
                      <div className="w-14 h-16 bg-surface-subtle hairline flex items-center justify-center font-display text-lg text-ink-muted shrink-0">
                        {(c.fullName || 'ش').slice(0, 1)}
                      </div>
                    )}
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-sm text-ink">{c.fullName}</h3>
                            {c.englishName && (
                              <span className="text-[11px] text-ink-muted" dir="ltr">
                                ({c.englishName})
                              </span>
                            )}
                            {c.matchTier && (
                              <span className="px-1.5 py-0.5 text-[10px] font-bold border border-emerald-500/40 text-emerald-700 dark:text-emerald-300">
                                {c.matchTier === 'exact' ? 'مطابقة تامة' : `مطابقة قوية (${Math.round((c.matchScore ?? 0.9) * 100)}%)`}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-ink-muted">
                            {[c.sourceLabel, c.era, c.country].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === c.sourceRef || Boolean(c.duplicateMatch?.exact)}
                          onClick={() => void handleImportCandidate(c)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-accent text-white hover:opacity-95 disabled:opacity-45 cursor-pointer"
                        >
                          {busyId === c.sourceRef ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>{c.duplicateMatch?.exact ? 'مسجّل مسبقاً' : 'استيراد كمسودة'}</span>
                        </button>
                      </div>
                      <p className="text-xs text-ink-secondary leading-relaxed line-clamp-3">
                        {c.shortBio || c.literaryBiography}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 text-[10px]">
                        <span className={`px-2 py-0.5 border ${rights.tone}`}>{rights.label}</span>
                        {portraitMeta && (
                          <span className={`px-2 py-0.5 ${portraitMeta.toneClass}`}>
                            صورة: {portraitMeta.label}
                          </span>
                        )}
                        {c.portraitSourceName && (
                          <span className="text-ink-muted">المصدر: {c.portraitSourceName}</span>
                        )}
                        {c.duplicateMatch && !c.duplicateMatch.exact && (
                          <span className="px-2 py-0.5 rounded-lg border border-amber-500/35 text-amber-800 dark:text-amber-200 bg-amber-500/10">
                            تشابه محتمل مع: {c.duplicateMatch.poet.full_name} ({Math.round(c.duplicateMatch.score * 100)}%)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </AdminSurface>
          )}
            </>
          )}
        </div>
      )}

      {/* TAB: RESUMABLE BATCH IMPORT */}
      {subTab === 'batch' && (
        <div className="space-y-5">
          <form onSubmit={(e) => void handleCreateBatch(e)} className="ios-card p-4 space-y-3">
            <h3 className="text-sm font-bold text-ink">إنشاء دفعة استيراد قابلة للاستئناف (JSON)</h3>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              تُعالج الدفعات تدريجياً (5 شعراء في كل خطوة) مع كشف التكرار وحفظ التقدم وسجل الأخطاء وإدخال الجميع كمسودات للمراجعة.
            </p>
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="اسم الدفعة"
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <textarea
              rows={5}
              dir="ltr"
              value={batchJson}
              onChange={(e) => setBatchJson(e.target.value)}
              placeholder={`[\n  { "full_name": "أبو الطيب المتنبي", "era": "العصر العباسي", "country": "العراق", "short_bio": "...", "rights_status": "public_domain" }\n]`}
              className="w-full p-3 bg-canvas hairline text-xs font-mono text-ink text-left"
            />
            <button
              type="submit"
              disabled={batchBusyId === 'create' || !batchJson.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-accent text-white disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إنشاء دفعة</span>
            </button>
          </form>

          {batches.length > 0 && (
            <div className="space-y-3">
              {batches.map((b) => {
                const pct = b.total > 0 ? Math.min(100, Math.round((b.processed / b.total) * 100)) : 0;
                return (
                  <div key={b.id} className="ios-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-ink">{b.query}</p>
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          التقدم: {b.processed}/{b.total} ({pct}%) · مستورد: {b.succeeded} · مكرر متجاوز:{' '}
                          {b.skipped_duplicates} · للمراجعة: {b.needs_review} · فشل: {b.failed}
                        </p>
                      </div>
                      {b.status !== 'completed' && (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={batchBusyId === b.id}
                            onClick={() => void handleStepBatch(b.id, 'step')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-emerald-600 text-white cursor-pointer disabled:opacity-50"
                          >
                            {batchBusyId === b.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            <span>متابعة (5 عناصر)</span>
                          </button>
                          <button
                            type="button"
                            disabled={batchBusyId === b.id}
                            onClick={() => void handleStepBatch(b.id, 'pause')}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[var(--border-hairline)] text-ink cursor-pointer"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            <span>إيقاف مؤقت</span>
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="h-1.5 w-full bg-surface-subtle overflow-hidden">
                      <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    {Array.isArray(b.items_log) && b.items_log.length > 0 && (
                      <div className="max-h-32 overflow-y-auto text-[11px] border-t border-[var(--border-hairline)] pt-2 space-y-1">
                        {b.items_log.slice(0, 10).map((entry, idx) => (
                          <p key={idx} className="text-ink-secondary">
                            <span className="font-bold text-ink">{entry.name}</span> — {entry.reason}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: CREATE / EDIT */}
      {subTab === 'create' && (
        <form onSubmit={(e) => void handleSaveForm(e)} className="ios-card p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الاسم العربي الكامل *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="مثال: بدر شاكر السياب"
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الاسم بالإنجليزية (اختياري)</label>
              <input
                type="text"
                dir="ltr"
                value={formEnglishName}
                onChange={(e) => setFormEnglishName(e.target.value)}
                placeholder="Badr Shakir al-Sayyab"
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink text-left"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الحالة</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as PoetStatus)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                <option value="draft">مسودة</option>
                <option value="in_review">قيد المراجعة</option>
                <option value="published">منشور</option>
                <option value="archived">مؤرشف</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">العصر</label>
              <select
                value={formEra}
                onChange={(e) => setFormEra(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {POET_ERAS.map((e) => (
                  <option key={e} value={e}>
                    {e}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">البلد</label>
              <select
                value={formCountry}
                onChange={(e) => setFormCountry(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {POET_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الميلاد</label>
              <input
                type="text"
                value={formBirth}
                onChange={(e) => setFormBirth(e.target.value)}
                placeholder="مثال: 303 هـ / 915 م — الكوفة"
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الوفاة</label>
              <input
                type="text"
                value={formDeath}
                onChange={(e) => setFormDeath(e.target.value)}
                placeholder="مثال: 354 هـ / 965 م"
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">المدرسة الشعرية</label>
              <select
                value={formSchool}
                onChange={(e) => setFormSchool(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                <option value="">غير محدد</option>
                {POET_SCHOOLS.filter((s) => s !== 'غير محدد').map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">حالة الحقوق (داخلياً)</label>
              <select
                value={formRights}
                onChange={(e) => setFormRights(e.target.value as RightsStatus)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {Object.entries(RIGHTS_STATUS_META).map(([key, meta]) => (
                  <option key={key} value={key}>
                    {meta.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Smart Real-Image Auto Finder */}
          <PortraitAutoFinder
            name={formName}
            englishName={formEnglishName}
            role="شاعر"
            country={formCountry}
            subjectType="poet"
            subjectId={editingId || undefined}
            currentAvatarUrl={formAvatarUrl}
            onSelectPortrait={(res) => {
              setFormAvatarUrl(res.avatarUrl);
              toast(
                res.portraitStatus === 'fetched'
                  ? 'تم جلب وربط صورة الشاعر الحقيقية في مكتبة الوسائط.'
                  : 'تم ربط رابط الصورة الموثّقة بحالة «بانتظار التحقق» — يرجى المراجعة أو الحفظ في التخزين.',
                'success'
              );
            }}
          />

          {/* Portrait Upload / Trusted HTTPS Import */}
          <div className="p-3.5 bg-surface-subtle border border-[var(--border-hairline)] space-y-3">
            <div className="flex flex-wrap items-center gap-4">
              {formAvatarUrl ? (
                <img
                  src={formAvatarUrl}
                  alt={formName || 'صورة الشاعر'}
                  className="w-16 h-16 rounded-full object-cover hairline bg-canvas shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-canvas hairline flex items-center justify-center font-display text-xl text-ink-muted shrink-0">
                  {(formName || 'ش').slice(0, 1)}
                </div>
              )}
              <div className="flex-1 min-w-[200px] space-y-1">
                <p className="text-xs font-bold text-ink">صورة الشاعر الشخصية</p>
                <p className="text-[11px] text-ink-muted">
                  تُحفظ الصورة في تخزين المجلة (Supabase Storage) ولا تُستخدم صور عشوائية أو صور شاعر آخر.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold bg-accent text-white cursor-pointer hover:opacity-95">
                    {uploadingAvatar ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>رفع صورة يدوياً</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={(e) => void handleAvatarFileUpload(e)}
                      className="hidden"
                      disabled={uploadingAvatar}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleOpenLibraryPicker()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] bg-canvas text-ink hover:border-accent cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-accent" />
                    <span>{libraryPickerOpen ? 'إغلاق مكتبة الوسائط' : 'اختيار من مكتبة الوسائط'}</span>
                  </button>
                  {formAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setFormAvatarUrl('')}
                      className="px-2.5 py-1.5 text-[11px] font-semibold border border-[var(--border-hairline)] text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      إزالة الصورة
                    </button>
                  )}
                </div>
              </div>
            </div>
            {libraryPickerOpen && (
              <div className="p-3 bg-canvas border border-[var(--border-hairline)] space-y-2">
                <p className="text-[11px] font-semibold text-ink-secondary">
                  مكتبة وسائط المساحة المشتركة (إعادة استخدام مباشرة دون تكرار الرفع)
                </p>
                {libraryLoading ? (
                  <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    <span>جارٍ تحميل الصور...</span>
                  </p>
                ) : libraryItems.length === 0 ? (
                  <p className="text-[11px] text-ink-muted">لا توجد صور محفوظة في المكتبة المشتركة حالياً.</p>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto">
                    {libraryItems.slice(0, 24).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setFormAvatarUrl(item.currentUrl || item.thumbUrl || item.originalUrl);
                          setLibraryPickerOpen(false);
                          toast('تم اختيار الصورة من مكتبة الوسائط المشتركة.', 'success');
                        }}
                        title={item.title}
                        className="group relative aspect-square overflow-hidden hairline bg-surface-subtle hover:border-accent cursor-pointer"
                      >
                        <img
                          src={item.thumbUrl || item.currentUrl || item.originalUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                dir="ltr"
                value={formAvatarSourceInput}
                onChange={(e) => setFormAvatarSourceInput(e.target.value)}
                placeholder="https://upload.wikimedia.org/... رابط صورة من مصدر موثوق"
                className="flex-1 min-h-[36px] px-3 bg-canvas hairline text-xs text-ink text-left"
              />
              <button
                type="button"
                disabled={uploadingAvatar || !formAvatarSourceInput.trim()}
                onClick={() => void handleAvatarUrlImport()}
                className="min-h-[36px] px-3.5 bg-canvas hairline hover:border-accent text-xs font-semibold text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Link2 className="w-3.5 h-3.5 text-accent" />
                <span>استيراد الصورة للمجلة</span>
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">نبذة تعريفية قصيرة</label>
            <input
              type="text"
              value={formShortBio}
              onChange={(e) => setFormShortBio(e.target.value)}
              className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-ink-muted">السيرة الأدبية</label>
            <textarea
              rows={5}
              value={formBio}
              onChange={(e) => setFormBio(e.target.value)}
              className="w-full p-3 bg-canvas hairline text-xs text-ink leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">أبرز الأعمال والدواوين (سطر لكل عمل)</label>
              <textarea
                rows={3}
                value={formWorks}
                onChange={(e) => setFormWorks(e.target.value)}
                className="w-full p-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">رابط المصدر (داخلي فقط)</label>
                <input
                  type="url"
                  dir="ltr"
                  value={formSourceUrl}
                  onChange={(e) => setFormSourceUrl(e.target.value)}
                  className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink text-left"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-ink-muted">ملاحظة الحقوق والتحقيق</label>
                <input
                  type="text"
                  value={formRightsNote}
                  onChange={(e) => setFormRightsNote(e.target.value)}
                  className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="submit"
              disabled={busyId === 'save-form'}
              className="px-5 py-2 text-xs font-bold bg-accent text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {busyId === 'save-form' ? 'جاري الحفظ...' : editingId ? 'حفظ التعديلات' : 'إضافة الشاعر'}
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setSubTab('list');
              }}
              className="px-4 py-2 text-xs font-semibold border border-[var(--border-hairline)] text-ink cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* TAB: INDEPENDENT POETS DISCOVERY */}
      {subTab === 'discover' && (
        <div className="space-y-4">
          <AdminSurface padding="md" className="space-y-3">
            <h3 className="text-base font-bold text-ink">محرك اكتشاف الشعراء المستقل (يتخطى المنشورين تلقائياً)</h3>
            <div className="flex flex-wrap gap-2 items-center">
              <select
                value={discScope}
                onChange={(e) => setDiscScope(e.target.value as PoetOriginScope)}
                className="min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
              >
                <option value="iraqi">شعراء عراقيون</option>
                <option value="arab">شعراء عرب</option>
                <option value="global">شعراء عالميون</option>
              </select>
              <select
                value={discPeriod}
                onChange={(e) => setDiscPeriod(e.target.value as PoetPeriodFilter)}
                className="min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
              >
                <option value="all">جميع العصور</option>
                <option value="classical">كلاسيكي / تراثي</option>
                <option value="modern">حديث</option>
                <option value="contemporary">معاصر</option>
              </select>
              <select
                value={discStyle}
                onChange={(e) => setDiscStyle(e.target.value as PoetStyleFilter)}
                className="min-h-[38px] px-3 bg-surface hairline text-xs text-ink"
              >
                <option value="all">كل الأنماط</option>
                <option value="fusha">فصحى</option>
                <option value="popular_iraqi">شعبي عراقي</option>
                <option value="global">عالمي</option>
              </select>
              <button
                type="button"
                disabled={discLoading}
                onClick={async () => {
                  setDiscLoading(true);
                  const res = await discoverPoetsOnlyApi({
                    originScope: discScope,
                    period: discPeriod,
                    poetryStyle: discStyle,
                    limit: 15,
                  });
                  setDiscLoading(false);
                  setDiscResults(res.candidates);
                  setDiscSkippedPub(res.skippedPublished);
                  setDiscConnectors(res.connectors);
                  if (!res.ok && res.error) toast(res.error, 'error');
                }}
                className="min-h-[38px] px-4 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {discLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>اكتشاف شعراء جدد</span>
              </button>
            </div>
            {discConnectors.length > 0 && (
              <p className="text-[11px] text-ink-muted">
                تم تخطي {discSkippedPub} شاعر منشور مسبقاً · المصادر الداخلية:{' '}
                {discConnectors.map((c) => `${c.name} (${c.count ?? 0})`).join(' · ')}
              </p>
            )}
          </AdminSurface>

          {discResults.length > 0 && (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {discResults.map((c) => (
                <div key={c.sourceRef} className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <h4 className="font-display text-base font-bold text-ink">{c.fullName}</h4>
                    <p className="text-[11px] text-ink-muted">
                      {[c.country, c.era, c.poetryStyle === 'popular_iraqi' ? 'شعر شعبي عراقي' : c.poetryStyle === 'global' ? 'عالمي' : 'فصحى'].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-ink-secondary line-clamp-2">{c.shortBio}</p>
                  </div>
                  <button
                    type="button"
                    disabled={discImportingRef === c.sourceRef}
                    onClick={async () => {
                      setDiscImportingRef(c.sourceRef);
                      try {
                        await createPoet({
                          full_name: c.fullName,
                          english_name: c.englishName,
                          short_bio: c.shortBio,
                          literary_biography: c.literaryBiography,
                          era: c.era,
                          country: c.country,
                          birth_info: c.birthInfo,
                          death_info: c.deathInfo,
                          poetic_school: c.poeticSchool,
                          source_name: c.sourceName,
                          source_url: c.sourceUrl || null,
                          source_ref: c.sourceRef,
                          rights_status: c.rightsStatus,
                          rights_note: c.rightsNote,
                          status: 'draft',
                        });
                        setDiscResults((prev) => prev.filter((x) => x.sourceRef !== c.sourceRef));
                        toast(`تم استيراد الشاعر «${c.fullName}» كمسودة.`, 'success');
                        void loadAll();
                      } catch (err) {
                        toast(err instanceof Error ? err.message : 'تعذّر استيراد الشاعر.', 'error');
                      } finally {
                        setDiscImportingRef(null);
                      }
                    }}
                    className="px-3 py-1.5 bg-accent text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {discImportingRef === c.sourceRef ? 'جارٍ الاستيراد...' : 'استيراد كمسودة'}
                  </button>
                </div>
              ))}
            </AdminSurface>
          )}
        </div>
      )}

      {/* TAB: POEMS DISCOVERY */}
      {subTab === 'poems' && (
        <PoemsDiscoveryPanel poets={poets.map((p) => ({ id: p.id, full_name: p.full_name, english_name: p.english_name }))} />
      )}

      {/* TAB: POET WORKS & DIWANS */}
      {subTab === 'works' && (
        <WorksManagerPanel
          ownerType="poet"
          owners={poets.map((p) => ({ id: p.id, full_name: p.full_name, english_name: p.english_name }))}
        />
      )}

      {/* TAB: POETS JOBS LOG */}
      {subTab === 'jobs' && <DomainJobsPanel domain="poets" mode="jobs" />}

      {/* TAB: POETS PORTRAITS SCAN & REPAIR */}
      {subTab === 'portraits' && <DomainJobsPanel domain="poets" mode="portraits" />}

      <BulkPublishModal
        open={bulkPublishOpen}
        onClose={() => setBulkPublishOpen(false)}
        sectionTitle="موسوعة الشعراء"
        results={poets
          .filter((p) => selectedPoetIds.has(p.id))
          .map((p) => evaluatePoetEligibility(p, poets))}
        onConfirmPublish={async (eligibleIds, onProgress) => {
          let published = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < eligibleIds.length; i++) {
            const id = eligibleIds[i];
            try {
              await updatePoet(id, { status: 'published', verified: true });
              published++;
            } catch (err) {
              failed++;
              errors.push(err instanceof Error ? err.message : 'تعذّر النشر.');
            }
            onProgress(i + 1, eligibleIds.length);
          }
          setSelectedPoetIds(new Set());
          await loadAll();
          return { published, failed, errors };
        }}
      />

      <BulkDeleteConfirmModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        title="حذف الشعراء المحددين"
        description="سيتم حذف ملفات الشعراء المحددين نهائياً من قاعدة البيانات."
        mode="permanent"
        requirePhrase="حذف"
        items={poets
          .filter((p) => selectedPoetIds.has(p.id))
          .map((p) => ({
            id: p.id,
            label: p.full_name,
            meta: STATUS_LABELS[p.status],
          }))}
        onConfirmDelete={async (ids, onProgress) => {
          let succeeded = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const poet = poets.find((p) => p.id === id);
            try {
              await deletePoet(id);
              succeeded++;
            } catch (err) {
              failed++;
              errors.push(`${poet?.full_name || id}: ${err instanceof Error ? err.message : 'تعذّر الحذف.'}`);
            }
            onProgress(i + 1, ids.length);
          }
          setSelectedPoetIds(new Set());
          await loadAll();
          return { succeeded, failed, errors };
        }}
      />
    </div>
  );
};
