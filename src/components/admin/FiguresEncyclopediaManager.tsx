import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '../../contexts/ToastContext';
import {
  FIGURE_NON_POET_CATEGORIES,
  FIGURE_ORIGIN_SCOPES,
  PORTRAIT_STATUS_META,
  getFigureCategoryLabel,
  getFigureScopeLabel,
  type FigureCategoryId,
  type FigureOriginScope,
  type FigureRecord,
  type PortraitStatus,
} from '../../lib/figuresConfig';
import type { FiguresOnlyStats, SourceConnectorHealth } from '../../lib/encyclopediaConfig';
import { RIGHTS_STATUS_META, type PoetStatus, type RightsStatus } from '../../lib/poetsConfig';
import {
  createDomainJob,
  createStaffFigure,
  deleteStaffFigure,
  discoverFiguresOnlyApi,
  enrichFigureApi,
  fetchFiguresOnlyStats,
  fetchStaffFigures,
  importFigureOneApi,
  reviewFigureApi,
  searchFiguresOnlyApi,
  updateStaffFigure,
  type EnrichModeClient,
  type EncyclopediaSchemaInfo,
  type SaveFigurePayload,
  type SeparatedFigureCandidate,
} from '../../services/encyclopediaService';
import { getMainCategoryLabel } from '../../lib/figuresTaxonomy';
import { computeFigureCompleteness } from '../../lib/profileCompleteness';
import { evaluateFigureEligibility } from '../../lib/publishEligibility';
import { BulkActionBar } from './BulkActionBar';
import { BulkDeleteConfirmModal } from './BulkDeleteConfirmModal';
import { BulkPublishModal } from './BulkPublishModal';
import { DomainJobsPanel } from './DomainJobsPanel';
import { EntityImagePicker } from './EntityImagePicker';
import { JsonBulkImportModal } from './JsonBulkImportModal';
import { PortraitAutoFinder } from './PortraitAutoFinder';
import { WorksManagerPanel } from './WorksManagerPanel';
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

type SubTab = 'list' | 'discover' | 'search' | 'works' | 'jobs' | 'portraits' | 'form';

