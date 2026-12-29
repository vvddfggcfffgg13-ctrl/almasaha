import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sliders,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  addMediaLibraryEditedVersion,
  deleteMediaLibraryRecord,
  fetchAiImageConfig,
  fetchFounderMediaLibrary,
  fetchGlobalMediaProviders,
  generateAiImages,
  saveToFounderMediaLibrary,
  searchGlobalImages,
  updateMediaLibraryRecord,
} from '../../services/mediaStudioService';
import { NonDestructiveImageEditor } from './NonDestructiveImageEditor';
import type {
  AiGeneratedImageResult,
  AiImageAspectRatio,
  AiImageConfigStatus,
  AiImageModelId,
  AiImageType,
  ContentVisualAnalysis,
  FounderMediaLibraryItem,
  GlobalImageCandidate,
  GlobalImageProviderId,
  GlobalImageProviderStatus,
  ImageAdjustments,
  MediaLicenseFilter,
  MediaOrientationFilter,
  MediaQualityFilter,
  MediaRightsCategory,
  MediaStyleFilter,
} from '../../lib/mediaStudioTypes';

export interface SelectedMediaPayload {
  url: string;
  alt: string;
  caption: string;
  license: string;
  attribution: string;
  rightsCategory: MediaRightsCategory;
  sourceName: string;
  width?: number;
  height?: number;
}

interface GlobalImageEnginePanelProps {
  initialTitle?: string;
  initialContent?: string;
  initialQuery?: string;
  initialContentType?: ContentVisualAnalysis['contentType'];
  mode?: 'cover' | 'inline' | 'news';
  defaultTab?: 'search' | 'generate' | 'library' | 'sources';
  linkedContentId?: string;
  linkedContentType?: FounderMediaLibraryItem['linkedContentType'];
  linkedContentTitle?: string;
  compact?: boolean;
  onSelectImage?: (payload: SelectedMediaPayload) => void;
  onClose?: () => void;
}

const IMAGE_TYPE_OPTIONS: Array<{ id: AiImageType; label: string }> = [
  { id: 'photorealistic', label: 'واقعي فوتوغرافي' },
  { id: 'journalistic_editorial', label: 'صحفي تحريري' },
  { id: 'documentary', label: 'وثائقي' },
  { id: 'cultural', label: 'ثقافي وتراثي' },
  { id: 'historical_art', label: 'تاريخي وأرشيفي' },
  { id: 'architectural', label: 'معماري' },
  { id: 'nature', label: 'طبيعي' },
  { id: 'philosophical', label: 'فلسفي تأملي' },
  { id: 'symbolic', label: 'رمزي' },
  { id: 'scientific_illustration', label: 'رسم علمي توضيحي' },
  { id: 'literary_poetic', label: 'أدبي وشعري' },
  { id: 'abstract', label: 'تجريدي فني' },
];

const ASPECT_OPTIONS: Array<{ id: AiImageAspectRatio; label: string }> = [
  { id: '16:9', label: '16:9 (غلاف عريض)' },
  { id: '3:2', label: '3:2 (صحفي)' },
  { id: '4:3', label: '4:3 (كلاسيكي)' },
  { id: '1:1', label: '1:1 (مربع)' },
  { id: '3:4', label: '3:4 (عمودي)' },
  { id: '9:16', label: '9:16 (طولي)' },
];

