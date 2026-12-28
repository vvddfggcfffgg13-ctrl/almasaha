import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Info,
  Link2,
  Loader2,
  Radio,
  Sparkles,
  Upload,
  Youtube,
} from 'lucide-react';
import {
  getSpotifyEmbedUrl,
  getVimeoEmbedUrl,
  getYouTubeEmbedUrl,
  isSoundCloudUrl,
  isSpotifyUrl,
  isValidHttpUrl,
  isYouTubeUrl,
} from '../../lib/mediaMeta';
import {
  resolveSoundCloudTrack,
  type SoundCloudResolvedTrack,
} from '../../lib/soundcloud';
import {
  fetchMediaInfoFromUrl,
  type FetchedMediaInfo,
} from '../../lib/urlMediaFetcher';
import { MediaUploadField } from './MediaUploadField';
import type { MediaAsset } from '../../types/database';

export type UnifiedMethod = 'link' | 'upload';

interface UnifiedMediaSourcePanelProps {
  kind: 'audio' | 'video';
  method: UnifiedMethod;
  onMethodChange: (next: UnifiedMethod) => void;
  /** Current media URL (could be uploaded storage URL, direct URL, or YouTube/Vimeo URL) */
  mediaUrl: string;
  onMediaUrlChange: (url: string) => void;
  /** Current detected/selected provider mode */
  providerMode: 'storage' | 'direct' | 'youtube' | 'vimeo' | 'soundcloud' | 'spotify';
  onProviderModeChange: (
    mode: 'storage' | 'direct' | 'youtube' | 'vimeo' | 'soundcloud' | 'spotify'
  ) => void;
  /** Uploaded file metadata (kept across edits) */
  fileName: string;
  fileSize: number;
  bucket: string;
  folder: string;
  actorId: string;
  accept: string;
  uploadLabel: string;
  uploadHint: string;
  linkLabel: string;
  linkPlaceholder: string;
  /** Optional source attribution fields */
  sourceName: string;
  onSourceNameChange: (val: string) => void;
  sourceUrl: string;
  onSourceUrlChange: (val: string) => void;
  /** Preview helpers */
  title?: string;
  coverUrl?: string;
  onDurationDetected?: (seconds: number) => void;
  /** Callback when metadata is successfully fetched from URL */
  onFetched: (info: FetchedMediaInfo) => void;
  /** Callback when a file is uploaded from device */
  onUploaded: (payload: {
    asset: MediaAsset;
    publicUrl: string;
    durationSeconds?: number | null;
  }) => void;
  onRemoveUploaded: () => void;
  onError?: (msg: string) => void;
}

