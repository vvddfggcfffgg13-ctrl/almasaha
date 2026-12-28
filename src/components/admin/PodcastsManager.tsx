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
  Headphones,
  Link2,
  Plus,
  Radio,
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
  deletePodcastEpisode,
  deletePodcastShow,
  savePodcastEpisode,
  savePodcastShow,
  uploadMediaFileWithProgress,
} from '../../services/adminService';
import { formatArabicDate, getEmbedUrl, sanitizeUrl } from '../../lib/utils';
import { normalizeAsciiSlug } from '../../lib/articleFormatting';
import {
  detectAudioSourceKind,
  detectMediaDurationSeconds,
  formatFileSize,
  formatSecondsToTimecode,
  isYouTubePageUrl,
  validateAudioFile,
  validateDirectAudioUrl,
  validateYouTubeEmbedUrl,
  type AudioSourceKind,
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
import type { Category, PodcastEpisode, PodcastShow } from '../../types/database';

export type PodcastsManagerMode = 'all' | 'new' | 'published' | 'drafts';

interface PodcastsManagerProps {
  shows: PodcastShow[];
  episodes: PodcastEpisode[];
  categories: Category[];
  currentUserId: string;
  initialMode?: PodcastsManagerMode;
  onRefresh: () => Promise<void>;
  onConfirm: (cfg: {
    title: string;
    description: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  }) => void;
}

interface EpisodeDraftData {
  savedEpisodeId?: string | null;
  savedSlug?: string | null;
  showId: string;
  title: string;
  subtitleLocal: string;
  description: string;
  audioSourceKind: AudioSourceKind;
  audioUrl: string;
  audioFileName: string;
  audioFileSize: number;
  coverUrl: string;
  coverAltLocal: string;
  coverCaptionLocal: string;
  episodeNumber: string;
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

function isEpisodeDraftMeaningful(d: EpisodeDraftData): boolean {
  return Boolean(
    d.title.trim() ||
      d.subtitleLocal.trim() ||
      d.description.trim() ||
      d.audioUrl.trim() ||
      d.coverUrl.trim() ||
      d.seoTitleLocal.trim() ||
      d.metaDescriptionLocal.trim()
  );
}

export function PodcastsManager({
  shows,
  episodes,
  categories,
  currentUserId,
  initialMode = 'all',
  onRefresh,
  onConfirm,
}: PodcastsManagerProps) {
  const { toast } = useToast();
  const [subTab, setSubTab] = useState<'episodes' | 'shows'>('episodes');
  const [listFilter, setListFilter] = useState<'all' | 'published' | 'drafts'>(
    initialMode === 'published' ? 'published' : initialMode === 'drafts' ? 'drafts' : 'all'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [busy, setBusy] = useState(false);

  // Show form state
  const [showFormOpen, setShowFormOpen] = useState(false);
  const [editingShowId, setEditingShowId] = useState<string | null>(null);
  const [showTitle, setShowTitle] = useState('');
  const [showHost, setShowHost] = useState('');
  const [showDesc, setShowDesc] = useState('');
  const [showCoverUrl, setShowCoverUrl] = useState('');
  const [showCategoryId, setShowCategoryId] = useState('');
  const [showActive, setShowActive] = useState(true);
  const [showCoverUpload, setShowCoverUpload] = useState<UploadProgressState>(INITIAL_UPLOAD_STATE);

  // Episode editor state
  const [epFormOpen, setEpFormOpen] = useState(initialMode === 'new');
  const [editingEpId, setEditingEpId] = useState<string | null>(null);
  const [savedEpId, setSavedEpId] = useState<string | null>(null);
  const [savedSlug, setSavedSlug] = useState<string | null>(null);
  const [editingServerUpdatedAt, setEditingServerUpdatedAt] = useState<string | null>(null);

  const [epShowId, setEpShowId] = useState(shows[0]?.id ?? '');
  const [epTitle, setEpTitle] = useState('');
  const [epSubtitleLocal, setEpSubtitleLocal] = useState('');
  const [epDesc, setEpDesc] = useState('');
  const [audioSourceKind, setAudioSourceKind] = useState<AudioSourceKind>('upload');
  const [epAudioUrl, setEpAudioUrl] = useState('');
  const [audioFileName, setAudioFileName] = useState('');
  const [audioFileSize, setAudioFileSize] = useState(0);
  const [epCoverUrl, setEpCoverUrl] = useState('');
  const [epCoverAltLocal, setEpCoverAltLocal] = useState('');
  const [epCoverCaptionLocal, setEpCoverCaptionLocal] = useState('');
  const [epNumber, setEpNumber] = useState('');
  const [epPublishedAt, setEpPublishedAt] = useState(toDateTimeLocal());
  const [epDurationSec, setEpDurationSec] = useState('0');
  const [epPublished, setEpPublished] = useState(false);

  // SEO fields (slug is persisted in DB; others are local-draft-only due to current schema)
  const [seoOpen, setSeoOpen] = useState(false);
  const [epSlug, setEpSlug] = useState('');
  const [epSeoTitleLocal, setEpSeoTitleLocal] = useState('');
  const [epMetaDescLocal, setEpMetaDescLocal] = useState('');
  const [epKeywordsLocal, setEpKeywordsLocal] = useState('');

  // Upload states + retry file refs (never auto-retry or fake success)
  const [audioUpload, setAudioUpload] = useState<UploadProgressState>(INITIAL_UPLOAD_STATE);
  const [coverUpload, setCoverUpload] = useState<UploadProgressState>(INITIAL_UPLOAD_STATE);
  const pendingAudioRetryFileRef = useRef<File | null>(null);
  const pendingCoverRetryFileRef = useRef<File | null>(null);
  const [audioPreviewError, setAudioPreviewError] = useState<string | null>(null);

  // Preview + Post-save banner
  const [previewMode, setPreviewMode] = useState(false);
  const [lastPublishedInfo, setLastPublishedInfo] = useState<{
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

  const activeDraftRecordId = savedEpId || editingEpId || 'new';
  const activeDraftKey = useMemo(
    () => buildDraftKey('podcast-episode', currentUserId, activeDraftRecordId),
    [currentUserId, activeDraftRecordId]
  );

  // Sync mode when sidebar tab changes
  useEffect(() => {
    if (initialMode === 'published') {
      setListFilter('published');
      setSubTab('episodes');
      setEpFormOpen(false);
    } else if (initialMode === 'drafts') {
      setListFilter('drafts');
      setSubTab('episodes');
      setEpFormOpen(false);
    } else if (initialMode === 'new') {
      setSubTab('episodes');
      setListFilter('all');
      openNewEpisode();
    } else {
      setListFilter('all');
      setSubTab('episodes');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMode]);

  // Keep default show selected when shows arrive
  useEffect(() => {
    if (!epShowId && shows.length > 0) {
      setEpShowId(shows[0].id);
    }
  }, [shows, epShowId]);

  // Restore local draft when episode editor opens
  useEffect(() => {
    if (!epFormOpen) {
      draftHydratedRef.current = false;
      return;
    }

    let cancelled = false;
    draftHydratedRef.current = false;
    const isNew = !editingEpId;
    const keyToLoad = buildDraftKey('podcast-episode', currentUserId, editingEpId || 'new');

    loadDraft<EpisodeDraftData>(keyToLoad).then((stored) => {
      if (cancelled) return;
      if (
        stored &&
        isEpisodeDraftMeaningful(stored.data) &&
        shouldRestoreDraft(stored.savedAt, isNew, editingServerUpdatedAt)
      ) {
        const d = stored.data;
        if (d.savedEpisodeId) setSavedEpId(d.savedEpisodeId);
        if (d.savedSlug) setSavedSlug(d.savedSlug);
        if (d.showId) setEpShowId(d.showId);
        setEpTitle(d.title || '');
        setEpSubtitleLocal(d.subtitleLocal || '');
        setEpDesc(d.description || '');
        setAudioSourceKind(d.audioSourceKind || detectAudioSourceKind(d.audioUrl));
        setEpAudioUrl(d.audioUrl || '');
        setAudioFileName(d.audioFileName || '');
        setAudioFileSize(d.audioFileSize || 0);
        setEpCoverUrl(d.coverUrl || '');
        setEpCoverAltLocal(d.coverAltLocal || '');
        setEpCoverCaptionLocal(d.coverCaptionLocal || '');
        setEpNumber(d.episodeNumber || '');
        setEpPublishedAt(d.publishedAt || toDateTimeLocal());
        setEpDurationSec(d.durationSec || '0');
        setEpPublished(Boolean(d.isPublished));
        setEpSlug(d.slug || '');
        setEpSeoTitleLocal(d.seoTitleLocal || '');
        setEpMetaDescLocal(d.metaDescriptionLocal || '');
        setEpKeywordsLocal(d.keywordsLocal || '');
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
  }, [epFormOpen, editingEpId, currentUserId, editingServerUpdatedAt]);

  // Autosave episode draft into IndexedDB (retains uploaded audio & cover URLs!)
  useEffect(() => {
    if (!epFormOpen || !draftHydratedRef.current) return;
    const data: EpisodeDraftData = {
      savedEpisodeId: savedEpId,
      savedSlug,
      showId: epShowId,
      title: epTitle,
      subtitleLocal: epSubtitleLocal,
      description: epDesc,
      audioSourceKind,
      audioUrl: epAudioUrl,
      audioFileName,
      audioFileSize,
      coverUrl: epCoverUrl,
      coverAltLocal: epCoverAltLocal,
      coverCaptionLocal: epCoverCaptionLocal,
      episodeNumber: epNumber,
      publishedAt: epPublishedAt,
      durationSec: epDurationSec,
      isPublished: epPublished,
      slug: epSlug,
      seoTitleLocal: epSeoTitleLocal,
      metaDescriptionLocal: epMetaDescLocal,
      keywordsLocal: epKeywordsLocal,
    };

    if (!isEpisodeDraftMeaningful(data)) return;

    setDraftSaveState('saving');
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(async () => {
      const savedAt = Date.now();
      const ok = await saveDraft<EpisodeDraftData>({
        key: activeDraftKey,
        scope: 'podcast-episode',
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
    epFormOpen,
    savedEpId,
    savedSlug,
    epShowId,
    epTitle,
    epSubtitleLocal,
    epDesc,
    audioSourceKind,
    epAudioUrl,
    audioFileName,
    audioFileSize,
    epCoverUrl,
    epCoverAltLocal,
    epCoverCaptionLocal,
    epNumber,
    epPublishedAt,
    epDurationSec,
    epPublished,
    epSlug,
    epSeoTitleLocal,
    epMetaDescLocal,
    epKeywordsLocal,
    activeDraftKey,
    activeDraftRecordId,
    currentUserId,
    editingServerUpdatedAt,
  ]);

  // Show form helpers
  const resetShowForm = () => {
    setEditingShowId(null);
    setShowTitle('');
    setShowHost('');
    setShowDesc('');
    setShowCoverUrl('');
    setShowCategoryId(categories[0]?.id ?? '');
    setShowActive(true);
    setShowCoverUpload(INITIAL_UPLOAD_STATE);
    setShowFormOpen(false);
  };

  const openNewShow = () => {
    resetShowForm();
    setShowFormOpen(true);
    setSubTab('shows');
  };

  const startEditShow = (s: PodcastShow) => {
    setEditingShowId(s.id);
    setShowTitle(s.title);
    setShowHost(s.host_name);
    setShowDesc(s.description || '');
    setShowCoverUrl(s.cover_image_url || '');
    setShowCategoryId(s.category_id || '');
    setShowActive(s.is_active);
    setShowCoverUpload(INITIAL_UPLOAD_STATE);
    setShowFormOpen(true);
    setSubTab('shows');
  };

  // Episode form helpers
  const clearEpFields = () => {
    setEditingEpId(null);
    setSavedEpId(null);
    setSavedSlug(null);
    setEditingServerUpdatedAt(null);
    setEpShowId(shows[0]?.id ?? '');
    setEpTitle('');
    setEpSubtitleLocal('');
    setEpDesc('');
    setAudioSourceKind('upload');
    setEpAudioUrl('');
    setAudioFileName('');
    setAudioFileSize(0);
    setEpCoverUrl('');
    setEpCoverAltLocal('');
    setEpCoverCaptionLocal('');
    setEpNumber('');
    setEpPublishedAt(toDateTimeLocal());
    setEpDurationSec('0');
    setEpPublished(false);
    setEpSlug('');
    setEpSeoTitleLocal('');
    setEpMetaDescLocal('');
    setEpKeywordsLocal('');
    setAudioUpload(INITIAL_UPLOAD_STATE);
    setCoverUpload(INITIAL_UPLOAD_STATE);
    pendingAudioRetryFileRef.current = null;
    pendingCoverRetryFileRef.current = null;
    setAudioPreviewError(null);
    setPreviewMode(false);
    setSeoOpen(false);
    setDraftSaveState('idle');
    setDraftLastSavedAt(null);
    setDraftRestoredAt(null);
    setHasLocalDraft(false);
  };

  const closeEpForm = () => {
    setEpFormOpen(false);
    clearEpFields();
  };

  const openNewEpisode = () => {
    clearEpFields();
    setLastPublishedInfo(null);
    setEpFormOpen(true);
    setSubTab('episodes');
  };

  const startEditEpisode = (ep: PodcastEpisode) => {
    clearEpFields();
    setLastPublishedInfo(null);
    setEditingEpId(ep.id);
    setSavedEpId(ep.id);
    setSavedSlug(ep.slug);
    setEditingServerUpdatedAt(ep.published_at || null);
    setEpShowId(ep.show_id);
    setEpTitle(ep.title);
    setEpDesc(ep.description || '');
    const kind = detectAudioSourceKind(ep.audio_url);
    setAudioSourceKind(kind);
    setEpAudioUrl(ep.audio_url);
    setEpCoverUrl(ep.cover_image_url || '');
    setEpNumber(ep.episode_number !== null ? String(ep.episode_number) : '');
    setEpPublishedAt(toDateTimeLocal(ep.published_at));
    setEpDurationSec(String(ep.duration_seconds || 0));
    setEpPublished(ep.is_published);
    setEpSlug(ep.slug || '');
    setEpFormOpen(true);
    setSubTab('episodes');
  };

  const handleDiscardLocalDraft = async () => {
    // Safety: deleting the local draft NEVER deletes uploaded files from Supabase Storage.
    await deleteDraft(activeDraftKey);
    if (savedEpId) {
      await deleteDraft(buildDraftKey('podcast-episode', currentUserId, 'new'));
    }
    setDraftRestoredAt(null);
    setDraftLastSavedAt(null);
    setDraftSaveState('idle');
    setHasLocalDraft(false);
    toast('تم حذف المسودة المحلية فقط دون حذف أي ملفات مرفوعة من التخزين.', 'info');
  };

  // Real progress upload handlers
  const handleUploadShowCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || showCoverUpload.active) return;
    setShowCoverUpload({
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
        STORAGE_BUCKETS.podcastCovers,
        file,
        currentUserId,
        'shows',
        showTitle || 'podcast-show',
        (percent, loaded, total) => {
          setShowCoverUpload((prev) => ({ ...prev, percent, loaded, total }));
        }
      );
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) throw new Error('لم يُرجع التخزين رابطاً صالحاً لصورة الغلاف.');
      setShowCoverUrl(uploadedUrl);
      setShowCoverUpload({
        active: false,
        percent: 100,
        loaded: file.size,
        total: file.size,
        fileName: file.name,
        fileSize: file.size,
        error: null,
      });
      toast('تم رفع غلاف البرنامج والتحقق من رابط التخزين بنجاح.', 'success');
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع غلاف البرنامج.');
      setShowCoverUpload((prev) => ({ ...prev, active: false, error: msg }));
      toast(msg, 'error');
    }
  };

  const performEpCoverUpload = async (file: File) => {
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
        STORAGE_BUCKETS.podcastCovers,
        file,
        currentUserId,
        'episodes',
        epCoverAltLocal || epTitle || 'podcast-episode',
        (percent, loaded, total) => {
          setCoverUpload((prev) => ({ ...prev, percent, loaded, total }));
        }
      );
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) throw new Error('لم يُرجع التخزين رابطاً صالحاً لصورة الغلاف.');
      pendingCoverRetryFileRef.current = null;
      setEpCoverUrl(uploadedUrl);
      setCoverUpload({
        active: false,
        percent: 100,
        loaded: file.size,
        total: file.size,
        fileName: file.name,
        fileSize: file.size,
        error: null,
      });
      toast('تم رفع غلاف الحلقة والتحقق من حفظه بنجاح.', 'success');
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع غلاف الحلقة.');
      setCoverUpload((prev) => ({ ...prev, active: false, error: msg }));
      toast(msg, 'error');
    }
  };

  const handleEpCoverInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void performEpCoverUpload(file);
  };

  const performEpAudioUpload = async (file: File) => {
    if (audioUpload.active) return;
    const validationErr = validateAudioFile(file);
    if (validationErr) {
      setAudioUpload({ ...INITIAL_UPLOAD_STATE, error: validationErr });
      toast(validationErr, 'error');
      return;
    }

    pendingAudioRetryFileRef.current = file;
    setAudioPreviewError(null);
    setAudioUpload({
      active: true,
      percent: 0,
      loaded: 0,
      total: file.size,
      fileName: file.name,
      fileSize: file.size,
      error: null,
    });

    try {
      const detectedSeconds = await detectMediaDurationSeconds(file, 'audio');
      const asset = await uploadMediaFileWithProgress(
        STORAGE_BUCKETS.podcastAudio,
        file,
        currentUserId,
        'episodes',
        epTitle || file.name,
        (percent, loaded, total) => {
          setAudioUpload((prev) => ({ ...prev, percent, loaded, total }));
        }
      );
      const uploadedUrl = asset.public_url;
      if (!uploadedUrl) throw new Error('لم يُرجع التخزين رابطاً صالحاً للملف الصوتي.');

      pendingAudioRetryFileRef.current = null;
      setEpAudioUrl(uploadedUrl);
      setAudioSourceKind('upload');
      setAudioFileName(file.name);
      setAudioFileSize(file.size);
      if (detectedSeconds > 0) {
        setEpDurationSec(String(detectedSeconds));
      }
      setAudioUpload({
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
          ? `تم رفع الملف الصوتي والتحقق منه (${formatSecondsToTimecode(detectedSeconds)}).`
          : 'تم رفع الملف الصوتي والتحقق من حفظه بنجاح.',
        'success'
      );
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر رفع الملف الصوتي إلى التخزين.');
      setAudioUpload((prev) => ({ ...prev, active: false, error: msg }));
      toast(msg, 'error');
    }
  };

  const handleEpAudioInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void performEpAudioUpload(file);
  };

  // Save show
  const handleSaveShow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showTitle.trim() || !showHost.trim() || busy || showCoverUpload.active) return;
    setBusy(true);
    try {
      const saved = await savePodcastShow(
        {
          id: editingShowId ?? undefined,
          title: showTitle,
          host_name: showHost,
          description: showDesc,
          cover_image_url: showCoverUrl || null,
          category_id: showCategoryId || null,
          is_active: showActive,
        },
        currentUserId
      );
      if (!epShowId) setEpShowId(saved.id);
      toast(editingShowId ? 'تم تحديث البرنامج الصوتي.' : 'تم إنشاء البرنامج الصوتي.', 'success');
      resetShowForm();
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ البرنامج الصوتي.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  // Validation error for current audio source
  const audioSourceValidationError = useMemo(() => {
    if (!epAudioUrl.trim()) return null;
    if (audioSourceKind === 'direct') return validateDirectAudioUrl(epAudioUrl);
    if (audioSourceKind === 'youtube') return validateYouTubeEmbedUrl(epAudioUrl);
    return null;
  }, [epAudioUrl, audioSourceKind]);

  // Save episode (supports draft save & publish)
  const submitEpisode = async (targetPublished: boolean) => {
    if (busy || audioUpload.active || coverUpload.active) return;
    if (!epShowId) {
      toast('يرجى اختيار برنامج صوتي أو إنشاؤه أولاً.', 'error');
      return;
    }
    if (!epTitle.trim()) {
      toast('يرجى إدخال عنوان الحلقة.', 'error');
      return;
    }
    if (!epAudioUrl.trim()) {
      toast(
        audioSourceKind === 'youtube'
          ? 'يرجى إدخال رابط YouTube صالح للتضمين الرسمي.'
          : 'يرجى رفع ملف صوتي أو إدخال رابط صوت مباشر قبل الحفظ.',
        'error'
      );
      return;
    }

    const safeAudio = sanitizeUrl(epAudioUrl);
    if (!safeAudio) {
      toast('رابط الملف الصوتي غير صالح. استخدم https:// أو ارفع ملفاً من الجهاز.', 'error');
      return;
    }

    if (audioSourceKind === 'direct') {
      const err = validateDirectAudioUrl(safeAudio);
      if (err) {
        toast(err, 'error');
        return;
      }
    } else if (audioSourceKind === 'youtube') {
      const err = validateYouTubeEmbedUrl(safeAudio);
      if (err) {
        toast(err, 'error');
        return;
      }
    } else if (isYouTubePageUrl(safeAudio)) {
      toast('رابط YouTube لا يُعامل كملف MP3. اختر «رابط YouTube (تضمين رسمي)».', 'error');
      return;
    }

    setBusy(true);
    try {
      const wasNew = !savedEpId && !editingEpId;
      const cleanSlug = epSlug.trim() ? normalizeAsciiSlug(epSlug) : undefined;
      const saved = await savePodcastEpisode(
        {
          id: savedEpId || editingEpId || undefined,
          show_id: epShowId,
          slug: cleanSlug,
          title: epTitle,
          description: epDesc,
          audio_url: safeAudio,
          cover_image_url: epCoverUrl || null,
          duration_seconds: Number(epDurationSec) || 0,
          episode_number: epNumber.trim() ? Number(epNumber) : null,
          published_at: fromDateTimeLocal(epPublishedAt),
          is_published: targetPublished,
        },
        currentUserId
      );

      // Anti-duplicate rollover: bind form to saved episode ID immediately
      setSavedEpId(saved.id);
      setEditingEpId(saved.id);
      setSavedSlug(saved.slug);
      setEpSlug(saved.slug);
      setEpPublished(saved.is_published);
      setEditingServerUpdatedAt(saved.published_at || new Date().toISOString());

      // Remove stale 'new' draft key after first DB save (keep local-only extras under saved key if present)
      if (wasNew) {
        await deleteDraft(buildDraftKey('podcast-episode', currentUserId, 'new'));
      }

      // Only clear saved local draft if no local-only extras are pending, otherwise keep notice honest
      const hasLocalOnlyExtras = Boolean(
        epSubtitleLocal.trim() ||
          epSeoTitleLocal.trim() ||
          epMetaDescLocal.trim() ||
          epKeywordsLocal.trim() ||
          epCoverAltLocal.trim() ||
          epCoverCaptionLocal.trim()
      );
      if (!hasLocalOnlyExtras) {
        await deleteDraft(buildDraftKey('podcast-episode', currentUserId, saved.id));
        setHasLocalDraft(false);
        setDraftRestoredAt(null);
      }

      setLastPublishedInfo({
        title: saved.title,
        slug: saved.slug,
        isPublished: saved.is_published,
      });

      toast(
        saved.is_published
          ? 'تم حفظ ونشر الحلقة الصوتية بنجاح.'
          : 'تم حفظ الحلقة كمسودة في قاعدة البيانات بنجاح.',
        'success'
      );
      await onRefresh();
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر حفظ الحلقة الصوتية.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyEpisodeUrl = async (slug: string) => {
    try {
      const fullUrl = `${window.location.origin}/podcast/${slug}`;
      await navigator.clipboard.writeText(fullUrl);
      toast('تم نسخ رابط الحلقة المباشر.', 'success');
    } catch {
      toast('تعذّر نسخ الرابط.', 'error');
    }
  };

  const publishedCount = episodes.filter((e) => e.is_published).length;
  const draftsCount = episodes.filter((e) => !e.is_published).length;

  const filteredEpisodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return episodes.filter((ep) => {
      if (listFilter === 'published' && !ep.is_published) return false;
      if (listFilter === 'drafts' && ep.is_published) return false;
      if (q) {
        const hay = `${ep.title} ${ep.show?.title ?? ''} ${ep.show?.host_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [episodes, listFilter, searchQuery]);

  const selectedShow = shows.find((s) => s.id === epShowId) ?? null;
  const selectedShowCategory = selectedShow?.category_id
    ? categories.find((c) => c.id === selectedShow.category_id)
    : null;
  const safePreviewAudio = sanitizeUrl(epAudioUrl);
  const youtubeEmbedPreview =
    audioSourceKind === 'youtube' && safePreviewAudio
      ? getEmbedUrl(safePreviewAudio, 'youtube')
      : null;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="ios-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg font-bold text-ink">إدارة البودكاست والصوتيات</h2>
          <p className="text-xs text-ink-muted leading-relaxed">
            رفع حلقات MP3 مع شريط تقدم فعلي إلى حاويات Supabase الحالية (
            <span dir="ltr">podcast-audio</span> حتى 100MB و <span dir="ltr">podcast-covers</span> حتى 10MB)، أو روابط صوتية مباشرة، أو تضمين YouTube رسمي.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/podcasts"
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>صفحة البودكاست</span>
          </Link>
          <button
            type="button"
            onClick={openNewShow}
            className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>برنامج جديد</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (shows.length === 0) {
                toast('أنشئ برنامجاً صوتياً واحداً على الأقل قبل إضافة حلقة.', 'info');
                openNewShow();
                return;
              }
              openNewEpisode();
            }}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة حلقة صوتية</span>
          </button>
        </div>
      </div>

      {/* Main Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
          <button
            type="button"
            onClick={() => setSubTab('episodes')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'episodes' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            الحلقات ({episodes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('shows')}
            className={`px-4 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              subTab === 'shows' ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted'
            }`}
          >
            البرامج ({shows.length})
          </button>
        </div>

        {subTab === 'episodes' && !epFormOpen && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-subtle">
              {(
                [
                  { id: 'all', label: `الكل (${episodes.length})` },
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
                placeholder="ابحث في الحلقات..."
                className="w-full min-h-[36px] pr-9 pl-3 rounded-full bg-surface hairline text-xs text-ink outline-none focus:border-accent"
              />
            </div>
          </div>
        )}
      </div>

      {/* Show Form */}
      {showFormOpen && (
        <form onSubmit={handleSaveShow} className="ios-card p-5 space-y-4 animate-soft-enter">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">
              {editingShowId ? 'تعديل البرنامج الصوتي' : 'إضافة برنامج صوتي جديد'}
            </h3>
            <button
              type="button"
              onClick={resetShowForm}
              className="p-1.5 rounded-full text-ink-muted hover:text-ink cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted">اسم البرنامج *</label>
              <input
                required
                value={showTitle}
                onChange={(e) => setShowTitle(e.target.value)}
                placeholder="مثال: بودكاست المساحة الثقافي"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted">اسم مقدم البرنامج *</label>
              <input
                required
                value={showHost}
                onChange={(e) => setShowHost(e.target.value)}
                placeholder="اسم المقدم"
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted">التصنيف / القسم</label>
              <select
                value={showCategoryId}
                onChange={(e) => setShowCategoryId(e.target.value)}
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
            <div className="space-y-1">
              <label className="text-xs font-medium text-ink-muted">غلاف البرنامج (حتى 10MB)</label>
              <div className="flex items-center gap-2">
                <label className="ios-tap flex-1 min-h-[42px] px-3 rounded-xl bg-accent-soft text-accent text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {showCoverUpload.active
                      ? `جارٍ الرفع ${showCoverUpload.percent}%`
                      : showCoverUrl
                      ? 'استبدال الغلاف'
                      : 'رفع غلاف البرنامج'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleUploadShowCover}
                    disabled={showCoverUpload.active}
                    className="sr-only"
                  />
                </label>
                {showCoverUrl && (
                  <img
                    src={showCoverUrl}
                    alt=""
                    className="w-10 h-10 rounded-lg object-cover shrink-0 bg-surface-subtle"
                  />
                )}
              </div>
              {showCoverUpload.active && (
                <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className="h-full bg-accent transition-all duration-150"
                    style={{ width: `${showCoverUpload.percent}%` }}
                  />
                </div>
              )}
              {showCoverUpload.error && (
                <p className="text-[11px] text-red-600">{showCoverUpload.error}</p>
              )}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-ink-muted">وصف البرنامج</label>
            <textarea
              rows={2}
              value={showDesc}
              onChange={(e) => setShowDesc(e.target.value)}
              placeholder="وصف مختصر للبرنامج الصوتي..."
              className="w-full p-3 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={showActive}
                onChange={(e) => setShowActive(e.target.checked)}
                className="accent-[var(--brand-accent)]"
              />
              <span>برنامج فعّال ومرئي للقرّاء</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={busy || showCoverUpload.active}
                className="ios-tap min-h-[40px] px-5 rounded-full bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ الحفظ...' : editingShowId ? 'حفظ التعديلات' : 'إنشاء البرنامج'}
              </button>
              <button
                type="button"
                onClick={resetShowForm}
                className="min-h-[40px] px-4 rounded-full bg-surface-subtle text-xs text-ink-secondary cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Episode Editor */}
      {epFormOpen && (
        <div className="ios-card p-5 space-y-5 animate-soft-enter">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 hairline-b">
            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-ink">
                {savedEpId || editingEpId ? 'تعديل الحلقة الصوتية' : 'إضافة حلقة صوتية جديدة'}
              </h3>
              <p className="text-[11px] text-ink-muted">
                {epPublished ? 'الحالة الحالية: منشورة ومرئية للزوار' : 'الحالة الحالية: مسودة خاصة (لا تظهر للزوار)'}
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
                onClick={closeEpForm}
                className="p-2 rounded-full text-ink-muted hover:text-ink bg-surface-subtle cursor-pointer"
                aria-label="إغلاق المحرر"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Autosave status bar */}
          <DraftStatusBar
            saveState={draftSaveState}
            lastSavedAt={draftLastSavedAt}
            restoredFromAt={draftRestoredAt}
            hasLocalDraft={hasLocalDraft}
            onDiscardDraft={handleDiscardLocalDraft}
          />

          {/* Post-publish confirmation banner */}
          {lastPublishedInfo && (
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lastPublishedInfo.isPublished
                    ? `تم نشر «${lastPublishedInfo.title}» وهي متاحة الآن للزوار.`
                    : `تم حفظ «${lastPublishedInfo.title}» كمسودة في قاعدة البيانات.`}
                </span>
              </div>
              {lastPublishedInfo.isPublished && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopyEpisodeUrl(lastPublishedInfo.slug)}
                    className="min-h-[32px] px-3 rounded-full bg-surface text-xs font-medium text-ink inline-flex items-center gap-1 cursor-pointer hairline"
                  >
                    <Copy className="w-3 h-3" />
                    <span>نسخ الرابط</span>
                  </button>
                  <Link
                    to={`/podcast/${lastPublishedInfo.slug}`}
                    className="min-h-[32px] px-3.5 rounded-full bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>فتح صفحة الحلقة</span>
                  </Link>
                </div>
              )}
            </div>
          )}

          {shows.length === 0 && (
            <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>يجب إنشاء برنامج صوتي واحد على الأقل قبل حفظ الحلقة (يتضمن اسم المقدّم والتصنيف).</span>
              </div>
              <button
                type="button"
                onClick={openNewShow}
                className="min-h-[34px] px-3.5 rounded-full bg-amber-600 text-white font-semibold cursor-pointer"
              >
                إنشاء برنامج الآن
              </button>
            </div>
          )}

          {previewMode ? (
            /* Live In-Editor Preview */
            <div className="p-5 rounded-2xl bg-canvas hairline space-y-5">
              <div className="flex flex-col sm:flex-row gap-4 items-start">
                <div className="w-full sm:w-36 aspect-square rounded-2xl overflow-hidden bg-surface-subtle shrink-0">
                  {epCoverUrl ? (
                    <img
                      src={epCoverUrl}
                      alt={epCoverAltLocal || epTitle}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-ink-muted">
                      <Headphones className="w-8 h-8" />
                    </div>
                  )}
                </div>
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                    <span className="font-semibold text-accent">
                      {selectedShow?.title || 'برنامج صوتي'}
                    </span>
                    {selectedShow?.host_name && <span>· تقديم: {selectedShow.host_name}</span>}
                    {selectedShowCategory && <span>· {selectedShowCategory.name_ar}</span>}
                    {Number(epDurationSec) > 0 && (
                      <span>· {formatSecondsToTimecode(Number(epDurationSec))}</span>
                    )}
                  </div>
                  <h4 className="text-xl font-bold text-ink">
                    {epTitle.trim() || 'عنوان الحلقة'}
                  </h4>
                  {epSubtitleLocal.trim() && (
                    <p className="text-sm text-ink-secondary">{epSubtitleLocal}</p>
                  )}
                  <p className="text-xs text-ink-secondary leading-relaxed whitespace-pre-line">
                    {epDesc.trim() || 'وصف الحلقة يظهر هنا.'}
                  </p>
                </div>
              </div>

              {youtubeEmbedPreview ? (
                <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                  <iframe
                    src={youtubeEmbedPreview}
                    title={epTitle || 'معاينة YouTube'}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                </div>
              ) : safePreviewAudio && !isYouTubePageUrl(safePreviewAudio) ? (
                <div className="p-4 rounded-xl bg-surface hairline space-y-2">
                  <p className="text-xs font-medium text-ink">معاينة المشغل الصوتي:</p>
                  <audio controls src={safePreviewAudio} className="w-full" preload="metadata" />
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-surface hairline text-xs text-ink-muted">
                  لم يُضف ملف صوتي أو رابط تضمين YouTube بعد.
                </div>
              )}
            </div>
          ) : (
            /* Edit Form */
            <div className="space-y-5">
              {/* Show + Host + Category link */}
              <div className="grid sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-ink-muted">البرنامج الصوتي *</label>
                    {selectedShow && (
                      <button
                        type="button"
                        onClick={() => startEditShow(selectedShow)}
                        className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                      >
                        تعديل المقدّم والتصنيف
                      </button>
                    )}
                  </div>
                  <select
                    required
                    value={epShowId}
                    onChange={(e) => setEpShowId(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink"
                  >
                    <option value="">اختر البرنامج...</option>
                    {shows.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} — {s.host_name}
                      </option>
                    ))}
                  </select>
                  {selectedShow && (
                    <p className="text-[11px] text-ink-muted">
                      المقدّم: <strong className="text-ink-secondary">{selectedShow.host_name}</strong>
                      {selectedShowCategory && (
                        <>
                          {' · '}التصنيف:{' '}
                          <strong className="text-ink-secondary">{selectedShowCategory.name_ar}</strong>
                        </>
                      )}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">عنوان الحلقة *</label>
                  <input
                    required
                    value={epTitle}
                    onChange={(e) => setEpTitle(e.target.value)}
                    placeholder="أدخل عنوان الحلقة الكامل"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="text-xs font-medium text-ink-muted">عنوان فرعي (اختياري)</label>
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] font-medium">
                      مسودة محلية فقط — جدول الحلقات الحالي لا يضم عمود subtitle
                    </span>
                  </div>
                  <input
                    value={epSubtitleLocal}
                    onChange={(e) => setEpSubtitleLocal(e.target.value)}
                    placeholder="عنوان فرعي أو جملة تقديمية اختيارية"
                    className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">رقم الحلقة (اختياري)</label>
                  <input
                    type="number"
                    min="1"
                    value={epNumber}
                    onChange={(e) => setEpNumber(e.target.value)}
                    placeholder="مثال: 1"
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">تاريخ ووقت النشر</label>
                  <input
                    type="datetime-local"
                    value={epPublishedAt}
                    onChange={(e) => setEpPublishedAt(e.target.value)}
                    className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-ink-muted">
                    مدة الحلقة بالثواني (تُستخرج تلقائياً عند الرفع)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      value={epDurationSec}
                      onChange={(e) => setEpDurationSec(e.target.value)}
                      className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink outline-none focus:border-accent"
                    />
                    <span className="px-3 py-2 rounded-xl bg-surface-subtle text-xs font-semibold tabular-nums text-ink-secondary shrink-0">
                      {formatSecondsToTimecode(Number(epDurationSec) || 0)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-ink-muted">وصف الحلقة ومحاورها</label>
                <textarea
                  rows={4}
                  value={epDesc}
                  onChange={(e) => setEpDesc(e.target.value)}
                  placeholder="اكتب وصفاً وافياً للحلقة ومحاورها وضيوفها..."
                  className="w-full p-3.5 rounded-xl bg-canvas hairline text-sm text-ink leading-relaxed outline-none focus:border-accent"
                />
              </div>

              {/* Audio Source Switcher */}
              <div className="p-4 rounded-2xl bg-canvas hairline space-y-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-ink">مصدر الحلقة الصوتية</h4>
                  <p className="text-[11px] text-ink-muted">
                    اختر رفع ملف صوتي من جهازك، أو رابط صوتي مباشر، أو رابط YouTube لتضمينه رسمياً وقانونياً.
                  </p>
                </div>

                <div className="grid sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'upload', label: 'رفع ملف MP3 / صوتي', icon: Upload },
                      { id: 'direct', label: 'رابط صوتي مباشر', icon: Link2 },
                      { id: 'youtube', label: 'رابط YouTube (تضمين رسمي)', icon: Youtube },
                    ] as const
                  ).map((mode) => {
                    const Icon = mode.icon;
                    const active = audioSourceKind === mode.id;
                    return (
                      <button
                        key={mode.id}
                        type="button"
                        onClick={() => {
                          setAudioSourceKind(mode.id);
                          setAudioPreviewError(null);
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

                {audioSourceKind === 'upload' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] text-ink-muted">
                        الأولوية لملفات MP3، وتُقبل الصيغ المدعومة في الحاوية الحالية (M4A / WAV / OGG — حتى 100MB).
                      </span>
                      <label
                        className={`ios-tap min-h-[42px] px-5 rounded-full bg-accent text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                          audioUpload.active ? 'opacity-60 pointer-events-none' : ''
                        }`}
                      >
                        <Upload className="w-4 h-4" />
                        <span>
                          {audioUpload.active
                            ? `جارٍ الرفع... ${audioUpload.percent}%`
                            : epAudioUrl
                            ? 'استبدال الملف الصوتي'
                            : 'رفع ملف MP3 من الجهاز'}
                        </span>
                        <input
                          type="file"
                          accept=".mp3,.m4a,.wav,.ogg,.mp4,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/x-m4a,audio/*"
                          onChange={handleEpAudioInput}
                          disabled={audioUpload.active}
                          className="sr-only"
                        />
                      </label>
                    </div>

                    {/* Real byte-by-byte progress bar */}
                    {audioUpload.active && (
                      <div className="p-3 rounded-xl bg-surface hairline space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-ink truncate">{audioUpload.fileName}</span>
                          <span className="font-bold text-accent tabular-nums shrink-0">
                            {audioUpload.percent}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
                          <div
                            className="h-full bg-accent transition-all duration-150"
                            style={{ width: `${audioUpload.percent}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-ink-muted tabular-nums">
                          تم رفع {formatFileSize(audioUpload.loaded)} من {formatFileSize(audioUpload.total)}
                        </p>
                      </div>
                    )}

                    {/* Upload error + retry */}
                    {audioUpload.error && (
                      <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/5 space-y-2">
                        <p className="text-xs text-red-700 dark:text-red-300 leading-relaxed">
                          {audioUpload.error}
                        </p>
                        {pendingAudioRetryFileRef.current && (
                          <button
                            type="button"
                            onClick={() => {
                              if (pendingAudioRetryFileRef.current) {
                                void performEpAudioUpload(pendingAudioRetryFileRef.current);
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

                    {/* Uploaded file summary + preview */}
                    {epAudioUrl && !isYouTubePageUrl(epAudioUrl) && (
                      <div className="p-3.5 rounded-xl bg-surface hairline space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0 text-xs">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span className="font-semibold text-ink truncate">
                              {audioFileName || 'ملف صوتي مرتبط بالحلقة'}
                            </span>
                            {audioFileSize > 0 && (
                              <span className="text-[11px] text-ink-muted shrink-0">
                                ({formatFileSize(audioFileSize)})
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEpAudioUrl('');
                              setAudioFileName('');
                              setAudioFileSize(0);
                              setAudioPreviewError(null);
                              toast('تم فك ربط الملف من الحلقة (يبقى محفوظاً في التخزين للأمان).', 'info');
                            }}
                            className="text-xs text-red-600 hover:underline cursor-pointer shrink-0"
                          >
                            إزالة الربط من الحلقة
                          </button>
                        </div>
                        <audio
                          controls
                          src={safePreviewAudio}
                          className="w-full"
                          preload="metadata"
                          onError={() =>
                            setAudioPreviewError('تعذّر تشغيل معاينة هذا الملف الصوتي في المتصفح.')
                          }
                        />
                        {audioPreviewError && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300">
                            {audioPreviewError}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {audioSourceKind === 'direct' && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] text-ink-muted">
                      أدخل رابط ملف صوتي مباشر ينتهي بـ MP3 / M4A / WAV / OGG. روابط صفحات YouTube تُرفض هنا تلقائياً.
                    </p>
                    <input
                      type="url"
                      dir="ltr"
                      value={epAudioUrl}
                      onChange={(e) => {
                        setEpAudioUrl(e.target.value);
                        setAudioPreviewError(null);
                      }}
                      placeholder="https://example.com/episode.mp3"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none focus:border-accent"
                    />
                    {audioSourceValidationError && (
                      <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{audioSourceValidationError}</span>
                      </div>
                    )}
                    {safePreviewAudio && !audioSourceValidationError && (
                      <div className="space-y-1.5">
                        <audio
                          controls
                          src={safePreviewAudio}
                          className="w-full"
                          preload="metadata"
                          onError={() =>
                            setAudioPreviewError('تعذّر تحميل الملف الصوتي من هذا الرابط. تأكد من صلاحية الرابط المباشر.')
                          }
                        />
                        {audioPreviewError && (
                          <p className="text-[11px] text-red-600">{audioPreviewError}</p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {audioSourceKind === 'youtube' && (
                  <div className="space-y-3">
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      يستخدم هذا الخيار مشغّل التضمين الرسمي من YouTube فقط (بطريقة قانونية دون تنزيل أو تجاوز حماية). في صفحة الحلقة سيظهر مشغّل YouTube الرسمي.
                    </p>
                    <input
                      type="url"
                      dir="ltr"
                      value={epAudioUrl}
                      onChange={(e) => setEpAudioUrl(e.target.value)}
                      placeholder="https://www.youtube.com/watch?v=... أو https://youtu.be/..."
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none focus:border-accent"
                    />
                    {audioSourceValidationError && (
                      <p className="text-xs text-amber-700 dark:text-amber-300">
                        {audioSourceValidationError}
                      </p>
                    )}
                    {youtubeEmbedPreview && (
                      <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                        <iframe
                          src={youtubeEmbedPreview}
                          title="معاينة تضمين YouTube"
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Cover Image */}
              <div className="p-4 rounded-2xl bg-canvas hairline space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">صورة غلاف الحلقة (حتى 10MB)</span>
                  <label
                    className={`ios-tap min-h-[38px] px-4 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      coverUpload.active ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {coverUpload.active
                        ? `جارٍ الرفع ${coverUpload.percent}%`
                        : epCoverUrl
                        ? 'استبدال الغلاف'
                        : 'رفع صورة الغلاف'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleEpCoverInput}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-red-600">
                    <span>{coverUpload.error}</span>
                    {pendingCoverRetryFileRef.current && (
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingCoverRetryFileRef.current) {
                            void performEpCoverUpload(pendingCoverRetryFileRef.current);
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
                  value={epCoverUrl}
                  onChange={(e) => setEpCoverUrl(e.target.value)}
                  placeholder="أو الصق رابط صورة الغلاف https://..."
                  className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none"
                />

                {epCoverUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={epCoverUrl}
                      alt={epCoverAltLocal || epTitle}
                      className="w-16 h-16 rounded-xl object-cover bg-surface-subtle shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => setEpCoverUrl('')}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      إزالة ربط الغلاف
                    </button>
                  </div>
                )}
              </div>

              {/* Collapsible SEO Section */}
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
                        value={epSlug}
                        onChange={(e) => setEpSlug(e.target.value)}
                        placeholder="episode-slug"
                        className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none"
                      />
                    </div>

                    <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                      الحقول الإضافية التالية تُحفظ في المسودة المحلية فقط حالياً لأن جدول <code>podcast_episodes</code> الحالي لا يحتوي على أعمدة مخصّصة لها (لم يتم تعديل قاعدة البيانات).
                    </div>

                    <div className="grid sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">SEO Title (محلي)</label>
                        <input
                          value={epSeoTitleLocal}
                          onChange={(e) => setEpSeoTitleLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">Keywords (محلي)</label>
                        <input
                          value={epKeywordsLocal}
                          onChange={(e) => setEpKeywordsLocal(e.target.value)}
                          placeholder="ثقافة، بودكاست، أدب"
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="text-xs font-medium text-ink-muted">Meta Description (محلي)</label>
                        <textarea
                          rows={2}
                          value={epMetaDescLocal}
                          onChange={(e) => setEpMetaDescLocal(e.target.value)}
                          className="w-full p-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">Image ALT (محلي)</label>
                        <input
                          value={epCoverAltLocal}
                          onChange={(e) => setEpCoverAltLocal(e.target.value)}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-ink-muted">وصف صورة الغلاف (محلي)</label>
                        <input
                          value={epCoverCaptionLocal}
                          onChange={(e) => setEpCoverCaptionLocal(e.target.value)}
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
                disabled={busy || audioUpload.active || coverUpload.active}
                onClick={() => void submitEpisode(false)}
                className="ios-tap min-h-[42px] px-5 rounded-full bg-surface-subtle text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ الحفظ...' : 'حفظ كمسودة'}
              </button>
              <button
                type="button"
                disabled={busy || audioUpload.active || coverUpload.active}
                onClick={() => void submitEpisode(true)}
                className="ios-tap min-h-[42px] px-6 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'جارٍ الحفظ...' : epPublished ? 'حفظ التعديلات ونشرها' : 'نشر الحلقة للزوار'}
              </button>
            </div>
            <button
              type="button"
              onClick={closeEpForm}
              className="min-h-[40px] px-4 rounded-full text-xs text-ink-muted hover:text-ink cursor-pointer"
            >
              إلغاء وإغلاق
            </button>
          </div>
        </div>
      )}

      {/* Lists */}
      {subTab === 'episodes' ? (
        filteredEpisodes.length === 0 ? (
          <EmptyState
            icon={<Headphones className="w-7 h-7" />}
            title={
              listFilter === 'published'
                ? 'لا توجد حلقات منشورة بعد'
                : listFilter === 'drafts'
                ? 'لا توجد مسودات بودكاست حالياً'
                : 'لا توجد حلقات بودكاست مطابقة'
            }
            description="أنشئ برنامجاً صوتياً ثم أضف حلقاتك برفع ملفات MP3 أو روابط YouTube الرسمية."
            actionLabel={shows.length === 0 ? 'إنشاء برنامج صوتي' : 'إضافة حلقة صوتية'}
            onAction={shows.length === 0 ? openNewShow : openNewEpisode}
          />
        ) : (
          <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
            {filteredEpisodes.map((ep) => {
              const kind = detectAudioSourceKind(ep.audio_url);
              const safeUrl = sanitizeUrl(ep.audio_url);
              return (
                <div
                  key={ep.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {ep.cover_image_url ? (
                      <img
                        src={ep.cover_image_url}
                        alt={ep.title}
                        className="w-14 h-14 rounded-xl object-cover shrink-0 bg-surface-subtle"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-xl bg-surface-subtle flex items-center justify-center shrink-0 text-ink-muted">
                        <Headphones className="w-5 h-5" />
                      </div>
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                        <span
                          className={`font-semibold ${
                            ep.is_published
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ep.is_published ? 'منشورة' : 'مسودة'}
                        </span>
                        <span>
                          ·{' '}
                          {kind === 'youtube'
                            ? 'YouTube رسمي'
                            : kind === 'upload'
                            ? 'ملف مرفوع'
                            : 'رابط مباشر'}
                        </span>
                        <span>· {ep.show?.title || 'برنامج'}</span>
                        {ep.duration_seconds > 0 && (
                          <span>· {formatSecondsToTimecode(ep.duration_seconds)}</span>
                        )}
                        <span>· {formatArabicDate(ep.published_at)}</span>
                      </div>
                      <p className="font-bold text-sm text-ink truncate">{ep.title}</p>
                      {kind !== 'youtube' && safeUrl && (
                        <audio
                          controls
                          src={safeUrl}
                          className="h-8 max-w-full sm:w-64 mt-1"
                          preload="none"
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {ep.is_published && (
                      <Link
                        to={`/podcast/${ep.slug}`}
                        className="p-2 rounded-full bg-surface-subtle text-ink-secondary hover:text-accent"
                        aria-label="عرض صفحة الحلقة"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => startEditEpisode(ep)}
                      className="ios-tap min-h-[34px] px-3 rounded-full bg-accent-soft text-accent text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onConfirm({
                          title: `حذف الحلقة «${ep.title}»؟`,
                          description:
                            'سيتم حذف سجل الحلقة من قاعدة البيانات. لن تُحذف الملفات المرفوعة في التخزين تلقائياً حفاظاً على السلامة.',
                          confirmLabel: 'حذف الحلقة',
                          destructive: true,
                          onConfirm: async () => {
                            await deletePodcastEpisode(ep.id, currentUserId);
                            toast('تم حذف الحلقة.', 'success');
                            await onRefresh();
                          },
                        })
                      }
                      className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                      aria-label="حذف الحلقة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : shows.length === 0 ? (
        <EmptyState
          icon={<Radio className="w-7 h-7" />}
          title="لا توجد برامج بودكاست بعد"
          description="أضف برنامجاً صوتياً أولاً لتتمكن من تنظيم الحلقات وتحديد اسم المقدم والتصنيف."
          actionLabel="برنامج جديد"
          onAction={openNewShow}
        />
      ) : (
        <div className="ios-card divide-y divide-[var(--border-hairline)] overflow-hidden">
          {shows.map((s) => (
            <div key={s.id} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {s.cover_image_url ? (
                  <img
                    src={s.cover_image_url}
                    alt={s.title}
                    className="w-12 h-12 rounded-xl object-cover shrink-0 bg-surface-subtle"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-surface-subtle flex items-center justify-center shrink-0 text-ink-muted">
                    <Radio className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-bold text-ink truncate">
                    {s.title}{' '}
                    {!s.is_active && <span className="text-xs font-normal text-ink-muted">(مخفي)</span>}
                  </p>
                  <p className="text-xs text-ink-muted truncate">تقديم: {s.host_name}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => startEditShow(s)}
                  className="ios-tap min-h-[34px] px-3 rounded-full bg-accent-soft text-accent text-xs font-semibold cursor-pointer"
                >
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onConfirm({
                      title: `حذف البرنامج «${s.title}»؟`,
                      description: 'سيؤدي حذف البرنامج إلى حذف جميع الحلقات المرتبطة به.',
                      confirmLabel: 'حذف البرنامج',
                      destructive: true,
                      onConfirm: async () => {
                        await deletePodcastShow(s.id, currentUserId);
                        toast('تم حذف البرنامج.', 'success');
                        await onRefresh();
                      },
                    })
                  }
                  className="p-2 rounded-full text-ink-muted hover:text-red-600 cursor-pointer"
                  aria-label="حذف البرنامج"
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
