import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileClock,
  Film,
  Headphones,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  savePodcastEpisode,
  savePodcastShow,
} from '../../services/adminService';
import {
  STORAGE_BUCKETS,
  formatSupabaseError,
  isSupabaseConfigured,
} from '../../lib/supabase';
import {
  getEditorDraft,
  hasMeaningfulDraftContent,
  removeEditorDraft,
  saveEditorDraft,
  type PodcastDraftFields,
  type SavedEditorDraft,
} from '../../lib/editorDrafts';
import {
  classifyAudioUrl,
  fromDatetimeLocalValue,
  getMediaExtraMeta,
  isSoundCloudUrl,
  isSpotifyUrl,
  isValidHttpUrl,
  isYouTubeUrl,
  parseYouTubeVideoId,
  saveMediaExtraMeta,
  toDatetimeLocalValue,
} from '../../lib/mediaMeta';
import { resolveSoundCloudTrack } from '../../lib/soundcloud';
import type { FetchedMediaInfo } from '../../lib/urlMediaFetcher';
import { formatDuration, slugify } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { MediaUploadField } from './MediaUploadField';
import { UnifiedMediaSourcePanel, type UnifiedMethod } from './UnifiedMediaSourcePanel';
import { AlmasahaVideoPlayer } from '../media/AlmasahaVideoPlayer';
import { PlayerLogoPicker } from './PlayerLogoPicker';
import { normalizePlayerLogoId, type PlayerLogoId } from '../../lib/playerLogos';
import type { Category, PodcastEpisode, PodcastShow } from '../../types/database';

type AudioSourceMode = 'upload' | 'direct' | 'youtube' | 'soundcloud' | 'spotify';
type SaveStatus = 'idle' | 'saving' | 'saved_db' | 'saved_local' | 'error_local';

interface PodcastEditorProps {
  episode: PodcastEpisode | null;
  initialDraft?: SavedEditorDraft<PodcastDraftFields> | null;
  shows: PodcastShow[];
  categories: Category[];
  actorId: string;
  onShowCreated: (show: PodcastShow) => void;
  onSaved: (episode: PodcastEpisode) => void;
  onCancel: () => void;
}

