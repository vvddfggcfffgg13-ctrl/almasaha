import { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Film,
  Home,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { saveVideo, saveVideoSection } from '../../services/adminService';
import { STORAGE_BUCKETS, formatSupabaseError } from '../../lib/supabase';
import {
  detectVideoProvider,
  fromDatetimeLocalValue,
  getMediaExtraMeta,
  getVimeoEmbedUrl,
  getYouTubeThumbnailUrl,
  isValidHttpUrl,
  parseYouTubeVideoId,
  saveMediaExtraMeta,
  toDatetimeLocalValue,
  type VideoProviderKind,
} from '../../lib/mediaMeta';
import type { FetchedMediaInfo } from '../../lib/urlMediaFetcher';
import { formatDuration, sanitizeUrl, slugify } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { MediaUploadField } from './MediaUploadField';
import { UnifiedMediaSourcePanel, type UnifiedMethod } from './UnifiedMediaSourcePanel';
import type { VideoItem, VideoSection, VideoStatus } from '../../types/database';

interface VideoEditorProps {
  video: VideoItem | null;
  videoSections: VideoSection[];
  sectionsSchemaReady: boolean;
  actorId: string;
  onSectionsChange: () => Promise<void>;
  onSaved: (video: VideoItem) => void;
  onCancel: () => void;
}

const VIDEO_STATUS_OPTIONS: Array<{ value: VideoStatus; label: string; badgeClass: string }> = [
  { value: 'draft', label: 'مسودة', badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  { value: 'in_review', label: 'قيد المراجعة', badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  { value: 'published', label: 'منشور', badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  { value: 'archived', label: 'مؤرشف', badgeClass: 'bg-surface-subtle text-ink-muted' },
];

interface PendingOverwrite {
  title?: string;
  description?: string;
  coverUrl?: string;
  durationSeconds?: number;
}

export function VideoEditor({
  video,
  videoSections,
  sectionsSchemaReady,
  actorId,
  onSectionsChange,
  onSaved,
  onCancel,
}: VideoEditorProps) {
  const { toast } = useToast();
  const initialMeta = video ? getMediaExtraMeta('video', video.slug || video.id) : {};

  // Separate Arabic and English titles (strictly independent fields)
  const [title, setTitle] = useState(video?.title ?? '');
  const [titleEn, setTitleEn] = useState(video?.title_en ?? '');
  const [description, setDescription] = useState(video?.description ?? '');

  // Independent Video Section (not tied to magazine categories)
  const [videoSectionId, setVideoSectionId] = useState(video?.video_section_id ?? '');
  const [showQuickSection, setShowQuickSection] = useState(false);
  const [quickSectionNameAr, setQuickSectionNameAr] = useState('');
  const [quickSectionNameEn, setQuickSectionNameEn] = useState('');
  const [creatingSection, setCreatingSection] = useState(false);

  // Publishing metadata
  const [productionYear, setProductionYear] = useState(
    video?.production_year ? String(video.production_year) : ''
  );
  const [publishedAt, setPublishedAt] = useState(toDatetimeLocalValue(video?.published_at));
  const [durationSeconds, setDurationSeconds] = useState(video?.duration_seconds ?? 0);
  const [status, setStatus] = useState<VideoStatus>(
    video?.status ?? (video?.is_published ? 'published' : 'draft')
  );

  // Video source
  const initialProvider: VideoProviderKind =
    video?.embed_provider ?? (video?.video_url ? detectVideoProvider(video.video_url) : 'youtube');
  const [provider, setProvider] = useState<VideoProviderKind>(initialProvider);
  const [method, setMethod] = useState<UnifiedMethod>(
    initialProvider === 'storage' && video?.video_url ? 'upload' : 'link'
  );
  const [videoUrl, setVideoUrl] = useState(video?.video_url ?? '');
  const [videoFileName, setVideoFileName] = useState(initialMeta.source_file_name ?? '');
  const [videoFileSize, setVideoFileSize] = useState(initialMeta.source_file_size ?? 0);
  const [sourceName, setSourceName] = useState(video?.source_name || initialMeta.source_name || '');
  const [sourceUrl, setSourceUrl] = useState(video?.source_url || initialMeta.source_url || '');

  // Primary & Homepage Covers
  const [coverUrl, setCoverUrl] = useState(video?.cover_image_url ?? '');
  const [coverFileName, setCoverFileName] = useState('');
  const [coverFileSize, setCoverFileSize] = useState(0);
  const [homeCoverUrl, setHomeCoverUrl] = useState(video?.home_cover_url ?? '');
  const [homeCoverFileName, setHomeCoverFileName] = useState('');
  const [homeCoverFileSize, setHomeCoverFileSize] = useState(0);

  // Homepage visibility controls (independent from publish status)
  const [showOnHomepage, setShowOnHomepage] = useState(video?.show_on_homepage !== false);
  const [isFeaturedHome, setIsFeaturedHome] = useState(Boolean(video?.is_featured_home));
  const [homeSortOrder, setHomeSortOrder] = useState(video?.home_sort_order ?? 0);

  // DB-backed SEO fields (with fallback to local meta)
  const [seoOpen, setSeoOpen] = useState(false);
  const [slug, setSlug] = useState(video?.slug ?? '');
  const [seoTitleAr, setSeoTitleAr] = useState(video?.seo_title_ar || initialMeta.seo_title || '');
  const [seoTitleEn, setSeoTitleEn] = useState(video?.seo_title_en ?? '');
  const [seoDescription, setSeoDescription] = useState(
    video?.seo_description || initialMeta.seo_description || ''
  );
  const [seoKeywords, setSeoKeywords] = useState(
    video?.seo_keywords || initialMeta.seo_keywords || ''
  );
  const [coverAlt, setCoverAlt] = useState(video?.cover_alt || initialMeta.cover_alt || '');
  const [coverCaption, setCoverCaption] = useState(
    video?.cover_caption || initialMeta.cover_caption || ''
  );

  // Non-destructive fetch confirmation state
  const [pendingOverwrite, setPendingOverwrite] = useState<PendingOverwrite | null>(null);

  const [saving, setSaving] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const ytThumb = provider === 'youtube' ? getYouTubeThumbnailUrl(videoUrl) : null;
  const activeStatusMeta =
    VIDEO_STATUS_OPTIONS.find((o) => o.value === status) ?? VIDEO_STATUS_OPTIONS[0];

  /**
   * Non-destructive metadata fetch handler:
   * - Automatically fills ONLY empty fields.
   * - Never overwrites manually entered values (title, description, cover, duration) without explicit confirmation.
   */
  const handleFetchedMetadata = (info: FetchedMediaInfo) => {
    const conflicts: PendingOverwrite = {};
    const autoFilled: string[] = [];

    if (info.title) {
      if (!title.trim()) {
        setTitle(info.title);
        autoFilled.push('العنوان');
      } else if (info.title.trim() !== title.trim()) {
        conflicts.title = info.title;
      }
    }
    if (info.description) {
      if (!description.trim()) {
        setDescription(info.description);
        autoFilled.push('الوصف');
      } else if (info.description.trim() !== description.trim()) {
        conflicts.description = info.description;
      }
    }
    if (info.thumbnailUrl) {
      if (!coverUrl.trim()) {
        setCoverUrl(info.thumbnailUrl);
        autoFilled.push('الغلاف');
      } else if (info.thumbnailUrl.trim() !== coverUrl.trim()) {
        conflicts.coverUrl = info.thumbnailUrl;
      }
    }
    if (info.durationSeconds && info.durationSeconds > 0) {
      if (durationSeconds <= 0) {
        setDurationSeconds(info.durationSeconds);
        autoFilled.push('المدة');
      } else if (info.durationSeconds !== durationSeconds) {
        conflicts.durationSeconds = info.durationSeconds;
      }
    }

    const hasConflicts = Object.keys(conflicts).length > 0;
    setPendingOverwrite(hasConflicts ? conflicts : null);

    if (info.status === 'ok' || info.status === 'partial') {
      if (hasConflicts) {
        toast(
          autoFilled.length > 0
            ? `تم ملء الحقول الفارغة (${autoFilled.join('، ')})، مع الاحتفاظ بقيمك اليدوية الأخرى للمراجعة.`
            : 'تم جلب البيانات دون المساس بالقيم التي أدخلتها يدوياً. يمكنك تأكيد الاستبدال إن رغبت.',
          'info'
        );
      } else if (info.status === 'ok') {
        toast('تم جلب بيانات الفيديو بنجاح.', 'success');
      } else {
        toast('تم جلب جزء من البيانات — أكمل الحقول المتبقية يدوياً.', 'info');
      }
    } else {
      toast(info.message, 'error');
    }
  };

  const applyPendingOverwrite = () => {
    if (!pendingOverwrite) return;
    if (pendingOverwrite.title) setTitle(pendingOverwrite.title);
    if (pendingOverwrite.description) setDescription(pendingOverwrite.description);
    if (pendingOverwrite.coverUrl) setCoverUrl(pendingOverwrite.coverUrl);
    if (pendingOverwrite.durationSeconds && pendingOverwrite.durationSeconds > 0) {
      setDurationSeconds(pendingOverwrite.durationSeconds);
    }
    setPendingOverwrite(null);
    toast('تم استبدال القيم بالبيانات المجلوبة.', 'success');
  };

  const handleQuickCreateSection = async () => {
    const cleanName = quickSectionNameAr.trim();
    if (!cleanName) return;
    setCreatingSection(true);
    try {
      const created = await saveVideoSection(
        {
          name_ar: cleanName,
          name_en: quickSectionNameEn.trim(),
          display_order: videoSections.length + 1,
          is_active: true,
        },
        actorId
      );
      await onSectionsChange();
      setVideoSectionId(created.id);
      setQuickSectionNameAr('');
      setQuickSectionNameEn('');
      setShowQuickSection(false);
      toast(`تم إنشاء قسم «${created.name_ar}» وربط الفيديو به.`, 'success');
    } catch (err) {
      toast(formatSupabaseError(err, 'تعذّر إنشاء قسم المرئيات.'), 'error');
    } finally {
      setCreatingSection(false);
    }
  };

  const handleSave = async (targetStatus: VideoStatus) => {
    setLastError(null);
    if (!title.trim()) {
      setLastError('عنوان الفيديو بالعربية مطلوب.');
      return;
    }
    const cleanUrl = videoUrl.trim();
    if (!cleanUrl) {
      setLastError('يرجى رفع ملف فيديو أو إدخال رابط فيديو / تضمين صالح.');
      return;
    }
    if (!sanitizeUrl(cleanUrl)) {
      setLastError('رابط الفيديو غير آمن أو غير صالح.');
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
    if (coverUrl.trim() && !isValidHttpUrl(coverUrl.trim())) {
      setLastError('رابط صورة الغلاف غير صالح. يجب أن يبدأ بـ https:// أو http://');
      return;
    }
    if (homeCoverUrl.trim() && !isValidHttpUrl(homeCoverUrl.trim())) {
      setLastError('رابط غلاف الصفحة الرئيسية غير صالح. يجب أن يبدأ بـ https:// أو http://');
      return;
    }

    const parsedYear = productionYear.trim() ? Number(productionYear.trim()) : null;
    if (parsedYear !== null && (!Number.isFinite(parsedYear) || parsedYear < 1900 || parsedYear > 2100)) {
      setLastError('يرجى إدخال سنة إنتاج صحيحة بين 1900 و 2100.');
      return;
    }

    setSaving(true);
    try {
      const finalSlug =
        slugify(slug.trim() || titleEn.trim() || title.trim()) ||
        `video-${Date.now().toString(36)}`;
      const isPublished = targetStatus === 'published';

      const saved = await saveVideo(
        {
          id: video?.id,
          title: title.trim(),
          title_en: titleEn.trim(),
          slug: finalSlug,
          description: description.trim(),
          cover_image_url: coverUrl.trim() || ytThumb || null,
          home_cover_url: homeCoverUrl.trim() || null,
          video_url: cleanUrl,
          embed_provider: provider,
          category_id: video?.category_id ?? null, // preserve legacy column without binding new videos to article categories
          video_section_id: videoSectionId || null,
          production_year: parsedYear,
          duration_seconds: durationSeconds,
          published_at: fromDatetimeLocalValue(publishedAt),
          status: targetStatus,
          is_published: isPublished,
          show_on_homepage: showOnHomepage,
          is_featured_home: isFeaturedHome,
          home_sort_order: homeSortOrder,
          seo_title_ar: seoTitleAr.trim(),
          seo_title_en: seoTitleEn.trim(),
          seo_description: seoDescription.trim(),
          seo_keywords: seoKeywords.trim(),
          cover_alt: coverAlt.trim(),
          cover_caption: coverCaption.trim(),
          source_name: sourceName.trim(),
          source_url: sourceUrl.trim(),
        },
        actorId
      );

      // Mirror extra metadata locally as a resilience fallback
      saveMediaExtraMeta('video', [saved.id, saved.slug], {
        seo_title: seoTitleAr.trim() || undefined,
        seo_description: seoDescription.trim() || undefined,
        seo_keywords: seoKeywords.trim() || undefined,
        cover_alt: coverAlt.trim() || undefined,
        cover_caption: coverCaption.trim() || undefined,
        source_file_name: videoFileName || undefined,
        source_file_size: videoFileSize || undefined,
        source_name: sourceName.trim() || undefined,
        source_url: sourceUrl.trim() || undefined,
      });

      setSlug(saved.slug);
      setStatus(targetStatus);
      toast(
        targetStatus === 'published'
          ? 'تم حفظ الفيديو ونشره للزوار بنجاح.'
          : targetStatus === 'in_review'
          ? 'تم حفظ الفيديو بحالة «قيد المراجعة».'
          : targetStatus === 'archived'
          ? 'تم نقل الفيديو إلى الأرشيف.'
          : 'تم حفظ الفيديو كمسودة بنجاح.',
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
              {video ? 'تعديل مادة مرئية' : 'إضافة فيديو جديد إلى المرئيات'}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {title.trim() || 'فيديو بدون عنوان'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {video?.slug && (
            <a
              href={`/video/${video.slug}${status !== 'published' ? '?preview=1' : ''}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-tap min-h-[38px] px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{status === 'published' ? 'عرض الفيديو' : 'معاينة'}</span>
            </a>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(status)}
            className="ios-tap min-h-[38px] px-4 rounded-xl admin-glass-subtle-btn text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>حفظ ({activeStatusMeta.label})</span>
          </button>
          {status !== 'published' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave('published')}
              className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
              <span>نشر الآن</span>
            </button>
          )}
        </div>
      </div>

      {lastError && (
        <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/25 flex items-start gap-2 text-xs text-rose-700 dark:text-rose-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{lastError}</span>
        </div>
      )}

      {/* Non-destructive fetch overwrite confirmation bar */}
      {pendingOverwrite && (
        <div className="p-4 rounded-2xl bg-blue-500/10 border border-blue-500/25 space-y-2.5 text-xs">
          <p className="font-semibold text-ink">
            تم جلب بيانات جديدة من الرابط تختلف عن بعض الحقول التي أدخلتها يدوياً:
          </p>
          <ul className="space-y-1 text-ink-secondary leading-relaxed">
            {pendingOverwrite.title && (
              <li>• العنوان المجلوب: <strong className="text-ink">{pendingOverwrite.title}</strong></li>
            )}
            {pendingOverwrite.description && (
              <li>• وصف جديد متوفر (سيستبدل الوصف الحالي عند التأكيد)</li>
            )}
            {pendingOverwrite.coverUrl && (
              <li>• صورة غلاف جديدة متوفرة من المصدر</li>
            )}
            {pendingOverwrite.durationSeconds && (
              <li>• المدة المجلوبة: <strong className="font-mono text-ink">{formatDuration(pendingOverwrite.durationSeconds)}</strong></li>
            )}
          </ul>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={applyPendingOverwrite}
              className="ios-tap px-3.5 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white font-semibold cursor-pointer"
            >
              استبدال القيم بهذه البيانات
            </button>
            <button
              type="button"
              onClick={() => setPendingOverwrite(null)}
              className="ios-tap px-3.5 py-1.5 rounded-lg admin-glass-subtle-btn font-medium cursor-pointer"
            >
              الاحتفاظ بقيمي اليدوية
            </button>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-8 space-y-5">
          {/* Core bilingual video info */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <h3 className="text-sm font-bold text-ink">أولاً: معلومات الفيديو</h3>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink-secondary">
                  عنوان الفيديو بالعربية <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثال: جولة بصرية في بغداد القديمة"
                  className="w-full h-11 px-4 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink-secondary">
                  عنوان الفيديو بالإنجليزية (مستقل)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={titleEn}
                  onChange={(e) => setTitleEn(e.target.value)}
                  placeholder="e.g. A Visual Tour of Old Baghdad"
                  className="w-full h-11 px-4 rounded-xl bg-surface hairline text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </div>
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

          {/* Unified Video Source */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-ink">رابط أو ملف الفيديو</h3>
              <p className="text-xs text-ink-muted mt-0.5">
                يدعم روابط MP4/WebM المباشرة، وروابط التضمين الرسمية (YouTube / Vimeo)، أو الرفع من جهازك. لن يستبدل زر «جلب البيانات» أي حقل قمت بتعبئته يدوياً دون تأكيدك.
              </p>
            </div>

            <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 flex items-start gap-2.5 text-[11px] leading-relaxed text-amber-900 dark:text-amber-100">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                يُعرض فيديو المصادر الخارجية عبر التضمين الرسمي دون تنزيله أو نسخه. تأكد من صلاحية النشر والمصدر.
              </span>
            </div>

            <UnifiedMediaSourcePanel
              kind="video"
              method={method}
              onMethodChange={setMethod}
              mediaUrl={videoUrl}
              onMediaUrlChange={setVideoUrl}
              providerMode={provider}
              onProviderModeChange={(next) => {
                if (next !== 'soundcloud' && next !== 'spotify') setProvider(next);
              }}
              fileName={videoFileName}
              fileSize={videoFileSize}
              bucket={STORAGE_BUCKETS.videos}
              folder="uploads"
              actorId={actorId}
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              uploadLabel="رفع ملف فيديو إلى حاوية videos"
              uploadHint="الصيغ المدعومة: MP4، WebM، MOV — بحد أقصى 200 MB (اختياري)."
              linkLabel="رابط الفيديو (MP4/WebM مباشر، YouTube، أو Vimeo)"
              linkPlaceholder="https://www.youtube.com/watch?v=... أو https://example.com/video.mp4"
              sourceName={sourceName}
              onSourceNameChange={setSourceName}
              sourceUrl={sourceUrl}
              onSourceUrlChange={setSourceUrl}
              title={title}
              coverUrl={coverUrl || ytThumb || ''}
              onDurationDetected={(dur) => {
                if (dur > 0 && durationSeconds === 0) setDurationSeconds(dur);
              }}
              onFetched={handleFetchedMetadata}
              onUploaded={({ asset, publicUrl, durationSeconds: dur }) => {
                setVideoUrl(publicUrl);
                setVideoFileName(asset.file_name);
                setVideoFileSize(asset.size_bytes);
                if (dur && dur > 0 && durationSeconds === 0) setDurationSeconds(dur);
                toast(
                  dur
                    ? `تم رفع الفيديو والتحقق منه (${formatDuration(dur)}).`
                    : 'تم رفع الفيديو والتحقق من وجوده في التخزين.',
                  'success'
                );
              }}
              onRemoveUploaded={() => {
                setVideoUrl('');
                setVideoFileName('');
                setVideoFileSize(0);
              }}
              onError={(msg) => setLastError(msg)}
            />
          </section>

          {/* DB-backed Video SEO */}
          <section className="admin-glass-panel overflow-hidden">
            <button
              type="button"
              onClick={() => setSeoOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between gap-3 text-sm font-bold text-ink cursor-pointer"
            >
              <span>إعدادات SEO والرابط المختصر (عربي / إنجليزي)</span>
              {seoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {seoOpen && (
              <div className="px-5 pb-5 pt-2 border-t admin-glass-divider space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    الرابط المختصر (URL Slug)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder={slugify(titleEn || title || 'video-slug')}
                    className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs font-mono text-ink"
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      عنوان SEO بالعربية
                    </label>
                    <input
                      type="text"
                      value={seoTitleAr}
                      onChange={(e) => setSeoTitleAr(e.target.value)}
                      placeholder={title || 'عنوان مخصص لمحركات البحث بالعربية'}
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-ink-secondary">
                      عنوان SEO بالإنجليزية
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={seoTitleEn}
                      onChange={(e) => setSeoTitleEn(e.target.value)}
                      placeholder={titleEn || 'Custom English SEO title'}
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">وصف Meta Description</label>
                  <textarea
                    rows={2}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    placeholder="وصف موجز وواضح يظهر في نتائج البحث وبطاقات المشاركة..."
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
                      placeholder="وصف موجز لصورة غلاف الفيديو"
                      className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    تعليق صورة الغلاف
                  </label>
                  <input
                    type="text"
                    value={coverCaption}
                    onChange={(e) => setCoverCaption(e.target.value)}
                    placeholder="تعليق اختياري أسفل الغلاف"
                    className="w-full h-10 px-3.5 rounded-xl bg-surface hairline text-xs text-ink"
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Side panel */}
        <div className="lg:col-span-4 space-y-5">
          {/* Primary cover (URL + Upload) */}
          <section className="admin-glass-panel p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-ink">صورة غلاف الفيديو</h3>
            {coverUrl || ytThumb ? (
              <img
                src={coverUrl || ytThumb || ''}
                alt={coverAlt || title || 'غلاف الفيديو'}
                referrerPolicy="no-referrer"
                className="w-full aspect-video rounded-xl object-cover hairline"
              />
            ) : (
              <div className="w-full aspect-video rounded-xl bg-surface-subtle hairline flex flex-col items-center justify-center gap-2 text-ink-muted text-xs">
                <Film className="w-7 h-7 opacity-50" />
                <span>لم تُحدَّد صورة غلاف بعد</span>
              </div>
            )}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">رابط صورة الغلاف (مباشر)</label>
              <input
                type="url"
                dir="ltr"
                value={coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://..."
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
              />
            </div>
            <MediaUploadField
              kind="image"
              bucket={STORAGE_BUCKETS.videoCovers}
              folder="thumbnails"
              actorId={actorId}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              label="أو رفع صورة غلاف"
              hint="JPG، PNG، WebP — حتى 10 MB."
              currentUrl={coverUrl}
              fileName={coverFileName}
              fileSize={coverFileSize}
              onUploaded={({ asset, publicUrl }) => {
                setCoverUrl(publicUrl);
                setCoverFileName(asset.file_name);
                setCoverFileSize(asset.size_bytes);
                toast('تم رفع صورة غلاف الفيديو.', 'success');
              }}
              onRemove={() => {
                setCoverUrl('');
                setCoverFileName('');
                setCoverFileSize(0);
              }}
            />
          </section>

          {/* Independent Video Section + Publishing */}
          <section className="admin-glass-panel p-5 space-y-4">
            <h3 className="text-sm font-bold text-ink">ثانياً: قسم المرئيات وحالة النشر</h3>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-ink-secondary">
                  قسم المرئيات (مستقل تماماً)
                </label>
                {sectionsSchemaReady && (
                  <button
                    type="button"
                    onClick={() => setShowQuickSection((v) => !v)}
                    className="text-[11px] font-semibold text-accent hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>قسم جديد</span>
                  </button>
                )}
              </div>

              <select
                value={videoSectionId}
                onChange={(e) => setVideoSectionId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs text-ink"
              >
                <option value="">بدون قسم محدد</option>
                {videoSections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name_ar}
                    {sec.name_en ? ` (${sec.name_en})` : ''}
                  </option>
                ))}
              </select>

              {!sectionsSchemaReady && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  لتفعيل الأقسام المستقلة للمرئيات، شغّل ملف الترحيل <code>025_videos_sections_homepage_seo.sql</code> في Supabase.
                </p>
              )}

              {showQuickSection && (
                <div className="p-3 rounded-xl bg-surface-subtle hairline space-y-2">
                  <input
                    type="text"
                    value={quickSectionNameAr}
                    onChange={(e) => setQuickSectionNameAr(e.target.value)}
                    placeholder="اسم القسم بالعربية (مثال: الحضارات)"
                    className="w-full h-9 px-3 rounded-lg bg-surface hairline text-xs text-ink"
                  />
                  <input
                    type="text"
                    dir="ltr"
                    value={quickSectionNameEn}
                    onChange={(e) => setQuickSectionNameEn(e.target.value)}
                    placeholder="English name (optional)"
                    className="w-full h-9 px-3 rounded-lg bg-surface hairline text-xs text-ink"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={creatingSection || !quickSectionNameAr.trim()}
                      onClick={handleQuickCreateSection}
                      className="ios-tap px-3 py-1.5 rounded-lg bg-accent text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {creatingSection ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                      <span>إضافة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQuickSection(false)}
                      className="px-2.5 py-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink-secondary">سنة الإنتاج</label>
                <input
                  type="number"
                  min={1900}
                  max={2100}
                  value={productionYear}
                  onChange={(e) => setProductionYear(e.target.value)}
                  placeholder="2026"
                  className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-ink-secondary">
                  المدة (ث) · {formatDuration(durationSeconds)}
                </label>
                <input
                  type="number"
                  min={0}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">حالة النشر</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as VideoStatus)}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-semibold text-ink"
              >
                {VIDEO_STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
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
          </section>

          {/* Homepage visibility controls (independent from publish status) */}
          <section className="admin-glass-panel p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Home className="w-4 h-4 text-accent shrink-0" />
              <h3 className="text-sm font-bold text-ink">الظهور في الصفحة الرئيسية</h3>
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              إعدادات مستقلة عن حالة النشر؛ إخفاء الفيديو من الرئيسية لا يحذفه من صفحة المرئيات.
            </p>

            <label className="flex items-center justify-between gap-2 text-xs text-ink cursor-pointer py-1">
              <span>إظهار الفيديو في الصفحة الرئيسية</span>
              <input
                type="checkbox"
                checked={showOnHomepage}
                onChange={(e) => setShowOnHomepage(e.target.checked)}
                className="accent-[var(--brand-accent)] w-4 h-4 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 text-xs text-ink cursor-pointer py-1">
              <span>تثبيت كفيديو مميز في المقدمة</span>
              <input
                type="checkbox"
                checked={isFeaturedHome}
                onChange={(e) => setIsFeaturedHome(e.target.checked)}
                className="accent-[var(--brand-accent)] w-4 h-4 cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-ink-secondary">
                ترتيب العرض اليدوي (الأصغر يظهر أولاً)
              </label>
              <input
                type="number"
                min={0}
                value={homeSortOrder}
                onChange={(e) => setHomeSortOrder(Math.max(0, Number(e.target.value) || 0))}
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
              />
            </div>

            <div className="space-y-1.5 pt-2 border-t admin-glass-divider">
              <label className="block text-xs font-medium text-ink-secondary">
                غلاف مخصص للصفحة الرئيسية (اختياري)
              </label>
              <input
                type="url"
                dir="ltr"
                value={homeCoverUrl}
                onChange={(e) => setHomeCoverUrl(e.target.value)}
                placeholder="اتركه فارغاً لاستخدام الغلاف الأساسي"
                className="w-full h-10 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink"
              />
              <MediaUploadField
                kind="image"
                bucket={STORAGE_BUCKETS.videoCovers}
                folder="home-covers"
                actorId={actorId}
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                label="أو رفع غلاف للرئيسية"
                hint="اختياري — يُفضّل نسبة 16:9."
                currentUrl={homeCoverUrl}
                fileName={homeCoverFileName}
                fileSize={homeCoverFileSize}
                onUploaded={({ asset, publicUrl }) => {
                  setHomeCoverUrl(publicUrl);
                  setHomeCoverFileName(asset.file_name);
                  setHomeCoverFileSize(asset.size_bytes);
                  toast('تم رفع غلاف الصفحة الرئيسية.', 'success');
                }}
                onRemove={() => {
                  setHomeCoverUrl('');
                  setHomeCoverFileName('');
                  setHomeCoverFileSize(0);
                }}
              />
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
