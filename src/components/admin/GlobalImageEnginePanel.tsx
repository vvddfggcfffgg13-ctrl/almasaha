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
  ZoomIn,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import {
  addMediaLibraryEditedVersion,
  deleteMediaLibraryRecord,
  fetchAiImageConfig,
  fetchFounderMediaLibrary,
  fetchGlobalMediaProviders,
  generateAiImages,
  importMediaImage,
  saveToFounderMediaLibrary,
  searchGlobalImages,
  testGlobalMediaProviders,
  updateMediaLibraryRecord,
} from '../../services/mediaStudioService';
import { NonDestructiveImageEditor } from './NonDestructiveImageEditor';
import { RealMediaImportCard } from './RealMediaImportCard';
import {
  MEDIA_FIVE_STATE_META,
  MEDIA_RIGHTS_FIVE_STATE_META,
  resolveCandidateFiveState,
  resolveLibraryItemFiveState,
  resolveRightsFiveState,
  type AiGeneratedImageResult,
  type AiImageAspectRatio,
  type AiImageConfigStatus,
  type AiImageModelId,
  type AiImageType,
  type ContentVisualAnalysis,
  type FounderMediaLibraryItem,
  type GlobalImageCandidate,
  type GlobalImageProviderId,
  type GlobalImageProviderStatus,
  type GlobalImageProviderTestResponse,
  type ImageAdjustments,
  type MediaEditorialVerificationStatus,
  type MediaFiveStateStatus,
  type MediaImageTypeFilter,
  type MediaLicenseFilter,
  type MediaOrientationFilter,
  type MediaProviderStatusKind,
  type MediaQualityFilter,
  type MediaRightsCategory,
  type MediaStyleFilter,
  type PinterestSearchHandoff,
  type ResolvedSearchEntity,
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

function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const VERIFICATION_LABEL_MAP: Record<MediaEditorialVerificationStatus, { label: string; tone: string }> = {
  open_verified: {
    label: 'موثّق للاستخدام المفتوح',
    tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  attribution_required: {
    label: 'يتطلب إسناد المصدر',
    tone: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  needs_rights_review: {
    label: 'يحتاج مراجعة حقوق',
    tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  unknown: {
    label: 'حقوق غير مؤكدة',
    tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
};

const PROVIDER_STATUS_MAP: Record<MediaProviderStatusKind, { label: string; tone: string }> = {
  connected: {
    label: 'متصل ويعمل',
    tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  external_handoff: {
    label: 'انتقال مباشر للبحث',
    tone: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  key_required: {
    label: 'يتطلب مفتاح API',
    tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
  },
  rate_limited: {
    label: 'مقيّد بالطلبات (429)',
    tone: 'bg-orange-500/15 text-orange-800 dark:text-orange-300',
  },
  unreachable: {
    label: 'غير متاح / محظور',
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
  const [imageTypeFilter, setImageTypeFilter] = useState<MediaImageTypeFilter>('all');
  const [licenseFilter, setLicenseFilter] = useState<MediaLicenseFilter>('all');
  const [minWidth, setMinWidth] = useState<number>(0);
  const [sortBy, setSortBy] = useState<MediaQualityFilter>('relevance');
  const [excludedProviders, setExcludedProviders] = useState<GlobalImageProviderId[]>([]);
  const [resultSourceFilter, setResultSourceFilter] = useState<string>('all');
  const [searching, setSearching] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalImageCandidate[]>([]);
  const [lowConfidenceResults, setLowConfidenceResults] = useState<GlobalImageCandidate[]>([]);
  const [showLowConfidence, setShowLowConfidence] = useState(false);
  const [excludedIrrelevantCount, setExcludedIrrelevantCount] = useState(0);
  const [resolvedEntity, setResolvedEntity] = useState<ResolvedSearchEntity | null>(null);
  const [entityOverrideDraft, setEntityOverrideDraft] = useState('');
  const [editingEntity, setEditingEntity] = useState(false);
  const [searchAnalysis, setSearchAnalysis] = useState<ContentVisualAnalysis | null>(null);
  const [bilingualQueries, setBilingualQueries] = useState<{ ar: string[]; en: string[]; fr?: string[] } | null>(null);
  const [pinterestHandoff, setPinterestHandoff] = useState<PinterestSearchHandoff | null>(null);
  const [searchWarnings, setSearchWarnings] = useState<string[]>([]);
  const [dedupStats, setDedupStats] = useState<{ totalBefore: number; removed: number } | null>(
    null
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [importingUrl, setImportingUrl] = useState<string | null>(null);
  const [cardImportState, setCardImportState] = useState<
    Record<string, { status: MediaFiveStateStatus; message?: string; duplicate?: boolean }>
  >({});
  const [lightboxItem, setLightboxItem] = useState<GlobalImageCandidate | null>(null);

  // Live provider testing state
  const [testingProviders, setTestingProviders] = useState(false);
  const [testQuery, setTestQuery] = useState('Baghdad Iraq');
  const [providerTestSummary, setProviderTestSummary] = useState<GlobalImageProviderTestResponse['summary'] | null>(null);
  const [lastTestedAt, setLastTestedAt] = useState<string | null>(null);

  // AI Image Generation state
  const [aiConfig, setAiConfig] = useState<AiImageConfigStatus | null>(null);
  const [aiMode, setAiMode] = useState<'freeform' | 'from_content' | 'edit'>(
    initialTitle || initialContent ? 'from_content' : 'freeform'
  );
  const [aiModel, setAiModel] = useState<AiImageModelId>('@cf/black-forest-labs/flux-1-schnell');
  const [aiPrompt, setAiPrompt] = useState(
    initialTitle ? `صورة تحريرية بصرية صافية ومعبّرة عن: ${initialTitle}` : ''
  );
  const [aiType, setAiType] = useState<AiImageType>(
    initialTitle || initialContent ? 'symbolic' : 'cultural'
  );
  const [aiAllowHumans, setAiAllowHumans] = useState(false);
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

  const runSearch = async (targetPage = 1, append = false, overrideEntityName?: string) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setSearching(true);
      setSearchWarnings([]);
      setShowLowConfidence(false);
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
        imageType: imageTypeFilter,
        license: licenseFilter,
        minWidth: minWidth > 0 ? minWidth : undefined,
        sortBy,
        providers: enabledProviders.length > 0 ? enabledProviders : undefined,
        excludeProviders: excludedProviders.length > 0 ? excludedProviders : undefined,
        overrideEntityName: overrideEntityName?.trim() || undefined,
        page: targetPage,
        limit: 24,
      });
      setSearchAnalysis(res.analysis);
      setResolvedEntity(res.resolvedEntity || res.analysis?.resolvedEntity || null);
      setEntityOverrideDraft(res.resolvedEntity?.canonicalAr || res.resolvedEntity?.canonicalEn || searchQuery.trim());
      setEditingEntity(false);
      setBilingualQueries(res.bilingualQueries || null);
      setPinterestHandoff(res.pinterestHandoff || null);
      setSearchWarnings(res.warnings || []);
      setExcludedIrrelevantCount(res.excludedIrrelevantCount || 0);
      setLowConfidenceResults(append ? (prev) => {
        const seen = new Set(prev.map((p) => p.url));
        return [...prev, ...(res.lowConfidenceResults || []).filter((r) => !seen.has(r.url))];
      } : res.lowConfidenceResults || []);
      setDedupStats({ totalBefore: res.totalBeforeDedup, removed: res.dedupRemoved });
      setPage(res.page);
      setHasMore(res.hasMore);
      if (!append) setResultSourceFilter('all');
      if (res.providers?.length) setProviders(res.providers);
      setSearchResults((prev) => {
        if (!append) return res.results;
        const seen = new Set(prev.map((p) => p.url));
        return [...prev, ...res.results.filter((r) => !seen.has(r.url))];
      });
      if (!append && res.results.length === 0) {
        toast(
          (res.lowConfidenceResults?.length || 0) > 0
            ? 'لم تُعثر على نتائج عالية الثقة، ولكن توجد نتائج غير مؤكدة الهوية للمراجعة اليدوية أدناه.'
            : 'لم يُعثر على نتائج مطابقة لهوية الموضوع في المصادر المفعّلة حالياً. جرّب تعديل الاسم أو تفعيل مصادر أخرى.',
          'info'
        );
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ البحث العالمي عن الصور.', 'error');
    } finally {
      setSearching(false);
      setLoadingMore(false);
    }
  };

  const runLiveProviderTest = async () => {
    setTestingProviders(true);
    try {
      const q = (testQuery || searchQuery || 'Baghdad Iraq').trim();
      const res = await testGlobalMediaProviders(q);
      setProviders(res.providers);
      setProviderTestSummary(res.summary);
      setLastTestedAt(res.testedAt);
      toast(
        `اكتمل الاختبار الفعلي: ${res.summary.connected} متصل ويعمل، ${res.summary.externalHandoff} انتقال مباشر، ${res.summary.keyRequired} يحتاج مفتاحاً، ${res.summary.rateLimited} مقيّد، ${res.summary.unreachable} غير متاح/محظور.`,
        'success'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'تعذّر تنفيذ الاختبار الفعلي للمصادر.', 'error');
    } finally {
      setTestingProviders(false);
    }
  };

  const toggleProvider = (id: GlobalImageProviderId) => {
    setExcludedProviders((prev) => prev.filter((p) => p !== id));
    setEnabledProviders((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const toggleExcludeProvider = (id: GlobalImageProviderId) => {
    setExcludedProviders((prev) =>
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

  const importCandidateToStorage = async (item: GlobalImageCandidate) => {
    setImportingUrl(item.url);
    try {
      const isPin = item.provider === 'pinterest' && Boolean(item.originalPageUrl && item.originalPageUrl.includes('pinterest.com/pin/'));
      const res = await importMediaImage({
        mode: isPin ? 'pinterest_pin' : 'direct_url',
        pinUrl: isPin ? item.originalPageUrl : undefined,
        url: item.url,
        title: item.title,
        description: item.caption || item.alt,
        attributionText: item.attributionText,
        license: item.license,
        rightsCategory: item.rightsCategory,
      });
      if (res.ok && res.item) {
        setLibraryItems((prev) => [res.item!, ...prev.filter((i) => i.id !== res.item!.id)]);
        setCardImportState((prev) => ({
          ...prev,
          [item.id]: {
            status: 'imported_verified',
            duplicate: res.duplicate,
            message: res.duplicate
              ? 'موجودة مسبقاً (SHA-256) — أُعيد استخدامها دون تكرار.'
              : res.rightsWarning || 'تم استيراد الملف فعلياً إلى تخزين المجلة.',
          },
        }));
        toast(
          res.duplicate
            ? 'الصورة موجودة مسبقاً في مكتبة المساحة (مطابقة SHA-256).'
            : 'تم استيراد الملف فعلياً والتحقق منه في مكتبة المساحة.',
          'success'
        );
      } else {
        setCardImportState((prev) => ({
          ...prev,
          [item.id]: {
            status: 'import_failed',
            message: res.error || 'تعذّر استيراد الملف إلى تخزين المجلة.',
          },
        }));
        toast(res.error || 'فشل الاستيراد الفعلي.', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر الاتصال بخدمة الاستيراد.';
      setCardImportState((prev) => ({
        ...prev,
        [item.id]: { status: 'import_failed', message: msg },
      }));
      toast(msg, 'error');
    } finally {
      setImportingUrl(null);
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
        allowHumans: aiAllowHumans,
      });

      if (!res.ok) {
        setAiError(res.error || 'تعذّر توليد الصور عبر Cloudflare Workers AI أو Gemini.');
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

  const verifiedStoredCount = useMemo(
    () =>
      libraryItems.filter((item) => resolveLibraryItemFiveState(item) === 'imported_verified')
        .length,
    [libraryItems]
  );

  const highResCount = useMemo(
    () => searchResults.filter((r) => r.isHighRes).length,
    [searchResults]
  );

  const availableResultSources = useMemo(() => {
    const map = new Map<string, { id: string; label: string; count: number }>();
    for (const r of searchResults) {
      const existing = map.get(r.provider);
      if (existing) existing.count += 1;
      else map.set(r.provider, { id: r.provider, label: r.sourceName, count: 1 });
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [searchResults]);

  const displayedResults = useMemo(() => {
    if (resultSourceFilter === 'all') return searchResults;
    return searchResults.filter((r) => r.provider === resultSourceFilter);
  }, [searchResults, resultSourceFilter]);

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
            { id: 'library', label: `مكتبة الصور والحقوق (${libraryItems.length} · ${verifiedStoredCount} مستورد)`, icon: Layers },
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
              <button
                type="button"
                disabled={searching || !searchQuery.trim()}
                onClick={() => void runSearch(1, false)}
                title="تحديث النتائج"
                className="min-h-[42px] px-3.5 rounded-xl bg-surface-subtle hover:bg-accent-soft text-ink hover:text-accent text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${searching ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">تحديث</span>
              </button>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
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
                <span className="text-[11px] text-ink-muted block">نوع الصورة</span>
                <select
                  value={imageTypeFilter}
                  onChange={(e) => setImageTypeFilter(e.target.value as MediaImageTypeFilter)}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value="all">كل الأنواع</option>
                  <option value="photo">فوتوغرافية</option>
                  <option value="historical">تاريخية وأرشيفية</option>
                  <option value="documentary">وثائقية وصحفية</option>
                  <option value="artwork">فنية ومتحفية</option>
                  <option value="nature">طبيعة وبيئة</option>
                  <option value="satellite">فضائية وجوية</option>
                  <option value="editorial">تحريرية</option>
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
                  <option value="all">جميع التراخيص</option>
                  <option value="cc0">CC0 (حر تماماً)</option>
                  <option value="public_domain">ملكية عامة (Public Domain / CC0)</option>
                  <option value="cc_free">رخص المشاع الإبداعي الحرة</option>
                  <option value="attribution_required">تتطلب إسناد المصدر</option>
                  <option value="check_rights">تحتاج مراجعة حقوق</option>
                  <option value="unknown">حقوق غير واضحة</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] text-ink-muted block">الحد الأدنى للدقة</span>
                <select
                  value={minWidth}
                  onChange={(e) => setMinWidth(Number(e.target.value))}
                  className="w-full min-h-[36px] px-2.5 rounded-xl bg-canvas hairline text-xs text-ink"
                >
                  <option value={0}>أي دقة</option>
                  <option value={800}>≥ 800px</option>
                  <option value={1200}>≥ 1200px</option>
                  <option value={1600}>≥ 1600px (عالية الدقة)</option>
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
                    const active = enabledProviders.includes(p.id) && !excludedProviders.includes(p.id);
                    const isExcluded = excludedProviders.includes(p.id);
                    const hasError = Boolean(p.error);
                    return (
                      <div key={p.id} className="inline-flex items-center">
                        <button
                          type="button"
                          disabled={!p.configured && p.statusKind !== 'external_handoff'}
                          onClick={() => toggleProvider(p.id)}
                          title={
                            p.error
                              ? `${p.label}: ${p.error}`
                              : p.configured
                              ? p.description
                              : p.statusKind === 'external_handoff'
                              ? p.description
                              : `يتطلب مفاتيح بيئة: ${p.requiresEnvKeys.join(', ')}`
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                            !p.configured && p.statusKind !== 'external_handoff'
                              ? 'opacity-45 cursor-not-allowed bg-surface-subtle border-border text-ink-muted'
                              : isExcluded
                              ? 'opacity-50 line-through bg-surface-subtle border-border text-ink-muted cursor-pointer'
                              : hasError
                              ? 'bg-rose-500/10 border-rose-500/35 text-rose-700 dark:text-rose-300 cursor-pointer'
                              : active
                              ? 'bg-accent-soft border-accent text-accent cursor-pointer'
                              : 'bg-canvas border-border text-ink-secondary hover:text-ink cursor-pointer'
                          }`}
                        >
                          {p.label}
                          {typeof p.count === 'number' && !hasError && p.count > 0 ? ` (${p.count})` : ''}
                          {typeof p.latencyMs === 'number' ? ` · ${p.latencyMs}ms` : ''}
                          {hasError ? ' ⚠' : ''}
                          {!p.configured && p.statusKind !== 'external_handoff' ? ' — مفتاح' : ''}
                        </button>
                        {p.configured && active && (
                          <button
                            type="button"
                            onClick={() => toggleExcludeProvider(p.id)}
                            title={`استبعاد ${p.label} من هذا البحث`}
                            className="mr-0.5 text-[10px] text-ink-muted hover:text-rose-600 cursor-pointer px-1"
                            aria-label={`استبعاد ${p.label}`}
                          >
                            ×
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {excludedProviders.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                    <span>مصادر مستبعدة مؤقتاً: {excludedProviders.join('، ')}</span>
                    <button
                      type="button"
                      onClick={() => setExcludedProviders([])}
                      className="text-accent hover:underline cursor-pointer"
                    >
                      إلغاء الاستبعاد
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Entity Understanding, Bilingual Queries & Source Filter */}
          {searchAnalysis && (
            <div className="p-3.5 rounded-xl bg-surface-subtle hairline text-xs text-ink-secondary space-y-2.5">
              {resolvedEntity && (
                <div className="space-y-2 pb-2 border-b border-border/50">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent-soft text-accent">
                          {resolvedEntity.entityKindLabelAr}
                        </span>
                        <strong className="text-ink text-xs">{resolvedEntity.canonicalAr}</strong>
                        {resolvedEntity.canonicalEn && resolvedEntity.canonicalEn !== resolvedEntity.canonicalAr && (
                          <span className="text-[11px] font-mono text-ink-muted" dir="ltr">
                            ({resolvedEntity.canonicalEn})
                          </span>
                        )}
                        {resolvedEntity.canonicalFr && (
                          <span className="text-[10px] font-mono text-ink-muted" dir="ltr">
                            · FR: {resolvedEntity.canonicalFr}
                          </span>
                        )}
                        {resolvedEntity.historicalPeriod && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-500/15 text-amber-800 dark:text-amber-300 font-medium">
                            {resolvedEntity.historicalPeriod}
                          </span>
                        )}
                        <span className="text-[10px] text-ink-muted">
                          ({resolvedEntity.resolutionSource === 'curated+wikidata'
                            ? 'قاموس موثّق + Wikidata'
                            : resolvedEntity.resolutionSource === 'curated'
                            ? 'قاموس موثّق'
                            : resolvedEntity.resolutionSource === 'wikidata'
                            ? 'Wikidata مباشر'
                            : 'بحث مباشر بالنص'})
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-secondary leading-relaxed">
                        {resolvedEntity.contextAr}
                      </p>
                      {resolvedEntity.disambiguationNoteAr && (
                        <p className="text-[10px] text-ink-muted">
                          ضبط الهوية: {resolvedEntity.disambiguationNoteAr}
                        </p>
                      )}
                      {(resolvedEntity.englishAliases.length > 0 || resolvedEntity.commonsCategories.length > 0) && (
                        <p className="text-[10px] text-ink-muted">
                          صيغ البحث المعتمدة:{' '}
                          <span dir="ltr" className="font-mono">
                            {resolvedEntity.englishAliases.slice(0, 4).join(' · ')}
                          </span>
                          {resolvedEntity.commonsCategories.length > 0 && (
                            <>
                              {' '}| تصنيف الأرشيف:{' '}
                              <span dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-300">
                                {resolvedEntity.commonsCategories.slice(0, 2).join(', ')}
                              </span>
                            </>
                          )}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingEntity((prev) => !prev)}
                      className="px-2.5 py-1 rounded-lg bg-canvas hover:bg-accent-soft text-[11px] font-semibold text-ink hover:text-accent border border-border cursor-pointer shrink-0"
                    >
                      {editingEntity ? 'إلغاء' : 'تعديل الاسم / إعادة البحث'}
                    </button>
                  </div>
                  {editingEntity && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <input
                        type="text"
                        value={entityOverrideDraft}
                        onChange={(e) => setEntityOverrideDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && entityOverrideDraft.trim()) {
                            e.preventDefault();
                            void runSearch(1, false, entityOverrideDraft.trim());
                          }
                        }}
                        placeholder="عدّل اسم الشخصية أو الموضوع لإعادة البحث بدقة..."
                        className="flex-1 min-w-[200px] min-h-[34px] px-3 rounded-lg bg-canvas hairline text-xs text-ink"
                      />
                      <button
                        type="button"
                        disabled={searching || !entityOverrideDraft.trim()}
                        onClick={() => void runSearch(1, false, entityOverrideDraft.trim())}
                        className="min-h-[34px] px-3.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        إعادة البحث بدقة
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    <strong className="text-ink">تحليل البحث:</strong> {searchAnalysis.primaryTopic}
                  </span>
                  {bilingualQueries && (bilingualQueries.ar.length > 0 || bilingualQueries.en.length > 0) && (
                    <span className="text-ink-muted text-[11px]">
                      (عربي: {bilingualQueries.ar.slice(0, 2).join(' · ') || '—'} | EN: {bilingualQueries.en.slice(0, 2).join(' · ') || '—'}
                      {bilingualQueries.fr?.length ? ` | FR: ${bilingualQueries.fr.slice(0, 1).join(' · ')}` : ''})
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="font-semibold text-ink">{displayedResults.length} / {searchResults.length} نتيجة موثّقة</span>
                  {excludedIrrelevantCount > 0 && (
                    <span className="text-rose-700 dark:text-rose-300 font-semibold">
                      استُبعد {excludedIrrelevantCount} غير مرتبط
                    </span>
                  )}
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
              {availableResultSources.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
                  <span className="text-[11px] text-ink-muted">تصفية النتائج حسب المصدر:</span>
                  <button
                    type="button"
                    onClick={() => setResultSourceFilter('all')}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                      resultSourceFilter === 'all' ? 'bg-accent text-white' : 'bg-canvas text-ink-secondary hover:text-ink'
                    }`}
                  >
                    الكل ({searchResults.length})
                  </button>
                  {availableResultSources.map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setResultSourceFilter(src.id)}
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        resultSourceFilter === src.id ? 'bg-accent text-white' : 'bg-canvas text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {src.label} ({src.count})
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Compliant Pinterest Integration Panel */}
          {pinterestHandoff && pinterestHandoff.links.length > 0 && (
            <div className="ios-card p-4 border border-rose-500/20 bg-rose-500/5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-bold text-ink flex flex-wrap items-center gap-1.5">
                    <span>Pinterest — تكامل Trial API ومرجع بصري آمن</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300">
                      {pinterestHandoff.apiMode === 'restricted'
                        ? 'مقيّد (401/403 — لم يتم التجاوز)'
                        : pinterestHandoff.apiMode === 'authorized_pins_only'
                        ? 'دبابيس الحساب المصرّح بها فقط (Trial API)'
                        : 'غير مهيأ / انتقال خارجي (لا كشط غير مصرح)'}
                    </span>
                  </h3>
                  <p className="text-[11px] text-ink-secondary leading-relaxed">
                    {pinterestHandoff.apiStatusNote}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {pinterestHandoff.links.filter((l) => isSafeHttpUrl(l.url)).map((link, idx) => (
                  <a
                    key={idx}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="px-3 py-1.5 rounded-xl bg-canvas hover:bg-rose-500/10 hairline text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-rose-600" />
                    <span>{link.label}</span>
                  </a>
                ))}
              </div>
              <p className="text-[11px] text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{pinterestHandoff.rightsWarning}</span>
              </p>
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
          {displayedResults.length > 0 ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {displayedResults.map((item) => {
                  const rBadge = RIGHTS_LABEL_MAP[item.rightsCategory];
                  const vBadge = item.editorialVerificationStatus
                    ? VERIFICATION_LABEL_MAP[item.editorialVerificationStatus]
                    : null;
                  const importState = cardImportState[item.id];
                  const fiveStateKey = importState?.status || resolveCandidateFiveState(item);
                  const fiveStateMeta = MEDIA_FIVE_STATE_META[fiveStateKey];
                  const safeImgUrl = isSafeHttpUrl(item.thumbUrl) ? item.thumbUrl : isSafeHttpUrl(item.url) ? item.url : '';
                  return (
                    <div
                      key={item.id}
                      className="ios-card overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-surface-subtle overflow-hidden group">
                          {safeImgUrl && (
                            <img
                              src={safeImgUrl}
                              alt={item.alt}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              onClick={() => setLightboxItem(item)}
                              className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setLightboxItem(item)}
                            title="معاينة بالحجم الكامل"
                            className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/65 hover:bg-black/85 text-white cursor-pointer opacity-85 hover:opacity-100"
                            aria-label="معاينة بالحجم الكامل"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                          </button>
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
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${fiveStateMeta.toneClass}`}>
                              {fiveStateMeta.label}
                            </span>
                          </div>
                          {importState?.message && (
                            <p
                              className={`text-[10px] leading-snug ${
                                importState.status === 'imported_verified'
                                  ? 'text-emerald-700 dark:text-emerald-300'
                                  : 'text-rose-700 dark:text-rose-300'
                              }`}
                            >
                              {importState.message}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isSafeHttpUrl(item.licenseUrl) ? (
                              <a
                                href={item.licenseUrl}
                                target="_blank"
                                rel="noreferrer noopener"
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold hover:underline ${rBadge.tone}`}
                              >
                                {item.license}
                              </a>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${rBadge.tone}`}>
                                {item.license}
                              </span>
                            )}
                            {vBadge && (
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${vBadge.tone}`}>
                                {vBadge.label}
                              </span>
                            )}
                            {item.identityStatus === 'verified' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                                هوية موثّقة
                              </span>
                            )}
                            {item.identityStatus === 'likely' && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-700 dark:text-sky-300">
                                مطابقة مرجحة
                              </span>
                            )}
                            <span className="text-[10px] text-ink-muted">
                              تطابق {item.identityConfidence ?? item.matchScore}%
                            </span>
                          </div>
                          {item.entityMatchReason && (
                            <p className="text-[10px] text-ink-muted line-clamp-1">
                              {item.entityMatchReason}
                            </p>
                          )}
                          {item.photographer && (
                            <p className="text-[11px] text-ink-secondary line-clamp-1">
                              المصوّر/المصدر: {item.photographer}
                            </p>
                          )}
                          {item.attributionText && (
                            <p className="text-[10px] text-ink-muted line-clamp-1">
                              {item.attributionText}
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
                          disabled={importingUrl === item.url}
                          onClick={() => void importCandidateToStorage(item)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-900 dark:text-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="جلب الملف فعلياً إلى تخزين المجلة (Supabase Storage) مع فحص SHA-256"
                        >
                          {importingUrl === item.url ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>استيراد إلى مكتبة المساحة</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingUrl === item.url}
                          onClick={() => void saveCandidateToLibrary(item)}
                          className="min-h-[34px] px-2.5 rounded-lg bg-surface-subtle hover:bg-accent-soft text-ink hover:text-accent text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="حفظ مرجع في مكتبة المؤسس"
                        >
                          {savingUrl === item.url ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>مرجع</span>
                        </button>
                        {isSafeHttpUrl(item.originalPageUrl) && (
                          <a
                            href={item.originalPageUrl}
                            target="_blank"
                            rel="noreferrer noopener"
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

              {hasMore && resultSourceFilter === 'all' && (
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
                  ابحث عبر المصادر العالمية المفتوحة والمتاحف والأرشيفات الرسمية
                </p>
                <p className="text-xs text-ink-muted max-w-xl mx-auto leading-relaxed">
                  يبحث المحرك بالتوازي بالعربية والإنجليزية عبر Wikimedia Commons، ويكيبيديا العربية والإنجليزية، Cleveland Museum of Art، V&A، Wellcome Collection، معهد شيكاغو للفنون، Smithsonian، Europeana، NASA، أرشيف الإنترنت، iNaturalist، ويوفر انتقالاً رسمياً آمناً إلى Pinterest مع تحذير واضح للحقوق.
                </p>
              </div>
            )
          )}

          {lowConfidenceResults.length > 0 && (
            <div className="ios-card p-3.5 border border-amber-500/25 bg-amber-500/5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-amber-900 dark:text-amber-200">
                  <strong>نتائج منخفضة الثقة / غير مؤكدة الهوية ({lowConfidenceResults.length}):</strong>{' '}
                  <span className="text-[11px] opacity-85">
                    مفصولة عن النتائج الرئيسية لمنع عرض صور غير مرتبطة — راجعها يدوياً قبل الاعتماد.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLowConfidence((v) => !v)}
                  className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-[11px] font-semibold cursor-pointer"
                >
                  {showLowConfidence ? 'إخفاء' : 'عرض للمراجعة اليدوية'}
                </button>
              </div>
              {showLowConfidence && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {lowConfidenceResults.map((item) => {
                    const safeImgUrl = isSafeHttpUrl(item.thumbUrl) ? item.thumbUrl : isSafeHttpUrl(item.url) ? item.url : '';
                    return (
                      <div key={item.id} className="rounded-xl bg-canvas hairline overflow-hidden flex flex-col justify-between">
                        <div>
                          <div className="relative aspect-[16/10] bg-surface-subtle overflow-hidden">
                            {safeImgUrl && (
                              <img
                                src={safeImgUrl}
                                alt={item.alt}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onClick={() => setLightboxItem(item)}
                                className="w-full h-full object-cover cursor-zoom-in opacity-90"
                              />
                            )}
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px]">
                              {item.sourceName}
                            </span>
                          </div>
                          <div className="p-2.5 space-y-1">
                            <p className="text-[11px] font-semibold text-ink line-clamp-2">{item.title}</p>
                            <p className="text-[10px] text-amber-800 dark:text-amber-300">
                              ثقة منخفضة ({item.identityConfidence ?? item.matchScore}%) — {item.entityMatchReason || 'هوية غير مؤكدة'}
                            </p>
                          </div>
                        </div>
                        <div className="p-2.5 pt-0 flex gap-1.5">
                          {isSafeHttpUrl(item.originalPageUrl) && (
                            <a
                              href={item.originalPageUrl}
                              target="_blank"
                              rel="noreferrer noopener"
                              className="px-2.5 py-1 rounded-lg bg-surface-subtle text-[10px] font-semibold text-ink-secondary hover:text-ink inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>تحقّق من المصدر</span>
                            </a>
                          )}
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
                                toast('تم اختيار الصورة بعد المراجعة اليدوية.', 'info');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-600/90 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              اعتماد يدوياً
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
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
                  <option value="@cf/black-forest-labs/flux-1-schnell">Cloudflare FLUX.1 Schnell (Workers AI — موصى به)</option>
                  <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite Image (سريع / تعديل الصور)</option>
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

            <div className="p-3 rounded-xl bg-surface-subtle text-[11px] text-ink-secondary space-y-2.5">
              <p className="leading-relaxed">
                السياسة البصرية مفعّلة افتراضياً: صور تحريرية رمزية وتجريدية ومعاصرة (خامات، منحوتات، ظلال، انعكاسات، تكوينات فنية) <strong>دون وجوه أو أجساد بشرية</strong> ودون نصوص أو علامات مائية.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-[11px] font-medium text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiAllowHumans}
                    onChange={(e) => setAiAllowHumans(e.target.checked)}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>السماح بظهور أشخاص أو وجوه (عند الطلب الصريح فقط)</span>
                </label>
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
          <RealMediaImportCard
            onImported={(item) => {
              setLibraryItems((prev) => [item, ...prev.filter((i) => i.id !== item.id)]);
            }}
          />
          <div className="ios-card p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `الكل (${libraryItems.length} سجل · ${verifiedStoredCount} مستورد فعلياً)` },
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
                const fiveState = MEDIA_FIVE_STATE_META[resolveLibraryItemFiveState(item)];
                const rightsFive = MEDIA_RIGHTS_FIVE_STATE_META[resolveRightsFiveState(item)];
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
                        <div className="flex flex-wrap gap-1">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${fiveState.toneClass}`}>
                            {fiveState.label}
                          </span>
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${rightsFive.toneClass}`}>
                            {rightsFive.label}
                          </span>
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${badge.tone}`}>
                            {badge.label}
                          </span>
                        </div>
                        {item.contentHash && (
                          <p className="text-[9px] font-mono text-ink-muted" dir="ltr">
                            SHA-256: {item.contentHash.slice(0, 16)}…
                          </p>
                        )}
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
        <div className="space-y-4">
          <div className="ios-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-sm font-bold text-ink">فحص حقيقي ومستقل لكل مصدر صور</p>
                <p className="text-xs text-ink-muted">
                  يعرض هذا الفحص الاستجابة الفعلية لكل واجهة API (الحالة، زمن الاستجابة، رمز HTTP، وعدد النتائج أو سبب التعذّر). تم استبعاد Pexels وUnsplash وإعادة استخدام أغلفة المجلة.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadProviders()}
                disabled={providersLoading}
                className="px-3 py-1.5 rounded-lg admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                {providersLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                <span>تحديث القائمة</span>
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                placeholder="عبارة الاختبار (مثال: Baghdad Iraq أو الجواهري)..."
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-canvas hairline text-xs text-ink"
              />
              <button
                type="button"
                disabled={testingProviders}
                onClick={() => void runLiveProviderTest()}
                className="min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {testingProviders ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
                <span>{testingProviders ? 'جارٍ اختبار المصادر...' : 'اختبار جميع المصادر فعلياً'}</span>
              </button>
            </div>
            {providerTestSummary && (
              <div className="flex flex-wrap items-center gap-2 text-[11px] pt-1">
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
                  متصل ويعمل: {providerTestSummary.connected}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold">
                  انتقال خارجي: {providerTestSummary.externalHandoff}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold">
                  يحتاج مفتاح: {providerTestSummary.keyRequired}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-orange-500/15 text-orange-800 dark:text-orange-300 font-semibold">
                  مقيّد (429): {providerTestSummary.rateLimited}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 font-semibold">
                  غير متاح/محظور: {providerTestSummary.unreachable}
                </span>
                {lastTestedAt && (
                  <span className="text-ink-muted mr-auto">
                    آخر اختبار: {new Date(lastTestedAt).toLocaleTimeString('ar-IQ')}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {providers.map((p) => {
              const sBadge = p.statusKind ? PROVIDER_STATUS_MAP[p.statusKind] : null;
              return (
                <div key={p.id} className="ios-card p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-ink">{p.label}</p>
                      <p className="text-[10px] text-ink-muted font-mono" dir="ltr">
                        {p.id}
                        {typeof p.httpStatus === 'number' ? ` · HTTP ${p.httpStatus}` : ''}
                        {typeof p.latencyMs === 'number' ? ` · ${p.latencyMs}ms` : ''}
                        {typeof p.count === 'number' ? ` · ${p.count} results` : ''}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        sBadge
                          ? sBadge.tone
                          : p.configured
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {sBadge
                        ? sBadge.label
                        : p.configured
                        ? p.category === 'open_no_key'
                          ? 'مفتوح بدون مفتاح'
                          : 'مفعّل بمفتاح'
                        : 'بانتظار مفتاح API'}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary leading-relaxed">{p.description}</p>
                  {p.rightsNote && (
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">{p.rightsNote}</p>
                  )}
                  {p.requiresEnvKeys.length > 0 && (
                    <p className="text-[11px] text-ink-muted font-mono" dir="ltr">
                      المفتاح المطلوب: {p.requiresEnvKeys.join(' , ')}
                    </p>
                  )}
                  {p.error && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-300">{p.error}</p>
                  )}
                  {isSafeHttpUrl(p.externalSearchUrl) && (
                    <a
                      href={p.externalSearchUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 text-[11px] text-accent hover:underline"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>فتح البحث المباشر في المصدر</span>
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-size Lightbox Preview Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          dir="rtl"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="w-full max-w-4xl rounded-2xl bg-surface overflow-hidden shadow-2xl my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 p-3 sm:p-4 border-b border-border/50">
              <p className="text-sm font-bold text-ink line-clamp-1">{lightboxItem.title}</p>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                className="p-1.5 rounded-full bg-surface-subtle hover:bg-accent-soft text-ink cursor-pointer"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black/90 flex items-center justify-center max-h-[60vh] overflow-hidden">
              {isSafeHttpUrl(lightboxItem.url) && (
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.alt}
                  referrerPolicy="no-referrer"
                  className="max-h-[60vh] w-auto object-contain"
                />
              )}
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-surface-subtle text-ink font-semibold">
                  {lightboxItem.sourceName}
                </span>
                {(lightboxItem.width || lightboxItem.height) && (
                  <span className="px-2 py-0.5 rounded-full bg-surface-subtle text-ink-secondary font-mono">
                    {lightboxItem.width || '?'} × {lightboxItem.height || '?'} px
                  </span>
                )}
                {isSafeHttpUrl(lightboxItem.licenseUrl) ? (
                  <a
                    href={lightboxItem.licenseUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`px-2 py-0.5 rounded-full font-semibold hover:underline ${RIGHTS_LABEL_MAP[lightboxItem.rightsCategory].tone}`}
                  >
                    {lightboxItem.license}
                  </a>
                ) : (
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${RIGHTS_LABEL_MAP[lightboxItem.rightsCategory].tone}`}>
                    {lightboxItem.license}
                  </span>
                )}
                {lightboxItem.editorialVerificationStatus && (
                  <span className={`px-2 py-0.5 rounded-full font-semibold ${VERIFICATION_LABEL_MAP[lightboxItem.editorialVerificationStatus].tone}`}>
                    {VERIFICATION_LABEL_MAP[lightboxItem.editorialVerificationStatus].label}
                  </span>
                )}
              </div>
              {lightboxItem.photographer && (
                <p className="text-ink-secondary">
                  <strong>المصوّر / الجهة:</strong> {lightboxItem.photographer}
                </p>
              )}
              {lightboxItem.attributionText && (
                <p className="text-ink-secondary">
                  <strong>الإسناد:</strong> {lightboxItem.attributionText}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-2">
                {onSelectImage && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectImage({
                        url: lightboxItem.url,
                        alt: lightboxItem.alt,
                        caption: lightboxItem.caption || lightboxItem.title,
                        license: lightboxItem.license,
                        attribution: lightboxItem.attributionText,
                        rightsCategory: lightboxItem.rightsCategory,
                        sourceName: lightboxItem.sourceName,
                        width: lightboxItem.width,
                        height: lightboxItem.height,
                      });
                      setLightboxItem(null);
                      toast('تم اختيار الصورة مع بياناتها وحقوقها.', 'success');
                    }}
                    className="min-h-[36px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>اعتماد هذه الصورة</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = lightboxItem;
                    setLightboxItem(null);
                    setEditorTarget({
                      url: target.url,
                      title: target.title,
                      rightsCategory: target.rightsCategory,
                      sourceName: target.sourceName,
                      license: target.license,
                      attributionText: target.attributionText,
                      sourceType: 'external_search',
                      provider: target.provider,
                      sourcePageUrl: target.originalPageUrl,
                      photographer: target.photographer,
                    });
                  }}
                  className="min-h-[36px] px-3.5 rounded-xl admin-glass-subtle-btn font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  <span>تحرير</span>
                </button>
                <button
                  type="button"
                  onClick={() => void saveCandidateToLibrary(lightboxItem)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-surface-subtle hover:bg-accent-soft text-ink font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>حفظ في المكتبة</span>
                </button>
                {isSafeHttpUrl(lightboxItem.originalPageUrl) && (
                  <a
                    href={lightboxItem.originalPageUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="min-h-[36px] px-3.5 rounded-xl bg-surface-subtle hover:bg-accent-soft text-ink font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>الصفحة الأصلية</span>
                  </a>
                )}
              </div>
            </div>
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
