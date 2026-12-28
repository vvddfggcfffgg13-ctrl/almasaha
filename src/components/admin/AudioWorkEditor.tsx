import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  Film,
  Loader2,
  Music,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { formatSupabaseError, STORAGE_BUCKETS } from '../../lib/supabase';
import {
  AUDIO_WORK_CATEGORIES,
  AUDIO_WORKS_STORAGE_FOLDER,
  getAudioWorkCategory,
  type AudioWork,
  type AudioWorkType,
} from '../../lib/audioWorksConfig';
import {
  classifyAudioUrl,
  fromDatetimeLocalValue,
  getYouTubeEmbedUrl,
  isValidHttpUrl,
  isYouTubeUrl,
  toDatetimeLocalValue,
  type AudioSourceKind,
} from '../../lib/mediaMeta';
import type { FetchedMediaInfo } from '../../lib/urlMediaFetcher';
import { formatDuration, slugify } from '../../lib/utils';
import {
  deleteStorageObjectByPath,
  extractStoragePathFromPublicUrl,
  saveAudioWork,
} from '../../services/adminService';
import { MediaUploadField } from './MediaUploadField';
import { UnifiedMediaSourcePanel, type UnifiedMethod } from './UnifiedMediaSourcePanel';
import { AlmasahaVideoPlayer } from '../media/AlmasahaVideoPlayer';

interface AudioWorkEditorProps {
  work?: AudioWork | null;
  actorId: string;
  onSaved: (saved: AudioWork) => void;
  onCancel: () => void;
}