export function PodcastEditor({
  episode,
  initialDraft,
  shows,
  categories,
  actorId,
  onShowCreated,
  onSaved,
  onCancel,
}: PodcastEditorProps) {
  const { toast } = useToast();
  const initialMeta = episode ? getMediaExtraMeta('episode', episode.slug || episode.id) : {};
  const d = initialDraft?.data;

  const detectInitialMode = (): AudioSourceMode => {
    if (d?.sourceMode) return d.sourceMode;
    if (!episode?.audio_url) return 'upload';
    const kind = classifyAudioUrl(episode.audio_url);
    if (kind === 'soundcloud') return 'soundcloud';
    if (kind === 'spotify') return 'spotify';
    if (kind === 'youtube') return 'youtube';
    if (kind === 'direct') return 'direct';
    return 'upload';
  };

  const initialMode = detectInitialMode();

  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(episode);
  const [title, setTitle] = useState(d?.title ?? episode?.title ?? '');
  const [subtitle, setSubtitle] = useState(d?.subtitle ?? initialMeta.subtitle ?? '');
  const [description, setDescription] = useState(d?.description ?? episode?.description ?? '');
  const [showId, setShowId] = useState(d?.showId ?? episode?.show_id ?? shows[0]?.id ?? '');
  const [episodeNumber, setEpisodeNumber] = useState(
    d?.episodeNumber ?? (episode?.episode_number ? String(episode.episode_number) : '')
  );
  const [publishedAt, setPublishedAt] = useState(
    d?.publishedAt ?? toDatetimeLocalValue(episode?.published_at)
  );
  const [durationSeconds, setDurationSeconds] = useState(
    d?.durationSeconds ?? episode?.duration_seconds ?? 0
  );
  const [isPublished, setIsPublished] = useState(episode?.is_published ?? false);

  const [coverUrl, setCoverUrl] = useState(d?.coverUrl ?? episode?.cover_image_url ?? '');
  const [coverFileName, setCoverFileName] = useState('');
  const [coverFileSize, setCoverFileSize] = useState(0);
  const [coverPreviewError, setCoverPreviewError] = useState(false);
  const [videoUrl, setVideoUrl] = useState(d?.videoUrl ?? episode?.video_url ?? '');
  const [showVideo, setShowVideo] = useState<boolean>(
    d ? d.showVideo === true : episode?.show_video === true
  );
  const [playerLogoId, setPlayerLogoId] = useState<PlayerLogoId>(
    normalizePlayerLogoId(d?.playerLogoId ?? episode?.player_logo_id)
  );
  const [allowOfficialEmbed, setAllowOfficialEmbed] = useState<boolean>(
    d?.allowOfficialEmbed ?? episode?.allow_official_embed ?? true
  );
  const [showSourceLink, setShowSourceLink] = useState<boolean>(
    d?.showSourceLink ?? episode?.show_source_link ?? true
  );

  const [sourceMode, setSourceMode] = useState<AudioSourceMode>(initialMode);
  const [method, setMethod] = useState<UnifiedMethod>(
    d?.method ?? (initialMode === 'upload' && episode?.audio_url ? 'upload' : 'link')
  );
  const [audioUrl, setAudioUrl] = useState(d?.audioUrl ?? episode?.audio_url ?? '');
  const [audioFileName, setAudioFileName] = useState(
    d?.audioFileName ?? initialMeta.source_file_name ?? ''
  );
  const [audioFileSize, setAudioFileSize] = useState(
    d?.audioFileSize ?? initialMeta.source_file_size ?? 0
  );
  const [sourceName, setSourceName] = useState(d?.sourceName ?? initialMeta.source_name ?? '');
  const [sourceUrl, setSourceUrl] = useState(d?.sourceUrl ?? initialMeta.source_url ?? '');

  // Optional SEO & cover metadata (localStorage without altering DB schema)
  const [seoOpen, setSeoOpen] = useState(false);
  const [slug, setSlug] = useState(d?.slug ?? episode?.slug ?? '');
  const [seoTitle, setSeoTitle] = useState(d?.seoTitle ?? initialMeta.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(
    d?.seoDescription ?? initialMeta.seo_description ?? ''
  );
  const [seoKeywords, setSeoKeywords] = useState(d?.seoKeywords ?? initialMeta.seo_keywords ?? '');
  const [coverAlt, setCoverAlt] = useState(d?.coverAlt ?? initialMeta.cover_alt ?? '');
  const [coverCaption, setCoverCaption] = useState(
    d?.coverCaption ?? initialMeta.cover_caption ?? ''
  );

  // Quick inline show creator (since podcast_episodes.show_id is required)
  const [creatingShow, setCreatingShow] = useState(shows.length === 0);
  const [newShowTitle, setNewShowTitle] = useState('');
  const [newShowHost, setNewShowHost] = useState('');
  const [newShowCategoryId, setNewShowCategoryId] = useState('');
  const [newShowDesc, setNewShowDesc] = useState('');
  const [savingShow, setSavingShow] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(
    initialDraft ? 'saved_local' : episode ? 'saved_db' : 'idle'
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(initialDraft?.updatedAt ?? null);
  const [pendingRecoveryDraft, setPendingRecoveryDraft] =
    useState<SavedEditorDraft<PodcastDraftFields> | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const hydratedRef = useRef(false);
  const skipNextAutosaveRef = useRef(true);

  const collectDraftFields = (): PodcastDraftFields => ({
    title,
    subtitle,
    description,
    showId,
    episodeNumber,
    publishedAt,
    durationSeconds,
    isPublished,
    coverUrl,
    videoUrl,
    showVideo,
    playerLogoId,
    allowOfficialEmbed,
    showSourceLink,
    sourceMode,
    method,
    audioUrl,
    audioFileName,
    audioFileSize,
    sourceName,
    sourceUrl,
    slug,
    seoTitle,
    seoDescription,
    seoKeywords,
    coverAlt,
    coverCaption,
  });

  const applyDraftFields = (fields: PodcastDraftFields) => {
    skipNextAutosaveRef.current = true;
    setTitle(fields.title);
    setSubtitle(fields.subtitle);
    setDescription(fields.description);
    setShowId(fields.showId);
    setEpisodeNumber(fields.episodeNumber);
    setPublishedAt(fields.publishedAt);
    setDurationSeconds(fields.durationSeconds);
    setCoverUrl(fields.coverUrl);
    setVideoUrl(fields.videoUrl);
    setShowVideo(fields.showVideo === true);
    setPlayerLogoId(normalizePlayerLogoId(fields.playerLogoId));
    setAllowOfficialEmbed(fields.allowOfficialEmbed ?? true);
    setShowSourceLink(fields.showSourceLink ?? true);
    setSourceMode(fields.sourceMode);
    setMethod(fields.method);
    setAudioUrl(fields.audioUrl);
    setAudioFileName(fields.audioFileName);
    setAudioFileSize(fields.audioFileSize);
    setSourceName(fields.sourceName);
    setSourceUrl(fields.sourceUrl);
    setSlug(fields.slug);
    setSeoTitle(fields.seoTitle);
    setSeoDescription(fields.seoDescription);
    setSeoKeywords(fields.seoKeywords);
    setCoverAlt(fields.coverAlt);
    setCoverCaption(fields.coverCaption);
  };

  useEffect(() => {
    if (!showId && shows.length > 0) {
      setShowId(shows[0].id);
    }
  }, [shows, showId]);

  useEffect(() => {
    if (episode && episode.id !== currentEpisode?.id) {
      setCurrentEpisode(episode);
    }
    if (!initialDraft && !hydratedRef.current) {
      hydratedRef.current = true;
      const existing = getEditorDraft<PodcastDraftFields>(
        'podcast_episode',
        actorId,
        episode?.id ?? null
      );
      if (existing && !existing.syncedToServer && hasMeaningfulDraftContent(existing.data)) {
        setPendingRecoveryDraft(existing);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode?.id, actorId]);

  // Debounced reliable local autosave so edits survive route change, refresh, and browser close
  useEffect(() => {
    if (skipNextAutosaveRef.current) {
      skipNextAutosaveRef.current = false;
      return;
    }
    if (pendingRecoveryDraft) return;

    const fields = collectDraftFields();
    if (!hasMeaningfulDraftContent(fields)) return;

    const timer = window.setTimeout(() => {
      const savedLocal = saveEditorDraft<PodcastDraftFields>({
        kind: 'podcast_episode',
        actorId,
        targetId: currentEpisode?.id ?? null,
        serverSnapshotAt: currentEpisode?.published_at ?? null,
        titlePreview: fields.title || 'مسودة حلقة بودكاست',
        data: fields,
        syncedToServer: false,
      });
      if (savedLocal) {
        setSaveStatus((prev) => (prev === 'error_local' ? 'error_local' : 'saved_local'));
        setLastSavedAt(savedLocal.updatedAt);
      }
    }, 800);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    title,
    subtitle,
    description,
    showId,
    episodeNumber,
    publishedAt,
    durationSeconds,
    coverUrl,
    videoUrl,
    showVideo,
    playerLogoId,
    allowOfficialEmbed,
    showSourceLink,
    sourceMode,
    method,
    audioUrl,
    audioFileName,
    audioFileSize,
    sourceName,
    sourceUrl,
    slug,
    seoTitle,
    seoDescription,
    seoKeywords,
    coverAlt,
    coverCaption,
    actorId,
    currentEpisode?.id,
    pendingRecoveryDraft,
  ]);

  const selectedShow = shows.find((s) => s.id === showId) ?? null;
  const directAudioKind = classifyAudioUrl(audioUrl);

  const handleCreateShow = async () => {
    if (!newShowTitle.trim() || !newShowHost.trim()) {
      toast('يرجى إدخال عنوان البرنامج واسم المقدم.', 'error');
      return;
    }
    setSavingShow(true);
    try {
      const created = await savePodcastShow(
        {
          title: newShowTitle,
          host_name: newShowHost,
          category_id: newShowCategoryId || null,
          description: newShowDesc,
          is_active: true,
        },
        actorId
      );
      onShowCreated(created);
      setShowId(created.id);
      setCreatingShow(false);
      setNewShowTitle('');
      setNewShowHost('');
      setNewShowDesc('');
      toast('تم إنشاء البرنامج الصوتي وربطه بالحلقة.', 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إنشاء البرنامج الصوتي.'), 'error');
    } finally {
      setSavingShow(false);
    }
  };

  const handleFetchedMetadata = (info: FetchedMediaInfo) => {
    if (info.title && !title.trim()) {
      setTitle(info.title);
    }
    if (info.description && !description.trim()) {
      setDescription(info.description);
    }
    if (info.thumbnailUrl && !coverUrl.trim()) {
      setCoverUrl(info.thumbnailUrl);
    }
    if (info.durationSeconds && info.durationSeconds > 0) {
      setDurationSeconds(info.durationSeconds);
    }
    if (info.authorName && creatingShow && !newShowHost.trim()) {
      setNewShowHost(info.authorName);
    }
    if (info.status === 'ok') {
      toast('تم جلب بيانات الحلقة بنجاح.', 'success');
    } else if (info.status === 'partial') {
      toast('تم جلب جزء من البيانات — أكمل الحقول المتبقية يدوياً.', 'info');
    } else {
      toast(info.message, 'error');
    }
  };

  const handleSave = async (publishState: boolean) => {
    setLastError(null);
    const cleanTitle = title.trim();
    const cleanAudioUrl = audioUrl.trim();

    const persistLocalOnly = (reason: string, isError = false) => {
      const savedLocal = saveEditorDraft<PodcastDraftFields>({
        kind: 'podcast_episode',
        actorId,
        targetId: currentEpisode?.id ?? null,
        serverSnapshotAt: currentEpisode?.published_at ?? null,
        titlePreview: cleanTitle || 'مسودة حلقة بودكاست',
        data: collectDraftFields(),
        syncedToServer: false,
      });
      if (savedLocal) {
        setLastSavedAt(savedLocal.updatedAt);
        setSaveStatus(isError ? 'error_local' : 'saved_local');
        toast(reason, isError ? 'error' : 'info');
      } else {
        setSaveStatus('error_local');
        setLastError('تعذّر حفظ المسودة محلياً في المتصفح.');
      }
    };

    // Because podcast_episodes.show_id & audio_url are NOT NULL in Supabase,
    // incomplete drafts are honestly saved locally in this browser (never faking a server save).
    if (!publishState && (!isSupabaseConfigured || !cleanTitle || !showId || !cleanAudioUrl)) {
      if (!isSupabaseConfigured) {
        persistLocalOnly('تم حفظ المسودة محلياً في هذا المتصفح (قاعدة البيانات غير مرتبطة).');
      } else {
        persistLocalOnly(
          'تم حفظ المسودة محلياً في هذا المتصفح. أضف العنوان والبرنامج ومصدر الصوت للحفظ في قاعدة البيانات.'
        );
      }
      return;
    }

    if (!cleanTitle) {
      setLastError('عنوان الحلقة مطلوب قبل النشر.');
      return;
    }
    if (!showId) {
      setLastError('يرجى اختيار برنامج صوتي أو إنشاء برنامج جديد أولاً.');
      return;
    }
    if (!cleanAudioUrl) {
      setLastError('يرجى لصق رابط حلقة صالح / SoundCloud / YouTube رسمي أو رفع ملف صوتي MP3 اختيارياً.');
      return;
    }
    const effectiveMode: AudioSourceMode = isYouTubeUrl(cleanAudioUrl)
      ? 'youtube'
      : isSoundCloudUrl(cleanAudioUrl)
      ? 'soundcloud'
      : isSpotifyUrl(cleanAudioUrl)
      ? 'spotify'
      : sourceMode === 'upload'
      ? 'upload'
      : 'direct';
    if (effectiveMode === 'youtube' && !parseYouTubeVideoId(cleanAudioUrl)) {
      setLastError('رابط YouTube غير صالح. استخدم رابط حلقة YouTube مثل https://www.youtube.com/watch?v=... أو https://youtu.be/...');
      return;
    }
    if (
      effectiveMode !== 'youtube' &&
      effectiveMode !== 'soundcloud' &&
      effectiveMode !== 'spotify' &&
      directAudioKind === 'invalid'
    ) {
      setLastError('رابط الملف الصوتي غير صالح. يرجى التأكد من أن الرابط يبدأ بـ https:// أو http://');
      return;
    }

    const cleanCoverUrl = coverUrl.trim();
    if (cleanCoverUrl && !isValidHttpUrl(cleanCoverUrl)) {
      setLastError('رابط صورة الغلاف غير صالح. يرجى التأكد من أنه يبدأ بـ https:// أو http://');
      return;
    }

    const cleanVideoUrl = videoUrl.trim();
    if (cleanVideoUrl && !isValidHttpUrl(cleanVideoUrl)) {
      setLastError('رابط الفيديو الاختياري غير صالح. يرجى التأكد من أنه يبدأ بـ https:// أو http://');
      return;
    }

    setSaving(true);
    setSaveStatus('saving');
    try {
      // Verify SoundCloud embeddability before publishing
      if (effectiveMode === 'soundcloud' && publishState) {
        const scCheck = await resolveSoundCloudTrack(cleanAudioUrl);
        if (!scCheck.ok || !scCheck.playable) {
          const msg =
            scCheck.error ||
            'لا يمكن نشر هذا الرابط لأن SoundCloud يمنع تضمينه الخارجي. يمكنك حفظه كمسودة محلية.';
          setLastError(msg);
          persistLocalOnly('التعديلات محفوظة محلياً كمسودة — تعذّر التحقق من تشغيل رابط SoundCloud للنشر.', true);
          return;
        }
      }

      const finalSlug = slugify(slug.trim() || cleanTitle);
      const saved = await savePodcastEpisode(
        {
          id: currentEpisode?.id,
          show_id: showId,
          title: cleanTitle,
          slug: finalSlug,
          description,
          audio_url: cleanAudioUrl,
          cover_image_url: cleanCoverUrl || null,
          video_url: cleanVideoUrl || null,
          show_video: showVideo,
          player_logo_id: playerLogoId,
          allow_official_embed: allowOfficialEmbed,
          show_source_link: showSourceLink,
          duration_seconds: durationSeconds,
          episode_number: episodeNumber ? Number(episodeNumber) : null,
          published_at: fromDatetimeLocalValue(publishedAt),
          is_published: publishState,
        },
        actorId
      );

      saveMediaExtraMeta('episode', [saved.id, saved.slug], {
        subtitle: subtitle.trim() || undefined,
        seo_title: seoTitle.trim() || undefined,
        seo_description: seoDescription.trim() || undefined,
        seo_keywords: seoKeywords.trim() || undefined,
        cover_alt: coverAlt.trim() || undefined,
        cover_caption: coverCaption.trim() || undefined,
        source_file_name: audioFileName || undefined,
        source_file_size: audioFileSize || undefined,
        source_name: sourceName.trim() || undefined,
        source_url: sourceUrl.trim() || undefined,
      });

      // Clear local unsynced draft after confirmed DB save
      removeEditorDraft('podcast_episode', actorId, null);
      removeEditorDraft('podcast_episode', actorId, currentEpisode?.id ?? null);
      removeEditorDraft('podcast_episode', actorId, saved.id);

      skipNextAutosaveRef.current = true;
      setCurrentEpisode(saved);
      setSourceMode(effectiveMode);
      setSlug(saved.slug);
      setIsPublished(saved.is_published);
      setSaveStatus('saved_db');
      setLastSavedAt(new Date().toISOString());
      setPendingRecoveryDraft(null);

      toast(
        publishState
          ? 'تم الحفظ في قاعدة البيانات ونشر الحلقة بنجاح.'
          : 'تم حفظ المسودة في قاعدة البيانات بنجاح.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر الحفظ على الخادم — التعديلات محفوظة محلياً كمسودة.');
      setLastError(msg);
      persistLocalOnly('تعذّر الحفظ على الخادم — تم حفظ تعديلاتك محلياً في المتصفح.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-soft-enter">
      {/* Header bar */}
      <div className="admin-glass-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="ios-tap min-h-[38px] px-3 rounded-xl admin-glass-subtle-btn inline-flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
            aria-label="العودة إلى القائمة"
          >
            <ArrowRight className="w-4 h-4" />
            <span className="hidden sm:inline">العودة إلى القائمة</span>
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-semibold text-accent">
                {currentEpisode ? 'تعديل حلقة صوتية' : 'إضافة حلقة صوتية جديدة'}
              </p>
              {saveStatus !== 'idle' && (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                    saveStatus === 'saving'
                      ? 'bg-accent-soft text-accent'
                      : saveStatus === 'saved_db'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : saveStatus === 'saved_local'
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-200'
                  }`}
                >
                  {saveStatus === 'saving' && <Loader2 className="w-3 h-3 animate-spin" />}
                  {saveStatus === 'saved_db' && <CheckCircle2 className="w-3 h-3" />}
                  {saveStatus === 'saved_local' && <FileClock className="w-3 h-3" />}
                  {saveStatus === 'error_local' && <AlertCircle className="w-3 h-3" />}
                  <span>
                    {saveStatus === 'saving'
                      ? 'جارٍ الحفظ...'
                      : saveStatus === 'saved_db'
                      ? 'تم الحفظ في قاعدة البيانات'
                      : saveStatus === 'saved_local'
                      ? 'محفوظ محلياً كمسودة (في هذا المتصفح)'
                      : 'تعذّر الحفظ على الخادم — محفوظ محلياً'}
                  </span>
                  {lastSavedAt && saveStatus !== 'saving' && (
                    <span className="font-mono opacity-80">
                      · {new Date(lastSavedAt).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  )}
                </span>
              )}
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {title.trim() || 'حلقة بودكاست بدون عنوان'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentEpisode?.slug && (
            <a
              href={`/podcast/${currentEpisode.slug}${!isPublished ? '?preview=1' : ''}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isPublished ? 'عرض الحلقة' : 'معاينة المسودة'}</span>
            </a>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="ios-tap min-h-[38px] px-4 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ المسودة</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Headphones className="w-3.5 h-3.5" />}
            <span>{isPublished ? 'حفظ التعديلات' : 'نشر الحلقة'}</span>
          </button>
        </div>
      </div>

      {/* Recovery banner when a local draft exists for this existing server record */}
      {pendingRecoveryDraft && (
        <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950 dark:text-amber-100">
          <div className="flex items-start gap-2.5 min-w-0">
            <FileClock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-bold">توجد مسودة محلية غير مزامنة لهذه الحلقة في هذا المتصفح</p>
              <p className="text-[11px] opacity-85">
                آخر حفظ محلي:{' '}
                {new Date(pendingRecoveryDraft.updatedAt).toLocaleString('ar-IQ', {
                  hour: '2-digit',
                  minute: '2-digit',
                  day: 'numeric',
                  month: 'short',
                })}
                {' '}— لن يتم استبدال نسخة قاعدة البيانات تلقائياً.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                applyDraftFields(pendingRecoveryDraft.data);
                setSaveStatus('saved_local');
                setLastSavedAt(pendingRecoveryDraft.updatedAt);
                setPendingRecoveryDraft(null);
                toast('تمت استعادة النسخة المحلية داخل المحرر.', 'success');
              }}
              className="ios-tap min-h-[34px] px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer"
            >
              استعادة النسخة المحلية
            </button>
            <button
              type="button"
              onClick={() => {
                removeEditorDraft('podcast_episode', actorId, currentEpisode?.id ?? null);
                setPendingRecoveryDraft(null);
                toast('تم الاحتفاظ بنسخة قاعدة البيانات وتجاهل المسودة المحلية.', 'info');
              }}
              className="ios-tap min-h-[34px] px-3 rounded-lg bg-surface hairline text-ink font-medium cursor-pointer"
            >
              تجاهل والاحتفاظ بنسخة الخادم
            </button>
          </div>
        </div>
      )}

      {lastError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lastError}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Main column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Basic info */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-ink">بيانات الحلقة الأساسية</h3>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                عنوان الحلقة <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!episode && !slug) {
                    // keep slug editable manually
                  }
                }}
                placeholder="مثال: قراءة في تحولات الشعر العراقي المعاصر"
                className="w-full h-11 px-4 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                عنوان فرعي (اختياري)
              </label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="سطر تمهيدي قصير يظهر أسفل العنوان في صفحة الحلقة"
                className="w-full h-10 px-4 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                وصف الحلقة
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="اكتب ملخصاً وافياً لمحاور الحلقة وضيوفها..."
                className="w-full p-4 rounded-xl bg-surface hairline text-sm text-ink leading-relaxed focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </section>

          {/* Unified Two-Method Audio Source */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-ink">مصدر الصوت والحلقة</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                ألصق رابطاً لجلب البيانات المتاحة وتضمينه أو تشغيله مباشرة، أو ارفع ملف MP3 من جهازك اختيارياً.
              </p>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-start gap-2.5 text-[11px] leading-relaxed text-amber-900 dark:text-amber-100">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                استخدم فقط الحلقات التي تملك حقوقها أو إذن نشرها. روابط YouTube تُعرض بالتضمين الرسمي دون استخراج MP3.
              </span>
            </div>

            <UnifiedMediaSourcePanel
              kind="audio"
              method={method}
              onMethodChange={setMethod}
              mediaUrl={audioUrl}
              onMediaUrlChange={setAudioUrl}
              providerMode={sourceMode === 'upload' ? 'storage' : sourceMode}
              onProviderModeChange={(next) => {
                if (next === 'storage') setSourceMode('upload');
                else if (next === 'youtube') setSourceMode('youtube');
                else if (next === 'soundcloud') setSourceMode('soundcloud');
                else if (next === 'spotify') setSourceMode('spotify');
                else setSourceMode('direct');
              }}
              fileName={audioFileName}
              fileSize={audioFileSize}
              bucket={STORAGE_BUCKETS.podcastAudio}
              folder="episodes"
              actorId={actorId}
              accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg"
              uploadLabel="رفع ملف صوتي إلى حاوية podcast-audio"
              uploadHint="يُفضّل صيغة MP3 (وتدعم الحاوية أيضاً M4A، WAV، OGG، MP4) بحد أقصى 100 MB (اختياري)."
              linkLabel="رابط الحلقة (MP3 مباشر أو SoundCloud أو Spotify أو YouTube رسمي)"
              linkPlaceholder="https://on.soundcloud.com/... أو https://open.spotify.com/episode/... أو MP3"
              sourceName={sourceName}
              onSourceNameChange={setSourceName}
              sourceUrl={sourceUrl}
              onSourceUrlChange={setSourceUrl}
              title={title}
              coverUrl={coverUrl}
              onDurationDetected={(dur) => {
                if (dur > 0 && durationSeconds === 0) setDurationSeconds(dur);
              }}
              onFetched={handleFetchedMetadata}
              onUploaded={({ asset, publicUrl, durationSeconds: dur }) => {
                setAudioUrl(publicUrl);
                setAudioFileName(asset.file_name);
                setAudioFileSize(asset.size_bytes);
                if (dur && dur > 0) setDurationSeconds(dur);
                toast(
                  dur
                    ? `تم رفع الملف والتحقق منه واستخراج المدة (${formatDuration(dur)}).`
                    : 'تم رفع الملف الصوتي والتحقق من وجوده في التخزين.',
                  'success'
                );
              }}
              onRemoveUploaded={() => {
                setAudioUrl('');
                setAudioFileName('');
                setAudioFileSize(0);
              }}
              onError={(msg) => setLastError(msg)}
            />
          </section>

          {/* Optional Separate Video Display & Toggle */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                <Film className="w-4 h-4 text-accent" />
                <span>عرض الفيديو الاختياري (منفصل عن مشغّل الصوت)</span>
              </h3>
              <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                يبقى مشغّل المساحة الصوتي مخصصاً للصوت فقط. عند التفعيل يظهر الفيديو في قسم مستقل داخل صفحة الحلقة.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-subtle/75 hairline">
              <span className="text-xs font-bold text-ink">عرض الفيديو للزوار</span>
              <div className="grid grid-cols-2 gap-1.5 w-36">
                <button
                  type="button"
                  onClick={() => setShowVideo(false)}
                  className={`ios-tap min-h-[34px] rounded-lg text-xs font-bold cursor-pointer ${
                    !showVideo
                      ? 'bg-accent text-white shadow-sm'
                      : 'bg-surface text-ink-muted hairline'
                  }`}
                >
                  لا
                </button>
                <button
                  type="button"
                  onClick={() => setShowVideo(true)}
                  className={`ios-tap min-h-[34px] rounded-lg text-xs font-bold cursor-pointer ${
                    showVideo
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-surface text-ink-muted hairline'
                  }`}
                >
                  نعم
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pod-video-url" className="block text-xs font-semibold text-ink">
                رابط الفيديو الاختياري (YouTube أو Vimeo أو رابط MP4 مباشر)
              </label>
              <input
                id="pod-video-url"
                type="url"
                dir="ltr"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... أو https://example.com/episode.mp4"
                className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none focus:ring-2 focus:ring-accent/40"
              />
              <p className="text-[11px] text-ink-muted leading-relaxed">
                الوضع الافتراضي «لا»: تبقى الحلقة صوتية فقط ولا يظهر أي مشغّل فيديو أو تضمين للزوار.
              </p>
            </div>

            {!showVideo && isYouTubeUrl(audioUrl) && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 flex items-start gap-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-100">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  مصدر الصوت الحالي هو رابط YouTube بينما عرض الفيديو مضبوط على «لا». لن يُعامل رابط YouTube كملف صوتي مباشر ولن يظهر للزوار؛ أضف ملف MP3 مباشر للاستماع أو فعّل «نعم» لعرض تضمين الفيديو الرسمي.
                </span>
              </div>
            )}

            {showVideo && (() => {
              const previewUrl =
                videoUrl.trim() || (isYouTubeUrl(audioUrl.trim()) ? audioUrl.trim() : '');
              if (!previewUrl) {
                return (
                  <p className="text-[11px] text-ink-muted">
                    أضف رابط فيديو أعلاه (أو رابط YouTube في مصدر الصوت) ليظهر الفيديو داخل صفحة الحلقة.
                  </p>
                );
              }
              if (!isValidHttpUrl(previewUrl)) {
                return (
                  <p className="text-[11px] text-rose-600 dark:text-rose-300">
                    رابط الفيديو غير صالح. يرجى التأكد من بدايته بـ https:// أو http://
                  </p>
                );
              }
              return (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-semibold text-ink-secondary">
                    معاينة الفيديو قبل النشر:
                  </p>
                  <AlmasahaVideoPlayer
                    videoUrl={previewUrl}
                    title={title.trim() || 'معاينة الفيديو'}
                    posterUrl={coverUrl.trim() || null}
                    subtitle={selectedShow?.host_name || undefined}
                  />
                </div>
              );
            })()}
          </section>

          {/* Optional SEO section */}
          <section className="admin-glass-panel overflow-hidden">
            <button
              type="button"
              onClick={() => setSeoOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-sm font-bold text-ink cursor-pointer"
            >
              <span>إعدادات SEO وصورة الغلاف (اختياري)</span>
              {seoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {seoOpen && (
              <div className="px-5 pb-5 pt-2 border-t admin-glass-divider space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      الرابط المختصر (Slug)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder={slugify(title || 'episode-slug')}
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      عنوان SEO
                    </label>
                    <input
                      type="text"
                      value={seoTitle}
                      onChange={(e) => setSeoTitle(e.target.value)}
                      placeholder={title || 'عنوان مخصص لمحركات البحث'}
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    وصف Meta
                  </label>
                  <textarea
                    rows={2}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="وصف مختصر يظهر في نتائج البحث..."
                    className="w-full p-3 rounded-xl bg-surface hairline text-xs text-ink"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      الكلمات المفتاحية (مفصولة بفاصلة)
                    </label>
                    <input
                      type="text"
                      value={seoKeywords}
                      onChange={(e) => setSeoKeywords(e.target.value)}
                      placeholder="بودكاست, أدب عراقي, حوار"
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      النص البديل لصورة الغلاف (Alt)
                    </label>
                    <input
                      type="text"
                      value={coverAlt}
                      onChange={(e) => setCoverAlt(e.target.value)}
                      placeholder="وصف موجز لصورة غلاف الحلقة"
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    وصف صورة الغلاف
                  </label>
                  <input
                    type="text"
                    value={coverCaption}
                    onChange={(e) => setCoverCaption(e.target.value)}
                    placeholder="تعليق اختياري أسفل صورة الغلاف"
                    className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                  />
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  ملاحظة: يُحفظ الرابط المختصر (Slug) مباشرة في قاعدة البيانات. أما حقول SEO الإضافية والعنوان الفرعي ووصف الغلاف فتُحفظ حالياً محلياً في المتصفح لحين إضافة أعمدة مخصصة لها في Supabase مستقبلاً (دون تعديل المخطط الحالي).
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Side metadata column */}
        <div className="lg:col-span-4 space-y-5">
          {/* Cover image */}
          <section className="admin-glass-panel p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">صورة غلاف الحلقة (اختياري)</h3>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              تظهر صورة الغلاف في بطاقة الحلقة وصفحتها فقط، ولا تظهر داخل مشغل الصوت.
            </p>

            <div className="space-y-1.5">
              <label htmlFor="pod-cover-url" className="block text-xs font-semibold text-ink-secondary">
                رابط صورة الغلاف (اختياري)
              </label>
              <input
                id="pod-cover-url"
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => {
                  setCoverUrl(e.target.value);
                  setCoverPreviewError(false);
                }}
                placeholder="https://example.com/podcast-cover.jpg"
                className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink text-right outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            {coverUrl.trim() ? (
              coverPreviewError ? (
                <div className="p-3 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>تعذّر تحميل معاينة الغلاف من هذا الرابط. تحقق من صلاحيته.</span>
                </div>
              ) : (
                <img
                  src={coverUrl.trim()}
                  alt={coverAlt || title || 'معاينة غلاف الحلقة'}
                  onError={() => setCoverPreviewError(true)}
                  className="w-full aspect-square rounded-2xl object-cover hairline"
                />
              )
            ) : (
              <div className="w-full aspect-square rounded-2xl bg-surface-subtle hairline flex flex-col items-center justify-center gap-2 text-ink-muted text-xs">
                <Headphones className="w-8 h-8 opacity-50" />
                <span>بدون صورة غلاف (يعمل بشكل طبيعي)</span>
              </div>
            )}
            <MediaUploadField
              kind="image"
              bucket={STORAGE_BUCKETS.podcastCovers}
              folder="covers"
              actorId={actorId}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              label="أو رفع غلاف من الجهاز (اختياري)"
              hint="JPG، PNG، WebP — حتى 10 MB."
              currentUrl={coverUrl}
              fileName={coverFileName}
              fileSize={coverFileSize}
              onUploaded={({ asset, publicUrl }) => {
                setCoverUrl(publicUrl);
                setCoverPreviewError(false);
                setCoverFileName(asset.file_name);
                setCoverFileSize(asset.size_bytes);
                toast('تم رفع صورة غلاف الحلقة والتحقق منها.', 'success');
              }}
              onRemove={() => {
                setCoverUrl('');
                setCoverPreviewError(false);
                setCoverFileName('');
                setCoverFileSize(0);
              }}
            />
          </section>

          {/* Animated Audio Player Logo Selector */}
          <section className="admin-glass-panel p-5 space-y-3">
            <PlayerLogoPicker value={playerLogoId} onChange={setPlayerLogoId} />
          </section>

          {/* Official Embed & Source Link Controls */}
          <section className="admin-glass-panel p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">إعدادات التشغيل والمصدر</h3>
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-subtle/75 hairline cursor-pointer">
              <input
                type="checkbox"
                checked={allowOfficialEmbed}
                onChange={(e) => setAllowOfficialEmbed(e.target.checked)}
                className="mt-0.5 accent-[var(--color-accent)]"
              />
              <span className="space-y-0.5 text-xs">
                <span className="block font-semibold text-ink">
                  السماح بالتضمين الرسمي داخل صفحة الحلقة
                </span>
                <span className="block text-[11px] text-ink-muted leading-relaxed">
                  يعرض مشغّل المنصة الرسمي (SoundCloud / Spotify / YouTube) بعناصره الإلزامية داخل الصفحة دون استخراج الصوت.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-surface-subtle/75 hairline cursor-pointer">
              <input
                type="checkbox"
                checked={showSourceLink}
                onChange={(e) => setShowSourceLink(e.target.checked)}
                className="mt-0.5 accent-[var(--color-accent)]"
              />
              <span className="space-y-0.5 text-xs">
                <span className="block font-semibold text-ink">
                  عرض رابط المصدر الأصلي للزائر
                </span>
                <span className="block text-[11px] text-ink-muted leading-relaxed">
                  يُظهر رابط المنصة الأصلية في أسفل الحلقة وعند تعذّر التضمين المباشر.
                </span>
              </span>
            </label>
          </section>

          {/* Show, Host & Category */}
          <section className="admin-glass-panel p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">البرنامج والمقدم والتصنيف</h3>
              <button
                type="button"
                onClick={() => setCreatingShow((v) => !v)}
                className="text-[11px] font-semibold text-accent inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingShow ? 'إلغاء' : 'برنامج جديد'}</span>
              </button>
            </div>

            {creatingShow ? (
              <div className="p-3.5 rounded-xl bg-surface-subtle/70 space-y-3">
                <input
                  type="text"
                  value={newShowTitle}
                  onChange={(e) => setNewShowTitle(e.target.value)}
                  placeholder="اسم البرنامج الصوتي *"
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline text-xs text-ink"
                />
                <input
                  type="text"
                  value={newShowHost}
                  onChange={(e) => setNewShowHost(e.target.value)}
                  placeholder="اسم مقدم الحلقة / البرنامج *"
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline text-xs text-ink"
                />
                <select
                  value={newShowCategoryId}
                  onChange={(e) => setNewShowCategoryId(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-surface hairline text-xs text-ink"
                >
                  <option value="">التصنيف (اختياري)</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_ar}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={newShowDesc}
                  onChange={(e) => setNewShowDesc(e.target.value)}
                  placeholder="وصف مختصر للبرنامج"
                  className="w-full p-2.5 rounded-lg bg-surface hairline text-xs text-ink"
                />
                <button
                  type="button"
                  disabled={savingShow}
                  onClick={handleCreateShow}
                  className="ios-tap w-full h-9 rounded-lg bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingShow ? 'جارٍ الإنشاء...' : 'حفظ البرنامج واختياره'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    البرنامج الصوتي <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={showId}
                    onChange={(e) => setShowId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
                  >
                    {shows.length === 0 && <option value="">لا توجد برامج — أنشئ برنامجاً أولاً</option>}
                    {shows.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} — {s.host_name}
                      </option>
                    ))}
                  </select>
                </div>
                {selectedShow && (
                  <p className="text-[11px] text-ink-muted">
                    المقدم: <strong className="text-ink">{selectedShow.host_name}</strong>
                    {selectedShow.category_id && (
                      <>
                        {' · '}
                        {categories.find((c) => c.id === selectedShow.category_id)?.name_ar || ''}
                      </>
                    )}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2 border-t admin-glass-divider">
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  رقم الحلقة
                </label>
                <input
                  type="number"
                  min={1}
                  value={episodeNumber}
                  onChange={(e) => setEpisodeNumber(e.target.value)}
                  placeholder="1"
                  className="w-full h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-ink-secondary">
                  المدة ({formatDuration(durationSeconds)})
                </label>
                <input
                  type="number"
                  min={0}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Math.max(0, Number(e.target.value) || 0))}
                  placeholder="ثانية"
                  className="w-full h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                تاريخ النشر
              </label>
              <input
                type="datetime-local"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
            </div>

            <div className="pt-2 border-t admin-glass-divider flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-ink-secondary">حالة الحلقة</span>
              <span
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  isPublished
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isPublished ? 'منشورة' : 'مسودة'}
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
