import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { uploadMediaFileWithProgress } from '../../services/adminService';
import {
  extractMediaDurationFromFile,
  formatBytes,
  validateAudioFile,
  validateCoverImageFile,
  validateVideoFile,
} from '../../lib/mediaMeta';
import type { MediaAsset } from '../../types/database';

interface MediaUploadFieldProps {
  kind: 'audio' | 'video' | 'image';
  bucket: string;
  folder: string;
  actorId: string;
  accept: string;
  label: string;
  hint: string;
  currentUrl: string;
  fileName?: string;
  fileSize?: number;
  onUploaded: (payload: {
    asset: MediaAsset;
    publicUrl: string;
    durationSeconds?: number | null;
  }) => void;
  onRemove?: () => void;
  onError?: (message: string) => void;
}

export function MediaUploadField({
  kind,
  bucket,
  folder,
  actorId,
  accept,
  label,
  hint,
  currentUrl,
  fileName,
  fileSize,
  onUploaded,
  onRemove,
  onError,
}: MediaUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastFileRef = useRef<File | null>(null);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [selectedName, setSelectedName] = useState('');
  const [selectedSize, setSelectedSize] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);

  const validateFile = (file: File): string | null => {
    if (kind === 'audio') return validateAudioFile(file);
    if (kind === 'video') return validateVideoFile(file);
    return validateCoverImageFile(file);
  };

  const runUpload = async (file: File) => {
    const validationErr = validateFile(file);
    if (validationErr) {
      setErrorMsg(validationErr);
      onError?.(validationErr);
      return;
    }

    lastFileRef.current = file;
    setSelectedName(file.name);
    setSelectedSize(file.size);
    setErrorMsg(null);
    setVerified(false);
    setProgress(0);
    setUploading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      // Extract duration concurrently from local file metadata if audio/video
      const durationPromise =
        kind === 'audio' || kind === 'video'
          ? extractMediaDurationFromFile(file, kind)
          : Promise.resolve(null);

      const asset = await uploadMediaFileWithProgress(
        bucket,
        file,
        actorId,
        folder,
        '',
        (pct) => setProgress(pct),
        controller.signal
      );

      const durationSeconds = await durationPromise;
      const publicUrl = asset.public_url || '';
      if (!publicUrl) {
        throw new Error('لم يُرجع التخزين رابطاً عاماً للملف المرفوع.');
      }

      setVerified(true);
      onUploaded({ asset, publicUrl, durationSeconds });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'فشل رفع الملف.';
      setErrorMsg(message);
      setVerified(false);
      onError?.(message);
    } finally {
      setUploading(false);
      abortRef.current = null;
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void runUpload(file);
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleRetry = () => {
    if (lastFileRef.current) {
      void runUpload(lastFileRef.current);
    } else {
      inputRef.current?.click();
    }
  };

  const displayName = selectedName || fileName || '';
  const displaySize = selectedSize || fileSize || 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-ink">{label}</p>
          <p className="text-[11px] text-ink-muted">{hint}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="ios-tap min-h-[40px] px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>{currentUrl ? 'استبدال الملف' : kind === 'audio' ? 'رفع ملف صوتي (MP3)' : kind === 'video' ? 'رفع ملف فيديو' : 'رفع صورة الغلاف'}</span>
          </button>

          {uploading && (
            <button
              type="button"
              onClick={handleCancel}
              className="ios-tap min-h-[40px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-300 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>إلغاء</span>
            </button>
          )}

          {currentUrl && onRemove && !uploading && (
            <button
              type="button"
              onClick={() => {
                setVerified(false);
                setSelectedName('');
                setSelectedSize(0);
                setErrorMsg(null);
                onRemove();
              }}
              className="ios-tap min-h-[40px] px-3 rounded-xl admin-glass-subtle-btn text-xs font-medium inline-flex items-center gap-1.5 text-rose-600 dark:text-rose-300 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>إزالة</span>
            </button>
          )}
        </div>
      </div>

      {/* Selected file info + real progress bar */}
      {uploading && (
        <div className="p-3.5 rounded-xl bg-blue-500/8 border border-blue-500/20 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-2 min-w-0 text-ink font-medium">
              <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />
              <span className="truncate">{displayName || 'جارٍ الرفع...'}</span>
            </span>
            <span className="font-mono tabular-nums text-accent font-semibold shrink-0">
              {progress}%{displaySize ? ` · ${formatBytes(displaySize)}` : ''}
            </span>
          </div>
          <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
            <div
              className="h-full bg-accent transition-[width] duration-150 ease-out rounded-full"
              style={{ width: `${Math.max(3, progress)}%` }}
            />
          </div>
          <p className="text-[11px] text-ink-muted">
            {progress >= 96
              ? 'جارٍ التحقق الفعلي من وجود الملف داخل التخزين...'
              : 'يرجى إبقاء هذه الصفحة مفتوحة حتى يكتمل الرفع.'}
          </p>
        </div>
      )}

      {/* Error with retry */}
      {errorMsg && !uploading && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
          <span className="inline-flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMsg}</span>
          </span>
          {lastFileRef.current && (
            <button
              type="button"
              onClick={handleRetry}
              className="ios-tap px-3 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>
      )}

      {/* Confirmed upload status */}
      {!uploading && !errorMsg && currentUrl && (displayName || verified) && (
        <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-800 dark:text-emerald-200">
          <span className="inline-flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate font-medium">
              {verified
                ? `تم رفع الملف والتحقق من وجوده${displayName ? `: ${displayName}` : ''}`
                : `الملف مرتبط بالمسودة${displayName ? `: ${displayName}` : ''}`}
            </span>
          </span>
          {displaySize > 0 && (
            <span className="font-mono tabular-nums text-[11px] shrink-0">
              {formatBytes(displaySize)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
