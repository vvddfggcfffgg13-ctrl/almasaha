import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Headphones,
  Loader2,
  Plus,
  Save,
  Youtube,
} from 'lucide-react';
import {
  savePodcastEpisode,
  savePodcastShow,
} from '../../services/adminService';
import { STORAGE_BUCKETS, formatSupabaseError } from '../../lib/supabase';
import {
  classifyAudioUrl,
  extractMediaDurationFromUrl,
  fromDatetimeLocalValue,
  getMediaExtraMeta,
  getYouTubeEmbedUrl,
  isYouTubeUrl,
  parseYouTubeVideoId,
  saveMediaExtraMeta,
  toDatetimeLocalValue,
} from '../../lib/mediaMeta';
import { formatDuration, slugify } from '../../lib/utils';
import { useToast } from '../../contexts/ToastContext';
import { MediaUploadField } from './MediaUploadField';
import type { Category, PodcastEpisode, PodcastShow } from '../../types/database';

type AudioSourceMode = 'upload' | 'direct' | 'youtube';

interface PodcastEditorProps {
  episode: PodcastEpisode | null;
  shows: PodcastShow[];
  categories: Category[];
  actorId: string;
  onShowCreated: (show: PodcastShow) => void;
  onSaved: (episode: PodcastEpisode) => void;
  onCancel: () => void;
}

