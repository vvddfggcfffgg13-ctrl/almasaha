import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Loader2,
  Save,
  Sparkles,
} from 'lucide-react';
import { saveVideo } from '../../services/adminService';
import { STORAGE_BUCKETS, formatSupabaseError } from '../../lib/supabase';
import {
  detectVideoProvider,
  extractMediaDurationFromUrl,
  fromDatetimeLocalValue,
  getMediaExtraMeta,
  getVimeoEmbedUrl,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  isValidHttpUrl,
  parseYouTubeVideoId,
  saveMediaExtraMeta,
  toDatetimeLocalValue,
  type VideoProviderKind,
} from '../../lib/mediaMeta';
import { formatDuration, slugify } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { MediaUploadField } from './MediaUploadField';
import type { Category, VideoItem } from '../../types/database';

interface VideoEditorProps {
  video: VideoItem | null;
  categories: Category[];
  actorId: string;
  onSaved: (video: VideoItem) => void;
  onCancel: () => void;
}

export function VideoEditor({
  video,
  categories,
  actorId,
  onSaved,
  onCancel,
}: VideoEditorProps) {
  const { toast } = useToast();
  const initialMeta = video ? getMediaExtraMeta('video', video.slug || video.id) : {};

  const [title, setTitle] = useState(video?.title ?? '');
  const [description, setDescription] = useState(video?.description ?? '');
  const [categoryId, setCategoryId] = useState(video?.category_id ?? '');
  const [publishedAt, setPublishedAt] = useState(toDatetimeLocalValue(video?.published_at));
  const [durationSeconds, setDurationSeconds] = useState(video?.duration_seconds ?? 0);
  const [isPublished, setIsPublished] = useState(video?.is_published ?? false);

  const [provider, setProvider] = useState<VideoProviderKind>(
    video?.embed_provider ?? (video?.video_url ? detectVideoProvider(video.video_url) : 'youtube')
  );
  const [videoUrl, setVideoUrl] = useState(video?.video_url ?? '');
  const [videoFileName, setVideoFileName] = useState(initialMeta.source_file_name ?? '');
  const [videoFileSize, setVideoFileSize] = useState(initialMeta.source_file_size ?? 0);

  const [coverUrl, setCoverUrl] = useState(video?.cover_image_url ?? '');
  const [coverFileName, setCoverFileName] = useState('');
  const [coverFileSize, setCoverFileSize] = useState(0);

  const [seoOpen, setSeoOpen] = useState(false);
  const [slug, setSlug] = useState(video?.slug ?? '');
  const [seoTitle, setSeoTitle] = useState(initialMeta.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initialMeta.seo_description ?? '');
  const [seoKeywords, setSeoKeywords] = useState(initialMeta.seo_keywords ?? '');
  const [coverAlt, setCoverAlt] = useState(initialMeta.cover_alt ?? '');
  const [coverCaption, setCoverCaption] = useState(initialMeta.cover_caption ?? '');

  const [detectingDuration, setDetectingDuration] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const youtubeEmbed = provider === 'youtube' ? getYouTubeEmbedUrl(videoUrl) : null;
  const vimeoEmbed = provider === 'vimeo' ? getVimeoEmbedUrl(videoUrl) : null;
  const ytThumb = provider === 'youtube' ? getYouTubeThumbnailUrl(videoUrl) : null;

  const handleUseYouTubeThumbnail = () => {
    if (ytThumb) {
      setCoverUrl(ytThumb);
      toast('تم تعيين الصورة المصغرة من YouTube.', 'success');
    }
  };

  const handleDetectDuration = async () => {
    if (!videoUrl.trim() || provider === 'youtube' || provider === 'vimeo') return;
    setDetectingDuration(true);
    try {
      const dur = await extractMediaDurationFromUrl(videoUrl.trim(), 'video');
      if (dur && dur > 0) {
        setDurationSeconds(dur);
        toast(`تم استخراج مدة الفيديو: ${formatDuration(dur)}`, 'success');
      } else {
        toast('تعذّر استخراج المدة تلقائياً. يمكنك إدخالها يدوياً بالثواني.', 'info');
      }
    } finally {
      setDetectingDuration(false);
    }
  };

  const handleSave = async (publishState: boolean) => {
    setLastError(null);
    if (!title.trim()) {
      setLastError('عنوان الفيديو مطلوب.');
      return;
    }
    const cleanUrl = videoUrl.trim();
    if (!cleanUrl) {
      setLastError('يرجى رفع ملف فيديو أو إدخال رابط فيديو / تضمين صالح.');
      return;
    }
    if (provider === 'youtube' && !parseYouTubeVideoId(cleanUrl)) {
      setLastError('رابط YouTube غير صالح. يرجى استخدام رابط فيديو YouTube رسمي.');
      return;
    }
    if (provider === 'vimeo' && !getVimeoEmbedUrl(cleanUrl)) {
      setLastError('رابط Vimeo غير صالح.');
      return;
    }
    if ((provider === 'direct' || provider === 'storage') && !isValidHttpUrl(cleanUrl)) {
      setLastError('رابط الفيديو غير صالح. يجب أن يبدأ بـ https:// أو http://');
      return;
    }

    setSaving(true);
    try {
      const finalSlug = slugify(slug.trim() || title.trim());
      const saved = await saveVideo(
        {
          id: video?.id,
          title,
          slug: finalSlug,
          description,
          cover_image_url: coverUrl || ytThumb || null,
          video_url: cleanUrl,
          embed_provider: provider,
          category_id: categoryId || null,
          duration_seconds: durationSeconds,
          published_at: fromDatetimeLocalValue(publishedAt),
          is_published: publishState,
        },
        actorId
      );

      saveMediaExtraMeta('video', [saved.id, saved.slug], {
        seo_title: seoTitle.trim() || undefined,
        seo_description: seoDescription.trim() || undefined,
        seo_keywords: seoKeywords.trim() || undefined,
        cover_alt: coverAlt.trim() || undefined,
        cover_caption: coverCaption.trim() || undefined,
        source_file_name: videoFileName || undefined,
        source_file_size: videoFileSize || undefined,
      });

      setSlug(saved.slug);
      setIsPublished(saved.is_published);
      toast(
        publishState ? 'تم حفظ الفيديو ونشره للزوار بنجاح.' : 'تم حفظ الفيديو كمسودة بنجاح.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر حفظ الفيديو.');
      setLastError(msg);
      toast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 animate-soft-enter">
      {/* Header */}
      <div className="admin-glass-panel p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="ios-tap w-9 h-9 rounded-xl admin-glass-subtle-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="العودة"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-accent">
              {video ? 'تعديل مادة مرئية' : 'إضافة فيديو جديد'}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {title.trim() || 'فيديو بدون عنوان'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {video?.slug && (
            <a
              href={`/video/${video.slug}${!isPublished ? '?preview=1' : ''}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{isPublished ? 'عرض الفيديو' : 'معاينة المسودة'}</span>
            </a>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(false)}
            className="ios-tap min-h-[38px] px-4 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ كمسودة</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
            <span>{isPublished ? 'حفظ التعديلات (منشور)' : 'نشر الفيديو'}</span>
          </button>
        </div>
      </div>

      {lastError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lastError}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Core details */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-ink">بيانات الفيديو</h3>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                عنوان الفيديو <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: جولة بصرية في شوارع بغداد القديمة"
                className="w-full h-11 px-4 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                وصف الفيديو
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="وصف واضح لمحتوى المادة المرئية وسياقها الثقافي..."
                className="w-full p-4 rounded-xl bg-surface hairline text-sm text-ink leading-relaxed focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>
          </section>

          {/* Source selector */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">مصدر الفيديو</h3>
              <div className="inline-flex flex-wrap p-1 rounded-xl bg-surface-subtle gap-1">
                {(
                  [
                    { id: 'youtube', label: 'YouTube رسمي' },
                    { id: 'vimeo', label: 'Vimeo' },
                    { id: 'storage', label: 'رفع من الجهاز' },
                    { id: 'direct', label: 'رابط مباشر' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setProvider(mode.id)}
                    className={`ios-tap px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      provider === mode.id
                        ? 'bg-surface text-accent shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {provider === 'storage' && (
              <MediaUploadField
                kind="video"
                bucket={STORAGE_BUCKETS.videos}
                folder="uploads"
                actorId={actorId}
                accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                label="رفع ملف فيديو إلى حاوية videos"
                hint="الصيغ المدعومة: MP4، WebM، MOV — بحد أقصى 200 MB."
                currentUrl={videoUrl.includes('/videos/') ? videoUrl : ''}
                fileName={videoFileName}
                fileSize={videoFileSize}
                onUploaded={({ asset, publicUrl, durationSeconds: dur }) => {
                  setVideoUrl(publicUrl);
                  setVideoFileName(asset.file_name);
                  setVideoFileSize(asset.size_bytes);
                  if (dur && dur > 0) setDurationSeconds(dur);
                  toast(
                    dur
                      ? `تم رفع الفيديو والتحقق منه (${formatDuration(dur)}).`
                      : 'تم رفع الفيديو والتحقق من وجوده في التخزين.',
                    'success'
                  );
                }}
                onRemove={() => {
                  setVideoUrl('');
                  setVideoFileName('');
                  setVideoFileSize(0);
                }}
              />
            )}

            {(provider === 'youtube' || provider === 'vimeo') && (
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-ink-secondary">
                  {provider === 'youtube'
                    ? 'رابط فيديو YouTube الرسمي'
                    : 'رابط فيديو Vimeo'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder={
                    provider === 'youtube'
                      ? 'https://www.youtube.com/watch?v=...'
                      : 'https://vimeo.com/123456789'
                  }
                  className="w-full h-10 px-4 rounded-xl bg-surface hairline text-xs text-ink"
                />
                {provider === 'youtube' && ytThumb && !coverUrl && (
                  <button
                    type="button"
                    onClick={handleUseYouTubeThumbnail}
                    className="ios-tap text-xs font-semibold text-accent inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>استخدام الصورة المصغرة الرسمية من YouTube</span>
                  </button>
                )}
              </div>
            )}

            {provider === 'direct' && (
              <div className="space-y-2">
                <label className="block text-xs font-medium text-ink-secondary">
                  رابط مباشر لملف فيديو (MP4 / WebM)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    dir="ltr"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://cdn.example.com/videos/feature.mp4"
                    className="flex-1 h-10 px-4 rounded-xl bg-surface hairline text-xs text-ink"
                  />
                  <button
                    type="button"
                    disabled={detectingDuration || !videoUrl.trim()}
                    onClick={handleDetectDuration}
                    className="ios-tap h-10 px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {detectingDuration ? 'جارٍ القراءة...' : 'استخراج المدة'}
                  </button>
                </div>
              </div>
            )}

            {/* Live responsive preview */}
            {videoUrl.trim() && (
              <div className="pt-3 border-t admin-glass-divider space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">معاينة الفيديو</p>
                <div className="rounded-xl overflow-hidden bg-black aspect-video">
                  {provider === 'youtube' && youtubeEmbed ? (
                    <iframe
                      src={youtubeEmbed}
                      title={title || 'معاينة YouTube'}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : provider === 'vimeo' && vimeoEmbed ? (
                    <iframe
                      src={vimeoEmbed}
                      title={title || 'معاينة Vimeo'}
                      className="w-full h-full"
                      allow="autoplay; fullscreen; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (provider === 'storage' || provider === 'direct') && isValidHttpUrl(videoUrl) ? (
                    <video
                      controls
                      preload="metadata"
                      poster={coverUrl || undefined}
                      src={videoUrl}
                      onLoadedMetadata={(e) => {
                        const d = e.currentTarget.duration;
                        if (Number.isFinite(d) && d > 0 && durationSeconds === 0) {
                          setDurationSeconds(Math.round(d));
                        }
                      }}
                      className="w-full h-full"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-4 text-xs text-white/75 text-center">
                      أدخل رابطاً صالحاً لعرض المعاينة
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Optional SEO */}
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
                      placeholder={slugify(title || 'video-slug')}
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
                  <label className="block text-xs font-medium text-ink-secondary">وصف Meta</label>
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
                      الكلمات المفتاحية
                    </label>
                    <input
                      type="text"
                      value={seoKeywords}
                      onChange={(e) => setSeoKeywords(e.target.value)}
                      placeholder="مرئيات, وثائقي, بغداد"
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
                      placeholder="وصف موجز للصورة المصغرة"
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
                    placeholder="تعليق اختياري أسفل الغلاف"
                    className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                  />
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  ملاحظة: يُحفظ الرابط المختصر (Slug) مباشرة في قاعدة البيانات. أما حقول SEO الإضافية ووصف الغلاف فتُحفظ حالياً محلياً في المتصفح لحين إضافة أعمدة مخصصة لها في Supabase مستقبلاً.
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Side panel */}
        <div className="lg:col-span-4 space-y-5">
          <section className="admin-glass-panel p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">صورة الغلاف / المصغرة</h3>
            {coverUrl || ytThumb ? (
              <img
                src={coverUrl || ytThumb || ''}
                alt={coverAlt || title || 'غلاف الفيديو'}
                className="w-full aspect-video rounded-xl object-cover hairline"
              />
            ) : (
              <div className="w-full aspect-video rounded-xl bg-surface-subtle hairline flex flex-col items-center justify-center gap-2 text-ink-muted text-xs">
                <Film className="w-7 h-7 opacity-50" />
                <span>لم تُحدَّد صورة مصغرة بعد</span>
              </div>
            )}
            <MediaUploadField
              kind="image"
              bucket={STORAGE_BUCKETS.videoCovers}
              folder="thumbnails"
              actorId={actorId}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              label="رفع غلاف (video-covers)"
              hint="JPG، PNG، WebP — حتى 10 MB."
              currentUrl={coverUrl}
              fileName={coverFileName}
              fileSize={coverFileSize}
              onUploaded={({ asset, publicUrl }) => {
                setCoverUrl(publicUrl);
                setCoverFileName(asset.file_name);
                setCoverFileSize(asset.size_bytes);
                toast('تم رفع صورة غلاف الفيديو والتحقق منها.', 'success');
              }}
              onRemove={() => {
                setCoverUrl('');
                setCoverFileName('');
                setCoverFileSize(0);
              }}
            />
          </section>

          <section className="admin-glass-panel p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">التصنيف والنشر</h3>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">التصنيف</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              >
                <option value="">بدون تصنيف محدد</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name_ar}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                المدة بالثواني ({formatDuration(durationSeconds)})
              </label>
              <input
                type="number"
                min={0}
                value={durationSeconds}
                onChange={(e) => setDurationSeconds(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">تاريخ النشر</label>
              <input
                type="datetime-local"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              />
            </div>
            <div className="pt-2 border-t admin-glass-divider flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-ink-secondary">حالة الفيديو</span>
              <span
                className={`px-2.5 py-1 rounded-full font-semibold ${
                  isPublished
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {isPublished ? 'منشور' : 'مسودة'}
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
