import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Film,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError, STORAGE_BUCKETS } from '../../lib/supabase';
import {
  deleteVideo,
  saveVideo,
  uploadMediaFileWithProgress,
} from '../../services/adminService';
import { formatArabicDate, getEmbedUrl, sanitizeUrl } from '../../lib/utils';
import { normalizeAsciiSlug } from '../../lib/articleFormatting';
import {
  detectMediaDurationSeconds,
  detectVideoProvider,
  formatFileSize,
  formatSecondsToTimecode,
  isVimeoPageUrl,
  isYouTubePageUrl,
  validateVideoFile,
  validateYouTubeEmbedUrl,
  type VideoSourceKind,
} from '../../lib/mediaHelpers';
import {
  buildDraftKey,
  deleteDraft,
  loadDraft,
  saveDraft,
  shouldRestoreDraft,
} from '../../lib/draftStorage';
import { DraftStatusBar, type DraftSaveState } from '../ui/DraftStatusBar';
import { EmptyState } from '../ui/EmptyState';
import type { Category, VideoItem } from '../../types/database';

export type VideosManagerMode = 'all' | 'new' | 'published' | 'drafts';

interface VideosManagerProps {
  videos: VideoItem[];
  categories: Category[];
  currentUserId: string;
  initialMode?: VideosManagerMode;
  onRefresh: () => Promise<void>;
  onConfirm: (cfg: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
}

interface VideoDraftData {
  savedVideoId?: string | null;
  savedSlug?: string | null;
  title: string;
  description: string;
  sourceKind: VideoSourceKind;
  videoUrl: string;
  videoFileName: string;
  videoFileSize: number;
  coverUrl: string;
  coverAltLocal: string;
  coverCaptionLocal: string;
  categoryId: string;
  publishedAt: string;
  durationSec: string;
  isPublished: boolean;
  slug: string;
  seoTitleLocal: string;
  metaDescriptionLocal: string;
  keywordsLocal: string;
}

interface UploadProgressState {
  active: boolean;
  percent: number;
  loaded: number;
  total: number;
  fileName: string;
  fileSize: number;
  error: string | null;
}

const INITIAL_UPLOAD_STATE: UploadProgressState = {
  active: false,
  percent: 0,
  loaded: 0,
  total: 0,
  fileName: '',
  fileSize: 0,
  error: null,
};

function toDateTimeLocal(iso?: string | null): string {
  if (!iso) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
      now.getHours()
    )}:${pad(now.getMinutes())}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDateTimeLocal(localVal: string): string | undefined {
  if (!localVal.trim()) return undefined;
  const d = new Date(localVal);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString();
}

function isVideoDraftMeaningful(d: VideoDraftData): boolean {
  return Boolean(
    d.title.trim() ||
      d.description.trim() ||
      d.videoUrl.trim() ||
      d.coverUrl.trim() ||
      d.seoTitleLocal.trim() ||
      d.metaDescriptionLocal.trim()
  );
}

function providerLabel(provider?: VideoItem['embed_provider']): string {
  switch (provider) {
    case 'youtube':
      return 'YouTube';
    case 'vimeo':
      return 'Vimeo';
    case 'storage':
      return 'فيديو مرفوع';
    default:
      return 'رابط مباشر';
  }
}