export function UnifiedMediaSourcePanel({
  kind,
  method,
  onMethodChange,
  mediaUrl,
  onMediaUrlChange,
  providerMode,
  onProviderModeChange,
  fileName,
  fileSize,
  bucket,
  folder,
  actorId,
  accept,
  uploadLabel,
  uploadHint,
  linkLabel,
  linkPlaceholder,
  sourceName,
  onSourceNameChange,
  sourceUrl,
  onSourceUrlChange,
  title,
  coverUrl,
  onDurationDetected,
  onFetched,
  onUploaded,
  onRemoveUploaded,
  onError,
}: UnifiedMediaSourcePanelProps) {
  const [linkInput, setLinkInput] = useState(
    providerMode !== 'storage' ? mediaUrl : ''
  );
  const [fetching, setFetching] = useState(false);
  const [fetchResult, setFetchResult] = useState<FetchedMediaInfo | null>(null);
  const [scPreview, setScPreview] = useState<SoundCloudResolvedTrack | null>(null);
  const [scLoading, setScLoading] = useState(false);

  // Sync linkInput when parent restores a draft or switches records
  useEffect(() => {
    if (providerMode !== 'storage' && mediaUrl !== linkInput) {
      setLinkInput(mediaUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaUrl, providerMode]);

  const effectiveIsSoundCloud =
    kind === 'audio' && (providerMode === 'soundcloud' || isSoundCloudUrl(mediaUrl));
  const effectiveIsSpotify =
    kind === 'audio' && (providerMode === 'spotify' || isSpotifyUrl(mediaUrl));
  const requiresOfficialExternalPlayer =
    kind === 'audio' &&
    (effectiveIsSoundCloud || effectiveIsSpotify || providerMode === 'youtube' || isYouTubeUrl(mediaUrl));

  // Debounced live official SoundCloud oEmbed preview
  useEffect(() => {
    if (!effectiveIsSoundCloud || !mediaUrl.trim()) {
      setScPreview(null);
      setScLoading(false);
      return;
    }

    let cancelled = false;
    setScLoading(true);
    const timer = window.setTimeout(() => {
      void resolveSoundCloudTrack(mediaUrl.trim(), { color: '#2563eb' })
        .then((res) => {
          if (!cancelled) {
            setScPreview(res);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setScLoading(false);
          }
        });
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [effectiveIsSoundCloud, mediaUrl]);

  const handleFetchClick = async () => {
    const candidate = (linkInput || mediaUrl).trim();
    if (!candidate) {
      const msg = 'يرجى لصق رابط أولاً ثم الضغط على «جلب البيانات».';
      setFetchResult({
        status: 'invalid_url',
        provider: 'unknown',
        playable: false,
        suggestedMode: null,
        url: '',
        message: msg,
        fetchedFields: [],
      });
      onError?.(msg);
      return;
    }

    setFetching(true);
    setFetchResult(null);
    try {
      const info = await fetchMediaInfoFromUrl(candidate, kind);
      setFetchResult(info);

      if (info.sourceName && !sourceName.trim()) {
        onSourceNameChange(info.sourceName);
      }
      if (info.sourceUrl && !sourceUrl.trim()) {
        onSourceUrlChange(info.sourceUrl);
      }

      if (info.suggestedMode && info.playable) {
        onProviderModeChange(info.suggestedMode);
        onMediaUrlChange(info.url);
      }

      onFetched(info);
    } catch {
      const msg = 'تعذّر الوصول إلى الرابط في الوقت الحالي. تحقق من اتصال الشبكة أو أعد المحاولة.';
      setFetchResult({
        status: 'unreachable',
        provider: 'unknown',
        playable: false,
        suggestedMode: null,
        url: candidate,
        message: msg,
        fetchedFields: [],
      });
      onError?.(msg);
    } finally {
      setFetching(false);
    }
  };

  const youtubeEmbed = providerMode === 'youtube' ? getYouTubeEmbedUrl(mediaUrl) : null;
  const vimeoEmbed = providerMode === 'vimeo' ? getVimeoEmbedUrl(mediaUrl) : null;
  const spotifyEmbed = effectiveIsSpotify ? getSpotifyEmbedUrl(mediaUrl) : null;
  const directLooksLikeYouTube =
    kind === 'audio' && providerMode === 'direct' && isYouTubeUrl(mediaUrl);

  return (
    <div className="space-y-4">
      {/* Two clearly separated visual methods */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onMethodChange('link')}
          className={`ios-tap p-3.5 rounded-2xl text-right flex items-start gap-3 transition-all cursor-pointer border ${
            method === 'link'
              ? 'bg-accent/10 border-accent/45 shadow-xs'
              : 'bg-surface-subtle/60 border-transparent hover:bg-surface-subtle'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
              method === 'link' ? 'bg-accent text-white' : 'bg-surface text-ink-secondary hairline'
            }`}
          >
            <Link2 className="w-4 h-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-ink">الاستيراد من رابط</span>
            <span className="block text-[11px] text-ink-muted leading-snug mt-0.5">
              {kind === 'audio'
                ? 'رابط صوت مباشر أو SoundCloud أو Spotify أو YouTube رسمي'
                : 'جلب البيانات من YouTube أو Vimeo أو رابط مباشر'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => onMethodChange('upload')}
          className={`ios-tap p-3.5 rounded-2xl text-right flex items-start gap-3 transition-all cursor-pointer border ${
            method === 'upload'
              ? 'bg-accent/10 border-accent/45 shadow-xs'
              : 'bg-surface-subtle/60 border-transparent hover:bg-surface-subtle'
          }`}
        >
          <span
            className={`w-9 h-9 rounded-xl inline-flex items-center justify-center shrink-0 ${
              method === 'upload' ? 'bg-accent text-white' : 'bg-surface text-ink-secondary hairline'
            }`}
          >
            <Upload className="w-4 h-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-bold text-ink">الرفع من الجهاز (اختياري)</span>
            <span className="block text-[11px] text-ink-muted leading-snug mt-0.5">
              {kind === 'audio'
                ? 'رفع ملف MP3 من الهاتف أو الكمبيوتر'
                : 'رفع ملف فيديو MP4 / WebM / MOV من جهازك'}
            </span>
          </span>
        </button>
      </div>

      {/* Method 1: Import from URL */}
      {method === 'link' && (
        <div className="p-4 rounded-2xl bg-surface-subtle/50 hairline space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-ink">{linkLabel}</label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                dir="ltr"
                value={linkInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setLinkInput(val);
                  onMediaUrlChange(val);
                  if (isYouTubeUrl(val)) {
                    onProviderModeChange('youtube');
                  } else if (kind === 'audio' && isSoundCloudUrl(val)) {
                    onProviderModeChange('soundcloud');
                  } else if (kind === 'audio' && isSpotifyUrl(val)) {
                    onProviderModeChange('spotify');
                  } else if (kind === 'video' && val.toLowerCase().includes('vimeo.com')) {
                    onProviderModeChange('vimeo');
                  } else if (val.includes('/storage/v1/object/public/')) {
                    onProviderModeChange('storage');
                  } else {
                    onProviderModeChange('direct');
                  }
                }}
                placeholder={linkPlaceholder}
                className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-surface hairline text-xs font-mono text-ink outline-none focus:ring-2 focus:ring-accent/35"
              />
              <button
                type="button"
                disabled={fetching}
                onClick={handleFetchClick}
                className="ios-tap min-h-[42px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
              >
                {fetching ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>جاري جلب البيانات...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>جلب البيانات</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-ink-muted leading-relaxed">
              {kind === 'audio'
                ? 'يدعم روابط الصوت المباشرة (MP3/M4A/WAV/OGG) وروابط SoundCloud وSpotify وYouTube الرسمية. لا يتم استخراج الصوت من أي منصة بطريقة غير مصرّح بها.'
                : 'لا يُلزم رفع ملف فيديو إذا كان الرابط من YouTube أو Vimeo أو رابط MP4 مباشر صالح.'}
            </p>
          </div>

          {/* Fetch Status Message */}
          {fetchResult && (
            <div
              className={`rounded-xl p-3 text-xs leading-relaxed flex items-start gap-2.5 border ${
                fetchResult.status === 'ok'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-900 dark:text-emerald-100'
                  : fetchResult.status === 'partial'
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-900 dark:text-amber-100'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-900 dark:text-rose-100'
              }`}
            >
              {fetchResult.status === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : fetchResult.status === 'partial' ? (
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              )}
              <div className="space-y-2 min-w-0 flex-1">
                <p>{fetchResult.message}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        fetchResult.playable
                          ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                          : 'bg-rose-500/20 text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {fetchResult.playable ? 'قابل للتشغيل داخل الموقع' : 'غير قابل للتشغيل المباشر'}
                    </span>
                    {!fetchResult.playable && isValidHttpUrl(fetchResult.url) && (
                      <a
                        href={fetchResult.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold underline"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>فتح المصدر الأصلي</span>
                      </a>
                    )}
                  </div>
                {fetchResult.fetchedFields.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {fetchResult.fetchedFields.map((f) => (
                      <span
                        key={f}
                        className="px-2 py-0.5 rounded-full bg-white/70 dark:bg-black/25 text-[10px] font-semibold"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Clear compliance warning for external platforms that forbid custom players */}
          {requiresOfficialExternalPlayer && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/12 border border-amber-500/30 text-amber-950 dark:text-amber-100 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">
                  هذا المصدر لا يدعم المشغّل المخصص بالكامل؛ يفرض إظهار مشغّله الرسمي وعناصره الإلزامية. لا يتم استخراج الصوت أو إخفاء عناصر المصدر.
                </p>
                {directLooksLikeYouTube && (
                  <button
                    type="button"
                    onClick={() => onProviderModeChange('youtube')}
                    className="font-bold underline cursor-pointer inline-flex items-center gap-1"
                  >
                    <Youtube className="w-3.5 h-3.5" />
                    <span>تأكيد التبديل إلى التضمين الرسمي</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Method 2: Optional Upload from Device */}
      {method === 'upload' && (
        <div className="p-4 rounded-2xl bg-surface-subtle/50 hairline space-y-2">
          <p className="text-[11px] font-medium text-ink-muted">
            هذا الخيار اختياري بالكامل — يمكنك رفع الملف من هاتفك أو الكمبيوتر أو الاكتفاء برابط خارجي مدعوم.
          </p>
          <MediaUploadField
            kind={kind}
            bucket={bucket}
            folder={folder}
            actorId={actorId}
            accept={accept}
            label={uploadLabel}
            hint={uploadHint}
            currentUrl={providerMode === 'storage' ? mediaUrl : ''}
            fileName={fileName}
            fileSize={fileSize}
            onUploaded={(payload) => {
              onProviderModeChange('storage');
              setLinkInput('');
              setFetchResult(null);
              onUploaded(payload);
            }}
            onRemove={onRemoveUploaded}
            onError={onError}
          />
        </div>
      )}

      {/* Notice if user already has an uploaded file while viewing Link tab */}
      {method === 'link' && providerMode === 'storage' && mediaUrl && (
        <div className="rounded-xl bg-accent-soft/70 border border-accent/20 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-ink">
          <span className="truncate">
            الملف الحالي مرفوع على التخزين{fileName ? `: ${fileName}` : ''}. استيراده برابط جديد سيستبدله فقط عند الحفظ.
          </span>
          <button
            type="button"
            onClick={() => onMethodChange('upload')}
            className="text-accent font-semibold hover:underline shrink-0 cursor-pointer"
          >
            عرض الملف
          </button>
        </div>
      )}

      {/* Optional Source Attribution */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t admin-glass-divider">
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-ink-secondary">
            اسم المصدر أو المنصة (اختياري)
          </label>
          <input
            type="text"
            value={sourceName}
            onChange={(e) => onSourceNameChange(e.target.value)}
            placeholder="مثال: قناة الشاعر الرسمية، YouTube، أرشيف المجلة"
            className="w-full h-9 px-3 rounded-xl bg-surface hairline text-xs text-ink outline-none focus:ring-2 focus:ring-accent/35"
          />
        </div>
        <div className="space-y-1">
          <label className="block text-[11px] font-medium text-ink-secondary">
            رابط المصدر الأصلي (اختياري)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="url"
              dir="ltr"
              value={sourceUrl}
              onChange={(e) => onSourceUrlChange(e.target.value)}
              placeholder="https://..."
              className="flex-1 h-9 px-3 rounded-xl bg-surface hairline text-xs font-mono text-ink outline-none focus:ring-2 focus:ring-accent/35"
            />
            {isValidHttpUrl(sourceUrl) && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                aria-label="فتح رابط المصدر"
                className="w-9 h-9 rounded-xl bg-surface hairline inline-flex items-center justify-center text-ink-muted hover:text-accent shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* Live Preview */}
      {mediaUrl.trim() && (
        <div className="pt-3 border-t admin-glass-divider space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink-secondary">معاينة المحتوى قبل النشر</p>
            <span className="text-[11px] text-ink-muted">
              {effectiveIsSoundCloud
                ? 'مشغّل SoundCloud الرسمي'
                : effectiveIsSpotify
                ? 'مشغّل Spotify الرسمي'
                : providerMode === 'youtube'
                ? 'تضمين YouTube الرسمي'
                : providerMode === 'vimeo'
                ? 'تضمين Vimeo الرسمي'
                : providerMode === 'storage'
                ? 'ملف مرفوع على التخزين'
                : 'رابط مباشر'}
            </span>
          </div>

          {providerMode === 'youtube' ? (
            youtubeEmbed ? (
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black hairline">
                <iframe
                  src={youtubeEmbed}
                  title={title || 'معاينة YouTube'}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <p className="text-xs text-rose-600 dark:text-rose-300">
                رابط YouTube غير صالح للمعاينة.
              </p>
            )
          ) : providerMode === 'vimeo' ? (
            vimeoEmbed ? (
              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black hairline">
                <iframe
                  src={vimeoEmbed}
                  title={title || 'معاينة Vimeo'}
                  className="w-full h-full"
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <p className="text-xs text-rose-600 dark:text-rose-300">
                رابط Vimeo غير صالح للمعاينة.
              </p>
            )
          ) : effectiveIsSoundCloud ? (
            scLoading ? (
              <div className="p-4 rounded-2xl bg-surface-subtle hairline flex items-center gap-2.5 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin text-accent" />
                <span>جارٍ التحقق من رابط SoundCloud الرسمي عبر oEmbed...</span>
              </div>
            ) : scPreview?.ok && scPreview.playable && scPreview.widgetUrl ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-900 dark:text-emerald-100">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      قابل للتشغيل عبر SoundCloud الرسمي
                      {scPreview.authorName ? ` — ${scPreview.authorName}` : ''}
                    </span>
                  </span>
                  <a
                    href={mediaUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    <span>فتح المصدر</span>
                  </a>
                </div>
                <div className="rounded-2xl overflow-hidden hairline bg-surface">
                  <iframe
                    src={scPreview.widgetUrl}
                    title={scPreview.title || title || 'معاينة SoundCloud الرسمية'}
                    allow="autoplay; encrypted-media"
                    className="w-full h-[112px] border-0 block"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-900 dark:text-rose-100">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>
                    {scPreview?.error ||
                      'تعذّر التحقق من قابلية تضمين هذا الرابط في SoundCloud.'}
                  </span>
                </span>
                {isValidHttpUrl(mediaUrl.trim()) && (
                  <a
                    href={mediaUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح المصدر الأصلي</span>
                  </a>
                )}
              </div>
            )
          ) : effectiveIsSpotify ? (
            spotifyEmbed ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-900 dark:text-emerald-100">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>معاينة التضمين الرسمي من Spotify (يظهر بعناصره الإلزامية كاملة)</span>
                  </span>
                  <a
                    href={mediaUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح المصدر</span>
                  </a>
                </div>
                <div className="rounded-2xl overflow-hidden hairline bg-surface">
                  <iframe
                    src={spotifyEmbed}
                    title={title || 'معاينة Spotify الرسمية'}
                    allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                    loading="lazy"
                    className="w-full h-[152px] border-0 block"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-100">
                <span className="inline-flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>
                    استخدم رابط Spotify الكامل (open.spotify.com/track/... أو episode/...) ليعرض التضمين الرسمي. الروابط المختصرة spotify.link لا تدعم التضمين المباشر.
                  </span>
                </span>
                {isValidHttpUrl(mediaUrl.trim()) && (
                  <a
                    href={mediaUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold underline shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>فتح المصدر الأصلي</span>
                  </a>
                )}
              </div>
            )
          ) : kind === 'audio' ? (
            directLooksLikeYouTube ? (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                اضغط «جلب البيانات» لتحويل رابط YouTube إلى التضمين الرسمي.
              </p>
            ) : isValidHttpUrl(mediaUrl) ? (
              <audio
                controls
                preload="metadata"
                src={mediaUrl}
                className="w-full"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    onDurationDetected?.(Math.round(d));
                  }
                }}
              />
            ) : (
              <p className="text-xs text-rose-600 dark:text-rose-300">
                رابط الصوت غير صالح للمعاينة.
              </p>
            )
          ) : isValidHttpUrl(mediaUrl) ? (
            <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black hairline">
              <video
                controls
                preload="metadata"
                poster={coverUrl || undefined}
                src={mediaUrl}
                className="w-full h-full"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    onDurationDetected?.(Math.round(d));
                  }
                }}
              />
            </div>
          ) : (
            <p className="text-xs text-rose-600 dark:text-rose-300">
              رابط الفيديو غير صالح للمعاينة.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