const RIGHTS_LABEL_MAP: Record<MediaRightsCategory, { label: string; tone: string }> = {
  reusable_open: {
    label: 'مفتوحة / قابلة لإعادة الاستخدام',
    tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  external_licensed: {
    label: 'مرخّصة خارجياً (مع إسناد)',
    tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  ai_generated: {
    label: 'مولّدة بالذكاء الاصطناعي',
    tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  user_uploaded: {
    label: 'مرفوعة يدوياً',
    tone: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  rights_unclear: {
    label: 'حقوقها تحتاج تحققاً',
    tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
};

type EngineTab = 'search' | 'generate' | 'library' | 'sources';

export function GlobalImageEnginePanel({
  initialTitle = '',
  initialContent = '',
  initialQuery = '',
  initialContentType = 'article',
  mode = 'cover',
  defaultTab = 'search',
  linkedContentId,
  linkedContentType,
  linkedContentTitle,
  compact = false,
  onSelectImage,
  onClose,
}: GlobalImageEnginePanelProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<EngineTab>(defaultTab);

  // Providers status
  const [providers, setProviders] = useState<GlobalImageProviderStatus[]>([]);
  const [providersLoading, setProvidersLoading] = useState(false);
  const [enabledProviders, setEnabledProviders] = useState<GlobalImageProviderId[]>([]);

  // Global search state
  const [searchQuery, setSearchQuery] = useState(initialQuery || initialTitle);
  const [orientation, setOrientation] = useState<MediaOrientationFilter>(
    mode === 'cover' || mode === 'news' ? 'landscape' : 'all'
  );
  const [styleFilter, setStyleFilter] = useState<MediaStyleFilter>('all');
  const [licenseFilter, setLicenseFilter] = useState<MediaLicenseFilter>('all');
  const [sortBy, setSortBy] = useState<MediaQualityFilter>('highest_quality');
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalImageCandidate[]>([]);
  const [searchAnalysis, setSearchAnalysis] = useState<ContentVisualAnalysis | null>(null);
  const [searchWarnings, setSearchWarnings] = useState<string[]>([]);
  const [dedupStats, setDedupStats] = useState<{ totalBefore: number; removed: number } | null>(
    null
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);

  // AI Image Generation state
  const [aiConfig, setAiConfig] = useState<AiImageConfigStatus | null>(null);
  const [aiMode, setAiMode] = useState<'freeform' | 'from_content' | 'edit'>(
    initialTitle || initialContent ? 'from_content' : 'freeform'
  );
  const [aiModel, setAiModel] = useState<AiImageModelId>('gemini-3.1-flash-lite-image');
  const [aiPrompt, setAiPrompt] = useState(
    initialTitle ? `صورة تحريرية بصرية صافية ومعبّرة عن: ${initialTitle}` : ''
  );
  const [aiType, setAiType] = useState<AiImageType>('journalistic_editorial');
  const [aiAspect, setAiAspect] = useState<AiImageAspectRatio>('16:9');
  const [aiRealism, setAiRealism] = useState<'high' | 'balanced' | 'stylized'>('high');
  const [aiImageSize, setAiImageSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [aiCount, setAiCount] = useState<number>(2);
  const [aiArtStyle, setAiArtStyle] = useState('');
  const [aiCameraAngle, setAiCameraAngle] = useState('');
  const [aiLighting, setAiLighting] = useState('إضاءة طبيعية متوازنة');
  const [aiColorPalette, setAiColorPalette] = useState('');
  const [aiMood, setAiMood] = useState('رصين وتأملي');
  const [aiBackground, setAiBackground] = useState('');
  const [aiSourceImageUrl, setAiSourceImageUrl] = useState('');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiRequiresPaidKey, setAiRequiresPaidKey] = useState(false);
  const [aiMissingKey, setAiMissingKey] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<AiGeneratedImageResult[]>([]);

  // Media & Rights Library state
  const [libraryItems, setLibraryItems] = useState<FounderMediaLibraryItem[]>([]);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryFilterRights, setLibraryFilterRights] = useState<MediaRightsCategory | 'all'>('all');
  const [historyItemId, setHistoryItemId] = useState<string | null>(null);

  // Non-destructive image editor modal state
  const [editorTarget, setEditorTarget] = useState<{
    url: string;
    title: string;
    libraryItemId?: string;
    initialAdjustments?: ImageAdjustments;
    rightsCategory: MediaRightsCategory;
    sourceName: string;
    license: string;
    attributionText: string;
    sourceType: FounderMediaLibraryItem['sourceType'];
    provider?: string;
    sourcePageUrl?: string;
    photographer?: string;
    promptUsed?: string;
    modelUsed?: string;
  } | null>(null);

  const loadProviders = useCallback(async () => {
    setProvidersLoading(true);
    try {
      const list = await fetchGlobalMediaProviders();
      setProviders(list);
      setEnabledProviders((prev) =>
        prev.length > 0 ? prev : list.filter((p) => p.defaultEnabled && p.configured).map((p) => p.id)
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل حالة مصادر الصور.', 'error');
    } finally {
      setProvidersLoading(false);
    }
  }, [toast]);

  const loadAiConfig = useCallback(async () => {
    try {
      const cfg = await fetchAiImageConfig();
      setAiConfig(cfg);
      setAiModel(cfg.defaultModel);
    } catch {
      // Keep UI honest without crashing
    }
  }, []);

  const loadLibrary = useCallback(async () => {
    setLibraryLoading(true);
    try {
      const items = await fetchFounderMediaLibrary();
      setLibraryItems(items);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحميل مكتبة الصور والحقوق.', 'error');
    } finally {
      setLibraryLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadProviders();
    void loadAiConfig();
    void loadLibrary();
  }, [loadProviders, loadAiConfig, loadLibrary]);

  const runSearch = async (targetPage = 1, append = false) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setSearching(true);
      setSearchWarnings([]);
    }
    try {
      const res = await searchGlobalImages({
        query: searchQuery.trim() || undefined,
        title: initialTitle.trim() || undefined,
        content: initialContent.trim() ? initialContent.slice(0, 1200) : undefined,
        contentType: initialContentType,
        mode,
        orientation,
        style: styleFilter,
        license: licenseFilter,
        sortBy,
        providers: enabledProviders.length > 0 ? enabledProviders : undefined,
        page: targetPage,
        limit: 18,
      });
      setSearchAnalysis(res.analysis);
      setSearchWarnings(res.warnings || []);
      setDedupStats({ totalBefore: res.totalBeforeDedup, removed: res.dedupRemoved });
      setPage(res.page);
      setHasMore(res.hasMore);
      if (res.providers?.length) setProviders(res.providers);
      setSearchResults((prev) => {
        if (!append) return res.results;
        const seen = new Set(prev.map((p) => p.url));
        return [...prev, ...res.results.filter((r) => !seen.has(r.url))];
      });
      if (!append && res.results.length === 0) {
        toast('لم يُعثر على نتائج مطابقة في المصادر المفعّلة حالياً. جرّب عبارة أخرى أو فعّل مصادر إضافية.', 'info');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ البحث العالمي عن الصور.', 'error');
    } finally {
      setSearching(false);
      setLoadingMore(false);
    }
  };

  const toggleProvider = (id: GlobalImageProviderId) => {
    setEnabledProviders((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const saveCandidateToLibrary = async (item: GlobalImageCandidate) => {
    setSavingUrl(item.url);
    try {
      const saved = await saveToFounderMediaLibrary({
        title: item.title,
        description: item.caption || item.alt,
        originalUrl: item.url,
        thumbUrl: item.thumbUrl,
        rightsCategory: item.rightsCategory,
        sourceType: 'external_search',
        provider: item.provider,
        sourceName: item.sourceName,
        sourcePageUrl: item.originalPageUrl,
        photographer: item.photographer,
        license: item.license,
        attributionText: item.attributionText,
        width: item.width,
        height: item.height,
        approvalStatus: item.rightsCategory === 'rights_unclear' ? 'draft' : 'approved',
        linkedContentId,
        linkedContentType,
        linkedContentTitle: linkedContentTitle || initialTitle || undefined,
      });
      setLibraryItems((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
      toast('تم حفظ الصورة مع كامل بيانات المصدر والحقوق في المكتبة.', 'success');
      return saved;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الصورة.', 'error');
      return null;
    } finally {
      setSavingUrl(null);
    }
  };

  const saveGeneratedToLibrary = async (img: AiGeneratedImageResult) => {
    setSavingUrl(img.id);
    try {
      const saved = await saveToFounderMediaLibrary({
        title: (aiPrompt || initialTitle || 'صورة أصلية مولّدة').slice(0, 90),
        description: img.disclosureLabel,
        originalUrl: img.dataUrl,
        thumbUrl: img.dataUrl,
        rightsCategory: 'ai_generated',
        sourceType: 'ai_generated',
        sourceName: `استوديو التوليد الداخلي (${img.model})`,
        license: 'صورة أصلية مولّدة للاستخدام التحريري في المساحة مع وسم الإفصاح',
        attributionText: img.disclosureLabel,
        promptUsed: img.promptUsed,
        modelUsed: img.model,
        approvalStatus: 'draft',
        linkedContentId,
        linkedContentType,
        linkedContentTitle: linkedContentTitle || initialTitle || undefined,
      });
      setLibraryItems((prev) => [saved, ...prev.filter((i) => i.id !== saved.id)]);
      toast('تم حفظ الصورة المولّدة في مكتبة المؤسس مع وصفها ووسم الإفصاح.', 'success');
      return saved;
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ الصورة المولّدة.', 'error');
      return null;
    } finally {
      setSavingUrl(null);
    }
  };

  const handleGenerateAi = async () => {
    if (!aiPrompt.trim() && aiMode === 'freeform') {
      toast('أدخل وصفاً واضحاً للمشهد المطلوب توليده.', 'error');
      return;
    }
    if (aiMode === 'edit' && !aiSourceImageUrl.trim()) {
      toast('اختر صورة مصدر لتعديلها أو ألصق رابطها/بياناتها.', 'error');
      return;
    }
    setAiGenerating(true);
    setAiError(null);
    setAiMissingKey(false);
    setAiRequiresPaidKey(false);
    try {
      const res = await generateAiImages({
        prompt: aiPrompt.trim() || initialTitle,
        mode: aiMode,
        contentContext:
          initialTitle || initialContent
            ? {
                title: initialTitle,
                body: initialContent.slice(0, 1500),
                contentType: initialContentType,
              }
            : undefined,
        sourceImageDataUrl: aiMode === 'edit' ? aiSourceImageUrl.trim() : undefined,
        model: aiModel,
        imageType: aiType,
        aspectRatio: aiAspect,
        realismLevel: aiRealism,
        imageSize: aiModel === 'gemini-nano-banana-3' ? aiImageSize : undefined,
        count: aiCount,
        artStyle: aiArtStyle.trim() || undefined,
        cameraAngle: aiCameraAngle.trim() || undefined,
        lighting: aiLighting.trim() || undefined,
        colorPalette: aiColorPalette.trim() || undefined,
        mood: aiMood.trim() || undefined,
        background: aiBackground.trim() || undefined,
      });

      if (!res.ok) {
        setAiError(res.error || 'تعذّر توليد الصور عبر خدمة Gemini.');
        setAiMissingKey(Boolean(res.missingKey));
        setAiRequiresPaidKey(Boolean(res.requiresPaidKey));
        toast(res.error || 'تعذّر توليد الصور.', 'error');
        return;
      }

      setGeneratedImages(res.images);
      toast(`تم توليد ${res.images.length} صورة أصلية صافية بنجاح.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر الاتصال بخدمة توليد الصور.';
      setAiError(msg);
      toast(msg, 'error');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveEditorVersion = async (result: {
    dataUrl: string;
    width: number;
    height: number;
    adjustments: ImageAdjustments;
    label: string;
    approve: boolean;
  }) => {
    if (!editorTarget) return;
    try {
      if (editorTarget.libraryItemId) {
        const updated = await addMediaLibraryEditedVersion(editorTarget.libraryItemId, {
          label: result.label,
          url: result.dataUrl,
          width: result.width,
          height: result.height,
          adjustments: result.adjustments,
          approve: result.approve,
        });
        setLibraryItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
        toast('تم حفظ النسخة المعدّلة كإصدار مستقل مع بقاء الأصل محفوظاً.', 'success');
      } else {
        // Save original first, then append edited copy as independent version
        const created = await saveToFounderMediaLibrary({
          title: editorTarget.title,
          description: 'نسخة أصلية محفوظة قبل التعديل',
          originalUrl: editorTarget.url,
          thumbUrl: editorTarget.url,
          rightsCategory: editorTarget.rightsCategory,
          sourceType: editorTarget.sourceType,
          provider: editorTarget.provider,
          sourceName: editorTarget.sourceName,
          sourcePageUrl: editorTarget.sourcePageUrl,
          photographer: editorTarget.photographer,
          license: editorTarget.license,
          attributionText: editorTarget.attributionText,
          promptUsed: editorTarget.promptUsed,
          modelUsed: editorTarget.modelUsed,
          approvalStatus: 'draft',
          linkedContentId,
          linkedContentType,
          linkedContentTitle: linkedContentTitle || initialTitle || undefined,
        });
        const updated = await addMediaLibraryEditedVersion(created.id, {
          label: result.label,
          url: result.dataUrl,
          width: result.width,
          height: result.height,
          adjustments: result.adjustments,
          approve: result.approve,
        });
        setLibraryItems((prev) => [updated, ...prev.filter((i) => i.id !== updated.id)]);
        toast('تم حفظ الأصل والنسخة المعدّلة في مكتبة المؤسس.', 'success');
      }

      if (onSelectImage && result.approve) {
        onSelectImage({
          url: result.dataUrl,
          alt: editorTarget.title,
          caption: `${editorTarget.title} — ${editorTarget.attributionText}`,
          license: editorTarget.license,
          attribution: editorTarget.attributionText,
          rightsCategory: editorTarget.rightsCategory,
          sourceName: editorTarget.sourceName,
          width: result.width,
          height: result.height,
        });
      }
      setEditorTarget(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حفظ النسخة المعدّلة.', 'error');
    }
  };

  const handleRevertVersion = async (itemId: string, versionId: string) => {
    try {
      const updated = await updateMediaLibraryRecord(itemId, { revertToVersionId: versionId });
      setLibraryItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      toast('تمت استعادة النسخة المحددة دون حذف أي إصدار.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر استعادة النسخة.', 'error');
    }
  };

  const handleApproveToggle = async (item: FounderMediaLibraryItem) => {
    const nextStatus = item.approvalStatus === 'approved' ? 'draft' : 'approved';
    try {
      const updated = await updateMediaLibraryRecord(item.id, { approvalStatus: nextStatus });
      setLibraryItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      toast(nextStatus === 'approved' ? 'تم اعتماد الصورة للاستخدام التحريري.' : 'أُعيدت الصورة إلى المسودة.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تحديث حالة الاعتماد.', 'error');
    }
  };

  const handleDeleteLibraryItem = async (itemId: string) => {
    try {
      await deleteMediaLibraryRecord(itemId);
      setLibraryItems((prev) => prev.filter((i) => i.id !== itemId));
      toast('تم حذف العنصر من مكتبة المؤسس.', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر حذف الصورة.', 'error');
    }
  };

  const filteredLibrary = useMemo(() => {
    if (libraryFilterRights === 'all') return libraryItems;
    return libraryItems.filter((item) => item.rightsCategory === libraryFilterRights);
  }, [libraryItems, libraryFilterRights]);

  const highResCount = useMemo(
    () => searchResults.filter((r) => r.isHighRes).length,
    [searchResults]
  );

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'} dir="rtl">
      {/* Header */}
      <div className="ios-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <ImageIcon className="w-5 h-5 text-accent" />
            <h2 className="text-base sm:text-lg font-bold text-ink">
              محرك الصور العالمي واستوديو التوليد والحقوق
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>حصري للمؤسس</span>
            </span>
          </div>
          <p className="text-xs text-ink-muted leading-relaxed">
            بحث متعدد المصادر الرسمية المفتوحة والمرخّصة فقط (دون Pexels أو Unsplash)، توليد صور أصلية صافية عبر Gemini، تحرير غير تدميري بالإصدارات، وتوثيق كامل للحقوق.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-surface-subtle hover:bg-accent-soft text-ink cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-2xl bg-surface-subtle">
        {(
          [
            { id: 'search', label: 'البحث العالمي', icon: Search },
            { id: 'generate', label: 'توليد صورة (AI)', icon: Wand2 },
            { id: 'library', label: `مكتبة الصور والحقوق (${libraryItems.length})`, icon: Layers },
            { id: 'sources', label: `حالة المصادر (${providers.length})`, icon: ShieldCheck },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                active ? 'bg-accent text-white shadow-sm' : 'text-ink-secondary hover:text-ink hover:bg-surface'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: GLOBAL SEARCH ==================== */}
      {activeTab === 'search' && (
        <div className="space-y-4">
          <div className="ios-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void runSearch(1, false);
                  }
                }}
                placeholder="اكتب موضوعاً أو عنواناً بالعربية أو الإنجليزية (مثال: بغداد العمارة العباسية، مخطوطة عربية، Iraq Tigris)..."
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
              <button
                type="button"
                disabled={searching}
                onClick={() => void runSearch(1, false)}
                className="min-h-[42px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{searching ? 'جارٍ البحث...' : 'بحث عالمي'}</span>
              </button>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الاتجاه والأبعاد</span>
                <select
                  value={orientation}
                  onChange={(e) => setOrientation(e.target.value as MediaOrientationFilter)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="all">جميع الاتجاهات</option>
                  <option value="landscape">أفقي (Landscape)</option>
                  <option value="wide_news">عريض للأخبار/الأغلفة</option>
                  <option value="portrait">عمودي (Portrait)</option>
                  <option value="square">مربع (Square)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الطابع البصري</span>
                <select
                  value={styleFilter}
                  onChange={(e) => setStyleFilter(e.target.value as MediaStyleFilter)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="all">جميع الأنماط</option>
                  <option value="photographic">فوتوغرافي</option>
                  <option value="documentary">وثائقي وأرشيفي</option>
                  <option value="artistic">فني ومتحفي</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الترخيص والحقوق</span>
                <select
                  value={licenseFilter}
                  onChange={(e) => setLicenseFilter(e.target.value as MediaLicenseFilter)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="all">جميع التراخيص المفتوحة</option>
                  <option value="public_domain">ملكية عامة (Public Domain / CC0)</option>
                  <option value="cc_free">رخص المشاع الإبداعي الحرة</option>
                  <option value="attribution_required">تتطلب إسناد المصدر</option>
                  <option value="check_rights">تحتاج مراجعة حقوق</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الترتيب</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as MediaQualityFilter)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="highest_quality">الأعلى جودة ومطابقة</option>
                  <option value="highest_resolution">الأعلى دقة أصلية (px)</option>
                  <option value="relevance">الأقرب دلالياً للموضوع</option>
                </select>
              </label>
            </div>

            {/* Provider toggles */}
            {providers.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ink-muted block">
                    المصادر المشاركة في البحث ({providers.filter((p) => p.configured).length} جاهزة):
                  </span>
                  {searchAnalysis && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('sources')}
                      className="text-[11px] text-accent hover:underline cursor-pointer"
                    >
                      عرض تفاصيل كل مصدر
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {providers.map((p) => {
                    const active = enabledProviders.includes(p.id);
                    const hasError = Boolean(p.error);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={!p.configured}
                        onClick={() => toggleProvider(p.id)}
                        title={
                          p.error
                            ? `${p.label}: ${p.error}`
                            : p.configured
                            ? p.description
                            : `يتطلب مفاتيح بيئة: ${p.requiresEnvKeys.join(', ')}`
                        }
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          !p.configured
                            ? 'opacity-45 cursor-not-allowed bg-surface-subtle border-border text-ink-muted'
                            : hasError
                            ? 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300 cursor-pointer'
                            : active
                            ? 'bg-accent-soft border-accent text-accent cursor-pointer'
                            : 'bg-canvas border-border text-ink-secondary hover:text-ink cursor-pointer'
                        }`}
                      >
                        {p.label}
                        {typeof p.count === 'number' && !hasError && p.count > 0 ? ` (${p.count})` : ''}
                        {hasError ? ' ⚠' : ''}
                        {!p.configured ? ' — يحتاج مفتاحاً' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Analysis & Dedup Summary */}
          {searchAnalysis && (
            <div className="p-3 rounded-xl bg-surface-subtle hairline text-xs text-ink-secondary flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  <strong className="text-ink">تحليل البحث:</strong> {searchAnalysis.primaryTopic}
                </span>
                {searchAnalysis.searchQueries.length > 0 && (
                  <span className="text-ink-muted">
                    ({searchAnalysis.searchQueries.slice(0, 3).join(' · ')})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[11px]">
                <span className="font-semibold text-ink">{searchResults.length} نتيجة</span>
                {highResCount > 0 && (
                  <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                    {highResCount} عالية الدقة (≥1600px)
                  </span>
                )}
                {dedupStats && dedupStats.removed > 0 && (
                  <span className="text-ink-muted">أُزيل {dedupStats.removed} مكرر</span>
                )}
              </div>
            </div>
          )}

          {/* Provider warnings (fault isolation) */}
          {searchWarnings.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>تنبيهات من بعض المصادر (بقية المصادر عملت بصورة مستقلة):</span>
              </div>
              <ul className="list-disc pr-5 text-[11px] space-y-0.5">
                {searchWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Results Grid */}
          {searchResults.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {searchResults.map((item) => {
                  const rBadge = RIGHTS_LABEL_MAP[item.rightsCategory];
                  return (
                    <div
                      key={item.id}
                      className="ios-card overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-surface-subtle overflow-hidden">
                          <img
                            src={item.thumbUrl || item.url}
                            alt={item.alt}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-2 right-2 flex flex-wrap gap-1">
                            <span className="px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-semibold">
                              {item.sourceName}
                            </span>
                            {item.isHighRes && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-semibold">
                                دقة عالية
                              </span>
                            )}
                          </div>
                          {(item.width || item.height) && (
                            <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
                              {item.width || '?'}×{item.height || '?'}
                            </span>
                          )}
                        </div>
                        <div className="p-3 space-y-1.5">
                          <p className="text-xs font-bold text-ink line-clamp-2">{item.title}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${rBadge.tone}`}>
                              {item.license}
                            </span>
                            <span className="text-[10px] text-ink-muted">
                              تطابق {item.matchScore}%
                            </span>
                          </div>
                          {item.photographer && (
                            <p className="text-[11px] text-ink-secondary line-clamp-1">
                              المصوّر/المصدر: {item.photographer}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="p-3 pt-0 flex flex-wrap gap-1.5">
                        {onSelectImage && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectImage({
                                url: item.url,
                                alt: item.alt,
                                caption: item.caption || item.title,
                                license: item.license,
                                attribution: item.attributionText,
                                rightsCategory: item.rightsCategory,
                                sourceName: item.sourceName,
                                width: item.width,
                                height: item.height,
                              });
                              toast('تم اختيار الصورة مع بياناتها وحقوقها.', 'success');
                            }}
                            className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>اعتماد</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditorTarget({
                              url: item.url,
                              title: item.title,
                              rightsCategory: item.rightsCategory,
                              sourceName: item.sourceName,
                              license: item.license,
                              attributionText: item.attributionText,
                              sourceType: 'external_search',
                              provider: item.provider,
                              sourcePageUrl: item.originalPageUrl,
                              photographer: item.photographer,
                            })
                          }
                          className="min-h-[34px] px-2.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="تحرير غير تدميري"
                        >
                          <Sliders className="w-3.5 h-3.5" />
                          <span>تحرير</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingUrl === item.url}
                          onClick={() => void saveCandidateToLibrary(item)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft text-ink hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="حفظ في مكتبة المؤسس"
                        >
                          {savingUrl === item.url ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>حفظ</span>
                        </button>
                        {item.originalPageUrl && (
                          <a
                            href={item.originalPageUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="min-h-[34px] px-2 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center"
                            title="عرض الصفحة الأصلية والتحقق من الترخيص"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasMore && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void runSearch(page + 1, true)}
                    className="min-h-[40px] px-6 rounded-full bg-surface-subtle hover:bg-accent-soft text-ink hover:text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                    <span>تحميل المزيد من الصور</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            !searching && (
              <div className="ios-card p-8 text-center space-y-2">
                <Search className="w-7 h-7 text-ink-muted mx-auto" />
                <p className="text-sm font-semibold text-ink">
                  ابحث عبر المصادر العالمية المفتوحة والمرخّصة
                </p>
                <p className="text-xs text-ink-muted max-w-lg mx-auto leading-relaxed">
                  يحلّل المحرك العنوان والموضوع ويستدعي Wikimedia Commons وOpenverse ومكتبة الكونغرس ومتحف المتروبوليتان ومعهد شيكاغو للفنون وأرشيف الإنترنت مباشرةً، دون استخدام Pexels أو Unsplash أو إعادة تدوير أغلفة المجلة.
                </p>
              </div>
            )
          )}
        </div>
      )}

      {/* ==================== TAB 2: AI IMAGE GENERATION ==================== */}
      {activeTab === 'generate' && (
        <div className="space-y-4">
          {/* Config status banner */}
          {aiConfig && !aiConfig.configured && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>توليد الصور بالذكاء الاصطناعي غير مفعّل بعد</span>
              </div>
              <p className="leading-relaxed">
                لا يوجد مفتاح API مضبوط حالياً لتوليد الصور. أضف المتغيّر{' '}
                <code className="px-1.5 py-0.5 rounded bg-black/10 font-mono">{aiConfig.envVarName}</code>{' '}
                في الأسرار (يفضّل مفتاح حساب Gemini مدفوع لأن نماذج توليد الصور تتطلب Paid Tier). لن يتم توليد أي صور وهمية.
              </p>
            </div>
          )}

          <div className="ios-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                <Wand2 className="w-4 h-4 text-accent" />
                <span>استوديو توليد الصور الأصلية (صور صافية فقط دون نصوص أو شعارات)</span>
              </h3>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'freeform', label: 'وصف حر' },
                    { id: 'from_content', label: 'من محتوى المادة' },
                    { id: 'edit', label: 'تعديل صورة موجودة' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setAiMode(m.id)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      aiMode === m.id
                        ? 'bg-accent text-white'
                        : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {aiMode === 'edit' && (
              <label className="space-y-1 block">
                <span className="text-xs font-medium text-ink-secondary">
                  رابط أو Data URL للصورة المراد تعديلها
                </span>
                <input
                  type="text"
                  dir="ltr"
                  value={aiSourceImageUrl}
                  onChange={(e) => setAiSourceImageUrl(e.target.value)}
                  placeholder="https://... أو data:image/..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink font-mono"
                />
              </label>
            )}

            <label className="space-y-1 block">
              <span className="text-xs font-medium text-ink-secondary">
                {aiMode === 'edit'
                  ? 'وصف التعديل البصري المطلوب'
                  : 'وصف المشهد البصري (سيُمنع تلقائياً أي نص أو إطار أو شعار داخل الصورة)'}
              </span>
              <textarea
                rows={3}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="مثال: مشهد معماري هادئ لمكتبة بغدادية تراثية عند الغروب مع إضاءة دافئة تتسلل عبر الأقواس..."
                className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">النموذج</span>
                <select
                  value={aiModel}
                  onChange={(e) => setAiModel(e.target.value as AiImageModelId)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite Image (افتراضي سريع)</option>
                  <option value="gemini-nano-banana-3">Gemini Nano Banana 3 (دقة عالية 1K/2K/4K)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">نوع الصورة</span>
                <select
                  value={aiType}
                  onChange={(e) => setAiType(e.target.value as AiImageType)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {IMAGE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">نسبة الأبعاد</span>
                <select
                  value={aiAspect}
                  onChange={(e) => setAiAspect(e.target.value as AiImageAspectRatio)}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  {ASPECT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">عدد النسخ</span>
                <select
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value))}
                  className="w-full min-h-[38px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value={1}>نسخة واحدة</option>
                  <option value={2}>نسختان</option>
                  <option value={3}>3 نسخ</option>
                  <option value={4}>4 نسخ</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">مستوى الواقعية</span>
                <select
                  value={aiRealism}
                  onChange={(e) => setAiRealism(e.target.value as 'high' | 'balanced' | 'stylized')}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="high">واقعية عالية</option>
                  <option value="balanced">متوازنة</option>
                  <option value="stylized">أسلوبية فنية</option>
                </select>
              </label>

              {aiModel === 'gemini-nano-banana-3' && (
                <label className="space-y-1">
                  <span className="text-[11px] text-ink-muted block">دقة الإخراج</span>
                  <select
                    value={aiImageSize}
                    onChange={(e) => setAiImageSize(e.target.value as '1K' | '2K' | '4K')}
                    className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="1K">1K</option>
                    <option value="2K">2K</option>
                    <option value="4K">4K</option>
                  </select>
                </label>
              )}

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الإضاءة</span>
                <input
                  type="text"
                  value={aiLighting}
                  onChange={(e) => setAiLighting(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">زاوية الكاميرا</span>
                <input
                  type="text"
                  value={aiCameraAngle}
                  onChange={(e) => setAiCameraAngle(e.target.value)}
                  placeholder="مثال: لقطة واسعة بمستوى العين"
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">لوحة الألوان</span>
                <input
                  type="text"
                  value={aiColorPalette}
                  onChange={(e) => setAiColorPalette(e.target.value)}
                  placeholder="مثال: ترابي دافئ وكحلي هادئ"
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">المزاج والجو العام</span>
                <input
                  type="text"
                  value={aiMood}
                  onChange={(e) => setAiMood(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الأسلوب الفني (اختياري)</span>
                <input
                  type="text"
                  value={aiArtStyle}
                  onChange={(e) => setAiArtStyle(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الخلفية (اختياري)</span>
                <input
                  type="text"
                  value={aiBackground}
                  onChange={(e) => setAiBackground(e.target.value)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                />
              </label>
            </div>

            <div className="p-3 rounded-xl bg-surface-subtle text-[11px] text-ink-secondary flex flex-wrap items-center justify-between gap-2">
              <span>
                التعليمات الإلزامية مفعّلة: صورة صافية بلا نصوص، عناوين، بطاقات، إطارات، شعارات، أو علامات مائية.
              </span>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={() => void handleGenerateAi()}
                className="min-h-[40px] px-5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {aiGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{aiGenerating ? 'جارٍ التوليد...' : 'توليد الصور الأصلية'}</span>
              </button>
            </div>

            {aiError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>تعذّر توليد الصور</span>
                </div>
                <p>{aiError}</p>
                {aiRequiresPaidKey && (
                  <p className="text-[11px]">
                    يتطلب نموذج الصور في Gemini تفعيل الفوترة (Paid Tier) على المفتاح المستخدم في بيئة الخادم.
                  </p>
                )}
                {aiMissingKey && (
                  <p className="text-[11px]">أضف GEMINI_API_KEY في متغيرات البيئة (Secrets) وأعد المحاولة.</p>
                )}
              </div>
            )}
          </div>

          {generatedImages.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {generatedImages.map((img) => (
                <div key={img.id} className="ios-card overflow-hidden space-y-2">
                  <img
                    src={img.dataUrl}
                    alt={img.disclosureLabel}
                    className="w-full aspect-[16/10] object-cover bg-surface-subtle"
                  />
                  <div className="p-3 pt-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold">
                        {img.disclosureLabel}
                      </span>
                      <span className="text-ink-muted font-mono">{img.model}</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {onSelectImage && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectImage({
                              url: img.dataUrl,
                              alt: aiPrompt || initialTitle || 'صورة أصلية مولّدة',
                              caption: img.disclosureLabel,
                              license: 'مولّدة بالذكاء الاصطناعي',
                              attribution: img.disclosureLabel,
                              rightsCategory: 'ai_generated',
                              sourceName: img.model,
                            });
                            toast('تم اعتماد الصورة المولّدة.', 'success');
                          }}
                          className="flex-1 min-h-[34px] px-3 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>اعتماد</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setEditorTarget({
                            url: img.dataUrl,
                            title: (aiPrompt || initialTitle || 'صورة مولّدة').slice(0, 70),
                            rightsCategory: 'ai_generated',
                            sourceName: img.model,
                            license: 'مولّدة بالذكاء الاصطناعي',
                            attributionText: img.disclosureLabel,
                            sourceType: 'ai_generated',
                            promptUsed: img.promptUsed,
                            modelUsed: img.model,
                          })
                        }
                        className="min-h-[34px] px-2.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>تحرير</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingUrl === img.id}
                        onClick={() => void saveGeneratedToLibrary(img)}
                        className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft text-ink hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        {savingUrl === img.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>حفظ</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: MEDIA & RIGHTS LIBRARY ==================== */}
      {activeTab === 'library' && (
        <div className="space-y-4">
          <div className="ios-card p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${libraryItems.length})` },
                  { id: 'reusable_open', label: 'مفتوحة' },
                  { id: 'external_licensed', label: 'مرخّصة' },
                  { id: 'ai_generated', label: 'مولّدة (AI)' },
                  { id: 'user_uploaded', label: 'مرفوعة' },
                  { id: 'rights_unclear', label: 'تحتاج تحققاً' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLibraryFilterRights(f.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    libraryFilterRights === f.id
                      ? 'bg-accent text-white'
                      : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadLibrary()}
              disabled={libraryLoading}
              className="px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {libraryLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>تحديث</span>
            </button>
          </div>

          {libraryLoading && libraryItems.length === 0 ? (
            <div className="ios-card p-8 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-accent mx-auto" />
            </div>
          ) : filteredLibrary.length === 0 ? (
            <div className="ios-card p-8 text-center space-y-1">
              <Layers className="w-6 h-6 text-ink-muted mx-auto" />
              <p className="text-sm font-semibold text-ink">لا توجد صور محفوظة بهذا التصنيف بعد</p>
              <p className="text-xs text-ink-muted">
                احفظ صوراً من تبويب البحث العالمي أو توليد الصور لتوثيق حقوقها وإدارة إصداراتها هنا.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredLibrary.map((item) => {
                const badge = RIGHTS_LABEL_MAP[item.rightsCategory];
                const showHistory = historyItemId === item.id;
                return (
                  <div key={item.id} className="ios-card overflow-hidden flex flex-col justify-between">
                    <div>
                      <div className="relative aspect-[16/10] bg-surface-subtle">
                        <img
                          src={item.currentUrl || item.thumbUrl || item.originalUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            item.approvalStatus === 'approved'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-black/70 text-white'
                          }`}
                        >
                          {item.approvalStatus === 'approved' ? 'معتمدة' : 'مسودة'}
                        </span>
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px]">
                          {item.versions.length} إصدار
                        </span>
                      </div>

                      <div className="p-3 space-y-1.5">
                        <p className="text-xs font-bold text-ink line-clamp-2">{item.title}</p>
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.tone}`}>
                          {badge.label}
                        </span>
                        <p className="text-[11px] text-ink-secondary line-clamp-1">
                          المصدر: {item.sourceName}
                          {item.photographer ? ` — ${item.photographer}` : ''}
                        </p>
                        <p className="text-[10px] text-ink-muted line-clamp-2">
                          الترخيص: {item.license}
                        </p>
                        {item.linkedContentTitle && (
                          <p className="text-[10px] text-accent line-clamp-1">
                            مرتبطة بـ: {item.linkedContentTitle}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="p-3 pt-0 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        {onSelectImage && (
                          <button
                            type="button"
                            onClick={() =>
                              onSelectImage({
                                url: item.currentUrl,
                                alt: item.title,
                                caption: item.description || item.title,
                                license: item.license,
                                attribution: item.attributionText,
                                rightsCategory: item.rightsCategory,
                                sourceName: item.sourceName,
                                width: item.width,
                                height: item.height,
                              })
                            }
                            className="flex-1 min-h-[32px] px-2 rounded-lg bg-accent text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>اعتماد</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditorTarget({
                              url: item.originalUrl,
                              title: item.title,
                              libraryItemId: item.id,
                              rightsCategory: item.rightsCategory,
                              sourceName: item.sourceName,
                              license: item.license,
                              attributionText: item.attributionText,
                              sourceType: item.sourceType,
                              provider: item.provider,
                              sourcePageUrl: item.sourcePageUrl,
                              photographer: item.photographer,
                              promptUsed: item.promptUsed,
                              modelUsed: item.modelUsed,
                            })
                          }
                          className="min-h-[32px] px-2 rounded-lg admin-glass-subtle-btn text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          <span>نسخة جديدة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApproveToggle(item)}
                          className="min-h-[32px] px-2 rounded-lg bg-surface-subtle text-ink-secondary hover:text-emerald-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title="اعتماد / إعادة للمسودة"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryItemId(showHistory ? null : item.id)}
                          className="min-h-[32px] px-2 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          title="سجل الإصدارات"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteLibraryItem(item.id)}
                          className="min-h-[32px] px-2 rounded-lg bg-rose-500/10 text-rose-700 dark:text-rose-300 inline-flex items-center cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {showHistory && (
                        <div className="p-2.5 rounded-xl bg-surface-subtle space-y-1.5">
                          <p className="text-[10px] font-bold text-ink">
                            سجل الإصدارات (الأصل محفوظ دائماً):
                          </p>
                          {item.versions.map((v) => {
                            const isActive = v.url === item.currentUrl;
                            return (
                              <div
                                key={v.id}
                                className="flex items-center justify-between gap-2 text-[10px]"
                              >
                                <span className={isActive ? 'font-bold text-accent' : 'text-ink-secondary'}>
                                  {v.label} {v.isOriginal ? '(أصلي)' : ''}
                                </span>
                                {!isActive && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRevertVersion(item.id, v.id)}
                                    className="text-accent hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>استعادة</span>
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 4: PROVIDERS STATUS ==================== */}
      {activeTab === 'sources' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-muted">
              جميع المصادر رسمية ومفتوحة أو مرخّصة. تم استبعاد Pexels وUnsplash وإعادة استخدام أغلفة المجلة بشكل كامل.
            </p>
            <button
              type="button"
              onClick={() => void loadProviders()}
              disabled={providersLoading}
              className="px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              {providersLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>إعادة الفحص</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {providers.map((p) => (
              <div key={p.id} className="ios-card p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">{p.label}</p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      p.configured
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {p.configured
                      ? p.category === 'open_no_key'
                        ? 'مفتوح بدون مفتاح'
                        : 'مفعّل بمفتاح'
                      : 'بانتظار مفتاح API'}
                  </span>
                </div>
                <p className="text-xs text-ink-secondary leading-relaxed">{p.description}</p>
                {p.requiresEnvKeys.length > 0 && (
                  <p className="text-[11px] text-ink-muted font-mono" dir="ltr">
                    {p.requiresEnvKeys.join(' , ')}
                  </p>
                )}
                {p.error && (
                  <p className="text-[11px] text-rose-700 dark:text-rose-300">{p.error}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Non-Destructive Image Editor Modal */}
      {editorTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          dir="rtl"
        >
          <div className="w-full max-w-5xl my-auto">
            <NonDestructiveImageEditor
              imageUrl={editorTarget.url}
              imageTitle={editorTarget.title}
              initialAdjustments={editorTarget.initialAdjustments}
              onSaveVersion={handleSaveEditorVersion}
              onClose={() => setEditorTarget(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
