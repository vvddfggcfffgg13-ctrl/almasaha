import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Feather,
  Link2,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import {
  FIGURE_CATEGORIES,
  FIGURE_ORIGIN_SCOPES,
  PORTRAIT_STATUS_META,
  getFigureCategoryLabel,
  getFigureScopeLabel,
  type DiscoveredEncyclopediaCandidate,
  type EncyclopediaImportJob,
  type EncyclopediaStats,
  type FigureCategoryId,
  type FigureOriginScope,
  type FigureRecord,
  type PortraitStatus,
} from '../../lib/figuresConfig';
import { RIGHTS_STATUS_META, type PoetStatus, type RightsStatus } from '../../lib/poetsConfig';
import {
  createEncyclopediaJob,
  createStaffFigure,
  deleteStaffFigure,
  discoverEncyclopedia,
  fetchEncyclopediaJobs,
  fetchEncyclopediaStats,
  fetchStaffFigures,
  importOneCandidate,
  reconcileUnifiedProfiles,
  searchEncyclopedia,
  stepEncyclopediaJob,
  updateStaffFigure,
  type EncyclopediaSchemaInfo,
  type SaveFigurePayload,
} from '../../services/encyclopediaService';
import { PortraitAutoFinder } from './PortraitAutoFinder';

type SubTab = 'list' | 'discover' | 'search' | 'form' | 'portraits';

