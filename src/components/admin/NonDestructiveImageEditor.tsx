import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  RotateCw,
  Sliders,
  Sun,
  Download,
  Undo2,
  X,
} from 'lucide-react';
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type ImageAdjustments,
} from '../../lib/mediaStudioTypes';

interface NonDestructiveImageEditorProps {
  imageUrl: string;
  imageTitle: string;
  initialAdjustments?: ImageAdjustments;
  onSaveVersion: (result: {
    dataUrl: string;
    width: number;
    height: number;
    adjustments: ImageAdjustments;
    label: string;
    approve: boolean;
  }) => Promise<void> | void;
  onClose?: () => void;
}

const ASPECT_OPTIONS: Array<{ id: string; label: string; ratio: number }> = [
  { id: '16:9', label: '16:9 عريض', ratio: 16 / 9 },
  { id: '16:10', label: '16:10 تحريري', ratio: 16 / 10 },
  { id: '4:3', label: '4:3 كلاسيكي', ratio: 4 / 3 },
  { id: '1:1', label: '1:1 مربع', ratio: 1 },
  { id: '3:4', label: '3:4 عمودي', ratio: 3 / 4 },
  { id: '9:16', label: '9:16 طولي', ratio: 9 / 16 },
];

export function NonDestructiveImageEditor({
  imageUrl,
  imageTitle,
  initialAdjustments,
  onSaveVersion,
  onClose,
}: NonDestructiveImageEditorProps) {
  const [adj, setAdj] = useState<ImageAdjustments>({
    ...DEFAULT_IMAGE_ADJUSTMENTS,
    ...(initialAdjustments || {}),
  });
  const [aspectId, setAspectId] = useState('16:9');
  const [outputWidth, setOutputWidth] = useState(1280);
  const [versionLabel, setVersionLabel] = useState('نسخة معدّلة');
  const [activeTab, setActiveTab] = useState<'light' | 'color' | 'crop' | 'overlay'>('light');
  const [saving, setSaving] = useState(false);
  const [corsBlocked, setCorsBlocked] = useState(false);
  const [error, setError] = useState('');
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ratio = ASPECT_OPTIONS.find((a) => a.id === aspectId)?.ratio ?? 16 / 9;

  useEffect(() => {
    setError('');
    setCorsBlocked(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => setLoadedImg(img);
    img.onerror = () => {
      // Retry without crossOrigin for visual preview only
      const fallbackImg = new Image();
      fallbackImg.onload = () => {
        setCorsBlocked(true);
        setLoadedImg(fallbackImg);
      };
      fallbackImg.onerror = () => {
        setError('تعذّر تحميل الصورة داخل المحرر. تأكد من صلاحية الرابط.');
      };
      fallbackImg.src = imageUrl;
    };
    img.src = imageUrl;
  }, [imageUrl]);

  const drawCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, w: number, h: number) => {
      if (!loadedImg) return;
      targetCanvas.width = w;
      targetCanvas.height = h;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, Math.min(1, adj.opacity / 100));

      // Combine CSS-grade filters for brightness/contrast/saturation/hue/warmth/blur
      const warmthSepia = adj.warmth > 0 ? adj.warmth * 0.65 : 0;
      const coolHue = adj.warmth < 0 ? adj.warmth * 0.45 : 0;
      const shadowAdj = adj.shadows * 0.35;
      const highlightAdj = adj.highlights * 0.35;
      const effBrightness = Math.max(30, Math.min(200, adj.brightness + shadowAdj + highlightAdj));
      const effContrast = Math.max(40, Math.min(200, adj.contrast + (adj.highlights - adj.shadows) * 0.18));

      ctx.filter = `brightness(${effBrightness}%) contrast(${effContrast}%) saturate(${adj.saturation}%) hue-rotate(${adj.hueRotate + coolHue}deg) sepia(${warmthSepia}%) blur(${adj.blur}px)`;

      // Center transform (rotate, flip, zoom, pan)
      ctx.translate(w / 2 + adj.panX * w * 0.35, h / 2 + adj.panY * h * 0.35);
      ctx.rotate((adj.rotate * Math.PI) / 180);
      ctx.scale((adj.flipX ? -1 : 1) * adj.zoom, (adj.flipY ? -1 : 1) * adj.zoom);

      const natRatio = loadedImg.naturalWidth / Math.max(1, loadedImg.naturalHeight);
      const targetRatio = w / Math.max(1, h);
      let drawW = w;
      let drawH = h;
      if (natRatio > targetRatio) {
        drawH = h;
        drawW = h * natRatio;
      } else {
        drawW = w;
        drawH = w / natRatio;
      }
      ctx.drawImage(loadedImg, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      // Optional color overlay / gradient layer
      if (adj.overlayOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(0.85, adj.overlayOpacity));
        if (adj.gradientEnabled) {
          const grad = ctx.createLinearGradient(0, 0, w, h);
          grad.addColorStop(0, adj.overlayColor);
          grad.addColorStop(1, adj.gradientColorEnd);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = adj.overlayColor;
        }
        ctx.fillRect(0, 0, w, h);
        ctx.restore();
      }
    },
    [loadedImg, adj]
  );

  useEffect(() => {
    if (!canvasRef.current || !loadedImg) return;
    const previewW = 900;
    const previewH = Math.round(previewW / ratio);
    drawCanvas(canvasRef.current, previewW, previewH);
  }, [drawCanvas, loadedImg, ratio]);

  const exportDataUrl = (): { dataUrl: string; width: number; height: number } => {
    const outW = Math.max(480, Math.min(2000, outputWidth));
    const outH = Math.round(outW / ratio);
    const off = document.createElement('canvas');
    drawCanvas(off, outW, outH);
    return {
      dataUrl: off.toDataURL('image/jpeg', 0.9),
      width: outW,
      height: outH,
    };
  };

  const handleSave = async (approve: boolean) => {
    if (corsBlocked) {
      setError('هذا الرابط الخارجي يمنع التصدير المباشر (CORS). احفظ الصورة محلياً أو ارفعها أولاً لتعديلها.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const exported = exportDataUrl();
      await onSaveVersion({
        dataUrl: exported.dataUrl,
        width: exported.width,
        height: exported.height,
        adjustments: adj,
        label: versionLabel.trim() || 'نسخة معدّلة',
        approve,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تصدير النسخة المعدّلة.');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = () => {
    if (corsBlocked) {
      setError('المصدر الخارجي يمنع تنزيل النسخة المعدّلة مباشرة (CORS).');
      return;
    }
    try {
      const exported = exportDataUrl();
      const a = document.createElement('a');
      a.href = exported.dataUrl;
      a.download = `almasaha-edited-${Date.now()}.jpg`;
      a.click();
    } catch {
      setError('تعذّر تنزيل الصورة.');
    }
  };

  const update = <K extends keyof ImageAdjustments>(key: K, val: ImageAdjustments[K]) => {
    setAdj((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="ios-card-lg bg-surface hairline overflow-hidden space-y-0" dir="rtl">
      <div className="px-5 py-3.5 border-b border-divider flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-ink truncate">
            محرر الصور الاحترافي (غير مدمّر للأصل)
          </h3>
          <p className="text-[11px] text-ink-muted truncate">
            {imageTitle} — تُحفظ كل تعديلاتك كنسخة مستقلة مع الاحتفاظ بالأصل دائماً.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAdj({ ...DEFAULT_IMAGE_ADJUSTMENTS })}
            className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-[11px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق المحرر"
              className="w-8 h-8 rounded-lg bg-surface-subtle text-ink-secondary hover:text-ink inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-0">
        {/* Live Canvas Preview */}
        <div className="lg:col-span-7 p-4 sm:p-5 bg-surface-subtle/50 flex flex-col items-center justify-center gap-3">
          <canvas
            ref={canvasRef}
            className="w-full max-h-[420px] object-contain rounded-xl bg-black/85 shadow-sm"
          />
          {corsBlocked && (
            <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/20 px-3 py-2 rounded-xl text-center">
              المعاينة متاحة، لكن المصدر الخارجي يمنع التصدير (CORS). يمكنك رفع نسخة محلية لتعديلها وتصديرها بحرية.
            </p>
          )}
          {error && (
            <p className="text-[11px] text-red-700 dark:text-red-300 bg-red-500/10 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}
        </div>

        {/* Controls */}
        <div className="lg:col-span-5 p-4 sm:p-5 border-t lg:border-t-0 lg:border-r border-divider space-y-4">
          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-surface-subtle">
            {([
              { id: 'light', label: 'الإضاءة', icon: Sun },
              { id: 'color', label: 'الألوان', icon: Sliders },
              { id: 'crop', label: 'القص والأبعاد', icon: RotateCw },
              { id: 'overlay', label: 'طبقات لونية', icon: Sliders },
            ] as const).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex-1 min-w-[70px] px-2 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                    activeTab === t.id ? 'bg-surface text-accent shadow-xs' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Icon className="w-3 h-3" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {activeTab === 'light' && (
            <div className="space-y-3">
              {[
                { label: 'السطوع / الإضاءة', key: 'brightness' as const, min: 50, max: 150 },
                { label: 'التباين', key: 'contrast' as const, min: 50, max: 150 },
                { label: 'الظلال (Shadows)', key: 'shadows' as const, min: -50, max: 50 },
                { label: 'الإضاءات العالية (Highlights)', key: 'highlights' as const, min: -50, max: 50 },
                { label: 'الضبابية الناعمة', key: 'blur' as const, min: 0, max: 8 },
                { label: 'الشفافية', key: 'opacity' as const, min: 20, max: 100 },
              ].map((s) => (
                <label key={s.key} className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ink-secondary">{s.label}</span>
                    <span className="font-mono tabular-nums text-ink-muted">{adj[s.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={adj[s.key]}
                    onChange={(e) => update(s.key, Number(e.target.value))}
                    className="w-full accent-[var(--brand-accent)]"
                  />
                </label>
              ))}
            </div>
          )}

          {activeTab === 'color' && (
            <div className="space-y-3">
              {[
                { label: 'التشبع اللوني', key: 'saturation' as const, min: 0, max: 200 },
                { label: 'درجة الألوان (Hue)', key: 'hueRotate' as const, min: -180, max: 180 },
                { label: 'الحرارة اللونية (دافئ / بارد)', key: 'warmth' as const, min: -50, max: 50 },
              ].map((s) => (
                <label key={s.key} className="block space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-ink-secondary">{s.label}</span>
                    <span className="font-mono tabular-nums text-ink-muted">{adj[s.key]}</span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={adj[s.key]}
                    onChange={(e) => update(s.key, Number(e.target.value))}
                    className="w-full accent-[var(--brand-accent)]"
                  />
                </label>
              ))}
            </div>
          )}

          {activeTab === 'crop' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-ink-secondary">نسبة العرض إلى الارتفاع:</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {ASPECT_OPTIONS.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setAspectId(a.id)}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
                        aspectId === a.id ? 'bg-accent text-white' : 'bg-surface-subtle text-ink-secondary'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">التكبير (Zoom)</span>
                  <span className="font-mono tabular-nums text-ink-muted">{Math.round(adj.zoom * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2.8}
                  step={0.05}
                  value={adj.zoom}
                  onChange={(e) => update('zoom', Number(e.target.value))}
                  className="w-full accent-[var(--brand-accent)]"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[11px] text-ink-secondary">تحريك أفقي</span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={adj.panX}
                    onChange={(e) => update('panX', Number(e.target.value))}
                    className="w-full accent-[var(--brand-accent)]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-ink-secondary">تحريك عمودي</span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={adj.panY}
                    onChange={(e) => update('panY', Number(e.target.value))}
                    className="w-full accent-[var(--brand-accent)]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => update('rotate', (adj.rotate - 90 + 360) % 360)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-[11px] text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => update('rotate', (adj.rotate + 90) % 360)}
                  className="px-2.5 py-1.5 rounded-lg bg-surface-subtle text-[11px] text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => update('flipX', !adj.flipX)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                    adj.flipX ? 'bg-accent text-white' : 'bg-surface-subtle text-ink'
                  }`}
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span>عكس أفقي</span>
                </button>
                <button
                  type="button"
                  onClick={() => update('flipY', !adj.flipY)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                    adj.flipY ? 'bg-accent text-white' : 'bg-surface-subtle text-ink'
                  }`}
                >
                  <FlipVertical className="w-3.5 h-3.5" />
                  <span>عكس عمودي</span>
                </button>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">عرض التصدير (px)</span>
                  <span className="font-mono tabular-nums text-ink-muted">{outputWidth}px</span>
                </div>
                <input
                  type="range"
                  min={640}
                  max={1920}
                  step={80}
                  value={outputWidth}
                  onChange={(e) => setOutputWidth(Number(e.target.value))}
                  className="w-full accent-[var(--brand-accent)]"
                />
              </label>
            </div>
          )}

          {activeTab === 'overlay' && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-ink-secondary">قوة الطبقة اللونية</span>
                  <span className="font-mono tabular-nums text-ink-muted">{Math.round(adj.overlayOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.02}
                  value={adj.overlayOpacity}
                  onChange={(e) => update('overlayOpacity', Number(e.target.value))}
                  className="w-full accent-[var(--brand-accent)]"
                />
              </label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
                  <span>لون الطبقة:</span>
                  <input
                    type="color"
                    value={adj.overlayColor}
                    onChange={(e) => update('overlayColor', e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adj.gradientEnabled}
                    onChange={(e) => update('gradientEnabled', e.target.checked)}
                    className="accent-[var(--brand-accent)]"
                  />
                  <span>تدرّج لوني</span>
                </label>
              </div>
              {adj.gradientEnabled && (
                <label className="flex items-center gap-2 text-[11px] text-ink-secondary">
                  <span>لون نهاية التدرّج:</span>
                  <input
                    type="color"
                    value={adj.gradientColorEnd}
                    onChange={(e) => update('gradientColorEnd', e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer"
                  />
                </label>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-divider space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] text-ink-muted">اسم النسخة المعدّلة:</span>
              <input
                type="text"
                value={versionLabel}
                onChange={(e) => setVersionLabel(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-surface-subtle hairline text-xs text-ink outline-none focus:border-accent"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving || corsBlocked || !loadedImg}
                onClick={() => void handleSave(true)}
                className="flex-1 min-h-[38px] px-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                <span>{saving ? 'جارٍ الحفظ...' : 'اعتماد وحفظ كنسخة'}</span>
              </button>
              <button
                type="button"
                disabled={saving || corsBlocked || !loadedImg}
                onClick={() => void handleSave(false)}
                className="min-h-[38px] px-3 rounded-xl bg-surface-subtle hairline text-xs font-medium text-ink cursor-pointer disabled:opacity-50"
              >
                حفظ دون اعتماد
              </button>
              <button
                type="button"
                disabled={corsBlocked || !loadedImg}
                onClick={handleDownload}
                aria-label="تنزيل الصورة المعدّلة"
                className="min-h-[38px] px-3 rounded-xl bg-surface-subtle hairline text-xs text-ink inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
