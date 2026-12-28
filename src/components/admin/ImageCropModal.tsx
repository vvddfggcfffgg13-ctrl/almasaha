import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Move, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  computeCropRect,
  COVER_ASPECT_PRESETS,
  formatFileSize,
  processCoverImage,
  type AspectPreset,
  type CropArea,
  type ProcessedImageResult,
} from '../../lib/imageProcessor';

interface ImageCropModalProps {
  file: File;
  defaultPresetId?: AspectPreset['id'];
  title?: string;
  onCancel: () => void;
  onConfirm: (result: ProcessedImageResult) => void;
}

/**
 * Simple, mobile-friendly RTL cover image framing & optimization modal.
 * Users can pick a photo of any dimension without knowing pixel sizes,
 * drag to reposition the focal point, zoom gently, preview the exact crop,
 * and confirm to generate a crisp web- & social-preview-ready JPEG/PNG.
 */
export function ImageCropModal({
  file,
  defaultPresetId = '16:9',
  title = 'ضبط وتجهيز صورة الغلاف',
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [presetId, setPresetId] = useState<AspectPreset['id']>(defaultPresetId);
  const [crop, setCrop] = useState<CropArea>({ zoom: 1, offsetX: 0, offsetY: 0 });
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const draggingRef = useRef<{
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  } | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  const preset = useMemo(
    () => COVER_ASPECT_PRESETS.find((p) => p.id === presetId) ?? COVER_ASPECT_PRESETS[0],
    [presetId]
  );

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth && img.naturalHeight) {
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    }
  };

  // Compute CSS positioning that matches computeCropRect 1:1
  const previewImgStyle = useMemo<React.CSSProperties>(() => {
    if (!naturalSize) return { width: '100%', height: '100%', objectFit: 'cover' };
    const { sx, sy, sw, sh } = computeCropRect(
      naturalSize.w,
      naturalSize.h,
      preset.ratio,
      crop
    );
    return {
      position: 'absolute',
      width: `${(naturalSize.w / sw) * 100}%`,
      height: `${(naturalSize.h / sh) * 100}%`,
      left: `${-(sx / sw) * 100}%`,
      top: `${-(sy / sh) * 100}%`,
      maxWidth: 'none',
      maxHeight: 'none',
      userSelect: 'none',
      pointerEvents: 'none',
    };
  }, [naturalSize, preset.ratio, crop]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: crop.offsetX,
      originOffsetY: crop.offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !frameRef.current) return;
    const rect = frameRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const dx = (e.clientX - draggingRef.current.startX) / (rect.width * 0.45);
    const dy = (e.clientY - draggingRef.current.startY) / (rect.height * 0.45);

    setCrop((prev) => ({
      ...prev,
      offsetX: Math.max(-1, Math.min(1, draggingRef.current!.originOffsetX + dx)),
      offsetY: Math.max(-1, Math.min(1, draggingRef.current!.originOffsetY + dy)),
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      draggingRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer already released
      }
    }
  };

  const handleReset = () => {
    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
  };

  const handleConfirm = async () => {
    if (processing) return;
    setProcessing(true);
    setErrorMsg('');
    try {
      const result = await processCoverImage(file, preset.ratio, crop);
      onConfirm(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذّر تجهيز الصورة.');
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir="rtl"
    >
      <div className="w-full max-w-2xl ios-card-lg bg-surface border border-divider shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-divider flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-ink">{title}</h3>
            <p className="text-[11px] text-ink-muted">
              اسحب الصورة لضبط موضع القص أو استخدم التكبير — تتم المعالجة تلقائياً دون الحاجة لإدخال قياسات.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={processing}
            aria-label="إغلاق"
            className="w-8 h-8 rounded-full bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Interactive Crop Frame */}
          <div className="flex justify-center">
            <div
              ref={frameRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ aspectRatio: String(preset.ratio) }}
              className="relative w-full max-w-xl rounded-2xl overflow-hidden bg-[#0F1115] border border-divider cursor-grab active:cursor-grabbing touch-none select-none"
            >
              {objectUrl && (
                <img
                  src={objectUrl}
                  alt="معاينة القص"
                  onLoad={handleImageLoad}
                  draggable={false}
                  style={previewImgStyle}
                />
              )}
              {/* Quiet rule-of-thirds guides */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 border border-white/25 rounded-2xl"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, transparent 33.2%, rgba(255,255,255,0.16) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.16) 66.6%, transparent 66.8%), linear-gradient(to bottom, transparent 33.2%, rgba(255,255,255,0.16) 33.3%, transparent 33.5%, transparent 66.5%, rgba(255,255,255,0.16) 66.6%, transparent 66.8%)',
                }}
              />
              <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 text-white text-[10px] font-medium backdrop-blur-sm">
                <Move className="w-3 h-3" />
                <span>اسحب لتحديد الجزء المهم</span>
              </span>
            </div>
          </div>

          {/* Aspect Ratio Presets */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-ink-muted ml-1">نسبة الغلاف:</span>
              {COVER_ASPECT_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setPresetId(p.id);
                    setCrop({ zoom: 1, offsetX: 0, offsetY: 0 });
                  }}
                  title={p.hint}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    presetId === p.id
                      ? 'bg-accent text-white'
                      : 'bg-surface-subtle text-ink-secondary hover:text-ink'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {naturalSize && (
              <span className="text-[11px] text-ink-muted tabular-nums">
                الأصل: {naturalSize.w}×{naturalSize.h} · {formatFileSize(file.size)}
              </span>
            )}
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center gap-3 bg-surface-subtle rounded-xl px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setCrop((prev) => ({ ...prev, zoom: Math.max(1, Number((prev.zoom - 0.15).toFixed(2))) }))}
              aria-label="تصغير"
              className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={1}
              max={2.6}
              step={0.05}
              value={crop.zoom}
              onChange={(e) =>
                setCrop((prev) => ({ ...prev, zoom: parseFloat(e.target.value) || 1 }))
              }
              aria-label="مستوى التكبير"
              className="flex-1 accent-[var(--brand-accent)] cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setCrop((prev) => ({ ...prev, zoom: Math.min(2.6, Number((prev.zoom + 0.15).toFixed(2))) }))}
              aria-label="تكبير"
              className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono tabular-nums text-ink-muted w-10 text-left">
              {Math.round(crop.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={handleReset}
              title="توسيط تلقائي وإعادة ضبط"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface text-[11px] text-ink-secondary hover:text-ink cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>توسيط</span>
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-600 dark:text-red-400 bg-red-500/10 rounded-xl px-3.5 py-2">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-divider bg-surface-subtle/40 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={processing}
            className="min-h-[40px] px-4 rounded-full bg-surface hairline text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
          >
            إلغاء
          </button>

          <button
            type="button"
            onClick={handleConfirm}
            disabled={processing || !naturalSize}
            className="ios-tap min-h-[40px] px-5 rounded-full bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            <span>{processing ? 'جارٍ تجهيز الصورة...' : 'تأكيد وتجهيز الصورة'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