export function FiguresEncyclopediaManager() {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<SubTab>('list');
  const [loading, setLoading] = useState(true);
  const [figures, setFigures] = useState<FigureRecord[]>([]);
  const [stats, setStats] = useState<FiguresOnlyStats | null>(null);
  const [schema, setSchema] = useState<EncyclopediaSchemaInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters on list tab
  const [filterQ, setFilterQ] = useState('');
  const [filterScope, setFilterScope] = useState<'all' | FigureOriginScope>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | PoetStatus>('all');
  const [filterCategory, setFilterCategory] = useState<'all' | FigureCategoryId>('all');
  const [filterQuality, setFilterQuality] = useState<'all' | 'complete' | 'incomplete' | 'needs_review'>('all');
  const [enrichBusyKey, setEnrichBusyKey] = useState<string | null>(null);
  const [selectedFigureIds, setSelectedFigureIds] = useState<Set<string>>(new Set());
  const [bulkPublishOpen, setBulkPublishOpen] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [jsonImportOpen, setJsonImportOpen] = useState(false);

  // Auto-discover tab (Figures ONLY — poets hard-excluded)
  const [discScope, setDiscScope] = useState<FigureOriginScope>('iraqi');
  const [discCategory, setDiscCategory] = useState<'all' | FigureCategoryId>('all');
  const [discQuery, setDiscQuery] = useState('');
  const [discLimit, setDiscLimit] = useState(20);
  const [discAutoPortraits, setDiscAutoPortraits] = useState(true);
  const [discAutoPublish, setDiscAutoPublish] = useState(false);
  const [discLoading, setDiscLoading] = useState(false);
  const [discCandidates, setDiscCandidates] = useState<SeparatedFigureCandidate[]>([]);
  const [discConnectors, setDiscConnectors] = useState<SourceConnectorHealth[]>([]);
  const [discSkippedPublished, setDiscSkippedPublished] = useState(0);
  const [discSkippedPoets, setDiscSkippedPoets] = useState(0);
  const [discSkippedDuplicates, setDiscSkippedDuplicates] = useState(0);
  const [discJobBusy, setDiscJobBusy] = useState(false);

  // Manual search tab (Figures ONLY)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<FigureOriginScope>('iraqi');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchCandidates, setSearchCandidates] = useState<SeparatedFigureCandidate[]>([]);
  const [searchConnectors, setSearchConnectors] = useState<SourceConnectorHealth[]>([]);
  const [searchSkippedPublished, setSearchSkippedPublished] = useState(0);
  const [searchSkippedPoets, setSearchSkippedPoets] = useState(0);
  const [importingRef, setImportingRef] = useState<string | null>(null);

  // Create / Edit form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEnglishName, setFormEnglishName] = useState('');
  const [formAliases, setFormAliases] = useState('');
  const [formScope, setFormScope] = useState<FigureOriginScope>('iraqi');
  const [formCategories, setFormCategories] = useState<FigureCategoryId[]>(['philosophy']);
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
  const [formAvatarAlt, setFormAvatarAlt] = useState('');
  const [listPage, setListPage] = useState(1);
  const FIGURES_PAGE_SIZE = 30;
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
      const [statsRes, figsRes] = await Promise.all([
        fetchFiguresOnlyStats(),
        fetchStaffFigures(),
      ]);
      if (statsRes.ok && statsRes.stats) setStats(statsRes.stats);
      if (figsRes.schema) setSchema(figsRes.schema);
      if (figsRes.ok) {
        setFigures(figsRes.figures);
      } else if (figsRes.error) {
        setLoadError(figsRes.error);
      }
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
      if (filterCategory !== 'all' && !(f.categories || []).includes(filterCategory)) return false;
      if (filterQuality !== 'all') {
        const score = typeof f.completeness_score === 'number' && f.completeness_score > 0
          ? f.completeness_score
          : computeFigureCompleteness(f as unknown as Record<string, unknown>, (f.works || []).length).score;
        if (filterQuality === 'complete' && score < 75) return false;
        if (filterQuality === 'incomplete' && score >= 75) return false;
        if (filterQuality === 'needs_review' && f.classification_status !== 'needs_review' && f.classification_status !== 'misc_fallback' && f.primary_category !== 'misc') return false;
      }
      if (!q) return true;
      return (
        f.full_name.toLowerCase().includes(q) ||
        (f.english_name || '').toLowerCase().includes(q) ||
        (f.primary_role || '').toLowerCase().includes(q) ||
        (f.nationality || '').toLowerCase().includes(q)
      );
    });
  }, [figures, filterQ, filterScope, filterStatus, filterCategory, filterQuality]);

  const ownerOptions = useMemo(
    () =>
      figures.map((f) => ({
        id: f.id,
        full_name: f.full_name,
        english_name: f.english_name,
      })),
    [figures]
  );

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormEnglishName('');
    setFormAliases('');
    setFormScope('iraqi');
    setFormCategories(['philosophy']);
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
    setFormAvatarAlt('');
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
    const cleanedCats = (f.categories || []).filter((c) => c !== 'poetry');
    setFormCategories(cleanedCats.length ? cleanedCats : ['other']);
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
    setFormAvatarAlt(`صورة ${f.full_name}`);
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
    const nonPoetCats = formCategories.filter((c) => c !== 'poetry');
    setSaving(true);
    try {
      const payload: SaveFigurePayload = {
        full_name: formName.trim(),
        english_name: formEnglishName.trim(),
        aliases: formAliases
          .split(/[،,]/)
          .map((s) => s.trim())
          .filter(Boolean),
        origin_scope: formScope,
        categories: nonPoetCats.length ? nonPoetCats : ['other'],
        primary_role: formRole.trim(),
        nationality: formNationality.trim(),
        birth_place: formBirthPlace.trim(),
        birth_info: formBirthInfo.trim(),
        death_info: formDeathInfo.trim(),
        short_bio: formShortBio.trim(),
        biography: formBiography.trim(),
        early_life: formEarlyLife.trim(),
        career: formCareer.trim(),
        milestones: formMilestones
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        achievements: formAchievements
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        awards: formAwards
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        works: formWorks
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((title) => ({ title })),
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

      toast(editingId ? 'تم تحديث ملف الشخصية بنجاح.' : 'تمت إضافة الشخصية إلى الموسوعة بنجاح.', 'success');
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

  const handleEnrichFigure = async (f: FigureRecord, mode: EnrichModeClient) => {
    setEnrichBusyKey(`${f.id}:${mode}`);
    try {
      const res = await enrichFigureApi(f.id, mode, mode === 'full' || mode === 'missing_only' || mode === 'works');
      if (!res.ok) {
        toast(res.error || 'تعذّر استكمال بيانات الشخصية.', 'error');
        return;
      }
      const modeLabel = mode === 'works' ? 'الأعمال' : mode === 'classification' ? 'التصنيف' : 'البيانات الناقصة';
      toast(
        `تم تحديث ${modeLabel} لـ «${f.full_name}»${res.worksSaved ? ` (+${res.worksSaved} عمل جديد)` : ''}${res.completeness ? ` — الاكتمال: ${res.completeness.score}%` : ''}.`,
        'success'
      );
      await loadAll();
    } finally {
      setEnrichBusyKey(null);
    }
  };

  const handleApproveReview = async (f: FigureRecord) => {
    setEnrichBusyKey(`${f.id}:review`);
    try {
      const res = await reviewFigureApi(f.id, {
        classification_status: 'verified',
        identity_reviewed: true,
      });
      if (!res.ok) {
        toast(res.error || 'تعذّر اعتماد المراجعة.', 'error');
        return;
      }
      toast(`تم اعتماد الهوية والتصنيف لـ «${f.full_name}».`, 'success');
      await loadAll();
    } finally {
      setEnrichBusyKey(null);
    }
  };

  const handleRunDiscover = async () => {
    setDiscLoading(true);
    setDiscCandidates([]);
    setDiscConnectors([]);
    setDiscSkippedPublished(0);
    setDiscSkippedPoets(0);
    setDiscSkippedDuplicates(0);
    try {
      const res = await discoverFiguresOnlyApi({
        originScope: discScope,
        category: discCategory,
        query: discQuery.trim() || undefined,
        limit: discLimit,
      });
      setDiscCandidates(res.candidates);
      setDiscConnectors(res.connectors);
      setDiscSkippedPublished(res.skippedPublished);
      setDiscSkippedPoets(res.skippedPoets);
      setDiscSkippedDuplicates(res.skippedDuplicates);
      if (!res.ok || res.candidates.length === 0) {
        toast(res.error || 'لم يُعثر على شخصيات جديدة غير منشورة.', 'info');
      } else {
        toast(
          `تم اكتشاف ${res.candidates.length} شخصية (تُخطّي ${res.skippedPoets} شاعراً و${res.skippedPublished} منشوراً).`,
          'success'
        );
      }
    } finally {
      setDiscLoading(false);
    }
  };

  const handleCreateJobFromDiscovered = async () => {
    if (discCandidates.length === 0) return;
    setDiscJobBusy(true);
    try {
      const res = await createDomainJob('figures', {
        jobType: 'discover_import',
        originScope: discScope,
        categoryFilter: discCategory,
        query: `اكتشاف شخصيات — ${getFigureScopeLabel(discScope)} (${discCandidates.length})`,
        autoFetchPortraits: discAutoPortraits,
        autoPublishVerified: discAutoPublish,
        batchSize: 4,
        items: discCandidates as unknown as Array<Record<string, unknown>>,
      });
      if (!res.ok || !res.job) {
        toast(res.error || 'تعذّر إنشاء مهمة الاستيراد.', 'error');
        return;
      }
      toast('تم إنشاء مهمة استيراد الشخصيات القابلة للاستئناف.', 'success');
      setSubTab('jobs');
    } finally {
      setDiscJobBusy(false);
    }
  };

  const handleManualSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchCandidates([]);
    setSearchConnectors([]);
    setSearchSkippedPublished(0);
    setSearchSkippedPoets(0);
    try {
      const res = await searchFiguresOnlyApi({
        query: searchQuery.trim(),
        originScope: searchScope,
        limit: 8,
      });
      setSearchCandidates(res.candidates);
      setSearchConnectors(res.connectors);
      setSearchSkippedPublished(res.skippedPublished);
      setSearchSkippedPoets(res.skippedPoets);
      if (res.candidates.length === 0) {
        toast(res.error || 'لم يُعثر على شخصيات غير شاعرية مطابقة للبحث.', 'info');
      }
    } finally {
      setSearchLoading(false);
    }
  };

  const handleImportOne = async (c: SeparatedFigureCandidate) => {
    setImportingRef(c.sourceRef);
    try {
      const res = await importFigureOneApi({
        candidate: c,
        fetchPortrait: true,
        publishIfVerified: false,
      });
      if (!res.ok) {
        toast(res.error || 'تعذّر استيراد الشخصية.', 'error');
        return;
      }
      toast(`تم استيراد «${c.fullName}» كمسودة داخل موسوعة الشخصيات.`, 'success');
      setDiscCandidates((prev) => prev.filter((x) => x.sourceRef !== c.sourceRef));
      setSearchCandidates((prev) => prev.filter((x) => x.sourceRef !== c.sourceRef));
      await loadAll();
    } finally {
      setImportingRef(null);
    }
  };

  const toggleFormCategory = (catId: FigureCategoryId) => {
    if (catId === 'poetry') return;
    setFormCategories((prev) =>
      prev.includes(catId) ? prev.filter((c) => c !== catId) : [...prev, catId]
    );
  };

  return (
    <div className="space-y-5" dir="rtl">
      {/* Header */}
      <AdminPageHeader
        title="موسوعة الشخصيات المستقلة"
        description="إدارة المفكرين والفلاسفة والعلماء والمؤرخين والفنانين والسياسيين فقط (مع استبعاد الشعراء بالكامل)، وإدارة أعمالهم ومهامهم وصورهم بشكل مستقل تماماً."
        icon={<UserRound className="w-5 h-5" />}
        actions={
          <>
            <AdminButton
              variant="secondary"
              size="sm"
              icon={<Upload className="w-3.5 h-3.5" />}
              onClick={() => setJsonImportOpen(true)}
            >
              استيراد من JSON
            </AdminButton>
            <AdminButton
              variant="secondary"
              size="sm"
              loading={loading}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={() => void loadAll()}
            >
              تحديث
            </AdminButton>
            <Link
              to="/figures"
              className="ios-tap h-8 px-3 rounded-xl admin-glass-subtle-btn text-xs font-semibold text-accent inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>عرض الموسوعة</span>
            </Link>
          </>
        }
      />

      {/* Schema Warning Banner */}
      {schema && !schema.ready && (
        <AdminNotice
          tone="warning"
          title={schema.messageAr}
          description={
            <>
              يمكن تجربة الاكتشاف والبحث الحي مباشرة؛ وللحفظ الدائم والأعمال المستقلة يرجى تطبيق ترحيلات قاعدة البيانات{' '}
              <code dir="ltr">014</code> ثم <code dir="ltr">015</code> في Supabase SQL Editor.
            </>
          }
        />
      )}

      {/* Figures-ONLY Stats Panel */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <AdminStatCard label="إجمالي الشخصيات" value={stats.totalFigures} />
          <AdminStatCard label="عراقية / عربية" value={`${stats.iraqiFigures} / ${stats.arabFigures}`} />
          <AdminStatCard label="شخصيات عالمية" value={stats.globalFigures} />
          <AdminStatCard label="منشورة" value={stats.publishedFigures} tone="success" />
          <AdminStatCard label="مسودات ومراجعة" value={stats.draftFigures + stats.reviewFigures} tone="warning" />
          <AdminStatCard label="أعمال ومؤلفات" value={stats.figureWorksTotal} tone="accent" />
        </div>
      )}

      {/* Sub-tabs */}
      <AdminSegmentedControl
        ariaLabel="أقسام موسوعة الشخصيات"
        value={subTab}
        onChange={(next) => {
          if (next === 'form' && subTab !== 'form') resetForm();
          setSubTab(next);
        }}
        options={[
          { id: 'list', label: 'إدارة الشخصيات', count: figures.length },
          { id: 'discover', label: 'اكتشاف الشخصيات' },
          { id: 'search', label: 'بحث يدوي' },
          { id: 'works', label: 'الأعمال والمؤلفات' },
          { id: 'jobs', label: 'سجل المهام' },
          { id: 'portraits', label: 'فحص الصور' },
          { id: 'form', label: editingId ? 'تعديل شخصية' : 'إضافة شخصية' },
        ]}
      />

      {/* TAB 1: LIST */}
      {subTab === 'list' && (
        <div className="space-y-4">
          <AdminSurface padding="sm" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <label className="relative lg:col-span-2 block">
              <Search className="w-4 h-4 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={filterQ}
                onChange={(e) => setFilterQ(e.target.value)}
                placeholder="بحث بالاسم أو المجال أو الجنسية..."
                className="admin-input w-full min-h-[38px] pr-9 pl-3 text-xs"
              />
            </label>
            <select
              value={filterScope}
              onChange={(e) => setFilterScope(e.target.value as 'all' | FigureOriginScope)}
              className="admin-select min-h-[38px] px-2.5 text-xs"
            >
              <option value="all">كل النطاقات</option>
              {FIGURE_ORIGIN_SCOPES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value as 'all' | FigureCategoryId)}
              className="admin-select min-h-[38px] px-2.5 text-xs"
            >
              <option value="all">كل المجالات</option>
              {FIGURE_NON_POET_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as 'all' | PoetStatus)}
              className="admin-select min-h-[38px] px-2.5 text-xs"
            >
              <option value="all">كل الحالات</option>
              <option value="draft">مسودة</option>
              <option value="in_review">قيد المراجعة</option>
              <option value="published">منشور</option>
              <option value="archived">مؤرشف</option>
            </select>
            <select
              value={filterQuality}
              onChange={(e) => setFilterQuality(e.target.value as 'all' | 'complete' | 'incomplete' | 'needs_review')}
              className="admin-select min-h-[38px] px-2.5 text-xs"
            >
              <option value="all">كل مستويات الاكتمال</option>
              <option value="complete">مكتملة (75%+)</option>
              <option value="incomplete">ناقصة</option>
              <option value="needs_review">تحتاج مراجعة</option>
            </select>
          </AdminSurface>

          {!loading && !loadError && filteredFigures.length > 0 && (
            <BulkActionBar
              selectedCount={selectedFigureIds.size}
              visibleCount={filteredFigures.length}
              draftsCount={filteredFigures.filter((f) => f.status === 'draft').length}
              onSelectAll={() => setSelectedFigureIds(new Set(filteredFigures.map((f) => f.id)))}
              onSelectDrafts={() =>
                setSelectedFigureIds(new Set(filteredFigures.filter((f) => f.status === 'draft').map((f) => f.id)))
              }
              onClearSelection={() => setSelectedFigureIds(new Set())}
              onBulkPublish={() => setBulkPublishOpen(true)}
              onBulkDelete={() => setBulkDeleteOpen(true)}
            />
          )}

          {loading ? (
            <AdminSurface padding="lg" className="flex items-center justify-center gap-2 text-xs text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-accent" />
              <span>جارٍ تحميل السجل...</span>
            </AdminSurface>
          ) : loadError ? (
            <AdminNotice tone="error" description={loadError} />
          ) : filteredFigures.length === 0 ? (
            <AdminSurface padding="lg" className="text-center space-y-2">
              <UserRound className="w-7 h-7 mx-auto text-ink-muted opacity-50" />
              <p className="text-sm font-bold text-ink">لا توجد شخصيات مسجّلة مطابقة للبحث</p>
              <p className="text-xs text-ink-muted">استخدم «اكتشاف الشخصيات» أو «بحث يدوي» أو «إضافة شخصية».</p>
            </AdminSurface>
          ) : (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {filteredFigures
                .slice((listPage - 1) * FIGURES_PAGE_SIZE, listPage * FIGURES_PAGE_SIZE)
                .map((f) => {
                const isSelected = selectedFigureIds.has(f.id);
                const pMeta = PORTRAIT_STATUS_META[f.portrait_status || (f.avatar_url ? 'existing' : 'not_found')];
                const nonPoetLabels = (f.categories || [])
                  .filter((c) => c !== 'poetry')
                  .map(getFigureCategoryLabel)
                  .slice(0, 2)
                  .join('، ');
                const comp = computeFigureCompleteness(f as unknown as Record<string, unknown>, (f.works || []).length);
                const score = typeof f.completeness_score === 'number' && f.completeness_score > 0 ? f.completeness_score : comp.score;
                const missing = Array.isArray(f.missing_fields) && f.missing_fields.length > 0 ? f.missing_fields : comp.missingFields;
                const statusLabel =
                  f.status === 'published'
                    ? 'منشور'
                    : f.status === 'in_review'
                    ? 'قيد المراجعة'
                    : f.status === 'archived'
                    ? 'مؤرشف'
                    : 'مسودة';
                return (
                  <div
                    key={f.id}
                    className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                      isSelected ? 'bg-[var(--brand-accent-soft)]/45' : 'hover:bg-[var(--admin-glass-hover)]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() =>
                          setSelectedFigureIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(f.id)) next.delete(f.id);
                            else next.add(f.id);
                            return next;
                          })
                        }
                        className="mt-2.5 w-4 h-4 accent-[var(--brand-accent)] shrink-0 cursor-pointer"
                        aria-label={`تحديد الشخصية ${f.full_name}`}
                      />
                      <AdminAvatar src={f.avatar_url} name={f.full_name} size="lg" shape="circle" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <h3 className="text-sm sm:text-[15px] font-bold text-ink truncate">{f.full_name}</h3>
                          <AdminStatusLabel label={statusLabel} tone={articleStatusTone(f.status)} />
                          <span className="text-[11px] font-medium text-ink-muted">
                            {getFigureScopeLabel(f.origin_scope)}
                          </span>
                          <span className="text-[11px] font-medium text-ink-muted">
                            · {pMeta.label}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted truncate">
                          {[
                            f.primary_category ? getMainCategoryLabel(f.primary_category) : nonPoetLabels,
                            f.primary_role,
                            f.nationality,
                            f.birth_info || f.death_info ? `${f.birth_info || '؟'} – ${f.death_info || '؟'}` : '',
                            Array.isArray(f.works) && f.works.length > 0 ? `${f.works.length} عمل` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <AdminCompletenessBar score={score} missingFields={missing} compact />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <AdminButton
                        variant="soft"
                        size="xs"
                        loading={enrichBusyKey === `${f.id}:missing_only`}
                        disabled={Boolean(enrichBusyKey)}
                        onClick={() => void handleEnrichFigure(f, 'missing_only')}
                        title="استكمال المعلومات والأعمال الناقصة دون حذف الموجود"
                      >
                        استكمال النواقص
                      </AdminButton>
                      <AdminButton
                        variant="secondary"
                        size="xs"
                        loading={enrichBusyKey === `${f.id}:works`}
                        disabled={Boolean(enrichBusyKey)}
                        onClick={() => void handleEnrichFigure(f, 'works')}
                      >
                        الأعمال
                      </AdminButton>
                      {(f.classification_status === 'needs_review' || f.classification_status === 'misc_fallback' || f.primary_category === 'misc') && (
                        <AdminButton
                          variant="warning"
                          size="xs"
                          loading={enrichBusyKey === `${f.id}:review`}
                          disabled={Boolean(enrichBusyKey)}
                          onClick={() => void handleApproveReview(f)}
                        >
                          اعتماد التصنيف
                        </AdminButton>
                      )}
                      {f.status !== 'published' ? (
                        <AdminButton
                          variant="success"
                          size="xs"
                          onClick={() => void handleToggleStatus(f, 'published')}
                        >
                          نشر
                        </AdminButton>
                      ) : (
                        <AdminButton
                          variant="warning"
                          size="xs"
                          onClick={() => void handleToggleStatus(f, 'draft')}
                        >
                          إلغاء النشر
                        </AdminButton>
                      )}
                      <AdminButton
                        variant="secondary"
                        size="xs"
                        onClick={() => openEdit(f)}
                      >
                        تعديل
                      </AdminButton>
                      <AdminIconButton
                        label={`حذف ${f.full_name}`}
                        variant="danger"
                        size="sm"
                        onClick={() => void handleDelete(f)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </AdminIconButton>
                    </div>
                  </div>
                );
              })}
            </AdminSurface>
          )}
          {!loading && !loadError && filteredFigures.length > FIGURES_PAGE_SIZE && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-ink-muted">
              <span>
                عرض {(listPage - 1) * FIGURES_PAGE_SIZE + 1}–{Math.min(listPage * FIGURES_PAGE_SIZE, filteredFigures.length)} من {filteredFigures.length} شخصية
              </span>
              <div className="flex items-center gap-2">
                <AdminButton
                  variant="secondary"
                  size="xs"
                  disabled={listPage <= 1}
                  onClick={() => setListPage((p) => Math.max(1, p - 1))}
                >
                  السابق
                </AdminButton>
                <span className="tabular-nums font-semibold text-ink">
                  {listPage} / {Math.ceil(filteredFigures.length / FIGURES_PAGE_SIZE)}
                </span>
                <AdminButton
                  variant="secondary"
                  size="xs"
                  disabled={listPage >= Math.ceil(filteredFigures.length / FIGURES_PAGE_SIZE)}
                  onClick={() => setListPage((p) => Math.min(Math.ceil(filteredFigures.length / FIGURES_PAGE_SIZE), p + 1))}
                >
                  التالي
                </AdminButton>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FIGURES-ONLY DISCOVERY */}
      {subTab === 'discover' && (
        <div className="space-y-5">
          <AdminSurface padding="md" className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-accent" />
                <span>محرك اكتشاف الشخصيات فقط (يستبعد الشعراء والمنشورين تلقائياً)</span>
              </h3>
              <p className="text-xs text-ink-muted">
                يعرض الشخصيات العراقية أو العربية أو العالمية من مجالات الفكر والعلم والفلسفة والتاريخ والفن والسياسة والصحافة، ويستبعد كل من صفته الأساسية «شاعر» أو نُشر مسبقاً.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                onChange={(e) => setDiscCategory(e.target.value as 'all' | FigureCategoryId)}
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              >
                <option value="all">جميع المجالات (دون الشعر)</option>
                {FIGURE_NON_POET_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <input
                type="text"
                value={discQuery}
                onChange={(e) => setDiscQuery(e.target.value)}
                placeholder="تصفية بالاسم أو المجال (اختياري)..."
                className="min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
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
                <span>جلب الصور الحقيقية تلقائياً عند الاستيراد</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={discAutoPublish}
                  onChange={(e) => setDiscAutoPublish(e.target.checked)}
                />
                <span>نشر تلقائي للملفات الموثوقة فقط</span>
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
                <span>اكتشاف شخصيات جديدة</span>
              </button>
              {discCandidates.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCreateJobFromDiscovered()}
                  disabled={discJobBusy}
                  className="ios-tap h-9 px-4 bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {discJobBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  <span>إنشاء مهمة استيراد قابلة للاستئناف ({discCandidates.length})</span>
                </button>
              )}
            </div>

            {(discSkippedPublished > 0 || discSkippedPoets > 0 || discSkippedDuplicates > 0) && (
              <p className="text-[11px] text-ink-muted tabular-nums">
                التصفية التلقائية: استُبعد {discSkippedPoets} شاعراً · تخطّي {discSkippedPublished} منشوراً مسبقاً · تخطّي {discSkippedDuplicates} مكرراً.
              </p>
            )}

            {discConnectors.length > 0 && (
              <div className="flex flex-wrap gap-1.5 text-[10px]">
                {discConnectors.map((c) => (
                  <span
                    key={c.id}
                    className={`px-2 py-0.5 border ${
                      c.status === 'available'
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                        : 'border-stone-400/30 bg-surface-subtle text-ink-muted'
                    }`}
                  >
                    {c.name}: {c.status === 'available' ? `${c.count ?? 0}` : c.status}
                  </span>
                ))}
              </div>
            )}
          </AdminSurface>

          {discCandidates.length > 0 && (
            <AdminSurface padding="none" className="divide-y admin-glass-divider overflow-hidden">
              {discCandidates.map((c) => {
                const isImporting = importingRef === c.sourceRef;
                return (
                  <div key={c.sourceRef} className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--admin-glass-hover)] transition-colors">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-sm font-bold text-ink">
                        {c.fullName}{' '}
                        {c.englishName ? (
                          <span className="text-ink-muted font-mono text-[11px]" dir="ltr">({c.englishName})</span>
                        ) : null}
                      </p>
                      <p className="text-[11px] text-ink-muted">
                        {[
                          getFigureScopeLabel(c.originScope),
                          c.primaryRole,
                          c.nationality,
                          c.birthInfo || c.deathInfo ? `${c.birthInfo || '؟'}–${c.deathInfo || '؟'}` : '',
                          `المصدر الداخلي: ${c.sourceName}`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {c.shortBio && <p className="text-xs text-ink-secondary line-clamp-2">{c.shortBio}</p>}
                    </div>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => void handleImportOne(c)}
                      className="h-8 px-3 bg-accent text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>استيراد كمسودة</span>
                    </button>
                  </div>
                );
              })}
            </AdminSurface>
          )}
        </div>
      )}

      {/* TAB 3: MANUAL SEARCH (FIGURES ONLY) */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <form onSubmit={handleManualSearch} className="p-4 bg-surface hairline flex flex-col sm:flex-row gap-2.5">
            <select
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as FigureOriginScope)}
              className="min-h-[40px] px-3 bg-canvas hairline text-xs text-ink"
            >
              {FIGURE_ORIGIN_SCOPES.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث عن شخصية غير شاعرية (مثال: علي الوردي، ابن خلدون، Albert Einstein)..."
              className="flex-1 min-h-[40px] px-3 bg-canvas hairline text-xs text-ink"
            />
            <button
              type="submit"
              disabled={searchLoading || !searchQuery.trim()}
              className="ios-tap h-10 px-5 bg-accent text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>بحث</span>
            </button>
          </form>

          {(searchSkippedPublished > 0 || searchSkippedPoets > 0) && (
            <p className="text-[11px] text-ink-muted tabular-nums">
              استُبعد {searchSkippedPoets} شاعراً · تخطّي {searchSkippedPublished} منشوراً مسبقاً.
            </p>
          )}

          {searchConnectors.length > 0 && (
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {searchConnectors.map((c) => (
                <span key={c.id} className="px-2 py-0.5 border border-[var(--border-hairline)] bg-surface-subtle text-ink-muted">
                  {c.name}: {c.status === 'available' ? `${c.count ?? 0}` : c.status}
                </span>
              ))}
            </div>
          )}

          {searchCandidates.length > 0 && (
            <div className="divide-y divide-[var(--border-hairline)] border border-[var(--border-hairline)] bg-surface">
              {searchCandidates.map((c) => {
                const rMeta = RIGHTS_STATUS_META[c.rightsStatus];
                const isImporting = importingRef === c.sourceRef;
                return (
                  <div key={c.sourceRef} className="p-4 flex flex-col sm:flex-row items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <h3 className="text-base font-bold text-ink">
                        {c.fullName}{' '}
                        {c.englishName ? (
                          <span className="text-[11px] font-mono text-ink-muted" dir="ltr">({c.englishName})</span>
                        ) : null}
                      </h3>
                      <p className="text-[11px] text-ink-muted">
                        {[getFigureScopeLabel(c.originScope), c.primaryRole, c.nationality, `المصدر الداخلي: ${c.sourceName}`]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="text-xs text-ink-secondary leading-relaxed">{c.shortBio}</p>
                      <div className="flex flex-wrap gap-2 text-[10px]">
                        <span className={`px-2 py-0.5 border ${rMeta.tone}`}>{rMeta.label}</span>
                        <span className="px-2 py-0.5 bg-surface-subtle hairline text-ink-secondary">
                          ثقة البيانات: {c.confidenceScore}%
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => void handleImportOne(c)}
                      className="ios-tap h-9 px-4 bg-accent text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
                    >
                      {isImporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>استيراد كمسودة</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FIGURE WORKS */}
      {subTab === 'works' && (
        <WorksManagerPanel ownerType="figure" owners={ownerOptions} />
      )}

      {/* TAB 5: FIGURE JOBS */}
      {subTab === 'jobs' && (
        <DomainJobsPanel domain="figures" mode="jobs" />
      )}

      {/* TAB 6: FIGURE PORTRAITS SCAN & REPAIR */}
      {subTab === 'portraits' && (
        <DomainJobsPanel domain="figures" mode="portraits" />
      )}

      {/* TAB 7: MANUAL CREATE / EDIT */}
      {subTab === 'form' && (
        <form onSubmit={handleSaveForm} className="admin-glass-panel p-5 space-y-5">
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
              <label className="text-xs font-semibold text-ink-muted">حالة الحقوق (داخلية للإدارة)</label>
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
              <label className="text-xs font-semibold text-ink-muted">رابط المصدر (داخلي — لا يظهر للزوار)</label>
              <input
                type="url"
                dir="ltr"
                value={formSourceUrl}
                onChange={(e) => setFormSourceUrl(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink text-left"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-ink-muted">اسم المصدر (داخلي — لا يظهر للزوار)</label>
              <input
                type="text"
                value={formSourceName}
                onChange={(e) => setFormSourceName(e.target.value)}
                className="w-full min-h-[38px] px-3 bg-canvas hairline text-xs text-ink"
              />
            </div>
          </div>

          {/* Multi-categories (Poets excluded) */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink-muted">المجالات (دون الشعر)</p>
            <div className="flex flex-wrap gap-1.5">
              {FIGURE_NON_POET_CATEGORIES.map((c) => {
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

          <EntityImagePicker
            entityLabel="الشخصية"
            entityName={formName}
            currentUrl={formAvatarUrl || ''}
            currentAlt={formAvatarAlt}
            onChange={(sel) => {
              setFormAvatarUrl(sel.url);
              if (sel.alt !== undefined) setFormAvatarAlt(sel.alt);
              setFormPortraitStatus(sel.verified ? 'fetched' : 'needs_review');
              if (sel.sourceName !== undefined) setFormPortraitSourceName(sel.sourceName);
              if (sel.sourceUrl !== undefined) setFormPortraitSourceUrl(sel.sourceUrl);
              if (sel.license !== undefined) setFormPortraitLicense(sel.license);
              if (sel.libraryId !== undefined) setFormPortraitLibraryId(sel.libraryId);
            }}
            onClear={() => {
              setFormAvatarUrl(null);
              setFormAvatarAlt('');
              setFormPortraitStatus('not_found');
              setFormPortraitSourceName(null);
              setFormPortraitSourceUrl(null);
              setFormPortraitLicense(null);
              setFormPortraitLibraryId(null);
            }}
            onNotify={(msg, tone) => toast(msg, tone)}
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
              <label className="text-xs font-semibold text-ink-muted">الأعمال والمؤلفات المختصرة (سطر لكل عمل)</label>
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

      <BulkPublishModal
        open={bulkPublishOpen}
        onClose={() => setBulkPublishOpen(false)}
        sectionTitle="موسوعة الشخصيات"
        results={figures
          .filter((f) => selectedFigureIds.has(f.id))
          .map((f) => evaluateFigureEligibility(f, figures))}
        onConfirmPublish={async (eligibleIds, onProgress) => {
          let published = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < eligibleIds.length; i++) {
            const id = eligibleIds[i];
            const res = await updateStaffFigure(id, { status: 'published', verified: true });
            if (res.ok) published++;
            else {
              failed++;
              if (res.error) errors.push(res.error);
            }
            onProgress(i + 1, eligibleIds.length);
          }
          setSelectedFigureIds(new Set());
          await loadAll();
          return { published, failed, errors };
        }}
      />

      <BulkDeleteConfirmModal
        open={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        title="حذف الشخصيات المحددة"
        description="سيتم حذف ملفات الشخصيات المحددة نهائياً من قاعدة البيانات."
        mode="permanent"
        requirePhrase="حذف"
        items={figures
          .filter((f) => selectedFigureIds.has(f.id))
          .map((f) => ({
            id: f.id,
            label: f.full_name,
            meta: f.status === 'published' ? 'منشور' : f.status === 'in_review' ? 'للمراجعة' : 'مسودة',
          }))}
        onConfirmDelete={async (ids, onProgress) => {
          let succeeded = 0;
          let failed = 0;
          const errors: string[] = [];
          for (let i = 0; i < ids.length; i++) {
            const id = ids[i];
            const fig = figures.find((f) => f.id === id);
            const res = await deleteStaffFigure(id);
            if (res.ok) succeeded++;
            else {
              failed++;
              errors.push(`${fig?.full_name || id}: ${res.error || 'تعذّر الحذف.'}`);
            }
            onProgress(i + 1, ids.length);
          }
          setSelectedFigureIds(new Set());
          await loadAll();
          return { succeeded, failed, errors };
        }}
      />

      <JsonBulkImportModal
        kind="figures"
        open={jsonImportOpen}
        onClose={() => setJsonImportOpen(false)}
        existingFigures={figures}
        onImported={loadAll}
      />
    </div>
  );
}