export function FiguresEncyclopediaManager() {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<SubTab>('list');
  const [loading, setLoading] = useState(true);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [stats, setStats] = useState<EncyclopediaStats | null>(null);
  const [schema, setSchema] = useState<EncyclopediaSchemaInfo | null>(null);
  const [jobs, setJobs] = useState<EncyclopediaImportJob[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters on list tab
  const [filterQ, setFilterQ] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | FigureOriginScope>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | PoetStatus>('all');
  const [filterCategory, setFilterCategory] = useState<'all' | FigureCategoryId>('all');
  const [reconciling, setReconciling] = useState(false);

  // Auto-discover tab
  const [discEntityType, setDiscEntityType] = useState<'figure' | 'poet'>('figure');
  const [discScope, setDiscScope] = useState<FigureOriginScope>('iraqi');
  const [discCategory, setDiscCategory] = useState<'all' | FigureCategoryId>('all');
  const [discLimit, setDiscLimit] = useState(20);
  const [discAutoPortraits, setDiscAutoPortraits] = useState(true);
  const [discAutoPublish, setDiscAutoPublish] = useState(false);
  const [discLoading, setDiscLoading] = useState(false);
  const [discCandidates, setDiscCandidates] = useState<DiscoveredEncyclopediaCandidate[]>([]);
  const [discSourceUsed, setDiscSourceUsed] = useState('');
  const [discWarnings, setDiscWarnings] = useState<string[]>([]);
  const [jobBusyId, setJobBusyId] = useState<string | null>(null);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [intervalHours, setIntervalHours] = useState(24);

  // Manual search tab
  const [searchEntityType, setSearchEntityType] = useState<'figure' | 'poet'>('figure');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchCandidates, setSearchCandidates] = useState<DiscoveredEncyclopediaCandidate[]>([]);
  const [importingRef, setImportingRef] = useState<string | null>(null);

  // Create / Edit form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEnglishName, setFormEnglishName] = useState('');
  const [formAliases, setFormAliases] = useState('');
  const [formScope, setFormScope] = useState<FigureOriginScope>('iraqi');
  const [formCategories, setFormCategories] = useState<FigureCategoryId[]>(['literature']);
  const [formRole, setFormRole] = useState('');
  const [formNationality, setFormNationality] = useState('العراق');
  const [formBirthPlace, setFormBirthPlace] = useState('');
  const [formBirthInfo, setFormBirthInfo] = useState('');
  const [formDeathInfo, setFormDeathInfo] = useState('');
  const [formShortBio, setFormShortBio] = useState('');
  const [formBiography, setFormBiography] = useState('');
  const [formEarlyLife, setFormEarlyLife] = useState('');
  const [formCareer, setFormCareer] = useState('');
  const [formMilestones, setFormMilestones] = useState('');
  const [formAchievements, setFormAchievements] = useState('');
  const [formAwards, setFormAwards] = useState('');
  const [formWorks, setFormWorks] = useState('');
  const [formAvatarUrl, setFormAvatarUrl] = useState<string | null>(null);
  const [formPortraitStatus, setFormPortraitStatus] = useState<PortraitStatus>('not_found');
  const [formPortraitSourceName, setFormPortraitSourceName] = useState<string | null>(null);
  const [formPortraitSourceUrl, setFormPortraitSourceUrl] = useState<string | null>(null);
  const [formPortraitLicense, setFormPortraitLicense] = useState<string | null>(null);
  const [formPortraitLibraryId, setFormPortraitLibraryId] = useState<string | null>(null);
  const [formStatus, setFormStatus] = useState<PoetStatus>('draft');
  const [formRights, setFormRights] = useState<RightsStatus>('open_licensed');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formSourceName, setFormSourceName] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [statsRes, figsRes, jobsRes] = await Promise.all([
        fetchEncyclopediaStats(),
        fetchStaffFigures(),
        fetchEncyclopediaJobs(),
      ]);
      if (statsRes.ok && statsRes.stats) setStats(statsRes.stats);
      if (statsRes.schema) setSchema(statsRes.schema);
      if (figsRes.ok) {
        setFigures(figsRes.figures);
      } else if (figsRes.error) {
        setLoadError(figsRes.error);
      }
      if (jobsRes.ok) setJobs(jobsRes.jobs);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'تعذّر تحميل بيانات موسوعة الشخصيات.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredFigures = useMemo(() => {
    const q = filterQ.trim().toLowerCase();
    return figures.filter((f) => {
      if (filterScope !== 'all' && f.origin_scope !== filterScope) return false;
      if (filterStatus !== 'all' && f.status !== filterStatus) return false;
      if (filterCategory !== 'all' && !f.categories.includes(filterCategory)) return false;
      if (!q) return true;
      return (
        f.full_name.toLowerCase().includes(q) ||
        (f.english_name || '').toLowerCase().includes(q) ||
        (f.primary_role || '').toLowerCase().includes(q) ||
        (f.nationality || '').toLowerCase().includes(q)
      );
    });
  }, [figures, filterQ, filterScope, filterStatus, filterCategory]);

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormEnglishName('');
    setFormAliases('');
    setFormScope('iraqi');
    setFormCategories(['literature']);
    setFormRole('');
    setFormNationality('العراق');
    setFormBirthPlace('');
    setFormBirthInfo('');
    setFormDeathInfo('');
    setFormShortBio('');
    setFormBiography('');
    setFormEarlyLife('');
    setFormCareer('');
    setFormMilestones('');
    setFormAchievements('');
    setFormAwards('');
    setFormWorks('');
    setFormAvatarUrl(null);
    setFormPortraitStatus('not_found');
    setFormPortraitSourceName(null);
    setFormPortraitSourceUrl(null);
    setFormPortraitLicense(null);
    setFormPortraitLibraryId(null);
    setFormStatus('draft');
    setFormRights('open_licensed');
    setFormSourceUrl('');
    setFormSourceName('');
  };

  const openEdit = (f: FigureRecord) => {
    setEditingId(f.id);
    setFormName(f.full_name);
    setFormEnglishName(f.english_name || '');
    setFormAliases((f.aliases || []).join('، '));
    setFormScope(f.origin_scope);
    setFormCategories(f.categories?.length ? f.categories : ['other']);
    setFormRole(f.primary_role || '');
    setFormNationality(f.nationality || '');
    setFormBirthPlace(f.birth_place || '');
    setFormBirthInfo(f.birth_info || '');
    setFormDeathInfo(f.death_info || '');
    setFormShortBio(f.short_bio || '');
    setFormBiography(f.biography || '');
    setFormEarlyLife(f.early_life || '');
    setFormCareer(f.career || '');
    setFormMilestones((f.milestones || []).join('\n'));
    setFormAchievements((f.achievements || []).join('\n'));
    setFormAwards((f.awards || []).join('\n'));
    setFormWorks((f.works || []).map((w) => w.title).join('\n'));
    setFormAvatarUrl(f.avatar_url || null);
    setFormPortraitStatus(f.portrait_status || (f.avatar_url ? 'existing' : 'not_found'));
    setFormPortraitSourceName(f.portrait_source_name || null);
    setFormPortraitSourceUrl(f.portrait_source_url || null);
    setFormPortraitLicense(f.portrait_license || null);
    setFormPortraitLibraryId(f.portrait_library_id || null);
    setFormStatus(f.status);
    setFormRights(f.rights_status);
    setFormSourceUrl(f.source_url || '');
    setFormSourceName(f.source_name || '');
    setSubTab('form');
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast('الاسم الكامل للشخصية مطلوب.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload: SaveFigurePayload = {
        full_name: formName.trim(),
        english_name: formEnglishName.trim(),
        aliases: formAliases.split(/[،,]/).map((s) => s.trim()).filter(Boolean),
        origin_scope: formScope,
        categories: formCategories.length ? formCategories : ['other'],
        primary_role: formRole.trim(),
        nationality: formNationality.trim(),
        birth_place: formBirthPlace.trim(),
        birth_info: formBirthInfo.trim(),
        death_info: formDeathInfo.trim(),
        short_bio: formShortBio.trim(),
        biography: formBiography.trim(),
        early_life: formEarlyLife.trim(),
        career: formCareer.trim(),
        milestones: formMilestones.split('\n').map((s) => s.trim()).filter(Boolean),
        achievements: formAchievements.split('\n').map((s) => s.trim()).filter(Boolean),
        awards: formAwards.split('\n').map((s) => s.trim()).filter(Boolean),
        works: formWorks.split('\n').map((s) => s.trim()).filter(Boolean).map((title) => ({ title })),
        avatar_url: formAvatarUrl,
        portrait_status: formPortraitStatus,
        portrait_source_name: formPortraitSourceName,
        portrait_source_url: formPortraitSourceUrl,
        portrait_license: formPortraitLicense,
        portrait_library_id: formPortraitLibraryId,
        status: formStatus,
        rights_status: formRights,
        source_url: formSourceUrl.trim() || null,
        source_name: formSourceName.trim() || null,
      };

      const res = editingId
        ? await updateStaffFigure(editingId, payload)
        : await createStaffFigure(payload);

      if (!res.ok) {
        toast(res.error || 'تعذّر حفظ ملف الشخصية.', 'error');
        return;
      }

      toast(
        editingId
          ? 'تم تحديث ملف الشخصية بنجاح.'
          : 'linkedToExistingPoet' in res && res.linkedToExistingPoet
          ? 'تمت إضافة الشخصية وربطها تلقائياً بملف الشاعر المطابق دون تكرار.'
          : 'تمت إضافة الشخصية إلى الموسوعة بنجاح.',
        'success'
      );
      resetForm();
      setSubTab('list');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (f: FigureRecord, next: PoetStatus) => {
    const res = await updateStaffFigure(f.id, { status: next });
    if (!res.ok) {
      toast(res.error || 'تعذّر تحديث الحالة.', 'error');
      return;
    }
    toast(next === 'published' ? `تم نشر «${f.full_name}».` : `تم تحديث حالة «${f.full_name}».`, 'success');
    await loadAll();
  };

  const handleDelete = async (f: FigureRecord) => {
    const res = await deleteStaffFigure(f.id);
    if (!res.ok) {
      toast(res.error || 'تعذّر حذف الملف.', 'error');
      return;
    }
    toast(`تم حذف ملف «${f.full_name}».`, 'info');
    await loadAll();
  };

  const handleReconcile = async () => {
    setReconciling(true);
    try {
      const res = await reconcileUnifiedProfiles();
      if (!res.ok) {
        toast(res.error || 'تعذّرت المطابقة الموحّدة.', 'error');
        return;
      }
      toast(
        `تم ربط ${res.linked} ملفاً موحّداً ومزامنة ${res.portraitsSynced} صورة${res.conflictsSkipped ? ` (تُخطي ${res.conflictsSkipped} لتعارض التواريخ)` : ''}.`,
        'success'
      );
      await loadAll();
    } finally {
      setReconciling(false);
    }
  };

  const handleRunDiscover = async () => {
    setDiscLoading(true);
    setDiscWarnings([]);
    setDiscCandidates([]);
    try {
      const res = await discoverEncyclopedia({
        entityType: discEntityType,
        originScope: discScope,
        category: discEntityType === 'poet' ? 'all' : discCategory,
        limit: discLimit,
      });
      setDiscCandidates(res.candidates);
      setDiscSourceUsed(res.sourceUsed || '');
      setDiscWarnings(res.warnings);
      if (!res.ok || res.candidates.length === 0) {
        toast(res.error || 'لم يُعثر على نتائج جديدة في المصادر المفتوحة.', 'info');
      } else {
        toast(`تم اكتشاف ${res.candidates.length} اسماً جاهزاً للاستيراد الجماعي.`, 'success');
      }
    } finally {
      setDiscLoading(false);
    }
  };

  const handleCreateJobFromDiscovered = async () => {
    if (discCandidates.length === 0) return;
    setJobBusyId('create');
    try {
      const res = await createEncyclopediaJob({
        jobType: 'discover_import',
        entityType: discEntityType,
        originScope: discScope,
        categoryFilter: discEntityType === 'poet' ? 'all' : discCategory,
        query: `اكتشاف ${discEntityType === 'poet' ? 'شعراء' : 'شخصيات'} — ${getFigureScopeLabel(discScope)} (${discCandidates.length})`,
        autoFetchPortraits: discAutoPortraits,
        autoPublishVerified: discAutoPublish,
        batchSize: 4,
        items: discCandidates as unknown as Array<Record<string, unknown>>,
        scheduleEnabled,
        intervalHours,
      });
      if (!res.ok || !res.job) {
        toast(res.error || 'تعذّر إنشاء مهمة الاستيراد الجماعي.', 'error');
        return;
      }
      toast('تم إنشاء مهمة الاستيراد الجماعي القابلة للاستئناف.', 'success');
      await loadAll();
    } finally {
      setJobBusyId(null);
    }
  };

  const handleQuickAutoJob = async (
    entityType: 'poet' | 'figure',
    originScope: FigureOriginScope,
    label: string
  ) => {
    setJobBusyId(label);
    try {
      const res = await createEncyclopediaJob({
        jobType: 'discover_import',
        entityType,
        originScope,
        query: label,
        discoverLimit: 20,
        autoFetchPortraits: discAutoPortraits,
        autoPublishVerified: discAutoPublish,
        batchSize: 4,
      });
      if (!res.ok) {
        toast(res.error || 'تعذّر بدء المهمة.', 'error');
        return;
      }
      toast(`تم إنشاء مهمة «${label}» — اضغط تشغيل/متابعة لتنفيذها تدريجياً.`, 'success');
      await loadAll();
    } finally {
      setJobBusyId(null);
    }
  };

  const handleStartPortraitBackfill = async (entityType: 'both' | 'figure' | 'poet') => {
    setJobBusyId('portrait_backfill');
    try {
      const res = await createEncyclopediaJob({
        jobType: 'portrait_backfill',
        entityType,
        originScope: 'all',
        query: `فحص وإصلاح الصور القديمة (${entityType === 'both' ? 'الشعراء والشخصيات' : entityType === 'poet' ? 'الشعراء' : 'الشخصيات'})`,
        autoFetchPortraits: true,
        batchSize: 4,
      });
      if (!res.ok) {
        toast(res.error || 'تعذّر إنشاء مهمة فحص الصور.', 'error');
        return;
      }
      toast('تم إنشاء مهمة فحص وإصلاح الصور القديمة القابلة للاستئناف.', 'success');
      setSubTab('discover');
      await loadAll();
    } finally {
      setJobBusyId(null);
    }
  };

  const handleJobAction = async (jobId: string, action: 'step' | 'pause' | 'resume' | 'retry_failed') => {
    setJobBusyId(jobId);
    try {
      const res = await stepEncyclopediaJob(jobId, action, 4);
      if (!res.ok) {
        toast(res.error || 'تعذّر تحديث حالة المهمة.', 'error');
        return;
      }
      if (action === 'retry_failed') toast('أُعيدت العناصر الفاشلة إلى قائمة الانتظار.', 'success');
      await loadAll();
    } finally {
      setJobBusyId(null);
    }
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchCandidates([]);
    try {
      const res = await searchEncyclopedia({
        query: searchQuery.trim(),
        entityType: searchEntityType,
        limit: 6,
        withPortraits: true,
      });
      setSearchCandidates(res.candidates);
      if (res.candidates.length === 0) {
        toast(res.warnings[0] || 'لم يُعثر على نتائج مطابقة في المصادر المفتوحة.', 'info');
      }
    } finally {
      setSearchLoading(false);
    }
  };

  const handleImportOne = async (c: DiscoveredEncyclopediaCandidate) => {
    setImportingRef(c.sourceRef);
    try {
      const res = await importOneCandidate({
        candidate: c,
        fetchPortrait: true,
        publishIfVerified: false,
      });
      if (!res.ok) {
        toast(res.error || 'تعذّر استيراد الملف.', 'error');
        return;
      }
      toast(
        `تم استيراد «${c.fullName}» كمسودة.${res.portraitMessage ? ` ${res.portraitMessage}` : ''}`,
        'success'
      );
      await loadAll();
    } finally {
      setImportingRef(null);
    }
  };

  const toggleFormCategory = (catId: FigureCategoryId) => {
    setFormCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">موسوعة الشخصيات والمنظومة الموحّدة</h2>
          <p className="text-xs text-ink-muted mt-1 leading-relaxed">
            إدارة الشخصيات العراقية والعربية والعالمية، الاكتشاف والاستيراد الجماعي التلقائي، الربط الموحّد مع موسوعة الشعراء، ومحرك الصور الحقيقية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleReconcile()}
            disabled={reconciling}
            className="ios-tap h-9 px-3 bg-surface hairline text-xs font-semibold text-ink hover:border-accent inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {reconciling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5 text-accent" />}
            <span>مطابقة وربط الشعراء والشخصيات</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="ios-tap h-9 px-3 bg-surface hairline text-xs font-semibold text-ink hover:border-accent inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>تحديث</span>
          </button>
          <Link
            to="/figures"
            className="ios-tap h-9 px-3 bg-surface hairline text-xs font-semibold text-accent hover:border-accent inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>عرض الموسوعة</span>
          </Link>
        </div>
      </div>

      {/* Schema Warning Banner */}
      {schema && !schema.ready && (
        <div className="p-3.5 border border-amber-400/50 bg-amber-500/10 text-xs text-amber-950 dark:text-amber-200 flex items-start gap-2.5 leading-relaxed">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">{schema.messageAr}</p>
            <p className="text-[11px] opacity-85 mt-0.5">
              ملف الترحيل: <code dir="ltr">{schema.migrationFile}</code> — يمكن تجربة البحث والاكتشاف الحي مباشرة، ويتم الحفظ الدائم في قاعدة البيانات فور تهيئة الترحيل.
            </p>
          </div>
        </div>
      )}

      {/* Comprehensive Stats Panel */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          {[
            { label: 'الشعراء', value: stats.totalPoets },
            { label: 'الشخصيات', value: stats.totalFigures },
            { label: 'عراقية', value: stats.iraqiCount },
            { label: 'عربية', value: stats.arabCount },
            { label: 'عالمية', value: stats.globalCount },
            { label: 'منشورة', value: stats.publishedCount },
            { label: 'مسودات', value: stats.draftCount },
            { label: 'بانتظار المراجعة', value: stats.pendingReviewCount },
            { label: 'ملفات موحّدة مربوطة', value: stats.linkedUnifiedProfilesCount },
            { label: 'تكرارات محتملة', value: stats.duplicatesDetected },
            { label: 'بلا صورة', value: stats.missingImagesCount },
            { label: 'صور تحتاج تحققاً', value: stats.imagesNeedingVerificationCount },
            { label: 'القصائد المستوردة', value: stats.importedPoemsCount },
            { label: 'الأعمال المسجّلة', value: stats.worksCount },
          ].map((s) => (
            <div
              key={s.label}
              className="p-2.5 bg-surface hairline space-y-0.5"
            >
              <p className="text-[10px] text-ink-muted leading-tight">{s.label}</p>
              <p className="text-base font-bold text-ink tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]">
        {[
          { id: 'list' as const, label: 'السجل' },
          { id: 'discover' as const, label: 'الاكتشاف والاستيراد التلقائي' },
          { id: 'search' as const, label: 'البحث اليدوي والاستيراد المباشر' },
          { id: 'form' as const, label: editingId ? 'تعديل شخصية' : 'إضافة شخصية يدوياً' },
          { id: 'portraits' as const, label: 'فحص وإصلاح الصور القديمة' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.id === 'form' && subTab !== 'form') resetForm();
              setSubTab(t.id);
            }}
            className={`px-3.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === t.id
                ? 'border-accent text-accent'
                : 'border-transparent text-ink-secondary hover:text-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: LIST */}
      {subTab === 'list' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <label className="relative lg:col-span-2 block">
              <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filterQ}
                onChange={(e) => setFilterQ(e.target.value)}
                placeholder="بحث بالاسم أو المجال أو الجنسية..."
                className="w-full min-h-[38px] pr-9 pl-3 bg-surface hairline text-xs text-ink"
              />
            </label>
            <select
              value={filterScope}
              onChange={(e) => setFilterScope(e.target.value as 'all' | FigureOriginScope)}
              className="min-h-[38px] px-2.5 bg-surface hairline text-xs text-ink"
            >
              <option value="all">كل النطاقات</option>
              {FIGURE_ORIGIN_SCOPES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as 'all' | FigureCategoryId)}
              className="min-h-[38px] px-2.5 bg-surface hairline text-xs text-ink"
            >
              <option value="all">كل المجالات</option>
              {FIGURE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | PoetStatus)}
              className="min-h-[38px] px-2.5 bg-surface hairline text-xs text-ink"
            >
              <option value="all">كل الحالات</option>
              <option value="draft">مسودة</option>
              <option value="in_review">قيد المراجعة</option>
              <option value="published">منشور</option>
              <option value="archived">مؤرشف</option>
            </select>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>جارٍ تحميل السجل...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 bg-rose-500/10 border border-rose-500/25 text-xs text-rose-800 dark:text-rose-200">
              {loadError}
            </div>
          ) : filteredFigures.length === 0 ? (
            <div className="py-12 text-center border border-[var(--border-hairline)] bg-surface space-y-2">
              <UserRound className="w-7 h-7 mx-auto text-ink-muted opacity-50" />
              <p className="text-sm font-bold text-ink">لا توجد شخصيات مسجّلة مطابقة للبحث</p>
              <p className="text-xs text-ink-muted">استخدم «الاكتشاف والاستيراد التلقائي» أو «البحث اليدوي» أو «إضافة شخصية يدوياً».</p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
              {filteredFigures.map((f) => {
                const pMeta = PORTRAIT_STATUS_META[f.portrait_status || (f.avatar_url ? 'existing' : 'not_found')];
                return (
                  <div key={f.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {f.avatar_url ? (
                        <img
                          src={f.avatar_url}
                          alt={f.full_name}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover hairline shrink-0 bg-surface-subtle"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-surface-subtle hairline flex items-center justify-center shrink-0 text-ink-muted">
                          <UserRound className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold text-ink truncate">{f.full_name}</h3>
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-surface-subtle hairline text-ink-secondary">
                            {getFigureScopeLabel(f.origin_scope)}
                          </span>
                          <span className={`px-1.5 py-0.5 text-[10px] font-semibold ${pMeta.toneClass}`}>
                            {pMeta.label}
                          </span>
                          {f.poet_id && (
                            <span className="px-1.5 py-0.5 text-[10px] font-semibold text-accent inline-flex items-center gap-1">
                              <Feather className="w-3 h-3" />
                              <span>مربوط بشاعر</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-ink-muted truncate">
                          {[
                            f.primary_role,
                            f.nationality,
                            (f.categories || []).map(getFigureCategoryLabel).slice(0, 2).join('، '),
                            f.status === 'published' ? 'منشور' : f.status === 'in_review' ? 'قيد المراجعة' : f.status === 'archived' ? 'مؤرشف' : 'مسودة',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {f.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(f, 'published')}
                          className="h-8 px-2.5 text-[11px] font-bold bg-emerald-600 text-white cursor-pointer"
                        >
                          نشر
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleToggleStatus(f, 'draft')}
                          className="h-8 px-2.5 text-[11px] font-semibold hairline bg-surface-subtle text-ink cursor-pointer"
                        >
                          إلغاء النشر
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(f)}
                        className="h-8 px-2.5 text-[11px] font-semibold hairline bg-surface text-ink hover:border-accent cursor-pointer"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(f)}
                        className="h-8 px-2 text-rose-600 hover:bg-rose-500/10 hairline cursor-pointer"
                        title="حذف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AUTOMATIC BULK DISCOVERY & RESUMABLE IMPORT */}
      {subTab === 'discover' && (
        <div className="space-y-6">
          {/* One-click quick discovery launchers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { label: 'اكتشاف الشعراء العراقيين', entityType: 'poet' as const, scope: 'iraqi' as const },
              { label: 'اكتشاف الشعراء العرب', entityType: 'poet' as const, scope: 'arab' as const },
              { label: 'اكتشاف الشخصيات العراقية', entityType: 'figure' as const, scope: 'iraqi' as const },
              { label: 'اكتشاف الشخصيات العربية', entityType: 'figure' as const, scope: 'arab' as const },
              { label: 'اكتشاف الشخصيات العالمية', entityType: 'figure' as const, scope: 'global' as const },
              { label: 'اكتشاف الشعراء العالميين', entityType: 'poet' as const, scope: 'global' as const },
            ].map((q) => (
              <button
                key={q.label}
                type="button"
                disabled={jobBusyId === q.label}
                onClick={() => void handleQuickAutoJob(q.entityType, q.scope, q.label)}
                className="ios-tap p-3 bg-surface hairline hover:border-accent text-right space-y-1 cursor-pointer disabled:opacity-60"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink">{q.label}</span>
                  {jobBusyId === q.label ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-accent" />
                  )}
                </div>
                <p className="text-[10px] text-ink-muted">إنشاء دفعة تلقائية قابلة للاستئناف (20 اسماً)</p>
              </button>
            ))}
          </div>

          {/* Custom discovery controls */}
          <div className="p-4 bg-surface hairline space-y-4">
            <h3 className="text-sm font-bold text-ink">أداة الاكتشاف المخصّصة ومعاينة النتائج قبل الاستيراد</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={discEntityType}
                onChange={(e) => setDiscEntityType(e.target.value === 'poet' ? 'poet' : 'figure')}
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                <option value="figure">الشخصيات</option>
                <option value="poet">الشعراء</option>
              </select>
              <select
                value={discScope}
                onChange={(e) => setDiscScope(e.target.value as FigureOriginScope)}
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {FIGURE_ORIGIN_SCOPES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
              <select
                value={discCategory}
                disabled={discEntityType === 'poet'}
                onChange={(e) => setDiscCategory(e.target.value as 'all' | FigureCategoryId)}
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink disabled:opacity-50"
              >
                <option value="all">جميع المجالات</option>
                {FIGURE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <input
                type="number"
                min={5}
                max={40}
                value={discLimit}
                onChange={(e) => setDiscLimit(Math.max(5, Math.min(40, Number(e.target.value) || 20)))}
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
                aria-label="عدد النتائج"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discAutoPortraits}
                  onChange={(e) => setDiscAutoPortraits(e.target.checked)}
                />
                <span>جلب الصور الحقيقية تلقائياً (دون ذكاء اصطناعي)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discAutoPublish}
                  onChange={(e) => setDiscAutoPublish(e.target.checked)}
                />
                <span>نشر تلقائي فقط عند استيفاء شروط الثقة (≥85%) والحقوق المفتوحة</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => setScheduleEnabled(e.target.checked)}
                />
                <span>جدولة تحديث دوري كل</span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={intervalHours}
                  onChange={(e) => setIntervalHours(Number(e.target.value) || 24)}
                  className="w-16 px-2 py-0.5 bg-canvas hairline text-xs"
                />
                <span>ساعة</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRunDiscover()}
                disabled={discLoading}
                className="ios-tap h-9 px-4 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {discLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>اكتشاف الآن</span>
              </button>
              {discCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCreateJobFromDiscovered()}
                  disabled={jobBusyId === 'create'}
                  className="ios-tap h-9 px-4 bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>استيراد جميع النتائج المكتشفة ({discCandidates.length})</span>
                </button>
              )}
            </div>

            {discWarnings.length > 0 && (
              <p className="text-[11px] text-amber-800 dark:text-amber-200">{discWarnings.join(' · ')}</p>
            )}

            {discCandidates.length > 0 && (
              <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
                <p className="text-[11px] text-ink-muted">المصدر: {discSourceUsed}</p>
                <div className="max-h-64 overflow-y-auto divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)]">
                  {discCandidates.map((c) => (
                    <div key={c.sourceRef} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-ink truncate">
                          {c.fullName} {c.englishName ? <span className="text-ink-muted font-mono text-[10px]" dir="ltr">({c.englishName})</span> : null}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate">
                          {[c.primaryRole, c.nationality, c.birthInfo && c.deathInfo ? `${c.birthInfo}–${c.deathInfo}` : ''].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <span className="text-[10px] shrink-0 text-ink-muted">
                        {c.duplicateMatch ? `موجود مسبقاً (${c.duplicateMatch.entityType})` : `ثقة ${c.confidenceScore}%`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Resumable Jobs Monitor */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink">سجل مهام الاستيراد والمزامنة القابلة للاستئناف</h3>
            {jobs.length === 0 ? (
              <p className="text-xs text-ink-muted p-4 bg-surface hairline">لا توجد مهام مسجّلة حتى الآن.</p>
            ) : (
              <div className="space-y-3">
                {jobs.map((j) => {
                  const pct = j.total > 0 ? Math.min(100, Math.round((j.processed / j.total) * 100)) : 0;
                  const remaining = Math.max(0, j.total - j.processed);
                  const busy = jobBusyId === j.id;
                  return (
                    <div key={j.id} className="p-4 bg-surface hairline space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-ink">{j.query || j.job_type}</p>
                          <p className="text-[11px] text-ink-muted tabular-nums">
                            مكتشف: {j.discovered} · مستورد: {j.imported} · محدّث: {j.updated} · مكرر: {j.skipped_duplicates} · صور مجلوبة: {j.images_fetched} · صور فشلت: {j.images_failed} · متبقٍ: {remaining} · فشل: {j.failed}
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {j.status !== 'completed' && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleJobAction(j.id, 'step')}
                                className="h-8 px-3 bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                <span>متابعة (4 عناصر)</span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleJobAction(j.id, 'pause')}
                                className="h-8 px-2.5 hairline bg-surface-subtle text-xs font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Pause className="w-3.5 h-3.5" />
                                <span>إيقاف</span>
                              </button>
                            </>
                          )}
                          {Array.isArray(j.error_items) && j.error_items.length > 0 && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleJobAction(j.id, 'retry_failed')}
                              className="h-8 px-2.5 bg-amber-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>إعادة الفاشلة ({j.error_items.length})</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="h-1.5 w-full bg-surface-subtle overflow-hidden">
                        <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
                      </div>

                      {Array.isArray(j.items_log) && j.items_log.length > 0 && (
                        <div className="max-h-32 overflow-y-auto text-[11px] border-t border-[var(--border-hairline)] pt-2 space-y-1">
                          {j.items_log.slice(0, 12).map((entry, idx) => (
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
        </div>
      )}

      {/* TAB 3: MANUAL SEARCH & DIRECT IMPORT */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <form onSubmit={handleManualSearch} className="p-4 bg-surface hairline flex flex-col sm:flex-row gap-2.5">
            <select
              value={searchEntityType}
              onChange={(e) => setSearchEntityType(e.target.value === 'poet' ? 'poet' : 'figure')}
              className="min-h-[40px] px-3 bg-canvas hairline text-xs text-ink"
            >
              <option value="figure">شخصية</option>
              <option value="poet">شاعر</option>
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم الكامل بالعربية أو الإنجليزية (مثال: علي الوردي، نزار قباني، Albert Einstein)..."
              className="flex-1 min-h-[40px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <button
              type="submit"
              disabled={searchLoading || !searchQuery.trim()}
              className="ios-tap h-10 px-5 bg-accent text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>بحث ومعاينة</span>
            </button>
          </form>

          {searchCandidates.length > 0 && (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
              {searchCandidates.map((c) => {
                const pMeta = PORTRAIT_STATUS_META[c.portraitStatus];
                const rMeta = RIGHTS_STATUS_META[c.rightsStatus];
                const isImporting = importingRef === c.sourceRef;
                return (
                  <div key={c.sourceRef} className="p-4 flex flex-col sm:flex-row items-start gap-4">
                    <div className="shrink-0">
                      {c.portraitCandidate?.thumbUrl || c.portraitCandidate?.url ? (
                        <img
                          src={c.portraitCandidate.thumbUrl || c.portraitCandidate.url}
                          alt={c.fullName}
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 rounded-full object-cover hairline bg-surface-subtle"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-full bg-surface-subtle hairline flex items-center justify-center text-ink-muted">
                          <UserRound className="w-8 h-8" />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-ink">{c.fullName}</h3>
                          {c.englishName && (
                            <p className="text-[11px] font-mono text-ink-muted" dir="ltr">{c.englishName}</p>
                          )}
                          <p className="text-[11px] text-ink-muted mt-0.5">
                            {[getFigureScopeLabel(c.originScope), c.primaryRole, c.nationality, c.sourceLabel].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isImporting || Boolean(c.duplicateMatch?.exact)}
                          onClick={() => void handleImportOne(c)}
                          className="ios-tap h-8 px-3.5 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                        >
                          {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                          <span>{c.duplicateMatch?.exact ? 'مسجّل مسبقاً' : 'استيراد مع الصورة'}</span>
                        </button>
                      </div>

                      <p className="text-xs text-ink-secondary leading-relaxed">{c.shortBio}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[10px]">
                        <span className={`px-2 py-0.5 font-semibold ${pMeta.toneClass}`}>{pMeta.label}</span>
                        <span className={`px-2 py-0.5 border ${rMeta.tone}`}>{rMeta.label}</span>
                        <span className="px-2 py-0.5 bg-surface-subtle hairline text-ink-secondary">
                          ثقة البيانات: {c.confidenceScore}%
                        </span>
                        {c.suggestedPoemsCount ? (
                          <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/25">
                            {c.suggestedPoemsCount} قصيدة تراثية متاحة في ويكي مصدر
                          </span>
                        ) : null}
                      </div>

                      {c.portraitCandidate && (
                        <p className="text-[10px] text-ink-muted">
                          الصورة المقترحة: {c.portraitCandidate.sourceName} — {c.portraitCandidate.license}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MANUAL CREATE / EDIT */}
      {subTab === 'form' && (
        <form onSubmit={handleSaveForm} className="p-5 bg-surface hairline space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الاسم العربي الكامل *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الاسم بالإنجليزية</label>
              <input
                type="text"
                dir="ltr"
                value={formEnglishName}
                onChange={(e) => setFormEnglishName(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink text-left"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الأسماء البديلة (مفصولة بفاصلة)</label>
              <input
                type="text"
                value={formAliases}
                onChange={(e) => setFormAliases(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">النطاق</label>
              <select
                value={formScope}
                onChange={(e) => setFormScope(e.target.value as FigureOriginScope)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {FIGURE_ORIGIN_SCOPES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الصفة أو المجال الأساسي</label>
              <input
                type="text"
                value={formRole}
                onChange={(e) => setFormRole(e.target.value)}
                placeholder="مثال: عالم اجتماع ومؤرخ عراقي"
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الجنسية / البلد</label>
              <input
                type="text"
                value={formNationality}
                onChange={(e) => setFormNationality(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">مكان الميلاد</label>
              <input
                type="text"
                value={formBirthPlace}
                onChange={(e) => setFormBirthPlace(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">تاريخ الميلاد</label>
              <input
                type="text"
                value={formBirthInfo}
                onChange={(e) => setFormBirthInfo(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">تاريخ الوفاة</label>
              <input
                type="text"
                value={formDeathInfo}
                onChange={(e) => setFormDeathInfo(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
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
              <label className="text-xs font-semibold text-ink-muted">حالة الحقوق</label>
              <select
                value={formRights}
                onChange={(e) => setFormRights(e.target.value as RightsStatus)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                {Object.entries(RIGHTS_STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>{m.label}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">رابط المصدر</label>
              <input
                type="url"
                dir="ltr"
                value={formSourceUrl}
                onChange={(e) => setFormSourceUrl(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink text-left"
              />
            </div>
          </div>

          {/* Multi-categories */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink-muted">المجالات (يمكن اختيار أكثر من مجال)</p>
            <div className="flex flex-wrap gap-1.5">
              {FIGURE_CATEGORIES.map((c) => {
                const active = formCategories.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleFormCategory(c.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold hairline cursor-pointer ${
                      active ? 'bg-accent text-white border-accent' : 'bg-canvas text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smart Real-Image Portrait Finder */}
          <PortraitAutoFinder
            name={formName}
            englishName={formEnglishName}
            role={formRole}
            country={formNationality}
            subjectType="figure"
            subjectId={editingId || undefined}
            currentAvatarUrl={formAvatarUrl}
            currentPortraitStatus={formPortraitStatus}
            onSelectPortrait={(res) => {
              setFormAvatarUrl(res.avatarUrl);
              setFormPortraitStatus(res.portraitStatus);
              setFormPortraitSourceName(res.sourceName);
              setFormPortraitSourceUrl(res.sourceUrl);
              setFormPortraitLicense(res.license);
              setFormPortraitLibraryId(res.libraryId);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">نبذة مختصرة</label>
              <textarea
                rows={3}
                value={formShortBio}
                onChange={(e) => setFormShortBio(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">السيرة الذاتية الكاملة</label>
              <textarea
                rows={3}
                value={formBiography}
                onChange={(e) => setFormBiography(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">النشأة والتعليم</label>
              <textarea
                rows={2}
                value={formEarlyLife}
                onChange={(e) => setFormEarlyLife(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">المسيرة المهنية</label>
              <textarea
                rows={2}
                value={formCareer}
                onChange={(e) => setFormCareer(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الأعمال والمؤلفات (سطر لكل عمل)</label>
              <textarea
                rows={3}
                value={formWorks}
                onChange={(e) => setFormWorks(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الإنجازات (سطر لكل إنجاز)</label>
              <textarea
                rows={3}
                value={formAchievements}
                onChange={(e) => setFormAchievements(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">المحطات البارزة (سطر لكل محطة)</label>
              <textarea
                rows={2}
                value={formMilestones}
                onChange={(e) => setFormMilestones(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">الجوائز والتكريمات (سطر لكل جائزة)</label>
              <textarea
                rows={2}
                value={formAwards}
                onChange={(e) => setFormAwards(e.target.value)}
                className="w-full p-2.5 bg-canvas hairline text-xs text-ink"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="ios-tap h-10 px-6 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              <span>{editingId ? 'حفظ التعديلات' : 'إضافة الشخصية'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setSubTab('list');
              }}
              className="h-10 px-4 hairline bg-surface-subtle text-xs font-semibold text-ink cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </form>
      )}

      {/* TAB 5: OLD PROFILES PORTRAIT SCAN & REPAIR */}
      {subTab === 'portraits' && (
        <div className="p-5 bg-surface hairline space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">فحص وإصلاح صور الملفات القديمة (الشعراء والشخصيات)</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              يفحص هذا المسار جميع الملفات المسجّلة: يتجاوز الصور السليمة تلقائياً، ويرصد الصور المفقودة أو المعطّلة، ويبحث عن بديل حقيقي مرخّص من الأرشيفات المفتوحة ضمن مهمة قابلة للإيقاف والاستئناف (لا يستخدم صور الذكاء الاصطناعي مطلقاً).
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={jobBusyId === 'portrait_backfill'}
              onClick={() => void handleStartPortraitBackfill('both')}
              className="ios-tap h-10 px-4 bg-accent text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {jobBusyId === 'portrait_backfill' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>فحص وإصلاح الشعراء والشخصيات معاً</span>
            </button>
            <button
              type="button"
              disabled={jobBusyId === 'portrait_backfill'}
              onClick={() => void handleStartPortraitBackfill('poet')}
              className="ios-tap h-10 px-4 hairline bg-surface-subtle text-xs font-semibold text-ink hover:border-accent cursor-pointer"
            >
              الشعراء فقط
            </button>
            <button
              type="button"
              disabled={jobBusyId === 'portrait_backfill'}
              onClick={() => void handleStartPortraitBackfill('figure')}
              className="ios-tap h-10 px-4 hairline bg-surface-subtle text-xs font-semibold text-ink hover:border-accent cursor-pointer"
            >
              الشخصيات فقط
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