export function AudioWorkEditor({ work, actorId, onSaved, onCancel }: AudioWorkEditorProps) {
  const { toast } = useToast();

  const detectInitialKind = (target?: AudioWork | null): AudioSourceKind => {
    if (target?.source_kind) return target.source_kind;
    const detected = classifyAudioUrl(target?.audio_url);
    return detected === 'invalid' ? 'storage' : detected;
  };

  const initialKind = detectInitialKind(work);

  const [title, setTitle] = useState(work?.title ?? '');
  const [slug, setSlug] = useState(work?.slug ?? '');
  const [workType, setWorkType] = useState<AudioWorkType>(work?.work_type ?? 'audio_poems');
  const [poetName, setPoetName] = useState(work?.poet_name ?? '');
  const [performerName, setPerformerName] = useState(work?.performer_name ?? '');
  const [composerName, setComposerName] = useState(work?.composer_name ?? '');
  const [guestName, setGuestName] = useState(work?.guest_name ?? '');
  const [productionYear, setProductionYear] = useState(work?.production_year ?? '');
  const [lyrics, setLyrics] = useState(work?.lyrics ?? '');
  const [description, setDescription] = useState(work?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(work?.cover_image_url ?? '');
  const [videoUrl, setVideoUrl] = useState(work?.video_url ?? '');
  const [showVideo, setShowVideo] = useState<boolean>(work?.show_video === true);
  const [audioUrl, setAudioUrl] = useState(work?.audio_url ?? '');
  const [sourceKind, setSourceKind] = useState<AudioSourceKind>(initialKind);
  const [method, setMethod] = useState<UnifiedMethod>(
    initialKind === 'storage' && work?.audio_url ? 'upload' : 'link'
  );
  const [audioFileName, setAudioFileName] = useState(work?.source_file_name ?? '');
  const [audioFileSize, setAudioFileSize] = useState(work?.source_file_size ?? 0);
  const [sourceName, setSourceName] = useState(work?.source_name ?? '');
  const [sourceUrl, setSourceUrl] = useState(work?.source_url ?? '');
  const [durationSeconds, setDurationSeconds] = useState<number>(work?.duration_seconds ?? 0);
  const [publishedAt, setPublishedAt] = useState<string>(
    toDatetimeLocalValue(work?.published_at ?? new Date().toISOString())
  );
  const [isPublished, setIsPublished] = useState<boolean>(work?.is_published ?? false);
  const [saving, setSaving] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [showSlugEdit, setShowSlugEdit] = useState(false);
  const [coverPreviewError, setCoverPreviewError] = useState(false);

  const selectedCategory = getAudioWorkCategory(workType);

  useEffect(() => {
    const nextKind = detectInitialKind(work);
    setTitle(work?.title ?? '');
    setSlug(work?.slug ?? '');
    setWorkType(work?.work_type ?? 'audio_poems');
    setPoetName(work?.poet_name ?? '');
    setPerformerName(work?.performer_name ?? '');
    setComposerName(work?.composer_name ?? '');
    setGuestName(work?.guest_name ?? '');
    setProductionYear(work?.production_year ?? '');
    setLyrics(work?.lyrics ?? '');
    setDescription(work?.description ?? '');
    setCoverUrl(work?.cover_image_url ?? '');
    setVideoUrl(work?.video_url ?? '');
    setShowVideo(work?.show_video === true);
    setAudioUrl(work?.audio_url ?? '');
    setSourceKind(nextKind);
    setMethod(nextKind === 'storage' && work?.audio_url ? 'upload' : 'link');
    setAudioFileName(work?.source_file_name ?? '');
    setAudioFileSize(work?.source_file_size ?? 0);
    setSourceName(work?.source_name ?? '');
    setSourceUrl(work?.source_url ?? '');
    setDurationSeconds(work?.duration_seconds ?? 0);
    setPublishedAt(toDatetimeLocalValue(work?.published_at ?? new Date().toISOString()));
    setIsPublished(work?.is_published ?? false);
    setLastError(null);
    setShowSlugEdit(false);
  }, [work?.id]);

  const handleFetchedMetadata = (info: FetchedMediaInfo) => {
    if (info.title && !title.trim()) {
      setTitle(info.title);
      if (!work && !showSlugEdit) setSlug(slugify(info.title));
    }
    if (info.authorName && !performerName.trim()) {
      setPerformerName(info.authorName);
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
    if (info.status === 'ok') {
      toast('تم جلب البيانات المتاحة من الرابط بنجاح.', 'success');
    } else if (info.status === 'partial') {
      toast('تم جلب جزء من البيانات — أكمل الحقول المتبقية يدوياً.', 'info');
    } else {
      toast(info.message, 'error');
    }
  };

  const handleRemoveUploadedAudio = async () => {
    const previousUrl = audioUrl;
    setAudioUrl('');
    setAudioFileName('');
    setAudioFileSize(0);
    const storagePath = extractStoragePathFromPublicUrl(previousUrl, STORAGE_BUCKETS.podcastAudio);
    if (storagePath) {
      try {
        await deleteStorageObjectByPath(STORAGE_BUCKETS.podcastAudio, storagePath, actorId);
      } catch {
        // Admins only can delete storage objects; do not block clearing the field
      }
    }
  };

  const handleSave = async (publishTarget?: boolean) => {
    setLastError(null);
    const cleanTitle = title.trim();
    const cleanAudio = audioUrl.trim();
    const targetPublished = publishTarget !== undefined ? publishTarget : isPublished;

    if (!cleanTitle) {
      const msg = 'يرجى إدخال عنوان العمل الصوتي.';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }
    if (!cleanAudio) {
      const msg = 'يرجى لصق رابط صوتي صالح / YouTube رسمي أو رفع ملف MP3 اختيارياً.';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }

    const effectiveKind: AudioSourceKind = isYouTubeUrl(cleanAudio)
      ? 'youtube'
      : sourceKind === 'storage'
      ? 'storage'
      : 'direct';

    if (effectiveKind === 'direct' && !isValidHttpUrl(cleanAudio)) {
      const msg = 'الرابط الصوتي المباشر غير صالح. يجب أن يبدأ بـ http:// أو https://';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }
    if (effectiveKind === 'youtube' && !getYouTubeEmbedUrl(cleanAudio)) {
      const msg = 'رابط YouTube غير صالح. يرجى لصق رابط فيديو YouTube رسمي صحيح.';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }

    const cleanCover = coverUrl.trim();
    if (cleanCover && !isValidHttpUrl(cleanCover)) {
      const msg = 'رابط صورة الغلاف غير صالح. يجب أن يبدأ بـ https:// أو http://';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }

    const cleanVideoUrl = videoUrl.trim();
    if (cleanVideoUrl && !isValidHttpUrl(cleanVideoUrl)) {
      const msg = 'رابط الفيديو الاختياري غير صالح. يجب أن يبدأ بـ https:// أو http://';
      setLastError(msg);
      toast(msg, 'error');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveAudioWork(
        {
          id: work?.id,
          title: cleanTitle,
          slug: slug.trim() || slugify(cleanTitle),
          description: description.trim(),
          audio_url: cleanAudio,
          cover_image_url: cleanCover || null,
          duration_seconds: Math.max(0, Math.round(Number(durationSeconds) || 0)),
          published_at: fromDatetimeLocalValue(publishedAt) || new Date().toISOString(),
          is_published: targetPublished,
          work_type: workType,
          poet_name: poetName.trim(),
          performer_name: performerName.trim(),
          composer_name: composerName.trim() || undefined,
          guest_name: guestName.trim() || undefined,
          production_year: productionYear.trim() || undefined,
          lyrics: lyrics.trim() || undefined,
          source_kind: effectiveKind,
          source_file_name: effectiveKind === 'storage' ? audioFileName : undefined,
          source_file_size: effectiveKind === 'storage' ? audioFileSize : undefined,
          source_name: sourceName.trim() || undefined,
          source_url: sourceUrl.trim() || undefined,
          video_url: cleanVideoUrl || undefined,
          show_video: showVideo,
        },
        actorId
      );

      setSourceKind(saved.source_kind);
      setIsPublished(saved.is_published);
      setSlug(saved.slug);
      toast(
        saved.is_published ? 'تم حفظ ونشر العمل الصوتي.' : 'تم حفظ العمل كمسودة مع الاحتفاظ بالملفات.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      const msg = formatSupabaseError(err, 'فشل حفظ العمل الصوتي. بياناتك محفوظة في النموذج.');
      setLastError(msg);
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="ios-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="ios-tap w-9 h-9 rounded-full bg-surface-subtle hover:bg-surface hairline inline-flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
            aria-label="العودة إلى قائمة الأعمال"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink truncate">
              {work ? `تعديل: ${work.title}` : 'إضافة عمل إلى الأغاني والشعر الصوتي'}
            </h2>
            <p className="text-xs text-ink-muted">
              {isPublished ? 'الحالة الحالية: منشور' : 'الحالة الحالية: مسودة'} · استيراد من رابط أو رفع من الجهاز اختيارياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {work?.slug && (
            <a
              href={`/audio/${work.slug}${!isPublished ? '?preview=1' : ''}`}
              target="_blank"
              rel="noreferrer"
              className="ios-tap min-h-[38px] px-3.5 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-medium text-ink inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isPublished ? 'فتح الصفحة' : 'معاينة المسودة'}</span>
            </a>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="ios-tap min-h-[38px] px-4 rounded-full bg-surface-subtle hover:bg-surface hairline text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ كمسودة</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="ios-tap min-h-[38px] px-4 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music className="w-3.5 h-3.5" />}
            <span>{isPublished ? 'حفظ التعديلات' : 'نشر العمل'}</span>
          </button>
        </div>
      </div>

      {/* Inline error banner — never closes modal/editor */}
      {lastError && (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3.5 flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lastError}</span>
        </div>
      )}

      {/* Copyright & Licensing Notice */}
      <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex items-start gap-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-amber-900 dark:text-amber-100 space-y-1">
          <p className="font-bold">تنبيه حقوق النشر والملكية الفكرية</p>
          <p>
            يجب أن يكون رفع أو استيراد أي أغنية أو قصيدة مسجّلة بموافقة صاحب الحقوق أو بترخيص يسمح
            بالنشر. لا نستخرج صوت YouTube أو نتجاوز حماية أي منصة؛ نستخدم التضمين الرسمي عندما يكون متاحاً.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main Column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Unified Two-Method Media Source */}
          <section className="ios-card p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-ink">مصدر العمل الصوتي</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                اختر الاستيراد من رابط لجلب البيانات المتاحة تلقائياً، أو رفع ملف MP3 من جهازك اختيارياً.
              </p>
            </div>

            <UnifiedMediaSourcePanel
              kind="audio"
              method={method}
              onMethodChange={setMethod}
              mediaUrl={audioUrl}
              onMediaUrlChange={setAudioUrl}
              providerMode={sourceKind === 'invalid' ? 'direct' : sourceKind}
              onProviderModeChange={(next) => {
                setSourceKind(next === 'vimeo' ? 'direct' : next);
              }}
              fileName={audioFileName}
              fileSize={audioFileSize}
              bucket={STORAGE_BUCKETS.podcastAudio}
              folder={AUDIO_WORKS_STORAGE_FOLDER}
              actorId={actorId}
              accept=".mp3,.m4a,.mp4,.wav,.ogg,audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/x-m4a"
              uploadLabel="اختيار ورفع ملف صوتي (MP3)"
              uploadHint="يدعم MP3، M4A، WAV، OGG حتى 100 MB (اختياري)."
              linkLabel="رابط العمل الصوتي (رابط MP3 مباشر أو YouTube رسمي)"
              linkPlaceholder="https://www.youtube.com/watch?v=... أو https://example.com/poem.mp3"
              sourceName={sourceName}
              onSourceNameChange={setSourceName}
              sourceUrl={sourceUrl}
              onSourceUrlChange={setSourceUrl}
              title={title}
              coverUrl={coverUrl}
              onDurationDetected={(secs) => {
                if (secs > 0 && durationSeconds === 0) setDurationSeconds(secs);
              }}
              onFetched={handleFetchedMetadata}
              onUploaded={({ asset, publicUrl, durationSeconds: extracted }) => {
                setAudioUrl(publicUrl);
                setAudioFileName(asset.file_name);
                setAudioFileSize(asset.size_bytes);
                if (extracted && extracted > 0) setDurationSeconds(extracted);
                toast('تم رفع الملف الصوتي والتحقق من وجوده في التخزين بنجاح.', 'success');
              }}
              onRemoveUploaded={handleRemoveUploadedAudio}
              onError={(msg) => setLastError(msg)}
            />
          </section>

          {/* Optional Separate Video Display & Toggle */}
          <section className="ios-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-ink inline-flex items-center gap-2">
                  <Film className="w-4 h-4 text-accent" />
                  <span>عرض الفيديو الاختياري (منفصل عن مشغّل الصوت)</span>
                </h3>
                <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                  يبقى مشغّل المساحة الصوتي مخصصاً للصوت فقط. عند التفعيل يظهر قسم الفيديو بشكل مستقل داخل صفحة العمل.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-subtle/75 hairline">
              <span className="text-xs font-bold text-ink">تشغيل عرض الفيديو</span>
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
              <label htmlFor="aw-video-url" className="block text-xs font-semibold text-ink">
                رابط الفيديو الاختياري (YouTube أو Vimeo أو رابط MP4 مباشر)
              </label>
              <input
                id="aw-video-url"
                type="url"
                dir="ltr"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... أو https://example.com/video.mp4"
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
              />
              <p className="text-[11px] text-ink-muted leading-relaxed">
                عند ترك «تشغيل عرض الفيديو» على «لا» لن يظهر أي فيديو أو نافذة تضمين للزوار حتى لو أُضيف الرابط.
              </p>
            </div>

            {!showVideo && isYouTubeUrl(audioUrl) && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3 flex items-start gap-2 text-[11px] leading-relaxed text-amber-900 dark:text-amber-100">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  مصدر الصوت الحالي هو رابط YouTube بينما عرض الفيديو مضبوط على «لا». لن يُعامل رابط YouTube كملف صوتي مباشر ولن يظهر للزوار؛ أضف ملف MP3 مباشر للاستماع أو فعّل «نعم» لإظهار تضمين الفيديو الرسمي.
                </span>
              </div>
            )}

            {showVideo && (() => {
              const previewUrl =
                videoUrl.trim() || (isYouTubeUrl(audioUrl.trim()) ? audioUrl.trim() : '');
              if (!previewUrl) {
                return (
                  <p className="text-[11px] text-ink-muted">
                    أضف رابط فيديو أعلاه (أو رابط YouTube في مصدر الصوت) ليظهر الفيديو داخل صفحة العمل.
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
                    subtitle={performerName.trim() || poetName.trim() || undefined}
                  />
                </div>
              );
            })()}
          </section>

          {/* Core Work Info */}
          <section className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">بيانات العمل الصوتي</h3>

            <div className="space-y-1.5">
              <label htmlFor="aw-title" className="block text-xs font-semibold text-ink">
                عنوان العمل <span className="text-rose-500">*</span>
              </label>
              <input
                id="aw-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!work && !showSlugEdit) setSlug(slugify(e.target.value));
                }}
                placeholder="مثال: قصيدة ليل الفرات أو أغنية يا دجلة..."
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="aw-poet" className="block text-xs font-semibold text-ink">
                  {selectedCategory.poetHint}
                </label>
                <input
                  id="aw-poet"
                  type="text"
                  value={poetName}
                  onChange={(e) => setPoetName(e.target.value)}
                  placeholder="اتركه فارغاً إن لم ينطبق على العمل"
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="aw-performer" className="block text-xs font-semibold text-ink">
                  {selectedCategory.performerHint}
                </label>
                <input
                  id="aw-performer"
                  type="text"
                  value={performerName}
                  onChange={(e) => setPerformerName(e.target.value)}
                  placeholder="اتركه فارغاً إن لم ينطبق على العمل"
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <label htmlFor="aw-composer" className="block text-xs font-semibold text-ink">
                  الملحن / المؤلف الموسيقي (اختياري)
                </label>
                <input
                  id="aw-composer"
                  type="text"
                  value={composerName}
                  onChange={(e) => setComposerName(e.target.value)}
                  placeholder="اختياري"
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="aw-guest" className="block text-xs font-semibold text-ink">
                  الضيف أو المشارك (اختياري)
                </label>
                <input
                  id="aw-guest"
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="اختياري"
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="aw-year" className="block text-xs font-semibold text-ink">
                  سنة الإنتاج (اختياري)
                </label>
                <input
                  id="aw-year"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={productionYear}
                  onChange={(e) => setProductionYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                  placeholder="مثال: 2025"
                  dir="ltr"
                  className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-sm font-mono text-ink text-right outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="aw-desc" className="block text-xs font-semibold text-ink">
                وصف العمل
              </label>
              <textarea
                id="aw-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="نبذة عن القصيدة أو الأغنية، مناسبة التسجيل، أو ملاحظات الإلقاء..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent leading-relaxed resize-y"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="aw-lyrics" className="block text-xs font-semibold text-ink">
                كلمات القصيدة / الأغنية (اختياري — بما تسمح به الحقوق)
              </label>
              <textarea
                id="aw-lyrics"
                rows={5}
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder="أضف نص القصيدة أو كلمات الأغنية فقط عند امتلاك الحق أو الترخيص بنشرها..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent leading-relaxed resize-y"
              />
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowSlugEdit((v) => !v)}
                className="text-xs text-ink-muted hover:text-accent cursor-pointer"
              >
                {showSlugEdit ? 'إخفاء الرابط المختصر' : 'تخصيص الرابط المختصر (Slug)'}
              </button>
              {showSlugEdit && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-xs text-ink-muted font-mono shrink-0" dir="ltr">
                    /audio/
                  </span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    dir="ltr"
                    placeholder="work-slug"
                    className="flex-1 min-h-[36px] px-3 rounded-xl bg-canvas hairline text-xs font-mono text-ink outline-none focus:border-accent"
                  />
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sidebar Column */}
        <div className="space-y-5">
          <section className="ios-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">نوع العمل وتصنيفه</h3>
            <select
              value={workType}
              onChange={(e) => setWorkType(e.target.value as AudioWorkType)}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-canvas hairline text-sm text-ink outline-none focus:border-accent"
            >
              {AUDIO_WORK_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-ink-muted leading-relaxed">
              {selectedCategory.description}
            </p>
          </section>

          <section className="ios-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-ink">صورة الغلاف (اختياري)</h3>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              تظهر صورة الغلاف في البطاقات وصفحة العمل فقط، ولا تظهر داخل مشغل الصوت.
            </p>

            <div className="space-y-1.5">
              <label htmlFor="aw-cover-url" className="block text-xs font-semibold text-ink-secondary">
                رابط صورة الغلاف (اختياري)
              </label>
              <input
                id="aw-cover-url"
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => {
                  setCoverUrl(e.target.value);
                  setCoverPreviewError(false);
                }}
                placeholder="https://example.com/cover.jpg"
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-canvas hairline text-xs text-ink text-right outline-none focus:border-accent"
              />
            </div>

            {coverUrl.trim() && (
              coverPreviewError ? (
                <div className="p-3 rounded-xl bg-amber-500/12 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>تعذّر تحميل معاينة الغلاف من هذا الرابط. تحقق من صلاحيته.</span>
                </div>
              ) : (
                <div className="aspect-square w-full max-w-[220px] rounded-2xl overflow-hidden hairline bg-surface-subtle mx-auto">
                  <img
                    src={coverUrl.trim()}
                    alt={title || 'معاينة غلاف العمل الصوتي'}
                    onError={() => setCoverPreviewError(true)}
                    className="w-full h-full object-cover"
                  />
                </div>
              )
            )}

            <MediaUploadField
              kind="image"
              bucket={STORAGE_BUCKETS.podcastCovers}
              folder={AUDIO_WORKS_STORAGE_FOLDER}
              actorId={actorId}
              accept="image/jpeg,image/png,image/webp"
              label="أو رفع صورة غلاف من الجهاز (اختياري)"
              hint="JPG أو PNG أو WebP حتى 10 MB — يمكنك الاعتماد على الرابط وحده دون رفع ملف."
              currentUrl={coverUrl}
              onUploaded={({ publicUrl }) => {
                setCoverUrl(publicUrl);
                setCoverPreviewError(false);
                toast('تم رفع صورة الغلاف بنجاح.', 'success');
              }}
              onRemove={() => {
                setCoverUrl('');
                setCoverPreviewError(false);
              }}
              onError={(msg) => toast(msg, 'error')}
            />
          </section>

          <section className="ios-card p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">النشر والتفاصيل</h3>

            <div className="space-y-1.5">
              <label htmlFor="aw-duration" className="block text-xs font-semibold text-ink">
                مدة العمل (بالثواني)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="aw-duration"
                  type="number"
                  min={0}
                  step={1}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Math.max(0, Number(e.target.value) || 0))}
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-canvas hairline text-sm font-mono tabular-nums text-ink outline-none focus:border-accent"
                />
                <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
                  {formatDuration(durationSeconds)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="aw-date" className="block text-xs font-semibold text-ink">
                تاريخ الإضافة / النشر
              </label>
              <input
                id="aw-date"
                type="datetime-local"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                dir="ltr"
                className="w-full min-h-[40px] px-3 rounded-xl bg-canvas hairline text-xs font-mono text-ink outline-none focus:border-accent"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-ink">حالة العمل</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsPublished(false)}
                  className={`ios-tap min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                    !isPublished
                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30'
                      : 'bg-surface-subtle text-ink-muted hairline'
                  }`}
                >
                  مسودة
                </button>
                <button
                  type="button"
                  onClick={() => setIsPublished(true)}
                  className={`ios-tap min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${
                    isPublished
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30'
                      : 'bg-surface-subtle text-ink-muted hairline'
                  }`}
                >
                  منشور
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