export function PodcastEditor({
  episode,
  shows,
  categories,
  actorId,
  onShowCreated,
  onSaved,
  onCancel,
}: PodcastEditorProps) {
  const { toast } = useToast();
  const initialMeta = episode ? getMediaExtraMeta('episode', episode.slug || episode.id) : {};

  const detectInitialMode = (): AudioSourceMode => {
    if (!episode?.audio_url) return 'upload';
    const kind = classifyAudioUrl(episode.audio_url);
    if (kind === 'youtube') return 'youtube';
    if (kind === 'direct') return 'direct';
    return 'upload';
  };

  const [title, setTitle] = useState(episode?.title ?? '');
  const [subtitle, setSubtitle] = useState(initialMeta.subtitle ?? '');
  const [description, setDescription] = useState(episode?.description ?? '');
  const [showId, setShowId] = useState(episode?.show_id ?? shows[0]?.id ?? '');
  const [episodeNumber, setEpisodeNumber] = useState(
    episode?.episode_number ? String(episode.episode_number) : ''
  );
  const [publishedAt, setPublishedAt] = useState(toDatetimeLocalValue(episode?.published_at));
  const [durationSeconds, setDurationSeconds] = useState(episode?.duration_seconds ?? 0);
  const [isPublished, setIsPublished] = useState(episode?.is_published ?? false);

  const [coverUrl, setCoverUrl] = useState(episode?.cover_image_url ?? '');
  const [coverFileName, setCoverFileName] = useState('');
  const [coverFileSize, setCoverFileSize] = useState(0);

  const [sourceMode, setSourceMode] = useState<AudioSourceMode>(detectInitialMode);
  const [audioUrl, setAudioUrl] = useState(episode?.audio_url ?? '');
  const [audioFileName, setAudioFileName] = useState(initialMeta.source_file_name ?? '');
  const [audioFileSize, setAudioFileSize] = useState(initialMeta.source_file_size ?? 0);
  const [detectingDuration, setDetectingDuration] = useState(false);

  // Optional SEO & cover metadata (localStorage without altering DB schema)
  const [seoOpen, setSeoOpen] = useState(false);
  const [slug, setSlug] = useState(episode?.slug ?? '');
  const [seoTitle, setSeoTitle] = useState(initialMeta.seo_title ?? '');
  const [seoDescription, setSeoDescription] = useState(initialMeta.seo_description ?? '');
  const [seoKeywords, setSeoKeywords] = useState(initialMeta.seo_keywords ?? '');
  const [coverAlt, setCoverAlt] = useState(initialMeta.cover_alt ?? '');
  const [coverCaption, setCoverCaption] = useState(initialMeta.cover_caption ?? '');

  // Quick inline show creator (since podcast_episodes.show_id is required)
  const [creatingShow, setCreatingShow] = useState(shows.length === 0);
  const [newShowTitle, setNewShowTitle] = useState('');
  const [newShowHost, setNewShowHost] = useState('');
  const [newShowCategoryId, setNewShowCategoryId] = useState('');
  const [newShowDesc, setNewShowDesc] = useState('');
  const [savingShow, setSavingShow] = useState(false);

  const [saving, setSaving] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  useEffect(() => {
    if (!showId && shows.length > 0) {
      setShowId(shows[0].id);
    }
  }, [shows, showId]);

  const selectedShow = shows.find((s) => s.id === showId) ?? null;
  const youtubeEmbed = sourceMode === 'youtube' ? getYouTubeEmbedUrl(audioUrl) : null;
  const directAudioKind = classifyAudioUrl(audioUrl);
  const isDirectLooksLikeYoutube =
    sourceMode === 'direct' && isYouTubeUrl(audioUrl);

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

  const handleDetectDirectDuration = async () => {
    if (!audioUrl.trim() || isYouTubeUrl(audioUrl)) return;
    setDetectingDuration(true);
    try {
      const dur = await extractMediaDurationFromUrl(audioUrl.trim(), 'audio');
      if (dur && dur > 0) {
        setDurationSeconds(dur);
        toast(`تم استخراج مدة الحلقة تلقائياً: ${formatDuration(dur)}`, 'success');
      } else {
        toast('تعذّر استخراج المدة تلقائياً من هذا الرابط. يمكنك إدخالها يدوياً بالثواني.', 'info');
      }
    } finally {
      setDetectingDuration(false);
    }
  };

  const handleSave = async (publishState: boolean) => {
    setLastError(null);

    if (!title.trim()) {
      setLastError('عنوان الحلقة مطلوب.');
      return;
    }
    if (!showId) {
      setLastError('يرجى اختيار برنامج صوتي أو إنشاء برنامج جديد أولاً.');
      return;
    }
    const cleanAudioUrl = audioUrl.trim();
    if (!cleanAudioUrl) {
      setLastError('يرجى رفع ملف صوتي MP3 أو إدخال رابط صوتي / YouTube صالح.');
      return;
    }
    if (sourceMode === 'direct' && isYouTubeUrl(cleanAudioUrl)) {
      setLastError(
        'رابط صفحة YouTube لا يُعامل كملف MP3 مباشر. اختر وضع «تضمين YouTube الرسمي» لإضافته بطريقة قانونية.'
      );
      return;
    }
    if (sourceMode === 'youtube' && !parseYouTubeVideoId(cleanAudioUrl)) {
      setLastError('رابط YouTube غير صالح. استخدم رابط حلقة YouTube مثل https://www.youtube.com/watch?v=... أو https://youtu.be/...');
      return;
    }
    if (sourceMode !== 'youtube' && directAudioKind === 'invalid') {
      setLastError('رابط الملف الصوتي غير صالح. يرجى التأكد من أن الرابط يبدأ بـ https:// أو http://');
      return;
    }

    setSaving(true);
    try {
      const finalSlug = slugify(slug.trim() || title.trim());
      const saved = await savePodcastEpisode(
        {
          id: episode?.id,
          show_id: showId,
          title,
          slug: finalSlug,
          description,
          audio_url: cleanAudioUrl,
          cover_image_url: coverUrl || null,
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
      });

      setSlug(saved.slug);
      setIsPublished(saved.is_published);
      toast(
        publishState ? 'تم حفظ الحلقة ونشرها بنجاح.' : 'تم حفظ الحلقة كمسودة بنجاح.',
        'success'
      );
      onSaved(saved);
    } catch (err) {
      const msg = formatSupabaseError(err, 'تعذّر حفظ الحلقة الصوتية.');
      setLastError(msg);
      toast(msg, 'error');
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
            className="ios-tap w-9 h-9 rounded-xl admin-glass-subtle-btn inline-flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="العودة"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-accent">
              {episode ? 'تعديل حلقة صوتية' : 'إضافة حلقة صوتية جديدة'}
            </p>
            <h2 className="text-lg sm:text-xl font-bold text-ink truncate">
              {title.trim() || 'حلقة بودكاست بدون عنوان'}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {episode?.slug && (
            <a
              href={`/podcast/${episode.slug}${!isPublished ? '?preview=1' : ''}`}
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
            <span>حفظ كمسودة</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave(true)}
            className="ios-tap min-h-[38px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Headphones className="w-3.5 h-3.5" />}
            <span>{isPublished ? 'حفظ التعديلات (منشورة)' : 'نشر الحلقة'}</span>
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

          {/* Audio source & uploader */}
          <section className="admin-glass-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">مصدر الصوت والحلقة</h3>
              <div className="inline-flex p-1 rounded-xl bg-surface-subtle gap-1">
                {(
                  [
                    { id: 'upload', label: 'رفع MP3 من الجهاز' },
                    { id: 'direct', label: 'رابط صوت مباشر' },
                    { id: 'youtube', label: 'تضمين YouTube' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setSourceMode(mode.id)}
                    className={`ios-tap px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                      sourceMode === mode.id
                        ? 'bg-surface text-accent shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {sourceMode === 'upload' && (
              <MediaUploadField
                kind="audio"
                bucket={STORAGE_BUCKETS.podcastAudio}
                folder="episodes"
                actorId={actorId}
                accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg"
                label="رفع ملف صوتي إلى حاوية podcast-audio"
                hint="يُفضّل صيغة MP3 (وتدعم الحاوية أيضاً M4A، WAV، OGG، MP4) بحد أقصى 100 MB."
                currentUrl={directAudioKind === 'storage' || directAudioKind === 'direct' ? audioUrl : ''}
                fileName={audioFileName}
                fileSize={audioFileSize}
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
                onRemove={() => {
                  setAudioUrl('');
                  setAudioFileName('');
                  setAudioFileSize(0);
                }}
              />
            )}

            {sourceMode === 'direct' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    رابط مباشر لملف صوتي (MP3 / M4A / OGG)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      dir="ltr"
                      value={audioUrl}
                      onChange={(e) => setAudioUrl(e.target.value)}
                      placeholder="https://cdn.example.com/episodes/ep-01.mp3"
                      className="flex-1 h-10 px-4 rounded-xl bg-surface hairline text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                    />
                    <button
                      type="button"
                      disabled={detectingDuration || !audioUrl.trim() || isDirectLooksLikeYoutube}
                      onClick={handleDetectDirectDuration}
                      className="ios-tap h-10 px-3.5 rounded-xl admin-glass-subtle-btn text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {detectingDuration ? 'جارٍ القراءة...' : 'استخراج المدة'}
                    </button>
                  </div>
                </div>

                {isDirectLooksLikeYoutube && (
                  <div className="p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                    <Youtube className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <p className="leading-relaxed">
                        هذا رابط صفحة YouTube وليس ملف MP3 مباشراً. لا يمكن تمريره لمشغل الصوت المباشر، ولكن يمكنك تضمينه رسمياً وقانونياً.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSourceMode('youtube')}
                        className="font-semibold text-accent hover:underline cursor-pointer"
                      >
                        تحويل إلى وضع تضمين YouTube الرسمي
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {sourceMode === 'youtube' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    رابط حلقة YouTube (تضمين رسمي قانوني)
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={audioUrl}
                    onChange={(e) => setAudioUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=..."
                    className="w-full h-10 px-4 rounded-xl bg-surface hairline text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                  />
                </div>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  يُعرض رابط YouTube عبر المشغل الرسمي (`youtube-nocookie.com`) داخل صفحة تفاصيل الحلقة فقط دون تنزيل أو تجاوز حماية المحتوى. تأكد أن المادة مملوكة للمجلة أو مسموح بتضمينها.
                </p>
              </div>
            )}

            {/* Live audio / YouTube preview before publishing */}
            {audioUrl.trim() && (
              <div className="pt-3 border-t admin-glass-divider space-y-2">
                <p className="text-xs font-semibold text-ink-secondary">معاينة قبل النشر</p>
                {sourceMode === 'youtube' ? (
                  youtubeEmbed ? (
                    <div className="rounded-xl overflow-hidden bg-black aspect-video">
                      <iframe
                        src={youtubeEmbed}
                        title={title || 'معاينة حلقة YouTube'}
                        className="w-full h-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      أدخل رابط YouTube صالح لعرض المعاينة.
                    </p>
                  )
                ) : !isDirectLooksLikeYoutube && directAudioKind !== 'invalid' ? (
                  <audio
                    controls
                    preload="metadata"
                    src={audioUrl}
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0 && durationSeconds === 0) {
                        setDurationSeconds(Math.round(d));
                      }
                    }}
                    className="w-full"
                  />
                ) : null}
              </div>
            )}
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
            <h3 className="text-sm font-bold text-ink">صورة غلاف الحلقة</h3>
            {coverUrl ? (
              <img
                src={coverUrl}
                alt={coverAlt || title || 'غلاف الحلقة'}
                className="w-full aspect-square rounded-2xl object-cover hairline"
              />
            ) : (
              <div className="w-full aspect-square rounded-2xl bg-surface-subtle hairline flex flex-col items-center justify-center gap-2 text-ink-muted text-xs">
                <Headphones className="w-8 h-8 opacity-50" />
                <span>لم تُحدَّد صورة غلاف بعد</span>
              </div>
            )}
            <MediaUploadField
              kind="image"
              bucket={STORAGE_BUCKETS.podcastCovers}
              folder="covers"
              actorId={actorId}
              accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
              label="رفع غلاف (podcast-covers)"
              hint="JPG، PNG، WebP — حتى 10 MB."
              currentUrl={coverUrl}
              fileName={coverFileName}
              fileSize={coverFileSize}
              onUploaded={({ asset, publicUrl }) => {
                setCoverUrl(publicUrl);
                setCoverFileName(asset.file_name);
                setCoverFileSize(asset.size_bytes);
                toast('تم رفع صورة غلاف الحلقة والتحقق منها.', 'success');
              }}
              onRemove={() => {
                setCoverUrl('');
                setCoverFileName('');
                setCoverFileSize(0);
              }}
            />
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