export function VideosManager({
  videos,
  categories,
  currentUserId,
  initialMode = 'all',
  onRefresh,
  onConfirm,
}: VideosManagerProps) {
  const { toast } = useToast();
  const [listFilter, setListFilter] = useState<'all' | 'published' | 'drafts'>(
    initialMode === 'published' ? 'published' : initialMode === 'drafts' ? 'drafts' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const [formOpen, setFormOpen] = useState(initialMode === 'new');
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [savedVideoId, setSavedVideoId] = useState<string | null>(null);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [editingServerUpdatedAt, setEditingServerUpdatedAt] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sourceKind, setSourceKind] = useState<VideoSourceKind>('youtube');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoFileName, setVideoFileName] = useState('');
  const [videoFileSize, setVideoFileSize] = useState(0);
  const [coverUrl, setCoverUrl] = useState('');
  const [coverAltLocal, setCoverAltLocal] = useState('');
  const [coverCaptionLocal, setCoverCaptionLocal] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [publishedAt, setPublishedAt] = useState(toDateTimeLocal());
  const [durationSec, setDurationSec] = useState('0');
  const [isPublished, setIsPublished] = useState(false);

  // SEO fields (slug persisted in DB; rest local-draft-only due to schema)
  const [seoOpen, setSeoOpen] = useState(false);
  const [slug, setSlug] = useState('');
  const [seoTitleLocal, setSeoTitleLocal] = useState('');
  const [metaDescLocal, setMetaDescLocal] = useState('');
  const [keywordsLocal, setKeywordsLocal] = useState('');

  // Uploads & retry refs
  const [videoUpload, setVideoUpload] = useState<UploadProgressState>(INITIAL_UPLOAD_STATE);
  const [coverUpload, setCoverUpload] = useState<UploadProgressState>(INITIAL_UPLOAD_STATE);
  const pendingVideoRetryFileRef = useRef<File | null>(null);
  const pendingCoverRetryFileRef = useRef<File | null>(null);
  const [videoPreviewError, setVideoPreviewError] = useState<string | null>(null);

  const [previewMode, setPreviewMode] = useState(false);
  const [lastSavedInfo, setLastSavedInfo] = useState<{
    title: string;
    slug: string;
    isPublished: boolean;
  } | null>(null);

  // Draft autosave state
  const [draftSaveState, setDraftSaveState] = useState<DraftSaveState>('idle');
  const [draftLastSavedAt, setDraftLastSavedAt] = useState<number | null>(null);
  const [draftRestoredAt, setDraftRestoredAt] = useState<number | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const draftHydratedRef = useRef(false);
  const autosaveTimerRef = useRef<number | null>(null);

  const activeDraftRecordId = savedVideoId || editingVideoId || 'new';
  const activeDraftKey = useMemo(
    () => buildDraftKey('video', currentUserId, activeDraftRecordId),
    [currentUserId, activeDraftRecordId]
  );

  // Sync mode when sidebar tab changes
  useEffect(() => {
    if (initialMode === 'published') {
      setListFilter('published');
      setFormOpen(false);
    } else if (initialMode === 'drafts') {
      setListFilter('drafts');
      setFormOpen(false);
    } else if (initialMode === 'new') {
      setListFilter('all');
      openNewVideo();
    } else {
      setListFilter('all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  // Restore local draft when editor opens
  useEffect(() => {
    if (!formOpen) {
      draftHydratedRef.current = false;
      return;
    }

    let cancelled = false;
    draftHydratedRef.current = false;
    const isNew = !editingVideoId;
    const keyToLoad = buildDraftKey('video', currentUserId, editingVideoId || 'new');

    loadDraft<VideoDraftData>(keyToLoad).then((stored) => {
      if (cancelled) return;
      if (
        stored &&
        isVideoDraftMeaningful(stored.data) &&
        shouldRestoreDraft(stored.savedAt, isNew, editingServerUpdatedAt)
      ) {
        const d = stored.data;
        if (d.savedVideoId) setSavedVideoId(d.savedVideoId);
        if (d.savedSlug) setSavedSlug(d.savedSlug);
        setTitle(d.title || '');
        setDescription(d.description || '');
        setSourceKind(d.sourceKind || detectVideoProvider(d.videoUrl));
        setVideoUrl(d.videoUrl || '');
        setVideoFileName(d.videoFileName || '');
        setVideoFileSize(d.videoFileSize || 0);
        setCoverUrl(d.coverUrl || '');
        setCoverAltLocal(d.coverAltLocal || '');
        setCoverCaptionLocal(d.coverCaptionLocal || '');
        setCategoryId(d.categoryId || '');
        setPublishedAt(d.publishedAt || toDateTimeLocal());
        setDurationSec(d.durationSec || '0');
        setIsPublished(Boolean(d.isPublished));
        setSlug(d.slug || '');
        setSeoTitleLocal(d.seoTitleLocal || '');
        setMetaDescLocal(d.metaDescriptionLocal || '');
        setKeywordsLocal(d.keywordsLocal || '');
        setDraftRestoredAt(stored.savedAt);
        setDraftLastSavedAt(stored.savedAt);
        setDraftSaveState('saved');
        setHasLocalDraft(true);
      } else {
        setDraftRestoredAt(null);
        setDraftLastSavedAt(null);
        setDraftSaveState('idle');
        setHasLocalDraft(false);
      }
      draftHydratedRef.current = true;
    });

    return () => {
      cancelled = true;
    };
  }, [formOpen, editingVideoId, currentUserId, editingServerUpdatedAt]);

  // Autosave draft into IndexedDB
  useEffect(() => {
    if (!formOpen || !draftHydratedRef.current) return;
    const data: VideoDraftData = {
      savedVideoId,
      savedSlug,
      title,
      description,
      sourceKind,
      videoUrl,
      videoFileName,
      videoFileSize,
      coverUrl,
      coverAltLocal,
      coverCaptionLocal,
      categoryId,
      publishedAt,
      durationSec,
      isPublished,
      slug,
      seoTitleLocal,
      metaDescriptionLocal: metaDescLocal,
      keywordsLocal,
    };
    if (!isVideoDraftMeaningful(data)) return;

    setDraftSaveState('saving');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(async () => {
      const savedAt = Date.now();
      const ok = await saveDraft<VideoDraftData>({
        key: activeDraftKey,
        scope: 'video',
        ownerId: currentUserId,
        recordId: activeDraftRecordId,
        savedAt,
        baseUpdatedAt: editingServerUpdatedAt,
        data,
      });
      if (ok) {
        setDraftSaveState('saved');
        setDraftLastSavedAt(savedAt);
        setHasLocalDraft(true);
      } else {
        setDraftSaveState('unavailable');
      }
    }, 600);

    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [
    formOpen,
    savedVideoId,
    savedSlug,
    title,
    description,
    sourceKind,
    videoUrl,
    videoFileName,
    videoFileSize,
    coverUrl,
    coverAltLocal,
    coverCaptionLocal,
    categoryId,
    publishedAt,
    durationSec,
    isPublished,
    slug,
    seoTitleLocal,
    metaDescLocal,
    keywordsLocal,
    activeDraftKey,
    activeDraftRecordId,
    currentUserId,
    editingServerUpdatedAt,
  ]);

  const clearFields = () => {
    setEditingVideoId(null);
    setSavedVideoId(null);
    setSavedSlug(null);
    setEditingServerUpdatedAt(null);
    setTitle('');
    setDescription('');
    setSourceKind('youtube');
    setVideoUrl('');
    setVideoFileName('');
    setVideoFileSize(0);
    setCoverUrl('');
    setCoverAltLocal('');
    setCoverCaptionLocal('');
    setCategoryId('');
    setPublishedAt(toDateTimeLocal());
    setDurationSec('0');
    setIsPublished(false);
    setSlug('');
    setSeoTitleLocal('');
    setMetaDescLocal('');
    setKeywordsLocal('');
    setVideoUpload(INITIAL_UPLOAD_STATE);
    setCoverUpload(INITIAL_UPLOAD_STATE);
    pendingVideoRetryFileRef.current = null;
    pendingCoverRetryFileRef.current = null;
    setVideoPreviewError(null);
    setPreviewMode(false);
    setSeoOpen(false);
    setDraftSaveState('idle');
    setDraftLastSavedAt(null);
    setDraftRestoredAt(null);
    setHasLocalDraft(false);
  };

  const openNewVideo = () => {
    clearFields();
    setLastSavedInfo(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    clearFields();
  };

  const startEditVideo = (v: VideoItem) => {
    clearFields();
    setLastSavedInfo(null);
    setEditingVideoId(v.id);
    setSavedVideoId(v.id);
    setSavedSlug(v.slug);
    setEditingServerUpdatedAt(v.published_at || null);
    setTitle(v.title);
    setDescription(v.description || '');
    const provider = v.embed_provider || detectVideoProvider(v.video_url);
    setSourceKind(provider === 'storage' ? 'upload' : provider);
    setVideoUrl(v.video_url);
    setCoverUrl(v.cover_image_url || '');
    setCategoryId(v.category_id || '');
    setPublishedAt(toDateTimeLocal(v.published_at));
    setDurationSec(String(v.duration_seconds || 0));
    setIsPublished(v.is_published);
    setSlug(v.slug || '');
    setFormOpen(true);
  };

  const handleDiscardLocalDraft = async () => {
    await deleteDraft(activeDraftKey);
    if (savedVideoId) {
      await deleteDraft(buildDraftKey('video', currentUserId, 'new'));
    }
    setDraftRestoredAt(null);
    setDraftLastSavedAt(null);
    setDraftSaveState('idle');
    setHasLocalDraft(false);
    toast('تم حذف المسودة المحلية فقط دون حذف أي ملفات مرفوعة من التخزين.', 'info');
  };

  // Real progress video upload
  const performVideoUpload = async (file: File) => {
    if (videoUpload.active) return;
    const errMsg = validateVideoFile(file);
    if (errMsg) {
      setVideoUpload({ ...INITIAL_UPLOAD_STATE, error: errMsg });
      toast(errMsg, 'error');
      return;
    }
    pendingVideoRetryFileRef.current = file;
    setVideoPreviewError(null);
    setVideoUpload({
      active: true,
      percent: 0,
      loaded: 0,
      total: file.size,
      fileName: file.name,
      fileSize: file.size,
      error: null,
    });
    try {
      const detectedSeconds = await detectMediaDurationSeconds(file, 'video');
      const asset = await uploadMediaFileWithProgress(
        STORAGE_BUCKETS.videos,
        file,
        currentUserId,
        'videos',
        title || file.name,
        (percent, loaded, total) => {
          setVideoUpload((prev) => ({ ...prev, percent, loaded, total }));
        }
      );
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) throw new Error('لم يُرجع التخزين رابطاً صالحاً للفيديو.');
      pendingVideoRetryFileRef.current = null;
      setVideoUrl(uploadedUrl);
      setSourceKind('upload');
      setVideoFileName(file.name);
      setVideoFileSize(file.size);
      if (detectedSeconds > 0) {
        setDurationSec(String(detectedSeconds));
      }
      setVideoUpload({
        active: false,
        percent: 100,
        loaded: file.size,
        total: file.size,
        fileName: file.name,
        fileSize: file.size,
        error: null,
      });
      toast(
        detectedSeconds > 0
          ? `تم رفع الفيديو والتحقق منه (${formatSecondsToTimecode(detectedSeconds)}).`
          : 'تم رفع الفيديو والتحقق من حفظه بنجاح.',
        'success'
      );
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع الفيديو إلى التخزين.');
      setVideoUpload((prev) => ({ ...prev, active: false, error: msg }));
      toast(msg, 'error');
    }
  };

  const handleVideoInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void performVideoUpload(file);
  };

  const performCoverUpload = async (file: File) => {
    if (coverUpload.active) return;
    pendingCoverRetryFileRef.current = file;
    setCoverUpload({
      active: true,
      percent: 0,
      loaded: 0,
      total: file.size,
      fileName: file.name,
      fileSize: file.size,
      error: null,
    });
    try {
      const asset = await uploadMediaFileWithProgress(
        STORAGE_BUCKETS.videoCovers,
        file,
        currentUserId,
        'covers',
        coverAltLocal || title || 'video-cover',
        (percent, loaded, total) => {
          setCoverUpload((prev) => ({ ...prev, percent, loaded, total }));
        }
      );
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) throw new Error('لم يُرجع التخزين رابطاً صالحاً لصورة الغلاف.');
      pendingCoverRetryFileRef.current = null;
      setCoverUrl(uploadedUrl);
      setCoverUpload({
        active: false,
        percent: 100,
        loaded: file.size,
        total: file.size,
        fileName: file.name,
        fileSize: file.size,
        error: null,
      });
      toast('تم رفع صورة الغلاف بنجاح.', 'success');
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع صورة الغلاف.');
      setCoverUpload((prev) => ({ ...prev, active: false, error: msg }));
      toast(msg, 'error');
    }
  };

  const handleCoverInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void performCoverUpload(file);
  };

  // Validate current URL against selected source mode
  const urlValidationError = useMemo(() => {
    if (!videoUrl.trim()) return null;
    if (sourceKind === 'youtube') return validateYouTubeEmbedUrl(videoUrl);
    if (sourceKind === 'vimeo') {
      const safe = sanitizeUrl(videoUrl);
      if (!safe || !isVimeoPageUrl(safe)) {
        return 'أدخل رابط فيديو Vimeo صالحاً يبدأ بـ https://vimeo.com/...';
      }
      if (!getEmbedUrl(safe, 'vimeo')) {
        return 'تعذّر استخراج معرّف الفيديو من رابط Vimeo.';
      }
      return null;
    }
    if (sourceKind === 'direct') {
      const safe = sanitizeUrl(videoUrl);
      if (!safe) return 'رابط الفيديو غير صالح. استخدم https:// أو http://.';
      if (isYouTubePageUrl(safe)) {
        return 'هذا رابط YouTube وليس ملف فيديو مباشر. اختر تبويب «تضمين YouTube رسمي».';
      }
      if (isVimeoPageUrl(safe)) {
        return 'هذا رابط Vimeo وليس ملف فيديو مباشر. اختر تبويب «Vimeo».';
      }
    }
    return null;
  }, [sourceKind, videoUrl]);

  const submitVideo = async (targetPublished: boolean) => {
    if (busy || videoUpload.active || coverUpload.active) return;
    if (!title.trim()) {
      toast('يرجى إدخال عنوان الفيديو.', 'error');
      return;
    }
    if (!videoUrl.trim()) {
      toast('يرجى رفع ملف فيديو أو إدخال رابط فيديو صالح.', 'error');
      return;
    }
    const safeUrl = sanitizeUrl(videoUrl);
    if (!safeUrl) {
      toast('رابط الفيديو غير صالح.', 'error');
      return;
    }
    if (urlValidationError) {
      toast(urlValidationError, 'error');
      return;
    }

    const dbProvider: VideoItem['embed_provider'] =
      sourceKind === 'upload' ? 'storage' : sourceKind;

    setBusy(true);
    try {
      const wasNew = !savedVideoId && !editingVideoId;
      const cleanSlug = slug.trim() ? normalizeAsciiSlug(slug) : undefined;
      const saved = await saveVideo(
        {
          id: savedVideoId || editingVideoId || undefined,
          slug: cleanSlug,
          title,
          description,
          cover_image_url: coverUrl || null,
          video_url: safeUrl,
          embed_provider: dbProvider,
          category_id: categoryId || null,
          duration_seconds: Number(durationSec) || 0,
          published_at: fromDateTimeLocal(publishedAt),
          is_published: targetPublished,
        },
        currentUserId
      );

      // Anti-duplicate rollover
      setSavedVideoId(saved.id);
      setEditingVideoId(saved.id);
      setSavedSlug(saved.slug);
      setSlug(saved.slug);
      setIsPublished(saved.is_published);
      setEditingServerUpdatedAt(saved.published_at || new Date().toISOString());

      if (wasNew) {
        await deleteDraft(buildDraftKey('video', currentUserId, 'new'));
      }

      const hasLocalOnlyExtras = Boolean(
        seoTitleLocal.trim() ||
          metaDescLocal.trim() ||
          keywordsLocal.trim() ||
          coverAltLocal.trim() ||
          coverCaptionLocal.trim()
      );
      if (!hasLocalOnlyExtras) {
        await deleteDraft(buildDraftKey('video', currentUserId, saved.id));
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
      }

      setLastSavedInfo({
        title: saved.title,
        slug: saved.slug,
        isPublished: saved.is_published,
      });

      toast(
        saved.is_published
          ? 'تم حفظ ونشر الفيديو بنجاح.'
          : 'تم حفظ الفيديو كمسودة في قاعدة البيانات بنجاح.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ الفيديو.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyVideoUrl = async (targetSlug: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/video/${targetSlug}`);
      toast('تم نسخ رابط الفيديو المباشر.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  const publishedCount = videos.filter((v) => v.is_published).length;
  const draftsCount = videos.filter((v) => !v.is_published).length;

  const filteredVideos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return videos.filter((v) => {
      if (listFilter === 'published' && !v.is_published) return false;
      if (listFilter === 'drafts' && v.is_published) return false;
      if (q) {
        const hay = `${v.title} ${v.description ?? ''} ${v.category?.name_ar ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [videos, listFilter, searchQuery]);

  const safePreviewUrl = sanitizeUrl(videoUrl);
  const embedPreviewUrl =
    sourceKind === 'youtube' && safePreviewUrl
      ? getEmbedUrl(safePreviewUrl, 'youtube')
      : sourceKind === 'vimeo' && safePreviewUrl
      ? getEmbedUrl(safePreviewUrl, 'vimeo')
      : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="ios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg font-bold text-ink">إدارة المرئيات والفيديو</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            رفع فيديوهات MP4 / WebM / MOV إلى حاوية Supabase الحالية (
            <span dir="ltr">videos</span> حتى 200MB) أو تضمين YouTube و Vimeo الرسمي أو رابط فيديو مباشر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/videos"
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>صفحة المرئيات</span>
          </Link>
          <button
            type="button"
            onClick={openNewVideo}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة فيديو</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      {!formOpen && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
            {(
              [
                { id: 'all', label: `الكل (${videos.length})` },
                { id: 'published', label: `المنشورة (${publishedCount})` },
                { id: 'drafts', label: `المسودات (${draftsCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListFilter(f.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                  listFilter === f.id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث في المرئيات..."
              className="w-full min-h-[36px] pr-9 pl-3 rounded-full bg-surface hairline text-xs text-ink outline-none focus:border-accent"
            />
          </div>
        </div>
      )}

      {/* Video Editor */}
      {formOpen && (
        <div className="ios-card p-5 space-y-5 animate-soft-enter">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b">
            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-ink">
                {savedVideoId || editingVideoId ? 'تعديل الفيديو' : 'إضافة فيديو جديد'}
              </h3>
              <p className="text-[11px] text-ink-muted">
                {isPublished ? 'الحالة الحالية: منشور للزوار' : 'الحالة الحالية: مسودة خاصة (لا يظهر للزوار)'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode((p) => !p)}
                className={`ios-tap min-h-[36px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  previewMode
                    ? 'bg-accent text-white'
                    : 'bg-surface-subtle text-ink hover:text-accent'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{previewMode ? 'العودة للتحرير' : 'معاينة قبل النشر'}</span>
              </button>
              <button
                type="button"
                onClick={closeForm}
                className="p-2 rounded-full text-ink-muted hover:text-ink bg-surface-subtle cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <DraftStatusBar
            saveState={draftSaveState}
            lastSavedAt={draftLastSavedAt}
            restoredFromAt={draftRestoredAt}
            hasLocalDraft={hasLocalDraft}
            onDiscardDraft={handleDiscardLocalDraft}
          />

          {lastSavedInfo && (
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lastSavedInfo.isPublished
                    ? `تم نشر «${lastSavedInfo.title}» وهو متاح الآن للزوار.`
                    : `تم حفظ «${lastSavedInfo.title}» كمسودة في قاعدة البيانات.`}
                </span>
              </div>
              {lastSavedInfo.isPublished && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyVideoUrl(lastSavedInfo.slug)}
                    className="min-h-[32px] px-3 rounded-full bg-surface text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer hairline"
                  >
                    <Copy className="w-3 h-3" />
                    <span>نسخ الرابط</span>
                  </button>
                  <Link
                    to={`/video/${lastSavedInfo.slug}`}
                    className="min-h-[32px] px-3.5 rounded-full bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>فتح صفحة الفيديو</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {previewMode ? (
            <div className="p-5 rounded-2xl bg-canvas hairline space-y-4">
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
                {embedPreviewUrl ? (
                  <iframe
                    src={embedPreviewUrl}
                    title={title || 'معاينة الفيديو'}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : safePreviewUrl ? (
                  <video
                    controls
                    playsInline
                    poster={coverUrl || undefined}
                    src={safePreviewUrl}
                    className="w-full h-full object-contain"
                    preload="metadata"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-white/60 text-xs">
                    لم يُضف فيديو أو رابط تضمين بعد
                  </div>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                  <span>{providerLabel(sourceKind === 'upload' ? 'storage' : sourceKind)}</span>
                  {categoryId && (
                    <span>
                      · {categories.find((c) => c.id === categoryId)?.name_ar || 'تصنيف'}
                    </span>
                  )}
                  {Number(durationSec) > 0 && (
                    <span>· {formatSecondsToTimecode(Number(durationSec))}</span>
                  )}
                </div>
                <h4 className="text-xl font-bold text-ink">{title || 'عنوان الفيديو'}</h4>
                <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
                  {description || 'وصف الفيديو يظهر هنا.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-medium text-ink-muted">عنوان الفيديو *</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="أدخل عنوان الفيديو"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">التصنيف / القسم</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="">بدون قسم</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_ar}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">تاريخ ووقت النشر</label>
                  <input
                    type="datetime-local"
                    value={publishedAt}
                    onChange={(e) => setPublishedAt(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">
                    مدة الفيديو بالثواني (تُملأ تلقائياً عند الرفع)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      value={durationSec}
                      onChange={(e) => setDurationSec(e.target.value)}
                      className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                    <span className="px-3 py-2 rounded-xl bg-surface-subtle text-xs font-semibold tabular-nums text-ink-secondary shrink-0">
                      {formatSecondsToTimecode(Number(durationSec) || 0)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">وصف الفيديو</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="وصف مختصر لمحتوى الفيديو..."
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
                />
              </div>

              {/* Video Source Switcher */}
              <div className="p-4 rounded-2xl bg-canvas hairline space-y-4">
                <h4 className="text-xs font-bold text-ink">مصدر الفيديو</h4>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      { id: 'upload', label: 'رفع من الجهاز', icon: Upload },
                      { id: 'youtube', label: 'YouTube رسمي', icon: Youtube },
                      { id: 'vimeo', label: 'Vimeo رسمي', icon: Film },
                      { id: 'direct', label: 'رابط مباشر', icon: Link2 },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = sourceKind === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setSourceKind(mode.id);
                          setVideoPreviewError(null);
                        }}
                        className={`ios-tap min-h-[42px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer border transition-colors ${
                          active
                            ? 'bg-accent text-white border-accent'
                            : 'bg-surface text-ink-secondary border-divider hover:text-ink'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{mode.label}</span>
                      </button>
                    );
                  })}
                </div>

                {sourceKind === 'upload' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-ink-muted">
                        الصيغ المعتمدة في الحاوية الحالية: MP4 / WebM / MOV (حتى 200MB).
                      </span>
                      <label
                        className={`ios-tap min-h-[42px] px-5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                          videoUpload.active ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="w-4 h-4" />
                        <span>
                          {videoUpload.active
                            ? `جارٍ الرفع... ${videoUpload.percent}%`
                            : videoUrl
                            ? 'استبدال الفيديو'
                            : 'رفع ملف فيديو من الجهاز'}
                        </span>
                        <input
                          type="file"
                          accept=".mp4,.webm,.mov,video/mp4,video/webm,video/quicktime"
                          onChange={handleVideoInput}
                          disabled={videoUpload.active}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {videoUpload.active && (
                      <div className="p-3 rounded-xl bg-surface hairline space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink truncate">{videoUpload.fileName}</span>
                          <span className="font-bold text-accent tabular-nums">
                            {videoUpload.percent}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                          <div
                            className="h-full bg-accent transition-all duration-150"
                            style={{ width: `${videoUpload.percent}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          {formatFileSize(videoUpload.loaded)} من {formatFileSize(videoUpload.total)}
                        </p>
                      </div>
                    )}

                    {videoUpload.error && (
                      <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/5 space-y-2">
                        <p className="text-xs text-red-700 dark:text-red-300">{videoUpload.error}</p>
                        {pendingVideoRetryFileRef.current && (
                          <button
                            type="button"
                            onClick={() => {
                              if (pendingVideoRetryFileRef.current) {
                                void performVideoUpload(pendingVideoRetryFileRef.current);
                              }
                            }}
                            className="min-h-[34px] px-3.5 rounded-full bg-red-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>إعادة محاولة الرفع</span>
                          </button>
                        )}
                      </div>
                    )}

                    {safePreviewUrl && !isYouTubePageUrl(safePreviewUrl) && !isVimeoPageUrl(safePreviewUrl) && (
                      <div className="p-3.5 rounded-xl bg-surface hairline space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="font-semibold text-ink truncate">
                              {videoFileName || 'فيديو مرتبط بهذه المادة'}
                            </span>
                            {videoFileSize > 0 && (
                              <span className="text-[11px] text-ink-muted">
                                ({formatFileSize(videoFileSize)})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setVideoUrl('');
                              setVideoFileName('');
                              setVideoFileSize(0);
                              toast('تم فك ربط الفيديو (يبقى الملف محفوظاً في التخزين).', 'info');
                            }}
                            className="text-xs text-red-600 hover:underline cursor-pointer"
                          >
                            إزالة الربط
                          </button>
                        </div>
                        <video
                          controls
                          playsInline
                          src={safePreviewUrl}
                          poster={coverUrl || undefined}
                          className="w-full max-h-72 rounded-xl bg-black"
                          preload="metadata"
                          onError={() =>
                            setVideoPreviewError('تعذّر تحميل معاينة الفيديو في المتصفح.')
                          }
                        />
                        {videoPreviewError && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">
                            {videoPreviewError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {sourceKind !== 'upload' && (
                  <div className="space-y-3">
                    <input
                      type="url"
                      dir="ltr"
                      value={videoUrl}
                      onChange={(e) => {
                        setVideoUrl(e.target.value);
                        setVideoPreviewError(null);
                      }}
                      placeholder={
                        sourceKind === 'youtube'
                          ? 'https://www.youtube.com/watch?v=... أو https://youtu.be/...'
                          : sourceKind === 'vimeo'
                          ? 'https://vimeo.com/123456789'
                          : 'https://example.com/video.mp4'
                      }
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none focus:border-accent"
                    />
                    {urlValidationError && (
                      <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{urlValidationError}</span>
                      </div>
                    )}
                    {!urlValidationError && embedPreviewUrl && (
                      <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                        <iframe
                          src={embedPreviewUrl}
                          title="معاينة التضمين"
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      </div>
                    )}
                    {!urlValidationError && sourceKind === 'direct' && safePreviewUrl && (
                      <video
                        controls
                        playsInline
                        src={safePreviewUrl}
                        poster={coverUrl || undefined}
                        className="w-full max-h-72 rounded-xl bg-black"
                        preload="metadata"
                        onError={() =>
                          setVideoPreviewError('تعذّر تحميل الفيديو من هذا الرابط المباشر.')
                        }
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Cover / Thumbnail */}
              <div className="p-4 rounded-2xl bg-canvas hairline space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">صورة الغلاف / المصغّرة (حتى 10MB)</span>
                  <label
                    className={`ios-tap min-h-[38px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      coverUpload.active ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {coverUpload.active
                        ? `جارٍ الرفع ${coverUpload.percent}%`
                        : coverUrl
                        ? 'استبدال الصورة'
                        : 'رفع صورة غلاف'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleCoverInput}
                      disabled={coverUpload.active}
                      className="sr-only"
                    />
                  </label>
                </div>

                {coverUpload.active && (
                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full bg-accent transition-all duration-150"
                      style={{ width: `${coverUpload.percent}%` }}
                    />
                  </div>
                )}

                {coverUpload.error && (
                  <div className="flex items-center justify-between gap-2 text-xs text-red-600">
                    <span>{coverUpload.error}</span>
                    {pendingCoverRetryFileRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingCoverRetryFileRef.current) {
                            void performCoverUpload(pendingCoverRetryFileRef.current);
                          }
                        }}
                        className="underline font-semibold cursor-pointer"
                      >
                        إعادة المحاولة
                      </button>
                    )}
                  </div>
                )}

                <input
                  type="url"
                  dir="ltr"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  placeholder="أو الصق رابط صورة الغلاف https://..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none"
                />
                {coverUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={coverUrl}
                      alt={coverAltLocal || title}
                      className="w-24 aspect-video rounded-lg object-cover bg-surface-subtle shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => setCoverUrl('')}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      إزالة ربط الصورة
                    </button>
                  </div>
                )}
              </div>

              {/* Collapsible SEO */}
              <div className="rounded-2xl bg-canvas hairline overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSeoOpen((o) => !o)}
                  className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-ink cursor-pointer"
                >
                  <span>إعدادات SEO الاختيارية والرابط</span>
                  {seoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {seoOpen && (
                  <div className="px-4 pb-4 pt-2 hairline-t space-y-3">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-ink-muted">
                        الرابط المختصر (Slug) — يُحفظ في قاعدة البيانات
                      </label>
                      <input
                        dir="ltr"
                        value={slug}
                        onChange={(e) => setSlug(e.target.value)}
                        placeholder="video-slug"
                        className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none"
                      />
                    </div>
                    <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      الحقول الإضافية التالية تُحفظ في المسودة المحلية فقط حالياً لأن جدول <code>videos</code> الحالي لا يحتوي على أعمدة مخصّصة لها (لم يتم تعديل قاعدة البيانات).
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">SEO Title (محلي)</label>
                        <input
                          value={seoTitleLocal}
                          onChange={(e) => setSeoTitleLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">Keywords (محلي)</label>
                        <input
                          value={keywordsLocal}
                          onChange={(e) => setKeywordsLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="text-xs font-medium text-ink-muted">Meta Description (محلي)</label>
                        <textarea
                          rows={2}
                          value={metaDescLocal}
                          onChange={(e) => setMetaDescLocal(e.target.value)}
                          className="w-full p-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">Image ALT (محلي)</label>
                        <input
                          value={coverAltLocal}
                          onChange={(e) => setCoverAltLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">وصف الغلاف (محلي)</label>
                        <input
                          value={coverCaptionLocal}
                          onChange={(e) => setCoverCaptionLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Action Bar */}
          <div className="sticky bottom-0 z-10 -mx-5 -mb-5 px-5 py-3.5 bg-surface/95 backdrop-blur-md hairline-t rounded-b-2xl flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || videoUpload.active || coverUpload.active}
                onClick={() => void submitVideo(false)}
                className="ios-tap min-h-[42px] px-5 rounded-full bg-surface-subtle text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}
              </button>
              <button
                type="button"
                disabled={busy || videoUpload.active || coverUpload.active}
                onClick={() => void submitVideo(true)}
                className="ios-tap min-h-[42px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ الحفظ...' : isPublished ? 'حفظ التعديلات ونشرها' : 'نشر الفيديو للزوار'}
              </button>
            </div>
            <button
              type="button"
              onClick={closeForm}
              className="min-h-[40px] px-4 rounded-full text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              إلغاء وإغلاق
            </button>
          </div>
        </div>
      )}

      {/* Video List */}
      {filteredVideos.length === 0 ? (
        <EmptyState
          icon={<Film className="w-7 h-7" />}
          title={
            listFilter === 'published'
              ? 'لا توجد فيديوهات منشورة بعد'
              : listFilter === 'drafts'
              ? 'لا توجد مسودات مرئيات حالياً'
              : 'لا توجد فيديوهات مطابقة'
          }
          description="أضف فيديو برفعه مباشرة من جهازك أو عبر تضمين رسمي من YouTube أو Vimeo."
          actionLabel="إضافة فيديو"
          onAction={openNewVideo}
        />
      ) : (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {filteredVideos.map((v) => (
            <div
              key={v.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                {v.cover_image_url ? (
                  <img
                    src={v.cover_image_url}
                    alt={v.title}
                    className="w-24 aspect-video rounded-xl object-cover shrink-0 bg-surface-subtle"
                  />
                ) : (
                  <div className="w-24 aspect-video rounded-xl bg-surface-subtle flex items-center justify-center shrink-0 text-ink-muted">
                    <Film className="w-5 h-5" />
                  </div>
                )}
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                    <span
                      className={`font-semibold ${
                        v.is_published
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {v.is_published ? 'منشور' : 'مسودة'}
                    </span>
                    <span>· {providerLabel(v.embed_provider)}</span>
                    {v.category?.name_ar && <span>· {v.category.name_ar}</span>}
                    {v.duration_seconds > 0 && (
                      <span>· {formatSecondsToTimecode(v.duration_seconds)}</span>
                    )}
                    <span>· {formatArabicDate(v.published_at)}</span>
                  </div>
                  <p className="font-bold text-sm text-ink truncate">{v.title}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {v.is_published && (
                  <Link
                    to={`/video/${v.slug}`}
                    className="p-2 rounded-full bg-surface-subtle text-ink-secondary hover:text-accent"
                    aria-label="عرض صفحة الفيديو"
                  >
                    <ExternalLink className="w-4 h-4" />
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => startEditVideo(v)}
                  className="ios-tap min-h-[34px] px-3 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>تعديل</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfirm({
                      title: `حذف الفيديو «${v.title}»؟`,
                      description:
                        'سيتم حذف سجل الفيديو من قاعدة البيانات. لن تُحذف الملفات المرفوعة في التخزين تلقائياً حفاظاً على السلامة.',
                      confirmLabel: 'حذف الفيديو',
                      destructive: true,
                      onConfirm: async () => {
                        await deleteVideo(v.id, currentUserId);
                        toast('تم حذف الفيديو.', 'success');
                        await onRefresh();
                      },
                    })
                  }
                  className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                  aria-label="حذف الفيديو"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
